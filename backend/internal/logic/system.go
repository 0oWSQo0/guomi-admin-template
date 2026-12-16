package logic

import (
	"context"
	"strconv"
	"strings"
	"time"

	"gmcms.local/server/internal/model/entity"
	"gmcms.local/server/internal/pkg/authctx"
	"gmcms.local/server/internal/pkg/consts"
	"gmcms.local/server/internal/pkg/cryptosvc"
	"gmcms.local/server/internal/pkg/errcode"
)

// SessionView is the API representation of a login session.
type SessionView struct {
	ID           int64      `json:"id"`
	UserID       int64      `json:"userId"`
	Username     string     `json:"username"`
	IP           string     `json:"ip"`
	UserAgent    string     `json:"userAgent"`
	CreatedAt    time.Time  `json:"createdAt"`
	LastSeenAt   time.Time  `json:"lastSeenAt"`
	ExpiresAt    time.Time  `json:"expiresAt"`
	RevokedAt    *time.Time `json:"revokedAt,omitempty"`
	RevokeReason string     `json:"revokeReason,omitempty"`
	Current      bool       `json:"current"`
}

// SessionList is a paginated session list.
type SessionList struct {
	Total int           `json:"total"`
	Page  int           `json:"page"`
	Size  int           `json:"size"`
	Items []SessionView `json:"items"`
}

// ListSessions returns sessions, optionally filtered by user.
func (l *Logic) ListSessions(ctx context.Context, p *authctx.Principal, userID int64, page, size int) (*SessionList, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	offset, limit := normalizePage(page, size)
	sessions, total, err := store.ListSessions(ctx, userID, offset, limit)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	out := make([]SessionView, 0, len(sessions))
	for _, s := range sessions {
		username := ""
		if u, err := store.UserByID(ctx, s.UserID); err == nil && u != nil {
			username = u.Username
		}
		out = append(out, SessionView{
			ID: s.ID, UserID: s.UserID, Username: username, IP: s.IP, UserAgent: s.UserAgent,
			CreatedAt: s.CreatedAt, LastSeenAt: s.LastSeenAt, ExpiresAt: s.ExpiresAt,
			RevokedAt: s.RevokedAt, RevokeReason: s.RevokeReason, Current: s.ID == p.SessionID,
		})
	}
	if page <= 0 {
		page = 1
	}
	return &SessionList{Total: total, Page: page, Size: limit, Items: out}, nil
}

// RevokeSession force-logs-out a session.
func (l *Logic) RevokeSession(ctx context.Context, actor *authctx.Principal, id int64) error {
	store, err := l.MustStore()
	if err != nil {
		return errcode.InstallRequired
	}
	sess, err := store.SessionByID(ctx, id)
	if err != nil {
		return errcode.Internal.Wrap(err)
	}
	if sess == nil {
		return errcode.NotFound
	}
	if sess.RevokedAt != nil {
		return nil
	}
	if err := store.RevokeSession(ctx, store.DB, id, "admin_revoke"); err != nil {
		return errcode.Internal.Wrap(err)
	}
	ev := event(consts.ActionSessionRevoked, "session", idStr(id))
	ev.RiskLevel = consts.RiskMedium
	ev.Detail = map[string]any{"userId": sess.UserID, "targetSession": id, "actorSession": actor.SessionID}
	l.record(ctx, ev)
	return nil
}

// ConfigItem is a security baseline parameter.
type ConfigItem struct {
	Key         string    `json:"key"`
	Value       string    `json:"value"`
	Description string    `json:"description"`
	UpdatedBy   string    `json:"updatedBy"`
	UpdatedAt   time.Time `json:"updatedAt"`
}

// ListConfigs returns all baseline parameters.
func (l *Logic) ListConfigs(ctx context.Context) ([]ConfigItem, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	items, err := store.ListConfigs(ctx)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	out := make([]ConfigItem, 0, len(items))
	for _, c := range items {
		out = append(out, ConfigItem{Key: c.Key, Value: c.Value, Description: c.Description, UpdatedBy: c.UpdatedBy, UpdatedAt: c.UpdatedAt})
	}
	return out, nil
}

type configRule struct {
	min, max int
	allowed  map[string]bool
}

