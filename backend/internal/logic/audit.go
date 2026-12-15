package logic

import (
	"context"
	"encoding/json"
	"strings"
	"time"

	"gmcms.local/server/internal/model/entity"
	"gmcms.local/server/internal/pkg/audit"
	"gmcms.local/server/internal/pkg/authctx"
	"gmcms.local/server/internal/pkg/consts"
	"gmcms.local/server/internal/pkg/errcode"
)

// AuditQuery is the audit search form.
type AuditQuery struct {
	Actor     string `json:"actor"`
	Action    string `json:"action"`
	Result    string `json:"result"`
	RiskLevel string `json:"riskLevel"`
	TraceID   string `json:"traceId"`
	From      string `json:"from"`
	To        string `json:"to"`
	Page      int    `json:"page"`
	Size      int    `json:"size"`
}

// AuditItem is a decoded audit event.
type AuditItem struct {
	Seq        int64           `json:"seq"`
	EventID    string          `json:"eventId"`
	OccurredAt time.Time       `json:"occurredAt"`
	ActorID    int64           `json:"actorId"`
	ActorName  string          `json:"actorName"`
	ActorRoles []string        `json:"actorRoles"`
	Action     string          `json:"action"`
	TargetType string          `json:"targetType"`
	TargetID   string          `json:"targetId"`
	Result     string          `json:"result"`
	IP         string          `json:"ip"`
	UserAgent  string          `json:"userAgent"`
	TraceID    string          `json:"traceId"`
	RiskLevel  string          `json:"riskLevel"`
	Detail     json.RawMessage `json:"detail"`
	PrevHash   string          `json:"prevHash"`
	Hash       string          `json:"hash"`
}

// AuditPage is a paginated audit result.
type AuditPage struct {
	Total int         `json:"total"`
	Page  int         `json:"page"`
	Size  int         `json:"size"`
	Items []AuditItem `json:"items"`
}

func parseTime(value, field string) (*time.Time, error) {
	value = strings.TrimSpace(value)
	if value == "" {
		return nil, nil
	}
	for _, layout := range []string{time.RFC3339, "2006-01-02T15:04:05", "2006-01-02"} {
		if t, err := time.Parse(layout, value); err == nil {
			t = t.UTC()
			return &t, nil
		}
	}
	return nil, errcode.InvalidArgument.WithDetails(map[string]string{field: "时间格式必须为 RFC3339 或 YYYY-MM-DD"})
}

func (l *Logic) filterFrom(q AuditQuery) (audit.QueryFilter, error) {
	from, err := parseTime(q.From, "from")
	if err != nil {
		return audit.QueryFilter{}, err
	}
	to, err := parseTime(q.To, "to")
	if err != nil {
		return audit.QueryFilter{}, err
	}
	offset, limit := normalizePage(q.Page, q.Size)
	if q.Size > 200 {
		limit = 200
	}
	return audit.QueryFilter{
		Actor: strings.TrimSpace(q.Actor), Action: strings.TrimSpace(q.Action),
		Result: strings.TrimSpace(q.Result), RiskLevel: strings.TrimSpace(q.RiskLevel),
		TraceID: strings.TrimSpace(q.TraceID), From: from, To: to, Offset: offset, Limit: limit,
	}, nil
}

func toAuditItem(ev entity.AuditEvent) AuditItem {
	detail := json.RawMessage(ev.Detail)
	if len(detail) == 0 || !json.Valid(detail) {
		detail = json.RawMessage("{}")
	}
	return AuditItem{
		Seq: ev.Seq, EventID: ev.EventID, OccurredAt: ev.OccurredAt, ActorID: ev.ActorID,
		ActorName: ev.ActorName, ActorRoles: splitCodes(ev.ActorRoles), Action: ev.Action,
		TargetType: ev.TargetType, TargetID: ev.TargetID, Result: ev.Result, IP: ev.IP,
		UserAgent: ev.UserAgent, TraceID: ev.TraceID, RiskLevel: ev.RiskLevel, Detail: detail,
		PrevHash: ev.PrevHash, Hash: ev.Hash,
	}
}

