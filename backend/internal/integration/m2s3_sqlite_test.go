package integration_test

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"mime/multipart"
	"net/http"
	"strings"
	"testing"
	"time"

	"gmcms.local/server/internal/logic"
)

type m2s3InitStep struct {
	Key    string `json:"key"`
	Title  string `json:"title"`
	Status string `json:"status"`
	Note   string `json:"note"`
}

type m2s3Init struct {
	Status      string         `json:"status"`
	CurrentStep string         `json:"currentStep"`
	Steps       []m2s3InitStep `json:"steps"`
	CompletedAt *time.Time     `json:"completedAt"`
	Enforce     bool           `json:"enforce"`
}

type m2s3Dict struct {
	ID       int64  `json:"id"`
	Code     string `json:"code"`
	Name     string `json:"name"`
	Category string `json:"category"`
	Status   string `json:"status"`
	Builtin  bool   `json:"builtin"`
}

type m2s3DictItem struct {
	ID     int64  `json:"id"`
	DictID int64  `json:"dictId"`
	Label  string `json:"label"`
	Value  string `json:"value"`
	Sort   int    `json:"sort"`
	Status string `json:"status"`
}

type m2s3Export struct {
	ID          int64      `json:"id"`
	Resource    string     `json:"resource"`
	Format      string     `json:"format"`
	Status      string     `json:"status"`
	RequestedBy string     `json:"requestedBy"`
	ReviewedBy  string     `json:"reviewedBy"`
	RowCount    int        `json:"rowCount"`
	ExpiresAt   *time.Time `json:"expiresAt"`
	Watermark   struct {
		Name    string `json:"name"`
		Account string `json:"account"`
		IP      string `json:"ip"`
		TraceID string `json:"traceId"`
	} `json:"watermark"`
}

type m2s3Layout struct {
	Layout    map[string]any `json:"layout"`
	UserLayer map[string]any `json:"userLayer"`
	Version   string         `json:"version"`
	ETag      string         `json:"etag"`
	Sources   []string       `json:"sources"`
}

type m2s3Watermark struct {
	Enabled        bool     `json:"enabled"`
	Enforced       bool     `json:"enforced"`
	UserCanDisable bool     `json:"userCanDisable"`
	ExportForced   bool     `json:"exportForced"`
	Matched        []string `json:"matchedPermissionCodes"`
	Fields         []string `json:"fields"`
	Opacity        int      `json:"opacity"`
	Rotate         int      `json:"rotate"`
}

type m2s3Import struct {
	ID          int64  `json:"id"`
	Resource    string `json:"resource"`
	Status      string `json:"status"`
	TotalRows   int    `json:"totalRows"`
	SuccessRows int    `json:"successRows"`
	FailedRows  int    `json:"failedRows"`
	Applied     bool   `json:"applied"`
	Errors      []struct {
		RowNo   int    `json:"rowNo"`
		Column  string `json:"column"`
		Message string `json:"message"`
	} `json:"errors"`
}

type m2s3File struct {
	ID           int64  `json:"id"`
	OriginalName string `json:"originalName"`
	SizeBytes    int64  `json:"sizeBytes"`
	Ext          string `json:"ext"`
	ScanStatus   string `json:"scanStatus"`
}

type m2s3Brand struct {
	ProductName   string            `json:"productName"`
	ProductNameEn string            `json:"productNameEn"`
	ShortName     string            `json:"shortName"`
	Placeholders  bool              `json:"placeholders"`
	Tokens        map[string]string `json:"tokens"`
}

func (h *sqliteHarness) rawRequest(method, path, token string, body []byte, headers map[string]string) (int, http.Header, []byte) {
	h.t.Helper()
	var reader io.Reader
	if body != nil {
		reader = bytes.NewReader(body)
	}
	req, err := http.NewRequest(method, h.base+path, reader)
	if err != nil {
		h.t.Fatalf("request: %v", err)
	}
	for k, v := range headers {
		req.Header.Set(k, v)
	}
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	resp, err := h.client.Do(req)
	if err != nil {
		h.t.Fatalf("%s %s: %v", method, path, err)
	}
	defer resp.Body.Close()
	raw, _ := io.ReadAll(resp.Body)
	return resp.StatusCode, resp.Header, raw
}

