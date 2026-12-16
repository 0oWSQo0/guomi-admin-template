package logic

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/csv"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"time"

	"gmcms.local/server/internal/dao"
	"gmcms.local/server/internal/model/entity"
	"gmcms.local/server/internal/pkg/authctx"
	"gmcms.local/server/internal/pkg/consts"
	"gmcms.local/server/internal/pkg/errcode"
)

// maxExportRows caps one export so the approval request carries a bounded cost.
const maxExportRows = 100000

// exportTTL is how long an approved export file stays downloadable.
const exportTTL = 24 * time.Hour

// ExportTemplate advertises a resource that may be exported.
type ExportTemplate struct {
	Resource         string   `json:"resource"`
	Name             string   `json:"name"`
	Formats          []string `json:"formats"`
	Columns          []string `json:"columns"`
	RequiresApproval bool     `json:"requiresApproval"`
	Sensitive        bool     `json:"sensitive"`
}

var exportTemplates = []ExportTemplate{
	{Resource: "users", Name: "用户清单", Formats: []string{"csv", "json"},
		Columns: []string{"id", "username", "displayName", "deptId", "status", "createdAt"}, RequiresApproval: true, Sensitive: true},
	{Resource: "roles", Name: "角色清单", Formats: []string{"csv", "json"},
		Columns: []string{"id", "code", "name", "builtin", "status"}, RequiresApproval: true},
	{Resource: "dictionaries", Name: "字典全量", Formats: []string{"csv", "json"},
		Columns: []string{"code", "name", "category", "status", "itemCount"}, RequiresApproval: true},
}

// ExportTemplates returns the exportable resources.
func (l *Logic) ExportTemplates() []ExportTemplate {
	out := make([]ExportTemplate, len(exportTemplates))
	copy(out, exportTemplates)
	return out
}

func exportTemplateFor(resource string) (ExportTemplate, bool) {
	for _, t := range exportTemplates {
		if t.Resource == resource {
			return t, true
		}
	}
	return ExportTemplate{}, false
}

// WatermarkParams is the mandatory export watermark (P-01).
type WatermarkParams struct {
	Name    string   `json:"name"`
	Account string   `json:"account"`
	Time    string   `json:"time"`
	IP      string   `json:"ip"`
	TraceID string   `json:"traceId"`
	Fields  []string `json:"fields"`
}

func (w WatermarkParams) line() string {
	return fmt.Sprintf("导出水印 姓名=%s 账号=%s 时间=%s IP=%s TraceId=%s",
		w.Name, w.Account, w.Time, w.IP, w.TraceID)
}

// ExportRequestView is the API representation of one export request.
type ExportRequestView struct {
	ID            int64           `json:"id"`
	Resource      string          `json:"resource"`
	Format        string          `json:"format"`
	QuerySummary  string          `json:"querySummary"`
	Reason        string          `json:"reason"`
	RowCount      int             `json:"rowCount"`
	Status        string          `json:"status"`
	RequestedBy   string          `json:"requestedBy"`
	RequestedAt   time.Time       `json:"requestedAt"`
	ReviewedBy    string          `json:"reviewedBy"`
	ReviewedAt    *time.Time      `json:"reviewedAt,omitempty"`
	ReviewComment string          `json:"reviewComment"`
	Watermark     WatermarkParams `json:"watermark"`
	FileHash      string          `json:"fileHash,omitempty"`
	FileBytes     int64           `json:"fileBytes,omitempty"`
	DownloadedAt  *time.Time      `json:"downloadedAt,omitempty"`
	DownloadCount int             `json:"downloadCount"`
	ExpiresAt     *time.Time      `json:"expiresAt,omitempty"`
	CreatedAt     time.Time       `json:"createdAt"`
}

type exportRequestList struct {
	Total int                 `json:"total"`
	Page  int                 `json:"page"`
	Size  int                 `json:"size"`
	Items []ExportRequestView `json:"items"`
}

func watermarkFrom(r entity.ExportRequest) WatermarkParams {
	var w WatermarkParams
	_ = json.Unmarshal([]byte(r.WatermarkParams), &w)
	if len(w.Fields) == 0 {
		w.Fields = []string{"name", "account", "time", "ip", "traceId"}
	}
	return w
}

