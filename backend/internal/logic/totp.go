package logic

import (
	"context"
	"encoding/base32"
	"encoding/base64"
	"strings"
	"time"

	"gmcms.local/server/internal/dao"
	"gmcms.local/server/internal/model/entity"
	"gmcms.local/server/internal/pkg/authctx"
	"gmcms.local/server/internal/pkg/consts"
	"gmcms.local/server/internal/pkg/cryptosvc"
	"gmcms.local/server/internal/pkg/errcode"
	"gmcms.local/server/internal/pkg/totp"
)

const (
	totpIssuer        = "国密合规管理平台"
	totpWindow        = 1
	totpRecoveryCount = 10
	totpChallengeTTL  = 5 * time.Minute
	totpMaxAttempts   = 5
)

// TOTPStatusView is the self-service state of the second factor.
type TOTPStatusView struct {
	Enabled           bool       `json:"enabled"`
	Required          bool       `json:"required"`
	ConfirmedAt       *time.Time `json:"confirmedAt,omitempty"`
	RecoveryCodesLeft int        `json:"recoveryCodesLeft"`
	Issuer            string     `json:"issuer"`
	Digits            int        `json:"digits"`
	Period            int        `json:"period"`
	Algorithm         string     `json:"algorithm"`
}

// TOTPSetupView returns the unconfirmed secret exactly once.
type TOTPSetupView struct {
	Secret     string `json:"secret"`
	OtpauthURL string `json:"otpauthUrl"`
	Issuer     string `json:"issuer"`
	Digits     int    `json:"digits"`
	Period     int    `json:"period"`
	Algorithm  string `json:"algorithm"`
}

// TOTPBindInput verifies the first generated code.
type TOTPBindInput struct {
	Code string `json:"code"`
}

// TOTPBindResult carries the one-time recovery codes.
type TOTPBindResult struct {
	Enabled       bool     `json:"enabled"`
	RecoveryCodes []string `json:"recoveryCodes"`
}

// TOTPUnbindInput requires both the password and a current factor.
type TOTPUnbindInput struct {
	PasswordCipher string `json:"passwordCipher"`
	Password       string `json:"password"`
	Code           string `json:"code"`
}

func totpRequiredFromRoles(roles []entity.Role) bool {
	for _, r := range roles {
		if r.TOTPRequired {
			return true
		}
	}
	return false
}

// threeMemberTOTPEnforced reports whether the current environment forces TOTP
// on the three-member administrators (and the installation super
// administrator). Production defaults to mandatory MFA for those accounts even
// when the role row has not been tuned yet.
func (l *Logic) threeMemberTOTPEnforced(roles []entity.Role) bool {
	if l.Cfg == nil || !l.Cfg.IsProd() {
		return false
	}
	for _, r := range roles {
		if r.Code == consts.RoleSuperAdmin || hasRoleCode(consts.ThreeAdminRoles, r.Code) {
			return true
		}
	}
	return false
}

// totpRequiredByDefault reports whether a newly created role must require TOTP.
// Production defaults to enabled; development and test keep it optional so the
// integration suites can drive plain password logins.
func (l *Logic) totpRequiredByDefault() bool {
	return l.Cfg != nil && l.Cfg.IsProd()
}

func (l *Logic) totpRequired(ctx context.Context, userID int64) (bool, error) {
	store, err := l.MustStore()
	if err != nil {
		return false, errcode.InstallRequired
	}
	roles, _, err := l.RoleCodes(ctx, userID)
	if err != nil {
		return false, errcode.Internal.Wrap(err)
	}
	if totpRequiredFromRoles(roles) || l.threeMemberTOTPEnforced(roles) {
		return true, nil
	}
	ids, err := l.effectiveRoleIDs(ctx, roles)
	if err != nil {
		return false, errcode.Internal.Wrap(err)
	}
	return store.RoleTOTPRequired(ctx, ids)
}

// TOTPStatus reports whether the caller has bound TOTP and whether a role
// requires it.
func (l *Logic) TOTPStatus(ctx context.Context, p *authctx.Principal) (*TOTPStatusView, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	row, err := store.UserTOTP(ctx, p.UserID)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	required, err := l.totpRequired(ctx, p.UserID)
	if err != nil {
		return nil, err
	}
	view := &TOTPStatusView{
		Required: required, Issuer: totpIssuer, Digits: totp.Digits, Period: totp.Period, Algorithm: "HMAC-SHA1",
	}
	if row != nil {
		view.Enabled = row.Confirmed
		view.ConfirmedAt = row.ConfirmedAt
		if row.Confirmed {
			n, err := store.CountUnusedRecoveryCodes(ctx, p.UserID)
			if err != nil {
				return nil, errcode.Internal.Wrap(err)
			}
			view.RecoveryCodesLeft = n
		}
	}
	return view, nil
}