func (h *sqliteHarness) upload(path, token string, fields map[string]string, fileName string, data []byte) (int, envelope) {
	h.t.Helper()
	var buf bytes.Buffer
	mw := multipart.NewWriter(&buf)
	for k, v := range fields {
		if err := mw.WriteField(k, v); err != nil {
			h.t.Fatalf("write field: %v", err)
		}
	}
	part, err := mw.CreateFormFile("file", fileName)
	if err != nil {
		h.t.Fatalf("form file: %v", err)
	}
	if _, err := part.Write(data); err != nil {
		h.t.Fatalf("write file: %v", err)
	}
	if err := mw.Close(); err != nil {
		h.t.Fatalf("close multipart: %v", err)
	}
	req, err := http.NewRequest("POST", h.base+path, &buf)
	if err != nil {
		h.t.Fatalf("request: %v", err)
	}
	req.Header.Set("Content-Type", mw.FormDataContentType())
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	resp, err := h.client.Do(req)
	if err != nil {
		h.t.Fatalf("upload %s: %v", path, err)
	}
	defer resp.Body.Close()
	raw, _ := io.ReadAll(resp.Body)
	var env envelope
	_ = json.Unmarshal(raw, &env)
	return resp.StatusCode, env
}

func (h *sqliteHarness) auditActionCount(action string) int {
	h.t.Helper()
	v, err := h.env.DB().GetValue(context.Background(), "SELECT COUNT(*) FROM sys_audit_event WHERE action = ?", action)
	if err != nil {
		h.t.Fatalf("count audit %s: %v", action, err)
	}
	return v.Int()
}

// waitImport polls an asynchronous import job until it finishes (D-02).
func (h *sqliteHarness) waitImport(token string, id int64) m2s3Import {
	h.t.Helper()
	deadline := time.Now().Add(30 * time.Second)
	for time.Now().Before(deadline) {
		job := decode[m2s3Import](h.t, h.must("GET", fmt.Sprintf("/api/v1/imports/%d", id), token, nil, http.StatusOK).Data)
		if job.Status == "completed" || job.Status == "failed" {
			return job
		}
		time.Sleep(20 * time.Millisecond)
	}
	h.t.Fatalf("导入任务 %d 未在超时内完成", id)
	return m2s3Import{}
}

