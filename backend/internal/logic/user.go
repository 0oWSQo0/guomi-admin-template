package logic

import (
	"context"
	"strings"
	"time"

	"gmcms.local/server/internal/dao"
	"gmcms.local/server/internal/model/entity"
	"gmcms.local/server/internal/pkg/authctx"
	"gmcms.local/server/internal/pkg/consts"
	"gmcms.local/server/internal/pkg/errcode"
)

// UserView is the API representation of a user.
type UserView struct {
	ID                 int64       `json:"id"`
	Username           string      `json:"username"`
	DisplayName        string      `json:"displayName"`
	Email              string      `json:"email"`
	Phone              string      `json:"phone"`
	DeptID             int64       `json:"deptId"`
	PositionID         int64       `json:"positionId"`
	Status             string      `json:"status"`
	Roles              []RoleBrief `json:"roles"`
	MustChangePassword bool        `json:"mustChangePassword"`
	LockedUntil        *time.Time  `json:"lockedUntil,omitempty"`
	LastLoginAt        *time.Time  `json:"lastLoginAt,omitempty"`
	PasswordUpdatedAt  time.Time   `json:"passwordUpdatedAt"`
	CreatedAt          time.Time   `json:"createdAt"`
	Masked             bool        `json:"masked,omitempty"`
	CryptoDegraded     bool        `json:"cryptoDegraded,omitempty"`
}

// UserList is a paginated user list.
type UserList struct {
	Total          int        `json:"total"`
	Page           int        `json:"page"`
	Size           int        `json:"size"`
	Items          []UserView `json:"items"`
	CryptoDegraded bool       `json:"cryptoDegraded,omitempty"`
}

func toUserView(u entity.User, roles []entity.Role, email, phone string) UserView {
	briefs := make([]RoleBrief, 0, len(roles))
	for _, r := range roles {
		briefs = append(briefs, RoleBrief{ID: r.ID, Code: r.Code, Name: r.Name})
	}
	return UserView{
		ID: u.ID, Username: u.Username, DisplayName: u.DisplayName, Email: email, Phone: phone,
		DeptID: u.DeptID, PositionID: u.PositionID, Status: u.Status, Roles: briefs,
		MustChangePassword: u.MustChangePassword, LockedUntil: u.LockedUntil, LastLoginAt: u.LastLoginAt,
		PasswordUpdatedAt: u.PasswordUpdatedAt, CreatedAt: u.CreatedAt,
	}
}

// ListUsers returns a filtered page of users. Personal information is decrypted
// for authorised holders and masked for every other caller; when the password
// service is degraded the list still renders with blank contact fields instead
// of falling back to ciphertext or plaintext.
func (l *Logic) ListUsers(ctx context.Context, p *authctx.Principal, keyword string, deptID int64, status string, page, size int) (*UserList, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	offset, limit := normalizePage(page, size)
	phoneIndex, emailIndex := l.searchIndexes(keyword)
	scope, _, err := l.resolveDataScope(ctx, p)
	if err != nil {
		return nil, err
	}
	users, total, err := store.ListUsers(ctx, dao.UserFilter{
		Keyword: strings.TrimSpace(keyword), PhoneIndex: phoneIndex, EmailIndex: emailIndex,
		DeptID: deptID, Status: status, Offset: offset, Limit: limit, Scope: scope,
	})
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	ids := make([]int64, 0, len(users))
	for _, u := range users {
		ids = append(ids, u.ID)
	}
	roleMap, err := store.UserRolesBatch(ctx, ids)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	out := make([]UserView, 0, len(users))
	degradedAny := false
	for _, u := range users {
		email, phone, degraded := l.openContact(u)
		v := toUserView(u, roleMap[u.ID], email, phone)
		if degraded {
			v.CryptoDegraded = true
			degradedAny = true
		}
		l.maskUser(&v, p)
		out = append(out, v)
	}
	if page <= 0 {
		page = 1
	}
	return &UserList{Total: total, Page: page, Size: limit, Items: out, CryptoDegraded: degradedAny}, nil
}