func exportView(r entity.ExportRequest) ExportRequestView {
	return ExportRequestView{
		ID: r.ID, Resource: r.Resource, Format: r.Format, QuerySummary: r.QuerySummary,
		Reason: r.Reason, RowCount: r.RowCount, Status: r.Status,
		RequestedBy: r.RequestedBy, RequestedAt: r.RequestedAt,
		ReviewedBy: r.ReviewedBy, ReviewedAt: r.ReviewedAt, ReviewComment: r.ReviewComment,
		Watermark: watermarkFrom(r), FileHash: r.FileHash, FileBytes: r.FileBytes,
		DownloadedAt: r.DownloadedAt, DownloadCount: r.DownloadCount, ExpiresAt: r.ExpiresAt,
		CreatedAt: r.CreatedAt,
	}
}

// ExportInput creates an approval request.
type ExportInput struct {
	Resource string `json:"resource"`
	Format   string `json:"format"`
	Query    string `json:"query"`
	Reason   string `json:"reason"`
}

func (l *Logic) countExportRows(ctx context.Context, p *authctx.Principal, resource string) (int, error) {
	store, err := l.MustStore()
	if err != nil {
		return 0, errcode.InstallRequired
	}
	switch resource {
	case "users":
		scope, _, err := l.resolveDataScope(ctx, p)
		if err != nil {
			return 0, err
		}
		_, total, err := store.ListUsers(ctx, dao.UserFilter{Offset: 0, Limit: 1, Scope: scope})
		return total, err
	case "roles":
		roles, err := store.ListRoles(ctx)
		return len(roles), err
	case "dictionaries":
		dicts, err := store.ListDictionaries(ctx, "", "")
		return len(dicts), err
	default:
		return 0, errcode.InvalidArgument.WithDetails(map[string]string{"resource": "不支持的导出资源"})
	}
}

// CreateExportRequest records a pending export that must be approved by a
// different security administrator (four-eyes).
func (l *Logic) CreateExportRequest(ctx context.Context, p *authctx.Principal, in ExportInput) (*ExportRequestView, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	resource := strings.TrimSpace(in.Resource)
	tpl, ok := exportTemplateFor(resource)
	if !ok {
		return nil, errcode.InvalidArgument.WithDetails(map[string]string{"resource": "不支持的导出资源"})
	}
	format := strings.ToLower(strings.TrimSpace(in.Format))
	if format == "" {
		format = "csv"
	}
	if format != "csv" && format != "json" {
		return nil, errcode.InvalidArgument.WithDetails(map[string]string{"format": "仅支持 csv 或 json"})
	}
	reason := strings.TrimSpace(in.Reason)
	if len(reason) > 512 || len(in.Query) > 512 {
		return nil, errcode.InvalidArgument.WithDetails(map[string]string{"reason": "说明不超过 512 字符"})
	}
	rows, err := l.countExportRows(ctx, p, resource)
	if err != nil {
		return nil, asAPIError(err, errcode.Internal)
	}
	if rows == 0 {
		return nil, errcode.InvalidArgument.WithDetails(map[string]string{"resource": "当前条件下没有可导出的数据"})
	}
	if rows > maxExportRows {
		return nil, errcode.InvalidArgument.WithDetails(map[string]string{"resource": fmt.Sprintf("超过单次导出上限 %d 行", maxExportRows)})
	}
	if reason == "" {
		return nil, errcode.InvalidArgument.WithDetails(map[string]string{"reason": "导出申请必须填写用途说明"})
	}
	meta, _ := authctx.ClientFrom(ctx)
	wm := WatermarkParams{
		Name: p.DisplayName, Account: p.Username, Time: Now().Format(time.RFC3339),
		IP: meta.IP, TraceID: authctx.TraceIDFrom(ctx),
		Fields: []string{"name", "account", "time", "ip", "traceId"},
	}
	raw, err := json.Marshal(wm)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	now := Now()
	req := entity.ExportRequest{
		Resource: resource, Format: format, QuerySummary: strings.TrimSpace(in.Query), Reason: reason,
		RowCount: rows, Status: consts.ExportStatusPending, RequestedBy: p.Username, RequestedAt: now,
		WatermarkParams: string(raw), CreatedAt: now, UpdatedAt: now,
	}
	id, err := store.InsertExportRequest(ctx, store.DB, &req)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	ev := event(consts.ActionExportRequested, "export_request", idStr(id))
	ev.RiskLevel = consts.RiskMedium
	ev.Detail = map[string]any{"resource": resource, "format": format, "rows": rows, "sensitive": tpl.Sensitive}
	l.record(ctx, ev)
	req.ID = id
	return ptrExportView(req), nil
}

