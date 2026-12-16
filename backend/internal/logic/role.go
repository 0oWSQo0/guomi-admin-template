package logic

import (
	"context"
	"regexp"
	"strings"

	"gmcms.local/server/internal/dao"
	"gmcms.local/server/internal/model/entity"
	"gmcms.local/server/internal/pkg/authctx"
	"gmcms.local/server/internal/pkg/consts"
	"gmcms.local/server/internal/pkg/errcode"
)

var roleCodePattern = regexp.MustCompile(`^[a-z][a-z0-9_]{1,31}$`)

// RoleView is the API representation of a role.
type RoleView struct {
	ID           int64    `json:"id"`
	ParentID     int64    `json:"parentId"`
	Code         string   `json:"code"`
	Name         string   `json:"name"`
	Description  string   `json:"description"`
	Builtin      bool     `json:"builtin"`
	Status       string   `json:"status"`
	TOTPRequired bool     `json:"totpRequired"`
	UserCount    int      `json:"userCount"`
	Permissions  []string `json:"permissions,omitempty"`
	MenuIDs      []int64  `json:"menuIds,omitempty"`
}

// ListRoles returns all roles.
func (l *Logic) ListRoles(ctx context.Context) ([]RoleView, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	roles, err := store.ListRoles(ctx)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	out := make([]RoleView, 0, len(roles))
	for _, r := range roles {
		count, _ := store.CountUsersWithRole(ctx, r.ID)
		out = append(out, RoleView{
			ID: r.ID, ParentID: r.ParentID, Code: r.Code, Name: r.Name, Description: r.Description,
			Builtin: r.Builtin, Status: r.Status, TOTPRequired: r.TOTPRequired, UserCount: count,
		})
	}
	return out, nil
}

// GetRole returns one role with its permissions and menus.
func (l *Logic) GetRole(ctx context.Context, id int64) (*RoleView, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	role, err := store.RoleByID(ctx, id)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	if role == nil {
		return nil, errcode.NotFound
	}
	perms, err := store.RolePermissions(ctx, id)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	menus, err := store.RoleMenuIDs(ctx, id)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	count, _ := store.CountUsersWithRole(ctx, id)
	view := &RoleView{
		ID: role.ID, ParentID: role.ParentID, Code: role.Code, Name: role.Name, Description: role.Description,
		Builtin: role.Builtin, Status: role.Status, TOTPRequired: role.TOTPRequired, UserCount: count, Permissions: perms, MenuIDs: menus,
	}
	return view, nil
}

// RoleInput creates or updates a role.
type RoleInput struct {
	Code        string `json:"code"`
	Name        string `json:"name"`
	Description string `json:"description"`
	ParentID    int64  `json:"parentId"`
}

// CreateRole creates a custom role.
func (l *Logic) CreateRole(ctx context.Context, in RoleInput) (*RoleView, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	code := strings.TrimSpace(in.Code)
	if !roleCodePattern.MatchString(code) {
		return nil, errcode.InvalidArgument.WithDetails(map[string]string{"code": "2-32 位小写字母开头的标识，仅允许小写字母、数字与下划线"})
	}
	name := strings.TrimSpace(in.Name)
	if name == "" || len([]rune(name)) > 64 {
		return nil, errcode.InvalidArgument.WithDetails(map[string]string{"name": "不能为空且不超过 64 字"})
	}
	if in.ParentID > 0 {
		parent, err := store.RoleByID(ctx, in.ParentID)
		if err != nil {
			return nil, errcode.Internal.Wrap(err)
		}
		if parent == nil {
			return nil, errcode.InvalidArgument.WithDetails(map[string]string{"parentId": "父角色不存在"})
		}
		if privilegedAncestor(parent.Code) {
			return nil, errcode.InvalidArgument.WithDetails(map[string]string{"parentId": "父角色不能是超级管理员或三员角色"})
		}
	}
	now := Now()
	role := &entity.Role{
		ParentID: in.ParentID, Code: code, Name: name, Description: strings.TrimSpace(in.Description),
		Status: consts.StatusActive, TOTPRequired: l.totpRequiredByDefault(), CreatedAt: now, UpdatedAt: now,
	}
	id, err := store.InsertRole(ctx, store.DB, role)
	if err != nil {
		if isDup(err) {
			return nil, errcode.Conflict.WithDetails(map[string]string{"code": "角色标识已存在"})
		}
		return nil, errcode.Internal.Wrap(err)
	}
	ev := event(consts.ActionRoleCreated, "role", code)
	ev.Detail = map[string]any{"roleId": id}
	l.record(ctx, ev)
	return l.GetRole(ctx, id)
}

func isDup(err error) bool {
	return dao.IsDuplicate(err)
}

