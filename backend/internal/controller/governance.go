package controller

import (
	"net/http"

	"gmcms.local/server/internal/logic"
	"gmcms.local/server/internal/pkg/httpx"
)

// ScanGovernanceAccounts serves POST /api/v1/accounts/governance/scan.
func (h *Handler) ScanGovernanceAccounts(w http.ResponseWriter, r *http.Request) {
	p, err := h.principal(r)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	result, err := h.L.ScanGovernanceAccounts(h.ctx(r), p)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, result)
}

// ListGovernanceFindings serves GET /api/v1/accounts/governance/findings.
func (h *Handler) ListGovernanceFindings(w http.ResponseWriter, r *http.Request) {
	status := r.URL.Query().Get("status")
	page := queryInt(r, "page", 1)
	size := queryInt(r, "size", 20)
	list, err := h.L.ListGovernanceFindings(h.ctx(r), status, page, size)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, list)
}

// HandleGovernanceFinding serves POST /api/v1/accounts/governance/{id}/handle.
func (h *Handler) HandleGovernanceFinding(w http.ResponseWriter, r *http.Request) {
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
	var body logic.HandleGovernanceInput
	if err := httpx.DecodeJSON(r, &body); err != nil {
		httpx.Error(w, r, err)
		return
	}
	view, err := h.L.HandleGovernanceFinding(h.ctx(r), p, id, body)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, view)
}
