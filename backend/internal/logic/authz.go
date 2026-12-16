package logic

import (
	"context"
	"strconv"
	"strings"

	"gmcms.local/server/internal/dao"
	"gmcms.local/server/internal/model/entity"
	"gmcms.local/server/internal/pkg/authctx"
	"gmcms.local/server/internal/pkg/consts"
	"gmcms.local/server/internal/pkg/errcode"
)

// Data scope values allowed by AUTHZ-02.
const (
	DataScopeAll     = "all"
	DataScopeDept    = "dept"
	DataScopeSubtree = "subtree"
	DataScopeSelf    = "self"
	DataScopeCustom  = "custom"
)

// RoleDataScopeView is the configured range of one role.
type RoleDataScopeView struct {
	RoleID        int64   `json:"roleId"`
	RoleCode      string  `json:"roleCode"`
	RoleName      string  `json:"roleName"`
	Scope         string  `json:"scope"`
	CustomDeptIDs []int64 `json:"customDeptIds"`
	UpdatedBy     string  `json:"updatedBy,omitempty"`
	UpdatedAt     string  `json:"updatedAt,omitempty"`
	Configured    bool    `json:"configured"`
}

// EffectiveScopeView explains the union range applied to the caller.
type EffectiveScopeView struct {
	Scope      string   `json:"scope"`
	All        bool     `json:"all"`
	DeptIDs    []int64  `json:"deptIds"`
	SelfUserID int64    `json:"selfUserId,omitempty"`
	Sources    []string `json:"sources"`
}

func parseDeptIDs(raw string) []int64 {
	out := []int64{}
	for _, part := range strings.Split(raw, ",") {
		part = strings.TrimSpace(part)
		if part == "" {
			continue
		}
		id, err := strconv.ParseInt(part, 10, 64)
		if err == nil && id > 0 {
			out = append(out, id)
		}
	}
	return out
}

func joinDeptIDs(ids []int64) string {
	parts := make([]string, 0, len(ids))
	seen := map[int64]bool{}
	for _, id := range ids {
		if id <= 0 || seen[id] {
			continue
		}
		seen[id] = true
		parts = append(parts, strconv.FormatInt(id, 10))
	}
	return strings.Join(parts, ",")
}

func validDataScope(scope string) bool {
	switch scope {
	case DataScopeAll, DataScopeDept, DataScopeSubtree, DataScopeSelf, DataScopeCustom:
		return true
	}
	return false
}