func ptrExportView(r entity.ExportRequest) *ExportRequestView {
	v := exportView(r)
	return &v
}

// ListExportRequests lists requests. Approvers see every request unless they
// ask for mine=1; non-approvers are always restricted to their own requests.
func (l *Logic) ListExportRequests(ctx context.Context, p *authctx.Principal, status, owner string, mine bool, page, size int) (*exportRequestList, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	offset, limit := normalizePage(page, size)
	f := dao.ExportFilter{Status: status, Offset: offset, Limit: limit}
	switch {
	case mine:
		f.RequestedBy = p.Username
	case strings.TrimSpace(owner) != "":
		if !p.Has(consts.PermExportRequestApprove) {
			return nil, errcode.PermissionDenied
		}
		f.RequestedBy = strings.TrimSpace(owner)
	case !p.Has(consts.PermExportRequestApprove):
		f.RequestedBy = p.Username
	}
	rows, total, err := store.ListExportRequests(ctx, f)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	items := make([]ExportRequestView, 0, len(rows))
	for _, r := range rows {
		items = append(items, exportView(r))
	}
	if page <= 0 {
		page = 1
	}
	return &exportRequestList{Total: total, Page: page, Size: limit, Items: items}, nil
}

func (l *Logic) exportRequestFor(ctx context.Context, p *authctx.Principal, id int64) (*entity.ExportRequest, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	req, err := store.ExportRequestByID(ctx, id)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	if req == nil {
		return nil, errcode.NotFound
	}
	if req.RequestedBy != p.Username && !p.Has(consts.PermExportRequestApprove) {
		return nil, errcode.PermissionDenied
	}
	return req, nil
}

// GetExportRequest returns one request visible to the caller.
func (l *Logic) GetExportRequest(ctx context.Context, p *authctx.Principal, id int64) (*ExportRequestView, error) {
	req, err := l.exportRequestFor(ctx, p, id)
	if err != nil {
		return nil, err
	}
	return ptrExportView(*req), nil
}

// ReviewExportRequest approves or rejects a pending request.
func (l *Logic) ReviewExportRequest(ctx context.Context, p *authctx.Principal, id int64, approve bool, comment string) (*ExportRequestView, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	comment = strings.TrimSpace(comment)
	if len(comment) > 512 {
		return nil, errcode.InvalidArgument.WithDetails(map[string]string{"comment": "不超过 512 字符"})
	}
	req, err := store.ExportRequestByID(ctx, id)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	if req == nil {
		return nil, errcode.NotFound
	}
	if req.Status != consts.ExportStatusPending {
		return nil, errcode.Conflict.WithDetails(map[string]string{"status": "该申请已处理"})
	}
	if req.RequestedBy == p.Username {
		return nil, errcode.ExportSelfApprove
	}
	now := Now()
	status := consts.ExportStatusRejected
	action := consts.ActionExportRejected
	var expires *time.Time
	if approve {
		if !p.Has(consts.PermExportRequestApprove) {
			return nil, errcode.PermissionDenied
		}
		if comment == "" {
			comment = "审批通过"
		}
		exp := now.Add(exportTTL)
		expires = &exp
		status = consts.ExportStatusApproved
		action = consts.ActionExportApproved
	} else {
		if !p.Has(consts.PermExportRequestReject) {
			return nil, errcode.PermissionDenied
		}
		if comment == "" {
			return nil, errcode.InvalidArgument.WithDetails(map[string]string{"comment": "拒绝时必须填写原因"})
		}
	}
	if err := store.Tx(ctx, func(q dao.Querier) error {
		return store.SetExportReview(ctx, q, id, status, p.Username, comment, &now, expires)
	}); err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	ev := event(action, "export_request", idStr(id))
	ev.RiskLevel = consts.RiskMedium
	ev.Detail = map[string]any{"resource": req.Resource, "rows": req.RowCount, "comment": comment, "requester": req.RequestedBy}
	l.record(ctx, ev)
	req.Status = status
	req.ReviewedBy = p.Username
	req.ReviewedAt = &now
	req.ReviewComment = comment
	req.ExpiresAt = expires
	return ptrExportView(*req), nil
}

