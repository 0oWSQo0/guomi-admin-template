package controller

import (
	"io"
	"net/http"
	"strconv"
	"strings"

	"gmcms.local/server/internal/logic"
	"gmcms.local/server/internal/pkg/errcode"
	"gmcms.local/server/internal/pkg/httpx"
)

// ---- Export approval & watermark (DATA-05 / P-01) ----

// ExportTemplates serves GET /api/v1/exports/templates.
func (h *Handler) ExportTemplates(w http.ResponseWriter, r *http.Request) {
	writeOK(w, r, h.L.ExportTemplates())
}

// CreateExportRequest serves POST /api/v1/export-requests.
func (h *Handler) CreateExportRequest(w http.ResponseWriter, r *http.Request) {
	p, err := h.principal(r)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	var body struct {
		Resource string `json:"resource"`
		Format   string `json:"format"`
		Query    string `json:"query"`
		Reason   string `json:"reason"`
	}
	if err := httpx.DecodeJSON(r, &body); err != nil {
		httpx.Error(w, r, err)
		return
	}
	view, err := h.L.CreateExportRequest(h.ctx(r), p, logic.ExportInput{
		Resource: body.Resource, Format: body.Format, Query: body.Query, Reason: body.Reason,
	})
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	httpx.Created(w, r, view)
}

// CreateExport serves POST /api/v1/exports (task alias of export-requests).
func (h *Handler) CreateExport(w http.ResponseWriter, r *http.Request) {
	h.CreateExportRequest(w, r)
}

// ListExportRequests serves GET /api/v1/export-requests.
func (h *Handler) ListExportRequests(w http.ResponseWriter, r *http.Request) {
	p, err := h.principal(r)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	result, err := h.L.ListExportRequests(h.ctx(r), p, strings.TrimSpace(r.URL.Query().Get("status")),
		strings.TrimSpace(r.URL.Query().Get("owner")), queryBool(r, "mine"),
		queryInt(r, "page", 1), queryInt(r, "pageSize", 20))
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, result)
}

// ListExports serves GET /api/v1/exports.
func (h *Handler) ListExports(w http.ResponseWriter, r *http.Request) {
	h.ListExportRequests(w, r)
}

// GetExportRequest serves GET /api/v1/export-requests/{id}.
func (h *Handler) GetExportRequest(w http.ResponseWriter, r *http.Request) {
	p, err := h.principal(r)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	id, err := pathInt64(r, "id")
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	view, err := h.L.GetExportRequest(h.ctx(r), p, id)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, view)
}

func (h *Handler) reviewExport(w http.ResponseWriter, r *http.Request, approve bool) {
	p, err := h.principal(r)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	id, err := pathInt64(r, "id")
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	var body struct {
		Comment string `json:"comment"`
	}
	if r.ContentLength > 0 {
		if err := httpx.DecodeJSON(r, &body); err != nil {
			httpx.Error(w, r, err)
			return
		}
	}
	view, err := h.L.ReviewExportRequest(h.ctx(r), p, id, approve, body.Comment)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, view)
}

// ApproveExportRequest serves POST /api/v1/export-requests/{id}/approve.
func (h *Handler) ApproveExportRequest(w http.ResponseWriter, r *http.Request) {
	h.reviewExport(w, r, true)
}

// RejectExportRequest serves POST /api/v1/export-requests/{id}/reject.
func (h *Handler) RejectExportRequest(w http.ResponseWriter, r *http.Request) {
	h.reviewExport(w, r, false)
}

// DownloadExportRequest serves GET /api/v1/export-requests/{id}/download.
func (h *Handler) DownloadExportRequest(w http.ResponseWriter, r *http.Request) {
	p, err := h.principal(r)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	id, err := pathInt64(r, "id")
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	file, err := h.L.DownloadExport(h.ctx(r), p, id)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeDownload(w, file.FileName, file.ContentType, file.Data)
}

// ListWatermarkPolicies serves GET /api/v1/watermark-policy.
func (h *Handler) ListWatermarkPolicies(w http.ResponseWriter, r *http.Request) {
	items, err := h.L.ListWatermarkPolicies(h.ctx(r))
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, items)
}