// SetupTOTP creates (or replaces) an unconfirmed secret. Binding is only
// completed after the user proves possession with a valid code.
func (l *Logic) SetupTOTP(ctx context.Context, p *authctx.Principal) (*TOTPSetupView, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	existing, err := store.UserTOTP(ctx, p.UserID)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	if existing != nil && existing.Confirmed {
		return nil, errcode.Conflict.WithDetails(map[string]string{"reason": "已绑定 TOTP，请先解绑后再重新绑定"})
	}
	secret, err := totp.GenerateSecret()
	if err != nil {
		return nil, errcode.CryptoUnavailable.Wrap(err)
	}
	wrapped, err := l.Crypto.Encrypt(cryptosvc.PurposeConfigSecret, []byte(secret))
	if err != nil {
		return nil, errcode.CryptoUnavailable.Wrap(err)
	}
	if err := store.UpsertUserTOTP(ctx, store.DB, p.UserID, wrapped, Now()); err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	ev := event(consts.ActionTOTPSetup, "user", p.Username)
	ev.Detail = map[string]any{"userId": p.UserID}
	l.record(ctx, ev)
	return &TOTPSetupView{
		Secret: secret, OtpauthURL: totp.ProvisioningURL(totpIssuer, p.Username, secret),
		Issuer: totpIssuer, Digits: totp.Digits, Period: totp.Period, Algorithm: "HMAC-SHA1",
	}, nil
}

func (l *Logic) decryptTOTPSecret(row *entity.UserTOTP) (string, error) {
	raw, err := l.Crypto.Decrypt(cryptosvc.PurposeConfigSecret, row.SecretWrapped)
	if err != nil {
		return "", errcode.CryptoUnavailable.Wrap(err)
	}
	return string(raw), nil
}

func (l *Logic) validateTOTPCode(secret, code string, now time.Time) (int64, bool) {
	step, _, ok := totp.Validate(secret, code, now, totpWindow)
	return step, ok
}

// BindTOTP verifies the first code, activates the factor and returns ten
// single-use recovery codes. Only hashes are persisted.
func (l *Logic) BindTOTP(ctx context.Context, p *authctx.Principal, in TOTPBindInput) (*TOTPBindResult, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	row, err := store.UserTOTP(ctx, p.UserID)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	if row == nil {
		return nil, errcode.InvalidArgument.WithDetails(map[string]string{"code": "请先调用 setup 生成密钥"})
	}
	if row.Confirmed {
		return nil, errcode.Conflict.WithDetails(map[string]string{"reason": "已绑定 TOTP"})
	}
	secret, err := l.decryptTOTPSecret(row)
	if err != nil {
		return nil, err
	}
	now := time.Now().UTC()
	step, ok := l.validateTOTPCode(secret, in.Code, now)
	if !ok {
		ev := failed(consts.ActionTOTPFailed, "user", p.Username)
		ev.Detail = map[string]any{"phase": "bind"}
		l.record(ctx, ev)
		return nil, errcode.TOTPInvalid
	}
	codes := make([]string, 0, totpRecoveryCount)
	hashes := make([]string, 0, totpRecoveryCount)
	for i := 0; i < totpRecoveryCount; i++ {
		code, err := l.newRecoveryCode()
		if err != nil {
			return nil, errcode.CryptoUnavailable.Wrap(err)
		}
		codes = append(codes, code)
		hashes = append(hashes, l.recoveryHash(code))
	}
	if err := store.Tx(ctx, func(q dao.Querier) error {
		if err := store.ConfirmUserTOTP(ctx, q, p.UserID, now); err != nil {
			return err
		}
		if err := store.SetTOTPLastStep(ctx, q, p.UserID, step); err != nil {
			return err
		}
		return store.ReplaceRecoveryCodes(ctx, q, p.UserID, hashes, now)
	}); err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	ev := event(consts.ActionTOTPBound, "user", p.Username)
	ev.Detail = map[string]any{"userId": p.UserID, "recoveryCodes": totpRecoveryCount}
	l.record(ctx, ev)
	return &TOTPBindResult{Enabled: true, RecoveryCodes: codes}, nil
}