// TestM2S3SQLiteProfile covers DATA-05, SYS-03/05/07, P-09, P-08 and OPS-03 on
// the single-node profile.
func TestM2S3SQLiteProfile(t *testing.T) {
	h := newSQLiteHarness(t)
	admin := h.login("admin", "Gm#Init2026Adm")
	h.must("POST", "/api/v1/auth/password/change", admin, map[string]string{
		"oldPassword": "Gm#Init2026Adm", "newPassword": "Gm#Init2027Adm",
	}, http.StatusOK)

	// OPS-03: business APIs are blocked until the wizard completes.
	_, gate := h.call("GET", "/api/v1/dictionaries", admin, nil)
	if gate.Code != "BUSINESS_INIT_REQUIRED" {
		t.Fatalf("未完成初始化时业务接口必须受限，实际 %s", gate.Code)
	}
	init := decode[m2s3Init](t, h.must("GET", "/api/v1/business-init", admin, nil, http.StatusOK).Data)
	if init.Status != "pending" || len(init.Steps) != 5 || !init.Enforce {
		t.Fatalf("初始化状态异常: %+v", init)
	}
	for _, step := range init.Steps {
		h.must("PUT", "/api/v1/business-init/steps/"+step.Key, admin, map[string]string{
			"status": "done", "note": "测试完成",
		}, http.StatusOK)
	}
	done := decode[m2s3Init](t, h.must("POST", "/api/v1/business-init/complete", admin, nil, http.StatusOK).Data)
	if done.Status != "completed" || done.CompletedAt == nil {
		t.Fatalf("初始化未完成: %+v", done)
	}
	if h.auditActionCount("SYS_BUSINESS_INIT_COMPLETED") == 0 {
		t.Fatal("完成业务初始化必须写审计")
	}

	// SYS-03 dictionary CRUD.
	dict := decode[m2s3Dict](t, h.must("POST", "/api/v1/dictionaries", admin, map[string]any{
		"code": "contract_type", "name": "合同类型", "category": "business", "description": "M2-S3 测试字典",
	}, http.StatusCreated).Data)
	item := decode[m2s3DictItem](t, h.must("POST", fmt.Sprintf("/api/v1/dictionaries/%d/items", dict.ID), admin, map[string]any{
		"label": "采购合同", "value": "purchase", "sort": 1,
	}, http.StatusCreated).Data)
	if item.Value != "purchase" || item.DictID != dict.ID {
		t.Fatalf("字典项异常: %+v", item)
	}
	items := decode[[]m2s3DictItem](t, h.must("GET", fmt.Sprintf("/api/v1/dictionaries/%d/items", dict.ID), admin, nil, http.StatusOK).Data)
	if len(items) != 1 {
		t.Fatalf("字典项数量异常: %d", len(items))
	}
	updated := decode[m2s3Dict](t, h.must("PUT", fmt.Sprintf("/api/v1/dictionaries/%d", dict.ID), admin, map[string]any{
		"name": "合同类型（更新）", "category": "business", "description": "更新", "status": "active",
	}, http.StatusOK).Data)
	if updated.Name != "合同类型（更新）" {
		t.Fatalf("字典更新失败: %+v", updated)
	}
	if h.auditActionCount("SYS_DICTIONARY_UPDATED") == 0 {
		t.Fatal("字典变更必须写审计")
	}

	// BL-059: parameter changes keep both the old and the new value in the audit
	// record so SYS-03 changes are fully traceable.
	h.must("PUT", "/api/v1/config/security.password.min_length", admin, map[string]string{"value": "10"}, http.StatusOK)
	detailValue, err := h.env.DB().GetValue(context.Background(),
		"SELECT detail FROM sys_audit_event WHERE action = 'SYS_CONFIG_UPDATED' ORDER BY seq DESC LIMIT 1")
	if err != nil {
		t.Fatalf("读取配置审计: %v", err)
	}
	var cfgDetail map[string]any
	if err := json.Unmarshal([]byte(detailValue.String()), &cfgDetail); err != nil {
		t.Fatalf("解析配置审计详情: %v", err)
	}
	if cfgDetail["after"] != "10" {
		t.Fatalf("配置审计必须记录变更后值: %+v", cfgDetail)
	}
	if before, ok := cfgDetail["before"].(string); !ok || before == "10" {
		t.Fatalf("配置审计必须记录变更前值: %+v", cfgDetail)
	}
	h.must("PUT", "/api/v1/config/security.password.min_length", admin, map[string]string{"value": "8"}, http.StatusOK)

	// DATA-05: request cannot be self-approved and cannot be downloaded first.
	req := decode[m2s3Export](t, h.must("POST", "/api/v1/export-requests", admin, map[string]any{
		"resource": "users", "format": "csv", "reason": "M2-S3 合规抽查",
	}, http.StatusCreated).Data)
	if req.Status != "pending" || req.RowCount == 0 || req.Watermark.Account == "" {
		t.Fatalf("导出申请异常: %+v", req)
	}
	_, selfApprove := h.call("POST", fmt.Sprintf("/api/v1/export-requests/%d/approve", req.ID), admin, map[string]string{"comment": "自审"})
	if selfApprove.Code != "EXPORT_SELF_APPROVE" {
		t.Fatalf("必须禁止自审，实际 %s", selfApprove.Code)
	}
	_, early := h.call("GET", fmt.Sprintf("/api/v1/export-requests/%d/download", req.ID), admin, nil)
	if early.Code != "EXPORT_NOT_APPROVED" {
		t.Fatalf("未审批导出必须被拒绝，实际 %s", early.Code)
	}

	// A second security administrator approves (four-eyes).
	roles := decode[[]roleItem](t, h.must("GET", "/api/v1/roles", admin, nil, http.StatusOK).Data)
	var secRoleID int64
	for _, r := range roles {
		if r.Code == "sec_admin" {
			secRoleID = r.ID
		}
	}
	if secRoleID == 0 {
		t.Fatal("缺少安全管理员角色")
	}
	h.must("POST", "/api/v1/users", admin, map[string]any{
		"username": "secm2s3", "displayName": "安全管理员", "password": "Sec#Adm2026",
		"roleIds": []int64{secRoleID},
	}, http.StatusCreated)
	sec := h.login("secm2s3", "Sec#Adm2026")
	h.must("POST", "/api/v1/auth/password/change", sec, map[string]string{
		"oldPassword": "Sec#Adm2026", "newPassword": "Sec#Adm2027",
	}, http.StatusOK)
	approved := decode[m2s3Export](t, h.must("POST", fmt.Sprintf("/api/v1/export-requests/%d/approve", req.ID), sec, map[string]string{
		"comment": "同意导出",
	}, http.StatusOK).Data)
	if approved.Status != "approved" || approved.ReviewedBy != "secm2s3" || approved.ExpiresAt == nil {
		t.Fatalf("审批结果异常: %+v", approved)
	}

	status, _, raw := h.rawRequest("GET", fmt.Sprintf("/api/v1/export-requests/%d/download", req.ID), admin, nil, nil)
	if status != http.StatusOK {
		t.Fatalf("审批后下载失败: %d %s", status, string(raw))
	}
	text := string(raw)
	if !strings.Contains(text, "导出水印") || !strings.Contains(text, "admin") || !strings.Contains(text, "TraceId=") {
		t.Fatalf("导出文件缺少强制水印: %s", text[:minInt(len(text), 300)])
	}
	// BL-058: the first line is the ordinary header. Deleting it (the simplest
	// attempt to strip attribution) leaves the per-row watermark untouched.
	lines := strings.Split(strings.TrimRight(text, "\n"), "\n")
	if len(lines) < 2 || !strings.HasPrefix(lines[0], "id,username") {
		t.Fatalf("CSV 首行应为普通表头: %q", lines[0])
	}
	dataLines := 0
	for _, line := range lines[1:] {
		if strings.HasPrefix(line, "#") {
			continue
		}
		dataLines++
		if !strings.Contains(line, "|admin|") {
			t.Fatalf("删除首行后每行仍必须带水印: %q", line)
		}
	}
	if dataLines == 0 {
		t.Fatal("删除首行后仍应有数据行")
	}
	if h.auditActionCount("DATA_EXPORT_REQUESTED") == 0 || h.auditActionCount("DATA_EXPORT_APPROVED") == 0 ||
		h.auditActionCount("DATA_EXPORT_DOWNLOADED") == 0 {
		t.Fatal("导出申请、审批与下载必须全程审计")
	}

	// SYS-03 regression: mine/owner filters must change the paginated total,
	// not just the visible page.
	type exportList struct {
		Total int          `json:"total"`
		Items []m2s3Export `json:"items"`
	}
	mineAdmin := decode[exportList](t, h.must("GET", "/api/v1/export-requests?mine=1&pageSize=1", admin, nil, http.StatusOK).Data)
	if mineAdmin.Total != 1 || len(mineAdmin.Items) != 1 {
		t.Fatalf("mine=1 应只返回本人申请且总数一致: %+v", mineAdmin)
	}
	mineSec := decode[exportList](t, h.must("GET", "/api/v1/export-requests?mine=1&pageSize=1", sec, nil, http.StatusOK).Data)
	if mineSec.Total != 0 {
		t.Fatalf("安全管理员 mine=1 不应看到他人申请: %+v", mineSec)
	}
	ownerFilter := decode[exportList](t, h.must("GET", "/api/v1/export-requests?owner=admin&pageSize=1", sec, nil, http.StatusOK).Data)
	if ownerFilter.Total != 1 {
		t.Fatalf("owner 过滤总数异常: %+v", ownerFilter)
	}

	// P-01: watermark is mandatory and scoped by permission code.
	eff := decode[m2s3Watermark](t, h.must("GET", "/api/v1/watermark/effective", admin, nil, http.StatusOK).Data)
	if !eff.Enabled || !eff.Enforced || eff.UserCanDisable || !eff.ExportForced || len(eff.Matched) == 0 {
		t.Fatalf("水印生效结果异常: %+v", eff)
	}
	h.must("PUT", "/api/v1/watermark-policy/system:user:list", admin, map[string]any{
		"enabled": true, "opacity": 10, "rotate": -20, "fields": "name,account,time,ip", "includeExport": true,
	}, http.StatusOK)
	eff2 := decode[m2s3Watermark](t, h.must("GET", "/api/v1/watermark/effective", admin, nil, http.StatusOK).Data)
	if eff2.Opacity != 10 || !containsString(eff2.Fields, "ip") {
		t.Fatalf("水印策略未生效: %+v", eff2)
	}
	if h.auditActionCount("DATA_WATERMARK_POLICY_UPDATED") == 0 {
		t.Fatal("水印范围变更必须审计")
	}

	// P-09: bootstrap, user override, ETag and reset.
	boot := decode[m2s3Layout](t, h.must("GET", "/api/v1/layout/bootstrap", admin, nil, http.StatusOK).Data)
	if boot.ETag == "" || boot.Layout["layout"] != "side" || boot.Layout["watermark"].(map[string]any)["enabled"] != true {
		t.Fatalf("布局 bootstrap 异常: %+v", boot)
	}
	status304, headers, _ := h.rawRequest("GET", "/api/v1/layout/bootstrap", admin, nil, map[string]string{"If-None-Match": boot.ETag})
	if status304 != http.StatusNotModified || headers.Get("ETag") != boot.ETag {
		t.Fatalf("ETag 协商失败: %d %q", status304, headers.Get("ETag"))
	}
	override := decode[m2s3Layout](t, h.must("PUT", "/api/v1/layout/me", admin, map[string]any{
		"layout": map[string]any{"density": "compact", "radius": 4},
	}, http.StatusOK).Data)
	if override.Layout["density"] != "compact" || !containsString(override.Sources, "user") {
		t.Fatalf("用户布局未合并: %+v", override)
	}
	if override.UserLayer["density"] != "compact" {
		t.Fatalf("userLayer 应只保存用户增量: %+v", override.UserLayer)
	}
	_, disableWM := h.call("PUT", "/api/v1/layout/me", admin, map[string]any{
		"layout": map[string]any{"watermark": map[string]any{"enabled": false}},
	})
	if disableWM.Code != "INVALID_ARGUMENT" {
		t.Fatalf("用户不得关闭水印，实际 %s", disableWM.Code)
	}
	var adminRoleID int64
	for _, r := range roles {
		if r.Code == "super_admin" {
			adminRoleID = r.ID
		}
	}
	// Role changes must still reach fields the user did not customise.
	h.must("PUT", fmt.Sprintf("/api/v1/roles/%d/layout", adminRoleID), admin, map[string]any{
		"layout": map[string]any{"motion": "off"},
	}, http.StatusOK)
	boot2 := decode[m2s3Layout](t, h.must("GET", "/api/v1/layout/bootstrap", admin, nil, http.StatusOK).Data)
	if boot2.Layout["motion"] != "off" || boot2.Layout["density"] != "compact" ||
		!containsString(boot2.Sources, fmt.Sprintf("role:%d", adminRoleID)) {
		t.Fatalf("角色默认应只覆盖用户未自定义字段: %+v", boot2)
	}
	if _, ok := boot2.UserLayer["motion"]; ok {
		t.Fatalf("userLayer 不应包含未自定义的 motion: %+v", boot2.UserLayer)
	}
	reset := decode[m2s3Layout](t, h.must("DELETE", "/api/v1/layout/me", admin, nil, http.StatusOK).Data)
	if reset.Layout["density"] != "comfortable" || reset.Layout["motion"] != "off" {
		t.Fatalf("恢复默认应回到角色/系统默认: %+v", reset.Layout)
	}
	h.must("POST", fmt.Sprintf("/api/v1/roles/%d/layout/reset", adminRoleID), admin, nil, http.StatusOK)
	boot3 := decode[m2s3Layout](t, h.must("GET", "/api/v1/layout/bootstrap", admin, nil, http.StatusOK).Data)
	if boot3.Layout["motion"] != "standard" {
		t.Fatalf("角色布局重置失败: %+v", boot3)
	}
	me := decode[struct {
		ID int64 `json:"id"`
	}](t, h.must("GET", "/api/v1/auth/me", admin, nil, http.StatusOK).Data)
	h.must("PUT", "/api/v1/layout/me", admin, map[string]any{"layout": map[string]any{"tabs": map[string]any{"max": 6}}}, http.StatusOK)
	h.must("DELETE", fmt.Sprintf("/api/v1/users/%d/layout", me.ID), admin, nil, http.StatusOK)
	afterForce := decode[m2s3Layout](t, h.must("GET", "/api/v1/layout/bootstrap", admin, nil, http.StatusOK).Data)
	if afterForce.Layout["tabs"].(map[string]any)["max"].(float64) != 12 {
		t.Fatalf("管理员强制重置用户布局失败: %+v", afterForce.Layout)
	}
	if h.auditActionCount("SYS_LAYOUT_RESET") == 0 || h.auditActionCount("SYS_LAYOUT_UPDATED") == 0 {
		t.Fatal("布局变更与重置必须审计")
	}

	// SYS-05: attachments, executable rejection and size limit.
	status, env := h.upload("/api/v1/files", admin, map[string]string{"category": "attachment"}, "note.txt", []byte("hello m2s3"))
	if status != http.StatusCreated {
		t.Fatalf("上传文本附件失败: %d %s", status, env.Code)
	}
	file := decode[m2s3File](t, env.Data)
	if file.ScanStatus != "skipped" || file.Ext != ".txt" {
		t.Fatalf("附件元数据异常: %+v", file)
	}
	if status, env = h.upload("/api/v1/files", admin, nil, "evil.exe", []byte("MZ")); status != http.StatusBadRequest || env.Code != "FILE_TYPE_REJECTED" {
		t.Fatalf("可执行文件必须拒绝: %d %s", status, env.Code)
	}
	big := bytes.Repeat([]byte("A"), 4*1024*1024)
	if status, env = h.upload("/api/v1/files", admin, nil, "big.txt", big); status != http.StatusRequestEntityTooLarge || env.Code != "FILE_TOO_LARGE" {
		t.Fatalf("超过大小限制必须拒绝: %d %s", status, env.Code)
	}
	status, _, raw = h.rawRequest("GET", fmt.Sprintf("/api/v1/files/%d/download", file.ID), admin, nil, nil)
	if status != http.StatusOK || string(raw) != "hello m2s3" {
		t.Fatalf("附件下载异常: %d %q", status, string(raw))
	}

	// SYS-07: import validation with a failure list, plus applied dictionary import.
	csvBody := "label,value,sort\n租赁合同,lease,1\n服务合同,service,2\n,empty-label,3\n"
	status, env = h.upload("/api/v1/imports", admin, map[string]string{
		"resource": "dictionary_items", "dictionaryId": fmt.Sprintf("%d", dict.ID),
	}, "dict.csv", []byte(csvBody))
	if status != http.StatusAccepted {
		t.Fatalf("字典导入应异步受理: %d %s", status, env.Code)
	}
	queued := decode[m2s3Import](t, env.Data)
	if queued.ID == 0 || (queued.Status != "queued" && queued.Status != "running") {
		t.Fatalf("异步任务应返回 jobId 与排队状态: %+v", queued)
	}
	job := h.waitImport(admin, queued.ID)
	if job.Status != "completed" || job.TotalRows != 3 || job.SuccessRows != 2 || job.FailedRows != 1 || !job.Applied {
		t.Fatalf("导入失败清单异常: %+v", job)
	}
	errList := decode[struct {
		Total int `json:"total"`
		Items []struct {
			RowNo   int    `json:"rowNo"`
			Column  string `json:"column"`
			Message string `json:"message"`
		} `json:"items"`
	}](t, h.must("GET", fmt.Sprintf("/api/v1/imports/%d/errors", job.ID), admin, nil, http.StatusOK).Data)
	if errList.Total != 1 || errList.Items[0].Column != "label" {
		t.Fatalf("失败明细接口异常: %+v", errList)
	}
	userCSV := "username,displayName,email\nnewuser1,新用户,new1@example.com\n1bad,非法用户名,,\n"
	status, env = h.upload("/api/v1/imports", admin, map[string]string{"resource": "users"}, "users.csv", []byte(userCSV))
	if status != http.StatusAccepted {
		t.Fatalf("用户导入校验失败: %d %s", status, env.Code)
	}
	userQueued := decode[m2s3Import](t, env.Data)
	userJob := h.waitImport(admin, userQueued.ID)
	if userJob.SuccessRows != 1 || userJob.FailedRows != 1 || userJob.Applied {
		t.Fatalf("用户导入应仅校验并给出失败清单: %+v", userJob)
	}
	if h.auditActionCount("SYS_IMPORT_COMPLETED") < 2 {
		t.Fatal("导入任务必须审计")
	}
	// D-02: a large batch is queued (202) and processed in the background; the
	// client polls the job instead of holding the HTTP write for the whole run.
	var bigCSV strings.Builder
	bigCSV.WriteString("label,value,sort\n")
	for i := 0; i < 1200; i++ {
		fmt.Fprintf(&bigCSV, "批量标签%d,bulk-%04d,%d\n", i, i, i)
	}
	status, env = h.upload("/api/v1/imports", admin, map[string]string{
		"resource": "dictionary_items", "dictionaryId": fmt.Sprintf("%d", dict.ID),
	}, "bulk.csv", []byte(bigCSV.String()))
	if status != http.StatusAccepted {
		t.Fatalf("10 万行级导入必须异步受理: %d %s", status, env.Code)
	}
	bulkQueued := decode[m2s3Import](t, env.Data)
	if bulkQueued.ID == 0 || bulkQueued.TotalRows != 1200 {
		t.Fatalf("异步任务应返回 jobId 与总行数: %+v", bulkQueued)
	}
	bulkJob := h.waitImport(admin, bulkQueued.ID)
	if bulkJob.Status != "completed" || bulkJob.SuccessRows != 1200 || bulkJob.FailedRows != 0 {
		t.Fatalf("大批量异步导入结果异常: %+v", bulkJob)
	}

	// P-08: brand manifest is public and placeholder-based.
	status, _, raw = h.rawRequest("GET", "/api/v1/brand", "", nil, nil)
	if status != http.StatusOK {
		t.Fatalf("品牌接口失败: %d", status)
	}
	var brandEnv struct {
		Data m2s3Brand `json:"data"`
	}
	if err := json.Unmarshal(raw, &brandEnv); err != nil {
		t.Fatalf("品牌响应解析失败: %v", err)
	}
	if brandEnv.Data.ProductName != "国密合规管理平台" || brandEnv.Data.ShortName != "GuomiAdmin" || !brandEnv.Data.Placeholders {
		t.Fatalf("品牌默认值异常: %+v", brandEnv.Data)
	}
	if brandEnv.Data.Tokens["colorPrimary"] == "" {
		t.Fatal("品牌必须下发 UI 令牌")
	}
}

