// Package logic implements the M1 business rules. Handlers stay thin: they
// decode, call logic, and encode. Every rule that matters for compliance lives
// here so that it can be tested without HTTP.
package logic

import (
	"context"
	"encoding/base64"
	"errors"
	"strconv"
	"strings"
	"sync"
	"time"

	"gmcms.local/server/internal/app"
	"gmcms.local/server/internal/model/entity"
	"gmcms.local/server/internal/pkg/audit"
	"gmcms.local/server/internal/pkg/authctx"
	"gmcms.local/server/internal/pkg/consts"
	"gmcms.local/server/internal/pkg/errcode"
)

// Logic is the application service layer.
type Logic struct {
	*app.Env
	// importMu serialises async CSV workers so a large batch does not open
	// concurrent write transactions on the same database.
	importMu sync.Mutex
}

func New(env *app.Env) *Logic { return &Logic{Env: env} }

// SessionCookie is the cookie name carrying the opaque session token.
const SessionCookie = "gm_session"

// maxPageSize caps list endpoints.
const (
	defaultPageSize = 20
	maxPageSize     = 200
)

func normalizePage(page, size int) (offset, limit int) {
	if page <= 0 {
		page = 1
	}
	if size <= 0 {
		size = defaultPageSize
	}
	if size > maxPageSize {
		size = maxPageSize
	}
	return (page - 1) * size, size
}

// auditEvent is a small builder that keeps call sites readable.
func event(action, targetType, targetID string) audit.Event {
	return audit.Event{Action: action, TargetType: targetType, TargetID: targetID, Result: consts.ResultSuccess}
}

func failed(action, targetType, targetID string) audit.Event {
	return audit.Event{Action: action, TargetType: targetType, TargetID: targetID, Result: consts.ResultFailure}
}

// idStr formats an identifier for audit target fields.
func idStr(id int64) string { return strconv.FormatInt(id, 10) }

// decodeSecret accepts either an SM2 transport ciphertext or, when explicitly
// enabled for development and test environments, a plaintext value.
func (l *Logic) decodeSecret(cipherText, plain, field string) (string, error) {
	if cipherText != "" {
		raw, err := base64.StdEncoding.DecodeString(cipherText)
		if err != nil {
			return "", errcode.InvalidArgument.WithDetails(map[string]string{field: "密文必须为 base64"})
		}
		plainBytes, err := l.Crypto.SM2DecryptTransport(raw)
		if err != nil {
			return "", errcode.SM2DecryptFailed
		}
		return string(plainBytes), nil
	}
	if plain != "" {
		if !l.Cfg.Security.AllowPlaintextPassword || l.Cfg.IsProd() {
			return "", errcode.InvalidArgument.WithDetails(map[string]string{field: "必须使用 SM2 加密传输"})
		}
		return plain, nil
	}
	return "", errcode.InvalidArgument.WithDetails(map[string]string{field: "不能为空"})
}

// RoleCodes returns the role codes held by a user.
func (l *Logic) RoleCodes(ctx context.Context, userID int64) ([]entity.Role, []string, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, nil, errcode.InstallRequired
	}
	roles, err := store.UserRoles(ctx, userID)
	if err != nil {
		return nil, nil, err
	}
	codes := make([]string, 0, len(roles))
	for _, r := range roles {
		codes = append(codes, r.Code)
	}
	return roles, codes, nil
}

// effectiveRoleIDs expands role inheritance (child roles inherit parent menus
// and permissions).
func (l *Logic) effectiveRoleIDs(ctx context.Context, roles []entity.Role) ([]int64, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, err
	}
	seen := map[int64]bool{}
	out := []int64{}
	queue := append([]entity.Role{}, roles...)
	for len(queue) > 0 {
		r := queue[0]
		queue = queue[1:]
		if r.ID == 0 || seen[r.ID] {
			continue
		}
		seen[r.ID] = true
		out = append(out, r.ID)
		if r.ParentID > 0 {
			parent, err := store.RoleByID(ctx, r.ParentID)
			if err != nil {
				return nil, err
			}
			// Defence in depth for legacy rows: a custom role must never inherit
			// the super administrator or a three-admin role.
			if parent != nil && parent.Status == consts.StatusActive && !privilegedAncestor(parent.Code) {
				queue = append(queue, *parent)
			}
		}
	}
	return out, nil
}

// privilegedAncestor reports roles that must not be inherited as a parent.
func privilegedAncestor(code string) bool {
	if code == consts.RoleSuperAdmin {
		return true
	}
	for _, c := range consts.ThreeAdminRoles {
		if code == c {
			return true
		}
	}
	return false
}

// PermissionsForUser unions permissions across all effective roles.
func (l *Logic) PermissionsForUser(ctx context.Context, userID int64) ([]entity.Role, []string, map[string]bool, error) {
	roles, codes, err := l.RoleCodes(ctx, userID)
	if err != nil {
		return nil, nil, nil, err
	}
	store, err := l.MustStore()
	if err != nil {
		return nil, nil, nil, err
	}
	roleIDs, err := l.effectiveRoleIDs(ctx, roles)
	if err != nil {
		return nil, nil, nil, err
	}
	perms := map[string]bool{}
	for _, rid := range roleIDs {
		list, err := store.RolePermissions(ctx, rid)
		if err != nil {
			return nil, nil, nil, err
		}
		for _, p := range list {
			perms[p] = true
		}
	}
	return roles, codes, perms, nil
}

func hasRoleCode(codes []string, want string) bool {
	for _, c := range codes {
		if c == want {
			return true
		}
	}
	return false
}