// GetUser returns a single user.
func (l *Logic) GetUser(ctx context.Context, p *authctx.Principal, id int64) (*UserView, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	user, err := store.UserByID(ctx, id)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	if user == nil {
		return nil, errcode.NotFound
	}
	allowed, err := l.scopeAllowsUser(ctx, p, user)
	if err != nil {
		return nil, err
	}
	if !allowed {
		ev := failed(consts.ActionAccessDenied, "user", idStr(id))
		ev.RiskLevel = consts.RiskMedium
		ev.Detail = map[string]any{"reason": "data_scope", "userId": id}
		l.record(ctx, ev)
		return nil, errcode.NotFound
	}
	roles, err := store.UserRoles(ctx, id)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	email, phone, degraded := l.openContact(*user)
	v := toUserView(*user, roles, email, phone)
	v.CryptoDegraded = degraded
	l.maskUser(&v, p)
	return &v, nil
}

// CreateUserInput is the user creation form.
type CreateUserInput struct {
	Username       string  `json:"username"`
	DisplayName    string  `json:"displayName"`
	Email          string  `json:"email"`
	Phone          string  `json:"phone"`
	DeptID         int64   `json:"deptId"`
	PositionID     int64   `json:"positionId"`
	PasswordCipher string  `json:"passwordCipher"`
	Password       string  `json:"password"`
	RoleIDs        []int64 `json:"roleIds"`
}

// validateRoleSelection enforces three-member mutual exclusion and forbids
// granting the install-only super administrator role.
func (l *Logic) validateRoleSelection(ctx context.Context, roleIDs []int64) ([]entity.Role, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	roles := make([]entity.Role, 0, len(roleIDs))
	seen := map[int64]bool{}
	for _, id := range roleIDs {
		if seen[id] {
			continue
		}
		seen[id] = true
		role, err := store.RoleByID(ctx, id)
		if err != nil {
			return nil, errcode.Internal.Wrap(err)
		}
		if role == nil || role.Status != consts.StatusActive {
			return nil, errcode.InvalidArgument.WithDetails(map[string]any{"roleIds": "包含不存在的角色"})
		}
		if role.Code == consts.RoleSuperAdmin {
			return nil, errcode.SodViolation.WithDetails(map[string]string{"reason": "初始超级管理员角色仅由安装流程授予"})
		}
		roles = append(roles, *role)
	}
	admin := ""
	for _, r := range roles {
		for _, code := range consts.ThreeAdminRoles {
			if r.Code == code {
				if admin != "" && admin != r.Code {
					return nil, errcode.SodViolation.WithDetails(map[string]string{"reason": "三员角色互斥，同一用户不得兼任 " + admin + " 与 " + r.Code})
				}
				admin = r.Code
			}
		}
	}
	return roles, nil
}