// UpdateWatermarkPolicy serves PUT /api/v1/watermark-policy/{code}.
func (h *Handler) UpdateWatermarkPolicy(w http.ResponseWriter, r *http.Request) {
	p, err := h.principal(r)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	var body struct {
		Enabled       bool   `json:"enabled"`
		Opacity       int    `json:"opacity"`
		Rotate        int    `json:"rotate"`
		Fields        string `json:"fields"`
		IncludeExport bool   `json:"includeExport"`
	}
	if err := httpx.DecodeJSON(r, &body); err != nil {
		httpx.Error(w, r, err)
		return
	}
	updated, err := h.L.UpdateWatermarkPolicy(h.ctx(r), p, r.PathValue("code"), logic.WatermarkPolicyInput{
		Enabled: body.Enabled, Opacity: body.Opacity, Rotate: body.Rotate,
		Fields: body.Fields, IncludeExport: body.IncludeExport,
	})
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, updated)
}

// EffectiveWatermark serves GET /api/v1/watermark/effective.
func (h *Handler) EffectiveWatermark(w http.ResponseWriter, r *http.Request) {
	p, err := h.principal(r)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	view, err := h.L.EffectiveWatermark(h.ctx(r), p)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, view)
}

// ---- Dictionaries (SYS-03) ----

// ListDictionaries serves GET /api/v1/dictionaries.
func (h *Handler) ListDictionaries(w http.ResponseWriter, r *http.Request) {
	items, err := h.L.ListDictionaries(h.ctx(r), r.URL.Query().Get("keyword"), r.URL.Query().Get("status"))
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, items)
}

// CreateDictionary serves POST /api/v1/dictionaries.
func (h *Handler) CreateDictionary(w http.ResponseWriter, r *http.Request) {
	p, err := h.principal(r)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	var body struct {
		Code        string `json:"code"`
		Name        string `json:"name"`
		Category    string `json:"category"`
		Description string `json:"description"`
		Status      string `json:"status"`
	}
	if err := httpx.DecodeJSON(r, &body); err != nil {
		httpx.Error(w, r, err)
		return
	}
	d, err := h.L.CreateDictionary(h.ctx(r), p, logic.DictionaryInput{
		Code: body.Code, Name: body.Name, Category: body.Category,
		Description: body.Description, Status: body.Status,
	})
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	httpx.Created(w, r, d)
}

// GetDictionary serves GET /api/v1/dictionaries/{id}.
func (h *Handler) GetDictionary(w http.ResponseWriter, r *http.Request) {
	id, err := pathInt64(r, "id")
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	d, items, err := h.L.GetDictionary(h.ctx(r), id)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, map[string]any{"dictionary": d, "items": items})
}

// UpdateDictionary serves PUT /api/v1/dictionaries/{id}.
func (h *Handler) UpdateDictionary(w http.ResponseWriter, r *http.Request) {
	p, err := h.principal(r)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	id, err := pathInt64(r, "id")
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	var body struct {
		Code        string `json:"code"`
		Name        string `json:"name"`
		Category    string `json:"category"`
		Description string `json:"description"`
		Status      string `json:"status"`
	}
	if err := httpx.DecodeJSON(r, &body); err != nil {
		httpx.Error(w, r, err)
		return
	}
	d, err := h.L.UpdateDictionary(h.ctx(r), p, id, logic.DictionaryInput{
		Code: body.Code, Name: body.Name, Category: body.Category,
		Description: body.Description, Status: body.Status,
	})
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, d)
}

// DeleteDictionary serves DELETE /api/v1/dictionaries/{id}.
func (h *Handler) DeleteDictionary(w http.ResponseWriter, r *http.Request) {
	p, err := h.principal(r)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	id, err := pathInt64(r, "id")
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	if err := h.L.DeleteDictionary(h.ctx(r), p, id); err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, map[string]bool{"deleted": true})
}

// ListDictionaryItems serves GET /api/v1/dictionaries/{id}/items.
func (h *Handler) ListDictionaryItems(w http.ResponseWriter, r *http.Request) {
	id, err := pathInt64(r, "id")
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	items, err := h.L.ListDictionaryItems(h.ctx(r), id)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, items)
}