// UnbindTOTP removes the factor after password + code verification.
func (l *Logic) UnbindTOTP(ctx context.Context, p *authctx.Principal, in TOTPUnbindInput) error {
	store, err := l.MustStore()
	if err != nil {
		return errcode.InstallRequired
	}
	required, err := l.totpRequired(ctx, p.UserID)
	if err != nil {
		return err
	}
	if required {
		return errcode.Conflict.WithDetails(map[string]string{"reason": "当前角色要求双因子认证，不能解绑"})
	}
	user, err := store.UserByID(ctx, p.UserID)
	if err != nil || user == nil {
		return errcode.Unauthenticated
	}
	plain, err := l.decodeSecret(in.PasswordCipher, in.Password, "password")
	if err != nil {
		return err
	}
	if !l.Crypto.VerifyPassword(user.PasswordHash, plain) {
		return errcode.Unauthenticated
	}
	row, err := store.UserTOTP(ctx, p.UserID)
	if err != nil {
		return errcode.Internal.Wrap(err)
	}
	if row == nil || !row.Confirmed {
		return errcode.Conflict.WithDetails(map[string]string{"reason": "尚未绑定 TOTP"})
	}
	secret, err := l.decryptTOTPSecret(row)
	if err != nil {
		return err
	}
	if _, ok := l.validateTOTPCode(secret, in.Code, time.Now().UTC()); !ok {
		return errcode.TOTPInvalid
	}
	if err := store.Tx(ctx, func(q dao.Querier) error {
		return store.DeleteUserTOTP(ctx, q, p.UserID)
	}); err != nil {
		return errcode.Internal.Wrap(err)
	}
	_ = store.RevokeOtherSessions(ctx, store.DB, p.UserID, p.SessionID, "totp_unbound")
	ev := event(consts.ActionTOTPUnbound, "user", p.Username)
	ev.RiskLevel = consts.RiskMedium
	ev.Detail = map[string]any{"userId": p.UserID}
	l.record(ctx, ev)
	return nil
}

func (l *Logic) newRecoveryCode() (string, error) {
	raw, err := l.Crypto.RandomBytes(10)
	if err != nil {
		return "", err
	}
	enc := base32.StdEncoding.WithPadding(base32.NoPadding).EncodeToString(raw)
	code := enc[:10]
	return code[:5] + "-" + code[5:], nil
}

func normalizeRecoveryCode(code string) string {
	code = strings.ToUpper(strings.TrimSpace(code))
	code = strings.ReplaceAll(code, "-", "")
	code = strings.ReplaceAll(code, " ", "")
	return code
}

func (l *Logic) recoveryHash(code string) string {
	return toHex(l.Crypto.Hash([]byte(normalizeRecoveryCode(code))))
}

// SetRoleTOTPRequired toggles the role-level TOTP requirement.
func (l *Logic) SetRoleTOTPRequired(ctx context.Context, p *authctx.Principal, roleID int64, required bool) (*RoleView, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	role, err := store.RoleByID(ctx, roleID)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	if role == nil {
		return nil, errcode.NotFound
	}
	if role.Code == consts.RoleSuperAdmin {
		return nil, errcode.InvalidArgument.WithDetails(map[string]string{"roleId": "初始超级管理员角色不做双因子策略配置"})
	}
	if err := store.SetRoleTOTPRequired(ctx, roleID, required); err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	ev := event(consts.ActionTOTPPolicy, "role", role.Code)
	ev.Detail = map[string]any{"roleId": roleID, "required": required}
	l.record(ctx, ev)
	return l.GetRole(ctx, roleID)
}

// TOTPLoginInput completes a password-authenticated login challenge.
type TOTPLoginInput struct {
	ChallengeID string `json:"challengeId"`
	Code        string `json:"code"`
}