// resolveDataScope computes the union row-level range granted by the caller's
// effective roles. Roles without a configured row keep the historical
// unrestricted behaviour; this is surfaced in the configuration API.
func (l *Logic) resolveDataScope(ctx context.Context, p *authctx.Principal) (*dao.ScopeFilter, *EffectiveScopeView, error) {
	if p == nil {
		return &dao.ScopeFilter{All: true}, &EffectiveScopeView{Scope: DataScopeAll, All: true}, nil
	}
	store, err := l.MustStore()
	if err != nil {
		return nil, nil, errcode.InstallRequired
	}
	view := &EffectiveScopeView{Scope: DataScopeSelf, DeptIDs: []int64{}, Sources: []string{}}
	if hasRoleCode(p.Roles, consts.RoleSuperAdmin) {
		view.Scope, view.All = DataScopeAll, true
		view.Sources = append(view.Sources, consts.RoleSuperAdmin)
		return &dao.ScopeFilter{All: true}, view, nil
	}
	roles, _, err := l.RoleCodes(ctx, p.UserID)
	if err != nil {
		return nil, nil, errcode.Internal.Wrap(err)
	}
	ids, err := l.effectiveRoleIDs(ctx, roles)
	if err != nil {
		return nil, nil, errcode.Internal.Wrap(err)
	}
	deptSet := map[int64]bool{}
	anyConfigured := false
	anyAll := false
	anySelf := false
	for _, rid := range ids {
		cfg, err := store.RoleDataScope(ctx, rid)
		if err != nil {
			return nil, nil, errcode.Internal.Wrap(err)
		}
		if cfg == nil {
			continue
		}
		anyConfigured = true
		view.Sources = append(view.Sources, strconv.FormatInt(rid, 10)+":"+cfg.Scope)
		switch cfg.Scope {
		case DataScopeAll:
			anyAll = true
		case DataScopeDept:
			if p.DeptID > 0 {
				deptSet[p.DeptID] = true
			}
		case DataScopeSubtree:
			if p.DeptID > 0 {
				sub, err := store.DepartmentSubtreeIDs(ctx, p.DeptID)
				if err != nil {
					return nil, nil, errcode.Internal.Wrap(err)
				}
				for _, id := range sub {
					deptSet[id] = true
				}
			}
		case DataScopeCustom:
			for _, id := range parseDeptIDs(cfg.CustomDeptIDs) {
				deptSet[id] = true
			}
		case DataScopeSelf:
			anySelf = true
		}
	}
	if !anyConfigured {
		// Secure default: an unconfigured role may only touch its own user. Built-in
		// administrator roles receive an explicit "all" row during seeding.
		view.Scope = DataScopeSelf
		view.SelfUserID = p.UserID
		view.Sources = append(view.Sources, "default:self")
		return &dao.ScopeFilter{SelfUserID: p.UserID}, view, nil
	}
	if anyAll {
		view.Scope, view.All = DataScopeAll, true
		return &dao.ScopeFilter{All: true}, view, nil
	}
	for id := range deptSet {
		view.DeptIDs = append(view.DeptIDs, id)
	}
	filter := &dao.ScopeFilter{DeptIDs: view.DeptIDs}
	if anySelf {
		filter.SelfUserID = p.UserID
		view.SelfUserID = p.UserID
	}
	switch {
	case len(view.DeptIDs) > 0 && anySelf:
		view.Scope = "dept+self"
	case len(view.DeptIDs) > 0:
		view.Scope = DataScopeDept
	default:
		view.Scope = DataScopeSelf
	}
	return filter, view, nil
}

// EffectiveDataScope returns the caller's resolved range for display.
func (l *Logic) EffectiveDataScope(ctx context.Context, p *authctx.Principal) (*EffectiveScopeView, error) {
	_, view, err := l.resolveDataScope(ctx, p)
	return view, err
}

// ListRoleDataScopes lists configured scopes for all roles.
func (l *Logic) ListRoleDataScopes(ctx context.Context) ([]RoleDataScopeView, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	roles, err := store.ListRoles(ctx)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	configs, err := store.ListRoleDataScopes(ctx)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	byRole := map[int64]entity.RoleDataScope{}
	for _, c := range configs {
		byRole[c.RoleID] = c
	}
	out := make([]RoleDataScopeView, 0, len(roles))
	for _, r := range roles {
		item := RoleDataScopeView{RoleID: r.ID, RoleCode: r.Code, RoleName: r.Name, Scope: DataScopeAll, CustomDeptIDs: []int64{}}
		if c, ok := byRole[r.ID]; ok {
			item.Scope = c.Scope
			item.CustomDeptIDs = parseDeptIDs(c.CustomDeptIDs)
			item.UpdatedBy = c.UpdatedBy
			item.UpdatedAt = c.UpdatedAt.Format("2006-01-02T15:04:05Z07:00")
			item.Configured = true
		}
		out = append(out, item)
	}
	return out, nil
}

// RoleDataScope returns one role's configured range.
func (l *Logic) RoleDataScope(ctx context.Context, roleID int64) (*RoleDataScopeView, error) {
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
	item := &RoleDataScopeView{RoleID: role.ID, RoleCode: role.Code, RoleName: role.Name, Scope: DataScopeAll, CustomDeptIDs: []int64{}}
	cfg, err := store.RoleDataScope(ctx, roleID)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	if cfg != nil {
		item.Scope = cfg.Scope
		item.CustomDeptIDs = parseDeptIDs(cfg.CustomDeptIDs)
		item.UpdatedBy = cfg.UpdatedBy
		item.UpdatedAt = cfg.UpdatedAt.Format("2006-01-02T15:04:05Z07:00")
		item.Configured = true
	}
	return item, nil
}

// SetRoleDataScopeInput configures a role's row-level range.
type SetRoleDataScopeInput struct {
	Scope         string  `json:"scope"`
	CustomDeptIDs []int64 `json:"customDeptIds"`
}

