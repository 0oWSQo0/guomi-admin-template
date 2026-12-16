package dao

import (
	"context"
	"database/sql"
	"errors"
	"strings"
	"time"

	"gmcms.local/server/internal/model/entity"
)

// ---- Roles ----

func (s *Store) RoleByID(ctx context.Context, id int64) (*entity.Role, error) {
	var r entity.Role
	err := s.DB.GetScan(ctx, &r, `SELECT id, parent_id, code, name, description, builtin, status, totp_required, created_at, updated_at
		FROM sys_role WHERE id = ?`, id)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	if r.ID == 0 {
		return nil, nil
	}
	return &r, nil
}

func (s *Store) RoleByCode(ctx context.Context, code string) (*entity.Role, error) {
	var r entity.Role
	err := s.DB.GetScan(ctx, &r, `SELECT id, parent_id, code, name, description, builtin, status, totp_required, created_at, updated_at
		FROM sys_role WHERE code = ?`, code)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	if r.ID == 0 {
		return nil, nil
	}
	return &r, nil
}

func (s *Store) ListRoles(ctx context.Context) ([]entity.Role, error) {
	var out []entity.Role
	err := s.DB.GetScan(ctx, &out, `SELECT id, parent_id, code, name, description, builtin, status, totp_required, created_at, updated_at
		FROM sys_role ORDER BY id`)
	return out, err
}

func (s *Store) InsertRole(ctx context.Context, q Querier, r *entity.Role) (int64, error) {
	res, err := q.Exec(ctx, `INSERT INTO sys_role (parent_id, code, name, description, builtin, status, created_at, updated_at)
		VALUES (?, ?, ?, ?, 0, 'active', ?, ?)`, r.ParentID, r.Code, r.Name, r.Description, r.CreatedAt, r.UpdatedAt)
	if err != nil {
		return 0, err
	}
	return res.LastInsertId()
}

func (s *Store) UpdateRole(ctx context.Context, q Querier, id, parentID int64, name, description string) error {
	_, err := q.Exec(ctx, "UPDATE sys_role SET parent_id = ?, name = ?, description = ?, updated_at = ? WHERE id = ?",
		parentID, name, description, time.Now().UTC(), id)
	return err
}

func (s *Store) DeleteRole(ctx context.Context, q Querier, id int64) error {
	_, err := q.Exec(ctx, "DELETE FROM sys_role WHERE id = ? AND builtin = 0", id)
	return err
}

func (s *Store) RoleIDsByCodes(ctx context.Context, codes []string) ([]int64, error) {
	if len(codes) == 0 {
		return nil, nil
	}
	placeholders := strings.TrimRight(strings.Repeat("?,", len(codes)), ",")
	args := make([]any, 0, len(codes))
	for _, c := range codes {
		args = append(args, c)
	}
	rows, err := s.DB.GetAll(ctx, "SELECT id FROM sys_role WHERE code IN ("+placeholders+")", args...)
	if err != nil {
		return nil, err
	}
	out := make([]int64, 0, len(rows))
	for _, row := range rows {
		out = append(out, row["id"].Int64())
	}
	return out, nil
}

func (s *Store) RolePermissions(ctx context.Context, roleID int64) ([]string, error) {
	rows, err := s.DB.GetAll(ctx, `SELECT p.code FROM sys_permission p
		JOIN sys_role_permission rp ON rp.permission_id = p.id WHERE rp.role_id = ? ORDER BY p.code`, roleID)
	if err != nil {
		return nil, err
	}
	out := make([]string, 0, len(rows))
	for _, row := range rows {
		out = append(out, row["code"].String())
	}
	return out, nil
}

func (s *Store) RolePermissionIDs(ctx context.Context, roleID int64) ([]int64, error) {
	rows, err := s.DB.GetAll(ctx, "SELECT permission_id FROM sys_role_permission WHERE role_id = ?", roleID)
	if err != nil {
		return nil, err
	}
	out := make([]int64, 0, len(rows))
	for _, row := range rows {
		out = append(out, row["permission_id"].Int64())
	}
	return out, nil
}

