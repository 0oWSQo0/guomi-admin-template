package logic

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"reflect"
	"strconv"
	"strings"

	"gmcms.local/server/internal/dao"
	"gmcms.local/server/internal/pkg/authctx"
	"gmcms.local/server/internal/pkg/consts"
	"gmcms.local/server/internal/pkg/errcode"
)

// systemDefaultLayout is the P-09 baseline merged below role and user values.
func systemDefaultLayout() map[string]any {
	return map[string]any{
		"layout":  "side",
		"sidebar": map[string]any{"width": 240, "collapsed": false, "theme": "dark"},
		"tabs":    map[string]any{"enabled": true, "max": 12, "persist": true},
		"density": "comfortable",
		"radius":  8,
		"motion":  "standard",
		"watermark": map[string]any{
			"enabled": true,
			"fields":  []any{"name", "account", "time"},
		},
	}
}

// LayoutBootstrap is delivered on login and by GET /api/v1/layout/bootstrap.
// Layout is the effective merged view; UserLayer is only the user's own
// incremental override (never the whole snapshot), so later role changes keep
// applying to fields the user did not customise.
type LayoutBootstrap struct {
	Layout    map[string]any `json:"layout"`
	UserLayer map[string]any `json:"userLayer"`
	Version   string         `json:"version"`
	ETag      string         `json:"etag"`
	Sources   []string       `json:"sources"`
}

func deepMerge(dst, src map[string]any) {
	for k, v := range src {
		if sm, ok := v.(map[string]any); ok {
			if dm, ok := dst[k].(map[string]any); ok {
				deepMerge(dm, sm)
				continue
			}
			dst[k] = copyMap(sm)
			continue
		}
		dst[k] = v
	}
}

func copyMap(in map[string]any) map[string]any {
	out := make(map[string]any, len(in))
	for k, v := range in {
		if m, ok := v.(map[string]any); ok {
			out[k] = copyMap(m)
			continue
		}
		out[k] = v
	}
	return out
}

func decodeLayout(raw string) (map[string]any, error) {
	if strings.TrimSpace(raw) == "" {
		return map[string]any{}, nil
	}
	var m map[string]any
	if err := json.Unmarshal([]byte(raw), &m); err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	if m == nil {
		m = map[string]any{}
	}
	return m, nil
}

// normalizeLayout round-trips through JSON so int/float64 comparisons are
// stable between seeded defaults and decoded request bodies.
func normalizeLayout(m map[string]any) map[string]any {
	raw, err := json.Marshal(m)
	if err != nil {
		return m
	}
	var out map[string]any
	if err := json.Unmarshal(raw, &out); err != nil || out == nil {
		return map[string]any{}
	}
	return out
}

func flattenLayout(prefix string, v any, out map[string]any) {
	if m, ok := v.(map[string]any); ok {
		for k, child := range m {
			next := k
			if prefix != "" {
				next = prefix + "." + k
			}
			flattenLayout(next, child, out)
		}
		return
	}
	if prefix != "" {
		out[prefix] = v
	}
}

func unflattenLayout(flat map[string]any) map[string]any {
	out := map[string]any{}
	for path, value := range flat {
		parts := strings.Split(path, ".")
		cursor := out
		for i, part := range parts {
			if i == len(parts)-1 {
				cursor[part] = value
				break
			}
			next, ok := cursor[part].(map[string]any)
			if !ok {
				next = map[string]any{}
				cursor[part] = next
			}
			cursor = next
		}
	}
	return out
}

// layoutDiff keeps only leaf values supplied by the caller that differ from the
// role/system base. A client may therefore PUT its whole snapshot and the
// server still stores a true incremental user layer.
func layoutDiff(base, submitted map[string]any) map[string]any {
	flatBase := map[string]any{}
	flattenLayout("", normalizeLayout(base), flatBase)
	flatPatch := map[string]any{}
	flattenLayout("", normalizeLayout(submitted), flatPatch)
	diff := map[string]any{}
	for path, value := range flatPatch {
		if baseValue, ok := flatBase[path]; ok && reflect.DeepEqual(baseValue, value) {
			continue
		}
		diff[path] = value
	}
	return unflattenLayout(diff)
}

