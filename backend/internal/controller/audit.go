package controller

import (
	"encoding/json"
	"fmt"
	"net/http"

	"gmcms.local/server/internal/logic"
	"gmcms.local/server/internal/pkg/httpx"
)

func auditQueryOf(r *http.Request) logic.AuditQuery {
	q := r.URL.Query()
	return logic.AuditQuery{
		Actor: q.Get("actor"), Action: q.Get("action"), Result: q.Get("result"),
		RiskLevel: q.Get("riskLevel"), TraceID: q.Get("traceId"), From: q.Get("from"), To: q.Get("to"),
		Page: queryInt(r, "page", 1), Size: queryInt(r, "pageSize", 20),
	}
}

// ListAuditEvents serves GET /api/v1/audit/events.
func (h *Handler) ListAuditEvents(w http.ResponseWriter, r *http.Request) {
	page, err := h.L.ListAuditEvents(h.ctx(r), auditQueryOf(r))
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, page)
}

// GetAuditEvent serves GET /api/v1/audit/events/{eventId}.
func (h *Handler) GetAuditEvent(w http.ResponseWriter, r *http.Request) {
	item, err := h.L.GetAuditEvent(h.ctx(r), r.PathValue("eventId"))
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, item)
}

// ExportAudit serves GET /api/v1/audit/export as JSON Lines.
func (h *Handler) ExportAudit(w http.ResponseWriter, r *http.Request) {
	p, err := h.principal(r)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	items, err := h.L.ExportAudit(h.ctx(r), p, auditQueryOf(r))
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	w.Header().Set("Content-Type", "application/x-ndjson; charset=utf-8")
	w.Header().Set("Content-Disposition", fmt.Sprintf(`attachment; filename="audit-export-%d.jsonl"`, len(items)))
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(http.StatusOK)
	enc := json.NewEncoder(w)
	for _, item := range items {
		if err := enc.Encode(item); err != nil {
			return
		}
	}
}

// VerifyAudit serves POST /api/v1/audit/verify.
func (h *Handler) VerifyAudit(w http.ResponseWriter, r *http.Request) {
	var body struct {
		FromSeq int64 `json:"fromSeq"`
		ToSeq   int64 `json:"toSeq"`
	}
	if r.ContentLength > 0 {
		if err := httpx.DecodeJSON(r, &body); err != nil {
			httpx.Error(w, r, err)
			return
		}
	}
	result, err := h.L.VerifyAudit(h.ctx(r), body.FromSeq, body.ToSeq)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, result)
}

// AuditAnchors serves GET /api/v1/audit/anchors.
func (h *Handler) AuditAnchors(w http.ResponseWriter, r *http.Request) {
	anchors, err := h.L.AuditAnchors(h.ctx(r))
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, anchors)
}

// AuditSummary serves GET /api/v1/audit/summary.
func (h *Handler) AuditSummary(w http.ResponseWriter, r *http.Request) {
	stats, err := h.L.AuditSummary(h.ctx(r))
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, stats)
}

// ListAuditArchives serves GET /api/v1/audit/archives.
func (h *Handler) ListAuditArchives(w http.ResponseWriter, r *http.Request) {
	archives, err := h.L.ListAuditArchives(h.ctx(r))
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, map[string]any{"items": archives})
}

// QueryAuditArchive serves GET /api/v1/audit/archives/{id}/events.
func (h *Handler) QueryAuditArchive(w http.ResponseWriter, r *http.Request) {
	id, err := pathInt64(r, "id")
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	page, err := h.L.QueryAuditArchive(h.ctx(r), id, auditQueryOf(r))
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, page)
}

// GetArchivePolicy serves GET /api/v1/audit/archive-policy.
func (h *Handler) GetArchivePolicy(w http.ResponseWriter, r *http.Request) {
	writeOK(w, r, h.L.ArchivePolicyView(h.ctx(r)))
}

// UpdateArchivePolicy serves PUT /api/v1/audit/archive-policy.
func (h *Handler) UpdateArchivePolicy(w http.ResponseWriter, r *http.Request) {
	p, err := h.principal(r)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	var body logic.ArchivePolicy
	if err := httpx.DecodeJSON(r, &body); err != nil {
		httpx.Error(w, r, err)
		return
	}
	policy, err := h.L.UpdateArchivePolicy(h.ctx(r), p, body)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, policy)
}

// CreateAuditArchive serves POST /api/v1/audit/archives.
func (h *Handler) CreateAuditArchive(w http.ResponseWriter, r *http.Request) {
	p, err := h.principal(r)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	var body struct {
		Before string `json:"before"`
	}
	if r.ContentLength > 0 {
		if err := httpx.DecodeJSON(r, &body); err != nil {
			httpx.Error(w, r, err)
			return
		}
	}
	result, err := h.L.ArchiveNow(h.ctx(r), p, body.Before)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, result)
}

// VerifyAuditArchive serves POST /api/v1/audit/archives/{id}/verify.
func (h *Handler) VerifyAuditArchive(w http.ResponseWriter, r *http.Request) {
	id, err := pathInt64(r, "id")
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	result, err := h.L.VerifyAuditArchive(h.ctx(r), id)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, result)
}