// UpdateRole edits role metadata and inheritance.
func (l *Logic) UpdateRole(ctx context.Context, id int64, in RoleInput) (*RoleView, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	role, err := store.RoleByID(ctx, id)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	if role == nil {
		return nil, errcode.NotFound
	}
	name := strings.TrimSpace(in.Name)
	if name == "" || len([]rune(name)) > 64 {
		return nil, errcode.InvalidArgument.WithDetails(map[string]string{"name": "不能为空且不超过 64 字"})
	}
	if in.ParentID == id {
		return nil, errcode.InvalidArgument.WithDetails(map[string]string{"parentId": "角色不能以自身为父角色"})
	}
	if in.ParentID > 0 {
		cursor := in.ParentID
		for depth := 0; cursor != 0 && depth < 16; depth++ {
			if cursor == id {
				return nil, errcode.InvalidArgument.WithDetails(map[string]string{"parentId": "角色继承关系存在循环"})
			}
			parent, err := store.RoleByID(ctx, cursor)
			if err != nil {
				return nil, errcode.Internal.Wrap(err)
			}
			if parent == nil {
				return nil, errcode.InvalidArgument.WithDetails(map[string]string{"parentId": "父角色不存在"})
			}
			if privilegedAncestor(parent.Code) {
				return nil, errcode.InvalidArgument.WithDetails(map[string]string{"parentId": "父角色链不能包含超级管理员或三员角色"})
			}
			cursor = parent.ParentID
		}
	}
	if in.ParentID != role.ParentID {
		// A new inheritance edge must not merge two member duties into one
		// effective permission set.
		own, err := store.RolePermissions(ctx, id)
		if err != nil {
			return nil, errcode.Internal.Wrap(err)
		}
		inherited, err := l.effectivePermissionCodes(ctx, store, in.ParentID)
		if err != nil {
			return nil, err
		}
		if err := enforceDutySeparation(append(own, inherited...)); err != nil {
			return nil, err
		}
	}
	if err := store.UpdateRole(ctx, store.DB, id, in.ParentID, name, strings.TrimSpace(in.Description)); err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	ev := event(consts.ActionRoleUpdated, "role", role.Code)
	ev.Detail = map[string]any{"roleId": id, "parentId": in.ParentID}
	l.record(ctx, ev)
	return l.GetRole(ctx, id)
}

// DeleteRole removes an unused custom role.
func (l *Logic) DeleteRole(ctx context.Context, id int64) error {
	store, err := l.MustStore()
	if err != nil {
		return errcode.InstallRequired
	}
	role, err := store.RoleByID(ctx, id)
	if err != nil {
		return errcode.Internal.Wrap(err)
	}
	if role == nil {
		return errcode.NotFound
	}
	if role.Builtin {
		return errcode.Conflict.WithDetails(map[string]string{"reason": "内置角色不可删除"})
	}
	count, err := store.CountUsersWithRole(ctx, id)
	if err != nil {
		return errcode.Internal.Wrap(err)
	}
	if count > 0 {
		return errcode.Conflict.WithDetails(map[string]string{"reason": "角色仍被用户引用，不可删除"})
	}
	if err := store.DeleteRole(ctx, store.DB, id); err != nil {
		return errcode.Internal.Wrap(err)
	}
	ev := event(consts.ActionRoleDeleted, "role", role.Code)
	ev.Detail = map[string]any{"roleId": id}
	l.record(ctx, ev)
	return nil
}

// SetRolePermissions replaces a role's permission set after three-member rules.
// The caller may only delegate permission codes they already hold, so an
// administrator cannot escalate any role above their own authority.
func (l *Logic) SetRolePermissions(ctx context.Context, p *authctx.Principal, id int64, codes []string) (*RoleView, error) {
	if p == nil {
		return nil, errcode.Unauthenticated
	}
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	role, err := store.RoleByID(ctx, id)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	if role == nil {
		return nil, errcode.NotFound
	}
	if role.Code == consts.RoleSuperAdmin {
		return nil, errcode.SodViolation.WithDetails(map[string]string{"reason": "初始超级管理员权限由安装流程固化，不可修改"})
	}
	all, err := store.ListPermissions(ctx)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	known := map[string]bool{}
	for _, p := range all {
		known[p.Code] = true
	}
	cleaned := make([]string, 0, len(codes))
	seen := map[string]bool{}
	for _, code := range codes {
		if !known[code] {
			return nil, errcode.InvalidArgument.WithDetails(map[string]string{"permissions": "包含未知权限码 " + code})
		}
		if seen[code] {
			continue
		}
		seen[code] = true
		cleaned = append(cleaned, code)
	}
	// The complete catalogue is reserved for the installation super
	// administrator; no role may hold every permission.
	if len(cleaned) == len(all) {
		return nil, errcode.SodViolation.WithDetails(map[string]string{
			"reason": "角色不得拥有全部权限，请按三员职责拆分授权",
		})
	}
	if err := enforceSeparation(role.Code, cleaned); err != nil {
		return nil, err
	}
	if !hasRoleCode(p.Roles, consts.RoleSuperAdmin) {
		for _, code := range cleaned {
			if p.Has(code) {
				continue
			}
			ev := failed(consts.ActionAccessDenied, "role", role.Code)
			ev.RiskLevel = consts.RiskHigh
			ev.Detail = map[string]any{"reason": "grant_exceeds_authority", "permission": code, "actor": p.Username}
			l.record(ctx, ev)
			return nil, errcode.PermissionDenied.WithDetails(map[string]string{
				"reason": "授予者不得授出自身未持有的权限", "permission": code,
			})
		}
	}
	ids, err := store.PermissionIDsByCodes(ctx, cleaned)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	if err := store.SetRolePermissions(ctx, store.DB, id, ids); err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	ev := event(consts.ActionRoleGranted, "role", role.Code)
	ev.RiskLevel = consts.RiskHigh
	ev.Detail = map[string]any{"roleId": id, "permissions": cleaned}
	l.record(ctx, ev)
	return l.GetRole(ctx, id)
}