// CreateUser creates an account with an initial password and optional roles.
func (l *Logic) CreateUser(ctx context.Context, p *authctx.Principal, in CreateUserInput) (*UserView, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	username := strings.TrimSpace(in.Username)
	if !usernamePattern.MatchString(username) {
		return nil, errcode.InvalidArgument.WithDetails(map[string]string{"username": "3-32 位，以字母开头，仅允许字母、数字、下划线、点与短横线"})
	}
	displayName := strings.TrimSpace(in.DisplayName)
	if displayName == "" || len([]rune(displayName)) > 64 {
		return nil, errcode.InvalidArgument.WithDetails(map[string]string{"displayName": "不能为空且不超过 64 字"})
	}
	if len(in.RoleIDs) > 0 && !p.Has(consts.PermUserAssignRole) {
		return nil, errcode.PermissionDenied.WithDetails(map[string]string{"reason": "分配角色需要安全管理员授权"})
	}
	roles, err := l.validateRoleSelection(ctx, in.RoleIDs)
	if err != nil {
		return nil, err
	}
	if license, err := store.LatestLicense(ctx); err == nil && license != nil && license.MaxUsers > 0 {
		count, err := store.CountUsers(ctx)
		if err != nil {
			return nil, errcode.Internal.Wrap(err)
		}
		if count >= license.MaxUsers {
			return nil, errcode.Conflict.WithDetails(map[string]string{"reason": "已达到许可的用户上限"})
		}
	}
	plain, err := l.decodeSecret(in.PasswordCipher, in.Password, "password")
	if err != nil {
		return nil, err
	}
	if err := l.Policy().Validate(plain, username, displayName, in.Phone); err != nil {
		return nil, err
	}
	hash, err := l.Crypto.HashPassword(plain)
	if err != nil {
		return nil, errcode.CryptoUnavailable.Wrap(err)
	}
	if in.DeptID > 0 {
		dept, err := store.DepartmentByID(ctx, in.DeptID)
		if err != nil {
			return nil, errcode.Internal.Wrap(err)
		}
		if dept == nil || dept.Status != consts.StatusActive {
			return nil, errcode.InvalidArgument.WithDetails(map[string]string{"deptId": "组织不存在或已停用"})
		}
	}
	if in.PositionID > 0 {
		pos, err := store.PositionByID(ctx, in.PositionID)
		if err != nil {
			return nil, errcode.Internal.Wrap(err)
		}
		if pos == nil || pos.Status != consts.StatusActive {
			return nil, errcode.InvalidArgument.WithDetails(map[string]string{"positionId": "岗位不存在或已停用"})
		}
	}
	now := Now()
	emailCipher, emailIndex, phoneCipher, phoneIndex, err := l.sealContact(in.Email, in.Phone)
	if err != nil {
		return nil, asAPIError(err, errcode.CryptoUnavailable)
	}
	user := &entity.User{
		Username: username, DisplayName: displayName, Email: emailCipher, EmailIndex: emailIndex,
		Phone: phoneCipher, PhoneIndex: phoneIndex,
		DeptID: in.DeptID, PositionID: in.PositionID, Status: consts.UserActive,
		PasswordHash: hash, PasswordUpdatedAt: now, MustChangePassword: true, CreatedAt: now, UpdatedAt: now,
	}
	var userID int64
	err = store.Tx(ctx, func(q dao.Querier) error {
		id, err := store.InsertUser(ctx, q, user)
		if err != nil {
			return err
		}
		userID = id
		if err := store.AddPasswordHistory(ctx, q, id, hash); err != nil {
			return err
		}
		if len(roles) > 0 {
			ids := make([]int64, 0, len(roles))
			for _, r := range roles {
				ids = append(ids, r.ID)
			}
			return store.SetUserRoles(ctx, q, id, ids, p.Username)
		}
		return nil
	})
	if err != nil {
		if dao.IsDuplicate(err) {
			return nil, errcode.Conflict.WithDetails(map[string]string{"username": "账号已存在"})
		}
		return nil, errcode.Internal.Wrap(err)
	}
	ev := event(consts.ActionUserCreated, "user", username)
	ev.Detail = map[string]any{"userId": userID, "roles": roleCodes(roles)}
	l.record(ctx, ev)
	view, err := l.GetUser(ctx, p, userID)
	if err != nil {
		return nil, err
	}
	return view, nil
}

func roleCodes(roles []entity.Role) []string {
	out := make([]string, 0, len(roles))
	for _, r := range roles {
		out = append(out, r.Code)
	}
	return out
}

// UpdateUserInput edits profile and organization placement.
type UpdateUserInput struct {
	DisplayName string `json:"displayName"`
	Email       string `json:"email"`
	Phone       string `json:"phone"`
	DeptID      int64  `json:"deptId"`
	PositionID  int64  `json:"positionId"`
}

// UpdateUser edits a user profile.
func (l *Logic) UpdateUser(ctx context.Context, p *authctx.Principal, id int64, in UpdateUserInput) (*UserView, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	user, err := store.UserByID(ctx, id)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	if user == nil {
		return nil, errcode.NotFound
	}
	if err := l.ensureUserInScope(ctx, p, user); err != nil {
		return nil, err
	}
	displayName := strings.TrimSpace(in.DisplayName)
	if displayName == "" || len([]rune(displayName)) > 64 {
		return nil, errcode.InvalidArgument.WithDetails(map[string]string{"displayName": "不能为空且不超过 64 字"})
	}
	if in.DeptID > 0 {
		dept, err := store.DepartmentByID(ctx, in.DeptID)
		if err != nil {
			return nil, errcode.Internal.Wrap(err)
		}
		if dept == nil || dept.Status != consts.StatusActive {
			return nil, errcode.InvalidArgument.WithDetails(map[string]string{"deptId": "组织不存在或已停用"})
		}
	}
	if in.PositionID > 0 {
		pos, err := store.PositionByID(ctx, in.PositionID)
		if err != nil {
			return nil, errcode.Internal.Wrap(err)
		}
		if pos == nil || pos.Status != consts.StatusActive {
			return nil, errcode.InvalidArgument.WithDetails(map[string]string{"positionId": "岗位不存在或已停用"})
		}
	}
	emailCipher, emailIndex, phoneCipher, phoneIndex, err := l.sealContact(in.Email, in.Phone)
	if err != nil {
		return nil, asAPIError(err, errcode.CryptoUnavailable)
	}
	if err := store.UpdateUserProfile(ctx, store.DB, id, displayName, emailCipher, emailIndex, phoneCipher, phoneIndex, in.DeptID, in.PositionID); err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	ev := event(consts.ActionUserUpdated, "user", user.Username)
	ev.Detail = map[string]any{"userId": id}
	l.record(ctx, ev)
	return l.GetUser(ctx, p, id)
}

