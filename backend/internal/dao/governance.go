package dao

import (
	"context"
	"time"

	"github.com/gogf/gf/v2/database/gdb"

	"gmcms.local/server/internal/model/entity"
)

// GovernanceUser is the minimal account projection used by the default/shared
// account scanner.
type GovernanceUser struct {
	ID                 int64      `orm:"id"`
	Username           string     `orm:"username"`
	DisplayName        string     `orm:"display_name"`
	Status             string     `orm:"status"`
	MustChangePassword bool       `orm:"must_change_password"`
	LastLoginAt        *time.Time `orm:"last_login_at"`
	CreatedAt          time.Time  `orm:"created_at"`
}

// GovernanceRow joins a finding with its account identity for listing.
type GovernanceRow struct {
	entity.AccountGovernanceFinding
	Username    string `orm:"username"`
	DisplayName string `orm:"display_name"`
	DeptID      int64  `orm:"dept_id"`
}

func (s *Store) ListGovernanceUsers(ctx context.Context) ([]GovernanceUser, error) {
	var out []GovernanceUser
	err := s.DB.GetScan(ctx, &out, `SELECT id, username, display_name, status, must_change_password, last_login_at, created_at
		FROM sys_user ORDER BY id`)
	return out, err
}

// UpsertGovernanceFinding records a finding once per (user, issue). Existing
// handling state is preserved; evidence and detection time are refreshed.
func (s *Store) UpsertGovernanceFinding(ctx context.Context, q Querier, userID int64, issueType, severity, evidence string, now time.Time) error {
	clause := s.D.UpsertClause([]string{"user_id", "issue_type"}, []string{"severity", "evidence", "detected_at"})
	_, err := q.Exec(ctx, `INSERT INTO sys_account_governance (user_id, issue_type, severity, status, note, evidence, detected_at)
		VALUES (?, ?, ?, 'open', '', ?, ?)`+clause, userID, issueType, severity, evidence, now)
	return err
}

func (s *Store) ListGovernanceFindings(ctx context.Context, status string, offset, limit int) ([]GovernanceRow, int, error) {
	where := "1=1"
	args := []any{}
	if status != "" {
		where = "g.status = ?"
		args = append(args, status)
	}
	count, err := s.DB.GetValue(ctx, "SELECT COUNT(*) FROM sys_account_governance g WHERE "+where, args...)
	if err != nil {
		return nil, 0, err
	}
	q, pageArgs := s.D.Paginate(`SELECT g.id, g.user_id, g.issue_type, g.severity, g.status, g.note, g.evidence,
		g.detected_at, g.handled_by, g.handled_at, u.username, u.display_name, u.dept_id
		FROM sys_account_governance g JOIN sys_user u ON u.id = g.user_id
		WHERE `+where+` ORDER BY g.id DESC`, offset, limit)
	rows, err := s.DB.GetAll(ctx, q, append(args, pageArgs...)...)
	if err != nil {
		return nil, 0, err
	}
	out := make([]GovernanceRow, 0, len(rows))
	for _, row := range rows {
		out = append(out, GovernanceRow{
			AccountGovernanceFinding: entity.AccountGovernanceFinding{
				ID: row["id"].Int64(), UserID: row["user_id"].Int64(), IssueType: row["issue_type"].String(),
				Severity: row["severity"].String(), Status: row["status"].String(), Note: row["note"].String(),
				Evidence: row["evidence"].String(), DetectedAt: row["detected_at"].Time(),
				HandledBy: row["handled_by"].String(), HandledAt: timePtr(row["handled_at"]),
			},
			Username: row["username"].String(), DisplayName: row["display_name"].String(), DeptID: row["dept_id"].Int64(),
		})
	}
	return out, count.Int(), nil
}

func (s *Store) GovernanceFindingByID(ctx context.Context, id int64) (*GovernanceRow, error) {
	rows, err := s.DB.GetAll(ctx, `SELECT g.id, g.user_id, g.issue_type, g.severity, g.status, g.note, g.evidence,
		g.detected_at, g.handled_by, g.handled_at, u.username, u.display_name, u.dept_id
		FROM sys_account_governance g JOIN sys_user u ON u.id = g.user_id WHERE g.id = ?`, id)
	if err != nil {
		return nil, err
	}
	if len(rows) == 0 {
		return nil, nil
	}
	row := rows[0]
	return &GovernanceRow{
		AccountGovernanceFinding: entity.AccountGovernanceFinding{
			ID: row["id"].Int64(), UserID: row["user_id"].Int64(), IssueType: row["issue_type"].String(),
			Severity: row["severity"].String(), Status: row["status"].String(), Note: row["note"].String(),
			Evidence: row["evidence"].String(), DetectedAt: row["detected_at"].Time(),
			HandledBy: row["handled_by"].String(), HandledAt: timePtr(row["handled_at"]),
		},
		Username: row["username"].String(), DisplayName: row["display_name"].String(), DeptID: row["dept_id"].Int64(),
	}, nil
}

func (s *Store) MarkGovernanceHandled(ctx context.Context, q Querier, id int64, status, note, handledBy string, now time.Time) error {
	_, err := q.Exec(ctx, `UPDATE sys_account_governance SET status = ?, note = ?, handled_by = ?, handled_at = ? WHERE id = ?`,
		status, note, handledBy, now, id)
	return err
}

func (s *Store) CountOpenGovernanceFindings(ctx context.Context) (int, error) {
	v, err := s.DB.GetValue(ctx, "SELECT COUNT(*) FROM sys_account_governance WHERE status = 'open'")
	if err != nil {
		return 0, err
	}
	return v.Int(), nil
}

// SetUsername renames an account (governance remediation).
func (s *Store) SetUsername(ctx context.Context, q Querier, id int64, username string, now time.Time) error {
	_, err := q.Exec(ctx, "UPDATE sys_user SET username = ?, updated_at = ? WHERE id = ?", username, now, id)
	return err
}

// RequirePasswordChange forces a password rotation at next login.
func (s *Store) RequirePasswordChange(ctx context.Context, q Querier, id int64, now time.Time) error {
	_, err := q.Exec(ctx, "UPDATE sys_user SET must_change_password = 1, password_updated_at = ?, updated_at = ? WHERE id = ?", now, now, id)
	return err
}

// CountAuditEvents returns the number of audit events, used by evidence packs.
func (s *Store) CountAuditEvents(ctx context.Context, since time.Time) (int, error) {
	v, err := s.DB.GetValue(ctx, "SELECT COUNT(*) FROM sys_audit_event WHERE occurred_at >= ?", since)
	if err != nil {
		return 0, err
	}
	return v.Int(), nil
}

func timePtr(v gdb.Value) *time.Time {
	if v.IsNil() {
		return nil
	}
	t := v.Time()
	if t.IsZero() {
		return nil
	}
	return &t
}