var intConfigRules = map[string]configRule{
	"security.password.min_length":    {8, 64, nil},
	"security.password.expire_days":   {1, 180, nil},
	"security.password.history":       {1, 10, nil},
	"security.login.failure_limit":    {3, 10, nil},
	"security.login.lock_minutes":     {5, 60, nil},
	"security.session.idle_minutes":   {5, 60, nil},
	"security.session.absolute_hours": {1, 24, nil},
	"security.session.max_concurrent": {1, 5, nil},
	"audit.retention_days":            {180, 3650, nil},
	"audit.anchor_batch":              {10, 1000, nil},
}

var boolConfigKeys = map[string]bool{
	"security.password.allow_plaintext": true,
}

var readOnlyConfigKeys = map[string]bool{
	"system.version":             true,
	"system.bootstrap_completed": true,
	"crypto.provider":            true,
}

// UpdateConfig validates and persists one baseline parameter.
func (l *Logic) UpdateConfig(ctx context.Context, key, value, actor string) error {
	store, err := l.MustStore()
	if err != nil {
		return errcode.InstallRequired
	}
	key = strings.TrimSpace(key)
	value = strings.TrimSpace(value)
	if readOnlyConfigKeys[key] {
		return errcode.InvalidArgument.WithDetails(map[string]string{"key": "该参数只读"})
	}
	if rule, ok := intConfigRules[key]; ok {
		n, err := strconv.Atoi(value)
		if err != nil {
			return errcode.InvalidArgument.WithDetails(map[string]string{"value": "必须为整数"})
		}
		if n < rule.min || n > rule.max {
			return errcode.InvalidArgument.WithDetails(map[string]string{"value": "取值范围 " + strconv.Itoa(rule.min) + "-" + strconv.Itoa(rule.max)})
		}
	} else if boolConfigKeys[key] {
		if value != "true" && value != "false" {
			return errcode.InvalidArgument.WithDetails(map[string]string{"value": "仅支持 true/false"})
		}
		if key == "security.password.allow_plaintext" && value == "true" && l.Cfg.IsProd() {
			return errcode.InvalidArgument.WithDetails(map[string]string{"value": "生产模式禁止开启明文口令"})
		}
	} else {
		return errcode.InvalidArgument.WithDetails(map[string]string{"key": "未知或不允许修改的配置项"})
	}
	// BL-059: the audit record keeps the previous value so a parameter change is
	// fully traceable (before -> after).
	before := ""
	if configs, err := store.ListConfigs(ctx); err == nil {
		for _, c := range configs {
			if c.Key == key {
				before = c.Value
				break
			}
		}
	}
	if err := store.SetConfig(ctx, store.DB, key, value, actor, nil); err != nil {
		return errcode.Internal.Wrap(err)
	}
	if err := l.applyConfig(key, value); err != nil {
		return err
	}
	ev := event(consts.ActionConfigUpdated, "config", key)
	ev.RiskLevel = consts.RiskMedium
	ev.Detail = map[string]any{"key": key, "before": before, "after": value, "value": value}
	l.record(ctx, ev)
	return nil
}

// applyConfig hot-applies baseline values that the request path depends on.
func (l *Logic) applyConfig(key, value string) error {
	n, _ := strconv.Atoi(value)
	switch key {
	case "security.password.min_length":
		p := l.Policy()
		p.MinLength = n
		l.SetPolicy(p)
		l.Cfg.Security.PasswordMinLength = n
	case "security.password.expire_days":
		p := l.Policy()
		p.ExpireDays = n
		l.SetPolicy(p)
		l.Cfg.Security.PasswordExpireDays = n
	case "security.password.history":
		p := l.Policy()
		p.History = n
		l.SetPolicy(p)
		l.Cfg.Security.PasswordHistory = n
	case "security.login.failure_limit":
		l.Cfg.Security.LoginFailureLimit = n
	case "security.login.lock_minutes":
		l.Cfg.Security.LoginLockMinutes = n
	case "security.session.idle_minutes":
		l.Cfg.Security.SessionIdleMinutes = n
	case "security.session.absolute_hours":
		l.Cfg.Security.SessionAbsoluteHours = n
	case "security.session.max_concurrent":
		l.Cfg.Security.MaxConcurrentSessions = n
	case "security.password.allow_plaintext":
		l.Cfg.Security.AllowPlaintextPassword = value == "true"
	}
	return nil
}

