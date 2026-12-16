package controller

import (
	"net/http"

	"gmcms.local/server/internal/logic"
	"gmcms.local/server/internal/pkg/httpx"
)

// ListUsers serves GET /api/v1/users.
func (h *Handler) ListUsers(w http.ResponseWriter, r *http.Request) {
	p, err := h.principal(r)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	result, err := h.L.ListUsers(h.ctx(r), p, r.URL.Query().Get("keyword"), queryInt64(r, "deptId"),
		r.URL.Query().Get("status"), queryInt(r, "page", 1), queryInt(r, "pageSize", 20))
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, result)
}

// CreateUser serves POST /api/v1/users.
func (h *Handler) CreateUser(w http.ResponseWriter, r *http.Request) {
	p, err := h.principal(r)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	var body logic.CreateUserInput
	if err := httpx.DecodeJSON(r, &body); err != nil {
		httpx.Error(w, r, err)
		return
	}
	view, err := h.L.CreateUser(h.ctx(r), p, body)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	httpx.Created(w, r, view)
}

// GetUser serves GET /api/v1/users/{id}.
func (h *Handler) GetUser(w http.ResponseWriter, r *http.Request) {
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
	view, err := h.L.GetUser(h.ctx(r), p, id)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, view)
}

// UpdateUser serves PUT /api/v1/users/{id}.
func (h *Handler) UpdateUser(w http.ResponseWriter, r *http.Request) {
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
	var body logic.UpdateUserInput
	if err := httpx.DecodeJSON(r, &body); err != nil {
		httpx.Error(w, r, err)
		return
	}
	view, err := h.L.UpdateUser(h.ctx(r), p, id, body)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, view)
}

// SetUserStatus serves PUT /api/v1/users/{id}/status.
func (h *Handler) SetUserStatus(w http.ResponseWriter, r *http.Request) {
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
	var body logic.StatusInput
	if err := httpx.DecodeJSON(r, &body); err != nil {
		httpx.Error(w, r, err)
		return
	}
	if err := h.L.SetUserStatus(h.ctx(r), p, id, body.Status); err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, map[string]bool{"updated": true})
}

// ResetPassword serves POST /api/v1/users/{id}/reset-password.
func (h *Handler) ResetPassword(w http.ResponseWriter, r *http.Request) {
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
	var body logic.ResetPasswordInput
	if err := httpx.DecodeJSON(r, &body); err != nil {
		httpx.Error(w, r, err)
		return
	}
	if err := h.L.ResetPassword(h.ctx(r), p, id, body); err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, map[string]bool{"reset": true, "mustChange": true})
}

// AssignRoles serves PUT /api/v1/users/{id}/roles.
func (h *Handler) AssignRoles(w http.ResponseWriter, r *http.Request) {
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
	var body logic.AssignRolesInput
	if err := httpx.DecodeJSON(r, &body); err != nil {
		httpx.Error(w, r, err)
		return
	}
	if err := h.L.AssignRoles(h.ctx(r), p, id, body.RoleIDs); err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, map[string]bool{"assigned": true})
}
