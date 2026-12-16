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

// D-08 alert enumerations. They are part of the published contract.
const (
	AlertStatusOpen         = "open"
	AlertStatusAcknowledged = "acknowledged"
	AlertStatusClosed       = "closed"

	AlertSeverityCritical = "critical"
	AlertSeverityHigh     = "high"
	AlertSeverityMedium   = "medium"
	AlertSeverityLow      = "low"

	AlertTypeDeviceDisconnect = "device_disconnect"
	AlertTypeDeviceDegraded   = "device_degraded"
	AlertTypeCertExpiring     = "cert_expiring"
	AlertTypeQuotaExceeded    = "quota_exceeded"
	AlertTypeKeyRotationDue   = "key_rotation_due"

	AlertSourceDevice      = "device"
	AlertSourceCertificate = "certificate"
	AlertSourceKey         = "key"
)

// CryptoAlertView is the API representation of a password-service alert.
type CryptoAlertView struct {
	ID             int64      `json:"id"`
	Type           string     `json:"type"`
	Severity       string     `json:"severity"`
	Title          string     `json:"title"`
	Message        string     `json:"message"`
	SourceType     string     `json:"sourceType"`
	SourceID       int64      `json:"sourceId"`
	SourceName     string     `json:"sourceName"`
	OccurredAt     time.Time  `json:"occurredAt"`
	Status         string     `json:"status"`
	AcknowledgedBy string     `json:"acknowledgedBy,omitempty"`
	AcknowledgedAt *time.Time `json:"acknowledgedAt,omitempty"`
	ClosedBy       string     `json:"closedBy,omitempty"`
	ClosedAt       *time.Time `json:"closedAt,omitempty"`
}

func cryptoAlertView(a entity.CryptoAlert) CryptoAlertView {
	return CryptoAlertView{
		ID: a.ID, Type: a.Type, Severity: a.Severity, Title: a.Title, Message: a.Message,
		SourceType: a.SourceType, SourceID: a.SourceID, SourceName: a.SourceName,
		OccurredAt: a.OccurredAt, Status: a.Status, AcknowledgedBy: a.AcknowledgedBy,
		AcknowledgedAt: a.AcknowledgedAt, ClosedBy: a.ClosedBy, ClosedAt: a.ClosedAt,
	}
}

func validAlertStatus(raw string) bool {
	switch raw {
	case AlertStatusOpen, AlertStatusAcknowledged, AlertStatusClosed:
		return true
	}
	return false
}

func validAlertSeverity(raw string) bool {
	switch raw {
	case AlertSeverityCritical, AlertSeverityHigh, AlertSeverityMedium, AlertSeverityLow:
		return true
	}
	return false
}

func validAlertType(raw string) bool {
	switch raw {
	case AlertTypeDeviceDisconnect, AlertTypeDeviceDegraded, AlertTypeCertExpiring,
		AlertTypeQuotaExceeded, AlertTypeKeyRotationDue:
		return true
	}
	return false
}

func validAlertSource(raw string) bool {
	switch raw {
	case AlertSourceDevice, AlertSourceCertificate, AlertSourceKey:
		return true
	}
	return false
}

// RaiseCryptoAlertInput is the internal alert submission form.
type RaiseCryptoAlertInput struct {
	Type       string
	Severity   string
	Title      string
	Message    string
	SourceType string
	SourceID   int64
	SourceName string
	OccurredAt time.Time
}

// RaiseCryptoAlert stores one alert. Duplicate open alerts for the same source
// and type are ignored so a periodic probe does not flood the inbox.
func (l *Logic) RaiseCryptoAlert(ctx context.Context, in RaiseCryptoAlertInput) (*CryptoAlertView, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	if !validAlertType(in.Type) || !validAlertSeverity(in.Severity) || !validAlertSource(in.SourceType) {
		return nil, errcode.InvalidArgument.WithDetails(map[string]string{"alert": "告警类型、级别或来源不合法"})
	}
	title := strings.TrimSpace(in.Title)
	if title == "" || len([]rune(title)) > 128 {
		return nil, errcode.InvalidArgument.WithDetails(map[string]string{"title": "不能为空且不超过 128 字"})
	}
	open, err := store.HasOpenCryptoAlert(ctx, in.Type, in.SourceID)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	if open {
		return nil, nil
	}
	occurred := in.OccurredAt
	if occurred.IsZero() {
		occurred = Now()
	}
	now := Now()
	rec := &entity.CryptoAlert{
		Type: in.Type, Severity: in.Severity, Title: title, Message: strings.TrimSpace(in.Message),
		SourceType: in.SourceType, SourceID: in.SourceID, SourceName: strings.TrimSpace(in.SourceName),
		Status: AlertStatusOpen, OccurredAt: occurred.UTC(), CreatedAt: now, UpdatedAt: now,
	}
	id, err := store.InsertCryptoAlert(ctx, store.DB, rec)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	rec.ID = id
	ev := event(consts.ActionCryptoAlertRaised, "crypto_alert", idStr(id))
	ev.RiskLevel = consts.RiskMedium
	ev.Detail = map[string]any{"type": rec.Type, "severity": rec.Severity, "sourceType": rec.SourceType, "sourceId": rec.SourceID}
	l.record(ctx, ev)
	view := cryptoAlertView(*rec)
	return &view, nil
}