// LoadBaseline applies persisted security parameters at startup so that
// administrator changes survive restarts.
func (l *Logic) LoadBaseline(ctx context.Context) error {
	store := l.Store()
	if store == nil {
		return nil
	}
	items, err := store.ListConfigs(ctx)
	if err != nil {
		return err
	}
	for _, item := range items {
		if _, ok := intConfigRules[item.Key]; ok {
			_ = l.applyConfig(item.Key, item.Value)
			continue
		}
		// Transport plaintext policy is deployment-scoped: the config file and
		// environment remain authoritative so a database row can never weaken
		// or silently re-enable plaintext transport.
		if item.Key == "security.password.allow_plaintext" {
			continue
		}
		if boolConfigKeys[item.Key] {
			_ = l.applyConfig(item.Key, item.Value)
		}
	}
	return nil
}

// LicenseView is the API representation of the license.
type LicenseView struct {
	LicenseType string     `json:"licenseType"`
	LicensedTo  string     `json:"licensedTo"`
	MaxUsers    int        `json:"maxUsers"`
	ExpiresAt   *time.Time `json:"expiresAt,omitempty"`
	ImportedBy  string     `json:"importedBy"`
	ImportedAt  time.Time  `json:"importedAt"`
	HasKey      bool       `json:"hasKey"`
	Expired     bool       `json:"expired"`
	UserCount   int        `json:"userCount"`
}

// GetLicense returns the current license.
func (l *Logic) GetLicense(ctx context.Context) (*LicenseView, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	lic, err := store.LatestLicense(ctx)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	count, _ := store.CountUsers(ctx)
	if lic == nil {
		return &LicenseView{LicenseType: "none", UserCount: count}, nil
	}
	return &LicenseView{
		LicenseType: lic.LicenseType, LicensedTo: lic.LicensedTo, MaxUsers: lic.MaxUsers,
		ExpiresAt: lic.ExpiresAt, ImportedBy: lic.ImportedBy, ImportedAt: lic.ImportedAt,
		HasKey: lic.LicenseKey != "", Expired: lic.ExpiresAt != nil && time.Now().After(*lic.ExpiresAt),
		UserCount: count,
	}, nil
}

// LicenseInput imports a license.
type LicenseInput struct {
	LicenseType string `json:"licenseType"`
	LicensedTo  string `json:"licensedTo"`
	MaxUsers    int    `json:"maxUsers"`
	ExpiresAt   string `json:"expiresAt"`
	LicenseKey  string `json:"licenseKey"`
}

// ImportLicense stores an encrypted license key.
func (l *Logic) ImportLicense(ctx context.Context, p *authctx.Principal, in LicenseInput) (*LicenseView, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	licenseType := strings.TrimSpace(in.LicenseType)
	if licenseType == "" || len(licenseType) > 32 {
		return nil, errcode.InvalidArgument.WithDetails(map[string]string{"licenseType": "不能为空且不超过 32 位"})
	}
	if strings.TrimSpace(in.LicenseKey) == "" {
		return nil, errcode.InvalidArgument.WithDetails(map[string]string{"licenseKey": "不能为空"})
	}
	if in.MaxUsers < 0 {
		return nil, errcode.InvalidArgument.WithDetails(map[string]string{"maxUsers": "不得为负数"})
	}
	var expires *time.Time
	if strings.TrimSpace(in.ExpiresAt) != "" {
		t, err := time.Parse(time.RFC3339, in.ExpiresAt)
		if err != nil {
			return nil, errcode.InvalidArgument.WithDetails(map[string]string{"expiresAt": "必须为 RFC3339 时间"})
		}
		t = t.UTC()
		expires = &t
	}
	encrypted, err := l.Crypto.Encrypt(cryptosvc.PurposeConfigSecret, []byte(in.LicenseKey))
	if err != nil {
		return nil, errcode.CryptoUnavailable.Wrap(err)
	}
	lic := entity.License{
		LicenseType: licenseType, LicensedTo: strings.TrimSpace(in.LicensedTo), MaxUsers: in.MaxUsers,
		ExpiresAt: expires, LicenseKey: encrypted, ImportedBy: p.Username, ImportedAt: Now(),
	}
	if err := store.InsertLicense(ctx, store.DB, lic); err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	ev := event(consts.ActionLicenseImported, "license", licenseType)
	ev.RiskLevel = consts.RiskMedium
	ev.Detail = map[string]any{"maxUsers": in.MaxUsers, "expiresAt": in.ExpiresAt}
	l.record(ctx, ev)
	return l.GetLicense(ctx)
}
