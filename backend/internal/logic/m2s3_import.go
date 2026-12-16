package logic

import (
	"bytes"
	"context"
	"database/sql"
	"encoding/csv"
	"errors"
	"fmt"
	"io"
	"regexp"
	"strconv"
	"strings"
	"time"

	"gmcms.local/server/internal/dao"
	"gmcms.local/server/internal/model/entity"
	"gmcms.local/server/internal/pkg/authctx"
	"gmcms.local/server/internal/pkg/consts"
	"gmcms.local/server/internal/pkg/errcode"
)

// maxImportRows mirrors the SYS-07 acceptance target of 100k rows.
const maxImportRows = 100000

// maxImportErrors caps the failure list stored per job.
const maxImportErrors = 5000

var (
	importUsername = regexp.MustCompile(`^[A-Za-z][A-Za-z0-9_.-]{2,31}$`)
	importEmail    = regexp.MustCompile(`^[^@\s]+@[^@\s]+\.[^@\s]+$`)
	importPhone    = regexp.MustCompile(`^1[3-9][0-9]{9}$`)
)

// ImportInput is one CSV upload.
type ImportInput struct {
	Resource     string
	FileName     string
	Data         []byte
	DictionaryID int64
}

// ImportErrorView is the failure detail returned to the operator.
type ImportErrorView struct {
	RowNo   int    `json:"rowNo"`
	Column  string `json:"column"`
	Message string `json:"message"`
	Raw     string `json:"raw"`
}

// ImportJobView is the import result envelope.
type ImportJobView struct {
	ID          int64             `json:"id"`
	Resource    string            `json:"resource"`
	FileName    string            `json:"fileName"`
	Status      string            `json:"status"`
	TotalRows   int               `json:"totalRows"`
	SuccessRows int               `json:"successRows"`
	FailedRows  int               `json:"failedRows"`
	Applied     bool              `json:"applied"`
	Summary     string            `json:"summary"`
	CreatedBy   string            `json:"createdBy"`
	CreatedAt   time.Time         `json:"createdAt"`
	CompletedAt *time.Time        `json:"completedAt,omitempty"`
	Errors      []ImportErrorView `json:"errors,omitempty"`
}

func importJobView(j entity.ImportJob) ImportJobView {
	return ImportJobView{
		ID: j.ID, Resource: j.Resource, FileName: j.FileName, Status: j.Status,
		TotalRows: j.TotalRows, SuccessRows: j.SuccessRows, FailedRows: j.FailedRows,
		Applied: j.Applied, Summary: j.Summary, CreatedBy: j.CreatedBy,
		CreatedAt: j.CreatedAt, CompletedAt: j.CompletedAt,
	}
}

func importErrViews(list []entity.ImportError) []ImportErrorView {
	out := make([]ImportErrorView, 0, len(list))
	for _, e := range list {
		out = append(out, ImportErrorView{RowNo: e.RowNo, Column: e.ColumnName, Message: e.Message, Raw: e.Raw})
	}
	return out
}