// Duty domains used by the three-member mutual exclusion rule. Read-only
// codes stay neutral so that shared viewing permissions remain possible.
const (
	dutyAudit = "audit"
	dutySys   = "system"
	dutySec   = "security"
)

// sysDutyPermissions are the operational duties owned by the system
// administrator. Granting any of them together with audit or security duties
// would collapse the three-member separation.
var sysDutyPermissions = map[string]bool{
	consts.PermUserCreate: true, consts.PermUserUpdate: true, consts.PermUserStatus: true,
	consts.PermUserResetPwd: true,
	consts.PermDeptCreate:   true, consts.PermDeptUpdate: true, consts.PermDeptDelete: true,
	consts.PermPositionCreate: true, consts.PermPositionUpdate: true, consts.PermPositionDelete: true,
	consts.PermSessionRevoke: true,
	consts.PermDictCreate:    true, consts.PermDictUpdate: true, consts.PermDictDelete: true,
	consts.PermImportCreate:   true,
	consts.PermDatabaseCreate: true, consts.PermDatabaseUpdate: true, consts.PermDatabaseDelete: true,
	consts.PermBootstrap: true,
}

// secDutyPermissions are the authorization and security policy duties owned by
// the security administrator.
var secDutyPermissions = map[string]bool{
	consts.PermRoleCreate: true, consts.PermRoleUpdate: true, consts.PermRoleDelete: true,
	consts.PermRoleGrant: true, consts.PermUserAssignRole: true,
	consts.PermConfigUpdate: true, consts.PermLicenseUpdate: true,
	consts.PermScopeManage: true, consts.PermTOTPPolicy: true, consts.PermNAApprove: true,
	consts.PermExportRequestApprove: true, consts.PermExportRequestReject: true,
}

func dutyOf(code string) string {
	if strings.HasPrefix(code, "audit:") {
		return dutyAudit
	}
	if sysDutyPermissions[code] {
		return dutySys
	}
	if secDutyPermissions[code] {
		return dutySec
	}
	return ""
}

var dutyLabels = map[string]string{dutyAudit: "审计", dutySys: "系统管理", dutySec: "安全管理"}

// enforceDutySeparation rejects any role (built-in or custom) that mixes two of
// the three member duties in one permission set.
func enforceDutySeparation(codes []string) error {
	present := map[string]bool{}
	for _, code := range codes {
		if d := dutyOf(code); d != "" {
			present[d] = true
		}
	}
	if len(present) <= 1 {
		return nil
	}
	labels := make([]string, 0, 3)
	for _, d := range []string{dutyAudit, dutySys, dutySec} {
		if present[d] {
			labels = append(labels, dutyLabels[d])
		}
	}
	return errcode.SodViolation.WithDetails(map[string]string{
		"reason":   "三员职责互斥：角色不得同时拥有" + strings.Join(labels, "、") + "权限",
		"conflict": strings.Join(labels, ","),
	})
}

// effectivePermissionCodes unions the role's own permissions with every
// ancestor it inherits from.
func (l *Logic) effectivePermissionCodes(ctx context.Context, store *dao.Store, roleID int64) ([]string, error) {
	seenRole := map[int64]bool{}
	codes := []string{}
	cursor := roleID
	for depth := 0; cursor != 0 && depth < 16; depth++ {
		if seenRole[cursor] {
			break
		}
		seenRole[cursor] = true
		role, err := store.RoleByID(ctx, cursor)
		if err != nil {
			return nil, errcode.Internal.Wrap(err)
		}
		if role == nil {
			break
		}
		perms, err := store.RolePermissions(ctx, cursor)
		if err != nil {
			return nil, errcode.Internal.Wrap(err)
		}
		codes = append(codes, perms...)
		cursor = role.ParentID
	}
	return codes, nil
}