func (s *Store) SetRolePermissions(ctx context.Context, q Querier, roleID int64, permissionIDs []int64) error {
	if _, err := q.Exec(ctx, "DELETE FROM sys_role_permission WHERE role_id = ?", roleID); err != nil {
		return err
	}
	for _, pid := range permissionIDs {
		if _, err := q.Exec(ctx, "INSERT INTO sys_role_permission (role_id, permission_id) VALUES (?, ?)", roleID, pid); err != nil {
			return err
		}
	}
	return nil
}

func (s *Store) RoleMenuIDs(ctx context.Context, roleID int64) ([]int64, error) {
	rows, err := s.DB.GetAll(ctx, "SELECT menu_id FROM sys_role_menu WHERE role_id = ?", roleID)
	if err != nil {
		return nil, err
	}
	out := make([]int64, 0, len(rows))
	for _, row := range rows {
		out = append(out, row["menu_id"].Int64())
	}
	return out, nil
}

func (s *Store) SetRoleMenus(ctx context.Context, q Querier, roleID int64, menuIDs []int64) error {
	if _, err := q.Exec(ctx, "DELETE FROM sys_role_menu WHERE role_id = ?", roleID); err != nil {
		return err
	}
	for _, mid := range menuIDs {
		if _, err := q.Exec(ctx, "INSERT INTO sys_role_menu (role_id, menu_id) VALUES (?, ?)", roleID, mid); err != nil {
			return err
		}
	}
	return nil
}

// PermissionIDsByCodes maps permission codes to ids.
func (s *Store) PermissionIDsByCodes(ctx context.Context, codes []string) ([]int64, error) {
	if len(codes) == 0 {
		return nil, nil
	}
	placeholders := strings.TrimRight(strings.Repeat("?,", len(codes)), ",")
	args := make([]any, 0, len(codes))
	for _, c := range codes {
		args = append(args, c)
	}
	rows, err := s.DB.GetAll(ctx, "SELECT id FROM sys_permission WHERE code IN ("+placeholders+")", args...)
	if err != nil {
		return nil, err
	}
	out := make([]int64, 0, len(rows))
	for _, row := range rows {
		out = append(out, row["id"].Int64())
	}
	return out, nil
}

func (s *Store) ListPermissions(ctx context.Context) ([]entity.Permission, error) {
	var out []entity.Permission
	err := s.DB.GetScan(ctx, &out, "SELECT id, code, name, module, type, description FROM sys_permission ORDER BY module, code")
	return out, err
}

// ---- Menus ----

func (s *Store) ListMenus(ctx context.Context) ([]entity.Menu, error) {
	var out []entity.Menu
	err := s.DB.GetScan(ctx, &out, `SELECT id, parent_id, code, name, path, component, icon, type, sort, visible, status, module, created_at
		FROM sys_menu ORDER BY sort, id`)
	return out, err
}

func (s *Store) MenuIDsByCodes(ctx context.Context, codes []string) ([]int64, error) {
	if len(codes) == 0 {
		return nil, nil
	}
	placeholders := strings.TrimRight(strings.Repeat("?,", len(codes)), ",")
	args := make([]any, 0, len(codes))
	for _, c := range codes {
		args = append(args, c)
	}
	rows, err := s.DB.GetAll(ctx, "SELECT id FROM sys_menu WHERE code IN ("+placeholders+")", args...)
	if err != nil {
		return nil, err
	}
	out := make([]int64, 0, len(rows))
	for _, row := range rows {
		out = append(out, row["id"].Int64())
	}
	return out, nil
}

