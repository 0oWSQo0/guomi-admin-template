package controller

import (
	"net/http"

	"gmcms.local/server/internal/logic"
	"gmcms.local/server/internal/pkg/httpx"
)

// ListDepartments serves GET /api/v1/departments.
func (h *Handler) ListDepartments(w http.ResponseWriter, r *http.Request) {
	tree, err := h.L.DepartmentTree(h.ctx(r))
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, tree)
}

// CreateDepartment serves POST /api/v1/departments.
func (h *Handler) CreateDepartment(w http.ResponseWriter, r *http.Request) {
	var body logic.DepartmentInput
	if err := httpx.DecodeJSON(r, &body); err != nil {
		httpx.Error(w, r, err)
		return
	}
	node, err := h.L.CreateDepartment(h.ctx(r), body)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	httpx.Created(w, r, node)
}

// UpdateDepartment serves PUT /api/v1/departments/{id}.
func (h *Handler) UpdateDepartment(w http.ResponseWriter, r *http.Request) {
	id, err := pathInt64(r, "id")
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	var body logic.DepartmentInput
	if err := httpx.DecodeJSON(r, &body); err != nil {
		httpx.Error(w, r, err)
		return
	}
	node, err := h.L.UpdateDepartment(h.ctx(r), id, body)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, node)
}

// DeleteDepartment serves DELETE /api/v1/departments/{id}.
func (h *Handler) DeleteDepartment(w http.ResponseWriter, r *http.Request) {
	id, err := pathInt64(r, "id")
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	if err := h.L.DeleteDepartment(h.ctx(r), id); err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, map[string]bool{"deleted": true})
}

// ListPositions serves GET /api/v1/positions.
func (h *Handler) ListPositions(w http.ResponseWriter, r *http.Request) {
	items, err := h.L.ListPositions(h.ctx(r))
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, items)
}

// CreatePosition serves POST /api/v1/positions.
func (h *Handler) CreatePosition(w http.ResponseWriter, r *http.Request) {
	var body logic.PositionInput
	if err := httpx.DecodeJSON(r, &body); err != nil {
		httpx.Error(w, r, err)
		return
	}
	view, err := h.L.CreatePosition(h.ctx(r), body)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	httpx.Created(w, r, view)
}

// UpdatePosition serves PUT /api/v1/positions/{id}.
func (h *Handler) UpdatePosition(w http.ResponseWriter, r *http.Request) {
	id, err := pathInt64(r, "id")
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	var body logic.PositionInput
	if err := httpx.DecodeJSON(r, &body); err != nil {
		httpx.Error(w, r, err)
		return
	}
	view, err := h.L.UpdatePosition(h.ctx(r), id, body)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, view)
}

// DeletePosition serves DELETE /api/v1/positions/{id}.
func (h *Handler) DeletePosition(w http.ResponseWriter, r *http.Request) {
	id, err := pathInt64(r, "id")
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	if err := h.L.DeletePosition(h.ctx(r), id); err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, map[string]bool{"deleted": true})
}