// StatusInput changes account status.
type StatusInput struct {
	Status string `json:"status"`
}

// SetUserStatus enables, locks or disables an account.
func (l *Logic) SetUserStatus(ctx context.Context, p *authctx.Principal, id int64, status string) error {
	store, err := l.MustStore()
	if err != nil {
		return errcode.InstallRequired
	}
	switch status {
	case consts.UserActive, consts.UserLocked, consts.UserDisabled:
	default:
		return errcode.InvalidArgument.WithDetails(map[string]string{"status": "仅支持 active/locked/disabled"})
	}
	user, err := store.UserByID(ctx, id)
	if err != nil {
		return errcode.Internal.Wrap(err)
	}
	if user == nil {
		return errcode.NotFound
	}
	if err := l.ensureUserInScope(ctx, p, user); err != nil {
		return err
	}
	if id == p.UserID && status != consts.UserActive {
		return errcode.InvalidArgument.WithDetails(map[string]string{"status": "不能停用或锁定当前登录账号"})
	}
	roles, err := store.UserRoles(ctx, id)
	if err != nil {
		return errcode.Internal.Wrap(err)
	}
	if status != consts.UserActive {
		// Cross member deactivation is forbidden: only a holder of the same
		// member role (or the installation super administrator) may disable an
		// auditor or security administrator account.
		if !hasRoleCode(p.Roles, consts.RoleSuperAdmin) {
			for _, r := range roles {
				for _, code := range consts.ThreeAdminRoles {
					if r.Code == code && !hasRoleCode(p.Roles, code) {
						ev := failed(consts.ActionAccessDenied, "user", user.Username)
						ev.RiskLevel = consts.RiskHigh
						ev.Detail = map[string]any{"reason": "cross_member_deactivate", "role": code, "actor": p.Username}
						l.record(ctx, ev)
						return errcode.SodViolation.WithDetails(map[string]string{
							"reason": "跨三员停用账号被禁止，请由同角色管理员处理",
						})
					}
				}
			}
		}
		for _, r := range roles {
			for _, code := range []string{consts.RoleSysAdmin, consts.RoleSecAdmin, consts.RoleAudAdmin} {
				if r.Code != code {
					continue
				}
				count, err := store.CountUsersWithRoleCode(ctx, code)
				if err != nil {
					return errcode.Internal.Wrap(err)
				}
				if count <= 1 {
					return errcode.SodViolation.WithDetails(map[string]string{"reason": "不得停用最后一名 " + code + " 账号"})
				}
			}
		}
	}
	if err := store.SetUserStatus(ctx, store.DB, id, status); err != nil {
		return errcode.Internal.Wrap(err)
	}
	if status != consts.UserActive {
		_ = store.RevokeSessionsForUser(ctx, store.DB, id, "status_"+status)
	}
	ev := event(consts.ActionUserStatus, "user", user.Username)
	ev.Detail = map[string]any{"userId": id, "status": status}
	l.record(ctx, ev)
	return nil
}

// ResetPasswordInput is the administrator password reset form.
type ResetPasswordInput struct {
	PasswordCipher string `json:"passwordCipher"`
	Password       string `json:"password"`
}

