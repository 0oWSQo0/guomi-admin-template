// Package dao owns all SQL access. Business layers must not write SQL.
package dao

import (
	"context"
	"database/sql"
	"errors"
	"strings"
	"time"

	"github.com/gogf/gf/v2/database/gdb"

	"gmcms.local/server/internal/model/entity"
	"gmcms.local/server/internal/pkg/dialect"
)

// Querier is implemented by both gdb.DB and gdb.TX.
type Querier interface {
	GetOne(ctx context.Context, sql string, args ...any) (gdb.Record, error)
	GetAll(ctx context.Context, sql string, args ...any) (gdb.Result, error)
	GetValue(ctx context.Context, sql string, args ...any) (gdb.Value, error)
	Exec(ctx context.Context, sql string, args ...any) (sql.Result, error)
}

type Store struct {
	DB gdb.DB
	D  dialect.Dialect
}

func New(db gdb.DB, d dialect.Dialect) *Store { return &Store{DB: db, D: d} }

func (s *Store) Ping(ctx context.Context) error { return s.DB.PingMaster() }

// Tx runs f inside a transaction.
func (s *Store) Tx(ctx context.Context, f func(q Querier) error) error {
	return s.DB.Transaction(ctx, func(ctx context.Context, tx gdb.TX) error {
		return f(txQuerier{tx: tx})
	})
}

type txQuerier struct{ tx gdb.TX }

func (t txQuerier) GetOne(ctx context.Context, sql string, args ...any) (gdb.Record, error) {
	return t.tx.Ctx(ctx).GetOne(sql, args...)
}

func (t txQuerier) GetAll(ctx context.Context, sql string, args ...any) (gdb.Result, error) {
	return t.tx.Ctx(ctx).GetAll(sql, args...)
}

func (t txQuerier) GetValue(ctx context.Context, sql string, args ...any) (gdb.Value, error) {
	return t.tx.Ctx(ctx).GetValue(sql, args...)
}

func (t txQuerier) Exec(ctx context.Context, sql string, args ...any) (sql.Result, error) {
	return t.tx.Ctx(ctx).Exec(sql, args...)
}

// IsDuplicate detects duplicate-key errors from MariaDB (1062) and SQLite.
func IsDuplicate(err error) bool {
	if err == nil {
		return false
	}
	msg := err.Error()
	return strings.Contains(msg, "Duplicate entry") || strings.Contains(msg, "Error 1062") ||
		strings.Contains(msg, "UNIQUE constraint failed")
}

func scanUser(rec gdb.Record) (*entity.User, error) {
	if rec.IsEmpty() {
		// A missing username is a normal lookup outcome (login must answer 401,
		// not 500). Callers detect absence via a nil user.
		return nil, nil
	}
	var u entity.User
	if err := rec.Struct(&u); err != nil {
		return nil, err
	}
	return &u, nil
}

// ---- Users ----

func (s *Store) UserByID(ctx context.Context, id int64) (*entity.User, error) {
	rec, err := s.DB.GetOne(ctx, userColumns+" FROM sys_user WHERE id = ?", id)
	if err != nil {
		return nil, err
	}
	return scanUser(rec)
}

func (s *Store) UserByUsername(ctx context.Context, username string) (*entity.User, error) {
	rec, err := s.DB.GetOne(ctx, userColumns+" FROM sys_user WHERE username = ?", username)
	if err != nil {
		return nil, err
	}
	return scanUser(rec)
}

const userColumns = `SELECT id, username, display_name, email, email_index, phone, phone_index, dept_id, position_id, status,
	password_hash, password_updated_at, must_change_password, failed_count, locked_until,
	last_login_at, last_login_ip, created_at, updated_at`

type UserFilter struct {
	Keyword    string
	PhoneIndex string
	EmailIndex string
	DeptID     int64
	Status     string
	Offset     int
	Limit      int
	// Scope applies row-level data permission. A nil scope means unrestricted
	// (caller already resolved that the principal holds an "all" scope).
	Scope *ScopeFilter
}