// ExportFile is the generated attachment served to the approver or requester.
type ExportFile struct {
	FileName    string
	ContentType string
	Data        []byte
	SHA256      string
	Rows        int
}

func csvCell(v string) string {
	if strings.ContainsAny(v, "=+-@") {
		return "'" + v
	}
	return v
}

// BuildExportFile generates the row matrix for the requested resource.
func (l *Logic) BuildExportFile(ctx context.Context, p *authctx.Principal, req *entity.ExportRequest) ([][]string, []string, error) {
	tpl, ok := exportTemplateFor(req.Resource)
	if !ok {
		return nil, nil, errcode.InvalidArgument.WithDetails(map[string]string{"resource": "不支持的导出资源"})
	}
	store, err := l.MustStore()
	if err != nil {
		return nil, nil, errcode.InstallRequired
	}
	rows := [][]string{}
	switch req.Resource {
	case "users":
		scope, _, err := l.resolveDataScope(ctx, p)
		if err != nil {
			return nil, nil, err
		}
		users, _, err := store.ListUsers(ctx, dao.UserFilter{Offset: 0, Limit: maxExportRows, Scope: scope})
		if err != nil {
			return nil, nil, errcode.Internal.Wrap(err)
		}
		for _, u := range users {
			rows = append(rows, []string{fmt.Sprintf("%d", u.ID), u.Username, u.DisplayName,
				fmt.Sprintf("%d", u.DeptID), u.Status, u.CreatedAt.Format(time.RFC3339)})
		}
	case "roles":
		roles, err := store.ListRoles(ctx)
		if err != nil {
			return nil, nil, errcode.Internal.Wrap(err)
		}
		for _, r := range roles {
			rows = append(rows, []string{fmt.Sprintf("%d", r.ID), r.Code, r.Name, fmt.Sprintf("%t", r.Builtin), r.Status})
		}
	case "dictionaries":
		dicts, err := store.ListDictionaries(ctx, "", "")
		if err != nil {
			return nil, nil, errcode.Internal.Wrap(err)
		}
		for _, d := range dicts {
			items, err := store.ListDictionaryItems(ctx, d.ID)
			if err != nil {
				return nil, nil, errcode.Internal.Wrap(err)
			}
			rows = append(rows, []string{d.Code, d.Name, d.Category, d.Status, fmt.Sprintf("%d", len(items))})
		}
	}
	return rows, tpl.Columns, nil
}

