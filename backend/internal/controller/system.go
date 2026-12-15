package controller

import (
	"net/http"

	"gmcms.local/server/internal/logic"
	"gmcms.local/server/internal/pkg/httpx"
)

// ListSessions serves GET /api/v1/sessions.
func (h *Handler) ListSessions(w http.ResponseWriter, r *http.Request) {
	p, err := h.principal(r)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	result, err := h.L.ListSessions(h.ctx(r), p, queryInt64(r, "userId"), queryInt(r, "page", 1), queryInt(r, "pageSize", 20))
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, result)
}

// RevokeSession serves DELETE /api/v1/sessions/{id}.
func (h *Handler) RevokeSession(w http.ResponseWriter, r *http.Request) {
	id, err := pathInt64(r, "id")
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	p, err := h.principal(r)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	if err := h.L.RevokeSession(h.ctx(r), p, id); err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, map[string]bool{"revoked": true})
}

// ListConfigs serves GET /api/v1/config.
func (h *Handler) ListConfigs(w http.ResponseWriter, r *http.Request) {
	items, err := h.L.ListConfigs(h.ctx(r))
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, items)
}

// UpdateConfig serves PUT /api/v1/config/{key}.
func (h *Handler) UpdateConfig(w http.ResponseWriter, r *http.Request) {
	p, err := h.principal(r)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	key := r.PathValue("key")
	var body struct {
		Value string `json:"value"`
	}
	if err := httpx.DecodeJSON(r, &body); err != nil {
		httpx.Error(w, r, err)
		return
	}
	if err := h.L.UpdateConfig(h.ctx(r), key, body.Value, p.Username); err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, map[string]bool{"updated": true})
}

// GetLicense serves GET /api/v1/license.
func (h *Handler) GetLicense(w http.ResponseWriter, r *http.Request) {
	view, err := h.L.GetLicense(h.ctx(r))
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, view)
}

// ImportLicense serves POST /api/v1/license.
func (h *Handler) ImportLicense(w http.ResponseWriter, r *http.Request) {
	p, err := h.principal(r)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	var body logic.LicenseInput
	if err := httpx.DecodeJSON(r, &body); err != nil {
		httpx.Error(w, r, err)
		return
	}
	view, err := h.L.ImportLicense(h.ctx(r), p, body)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, view)
}
