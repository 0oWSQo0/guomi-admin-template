package logic

import (
	"context"
	"encoding/base64"
	"strings"
	"sync"
	"time"

	"gmcms.local/server/internal/dao"
	"gmcms.local/server/internal/model/entity"
	"gmcms.local/server/internal/pkg/authctx"
	"gmcms.local/server/internal/pkg/consts"
	"gmcms.local/server/internal/pkg/errcode"
)

var (
	dummyOnce sync.Once
	dummyHash string
)

// LoginInput is the login form. The password must be SM2 transport-encrypted
// outside development/test environments.
type LoginInput struct {
	Username       string `json:"username"`
	PasswordCipher string `json:"passwordCipher"`
	Password       string `json:"password"`
}

// RoleBrief is a compact role representation.
type RoleBrief struct {
	ID   int64  `json:"id"`
	Code string `json:"code"`
	Name string `json:"name"`
}

// Profile is the authenticated user's self view.
type Profile struct {
	ID                 int64       `json:"id"`
	Username           string      `json:"username"`
	DisplayName        string      `json:"displayName"`
	Email              string      `json:"email"`
	Phone              string      `json:"phone"`
	DeptID             int64       `json:"deptId"`
	PositionID         int64       `json:"positionId"`
	Status             string      `json:"status"`
	Roles              []RoleBrief `json:"roles"`
	Permissions        []string    `json:"permissions"`
	Menus              []MenuNode  `json:"menus"`
	MustChangePassword bool        `json:"mustChangePassword"`
	PasswordExpired    bool        `json:"passwordExpired"`
	PasswordExpiresAt  time.Time   `json:"passwordExpiresAt"`
	BootstrapRequired  bool        `json:"bootstrapRequired"`
	LastLoginAt        *time.Time  `json:"lastLoginAt,omitempty"`
	TOTPEnabled        bool        `json:"totpEnabled"`
	TOTPRequired       bool        `json:"totpRequired"`
}

// LoginResult is returned by a successful login.
type LoginResult struct {
	Token                  string    `json:"token"`
	ExpiresAt              time.Time `json:"expiresAt"`
	MustChangePassword     bool      `json:"mustChangePassword"`
	PasswordExpired        bool      `json:"passwordExpired"`
	BootstrapRequired      bool      `json:"bootstrapRequired"`
	User                   *Profile  `json:"user"`
	MFARequired            bool      `json:"mfaRequired,omitempty"`
	ChallengeID            string    `json:"challengeId,omitempty"`
	MFAMethods             []string  `json:"mfaMethods,omitempty"`
	MFAMethod              string    `json:"mfaMethod,omitempty"`
	TOTPEnrollmentRequired bool      `json:"totpEnrollmentRequired,omitempty"`
	// Layout carries the merged P-09 layout bootstrap with its ETag.
	Layout *LayoutBootstrap `json:"layout,omitempty"`
}