// CreateDictionaryItem serves POST /api/v1/dictionaries/{id}/items.
func (h *Handler) CreateDictionaryItem(w http.ResponseWriter, r *http.Request) {
	p, err := h.principal(r)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	id, err := pathInt64(r, "id")
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	var body struct {
		Label  string `json:"label"`
		Value  string `json:"value"`
		Sort   int    `json:"sort"`
		Status string `json:"status"`
		Extra  string `json:"extra"`
	}
	if err := httpx.DecodeJSON(r, &body); err != nil {
		httpx.Error(w, r, err)
		return
	}
	item, err := h.L.CreateDictionaryItem(h.ctx(r), p, id, logic.DictionaryItemInput{
		Label: body.Label, Value: body.Value, Sort: body.Sort, Status: body.Status, Extra: body.Extra,
	})
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	httpx.Created(w, r, item)
}

// UpdateDictionaryItem serves PUT /api/v1/dictionaries/{id}/items/{itemId}.
func (h *Handler) UpdateDictionaryItem(w http.ResponseWriter, r *http.Request) {
	p, err := h.principal(r)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	id, err := pathInt64(r, "id")
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	itemID, err := pathInt64(r, "itemId")
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	var body struct {
		Label  string `json:"label"`
		Value  string `json:"value"`
		Sort   int    `json:"sort"`
		Status string `json:"status"`
		Extra  string `json:"extra"`
	}
	if err := httpx.DecodeJSON(r, &body); err != nil {
		httpx.Error(w, r, err)
		return
	}
	item, err := h.L.UpdateDictionaryItem(h.ctx(r), p, id, itemID, logic.DictionaryItemInput{
		Label: body.Label, Value: body.Value, Sort: body.Sort, Status: body.Status, Extra: body.Extra,
	})
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, item)
}

// DeleteDictionaryItem serves DELETE /api/v1/dictionaries/{id}/items/{itemId}.
func (h *Handler) DeleteDictionaryItem(w http.ResponseWriter, r *http.Request) {
	p, err := h.principal(r)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	id, err := pathInt64(r, "id")
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	itemID, err := pathInt64(r, "itemId")
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	if err := h.L.DeleteDictionaryItem(h.ctx(r), p, id, itemID); err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, map[string]bool{"deleted": true})
}

// ---- Files (SYS-05) ----

func (h *Handler) maxUploadBytes() int64 {
	return int64(h.L.Cfg.Storage.MaxFileMB) * 1024 * 1024
}

func (h *Handler) readUpload(w http.ResponseWriter, r *http.Request, field string) (string, string, []byte, error) {
	limit := h.maxUploadBytes() + (1 << 20)
	r.Body = http.MaxBytesReader(w, r.Body, limit)
	file, header, err := r.FormFile(field)
	if err != nil {
		if strings.Contains(err.Error(), "request body too large") {
			return "", "", nil, errcode.FileTooLarge.WithDetails(map[string]any{"maxFileMB": h.L.Cfg.Storage.MaxFileMB})
		}
		return "", "", nil, errcode.InvalidArgument.WithDetails(map[string]string{field: "必须上传文件"})
	}
	defer file.Close()
	data, err := io.ReadAll(io.LimitReader(file, h.maxUploadBytes()+1))
	if err != nil {
		return "", "", nil, errcode.InvalidArgument.WithDetails(map[string]string{field: "读取上传内容失败"})
	}
	if int64(len(data)) > h.maxUploadBytes() {
		return "", "", nil, errcode.FileTooLarge.WithDetails(map[string]any{"maxFileMB": h.L.Cfg.Storage.MaxFileMB})
	}
	return header.Filename, header.Header.Get("Content-Type"), data, nil
}

// UploadFile serves POST /api/v1/files.
func (h *Handler) UploadFile(w http.ResponseWriter, r *http.Request) {
	p, err := h.principal(r)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	name, mime, data, err := h.readUpload(w, r, "file")
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	view, err := h.L.UploadFile(h.ctx(r), p, logic.FileUploadInput{
		OriginalName: name, Mime: mime, Category: r.FormValue("category"), Data: data,
	})
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	httpx.Created(w, r, view)
}

// ListFiles serves GET /api/v1/files.
func (h *Handler) ListFiles(w http.ResponseWriter, r *http.Request) {
	result, err := h.L.ListFiles(h.ctx(r), r.URL.Query().Get("keyword"), r.URL.Query().Get("category"),
		queryInt(r, "page", 1), queryInt(r, "pageSize", 20))
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, result)
}

