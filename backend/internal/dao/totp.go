package dao

import (
	"context"
	"database/sql"
	"errors"
	"strconv"
	"time"

	"gmcms.local/server/internal/model/entity"
)

// ---- TOTP ----

func (s *Store) UserTOTP(ctx context.Context, userID int64) (*entity.UserTOTP, error) {
	var t entity.UserTOTP
	err := s.DB.GetScan(ctx, &t, `SELECT user_id, secret_wrapped, confirmed, last_used_step, created_at, confirmed_at
		FROM sys_user_totp WHERE user_id = ?`, userID)
	if errors.Is(err, sql.ErrNoRows) || (err == nil && t.UserID == 0) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &t, nil
}

// UpsertUserTOTP stores a (re)generated secret and resets confirmation state.
func (s *Store) UpsertUserTOTP(ctx context.Context, q Querier, userID int64, secretWrapped string, now time.Time) error {
	clause := s.D.UpsertClause([]string{"user_id"}, []string{"secret_wrapped", "confirmed", "last_used_step", "created_at", "confirmed_at"})
	_, err := q.Exec(ctx, `INSERT INTO sys_user_totp (user_id, secret_wrapped, confirmed, last_used_step, created_at, confirmed_at)
		VALUES (?, ?, 0, 0, ?, NULL)`+clause, userID, secretWrapped, now)
	return err
}

func (s *Store) ConfirmUserTOTP(ctx context.Context, q Querier, userID int64, at time.Time) error {
	_, err := q.Exec(ctx, "UPDATE sys_user_totp SET confirmed = 1, confirmed_at = ? WHERE user_id = ?", at, userID)
	return err
}

func (s *Store) SetTOTPLastStep(ctx context.Context, q Querier, userID, step int64) error {
	_, err := q.Exec(ctx, "UPDATE sys_user_totp SET last_used_step = ? WHERE user_id = ? AND last_used_step < ?", step, userID, step)
	return err
}

func (s *Store) DeleteUserTOTP(ctx context.Context, q Querier, userID int64) error {
	if _, err := q.Exec(ctx, "DELETE FROM sys_user_totp WHERE user_id = ?", userID); err != nil {
		return err
	}
	_, err := q.Exec(ctx, "DELETE FROM sys_user_totp_recovery_code WHERE user_id = ?", userID)
	return err
}

func (s *Store) ReplaceRecoveryCodes(ctx context.Context, q Querier, userID int64, hashes []string, now time.Time) error {
	if _, err := q.Exec(ctx, "DELETE FROM sys_user_totp_recovery_code WHERE user_id = ?", userID); err != nil {
		return err
	}
	for _, h := range hashes {
		if _, err := q.Exec(ctx, "INSERT INTO sys_user_totp_recovery_code (user_id, code_hash, created_at) VALUES (?, ?, ?)", userID, h, now); err != nil {
			return err
		}
	}
	return nil
}

func (s *Store) CountUnusedRecoveryCodes(ctx context.Context, userID int64) (int, error) {
	v, err := s.DB.GetValue(ctx, "SELECT COUNT(*) FROM sys_user_totp_recovery_code WHERE user_id = ? AND used_at IS NULL", userID)
	if err != nil {
		return 0, err
	}
	return v.Int(), nil
}

// ConsumeRecoveryCode marks a matching unused code as used atomically.
func (s *Store) ConsumeRecoveryCode(ctx context.Context, userID int64, hash string) (bool, error) {
	res, err := s.DB.Exec(ctx, `UPDATE sys_user_totp_recovery_code SET used_at = ? WHERE user_id = ? AND code_hash = ? AND used_at IS NULL`,
		time.Now().UTC(), userID, hash)
	if err != nil {
		return false, err
	}
	n, err := res.RowsAffected()
	if err != nil {
		return false, err
	}
	return n > 0, nil
}

// ---- Login challenge ----

func (s *Store) CreateLoginChallenge(ctx context.Context, q Querier, c *entity.LoginChallenge) (int64, error) {
	res, err := q.Exec(ctx, `INSERT INTO sys_login_challenge (user_id, token_hash, expires_at, attempts, ip, user_agent, created_at)
		VALUES (?, ?, ?, 0, ?, ?, ?)`, c.UserID, c.TokenHash, c.ExpiresAt, c.IP, c.UserAgent, c.CreatedAt)
	if err != nil {
		return 0, err
	}
	return res.LastInsertId()
}

func (s *Store) LoginChallengeByTokenHash(ctx context.Context, hash string) (*entity.LoginChallenge, error) {
	var c entity.LoginChallenge
	err := s.DB.GetScan(ctx, &c, `SELECT id, user_id, token_hash, expires_at, attempts, consumed_at, ip, user_agent, created_at
		FROM sys_login_challenge WHERE token_hash = ?`, hash)
	if errors.Is(err, sql.ErrNoRows) || (err == nil && c.ID == 0) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &c, nil
}

func (s *Store) IncrementLoginChallenge(ctx context.Context, id int64) (int, error) {
	if _, err := s.DB.Exec(ctx, "UPDATE sys_login_challenge SET attempts = attempts + 1 WHERE id = ?", id); err != nil {
		return 0, err
	}
	v, err := s.DB.GetValue(ctx, "SELECT attempts FROM sys_login_challenge WHERE id = ?", id)
	if err != nil {
		return 0, err
	}
	return v.Int(), nil
}