// Login authenticates a user and opens a session.
func (l *Logic) Login(ctx context.Context, in LoginInput) (*LoginResult, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	username := strings.TrimSpace(in.Username)
	if username == "" || len(username) > 64 {
		return nil, errcode.InvalidArgument.WithDetails(map[string]string{"username": "不能为空且不超过 64 位"})
	}
	meta, _ := authctx.ClientFrom(ctx)
	if blocked, wait := l.Limiter.IsBlocked(meta.IP); blocked {
		return nil, errcode.TooManyRequests.WithDetails(map[string]any{"retryAfterSeconds": int(wait.Seconds())})
	}
	if ok, wait := l.Limiter.Allow("login:"+meta.IP, 20, 20); !ok {
		return nil, errcode.TooManyRequests.WithDetails(map[string]any{"retryAfterSeconds": int(wait.Seconds())})
	}
	plain, err := l.decodeSecret(in.PasswordCipher, in.Password, "password")
	if err != nil {
		l.failIP(ctx, meta.IP)
		return nil, err
	}

	user, err := store.UserByUsername(ctx, username)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	now := time.Now().UTC()
	if user == nil {
		l.dummyVerify(plain)
		l.recordLoginFailure(ctx, username, meta.IP, 0, "user_not_found")
		return nil, errcode.Unauthenticated
	}
	if user.LockedUntil != nil && user.LockedUntil.After(now) {
		ev := failed(consts.ActionAccountLocked, "user", username)
		ev.RiskLevel = consts.RiskMedium
		ev.Detail = map[string]any{"reason": "locked", "lockedUntil": user.LockedUntil}
		l.record(ctx, ev)
		return nil, errcode.AccountLocked
	}
	if user.Status != consts.UserActive {
		ev := failed(consts.ActionLoginFailed, "user", username)
		ev.Detail = map[string]any{"reason": "status:" + user.Status}
		l.record(ctx, ev)
		return nil, errcode.AccountDisabled
	}
	if !l.Crypto.VerifyPassword(user.PasswordHash, plain) {
		count, _ := store.IncrementLoginFailure(ctx, user.ID)
		l.recordLoginFailure(ctx, username, meta.IP, user.ID, "bad_password")
		if count >= l.Cfg.Security.LoginFailureLimit {
			until := now.Add(l.Cfg.LockDuration())
			_ = store.SetUserLockedUntil(ctx, user.ID, &until)
			ev := failed(consts.ActionAccountLocked, "user", username)
			ev.ActorID = user.ID
			ev.ActorName = username
			ev.RiskLevel = consts.RiskMedium
			ev.Detail = map[string]any{"failedCount": count, "lockedUntil": until, "reason": "failure_limit"}
			l.record(ctx, ev)
			return nil, errcode.AccountLocked
		}
		return nil, errcode.Unauthenticated
	}

	// Successful password authentication. A confirmed TOTP factor turns this
	// into a short-lived challenge instead of a session (AUTH-03).
	roles, codes, perms, err := l.PermissionsForUser(ctx, user.ID)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	totpRow, err := store.UserTOTP(ctx, user.ID)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	required := totpRequiredFromRoles(roles)
	if !required {
		ids, err := l.effectiveRoleIDs(ctx, roles)
		if err != nil {
			return nil, errcode.Internal.Wrap(err)
		}
		required, err = store.RoleTOTPRequired(ctx, ids)
		if err != nil {
			return nil, errcode.Internal.Wrap(err)
		}
	}
	if totpRow != nil && totpRow.Confirmed {
		challengeID, err := l.issueTOTPChallenge(ctx, user, meta)
		if err != nil {
			return nil, err
		}
		return &LoginResult{
			MFARequired: true, ChallengeID: challengeID,
			MFAMethods: []string{"totp", "recovery_code"},
		}, nil
	}

	_ = store.ClearLoginFailures(ctx, username)
	_ = store.SetLoginSuccess(ctx, user.ID, meta.IP)
	token, expiresAt, err := l.createSession(ctx, user.ID, meta)
	if err != nil {
		return nil, err
	}
	menus, err := l.UserMenuTree(ctx, user.ID)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	bootstrap := l.bootstrapRequired(ctx, codes)
	ev := event(consts.ActionLoginSuccess, "user", username)
	ev.ActorID = user.ID
	ev.ActorName = username
	ev.ActorRoles = codes
	ev.IP = meta.IP
	ev.UserAgent = meta.UserAgent
	l.record(ctx, ev)

	profile := l.profileFrom(user, roles, perms, menus, bootstrap)
	profile.TOTPEnabled = totpRow != nil && totpRow.Confirmed
	profile.TOTPRequired = required
	layout, _ := l.LayoutBootstrapForUser(ctx, user.ID)
	return &LoginResult{
		Token: token, ExpiresAt: expiresAt,
		MustChangePassword:     user.MustChangePassword,
		PasswordExpired:        l.passwordExpired(user.PasswordUpdatedAt),
		BootstrapRequired:      bootstrap,
		User:                   profile,
		TOTPEnrollmentRequired: required,
		Layout:                 layout,
	}, nil
}

func (l *Logic) dummyVerify(plain string) {
	svc := l.Crypto
	dummyOnce.Do(func() {
		h, err := svc.HashPassword("Dummy#Passw0rd!2024")
		if err == nil {
			dummyHash = h
		}
	})
	if dummyHash != "" {
		_ = svc.VerifyPassword(dummyHash, plain)
	}
}

func (l *Logic) failIP(ctx context.Context, ip string) {
	blocked, _ := l.Limiter.RecordAuthFailure(ip, 30, 10*time.Minute, 10*time.Minute)
	if blocked {
		l.Record(ctx, failed(consts.ActionLoginFailed, "ip", ip))
	}
}

func (l *Logic) recordLoginFailure(ctx context.Context, username, ip string, userID int64, reason string) {
	store, _ := l.MustStore()
	if store != nil {
		_ = store.AddLoginFailure(ctx, username, ip)
	}
	l.failIP(ctx, ip)
	ev := failed(consts.ActionLoginFailed, "user", username)
	ev.ActorID = userID
	ev.ActorName = username
	ev.Detail = map[string]any{"reason": reason}
	l.record(ctx, ev)
}