// CompleteTOTPLogin verifies the second factor and opens the session.
func (l *Logic) CompleteTOTPLogin(ctx context.Context, in TOTPLoginInput) (*LoginResult, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	challengeID := strings.TrimSpace(in.ChallengeID)
	code := strings.TrimSpace(in.Code)
	if challengeID == "" || code == "" {
		return nil, errcode.InvalidArgument.WithDetails(map[string]string{"challengeId": "不能为空", "code": "不能为空"})
	}
	meta, _ := authctx.ClientFrom(ctx)
	ch, err := store.LoginChallengeByTokenHash(ctx, l.tokenHash(challengeID))
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	now := time.Now().UTC()
	if ch == nil || ch.ConsumedAt != nil || now.After(ch.ExpiresAt) {
		return nil, errcode.TOTPChallengeExpired
	}
	if ch.Attempts >= totpMaxAttempts {
		_ = store.ConsumeLoginChallenge(ctx, ch.ID)
		return nil, errcode.AccountLocked
	}
	user, err := store.UserByID(ctx, ch.UserID)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	if user == nil || user.Status != consts.UserActive {
		return nil, errcode.AccountDisabled
	}
	if user.LockedUntil != nil && user.LockedUntil.After(now) {
		return nil, errcode.AccountLocked
	}
	row, err := store.UserTOTP(ctx, user.ID)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	if row == nil || !row.Confirmed {
		return nil, errcode.TOTPChallengeExpired
	}
	secret, err := l.decryptTOTPSecret(row)
	if err != nil {
		return nil, err
	}
	verified := false
	method := "totp"
	step, ok := l.validateTOTPCode(secret, code, now)
	if ok && step > row.LastUsedStep {
		verified = true
	} else if !ok && len(normalizeRecoveryCode(code)) >= 8 {
		used, err := store.ConsumeRecoveryCode(ctx, user.ID, l.recoveryHash(code))
		if err != nil {
			return nil, errcode.Internal.Wrap(err)
		}
		if used {
			verified = true
			method = "recovery_code"
		}
	}
	if !verified {
		attempts, err := store.IncrementLoginChallenge(ctx, ch.ID)
		if err != nil {
			return nil, errcode.Internal.Wrap(err)
		}
		ev := failed(consts.ActionTOTPFailed, "user", user.Username)
		ev.ActorID = user.ID
		ev.ActorName = user.Username
		ev.IP = meta.IP
		ev.UserAgent = meta.UserAgent
		ev.Detail = map[string]any{"attempts": attempts, "challengeId": ch.ID}
		l.record(ctx, ev)
		if attempts >= totpMaxAttempts {
			until := now.Add(l.Cfg.LockDuration())
			_ = store.SetUserLockedUntil(ctx, user.ID, &until)
			_ = store.ConsumeLoginChallenge(ctx, ch.ID)
			lockEv := failed(consts.ActionTOTPLocked, "user", user.Username)
			lockEv.ActorID = user.ID
			lockEv.ActorName = user.Username
			lockEv.RiskLevel = consts.RiskMedium
			lockEv.Detail = map[string]any{"attempts": attempts, "lockedUntil": until}
			l.record(ctx, lockEv)
			return nil, errcode.AccountLocked
		}
		return nil, errcode.TOTPInvalid.WithDetails(map[string]any{"remaining": totpMaxAttempts - attempts})
	}
	if method == "totp" {
		_ = store.SetTOTPLastStep(ctx, store.DB, user.ID, step)
	}
	if err := store.ConsumeLoginChallenge(ctx, ch.ID); err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	_ = store.ClearLoginFailures(ctx, user.Username)
	_ = store.SetLoginSuccess(ctx, user.ID, meta.IP)
	token, expiresAt, err := l.createSession(ctx, user.ID, meta)
	if err != nil {
		return nil, err
	}
	roles, codes, perms, err := l.PermissionsForUser(ctx, user.ID)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	menus, err := l.UserMenuTree(ctx, user.ID)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	bootstrap := l.bootstrapRequired(ctx, codes)
	ev := event(consts.ActionTOTPSuccess, "user", user.Username)
	ev.ActorID = user.ID
	ev.ActorName = user.Username
	ev.ActorRoles = codes
	ev.IP = meta.IP
	ev.UserAgent = meta.UserAgent
	ev.Detail = map[string]any{"method": method, "challengeId": ch.ID}
	l.record(ctx, ev)
	profile := l.profileFrom(user, roles, perms, menus, bootstrap)
	profile.TOTPEnabled = true
	profile.TOTPRequired = true
	layout, _ := l.LayoutBootstrapForUser(ctx, user.ID)
	return &LoginResult{
		Token: token, ExpiresAt: expiresAt,
		MustChangePassword: user.MustChangePassword,
		PasswordExpired:    l.passwordExpired(user.PasswordUpdatedAt),
		BootstrapRequired:  bootstrap,
		User:               profile,
		MFAMethod:          method,
		Layout:             layout,
	}, nil
}

func (l *Logic) issueTOTPChallenge(ctx context.Context, user *entity.User, meta authctx.ClientMeta) (string, error) {
	store, err := l.MustStore()
	if err != nil {
		return "", errcode.InstallRequired
	}
	raw, err := l.Crypto.RandomBytes(32)
	if err != nil {
		return "", errcode.CryptoUnavailable.Wrap(err)
	}
	challengeID := base64.RawURLEncoding.EncodeToString(raw)
	now := time.Now().UTC()
	ch := &entity.LoginChallenge{
		UserID: user.ID, TokenHash: l.tokenHash(challengeID), ExpiresAt: now.Add(totpChallengeTTL),
		IP: meta.IP, UserAgent: meta.UserAgent, CreatedAt: now,
	}
	if _, err := store.CreateLoginChallenge(ctx, store.DB, ch); err != nil {
		return "", errcode.Internal.Wrap(err)
	}
	ev := event(consts.ActionTOTPChallenge, "user", user.Username)
	ev.ActorID = user.ID
	ev.ActorName = user.Username
	ev.IP = meta.IP
	ev.UserAgent = meta.UserAgent
	ev.Detail = map[string]any{"expiresInSeconds": int(totpChallengeTTL.Seconds()), "attempts": totpMaxAttempts}
	l.record(ctx, ev)
	return challengeID, nil
}
