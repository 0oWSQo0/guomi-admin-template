package logic

import (
	"context"
	"errors"
	"time"

	"gmcms.local/server/internal/pkg/authctx"
	"gmcms.local/server/internal/pkg/consts"
	"gmcms.local/server/internal/pkg/errcode"
	"gmcms.local/server/internal/pkg/ukey"
)

// UKeyLoginChallenge issues a login challenge for the local agent. The
// endpoint is public but rate-limited; the certificate is validated before a
// challenge is handed out.
func (l *Logic) UKeyLoginChallenge(ctx context.Context, in ukey.ChallengeRequest) (*ukey.Challenge, error) {
	if !l.UKey.Enabled() {
		return nil, errcode.FeatureDisabled
	}
	if err := l.ukeyGuard(ctx, "ukey-challenge"); err != nil {
		return nil, err
	}
	c, err := l.UKey.IssueChallenge(ctx, "login", 0, in.Username, in)
	if err != nil {
		return nil, mapUKeyError(err)
	}
	return c, nil
}

// UKeyBindChallenge issues a binding challenge for the authenticated account.
func (l *Logic) UKeyBindChallenge(ctx context.Context, p *authctx.Principal, in ukey.ChallengeRequest) (*ukey.Challenge, error) {
	if !l.UKey.Enabled() {
		return nil, errcode.FeatureDisabled
	}
	c, err := l.UKey.IssueChallenge(ctx, "bind", p.UserID, p.Username, in)
	if err != nil {
		return nil, mapUKeyError(err)
	}
	return c, nil
}

// UKeyLogin verifies the challenge signature, resolves the bound account and
// opens the same session type as the password flow.
func (l *Logic) UKeyLogin(ctx context.Context, in ukey.LoginRequest) (*LoginResult, error) {
	if !l.UKey.Enabled() {
		return nil, errcode.FeatureDisabled
	}
	if err := l.ukeyGuard(ctx, "ukey-login"); err != nil {
		return nil, err
	}
	meta, _ := authctx.ClientFrom(ctx)
	pres, err := l.UKey.Login(ctx, in)
	if err != nil {
		l.failIP(ctx, meta.IP)
		ev := failed(consts.ActionLoginFailed, "ukey", "certificate")
		ev.IP = meta.IP
		ev.UserAgent = meta.UserAgent
		ev.Detail = map[string]any{"method": "ukey", "reason": err.Error()}
		l.record(ctx, ev)
		return nil, mapUKeyError(err)
	}
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	user, err := store.UserByID(ctx, pres.UserID)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	if user == nil {
		return nil, errcode.UKeyNotBound
	}
	now := time.Now().UTC()
	if user.LockedUntil != nil && user.LockedUntil.After(now) {
		return nil, errcode.AccountLocked
	}
	if user.Status != consts.UserActive {
		return nil, errcode.AccountDisabled
	}
	roles, _, perms, err := l.PermissionsForUser(ctx, user.ID)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	codes := make([]string, 0, len(roles))
	for _, r := range roles {
		codes = append(codes, r.Code)
	}
	_ = store.ClearLoginFailures(ctx, user.Username)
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
	ev := event(consts.ActionLoginSuccess, "user", user.Username)
	ev.ActorID = user.ID
	ev.ActorName = user.Username
	ev.ActorRoles = codes
	ev.IP = meta.IP
	ev.UserAgent = meta.UserAgent
	ev.Detail = map[string]any{"method": "ukey", "certFingerprint": pres.Fingerprint}
	l.record(ctx, ev)

	profile := l.profileFrom(user, roles, perms, menus, bootstrap)
	if totpRow, err := store.UserTOTP(ctx, user.ID); err == nil && totpRow != nil {
		profile.TOTPEnabled = totpRow.Confirmed
	}
	return &LoginResult{
		Token: token, ExpiresAt: expiresAt,
		MustChangePassword: user.MustChangePassword,
		PasswordExpired:    l.passwordExpired(user.PasswordUpdatedAt),
		BootstrapRequired:  bootstrap,
		User:               profile,
	}, nil
}

// UKeyBind links the presented certificate to the current account.
func (l *Logic) UKeyBind(ctx context.Context, p *authctx.Principal, in ukey.BindRequest) (*ukey.Binding, error) {
	if !l.UKey.Enabled() {
		return nil, errcode.FeatureDisabled
	}
	b, err := l.UKey.Bind(ctx, p.UserID, p.Username, in)
	if err != nil {
		return nil, mapUKeyError(err)
	}
	ev := event(consts.ActionUKeyBound, "user", p.Username)
	ev.ActorID = p.UserID
	ev.ActorName = p.Username
	ev.Detail = map[string]any{"fingerprint": b.Fingerprint, "subject": b.Subject, "label": b.Label}
	l.record(ctx, ev)
	return b, nil
}

// UKeyBindings lists the current account's certificates.
func (l *Logic) UKeyBindings(ctx context.Context, p *authctx.Principal) ([]ukey.Binding, error) {
	if !l.UKey.Enabled() {
		return nil, errcode.FeatureDisabled
	}
	return l.UKey.List(p.UserID)
}

// UKeyUnbind removes one certificate from the current account.
func (l *Logic) UKeyUnbind(ctx context.Context, p *authctx.Principal, fingerprint string) error {
	if !l.UKey.Enabled() {
		return errcode.FeatureDisabled
	}
	if err := l.UKey.Unbind(p.UserID, fingerprint); err != nil {
		return mapUKeyError(err)
	}
	ev := event(consts.ActionUKeyUnbound, "user", p.Username)
	ev.ActorID = p.UserID
	ev.ActorName = p.Username
	ev.Detail = map[string]any{"fingerprint": fingerprint}
	l.record(ctx, ev)
	return nil
}

func (l *Logic) ukeyGuard(ctx context.Context, scope string) error {
	meta, _ := authctx.ClientFrom(ctx)
	if blocked, wait := l.Limiter.IsBlocked(meta.IP); blocked {
		return errcode.TooManyRequests.WithDetails(map[string]any{"retryAfterSeconds": int(wait.Seconds())})
	}
	if ok, wait := l.Limiter.Allow(scope+":"+meta.IP, 20, 20); !ok {
		return errcode.TooManyRequests.WithDetails(map[string]any{"retryAfterSeconds": int(wait.Seconds())})
	}
	return nil
}

func mapUKeyError(err error) error {
	switch {
	case err == nil:
		return nil
	case errors.Is(err, ukey.ErrDisabled):
		return errcode.FeatureDisabled
	case errors.Is(err, ukey.ErrCertRevoked):
		return errcode.UKeyCertRevoked
	case errors.Is(err, ukey.ErrCertExpired):
		return errcode.UKeyCertExpired
	case errors.Is(err, ukey.ErrRevocationStale), errors.Is(err, ukey.ErrOCSPUnavailable):
		return errcode.UKeyRevocationStale
	case errors.Is(err, ukey.ErrChallengeExpired), errors.Is(err, ukey.ErrChallengeInvalid):
		return errcode.UKeyChallengeExpired
	case errors.Is(err, ukey.ErrNotBound), errors.Is(err, ukey.ErrUsernameMismatch):
		return errcode.UKeyNotBound
	case errors.Is(err, ukey.ErrBindingConflict):
		return errcode.UKeyBindingConflict
	case errors.Is(err, ukey.ErrInvalidInput):
		return errcode.InvalidArgument.WithDetails(map[string]string{"ukey": "请求参数不合法"})
	default:
		return errcode.UKeyInvalid
	}
}