// ListCryptoAlerts returns the alert inbox filtered by lifecycle state.
func (l *Logic) ListCryptoAlerts(ctx context.Context, status, severity, alertType string) ([]CryptoAlertView, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	status = strings.TrimSpace(status)
	severity = strings.TrimSpace(severity)
	alertType = strings.TrimSpace(alertType)
	if status != "" && !validAlertStatus(status) {
		return nil, errcode.InvalidArgument.WithDetails(map[string]string{"status": "仅支持 open/acknowledged/closed"})
	}
	if severity != "" && !validAlertSeverity(severity) {
		return nil, errcode.InvalidArgument.WithDetails(map[string]string{"severity": "仅支持 critical/high/medium/low"})
	}
	if alertType != "" && !validAlertType(alertType) {
		return nil, errcode.InvalidArgument.WithDetails(map[string]string{"type": "未知告警类型"})
	}
	rows, err := store.ListCryptoAlerts(ctx, dao.CryptoAlertFilter{
		Status: status, Severity: severity, Type: alertType,
	})
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	out := make([]CryptoAlertView, 0, len(rows))
	for _, row := range rows {
		out = append(out, cryptoAlertView(row))
	}
	return out, nil
}

// AcknowledgeCryptoAlert moves an open alert to the acknowledged state.
func (l *Logic) AcknowledgeCryptoAlert(ctx context.Context, p *authctx.Principal, id int64) (*CryptoAlertView, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	alert, err := store.CryptoAlertByID(ctx, id)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	if alert == nil {
		return nil, errcode.NotFound
	}
	if alert.Status != AlertStatusOpen {
		return nil, errcode.Conflict.WithDetails(map[string]string{"reason": "仅待处理告警可确认，当前状态 " + alert.Status})
	}
	now := Now()
	if err := store.AcknowledgeCryptoAlert(ctx, id, p.Username, now); err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	ev := event(consts.ActionCryptoAlertAck, "crypto_alert", idStr(id))
	ev.RiskLevel = consts.RiskMedium
	ev.Detail = map[string]any{"type": alert.Type, "severity": alert.Severity, "actor": p.Username}
	l.record(ctx, ev)
	alert.Status, alert.AcknowledgedBy, alert.AcknowledgedAt = AlertStatusAcknowledged, p.Username, &now
	view := cryptoAlertView(*alert)
	return &view, nil
}

// CloseCryptoAlert closes an open or acknowledged alert.
func (l *Logic) CloseCryptoAlert(ctx context.Context, p *authctx.Principal, id int64) (*CryptoAlertView, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	alert, err := store.CryptoAlertByID(ctx, id)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	if alert == nil {
		return nil, errcode.NotFound
	}
	if alert.Status == AlertStatusClosed {
		return nil, errcode.Conflict.WithDetails(map[string]string{"reason": "告警已关闭"})
	}
	now := Now()
	if err := store.CloseCryptoAlert(ctx, id, p.Username, now); err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	ev := event(consts.ActionCryptoAlertClosed, "crypto_alert", idStr(id))
	ev.RiskLevel = consts.RiskMedium
	ev.Detail = map[string]any{"type": alert.Type, "severity": alert.Severity, "actor": p.Username}
	l.record(ctx, ev)
	alert.Status, alert.ClosedBy, alert.ClosedAt = AlertStatusClosed, p.Username, &now
	view := cryptoAlertView(*alert)
	return &view, nil
}
