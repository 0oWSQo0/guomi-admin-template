package controller

import (
	"net/http"

	"gmcms.local/server/internal/logic"
	"gmcms.local/server/internal/pkg/httpx"
)

// List__Module__Records serves GET /api/v1/__module__/records.
func (h *Handler) List__Module__Records(w http.ResponseWriter, r *http.Request) {
	p, err := h.principal(r)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	items, err := h.L.List__Module__Records(h.ctx(r), p, queryInt(r, "page", 1), queryInt(r, "pageSize", 20))
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, items)
}

// Create__Module__Record serves POST /api/v1/__module__/records.
func (h *Handler) Create__Module__Record(w http.ResponseWriter, r *http.Request) {
	p, err := h.principal(r)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	var body logic.__Module__RecordInput
	if err := httpx.DecodeJSON(r, &body); err != nil {
		httpx.Error(w, r, err)
		return
	}
	view, err := h.L.Create__Module__Record(h.ctx(r), p, body)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	httpx.Created(w, r, view)
}