// ImportCSV validates and, for dictionary items, applies a CSV batch.
func (l *Logic) ImportCSV(ctx context.Context, p *authctx.Principal, in ImportInput) (*ImportJobView, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	resource := strings.TrimSpace(in.Resource)
	if resource != "users" && resource != "dictionary_items" {
		return nil, errcode.InvalidArgument.WithDetails(map[string]string{"resource": "仅支持 users / dictionary_items"})
	}
	if len(in.Data) == 0 {
		return nil, errcode.InvalidArgument.WithDetails(map[string]string{"file": "文件为空"})
	}
	records, err := parseCSV(in.Data)
	if err != nil {
		return nil, err
	}
	if len(records) < 2 {
		return nil, errcode.InvalidArgument.WithDetails(map[string]string{"file": "至少包含表头与一行数据"})
	}
	header := normalizeHeader(records[0])
	if err := requireColumns(resource, header); err != nil {
		return nil, err
	}
	total := len(records) - 1
	if total > maxImportRows {
		return nil, errcode.InvalidArgument.WithDetails(map[string]string{"file": fmt.Sprintf("单次导入上限 %d 行", maxImportRows)})
	}
	var dict *entity.Dictionary
	if resource == "dictionary_items" {
		if in.DictionaryID <= 0 {
			return nil, errcode.InvalidArgument.WithDetails(map[string]string{"dictionaryId": "请指定目标字典"})
		}
		if dict, err = store.DictionaryByID(ctx, in.DictionaryID); err != nil {
			return nil, errcode.Internal.Wrap(err)
		}
		if dict == nil {
			return nil, errcode.NotFound.WithDetails(map[string]string{"dictionaryId": "字典不存在"})
		}
	}
	job := &entity.ImportJob{
		Resource: resource, FileName: filepathBase(in.FileName), Status: "queued",
		TotalRows: total, CreatedBy: p.Username, CreatedAt: Now(),
	}
	jobID, err := store.InsertImportJob(ctx, store.DB, job)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	job.ID = jobID
	// Detach from the request context: the handler returns immediately so the
	// gateway 30s write timeout never truncates a 100k-row batch. Request values
	// (trace id, client metadata) are preserved for the completion audit.
	workerCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 2*time.Hour)
	go func() {
		defer cancel()
		l.runImportJob(workerCtx, jobID, resource, header, records[1:], dict)
	}()
	view := importJobView(*job)
	return &view, nil
}