// ResetPassword replaces a user's password and forces a change at next login.
// ResetPassword resets an account password after SOD and data-scope checks.
// A three-admin account may only be reset by a caller holding the same admin
// role; cross-admin resets are rejected so nobody can take over another tier.
func (l *Logic) ResetPassword(ctx context.Context, p *authctx.Principal, id int64, in ResetPasswordInput) error {
	if p == nil {
		return errcode.Unauthenticated
	}
	store, err := l.MustStore()
	if err != nil {
		return errcode.InstallRequired
	}
	user, err := store.UserByID(ctx, id)
	if err != nil {
		return errcode.Internal.Wrap(err)
	}
	if user == nil {
		return errcode.NotFound
	}
	if err := l.ensureUserInScope(ctx, p, user); err != nil {
		return err
	}
	roles, err := store.UserRoles(ctx, id)
	if err != nil {
		return errcode.Internal.Wrap(err)
	}
	for _, r := range roles {
		for _, code := range consts.ThreeAdminRoles {
			if r.Code == code && !hasRoleCode(p.Roles, code) {
				return errcode.SodViolation.WithDetails(map[string]string{
					"reason": "跨三员口令重置被禁止，请由同角色管理员在双人见证下处理",
				})
			}
		}
	}
	plain, err := l.decodeSecret(in.PasswordCipher, in.Password, "password")
	if err != nil {
		return err
	}
	policy := l.Policy()
	_, phone, _ := l.openContact(*user)
	if err := policy.Validate(plain, user.Username, user.DisplayName, phone); err != nil {
		return err
	}
	hashes, err := store.RecentPasswordHashes(ctx, id, policy.History)
	if err != nil {
		return errcode.Internal.Wrap(err)
	}
	hashes = append(hashes, user.PasswordHash)
	if err := policy.CheckHistory(plain, hashes, l.Crypto); err != nil {
		return err
	}
	hash, err := l.Crypto.HashPassword(plain)
	if err != nil {
		return errcode.CryptoUnavailable.Wrap(err)
	}
	if err := store.Tx(ctx, func(q dao.Querier) error {
		if err := store.UpdatePassword(ctx, q, id, hash, true); err != nil {
			return err
		}
		return store.AddPasswordHistory(ctx, q, id, hash)
	}); err != nil {
		return errcode.Internal.Wrap(err)
	}
	_ = store.RevokeSessionsForUser(ctx, store.DB, id, "password_reset")
	ev := event(consts.ActionPasswordReset, "user", user.Username)
	ev.RiskLevel = consts.RiskMedium
	ev.Detail = map[string]any{"userId": id, "mustChange": true}
	l.record(ctx, ev)
	return nil
}

// AssignRolesInput replaces a user's role set.
type AssignRolesInput struct {
	RoleIDs []int64 `json:"roleIds"`
}

// AssignRoles changes user role membership with three-member separation checks.
func (l *Logic) AssignRoles(ctx context.Context, p *authctx.Principal, id int64, roleIDs []int64) error {
	store, err := l.MustStore()
	if err != nil {
		return errcode.InstallRequired
	}
	if id == p.UserID {
		return errcode.SodViolation.WithDetails(map[string]string{"reason": "不得修改本人的角色"})
	}
	user, err := store.UserByID(ctx, id)
	if err != nil {
		return errcode.Internal.Wrap(err)
	}
	if user == nil {
		return errcode.NotFound
	}
	if err := l.ensureUserInScope(ctx, p, user); err != nil {
		return err
	}
	roles, err := l.validateRoleSelection(ctx, roleIDs)
	if err != nil {
		return err
	}
	current, err := store.UserRoles(ctx, id)
	if err != nil {
		return errcode.Internal.Wrap(err)
	}
	newSet := map[string]bool{}
	for _, r := range roles {
		newSet[r.Code] = true
	}
	for _, r := range current {
		if newSet[r.Code] {
			continue
		}
		for _, code := range []string{consts.RoleSysAdmin, consts.RoleSecAdmin, consts.RoleAudAdmin} {
			if r.Code != code {
				continue
			}
			// super_admin is install-only and has no other holder accounting.
			count, err := store.CountUsersWithRoleCode(ctx, code)
			if err != nil {
				return errcode.Internal.Wrap(err)
			}
			if count <= 1 {
				return errcode.SodViolation.WithDetails(map[string]string{"reason": "不得移除最后一名 " + code + " 的角色"})
			}
		}
	}
	ids := make([]int64, 0, len(roles))
	for _, r := range roles {
		ids = append(ids, r.ID)
	}
	if err := store.SetUserRoles(ctx, store.DB, id, ids, p.Username); err != nil {
		return errcode.Internal.Wrap(err)
	}
	_ = store.RevokeOtherSessions(ctx, store.DB, id, 0, "role_changed")
	ev := event(consts.ActionUserRoles, "user", user.Username)
	ev.Detail = map[string]any{"userId": id, "roles": roleCodes(roles)}
	l.record(ctx, ev)
	return nil
}