// ScopeFilter is a resolved row-level data range. When All is false only the
// listed departments plus the optional self account are visible.
type ScopeFilter struct {
	All        bool
	DeptIDs    []int64
	SelfUserID int64
}

func (f *ScopeFilter) condition(where *[]string, args *[]any) {
	if f == nil || f.All {
		return
	}
	clauses := []string{}
	if len(f.DeptIDs) > 0 {
		placeholders := strings.TrimRight(strings.Repeat("?,", len(f.DeptIDs)), ",")
		clauses = append(clauses, "dept_id IN ("+placeholders+")")
		for _, id := range f.DeptIDs {
			*args = append(*args, id)
		}
	}
	if f.SelfUserID > 0 {
		clauses = append(clauses, "id = ?")
		*args = append(*args, f.SelfUserID)
	}
	if len(clauses) == 0 {
		*where = append(*where, "1=0")
		return
	}
	*where = append(*where, "("+strings.Join(clauses, " OR ")+")")
}

func (s *Store) ListUsers(ctx context.Context, f UserFilter) ([]entity.User, int, error) {
	where := []string{"1=1"}
	args := []any{}
	f.Scope.condition(&where, &args)
	keywords := []string{}
	if f.Keyword != "" {
		keywords = append(keywords, "username LIKE ?", "display_name LIKE ?")
		kw := "%" + f.Keyword + "%"
		args = append(args, kw, kw)
	}
	if f.PhoneIndex != "" {
		keywords = append(keywords, "phone_index = ?")
		args = append(args, f.PhoneIndex)
	}
	if f.EmailIndex != "" {
		keywords = append(keywords, "email_index = ?")
		args = append(args, f.EmailIndex)
	}
	if len(keywords) > 0 {
		where = append(where, "("+strings.Join(keywords, " OR ")+")")
	}
	if f.DeptID > 0 {
		where = append(where, "dept_id = ?")
		args = append(args, f.DeptID)
	}
	if f.Status != "" {
		where = append(where, "status = ?")
		args = append(args, f.Status)
	}
	cond := strings.Join(where, " AND ")
	count, err := s.DB.GetValue(ctx, "SELECT COUNT(*) FROM sys_user WHERE "+cond, args...)
	if err != nil {
		return nil, 0, err
	}
	q, pageArgs := s.D.Paginate(userColumns+" FROM sys_user WHERE "+cond+" ORDER BY id DESC", f.Offset, f.Limit)
	var users []entity.User
	if err := s.DB.GetScan(ctx, &users, q, append(args, pageArgs...)...); err != nil {
		return nil, 0, err
	}
	return users, count.Int(), nil
}

func (s *Store) InsertUser(ctx context.Context, q Querier, u *entity.User) (int64, error) {
	res, err := q.Exec(ctx, `INSERT INTO sys_user (username, display_name, email, email_index, phone, phone_index,
		dept_id, position_id, status, password_hash, password_updated_at, must_change_password, failed_count, locked_until, created_at, updated_at)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, NULL, ?, ?)`,
		u.Username, u.DisplayName, u.Email, u.EmailIndex, u.Phone, u.PhoneIndex, u.DeptID, u.PositionID, u.Status,
		u.PasswordHash, u.PasswordUpdatedAt, u.MustChangePassword, u.CreatedAt, u.UpdatedAt)
	if err != nil {
		return 0, err
	}
	return res.LastInsertId()
}

func (s *Store) UpdateUserProfile(ctx context.Context, q Querier, id int64, displayName, email, emailIndex, phone, phoneIndex string, deptID, positionID int64) error {
	_, err := q.Exec(ctx, `UPDATE sys_user SET display_name = ?, email = ?, email_index = ?, phone = ?, phone_index = ?,
		dept_id = ?, position_id = ?, updated_at = ? WHERE id = ?`,
		displayName, email, emailIndex, phone, phoneIndex, deptID, positionID, time.Now().UTC(), id)
	return err
}

func (s *Store) SetUserStatus(ctx context.Context, q Querier, id int64, status string) error {
	_, err := q.Exec(ctx, "UPDATE sys_user SET status = ?, updated_at = ? WHERE id = ?", status, time.Now().UTC(), id)
	return err
}