// runImportJob validates and applies one queued CSV batch. Failures are stored
// per row so the client can poll the job status and the failure list.
func (l *Logic) runImportJob(ctx context.Context, jobID int64, resource string, header []string, records [][]string, dict *entity.Dictionary) {
	l.importMu.Lock()
	defer l.importMu.Unlock()
	store, err := l.MustStore()
	if err != nil {
		return
	}
	total := len(records)
	finishFailed := func(reason string) {
		summary := "任务异常：" + truncate(reason, 300)
		_ = store.CompleteImportJob(context.Background(), store.DB, jobID, "failed", total, 0, 0, false, summary, Now())
	}
	defer func() {
		if rec := recover(); rec != nil {
			finishFailed(fmt.Sprintf("%v", rec))
		}
	}()
	_ = store.UpdateImportJobStatus(ctx, store.DB, jobID, "running")

	success, failed := 0, 0
	failures := []entity.ImportError{}
	seenUsers := map[string]int{}
	seenValues := map[string]int{}
	addFailure := func(row int, column, message, raw string) {
		failed++
		if len(failures) < maxImportErrors {
			failures = append(failures, entity.ImportError{JobID: jobID, RowNo: row, ColumnName: column, Message: message, Raw: truncate(raw, 500)})
		}
	}
	for i, rec := range records {
		rowNo := i + 2
		raw := strings.Join(rec, ",")
		row := mapRow(header, rec)
		switch resource {
		case "dictionary_items":
			label := strings.TrimSpace(row["label"])
			value := strings.TrimSpace(row["value"])
			if label == "" {
				addFailure(rowNo, "label", "label 不能为空", raw)
				continue
			}
			if value == "" {
				addFailure(rowNo, "value", "value 不能为空", raw)
				continue
			}
			if first, dup := seenValues[value]; dup {
				addFailure(rowNo, "value", fmt.Sprintf("文件内 value 重复（首次出现在第 %d 行）", first), raw)
				continue
			}
			sortNo := 0
			if rawSort := strings.TrimSpace(row["sort"]); rawSort != "" {
				n, err := strconv.Atoi(rawSort)
				if err != nil {
					addFailure(rowNo, "sort", "sort 必须为整数", raw)
					continue
				}
				sortNo = n
			}
			status := strings.TrimSpace(row["status"])
			if status == "" {
				status = consts.StatusActive
			}
			if status != consts.StatusActive && status != consts.StatusDisabled {
				addFailure(rowNo, "status", "status 仅支持 active/disabled", raw)
				continue
			}
			now := Now()
			item := &entity.DictionaryItem{
				DictID: dict.ID, Label: label, Value: value, Sort: sortNo, Status: status,
				Extra: strings.TrimSpace(row["extra"]), CreatedAt: now, UpdatedAt: now,
			}
			if _, err := store.InsertDictionaryItem(ctx, store.DB, item); err != nil {
				if dao.IsDuplicate(err) {
					addFailure(rowNo, "value", "value 在字典中已存在", raw)
				} else {
					addFailure(rowNo, "value", "写入失败", raw)
				}
				continue
			}
			seenValues[value] = rowNo
			success++
		case "users":
			username := strings.TrimSpace(row["username"])
			display := strings.TrimSpace(row["displayname"])
			if display == "" {
				display = strings.TrimSpace(row["display_name"])
			}
			if username == "" {
				addFailure(rowNo, "username", "username 不能为空", raw)
				continue
			}
			if !importUsername.MatchString(username) {
				addFailure(rowNo, "username", "username 格式不合法", raw)
				continue
			}
			if display == "" {
				addFailure(rowNo, "displayName", "displayName 不能为空", raw)
				continue
			}
			if first, dup := seenUsers[username]; dup {
				addFailure(rowNo, "username", fmt.Sprintf("文件内 username 重复（首次出现在第 %d 行）", first), raw)
				continue
			}
			if existing, err := store.UserByUsername(ctx, username); err != nil {
				if !errors.Is(err, sql.ErrNoRows) {
					addFailure(rowNo, "username", "查询用户失败", raw)
					continue
				}
			} else if existing != nil {
				addFailure(rowNo, "username", "username 已存在", raw)
				continue
			}
			if email := strings.TrimSpace(row["email"]); email != "" && !importEmail.MatchString(email) {
				addFailure(rowNo, "email", "email 格式不合法", raw)
				continue
			}
			if phone := strings.TrimSpace(row["phone"]); phone != "" && !importPhone.MatchString(phone) {
				addFailure(rowNo, "phone", "phone 格式不合法", raw)
				continue
			}
			if rawDept := strings.TrimSpace(row["deptid"]); rawDept != "" {
				deptID, err := strconv.ParseInt(rawDept, 10, 64)
				if err != nil || deptID <= 0 {
					addFailure(rowNo, "deptId", "deptId 必须为正整数", raw)
					continue
				}
				dept, err := store.DepartmentByID(ctx, deptID)
				if err != nil {
					addFailure(rowNo, "deptId", "查询组织失败", raw)
					continue
				}
				if dept == nil {
					addFailure(rowNo, "deptId", "组织不存在", raw)
					continue
				}
			}
			seenUsers[username] = rowNo
			success++
		}
		if (i+1)%500 == 0 {
			_ = store.UpdateImportJobProgress(ctx, store.DB, jobID, total, success, failed)
		}
	}
	status := "completed"
	applied := resource == "dictionary_items"
	summary := fmt.Sprintf("共 %d 行，成功 %d 行，失败 %d 行", total, success, failed)
	if resource == "users" {
		summary += "；用户导入仅校验，未写入账号"
	}
	if failed > len(failures) {
		summary += fmt.Sprintf("；失败明细仅保留前 %d 条", len(failures))
	}
	now := Now()
	if err := store.CompleteImportJob(ctx, store.DB, jobID, status, total, success, failed, applied, summary, now); err != nil {
		return
	}
	if err := store.InsertImportErrors(ctx, store.DB, jobID, failures); err != nil {
		return
	}
	ev := event(consts.ActionImportCompleted, "import_job", idStr(jobID))
	ev.RiskLevel = consts.RiskMedium
	ev.Detail = map[string]any{"resource": resource, "total": total, "success": success, "failed": failed, "applied": applied}
	l.record(ctx, ev)
}