// createSession issues an opaque token, enforces the concurrent-session limit
// and records the absolute expiry.
func (l *Logic) createSession(ctx context.Context, userID int64, meta authctx.ClientMeta) (string, time.Time, error) {
	store, err := l.MustStore()
	if err != nil {
		return "", time.Time{}, errcode.InstallRequired
	}
	raw, err := l.Crypto.RandomBytes(32)
	if err != nil {
		return "", time.Time{}, errcode.CryptoUnavailable.Wrap(err)
	}
	token := base64.RawURLEncoding.EncodeToString(raw)
	now := time.Now().UTC()
	sess := &entity.Session{
		UserID: userID, TokenHash: l.tokenHash(token), IP: meta.IP, UserAgent: meta.UserAgent,
		CreatedAt: now, LastSeenAt: now, ExpiresAt: now.Add(l.Cfg.SessionAbsolute()),
	}
	for i := 0; i < l.Cfg.Security.MaxConcurrentSessions+1; i++ {
		count, err := store.ActiveSessionCount(ctx, userID)
		if err != nil {
			return "", time.Time{}, err
		}
		if count < l.Cfg.Security.MaxConcurrentSessions {
			break
		}
		oldest, err := store.OldestActiveSession(ctx, userID)
		if err != nil {
			return "", time.Time{}, err
		}
		if oldest == nil {
			break
		}
		_ = store.RevokeSession(ctx, store.DB, oldest.ID, "concurrency")
		ev := event(consts.ActionSessionRevoked, "session", idStr(oldest.ID))
		ev.ActorID = userID
		ev.Detail = map[string]any{"reason": "concurrent_limit"}
		l.record(ctx, ev)
	}
	if _, err := store.CreateSession(ctx, sess); err != nil {
		return "", time.Time{}, errcode.Internal.Wrap(err)
	}
	return token, sess.ExpiresAt, nil
}

func (l *Logic) tokenHash(token string) string {
	return toHex(l.Crypto.Hash([]byte(token)))
}

// Authenticate resolves a bearer token or cookie into a principal and enforces
// absolute expiry, idle timeout, account status and organization status.
func (l *Logic) Authenticate(ctx context.Context, token string) (*authctx.Principal, error) {
	if token == "" {
		return nil, errcode.Unauthenticated
	}
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	sess, err := store.SessionByTokenHash(ctx, l.tokenHash(token))
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	if sess == nil {
		return nil, errcode.SessionExpired
	}
	now := time.Now().UTC()
	if sess.RevokedAt != nil {
		return nil, errcode.SessionExpired.WithDetails(map[string]string{"reason": sess.RevokeReason})
	}
	if now.After(sess.ExpiresAt) {
		_ = store.RevokeSession(ctx, store.DB, sess.ID, "absolute")
		return nil, errcode.SessionExpired
	}
	if now.After(sess.LastSeenAt.Add(l.Cfg.SessionIdle())) {
		_ = store.RevokeSession(ctx, store.DB, sess.ID, "idle")
		ev := failed(consts.ActionSessionExpired, "session", idStr(sess.ID))
		ev.ActorID = sess.UserID
		ev.Detail = map[string]any{"reason": "idle", "idleMinutes": l.Cfg.Security.SessionIdleMinutes}
		l.record(ctx, ev)
		return nil, errcode.SessionExpired.WithDetails(map[string]string{"reason": "idle"})
	}
	user, err := store.UserByID(ctx, sess.UserID)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	if user == nil {
		return nil, errcode.SessionExpired
	}
	if user.Status != consts.UserActive {
		_ = store.RevokeSession(ctx, store.DB, sess.ID, "user_status")
		return nil, errcode.AccountDisabled
	}
	roles, _, perms, err := l.PermissionsForUser(ctx, user.ID)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	roleIDs := make([]int64, 0, len(roles))
	roleNames := make([]string, 0, len(roles))
	for _, r := range roles {
		roleIDs = append(roleIDs, r.ID)
		roleNames = append(roleNames, r.Code)
	}
	deptActive := true
	if user.DeptID > 0 {
		active, err := store.UserDepartmentActive(ctx, user.ID)
		if err == nil {
			deptActive = active
		}
	}
	_ = store.TouchSession(ctx, sess.ID, now)
	bootstrap := l.bootstrapRequired(ctx, roleNames)
	mustEnroll := false
	required := totpRequiredFromRoles(roles) || l.threeMemberTOTPEnforced(roles)
	if !required {
		if ids, err := l.effectiveRoleIDs(ctx, roles); err == nil {
			required, _ = store.RoleTOTPRequired(ctx, ids)
		}
	}
	if required {
		row, err := store.UserTOTP(ctx, user.ID)
		if err == nil && (row == nil || !row.Confirmed) {
			mustEnroll = true
		}
	}
	return &authctx.Principal{
		UserID: user.ID, Username: user.Username, DisplayName: user.DisplayName,
		DeptID: user.DeptID, DeptActive: deptActive, Roles: roleNames, RoleIDs: roleIDs,
		Permissions: perms, SessionID: sess.ID,
		MustChange: user.MustChangePassword, PwdExpired: l.passwordExpired(user.PasswordUpdatedAt),
		Bootstrap: bootstrap, MustEnrollTOTP: mustEnroll,
	}, nil
}