func (s *Store) SetUserLockedUntil(ctx context.Context, id int64, until *time.Time) error {
	_, err := s.DB.Exec(ctx, "UPDATE sys_user SET locked_until = ?, failed_count = 0, updated_at = ? WHERE id = ?", until, time.Now().UTC(), id)
	return err
}

func (s *Store) IncrementLoginFailure(ctx context.Context, id int64) (int, error) {
	if _, err := s.DB.Exec(ctx, "UPDATE sys_user SET failed_count = failed_count + 1, updated_at = ? WHERE id = ?", time.Now().UTC(), id); err != nil {
		return 0, err
	}
	v, err := s.DB.GetValue(ctx, "SELECT failed_count FROM sys_user WHERE id = ?", id)
	if err != nil {
		return 0, err
	}
	return v.Int(), nil
}

func (s *Store) ResetLoginFailure(ctx context.Context, id int64) error {
	_, err := s.DB.Exec(ctx, "UPDATE sys_user SET failed_count = 0, locked_until = NULL, updated_at = ? WHERE id = ?", time.Now().UTC(), id)
	return err
}

func (s *Store) SetLoginSuccess(ctx context.Context, id int64, ip string) error {
	now := time.Now().UTC()
	_, err := s.DB.Exec(ctx, "UPDATE sys_user SET failed_count = 0, locked_until = NULL, last_login_at = ?, last_login_ip = ?, updated_at = ? WHERE id = ?", now, ip, now, id)
	return err
}

func (s *Store) UpdatePassword(ctx context.Context, q Querier, id int64, hash string, mustChange bool) error {
	now := time.Now().UTC()
	_, err := q.Exec(ctx, "UPDATE sys_user SET password_hash = ?, password_updated_at = ?, must_change_password = ?, failed_count = 0, locked_until = NULL, updated_at = ? WHERE id = ?",
		hash, now, mustChange, now, id)
	return err
}

func (s *Store) UserRoles(ctx context.Context, userID int64) ([]entity.Role, error) {
	var roles []entity.Role
	err := s.DB.GetScan(ctx, &roles, `SELECT r.id, r.parent_id, r.code, r.name, r.description, r.builtin, r.status, r.totp_required, r.created_at, r.updated_at
		FROM sys_role r JOIN sys_user_role ur ON ur.role_id = r.id WHERE ur.user_id = ? ORDER BY r.id`, userID)
	return roles, err
}

// UserRolesBatch loads roles for many users in one query.
func (s *Store) UserRolesBatch(ctx context.Context, userIDs []int64) (map[int64][]entity.Role, error) {
	out := map[int64][]entity.Role{}
	if len(userIDs) == 0 {
		return out, nil
	}
	placeholders := strings.TrimRight(strings.Repeat("?,", len(userIDs)), ",")
	args := make([]any, 0, len(userIDs))
	for _, id := range userIDs {
		args = append(args, id)
	}
	rows, err := s.DB.GetAll(ctx, `SELECT ur.user_id, r.id, r.parent_id, r.code, r.name, r.description, r.builtin, r.status, r.totp_required, r.created_at, r.updated_at
		FROM sys_role r JOIN sys_user_role ur ON ur.role_id = r.id WHERE ur.user_id IN (`+placeholders+`) ORDER BY r.id`, args...)
	if err != nil {
		return nil, err
	}
	for _, row := range rows {
		uid := row["user_id"].Int64()
		r := entity.Role{
			ID: row["id"].Int64(), ParentID: row["parent_id"].Int64(), Code: row["code"].String(),
			Name: row["name"].String(), Description: row["description"].String(),
			Builtin: row["builtin"].Bool(), Status: row["status"].String(),
			TOTPRequired: row["totp_required"].Bool(),
			CreatedAt:    row["created_at"].Time(), UpdatedAt: row["updated_at"].Time(),
		}
		out[uid] = append(out[uid], r)
	}
	return out, nil
}

