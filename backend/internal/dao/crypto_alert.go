package dao

import (
	"context"
	"database/sql"
	"errors"
	"strings"
	"time"

	"github.com/gogf/gf/v2/database/gdb"

	"gmcms.local/server/internal/model/entity"
)

const cryptoAlertColumns = `SELECT id, alert_type, severity, title, message, source_type, source_id, source_name,
	status, occurred_at, acknowledged_by, acknowledged_at, closed_by, closed_at, created_at, updated_at`

// CryptoAlertFilter selects alerts for the inbox.
type CryptoAlertFilter struct {
	Status   string
	Severity string
	Type     string
	Limit    int
}

// ListCryptoAlerts returns alerts, newest first.
func (s *Store) ListCryptoAlerts(ctx context.Context, f CryptoAlertFilter) ([]entity.CryptoAlert, error) {
	where := []string{"1=1"}
	args := []any{}
	if f.Status != "" {
		where = append(where, "status = ?")
		args = append(args, f.Status)
	}
	if f.Severity != "" {
		where = append(where, "severity = ?")
		args = append(args, f.Severity)
	}
	if f.Type != "" {
		where = append(where, "alert_type = ?")
		args = append(args, f.Type)
	}
	limit := f.Limit
	if limit <= 0 || limit > 500 {
		limit = 200
	}
	var out []entity.CryptoAlert
	err := s.DB.GetScan(ctx, &out, cryptoAlertColumns+" FROM sys_crypto_alert WHERE "+
		strings.Join(where, " AND ")+" ORDER BY occurred_at DESC, id DESC LIMIT ?", append(args, limit)...)
	return out, err
}

// CryptoAlertByID loads one alert.
func (s *Store) CryptoAlertByID(ctx context.Context, id int64) (*entity.CryptoAlert, error) {
	var a entity.CryptoAlert
	err := s.DB.GetScan(ctx, &a, cryptoAlertColumns+" FROM sys_crypto_alert WHERE id = ?", id)
	if errors.Is(err, sql.ErrNoRows) || (err == nil && a.ID == 0) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &a, nil
}

// HasOpenCryptoAlert reports whether the same source already has an open or
// acknowledged alert of this type, so the periodic job stays idempotent.
func (s *Store) HasOpenCryptoAlert(ctx context.Context, alertType string, sourceID int64) (bool, error) {
	v, err := s.DB.GetValue(ctx, `SELECT COUNT(*) FROM sys_crypto_alert
		WHERE alert_type = ? AND source_id = ? AND status IN ('open', 'acknowledged')`, alertType, sourceID)
	if err != nil {
		return false, err
	}
	return v.Int() > 0, nil
}

// InsertCryptoAlert persists a new alert.
func (s *Store) InsertCryptoAlert(ctx context.Context, q gdb.DB, a *entity.CryptoAlert) (int64, error) {
	res, err := q.Exec(ctx, `INSERT INTO sys_crypto_alert
		(alert_type, severity, title, message, source_type, source_id, source_name, status, occurred_at,
		 acknowledged_by, acknowledged_at, closed_by, closed_at, created_at, updated_at)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '', NULL, '', NULL, ?, ?)`,
		a.Type, a.Severity, a.Title, a.Message, a.SourceType, a.SourceID, a.SourceName, a.Status,
		a.OccurredAt, a.CreatedAt, a.UpdatedAt)
	if err != nil {
		return 0, err
	}
	return res.LastInsertId()
}

// AcknowledgeCryptoAlert records who accepted the alert.
func (s *Store) AcknowledgeCryptoAlert(ctx context.Context, id int64, actor string, at time.Time) error {
	_, err := s.DB.Exec(ctx, `UPDATE sys_crypto_alert
		SET status = 'acknowledged', acknowledged_by = ?, acknowledged_at = ?, updated_at = ?
		WHERE id = ? AND status = 'open'`, actor, at.UTC(), at.UTC(), id)
	return err
}

// CloseCryptoAlert closes an open or acknowledged alert.
func (s *Store) CloseCryptoAlert(ctx context.Context, id int64, actor string, at time.Time) error {
	_, err := s.DB.Exec(ctx, `UPDATE sys_crypto_alert
		SET status = 'closed', closed_by = ?, closed_at = ?, updated_at = ?
		WHERE id = ? AND status IN ('open', 'acknowledged')`, actor, at.UTC(), at.UTC(), id)
	return err
}