// adminRoleCode returns the three-member role held by the codes, if any.
func adminRoleCode(codes []string) string {
	for _, code := range consts.ThreeAdminRoles {
		if hasRoleCode(codes, code) {
			return code
		}
	}
	return ""
}

func (l *Logic) record(ctx context.Context, ev audit.Event) { l.Record(ctx, ev) }

// clientMeta is used by handlers to hydrate the context.
func ClientMeta(ip, ua string) authctx.ClientMeta {
	return authctx.ClientMeta{IP: ip, UserAgent: ua}
}

// MenuNode is a menu tree node returned to the SPA for module registration.
type MenuNode struct {
	ID        int64      `json:"id"`
	ParentID  int64      `json:"parentId"`
	Code      string     `json:"code"`
	Name      string     `json:"name"`
	Path      string     `json:"path"`
	Component string     `json:"component"`
	Icon      string     `json:"icon"`
	Type      string     `json:"type"`
	Sort      int        `json:"sort"`
	Visible   bool       `json:"visible"`
	Module    string     `json:"module"`
	Children  []MenuNode `json:"children"`
}

func buildMenuTree(menus []entity.Menu) []MenuNode {
	nodes := make(map[int64]*MenuNode, len(menus))
	for _, m := range menus {
		nodes[m.ID] = &MenuNode{
			ID: m.ID, ParentID: m.ParentID, Code: m.Code, Name: m.Name, Path: m.Path,
			Component: m.Component, Icon: m.Icon, Type: m.Type, Sort: m.Sort,
			Visible: m.Visible, Module: m.Module, Children: []MenuNode{},
		}
	}
	roots := []*MenuNode{}
	for _, m := range menus {
		node := nodes[m.ID]
		if m.ParentID != 0 {
			if parent, ok := nodes[m.ParentID]; ok {
				parent.Children = append(parent.Children, *node)
				continue
			}
		}
		roots = append(roots, node)
	}
	sortNodes(roots)
	out := make([]MenuNode, 0, len(roots))
	for _, n := range roots {
		sortNodesPtr(n)
		out = append(out, *n)
	}
	return out
}

func sortNodes(nodes []*MenuNode) {
	for i := 0; i < len(nodes); i++ {
		for j := i + 1; j < len(nodes); j++ {
			if nodes[j].Sort < nodes[i].Sort {
				nodes[i], nodes[j] = nodes[j], nodes[i]
			}
		}
	}
}

func sortNodesPtr(n *MenuNode) {
	for i := 0; i < len(n.Children); i++ {
		for j := i + 1; j < len(n.Children); j++ {
			if n.Children[j].Sort < n.Children[i].Sort {
				n.Children[i], n.Children[j] = n.Children[j], n.Children[i]
			}
		}
	}
	for i := range n.Children {
		sortNodesPtr(&n.Children[i])
	}
}

// Tree returns all active seed/registered menus as a tree.
func (l *Logic) MenuTree(ctx context.Context) ([]MenuNode, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	menus, err := store.ListMenus(ctx)
	if err != nil {
		return nil, err
	}
	active := make([]entity.Menu, 0, len(menus))
	for _, m := range menus {
		if m.Status == consts.StatusActive {
			active = append(active, m)
		}
	}
	return buildMenuTree(active), nil
}

// UserMenuTree returns the menus granted to a user's roles.
func (l *Logic) UserMenuTree(ctx context.Context, userID int64) ([]MenuNode, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	roles, _, err := l.RoleCodes(ctx, userID)
	if err != nil {
		return nil, err
	}
	roleIDs, err := l.effectiveRoleIDs(ctx, roles)
	if err != nil {
		return nil, err
	}
	menuSet := map[int64]bool{}
	for _, rid := range roleIDs {
		ids, err := store.RoleMenuIDs(ctx, rid)
		if err != nil {
			return nil, err
		}
		for _, id := range ids {
			menuSet[id] = true
		}
	}
	ids := make([]int64, 0, len(menuSet))
	for id := range menuSet {
		ids = append(ids, id)
	}
	menus, err := store.MenusByIDs(ctx, ids)
	if err != nil {
		return nil, err
	}
	// Include missing ancestors so the tree never loses a parent node.
	all, err := store.ListMenus(ctx)
	if err != nil {
		return nil, err
	}
	byID := map[int64]entity.Menu{}
	for _, m := range all {
		byID[m.ID] = m
	}
	selected := map[int64]bool{}
	for _, m := range menus {
		selected[m.ID] = true
	}
	for _, m := range menus {
		parent := m.ParentID
		for parent != 0 && !selected[parent] {
			p, ok := byID[parent]
			if !ok {
				break
			}
			selected[p.ID] = true
			menus = append(menus, p)
			parent = p.ParentID
		}
	}
	if len(menus) == 0 {
		return []MenuNode{}, nil
	}
	return buildMenuTree(menus), nil
}

// Expired reports whether a password must be changed.
func (l *Logic) passwordExpired(updatedAt time.Time) bool {
	return l.Policy().Expired(updatedAt, time.Now().UTC())
}

// Now returns the current UTC time truncated to milliseconds.
func Now() time.Time { return time.Now().UTC().Truncate(time.Millisecond) }

func asAPIError(err error, fallback *errcode.Error) error {
	if err == nil {
		return nil
	}
	var apiErr *errcode.Error
	if errors.As(err, &apiErr) {
		return apiErr
	}
	return fallback.Wrap(err)
}

func splitCodes(joined string) []string {
	if strings.TrimSpace(joined) == "" {
		return nil
	}
	return strings.Split(joined, ",")
}