func (s *Store) UserMenuIDs(ctx context.Context, userID int64) ([]int64, error) {
	rows, err := s.DB.GetAll(ctx, `SELECT DISTINCT rm.menu_id FROM sys_role_menu rm
		JOIN sys_user_role ur ON ur.role_id = rm.role_id WHERE ur.user_id = ?`, userID)
	if err != nil {
		return nil, err
	}
	out := make([]int64, 0, len(rows))
	for _, row := range rows {
		out = append(out, row["menu_id"].Int64())
	}
	return out, nil
}

func (s *Store) MenusByIDs(ctx context.Context, ids []int64) ([]entity.Menu, error) {
	if len(ids) == 0 {
		return nil, nil
	}
	placeholders := strings.TrimRight(strings.Repeat("?,", len(ids)), ",")
	args := make([]any, 0, len(ids))
	for _, id := range ids {
		args = append(args, id)
	}
	var out []entity.Menu
	err := s.DB.GetScan(ctx, &out, `SELECT id, parent_id, code, name, path, component, icon, type, sort, visible, status, module, created_at
		FROM sys_menu WHERE id IN (`+placeholders+`) AND status = 'active' ORDER BY sort, id`, args...)
	return out, err
}

// ---- Departments ----

func (s *Store) ListDepartments(ctx context.Context) ([]entity.Department, error) {
	var out []entity.Department
	err := s.DB.GetScan(ctx, &out, `SELECT id, parent_id, name, code, path, leader, sort, status, created_at, updated_at
		FROM sys_department ORDER BY sort, id`)
	return out, err
}

func (s *Store) DepartmentByID(ctx context.Context, id int64) (*entity.Department, error) {
	var d entity.Department
	err := s.DB.GetScan(ctx, &d, `SELECT id, parent_id, name, code, path, leader, sort, status, created_at, updated_at
		FROM sys_department WHERE id = ?`, id)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	if d.ID == 0 {
		return nil, nil
	}
	return &d, nil
}

func (s *Store) InsertDepartment(ctx context.Context, q Querier, d *entity.Department) (int64, error) {
	res, err := q.Exec(ctx, `INSERT INTO sys_department (parent_id, name, code, path, leader, sort, status, created_at, updated_at)
		VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?)`, d.ParentID, d.Name, d.Code, d.Path, d.Leader, d.Sort, d.CreatedAt, d.UpdatedAt)
	if err != nil {
		return 0, err
	}
	return res.LastInsertId()
}

func (s *Store) UpdateDepartment(ctx context.Context, q Querier, d *entity.Department) error {
	_, err := q.Exec(ctx, `UPDATE sys_department SET parent_id = ?, name = ?, path = ?, leader = ?, sort = ?, status = ?, updated_at = ? WHERE id = ?`,
		d.ParentID, d.Name, d.Path, d.Leader, d.Sort, d.Status, d.UpdatedAt, d.ID)
	return err
}

func (s *Store) DeleteDepartment(ctx context.Context, q Querier, id int64) error {
	_, err := q.Exec(ctx, "DELETE FROM sys_department WHERE id = ?", id)
	return err
}

func (s *Store) CountChildDepartments(ctx context.Context, id int64) (int, error) {
	v, err := s.DB.GetValue(ctx, "SELECT COUNT(*) FROM sys_department WHERE parent_id = ?", id)
	if err != nil {
		return 0, err
	}
	return v.Int(), nil
}

func (s *Store) CountUsersInDepartment(ctx context.Context, id int64) (int, error) {
	v, err := s.DB.GetValue(ctx, "SELECT COUNT(*) FROM sys_user WHERE dept_id = ?", id)
	if err != nil {
		return 0, err
	}
	return v.Int(), nil
}

func (s *Store) UserDepartmentActive(ctx context.Context, userID int64) (bool, error) {
	v, err := s.DB.GetValue(ctx, `SELECT d.status FROM sys_user u JOIN sys_department d ON d.id = u.dept_id WHERE u.id = ?`, userID)
	if err != nil {
		return false, err
	}
	return v.String() == "active" || v.String() == "", nil
}

// ---- Positions ----