// TestM2S3UnknownLogin verifies an absent demo account yields 401, never 500.
func TestM2S3UnknownLogin(t *testing.T) {
	h := newSQLiteHarness(t)
	_, env := h.call("POST", "/api/v1/auth/login", "", map[string]string{
		"username": "secadmin", "password": "Gm@2026Sec!",
	})
	if env.Code != "UNAUTHENTICATED" {
		t.Fatalf("未知账号登录应返回 UNAUTHENTICATED，实际 %s", env.Code)
	}
}

// TestM2S3DemoAccounts verifies the explicit seed-demo command path.
func TestM2S3DemoAccounts(t *testing.T) {
	h := newSQLiteHarness(t)
	accounts, err := h.logic.SeedDemoAccounts(context.Background())
	if err != nil {
		t.Fatalf("seed demo: %v", err)
	}
	if len(accounts) != 3 {
		t.Fatalf("demo account count: %+v", accounts)
	}
	for _, account := range accounts {
		token := h.login(account.Username, logic.DemoPassword)
		me := decode[struct {
			Username string `json:"username"`
		}](t, h.must("GET", "/api/v1/auth/me", token, nil, http.StatusOK).Data)
		if me.Username != account.Username {
			t.Fatalf("demo login mismatch: %+v", me)
		}
	}
	again, err := h.logic.SeedDemoAccounts(context.Background())
	if err != nil {
		t.Fatalf("repeat seed demo: %v", err)
	}
	for _, account := range again {
		if account.Action != "updated" {
			t.Fatalf("重复执行应为 updated: %+v", account)
		}
	}
}

func containsString(list []string, want string) bool {
	for _, v := range list {
		if v == want {
			return true
		}
	}
	return false
}

func minInt(a, b int) int {
	if a < b {
		return a
	}
	return b
}