// DownloadExport generates (or regenerates) the watermarked file and records
// the download. A pending or rejected request is always refused.
func (l *Logic) DownloadExport(ctx context.Context, p *authctx.Principal, id int64) (*ExportFile, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	req, err := store.ExportRequestByID(ctx, id)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	if req == nil {
		return nil, errcode.NotFound
	}
	if req.RequestedBy != p.Username && !p.Has(consts.PermExportRequestApprove) {
		return nil, errcode.PermissionDenied
	}
	if req.Status != consts.ExportStatusApproved && req.Status != consts.ExportStatusDownloaded {
		return nil, errcode.ExportNotApproved
	}
	now := Now()
	if req.ExpiresAt != nil && now.After(*req.ExpiresAt) {
		return nil, errcode.ExportExpired
	}
	rows, columns, err := l.BuildExportFile(ctx, p, req)
	if err != nil {
		return nil, err
	}
	meta, _ := authctx.ClientFrom(ctx)
	wm := WatermarkParams{
		Name: p.DisplayName, Account: p.Username, Time: now.Format(time.RFC3339),
		IP: meta.IP, TraceID: authctx.TraceIDFrom(ctx),
		Fields: []string{"name", "account", "time", "ip", "traceId"},
	}
	var buf bytes.Buffer
	contentType := "text/csv; charset=utf-8"
	ext := "csv"
	if req.Format == "json" {
		items := make([]map[string]string, 0, len(rows))
		rowMark := fmt.Sprintf("%s|%s|%s|%s|%s", wm.Name, wm.Account, wm.Time, wm.IP, wm.TraceID)
		for _, row := range rows {
			m := map[string]string{}
			for i, col := range columns {
				if i < len(row) {
					m[col] = row[i]
				}
			}
			// Per-row watermark: deleting the document header is not enough to
			// remove attribution from the exported data.
			m["exportWatermark"] = rowMark
			items = append(items, m)
		}
		payload := map[string]any{
			"watermark":   wm,
			"requestId":   req.ID,
			"resource":    req.Resource,
			"generatedAt": now,
			"rowCount":    len(items),
			"items":       items,
		}
		raw, err := json.MarshalIndent(payload, "", "  ")
		if err != nil {
			return nil, errcode.Internal.Wrap(err)
		}
		buf.Write(raw)
		contentType = "application/json; charset=utf-8"
		ext = "json"
	} else {
		w := csv.NewWriter(&buf)
		// BL-058: the first line is the ordinary header. Every data row carries
		// the watermark in its own trailing column, so deleting the first line
		// (a common attempt to strip attribution) removes nothing useful.
		header := append(append([]string{}, columns...), "导出水印")
		_ = w.Write(header)
		rowMark := fmt.Sprintf("%s|%s|%s|%s|%s", wm.Name, wm.Account, wm.Time, wm.IP, wm.TraceID)
		for _, row := range rows {
			cells := make([]string, 0, len(row)+1)
			for _, cell := range row {
				cells = append(cells, csvCell(cell))
			}
			cells = append(cells, rowMark)
			_ = w.Write(cells)
		}
		_ = w.Write([]string{"# " + wm.line()})
		_ = w.Write([]string{fmt.Sprintf("# 申请编号=%d 资源=%s 行数=%d 生成时间=%s；每行末列为水印", req.ID, req.Resource, len(rows), now.Format(time.RFC3339))})
		_ = w.Write([]string{"# 本文件受导出审批与水印约束，删除首行或单行水印列不影响其余行归属"})
		w.Flush()
		if err := w.Error(); err != nil {
			return nil, errcode.Internal.Wrap(err)
		}
	}
	sumRaw := sha256.Sum256(buf.Bytes())
	sum := hex.EncodeToString(sumRaw[:])
	if err := os.MkdirAll(l.Cfg.Storage.ExportDir, 0o700); err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	name := fmt.Sprintf("export-%d-%s.%s", req.ID, now.Format("20060102T150405Z"), ext)
	path := filepath.Join(l.Cfg.Storage.ExportDir, name)
	if err := os.WriteFile(path, buf.Bytes(), 0o600); err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	if err := store.Tx(ctx, func(q dao.Querier) error {
		return store.SetExportDownload(ctx, q, req.ID, path, sum, int64(buf.Len()), now)
	}); err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	ev := event(consts.ActionExportDownload, "export_request", idStr(req.ID))
	ev.RiskLevel = consts.RiskHigh
	ev.Detail = map[string]any{"resource": req.Resource, "rows": len(rows), "bytes": buf.Len(), "hash": sum}
	l.record(ctx, ev)
	return &ExportFile{FileName: name, ContentType: contentType, Data: buf.Bytes(), SHA256: sum, Rows: len(rows)}, nil
}

// WatermarkEffective is the watermark decision for the current principal.
type WatermarkEffective struct {
	Enabled        bool     `json:"enabled"`
	Enforced       bool     `json:"enforced"`
	UserCanDisable bool     `json:"userCanDisable"`
	ExportForced   bool     `json:"exportForced"`
	Matched        []string `json:"matchedPermissionCodes"`
	Fields         []string `json:"fields"`
	Opacity        int      `json:"opacity"`
	Rotate         int      `json:"rotate"`
}