// SetRoleDataScope updates a role's range and audits the change.
func (l *Logic) SetRoleDataScope(ctx context.Context, p *authctx.Principal, roleID int64, in SetRoleDataScopeInput) (*RoleDataScopeView, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	scope := strings.TrimSpace(in.Scope)
	if !validDataScope(scope) {
		return nil, errcode.InvalidArgument.WithDetails(map[string]string{"scope": "仅支持 all/dept/subtree/self/custom"})
	}
	role, err := store.RoleByID(ctx, roleID)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	if role == nil {
		return nil, errcode.NotFound
	}
	if role.Code == consts.RoleSuperAdmin {
		return nil, errcode.InvalidArgument.WithDetails(map[string]string{"roleId": "初始超级管理员固定为全部数据范围"})
	}
	if scope == DataScopeCustom {
		if len(in.CustomDeptIDs) == 0 {
			return nil, errcode.InvalidArgument.WithDetails(map[string]string{"customDeptIds": "自定义范围必须至少选择一个组织"})
		}
		for _, id := range in.CustomDeptIDs {
			dept, err := store.DepartmentByID(ctx, id)
			if err != nil {
				return nil, errcode.Internal.Wrap(err)
			}
			if dept == nil {
				return nil, errcode.InvalidArgument.WithDetails(map[string]any{"customDeptIds": "包含不存在的组织", "deptId": id})
			}
		}
	}
	previous, _ := store.RoleDataScope(ctx, roleID)
	if err := store.SetRoleDataScope(ctx, store.DB, roleID, scope, joinDeptIDs(in.CustomDeptIDs), p.Username, Now()); err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	ev := event(consts.ActionDataScopeUpdated, "role", role.Code)
	ev.Detail = map[string]any{
		"roleId": roleID, "scope": scope, "customDeptIds": in.CustomDeptIDs,
		"previous": previous,
	}
	l.record(ctx, ev)
	return l.RoleDataScope(ctx, roleID)
}

// scopeAllowsUser reports whether a single user row is inside the caller range.
func (l *Logic) scopeAllowsUser(ctx context.Context, p *authctx.Principal, user *entity.User) (bool, error) {
	filter, _, err := l.resolveDataScope(ctx, p)
	if err != nil {
		return false, err
	}
	if filter == nil || filter.All {
		return true, nil
	}
	if filter.SelfUserID > 0 && filter.SelfUserID == user.ID {
		return true, nil
	}
	for _, id := range filter.DeptIDs {
		if id == user.DeptID {
			return true, nil
		}
	}
	return false, nil
}

// ensureUserInScope rejects object-level writes outside the caller's data
// range before any mutation happens.
func (l *Logic) ensureUserInScope(ctx context.Context, p *authctx.Principal, user *entity.User) error {
	if p == nil {
		return errcode.Unauthenticated
	}
	allowed, err := l.scopeAllowsUser(ctx, p, user)
	if err != nil {
		return err
	}
	if allowed {
		return nil
	}
	ev := failed(consts.ActionAccessDenied, "user", idStr(user.ID))
	ev.RiskLevel = consts.RiskMedium
	ev.Detail = map[string]any{"reason": "data_scope", "userId": user.ID, "actor": p.Username}
	l.record(ctx, ev)
	return errcode.PermissionDenied.WithDetails(map[string]string{"reason": "目标用户不在当前数据权限范围内"})
}

// RelationView is the authorization relation of one role.
type RelationView struct {
	Role        RoleBrief          `json:"role"`
	Permissions []string           `json:"permissions"`
	MenuCodes   []string           `json:"menuCodes"`
	Users       []dao.RelationUser `json:"users"`
}

// AuthorizationRelations returns role -> permission/menu/user relations (O01).
func (l *Logic) AuthorizationRelations(ctx context.Context, roleID int64) (*RelationView, error) {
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
	perms, err := store.RolePermissions(ctx, roleID)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	menuIDs, err := store.RoleMenuIDs(ctx, roleID)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	menuCodes := []string{}
	if len(menuIDs) > 0 {
		menus, err := store.MenusByIDs(ctx, menuIDs)
		if err != nil {
			return nil, errcode.Internal.Wrap(err)
		}
		for _, m := range menus {
			menuCodes = append(menuCodes, m.Code)
		}
	}
	users, err := store.UsersByRoleID(ctx, roleID, 50)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	out := &RelationView{
		Role:        RoleBrief{ID: role.ID, Code: role.Code, Name: role.Name},
		Permissions: perms, MenuCodes: menuCodes, Users: users,
	}
	return out, nil
}