// ListAuditEvents searches the audit chain.
func (l *Logic) ListAuditEvents(ctx context.Context, q AuditQuery) (*AuditPage, error) {
	store := l.Audit()
	if store == nil {
		return nil, errcode.InstallRequired
	}
	filter, err := l.filterFrom(q)
	if err != nil {
		return nil, err
	}
	events, total, err := store.Query(ctx, filter)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	items := make([]AuditItem, 0, len(events))
	for _, ev := range events {
		items = append(items, toAuditItem(ev))
	}
	page := q.Page
	if page <= 0 {
		page = 1
	}
	return &AuditPage{Total: total, Page: page, Size: filter.Limit, Items: items}, nil
}

// GetAuditEvent returns one event by its public id.
func (l *Logic) GetAuditEvent(ctx context.Context, eventID string) (*AuditItem, error) {
	store := l.Audit()
	if store == nil {
		return nil, errcode.InstallRequired
	}
	ev, err := store.ByEventID(ctx, eventID)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	if ev == nil {
		return nil, errcode.NotFound
	}
	item := toAuditItem(*ev)
	return &item, nil
}

// ExportAudit returns a capped sample of decoded events for JSONL export.
func (l *Logic) ExportAudit(ctx context.Context, p *authctx.Principal, q AuditQuery) ([]AuditItem, error) {
	store := l.Audit()
	if store == nil {
		return nil, errcode.InstallRequired
	}
	filter, err := l.filterFrom(q)
	if err != nil {
		return nil, err
	}
	limit := l.Cfg.Security.AuditExportMaxRows
	if limit <= 0 {
		limit = 10000
	}
	filter.Offset = 0
	filter.Limit = limit
	events, total, err := store.Query(ctx, filter)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	items := make([]AuditItem, 0, len(events))
	for _, ev := range events {
		items = append(items, toAuditItem(ev))
	}
	ev := event(consts.ActionAuditExported, "audit", "export")
	ev.RiskLevel = consts.RiskMedium
	ev.Detail = map[string]any{"rows": len(items), "matched": total, "filter": q}
	l.record(ctx, ev)
	return items, nil
}

// VerifyAudit recomputes the hash chain and checks batch anchors.
func (l *Logic) VerifyAudit(ctx context.Context, fromSeq, toSeq int64) (*audit.VerifyResult, error) {
	store := l.Audit()
	if store == nil {
		return nil, errcode.InstallRequired
	}
	result, err := store.Verify(ctx, fromSeq, toSeq)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	ev := event(consts.ActionAuditVerified, "audit", "chain")
	ev.Detail = map[string]any{
		"valid": result.Valid, "checked": result.Checked, "fromSeq": result.FromSeq,
		"toSeq": result.ToSeq, "brokenSeq": result.BrokenSeq, "anchorsValid": result.AnchorsValid,
	}
	if !result.Valid {
		ev.Result = consts.ResultFailure
		ev.RiskLevel = consts.RiskCritical
		ev.Detail["reason"] = result.Reason
	}
	l.record(ctx, ev)
	return result, nil
}

// AuditAnchors returns batch signature anchors.
func (l *Logic) AuditAnchors(ctx context.Context) ([]entity.AuditAnchor, error) {
	store := l.Audit()
	if store == nil {
		return nil, errcode.InstallRequired
	}
	anchors, err := store.AnchorList(ctx)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	return anchors, nil
}

// AuditStats summarises the chain for the audit dashboard.
type AuditStats struct {
	TotalEvents int64 `json:"totalEvents"`
	Anchors     int   `json:"anchors"`
	Retention   int   `json:"retentionDays"`
}

// AuditSummary returns chain counters.
func (l *Logic) AuditSummary(ctx context.Context) (*AuditStats, error) {
	store := l.Audit()
	if store == nil {
		return nil, errcode.InstallRequired
	}
	total, err := store.Count(ctx)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	anchors, err := store.AnchorList(ctx)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	retention := 180
	if v, err := l.MustStore(); err == nil {
		if raw, err := v.ConfigValue(ctx, "audit.retention_days"); err == nil && raw != "" {
			if n, err := parseInt(raw); err == nil {
				retention = n
			}
		}
	}
	return &AuditStats{TotalEvents: total, Anchors: len(anchors), Retention: retention}, nil
}

func parseInt(raw string) (int, error) {
	n := 0
	for _, r := range strings.TrimSpace(raw) {
		if r < '0' || r > '9' {
			return 0, errcode.InvalidArgument
		}
		n = n*10 + int(r-'0')
	}
	return n, nil
}