// EffectiveWatermark resolves the mandatory watermark for a principal.
func (l *Logic) EffectiveWatermark(ctx context.Context, p *authctx.Principal) (*WatermarkEffective, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	policies, err := store.ListWatermarkPolicies(ctx)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	out := &WatermarkEffective{UserCanDisable: false, ExportForced: true,
		Fields: []string{"name", "account", "time", "ip", "traceId"}, Opacity: 12, Rotate: -22}
	fieldSet := map[string]bool{"name": true, "account": true, "time": true}
	matched := []string{}
	for _, pol := range policies {
		if !p.Has(pol.PermissionCode) {
			continue
		}
		matched = append(matched, pol.PermissionCode)
		if !pol.Enabled {
			continue
		}
		out.Enabled = true
		if pol.Opacity > 0 {
			out.Opacity = pol.Opacity
		}
		out.Rotate = pol.Rotate
		for _, f := range strings.Split(pol.Fields, ",") {
			if f = strings.TrimSpace(f); f != "" {
				fieldSet[f] = true
			}
		}
	}
	out.Matched = matched
	out.Enforced = out.Enabled
	fields := []string{"name", "account", "time"}
	for _, extra := range []string{"dept", "ip", "traceId"} {
		if fieldSet[extra] {
			fields = append(fields, extra)
		}
	}
	out.Fields = fields
	return out, nil
}

// ListWatermarkPolicies returns the configured scope (security administrator).
func (l *Logic) ListWatermarkPolicies(ctx context.Context) ([]entity.WatermarkPolicy, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	out, err := store.ListWatermarkPolicies(ctx)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	return out, nil
}

// WatermarkPolicyInput updates one permission scope.
type WatermarkPolicyInput struct {
	Enabled       bool   `json:"enabled"`
	Opacity       int    `json:"opacity"`
	Rotate        int    `json:"rotate"`
	Fields        string `json:"fields"`
	IncludeExport bool   `json:"includeExport"`
}

// UpdateWatermarkPolicy writes one policy and records before/after values.
func (l *Logic) UpdateWatermarkPolicy(ctx context.Context, p *authctx.Principal, code string, in WatermarkPolicyInput) (*entity.WatermarkPolicy, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	code = strings.TrimSpace(code)
	old, err := store.WatermarkPolicy(ctx, code)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	if old == nil {
		return nil, errcode.NotFound
	}
	if in.Opacity > 50 || in.Opacity < 0 {
		return nil, errcode.InvalidArgument.WithDetails(map[string]string{"opacity": "取值范围 0-50"})
	}
	if in.Rotate < -90 || in.Rotate > 90 {
		return nil, errcode.InvalidArgument.WithDetails(map[string]string{"rotate": "取值范围 -90 到 90"})
	}
	fields := strings.TrimSpace(in.Fields)
	if fields == "" {
		fields = "name,account,time"
	}
	allowed := map[string]bool{"name": true, "account": true, "time": true, "dept": true, "ip": true, "traceId": true}
	clean := []string{}
	for _, f := range strings.Split(fields, ",") {
		f = strings.TrimSpace(f)
		if f == "" {
			continue
		}
		if !allowed[f] {
			return nil, errcode.InvalidArgument.WithDetails(map[string]string{"fields": "不支持的水印字段 " + f})
		}
		clean = append(clean, f)
	}
	if len(clean) == 0 {
		return nil, errcode.InvalidArgument.WithDetails(map[string]string{"fields": "至少保留一个字段"})
	}
	updated := entity.WatermarkPolicy{
		PermissionCode: code, Enabled: in.Enabled, Opacity: in.Opacity, Rotate: in.Rotate,
		Fields: strings.Join(clean, ","), IncludeExport: in.IncludeExport,
		UpdatedBy: p.Username, UpdatedAt: Now(),
	}
	if err := store.UpsertWatermarkPolicy(ctx, store.DB, updated); err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	ev := event(consts.ActionWatermarkUpdated, "watermark_policy", code)
	ev.RiskLevel = consts.RiskMedium
	ev.Detail = map[string]any{
		"before": map[string]any{"enabled": old.Enabled, "opacity": old.Opacity, "rotate": old.Rotate, "fields": old.Fields, "includeExport": old.IncludeExport},
		"after":  map[string]any{"enabled": updated.Enabled, "opacity": updated.Opacity, "rotate": updated.Rotate, "fields": updated.Fields, "includeExport": updated.IncludeExport},
	}
	l.record(ctx, ev)
	return &updated, nil
}