func (l *Logic) bootstrapRequired(ctx context.Context, codes []string) bool {
	if !hasRoleCode(codes, consts.RoleSuperAdmin) {
		return false
	}
	store, err := l.MustStore()
	if err != nil {
		return false
	}
	rec, err := store.InstallRecord(ctx)
	if err != nil || rec == nil {
		return false
	}
	return !rec.BootstrapDone
}

func (l *Logic) profileFrom(user *entity.User, roles []entity.Role, perms map[string]bool, menus []MenuNode, bootstrap bool) *Profile {
	roleBriefs := make([]RoleBrief, 0, len(roles))
	for _, r := range roles {
		roleBriefs = append(roleBriefs, RoleBrief{ID: r.ID, Code: r.Code, Name: r.Name})
	}
	permList := make([]string, 0, len(perms))
	for p := range perms {
		permList = append(permList, p)
	}
	sortStrings(permList)
	email, phone, _ := l.openContact(*user)
	return &Profile{
		ID: user.ID, Username: user.Username, DisplayName: user.DisplayName, Email: email,
		Phone: phone, DeptID: user.DeptID, PositionID: user.PositionID, Status: user.Status,
		Roles: roleBriefs, Permissions: permList, Menus: menus,
		MustChangePassword: user.MustChangePassword,
		PasswordExpired:    l.passwordExpired(user.PasswordUpdatedAt),
		PasswordExpiresAt:  user.PasswordUpdatedAt.AddDate(0, 0, l.Policy().ExpireDays),
		BootstrapRequired:  bootstrap, LastLoginAt: user.LastLoginAt,
	}
}

// Me returns the current user's profile.
func (l *Logic) Me(ctx context.Context, p *authctx.Principal) (*Profile, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	user, err := store.UserByID(ctx, p.UserID)
	if err != nil || user == nil {
		return nil, errcode.Unauthenticated
	}
	roles, _, perms, err := l.PermissionsForUser(ctx, p.UserID)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	menus, err := l.UserMenuTree(ctx, p.UserID)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	profile := l.profileFrom(user, roles, perms, menus, l.bootstrapRequired(ctx, p.Roles))
	if status, err := l.TOTPStatus(ctx, p); err == nil {
		profile.TOTPEnabled = status.Enabled
		profile.TOTPRequired = status.Required
	}
	return profile, nil
}

// Logout revokes the current session.
func (l *Logic) Logout(ctx context.Context, p *authctx.Principal) error {
	store, err := l.MustStore()
	if err != nil {
		return errcode.InstallRequired
	}
	if err := store.RevokeSession(ctx, store.DB, p.SessionID, "logout"); err != nil {
		return errcode.Internal.Wrap(err)
	}
	ev := event(consts.ActionLogout, "session", idStr(p.SessionID))
	l.record(ctx, ev)
	return nil
}

// ChangePasswordInput is the self-service password change form.
type ChangePasswordInput struct {
	OldPasswordCipher string `json:"oldPasswordCipher"`
	OldPassword       string `json:"oldPassword"`
	NewPasswordCipher string `json:"newPasswordCipher"`
	NewPassword       string `json:"newPassword"`
}