func (s *Store) SetUserRoles(ctx context.Context, q Querier, userID int64, roleIDs []int64, assignedBy string) error {
	if _, err := q.Exec(ctx, "DELETE FROM sys_user_role WHERE user_id = ?", userID); err != nil {
		return err
	}
	for _, rid := range roleIDs {
		if _, err := q.Exec(ctx, "INSERT INTO sys_user_role (user_id, role_id, assigned_by, assigned_at) VALUES (?, ?, ?, ?)",
			userID, rid, assignedBy, time.Now().UTC()); err != nil {
			return err
		}
	}
	return nil
}

func (s *Store) CountUsersWithRole(ctx context.Context, roleID int64) (int, error) {
	v, err := s.DB.GetValue(ctx, `SELECT COUNT(*) FROM sys_user_role ur JOIN sys_user u ON u.id = ur.user_id
		WHERE ur.role_id = ? AND u.status = 'active'`, roleID)
	if err != nil {
		return 0, err
	}
	return v.Int(), nil
}

func (s *Store) CountUsersWithRoleCode(ctx context.Context, code string) (int, error) {
	v, err := s.DB.GetValue(ctx, `SELECT COUNT(DISTINCT ur.user_id) FROM sys_user_role ur
		JOIN sys_role r ON r.id = ur.role_id JOIN sys_user u ON u.id = ur.user_id
		WHERE r.code = ? AND u.status = 'active'`, code)
	if err != nil {
		return 0, err
	}
	return v.Int(), nil
}

// ---- Login failures / password history ----

func (s *Store) AddLoginFailure(ctx context.Context, username, ip string) error {
	_, err := s.DB.Exec(ctx, "INSERT INTO sys_login_failure (username, ip, failed_at) VALUES (?, ?, ?)", username, ip, time.Now().UTC())
	return err
}

func (s *Store) CountLoginFailures(ctx context.Context, username string, since time.Time) (int, error) {
	v, err := s.DB.GetValue(ctx, "SELECT COUNT(*) FROM sys_login_failure WHERE username = ? AND failed_at >= ?", username, since)
	if err != nil {
		return 0, err
	}
	return v.Int(), nil
}

func (s *Store) CountIPFailures(ctx context.Context, ip string, since time.Time) (int, error) {
	v, err := s.DB.GetValue(ctx, "SELECT COUNT(*) FROM sys_login_failure WHERE ip = ? AND failed_at >= ?", ip, since)
	if err != nil {
		return 0, err
	}
	return v.Int(), nil
}

func (s *Store) ClearLoginFailures(ctx context.Context, username string) error {
	_, err := s.DB.Exec(ctx, "DELETE FROM sys_login_failure WHERE username = ?", username)
	return err
}

func (s *Store) PruneLoginFailures(ctx context.Context, before time.Time) error {
	_, err := s.DB.Exec(ctx, "DELETE FROM sys_login_failure WHERE failed_at < ?", before)
	return err
}

func (s *Store) AddPasswordHistory(ctx context.Context, q Querier, userID int64, hash string) error {
	_, err := q.Exec(ctx, "INSERT INTO sys_password_history (user_id, password_hash, created_at) VALUES (?, ?, ?)", userID, hash, time.Now().UTC())
	return err
}

func (s *Store) RecentPasswordHashes(ctx context.Context, userID int64, limit int) ([]string, error) {
	if limit <= 0 {
		limit = 5
	}
	rows, err := s.DB.GetAll(ctx, "SELECT password_hash FROM sys_password_history WHERE user_id = ? ORDER BY id DESC LIMIT ?", userID, limit)
	if err != nil {
		return nil, err
	}
	out := make([]string, 0, len(rows))
	for _, row := range rows {
		out = append(out, row["password_hash"].String())
	}
	return out, nil
}

// ---- Sessions ----

func (s *Store) CreateSession(ctx context.Context, sess *entity.Session) (int64, error) {
	res, err := s.DB.Exec(ctx, `INSERT INTO sys_session (user_id, token_hash, ip, user_agent, created_at, last_seen_at, expires_at)
		VALUES (?, ?, ?, ?, ?, ?, ?)`, sess.UserID, sess.TokenHash, sess.IP, sess.UserAgent, sess.CreatedAt, sess.LastSeenAt, sess.ExpiresAt)
	if err != nil {
		return 0, err
	}
	return res.LastInsertId()
}