// layoutBaseForUser merges only the system baseline and role defaults.
func (l *Logic) layoutBaseForUser(ctx context.Context, userID int64) (map[string]any, []string, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, nil, errcode.InstallRequired
	}
	roles, err := store.UserRoles(ctx, userID)
	if err != nil {
		return nil, nil, errcode.Internal.Wrap(err)
	}
	roleIDs := make([]int64, 0, len(roles))
	for _, r := range roles {
		roleIDs = append(roleIDs, r.ID)
	}
	base := systemDefaultLayout()
	sources := []string{consts.LayoutSourceSystem}
	roleLayouts, err := store.RoleLayoutsByIDs(ctx, roleIDs)
	if err != nil {
		return nil, nil, errcode.Internal.Wrap(err)
	}
	for _, rl := range roleLayouts {
		patch, err := decodeLayout(rl.Layout)
		if err != nil {
			return nil, nil, err
		}
		deepMerge(base, patch)
		sources = append(sources, fmt.Sprintf("role:%d", rl.RoleID))
	}
	return base, sources, nil
}

// LayoutBootstrapForUser merges system > role > user preferences.
func (l *Logic) LayoutBootstrapForUser(ctx context.Context, userID int64) (*LayoutBootstrap, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	user, err := store.UserByID(ctx, userID)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	if user == nil {
		return nil, errcode.NotFound
	}
	base, sources, err := l.layoutBaseForUser(ctx, userID)
	if err != nil {
		return nil, err
	}
	userLayer := map[string]any{}
	if ul, err := store.UserLayout(ctx, userID); err != nil {
		return nil, errcode.Internal.Wrap(err)
	} else if ul != nil {
		stored, err := decodeLayout(ul.Preferences)
		if err != nil {
			return nil, err
		}
		// Heal legacy rows that persisted a whole snapshot: only differences
		// from the current base are treated as user intent.
		userLayer = layoutDiff(base, stored)
		sources = append(sources, consts.LayoutSourceUser)
	}
	merged := copyMap(base)
	deepMerge(merged, userLayer)
	// Watermark is mandatory and can never be switched off client-side.
	wm, _ := merged["watermark"].(map[string]any)
	if wm == nil {
		wm = map[string]any{"fields": []any{"name", "account", "time"}}
		merged["watermark"] = wm
	}
	wm["enabled"] = true
	wm["userCanDisable"] = false
	raw, err := json.Marshal(merged)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	sum := sha256.Sum256(raw)
	version := hex.EncodeToString(sum[:8])
	return &LayoutBootstrap{Layout: merged, UserLayer: userLayer, Version: version,
		ETag: `"` + version + `"`, Sources: sources}, nil
}

func layoutNumber(v any) (float64, bool) {
	switch n := v.(type) {
	case float64:
		return n, true
	case int:
		return float64(n), true
	case int64:
		return float64(n), true
	case json.Number:
		f, err := n.Float64()
		return f, err == nil
	default:
		return 0, false
	}
}