func (s *Store) ConsumeLoginChallenge(ctx context.Context, id int64) error {
	_, err := s.DB.Exec(ctx, "UPDATE sys_login_challenge SET consumed_at = ? WHERE id = ? AND consumed_at IS NULL", time.Now().UTC(), id)
	return err
}

// PruneLoginChallenges removes spent or expired challenges.
func (s *Store) PruneLoginChallenges(ctx context.Context, before time.Time) error {
	_, err := s.DB.Exec(ctx, "DELETE FROM sys_login_challenge WHERE expires_at < ? OR consumed_at IS NOT NULL", before)
	return err
}

// ---- Role TOTP policy & data scope ----

func (s *Store) SetRoleTOTPRequired(ctx context.Context, roleID int64, required bool) error {
	_, err := s.DB.Exec(ctx, "UPDATE sys_role SET totp_required = ?, updated_at = ? WHERE id = ?", s.D.Boolean(required), time.Now().UTC(), roleID)
	return err
}

func (s *Store) RoleTOTPRequired(ctx context.Context, roleIDs []int64) (bool, error) {
	if len(roleIDs) == 0 {
		return false, nil
	}
	v, err := s.DB.GetValue(ctx, "SELECT COUNT(*) FROM sys_role WHERE totp_required = 1 AND id IN ("+placeholders(len(roleIDs))+")", int64Args(roleIDs)...)
	if err != nil {
		return false, err
	}
	return v.Int() > 0, nil
}

type roleDataScopeRow struct {
	RoleID        int64     `orm:"role_id"`
	Scope         string    `orm:"scope"`
	CustomDeptIDs string    `orm:"custom_dept_ids"`
	UpdatedBy     string    `orm:"updated_by"`
	UpdatedAt     time.Time `orm:"updated_at"`
}

func (s *Store) RoleDataScope(ctx context.Context, roleID int64) (*entity.RoleDataScope, error) {
	var r roleDataScopeRow
	err := s.DB.GetScan(ctx, &r, "SELECT role_id, scope, custom_dept_ids, updated_by, updated_at FROM sys_role_data_scope WHERE role_id = ?", roleID)
	if errors.Is(err, sql.ErrNoRows) || (err == nil && r.RoleID == 0) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &entity.RoleDataScope{RoleID: r.RoleID, Scope: r.Scope, CustomDeptIDs: r.CustomDeptIDs, UpdatedBy: r.UpdatedBy, UpdatedAt: r.UpdatedAt}, nil
}

func (s *Store) ListRoleDataScopes(ctx context.Context) ([]entity.RoleDataScope, error) {
	rows, err := s.DB.GetAll(ctx, `SELECT role_id, scope, custom_dept_ids, updated_by, updated_at FROM sys_role_data_scope ORDER BY role_id`)
	if err != nil {
		return nil, err
	}
	out := make([]entity.RoleDataScope, 0, len(rows))
	for _, row := range rows {
		out = append(out, entity.RoleDataScope{
			RoleID: row["role_id"].Int64(), Scope: row["scope"].String(),
			CustomDeptIDs: row["custom_dept_ids"].String(), UpdatedBy: row["updated_by"].String(),
			UpdatedAt: row["updated_at"].Time(),
		})
	}
	return out, nil
}

func (s *Store) SetRoleDataScope(ctx context.Context, q Querier, roleID int64, scope, customDeptIDs, updatedBy string, now time.Time) error {
	clause := s.D.UpsertClause([]string{"role_id"}, []string{"scope", "custom_dept_ids", "updated_by", "updated_at"})
	_, err := q.Exec(ctx, `INSERT INTO sys_role_data_scope (role_id, scope, custom_dept_ids, updated_by, updated_at)
		VALUES (?, ?, ?, ?, ?)`+clause, roleID, scope, customDeptIDs, updatedBy, now)
	return err
}

// DepartmentSubtreeIDs returns a department and all of its descendants using
// the materialised path convention (/1/2/3).
func (s *Store) DepartmentSubtreeIDs(ctx context.Context, deptID int64) ([]int64, error) {
	dept, err := s.DepartmentByID(ctx, deptID)
	if err != nil || dept == nil {
		return nil, err
	}
	prefix := dept.Path
	if prefix == "" {
		prefix = "/" + strconv.FormatInt(dept.ID, 10)
	}
	rows, err := s.DB.GetAll(ctx, "SELECT id FROM sys_department WHERE id = ? OR path LIKE ?", deptID, prefix+"/%")
	if err != nil {
		return nil, err
	}
	out := make([]int64, 0, len(rows))
	for _, row := range rows {
		out = append(out, row["id"].Int64())
	}
	return out, nil
}

func placeholders(n int) string {
	if n <= 0 {
		return ""
	}
	out := make([]byte, 0, n*2)
	for i := 0; i < n; i++ {
		if i > 0 {
			out = append(out, ',')
		}
		out = append(out, '?')
	}
	return string(out)
}

func int64Args(ids []int64) []any {
	out := make([]any, 0, len(ids))
	for _, id := range ids {
		out = append(out, id)
	}
	return out
}