func (s *Store) SessionByTokenHash(ctx context.Context, hash string) (*entity.Session, error) {
	var sess entity.Session
	err := s.DB.GetScan(ctx, &sess, `SELECT id, user_id, token_hash, ip, user_agent, created_at, last_seen_at, expires_at, revoked_at, revoke_reason
		FROM sys_session WHERE token_hash = ?`, hash)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	if sess.ID == 0 {
		return nil, nil
	}
	return &sess, nil
}

func (s *Store) TouchSession(ctx context.Context, id int64, at time.Time) error {
	_, err := s.DB.Exec(ctx, "UPDATE sys_session SET last_seen_at = ? WHERE id = ?", at, id)
	return err
}

// SessionByID loads a session row by primary key.
func (s *Store) SessionByID(ctx context.Context, id int64) (*entity.Session, error) {
	var sess entity.Session
	err := s.DB.GetScan(ctx, &sess, `SELECT id, user_id, token_hash, ip, user_agent, created_at, last_seen_at, expires_at, revoked_at, revoke_reason
		FROM sys_session WHERE id = ?`, id)
	if errors.Is(err, sql.ErrNoRows) || sess.ID == 0 {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &sess, nil
}

func (s *Store) RevokeSession(ctx context.Context, q Querier, id int64, reason string) error {
	_, err := q.Exec(ctx, "UPDATE sys_session SET revoked_at = ?, revoke_reason = ? WHERE id = ? AND revoked_at IS NULL", time.Now().UTC(), reason, id)
	return err
}

func (s *Store) RevokeSessionsForUser(ctx context.Context, q Querier, userID int64, reason string) error {
	_, err := q.Exec(ctx, "UPDATE sys_session SET revoked_at = ?, revoke_reason = ? WHERE user_id = ? AND revoked_at IS NULL", time.Now().UTC(), reason, userID)
	return err
}

// RevokeOtherSessions revokes every active session of a user except keepID.
func (s *Store) RevokeOtherSessions(ctx context.Context, q Querier, userID, keepID int64, reason string) error {
	_, err := q.Exec(ctx, "UPDATE sys_session SET revoked_at = ?, revoke_reason = ? WHERE user_id = ? AND id <> ? AND revoked_at IS NULL",
		time.Now().UTC(), reason, userID, keepID)
	return err
}

func (s *Store) ActiveSessionCount(ctx context.Context, userID int64) (int, error) {
	v, err := s.DB.GetValue(ctx, "SELECT COUNT(*) FROM sys_session WHERE user_id = ? AND revoked_at IS NULL AND expires_at > ?", userID, time.Now().UTC())
	if err != nil {
		return 0, err
	}
	return v.Int(), nil
}

func (s *Store) ListSessions(ctx context.Context, userID int64, offset, limit int) ([]entity.Session, int, error) {
	where := "1=1"
	args := []any{}
	if userID > 0 {
		where = "user_id = ?"
		args = append(args, userID)
	}
	v, err := s.DB.GetValue(ctx, "SELECT COUNT(*) FROM sys_session WHERE "+where, args...)
	if err != nil {
		return nil, 0, err
	}
	q, pageArgs := s.D.Paginate(`SELECT id, user_id, token_hash, ip, user_agent, created_at, last_seen_at, expires_at, revoked_at, revoke_reason
		FROM sys_session WHERE `+where+` ORDER BY id DESC`, offset, limit)
	var out []entity.Session
	if err := s.DB.GetScan(ctx, &out, q, append(args, pageArgs...)...); err != nil {
		return nil, 0, err
	}
	return out, v.Int(), nil
}

func (s *Store) OldestActiveSession(ctx context.Context, userID int64) (*entity.Session, error) {
	var sess entity.Session
	err := s.DB.GetScan(ctx, &sess, `SELECT id, user_id, token_hash, ip, user_agent, created_at, last_seen_at, expires_at, revoked_at, revoke_reason
		FROM sys_session WHERE user_id = ? AND revoked_at IS NULL AND expires_at > ? ORDER BY id ASC LIMIT 1`, userID, time.Now().UTC())
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	if sess.ID == 0 {
		return nil, nil
	}
	return &sess, nil
}

// ---- Config ----

func (s *Store) ConfigValue(ctx context.Context, key string) (string, error) {
	v, err := s.DB.GetValue(ctx, "SELECT config_value FROM sys_config WHERE config_key = ?", key)
	if err != nil {
		return "", err
	}
	return v.String(), nil
}

func (s *Store) ListConfigs(ctx context.Context) ([]entity.Config, error) {
	var out []entity.Config
	err := s.DB.GetScan(ctx, &out, "SELECT config_key, config_value, description, updated_by, updated_at FROM sys_config ORDER BY config_key")
	return out, err
}

func (s *Store) SetConfig(ctx context.Context, q Querier, key, value, updatedBy string, description *string) error {
	clause := s.D.UpsertClause([]string{"config_key"}, []string{"config_value", "updated_by", "updated_at"})
	if description != nil {
		clause = s.D.UpsertClause([]string{"config_key"}, []string{"config_value", "description", "updated_by", "updated_at"})
		_, err := q.Exec(ctx, `INSERT INTO sys_config (config_key, config_value, description, updated_by, updated_at)
			VALUES (?, ?, ?, ?, ?)`+clause, key, value, *description, updatedBy, time.Now().UTC())
		return err
	}
	_, err := q.Exec(ctx, `INSERT INTO sys_config (config_key, config_value, description, updated_by, updated_at)
		VALUES (?, ?, '', ?, ?)`+clause, key, value, updatedBy, time.Now().UTC())
	return err
}

// ---- Install / license ----

func (s *Store) InstallRecord(ctx context.Context) (*entity.InstallRecord, error) {
	var r entity.InstallRecord
	err := s.DB.GetScan(ctx, &r, "SELECT install_id, version, installed_at, installed_by, bootstrap_done FROM sys_install WHERE id = 1")
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	if r.InstallID == "" {
		return nil, nil
	}
	return &r, nil
}

func (s *Store) InsertInstallRecord(ctx context.Context, q Querier, r entity.InstallRecord) error {
	_, err := q.Exec(ctx, `INSERT INTO sys_install (id, install_id, version, installed_at, installed_by, bootstrap_done)
		VALUES (1, ?, ?, ?, ?, ?)`, r.InstallID, r.Version, r.InstalledAt, r.InstalledBy, r.BootstrapDone)
	return err
}

func (s *Store) SetBootstrapDone(ctx context.Context, q Querier) error {
	_, err := q.Exec(ctx, "UPDATE sys_install SET bootstrap_done = 1 WHERE id = 1")
	return err
}

func (s *Store) LatestLicense(ctx context.Context) (*entity.License, error) {
	var l entity.License
	err := s.DB.GetScan(ctx, &l, `SELECT id, license_type, licensed_to, max_users, expires_at, license_key, imported_by, imported_at
		FROM sys_license ORDER BY id DESC LIMIT 1`)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	if l.ID == 0 {
		return nil, nil
	}
	return &l, nil
}

func (s *Store) InsertLicense(ctx context.Context, q Querier, l entity.License) error {
	_, err := q.Exec(ctx, `INSERT INTO sys_license (license_type, licensed_to, max_users, expires_at, license_key, imported_by, imported_at)
		VALUES (?, ?, ?, ?, ?, ?, ?)`, l.LicenseType, l.LicensedTo, l.MaxUsers, l.ExpiresAt, l.LicenseKey, l.ImportedBy, l.ImportedAt)
	return err
}

func (s *Store) CountUsers(ctx context.Context) (int, error) {
	v, err := s.DB.GetValue(ctx, "SELECT COUNT(*) FROM sys_user")
	if err != nil {
		return 0, err
	}
	return v.Int(), nil
}