func parseCSV(data []byte) ([][]string, error) {
	data = bytes.TrimPrefix(data, []byte{0xEF, 0xBB, 0xBF})
	reader := csv.NewReader(bytes.NewReader(data))
	reader.FieldsPerRecord = -1
	reader.LazyQuotes = true
	out := [][]string{}
	for {
		rec, err := reader.Read()
		if err == io.EOF {
			break
		}
		if err != nil {
			return nil, errcode.InvalidArgument.WithDetails(map[string]string{"file": "CSV 解析失败：" + err.Error()})
		}
		out = append(out, rec)
		if len(out) > maxImportRows+1 {
			return nil, errcode.InvalidArgument.WithDetails(map[string]string{"file": fmt.Sprintf("单次导入上限 %d 行", maxImportRows)})
		}
	}
	return out, nil
}

func normalizeHeader(rec []string) []string {
	out := make([]string, len(rec))
	for i, h := range rec {
		out[i] = strings.ToLower(strings.TrimSpace(strings.TrimPrefix(h, "\ufeff")))
	}
	return out
}

func requireColumns(resource string, header []string) error {
	need := []string{"label", "value"}
	if resource == "users" {
		need = []string{"username", "displayname|display_name"}
	}
	have := map[string]bool{}
	for _, h := range header {
		have[h] = true
	}
	for _, n := range need {
		ok := false
		for _, alt := range strings.Split(n, "|") {
			if have[alt] {
				ok = true
			}
		}
		if !ok {
			return errcode.InvalidArgument.WithDetails(map[string]string{"header": "缺少必需列 " + n})
		}
	}
	return nil
}

func mapRow(header, rec []string) map[string]string {
	out := map[string]string{}
	for i, h := range header {
		if i < len(rec) {
			out[h] = rec[i]
		}
	}
	return out
}

func filepathBase(name string) string {
	name = strings.TrimSpace(name)
	if name == "" {
		return "import.csv"
	}
	if idx := strings.LastIndexAny(name, `/\`); idx >= 0 {
		name = name[idx+1:]
	}
	return truncate(name, 255)
}

func truncate(s string, max int) string {
	if len(s) <= max {
		return s
	}
	return s[:max]
}

// ListImportJobs returns the caller's import history (or all for auditors with
// the view permission).
func (l *Logic) ListImportJobs(ctx context.Context, p *authctx.Principal, page, size int) (map[string]any, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	offset, limit := normalizePage(page, size)
	owner := p.Username
	if p.Has(consts.PermImportView) {
		owner = ""
	}
	jobs, total, err := store.ListImportJobs(ctx, owner, offset, limit)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	items := make([]ImportJobView, 0, len(jobs))
	for _, j := range jobs {
		items = append(items, importJobView(j))
	}
	if page <= 0 {
		page = 1
	}
	return map[string]any{"total": total, "page": page, "size": limit, "items": items}, nil
}

// GetImportJob returns one job visible to the caller.
func (l *Logic) GetImportJob(ctx context.Context, p *authctx.Principal, id int64) (*ImportJobView, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	job, err := store.ImportJobByID(ctx, id)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	if job == nil {
		return nil, errcode.NotFound
	}
	if job.CreatedBy != p.Username && !p.Has(consts.PermImportView) {
		return nil, errcode.PermissionDenied
	}
	v := importJobView(*job)
	return &v, nil
}

// ListImportJobErrors pages through the failure list.
func (l *Logic) ListImportJobErrors(ctx context.Context, p *authctx.Principal, id int64, page, size int) (map[string]any, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	job, err := store.ImportJobByID(ctx, id)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	if job == nil {
		return nil, errcode.NotFound
	}
	if job.CreatedBy != p.Username && !p.Has(consts.PermImportView) {
		return nil, errcode.PermissionDenied
	}
	offset, limit := normalizePage(page, size)
	rows, total, err := store.ListImportErrors(ctx, id, offset, limit)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	if page <= 0 {
		page = 1
	}
	return map[string]any{"total": total, "page": page, "size": limit, "items": importErrViews(rows)}, nil
}