// enforceSeparation blocks permission combinations that break three-member
// separation for the built-in administrative roles.
func enforceSeparation(roleCode string, codes []string) error {
	has := func(prefix string) bool {
		for _, c := range codes {
			if strings.HasPrefix(c, prefix) {
				return true
			}
		}
		return false
	}
	contains := func(want string) bool {
		for _, c := range codes {
			if c == want {
				return true
			}
		}
		return false
	}
	switch roleCode {
	case consts.RoleSysAdmin:
		if has("audit:") {
			return errcode.SodViolation.WithDetails(map[string]string{"reason": "系统管理员不得拥有审计权限"})
		}
		for _, forbidden := range []string{consts.PermRoleGrant, consts.PermUserAssignRole, consts.PermConfigUpdate, consts.PermLicenseUpdate, consts.PermBootstrap} {
			if contains(forbidden) {
				return errcode.SodViolation.WithDetails(map[string]string{"reason": "系统管理员不得拥有 " + forbidden})
			}
		}
	case consts.RoleSecAdmin:
		if has("audit:") {
			return errcode.SodViolation.WithDetails(map[string]string{"reason": "安全管理员不得拥有审计权限"})
		}
		for _, forbidden := range []string{consts.PermUserCreate, consts.PermUserUpdate, consts.PermUserStatus, consts.PermUserResetPwd} {
			if contains(forbidden) {
				return errcode.SodViolation.WithDetails(map[string]string{"reason": "安全管理员不得拥有用户维护权限 " + forbidden})
			}
		}
	case consts.RoleAudAdmin:
		for _, code := range codes {
			if strings.HasPrefix(code, "system:") && code != consts.PermMenuList {
				return errcode.SodViolation.WithDetails(map[string]string{"reason": "审计员不得拥有系统管理权限"})
			}
		}
	}
	// Every role, including custom ones, must respect the three-member mutual
	// exclusion. This also rejects a custom role holding the full catalogue.
	return enforceDutySeparation(codes)
}

// SetRoleMenus replaces the menus granted to a role.
func (l *Logic) SetRoleMenus(ctx context.Context, id int64, menuIDs []int64) (*RoleView, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	role, err := store.RoleByID(ctx, id)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	if role == nil {
		return nil, errcode.NotFound
	}
	menus, err := store.ListMenus(ctx)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	known := map[int64]bool{}
	for _, m := range menus {
		known[m.ID] = true
	}
	cleaned := make([]int64, 0, len(menuIDs))
	seen := map[int64]bool{}
	for _, mid := range menuIDs {
		if !known[mid] {
			return nil, errcode.InvalidArgument.WithDetails(map[string]any{"menuIds": "包含不存在的菜单"})
		}
		if !seen[mid] {
			seen[mid] = true
			cleaned = append(cleaned, mid)
		}
	}
	if err := store.SetRoleMenus(ctx, store.DB, id, cleaned); err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	ev := event(consts.ActionRoleGranted, "role", role.Code)
	ev.Detail = map[string]any{"roleId": id, "menus": cleaned, "scope": "menus"}
	l.record(ctx, ev)
	return l.GetRole(ctx, id)
}

// PermissionsAndMenus returns the catalog used by the authorization screen.
type Catalog struct {
	Permissions []entity.Permission `json:"permissions"`
	Menus       []MenuNode          `json:"menus"`
}

// Catalog returns all permissions and the full menu tree.
func (l *Logic) Catalog(ctx context.Context) (*Catalog, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	perms, err := store.ListPermissions(ctx)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	tree, err := l.MenuTree(ctx)
	if err != nil {
		return nil, err
	}
	return &Catalog{Permissions: perms, Menus: tree}, nil
}

// ensureActorIsSecurityAdmin guards authorization mutations. Route level
// permission checks already enforce the code; this adds the role invariant.
func ensureActorIsSecurityAdmin(p *authctx.Principal) error {
	if hasRoleCode(p.Roles, consts.RoleSuperAdmin) || hasRoleCode(p.Roles, consts.RoleSecAdmin) {
		return nil
	}
	return errcode.PermissionDenied.WithDetails(map[string]string{"reason": "仅安全管理员或初始超级管理员可执行授权操作"})
}

// EnsureSecurityAdmin exposes the three-member authorization invariant.
func (l *Logic) EnsureSecurityAdmin(p *authctx.Principal) error {
	return ensureActorIsSecurityAdmin(p)
}