// GetFile serves GET /api/v1/files/{id}.
func (h *Handler) GetFile(w http.ResponseWriter, r *http.Request) {
	id, err := pathInt64(r, "id")
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	view, err := h.L.GetFile(h.ctx(r), id)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, view)
}

// DownloadFile serves GET /api/v1/files/{id}/download.
func (h *Handler) DownloadFile(w http.ResponseWriter, r *http.Request) {
	p, err := h.principal(r)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	id, err := pathInt64(r, "id")
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	file, err := h.L.DownloadFile(h.ctx(r), p, id)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	name := sanitizeDownloadName(file.Name, "download")
	writeDownload(w, name, file.Mime, file.Data)
}

// DeleteFile serves DELETE /api/v1/files/{id}.
func (h *Handler) DeleteFile(w http.ResponseWriter, r *http.Request) {
	p, err := h.principal(r)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	id, err := pathInt64(r, "id")
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	if err := h.L.DeleteFile(h.ctx(r), p, id); err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, map[string]bool{"deleted": true})
}

// ---- Import (SYS-07) ----

// CreateImport serves POST /api/v1/imports.
func (h *Handler) CreateImport(w http.ResponseWriter, r *http.Request) {
	p, err := h.principal(r)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	name, _, data, err := h.readUpload(w, r, "file")
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	dictID, _ := strconv.ParseInt(strings.TrimSpace(r.FormValue("dictionaryId")), 10, 64)
	view, err := h.L.ImportCSV(h.ctx(r), p, logic.ImportInput{
		Resource: r.FormValue("resource"), FileName: name, Data: data, DictionaryID: dictID,
	})
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	// D-02: the batch runs asynchronously; the client polls GET /imports/{id}.
	httpx.Accepted(w, r, view)
}

// ListImports serves GET /api/v1/imports.
func (h *Handler) ListImports(w http.ResponseWriter, r *http.Request) {
	p, err := h.principal(r)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	result, err := h.L.ListImportJobs(h.ctx(r), p, queryInt(r, "page", 1), queryInt(r, "pageSize", 20))
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, result)
}

// GetImport serves GET /api/v1/imports/{id}.
func (h *Handler) GetImport(w http.ResponseWriter, r *http.Request) {
	p, err := h.principal(r)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	id, err := pathInt64(r, "id")
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	view, err := h.L.GetImportJob(h.ctx(r), p, id)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, view)
}

// ListImportErrors serves GET /api/v1/imports/{id}/errors.
func (h *Handler) ListImportErrors(w http.ResponseWriter, r *http.Request) {
	p, err := h.principal(r)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	id, err := pathInt64(r, "id")
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	result, err := h.L.ListImportJobErrors(h.ctx(r), p, id, queryInt(r, "page", 1), queryInt(r, "pageSize", 50))
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, result)
}

// ---- Layout (P-09) ----

// LayoutBootstrap serves GET /api/v1/layout/bootstrap with ETag revalidation.
func (h *Handler) LayoutBootstrap(w http.ResponseWriter, r *http.Request) {
	p, err := h.principal(r)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	bootstrap, err := h.L.LayoutBootstrapForUser(h.ctx(r), p.UserID)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	w.Header().Set("ETag", bootstrap.ETag)
	w.Header().Set("Cache-Control", "private, no-cache")
	if match := strings.TrimSpace(r.Header.Get("If-None-Match")); match != "" && match == bootstrap.ETag {
		w.WriteHeader(http.StatusNotModified)
		return
	}
	writeOK(w, r, bootstrap)
}

// UpdateMyLayout serves PUT /api/v1/layout/me.
func (h *Handler) UpdateMyLayout(w http.ResponseWriter, r *http.Request) {
	p, err := h.principal(r)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	var body struct {
		Layout map[string]any `json:"layout"`
	}
	if err := httpx.DecodeJSON(r, &body); err != nil {
		httpx.Error(w, r, err)
		return
	}
	bootstrap, err := h.L.UpdateMyLayout(h.ctx(r), p, body.Layout)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	w.Header().Set("ETag", bootstrap.ETag)
	writeOK(w, r, bootstrap)
}

