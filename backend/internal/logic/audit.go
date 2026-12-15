package logic

import (
	"context"
	"encoding/json"
	"strconv"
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

// ArchiveAudit seals events older than the retention window. Operators may pass
// an earlier cut-off but never a later one, so online evidence cannot be moved
// out of reach before its retention period ends.
func (l *Logic) ArchiveAudit(ctx context.Context, before string, actor string) (*entity.AuditArchive, error) {
	store := l.Audit()
	if store == nil {
		return nil, errcode.InstallRequired
	}
	cutoff, err := parseTime(before, "before")
	if err != nil {
		return nil, err
	}
	if cutoff == nil {
		t := time.Now().UTC().AddDate(0, 0, -l.Cfg.Audit.RetentionDays)
		cutoff = &t
	}
	maxCutoff := time.Now().UTC().AddDate(0, 0, -l.Cfg.Audit.RetentionDays)
	if cutoff.After(maxCutoff) {
		return nil, errcode.InvalidArgument.WithDetails(map[string]string{
			"before": "不得晚于留存期截止时间（" + maxCutoff.Format(time.RFC3339) + "）",
		})
	}
	rec, err := store.Archive(ctx, *cutoff, l.Cfg.Audit.ArchiveDir, actor, l.Cfg.Audit.ArchiveMaxBatch)
	if err != nil {
		return nil, asAPIError(err, errcode.Internal)
	}
	if rec == nil {
		return nil, nil
	}
	ev := event(consts.ActionAuditArchived, "audit_archive", idStr(rec.ID))
	ev.RiskLevel = consts.RiskMedium
	ev.Detail = map[string]any{
		"startSeq": rec.StartSeq, "endSeq": rec.EndSeq, "events": rec.EventCount,
		"file": rec.FilePath, "chainHash": rec.ChainHash,
	}
	l.record(ctx, ev)
	return rec, nil
}

// ListAuditArchives returns sealed segments, newest first.
func (l *Logic) ListAuditArchives(ctx context.Context) ([]entity.AuditArchive, error) {
	store := l.Audit()
	if store == nil {
		return nil, errcode.InstallRequired
	}
	archives, err := store.ListArchives(ctx, 200)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	if archives == nil {
		archives = []entity.AuditArchive{}
	}
	return archives, nil
}

// QueryAuditArchive searches one sealed segment.
func (l *Logic) QueryAuditArchive(ctx context.Context, id int64, q AuditQuery) (*AuditPage, error) {
	store := l.Audit()
	if store == nil {
		return nil, errcode.InstallRequired
	}
	rec, err := store.ArchiveByID(ctx, id)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	if rec == nil {
		return nil, errcode.NotFound
	}
	filter, err := l.filterFrom(q)
	if err != nil {
		return nil, err
	}
	events, total, err := store.QueryArchive(*rec, filter)
	if err != nil {
		return nil, asAPIError(err, errcode.Internal)
	}
	items := make([]AuditItem, 0, len(events))
	for _, ev := range events {
		items = append(items, toAuditItem(ev))
	}
	page := q.Page
	if page <= 0 {
		page = 1
	}
	ev := event(consts.ActionAuditArchiveRead, "audit_archive", idStr(id))
	ev.Detail = map[string]any{"rows": len(items), "matched": total}
	l.record(ctx, ev)
	return &AuditPage{Total: total, Page: page, Size: filter.Limit, Items: items}, nil
}

// RunAuditRetention archives everything beyond the retention window. It is
// called by the daily job and by the CLI.
func (l *Logic) RunAuditRetention(ctx context.Context, actor string) (int64, error) {
	store := l.Audit()
	if store == nil {
		return 0, nil
	}
	cutoff := time.Now().UTC().AddDate(0, 0, -l.Cfg.Audit.RetentionDays)
	total := int64(0)
	for {
		rec, err := store.Archive(ctx, cutoff, l.Cfg.Audit.ArchiveDir, actor, l.Cfg.Audit.ArchiveMaxBatch)
		if err != nil {
			return total, err
		}
		if rec == nil {
			break
		}
		total += rec.EventCount
		if rec.EventCount < int64(l.Cfg.Audit.ArchiveMaxBatch) {
			break
		}
	}
	if total > 0 {
		ev := event(consts.ActionAuditArchived, "audit_archive", "retention")
		ev.RiskLevel = consts.RiskMedium
		ev.Detail = map[string]any{"events": total, "cutoff": cutoff, "actor": actor}
		l.record(ctx, ev)
	}
	return total, nil
}

// ArchivePolicy is the runtime retention policy. archiveDir is deployment-level
// configuration and is read-only over the API.
type ArchivePolicy struct {
	RetentionDays int    `json:"retentionDays"`
	AutoArchive   bool   `json:"autoArchive"`
	ArchiveHour   int    `json:"archiveHour"`
	MaxBatch      int    `json:"maxBatch"`
	ArchiveDir    string `json:"archiveDir"`
	Immutable     bool   `json:"immutable"`
}

func (l *Logic) archivePolicyValue(ctx context.Context) ArchivePolicy {
	policy := ArchivePolicy{
		RetentionDays: l.Cfg.Audit.RetentionDays, AutoArchive: l.Cfg.Audit.AutoArchive,
		ArchiveHour: l.Cfg.Audit.ArchiveHour, MaxBatch: l.Cfg.Audit.ArchiveMaxBatch,
		ArchiveDir: l.Cfg.Audit.ArchiveDir, Immutable: true,
	}
	store := l.Store()
	if store == nil {
		return policy
	}
	if v, err := store.ConfigValue(ctx, "audit.archive_retention_days"); err == nil && v != "" {
		if n, err := strconv.Atoi(v); err == nil && n >= 180 {
			policy.RetentionDays = n
		}
	}
	if v, err := store.ConfigValue(ctx, "audit.auto_archive"); err == nil && v != "" {
		policy.AutoArchive = v == "true" || v == "1"
	}
	if v, err := store.ConfigValue(ctx, "audit.archive_hour"); err == nil && v != "" {
		if n, err := strconv.Atoi(v); err == nil && n >= 0 && n <= 23 {
			policy.ArchiveHour = n
		}
	}
	if v, err := store.ConfigValue(ctx, "audit.archive_max_batch"); err == nil && v != "" {
		if n, err := strconv.Atoi(v); err == nil && n > 0 {
			policy.MaxBatch = n
		}
	}
	return policy
}

// ArchivePolicyView returns the effective policy.
func (l *Logic) ArchivePolicyView(ctx context.Context) ArchivePolicy {
	return l.archivePolicyValue(ctx)
}

// UpdateArchivePolicy persists retention settings and applies them at runtime.
func (l *Logic) UpdateArchivePolicy(ctx context.Context, p *authctx.Principal, in ArchivePolicy) (*ArchivePolicy, error) {
	if in.RetentionDays < 180 || in.RetentionDays > 3650 {
		return nil, errcode.InvalidArgument.WithDetails(map[string]string{"retentionDays": "在线留存不得低于 180 天且不超过 3650 天"})
	}
	if in.ArchiveHour < 0 || in.ArchiveHour > 23 {
		return nil, errcode.InvalidArgument.WithDetails(map[string]string{"archiveHour": "必须为 0-23"})
	}
	if in.MaxBatch < 100 || in.MaxBatch > 500000 {
		return nil, errcode.InvalidArgument.WithDetails(map[string]string{"maxBatch": "必须为 100-500000"})
	}
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	values := []struct{ key, value, desc string }{
		{"audit.archive_retention_days", strconv.Itoa(in.RetentionDays), "审计在线留存天数，不得低于 180"},
		{"audit.auto_archive", strconv.FormatBool(in.AutoArchive), "是否每日自动归档"},
		{"audit.archive_hour", strconv.Itoa(in.ArchiveHour), "每日归档小时（0-23）"},
		{"audit.archive_max_batch", strconv.Itoa(in.MaxBatch), "单次归档最大事件数"},
	}
	for _, v := range values {
		desc := v.desc
		if err := store.SetConfig(ctx, store.DB, v.key, v.value, p.Username, &desc); err != nil {
			return nil, errcode.Internal.Wrap(err)
		}
	}
	l.Cfg.Audit.RetentionDays = in.RetentionDays
	l.Cfg.Audit.AutoArchive = in.AutoArchive
	l.Cfg.Audit.ArchiveHour = in.ArchiveHour
	l.Cfg.Audit.ArchiveMaxBatch = in.MaxBatch
	ev := event(consts.ActionArchivePolicy, "audit_policy", "retention")
	ev.RiskLevel = consts.RiskMedium
	ev.Detail = map[string]any{"retentionDays": in.RetentionDays, "autoArchive": in.AutoArchive, "archiveHour": in.ArchiveHour}
	l.record(ctx, ev)
	policy := l.archivePolicyValue(ctx)
	return &policy, nil
}

// ArchiveNow seals events older than the given cut-off, or the retention window.
func (l *Logic) ArchiveNow(ctx context.Context, p *authctx.Principal, before string) (map[string]any, error) {
	rec, err := l.ArchiveAudit(ctx, before, p.Username)
	if err != nil {
		return nil, err
	}
	if rec == nil {
		return map[string]any{"archived": false, "message": "没有符合条件的事件"}, nil
	}
	return map[string]any{"archived": true, "archive": rec}, nil
}

// VerifyAuditArchive re-validates a sealed segment before it is used as evidence.
func (l *Logic) VerifyAuditArchive(ctx context.Context, id int64) (map[string]any, error) {
	store := l.Audit()
	if store == nil {
		return nil, errcode.InstallRequired
	}
	rec, err := store.ArchiveByID(ctx, id)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	if rec == nil {
		return nil, errcode.NotFound
	}
	result := store.VerifyArchive(*rec)
	ev := event(consts.ActionArchiveVerify, "audit_archive", idStr(id))
	ev.RiskLevel = consts.RiskLow
	ev.Result = consts.ResultSuccess
	if !result.Valid {
		ev.Result = consts.ResultFailure
		ev.RiskLevel = consts.RiskHigh
	}
	ev.Detail = map[string]any{"valid": result.Valid, "events": result.EventCount, "message": result.Message}
	l.record(ctx, ev)
	return map[string]any{"valid": result.Valid, "eventCount": result.EventCount, "fileHash": result.FileHash,
		"chainHash": result.ChainHash, "firstSeq": result.FirstSeq, "lastSeq": result.LastSeq,
		"brokenSeq": result.BrokenSeq, "message": result.Message}, nil
}