// ChangePassword updates the current user's password, rejects reuse and revokes
// all other sessions.
func (l *Logic) ChangePassword(ctx context.Context, p *authctx.Principal, in ChangePasswordInput) error {
	store, err := l.MustStore()
	if err != nil {
		return errcode.InstallRequired
	}
	oldPlain, err := l.decodeSecret(in.OldPasswordCipher, in.OldPassword, "oldPassword")
	if err != nil {
		return err
	}
	newPlain, err := l.decodeSecret(in.NewPasswordCipher, in.NewPassword, "newPassword")
	if err != nil {
		return err
	}
	user, err := store.UserByID(ctx, p.UserID)
	if err != nil || user == nil {
		return errcode.Unauthenticated
	}
	if !l.Crypto.VerifyPassword(user.PasswordHash, oldPlain) {
		ev := failed(consts.ActionPasswordChange, "user", user.Username)
		ev.Detail = map[string]any{"reason": "old_password_mismatch"}
		l.record(ctx, ev)
		return errcode.Unauthenticated
	}
	policy := l.Policy()
	if err := policy.Validate(newPlain, user.Username, user.DisplayName, user.Phone); err != nil {
		return err
	}
	hashes, err := store.RecentPasswordHashes(ctx, user.ID, policy.History)
	if err != nil {
		return errcode.Internal.Wrap(err)
	}
	hashes = append(hashes, user.PasswordHash)
	if err := policy.CheckHistory(newPlain, hashes, l.Crypto); err != nil {
		return err
	}
	hash, err := l.Crypto.HashPassword(newPlain)
	if err != nil {
		return errcode.CryptoUnavailable.Wrap(err)
	}
	if err := store.Tx(ctx, func(q dao.Querier) error {
		if err := store.UpdatePassword(ctx, q, user.ID, hash, false); err != nil {
			return err
		}
		return store.AddPasswordHistory(ctx, q, user.ID, hash)
	}); err != nil {
		return errcode.Internal.Wrap(err)
	}
	if err := store.RevokeOtherSessions(ctx, store.DB, user.ID, p.SessionID, "password_change"); err != nil {
		return errcode.Internal.Wrap(err)
	}
	ev := event(consts.ActionPasswordChange, "user", user.Username)
	ev.Detail = map[string]any{"sessionsRevoked": "others"}
	l.record(ctx, ev)
	return nil
}

// SM2PublicKey returns the transport public key used to encrypt passwords.
func (l *Logic) SM2PublicKey() (string, error) {
	pub, err := l.Crypto.SM2PublicKey()
	if err != nil {
		return "", errcode.CryptoUnavailable.Wrap(err)
	}
	return base64.StdEncoding.EncodeToString(pub), nil
}

// BootstrapComplete demotes the initial super administrator after the security
// and audit administrators exist.
func (l *Logic) BootstrapComplete(ctx context.Context, p *authctx.Principal) error {
	store, err := l.MustStore()
	if err != nil {
		return errcode.InstallRequired
	}
	if !hasRoleCode(p.Roles, consts.RoleSuperAdmin) {
		return errcode.DefaultAccount
	}
	rec, err := store.InstallRecord(ctx)
	if err != nil {
		return errcode.Internal.Wrap(err)
	}
	if rec != nil && rec.BootstrapDone {
		return errcode.Conflict.WithDetails(map[string]string{"reason": "已完成三员配置"})
	}
	secCount, err := store.CountUsersWithRoleCode(ctx, consts.RoleSecAdmin)
	if err != nil {
		return errcode.Internal.Wrap(err)
	}
	audCount, err := store.CountUsersWithRoleCode(ctx, consts.RoleAudAdmin)
	if err != nil {
		return errcode.Internal.Wrap(err)
	}
	if secCount < 1 || audCount < 1 {
		return errcode.SodViolation.WithDetails(map[string]any{
			"secAdminCount": secCount, "audAdminCount": audCount,
			"requirement": "必须先创建至少一名安全管理员与一名审计员",
		})
	}
	roleIDs, err := store.RoleIDsByCodes(ctx, []string{consts.RoleSysAdmin})
	if err != nil || len(roleIDs) == 0 {
		return errcode.Internal.Wrap(err)
	}
	if err := store.Tx(ctx, func(q dao.Querier) error {
		if err := store.SetUserRoles(ctx, q, p.UserID, roleIDs, p.Username); err != nil {
			return err
		}
		if err := store.SetBootstrapDone(ctx, q); err != nil {
			return err
		}
		return store.SetConfig(ctx, q, "system.bootstrap_completed", "1", p.Username, nil)
	}); err != nil {
		return errcode.Internal.Wrap(err)
	}
	ev := event(consts.ActionBootstrapDone, "user", p.Username)
	ev.RiskLevel = consts.RiskHigh
	ev.Detail = map[string]any{"demotedTo": consts.RoleSysAdmin, "secAdmins": secCount, "audAdmins": audCount}
	l.record(ctx, ev)
	return nil
}

func sortStrings(list []string) {
	for i := 0; i < len(list); i++ {
		for j := i + 1; j < len(list); j++ {
			if list[j] < list[i] {
				list[i], list[j] = list[j], list[i]
			}
		}
	}
}

func toHex(raw []byte) string {
	const digits = "0123456789abcdef"
	out := make([]byte, len(raw)*2)
	for i, b := range raw {
		out[i*2] = digits[b>>4]
		out[i*2+1] = digits[b&0x0f]
	}
	return string(out)
}