// ResetMyLayout serves DELETE /api/v1/layout/me.
func (h *Handler) ResetMyLayout(w http.ResponseWriter, r *http.Request) {
	p, err := h.principal(r)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	bootstrap, err := h.L.ResetMyLayout(h.ctx(r), p)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	w.Header().Set("ETag", bootstrap.ETag)
	writeOK(w, r, bootstrap)
}

// GetRoleLayout serves GET /api/v1/roles/{id}/layout.
func (h *Handler) GetRoleLayout(w http.ResponseWriter, r *http.Request) {
	id, err := pathInt64(r, "id")
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	view, err := h.L.GetRoleLayout(h.ctx(r), id)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, view)
}

// SetRoleLayout serves PUT /api/v1/roles/{id}/layout.
func (h *Handler) SetRoleLayout(w http.ResponseWriter, r *http.Request) {
	p, err := h.principal(r)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	id, err := pathInt64(r, "id")
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	var body struct {
		Layout map[string]any `json:"layout"`
	}
	if err := httpx.DecodeJSON(r, &body); err != nil {
		httpx.Error(w, r, err)
		return
	}
	view, err := h.L.SetRoleLayout(h.ctx(r), p, id, body.Layout)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, view)
}

// ResetRoleLayout serves POST /api/v1/roles/{id}/layout/reset.
func (h *Handler) ResetRoleLayout(w http.ResponseWriter, r *http.Request) {
	p, err := h.principal(r)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	id, err := pathInt64(r, "id")
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	view, err := h.L.ResetRoleLayout(h.ctx(r), p, id)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, view)
}

// ForceResetUserLayout serves DELETE /api/v1/users/{id}/layout.
func (h *Handler) ForceResetUserLayout(w http.ResponseWriter, r *http.Request) {
	p, err := h.principal(r)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	id, err := pathInt64(r, "id")
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	if err := h.L.ForceResetUserLayout(h.ctx(r), p, id); err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, map[string]bool{"reset": true})
}

// ---- Brand & business initialisation (P-08 / OPS-03) ----

// Brand serves GET /api/v1/brand.
func (h *Handler) Brand(w http.ResponseWriter, r *http.Request) {
	m, err := h.L.Brand()
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, m)
}

// GetBusinessInit serves GET /api/v1/business-init.
func (h *Handler) GetBusinessInit(w http.ResponseWriter, r *http.Request) {
	view, err := h.L.GetBusinessInit(h.ctx(r))
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, view)
}

// UpdateBusinessInitStep serves PUT /api/v1/business-init/steps/{key}.
func (h *Handler) UpdateBusinessInitStep(w http.ResponseWriter, r *http.Request) {
	p, err := h.principal(r)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	var body struct {
		Status string `json:"status"`
		Note   string `json:"note"`
	}
	if err := httpx.DecodeJSON(r, &body); err != nil {
		httpx.Error(w, r, err)
		return
	}
	view, err := h.L.UpdateBusinessInitStep(h.ctx(r), p, r.PathValue("key"), body.Status, body.Note)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, view)
}

// CompleteBusinessInit serves POST /api/v1/business-init/complete.
func (h *Handler) CompleteBusinessInit(w http.ResponseWriter, r *http.Request) {
	p, err := h.principal(r)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	view, err := h.L.CompleteBusinessInit(h.ctx(r), p)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, view)
}

// ---- shared helpers ----

func writeDownload(w http.ResponseWriter, name, contentType string, data []byte) {
	if contentType == "" {
		contentType = "application/octet-stream"
	}
	w.Header().Set("Content-Type", contentType)
	w.Header().Set("Content-Disposition", "attachment; filename=\""+sanitizeDownloadName(name, "download")+"\"")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(data)
}

func sanitizeDownloadName(name, fallback string) string {
	name = strings.TrimSpace(name)
	if name == "" {
		return fallback
	}
	var b strings.Builder
	for _, r := range name {
		if r < 0x20 || r == '"' || r == '\\' || r == '/' || r > 0x7e {
			continue
		}
		b.WriteRune(r)
	}
	out := b.String()
	if out == "" {
		return fallback
	}
	if len(out) > 120 {
		out = out[:120]
	}
	return out
}