// validateLayoutPatch rejects unknown keys and out-of-range values.
func validateLayoutPatch(m map[string]any) error {
	allowed := map[string]bool{"layout": true, "sidebar": true, "tabs": true, "density": true,
		"radius": true, "motion": true, "watermark": true}
	for k := range m {
		if !allowed[k] {
			return errcode.InvalidArgument.WithDetails(map[string]string{"layout": "不支持的布局字段 " + k})
		}
	}
	if v, ok := m["layout"]; ok {
		s, _ := v.(string)
		switch s {
		case "side", "top", "dual", "mix":
		default:
			return errcode.InvalidArgument.WithDetails(map[string]string{"layout": "仅支持 side/top/dual/mix"})
		}
	}
	if v, ok := m["density"]; ok {
		s, _ := v.(string)
		if s != "compact" && s != "comfortable" {
			return errcode.InvalidArgument.WithDetails(map[string]string{"density": "仅支持 compact/comfortable"})
		}
	}
	if v, ok := m["motion"]; ok {
		s, _ := v.(string)
		if s != "full" && s != "standard" && s != "off" {
			return errcode.InvalidArgument.WithDetails(map[string]string{"motion": "仅支持 full/standard/off"})
		}
	}
	if v, ok := m["radius"]; ok {
		n, ok := layoutNumber(v)
		if !ok || n < 0 || n > 24 {
			return errcode.InvalidArgument.WithDetails(map[string]string{"radius": "取值范围 0-24"})
		}
	}
	if v, ok := m["sidebar"]; ok {
		sb, ok := v.(map[string]any)
		if !ok {
			return errcode.InvalidArgument.WithDetails(map[string]string{"sidebar": "必须为对象"})
		}
		if w, exists := sb["width"]; exists {
			n, ok := layoutNumber(w)
			if !ok || n < 180 || n > 360 {
				return errcode.InvalidArgument.WithDetails(map[string]string{"sidebar.width": "取值范围 180-360"})
			}
		}
		if theme, exists := sb["theme"]; exists {
			s, _ := theme.(string)
			if s != "dark" && s != "light" {
				return errcode.InvalidArgument.WithDetails(map[string]string{"sidebar.theme": "仅支持 dark/light"})
			}
		}
	}
	if v, ok := m["tabs"]; ok {
		tabs, ok := v.(map[string]any)
		if !ok {
			return errcode.InvalidArgument.WithDetails(map[string]string{"tabs": "必须为对象"})
		}
		if mx, exists := tabs["max"]; exists {
			n, ok := layoutNumber(mx)
			if !ok || n < 1 || n > 30 {
				return errcode.InvalidArgument.WithDetails(map[string]string{"tabs.max": "取值范围 1-30"})
			}
		}
	}
	if v, ok := m["watermark"]; ok {
		wm, ok := v.(map[string]any)
		if !ok {
			return errcode.InvalidArgument.WithDetails(map[string]string{"watermark": "必须为对象"})
		}
		if enabled, exists := wm["enabled"]; exists {
			b, _ := enabled.(bool)
			if !b {
				return errcode.InvalidArgument.WithDetails(map[string]string{"watermark.enabled": "敏感页面水印强制开启，用户不可关闭"})
			}
		}
	}
	return nil
}

// UpdateMyLayout stores the caller's incremental preference fragment.
func (l *Logic) UpdateMyLayout(ctx context.Context, p *authctx.Principal, patch map[string]any) (*LayoutBootstrap, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	if err := validateLayoutPatch(patch); err != nil {
		return nil, err
	}
	// userCanDisable is server-managed and must not become a stored override.
	if wm, ok := patch["watermark"].(map[string]any); ok {
		delete(wm, "userCanDisable")
	}
	base, _, err := l.layoutBaseForUser(ctx, p.UserID)
	if err != nil {
		return nil, err
	}
	layer := layoutDiff(base, patch)
	var raw []byte
	if len(layer) == 0 {
		if err := store.DeleteUserLayout(ctx, store.DB, p.UserID); err != nil {
			return nil, errcode.Internal.Wrap(err)
		}
		raw = []byte("{}")
	} else {
		raw, err = json.Marshal(layer)
		if err != nil {
			return nil, errcode.Internal.Wrap(err)
		}
		if err := store.Tx(ctx, func(q dao.Querier) error {
			_, err := store.PutUserLayout(ctx, q, p.UserID, string(raw), p.Username, Now())
			return err
		}); err != nil {
			return nil, errcode.Internal.Wrap(err)
		}
	}
	ev := event(consts.ActionLayoutUpdated, "user_layout", idStr(p.UserID))
	ev.Detail = map[string]any{"scope": "user", "userLayer": json.RawMessage(raw)}
	l.record(ctx, ev)
	return l.LayoutBootstrapForUser(ctx, p.UserID)
}

// ResetMyLayout removes the caller's override, returning to the role default.
func (l *Logic) ResetMyLayout(ctx context.Context, p *authctx.Principal) (*LayoutBootstrap, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	if err := store.DeleteUserLayout(ctx, store.DB, p.UserID); err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	ev := event(consts.ActionLayoutReset, "user_layout", idStr(p.UserID))
	ev.Detail = map[string]any{"scope": "user", "reason": "restore_role_default"}
	l.record(ctx, ev)
	return l.LayoutBootstrapForUser(ctx, p.UserID)
}