// ResourceItem is one permission resource with the roles holding it.
type ResourceItem struct {
	Code        string   `json:"code"`
	Name        string   `json:"name"`
	Module      string   `json:"module"`
	Description string   `json:"description"`
	Roles       []string `json:"roles"`
}

// AuthorizationResources lists the permission catalogue and role mapping.
func (l *Logic) AuthorizationResources(ctx context.Context) ([]ResourceItem, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	perms, err := store.ListPermissions(ctx)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	roles, err := store.ListRoles(ctx)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	roleCodes := map[int64]string{}
	for _, r := range roles {
		roleCodes[r.ID] = r.Code
	}
	holders := map[string][]string{}
	mappings, err := store.AllRolePermissions(ctx)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	for _, m := range mappings {
		if code, ok := roleCodes[m.RoleID]; ok {
			holders[m.PermissionCode] = append(holders[m.PermissionCode], code)
		}
	}
	out := make([]ResourceItem, 0, len(perms))
	for _, p := range perms {
		out = append(out, ResourceItem{
			Code: p.Code, Name: p.Name, Module: p.Module, Description: p.Description, Roles: holders[p.Code],
		})
	}
	return out, nil
}

// PermissionDecision is the result of an explicit authorization check.
type PermissionDecision struct {
	Permission string   `json:"permission"`
	Allowed    bool     `json:"allowed"`
	Roles      []string `json:"roles"`
}

// CheckPermission evaluates one permission for the current principal.
func (l *Logic) CheckPermission(ctx context.Context, p *authctx.Principal, permission string) (*PermissionDecision, error) {
	permission = strings.TrimSpace(permission)
	if permission == "" {
		return nil, errcode.InvalidArgument.WithDetails(map[string]string{"permission": "不能为空"})
	}
	decision := &PermissionDecision{Permission: permission, Roles: []string{}}
	if p != nil && p.Has(permission) {
		decision.Allowed = true
	}
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	roles, _, err := l.RoleCodes(ctx, p.UserID)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	ids, err := l.effectiveRoleIDs(ctx, roles)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	byID := map[int64]string{}
	for _, r := range roles {
		byID[r.ID] = r.Code
	}
	for _, rid := range ids {
		perms, err := store.RolePermissions(ctx, rid)
		if err != nil {
			return nil, errcode.Internal.Wrap(err)
		}
		for _, code := range perms {
			if code == permission {
				if name, ok := byID[rid]; ok {
					decision.Roles = append(decision.Roles, name)
				} else {
					decision.Roles = append(decision.Roles, strconv.FormatInt(rid, 10))
				}
				decision.Allowed = true
			}
		}
	}
	return decision, nil
}

// RevokeAllSessions revokes every session of the caller, or of another user
// when the caller holds system:session:revoke and passes a userId.
func (l *Logic) RevokeAllSessions(ctx context.Context, p *authctx.Principal, targetUserID int64) (int64, error) {
	store, err := l.MustStore()
	if err != nil {
		return 0, errcode.InstallRequired
	}
	userID := p.UserID
	if targetUserID > 0 && targetUserID != p.UserID {
		if !p.Has(consts.PermSessionRevoke) {
			return 0, errcode.PermissionDenied.WithDetails(map[string]string{"reason": "不得吊销他人会话"})
		}
		userID = targetUserID
	}
	if err := store.RevokeSessionsForUser(ctx, store.DB, userID, "global_revoke"); err != nil {
		return 0, errcode.Internal.Wrap(err)
	}
	ev := event(consts.ActionSessionsRevoked, "user", idStr(userID))
	ev.RiskLevel = consts.RiskMedium
	ev.Detail = map[string]any{"userId": userID, "by": p.Username}
	l.record(ctx, ev)
	return userID, nil
}