func (s *Store) ListPositions(ctx context.Context) ([]entity.Position, error) {
	var out []entity.Position
	err := s.DB.GetScan(ctx, &out, `SELECT id, dept_id, name, code, sort, status, created_at, updated_at FROM sys_position ORDER BY sort, id`)
	return out, err
}

func (s *Store) PositionByID(ctx context.Context, id int64) (*entity.Position, error) {
	var p entity.Position
	err := s.DB.GetScan(ctx, &p, `SELECT id, dept_id, name, code, sort, status, created_at, updated_at FROM sys_position WHERE id = ?`, id)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	if p.ID == 0 {
		return nil, nil
	}
	return &p, nil
}

func (s *Store) InsertPosition(ctx context.Context, q Querier, p *entity.Position) (int64, error) {
	res, err := q.Exec(ctx, `INSERT INTO sys_position (dept_id, name, code, sort, status, created_at, updated_at)
		VALUES (?, ?, ?, ?, 'active', ?, ?)`, p.DeptID, p.Name, p.Code, p.Sort, p.CreatedAt, p.UpdatedAt)
	if err != nil {
		return 0, err
	}
	return res.LastInsertId()
}

func (s *Store) UpdatePosition(ctx context.Context, q Querier, p *entity.Position) error {
	_, err := q.Exec(ctx, `UPDATE sys_position SET dept_id = ?, name = ?, sort = ?, status = ?, updated_at = ? WHERE id = ?`,
		p.DeptID, p.Name, p.Sort, p.Status, time.Now().UTC(), p.ID)
	return err
}

func (s *Store) DeletePosition(ctx context.Context, q Querier, id int64) error {
	_, err := q.Exec(ctx, "DELETE FROM sys_position WHERE id = ?", id)
	return err
}

func (s *Store) CountUsersInPosition(ctx context.Context, id int64) (int, error) {
	v, err := s.DB.GetValue(ctx, "SELECT COUNT(*) FROM sys_user WHERE position_id = ?", id)
	if err != nil {
		return 0, err
	}
	return v.Int(), nil
}

// RolePermissionMapping is one role-permission edge.
type RolePermissionMapping struct {
	RoleID         int64  `orm:"role_id"`
	PermissionCode string `orm:"code"`
}

// AllRolePermissions returns every role-permission edge for the resource map.
func (s *Store) AllRolePermissions(ctx context.Context) ([]RolePermissionMapping, error) {
	rows, err := s.DB.GetAll(ctx, `SELECT rp.role_id, p.code FROM sys_role_permission rp
		JOIN sys_permission p ON p.id = rp.permission_id ORDER BY rp.role_id, p.code`)
	if err != nil {
		return nil, err
	}
	out := make([]RolePermissionMapping, 0, len(rows))
	for _, row := range rows {
		out = append(out, RolePermissionMapping{RoleID: row["role_id"].Int64(), PermissionCode: row["code"].String()})
	}
	return out, nil
}

// RelationUser is a compact principal in an authorization relation.
type RelationUser struct {
	ID          int64  `json:"id"`
	Username    string `json:"username"`
	DisplayName string `json:"displayName"`
	Status      string `json:"status"`
}

// UsersByRoleID lists the accounts holding a role (cap applied).
func (s *Store) UsersByRoleID(ctx context.Context, roleID int64, limit int) ([]RelationUser, error) {
	if limit <= 0 {
		limit = 50
	}
	rows, err := s.DB.GetAll(ctx, `SELECT u.id, u.username, u.display_name, u.status
		FROM sys_user u JOIN sys_user_role ur ON ur.user_id = u.id
		WHERE ur.role_id = ? ORDER BY u.id LIMIT ?`, roleID, limit)
	if err != nil {
		return nil, err
	}
	out := make([]RelationUser, 0, len(rows))
	for _, row := range rows {
		out = append(out, RelationUser{
			ID: row["id"].Int64(), Username: row["username"].String(),
			DisplayName: row["display_name"].String(), Status: row["status"].String(),
		})
	}
	return out, nil
}