// RoleLayoutView is the role default plus the system baseline.
type RoleLayoutView struct {
	RoleID  int64          `json:"roleId"`
	Layout  map[string]any `json:"layout"`
	Version int64          `json:"version"`
	Source  string         `json:"source"`
}

// GetRoleLayout reads the server-side role default (empty means system).
func (l *Logic) GetRoleLayout(ctx context.Context, roleID int64) (*RoleLayoutView, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	if role, err := store.RoleByID(ctx, roleID); err != nil {
		return nil, errcode.Internal.Wrap(err)
	} else if role == nil {
		return nil, errcode.NotFound
	}
	rl, err := store.RoleLayout(ctx, roleID)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	view := &RoleLayoutView{RoleID: roleID, Layout: map[string]any{}, Source: consts.LayoutSourceSystem}
	if rl != nil {
		patch, err := decodeLayout(rl.Layout)
		if err != nil {
			return nil, err
		}
		view.Layout = patch
		view.Version = rl.Version
		view.Source = consts.LayoutSourceRole
	}
	return view, nil
}

// SetRoleLayout stores a role default and audits before/after.
func (l *Logic) SetRoleLayout(ctx context.Context, p *authctx.Principal, roleID int64, patch map[string]any) (*RoleLayoutView, error) {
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
	if err := validateLayoutPatch(patch); err != nil {
		return nil, err
	}
	raw, err := json.Marshal(patch)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	before, _ := store.RoleLayout(ctx, roleID)
	beforeRaw := ""
	if before != nil {
		beforeRaw = before.Layout
	}
	var version int64
	if err := store.Tx(ctx, func(q dao.Querier) error {
		v, err := store.PutRoleLayout(ctx, q, roleID, string(raw), p.Username, Now())
		version = v
		return err
	}); err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	ev := event(consts.ActionLayoutUpdated, "role_layout", idStr(roleID))
	detail := map[string]any{"scope": "role", "role": role.Code, "after": json.RawMessage(raw)}
	if beforeRaw != "" {
		detail["before"] = json.RawMessage(beforeRaw)
	}
	ev.Detail = detail
	l.record(ctx, ev)
	return &RoleLayoutView{RoleID: roleID, Layout: patch, Version: version, Source: consts.LayoutSourceRole}, nil
}

// ResetRoleLayout removes the role default so the system baseline applies.
func (l *Logic) ResetRoleLayout(ctx context.Context, p *authctx.Principal, roleID int64) (*RoleLayoutView, error) {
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
	before, _ := store.RoleLayout(ctx, roleID)
	if err := store.DeleteRoleLayout(ctx, store.DB, roleID); err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	ev := event(consts.ActionLayoutReset, "role_layout", idStr(roleID))
	ev.Detail = map[string]any{"scope": "role", "role": role.Code}
	if before != nil {
		ev.Detail["before"] = json.RawMessage(before.Layout)
	}
	l.record(ctx, ev)
	return &RoleLayoutView{RoleID: roleID, Layout: map[string]any{}, Version: 0, Source: consts.LayoutSourceSystem}, nil
}

// ForceResetUserLayout lets an administrator drop another user's override.
func (l *Logic) ForceResetUserLayout(ctx context.Context, p *authctx.Principal, userID int64) error {
	store, err := l.MustStore()
	if err != nil {
		return errcode.InstallRequired
	}
	user, err := store.UserByID(ctx, userID)
	if err != nil {
		return errcode.Internal.Wrap(err)
	}
	if user == nil {
		return errcode.NotFound
	}
	before, _ := store.UserLayout(ctx, userID)
	if err := store.DeleteUserLayout(ctx, store.DB, userID); err != nil {
		return errcode.Internal.Wrap(err)
	}
	ev := event(consts.ActionLayoutReset, "user_layout", strconv.FormatInt(userID, 10))
	ev.RiskLevel = consts.RiskMedium
	ev.Detail = map[string]any{"scope": "user", "target": user.Username, "forcedBy": p.Username}
	if before != nil {
		ev.Detail["before"] = json.RawMessage(before.Preferences)
	}
	l.record(ctx, ev)
	return nil
}
