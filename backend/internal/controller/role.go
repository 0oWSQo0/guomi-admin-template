package controller

import (
	"net/http"

	"gmcms.local/server/internal/logic"
	"gmcms.local/server/internal/pkg/httpx"
)

// ListRoles serves GET /api/v1/roles.
func (h *Handler) ListRoles(w http.ResponseWriter, r *http.Request) {
	roles, err := h.L.ListRoles(h.ctx(r))
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, roles)
}

// CreateRole serves POST /api/v1/roles.
func (h *Handler) CreateRole(w http.ResponseWriter, r *http.Request) {
	var body logic.RoleInput
	if err := httpx.DecodeJSON(r, &body); err != nil {
		httpx.Error(w, r, err)
		return
	}
	view, err := h.L.CreateRole(h.ctx(r), body)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	httpx.Created(w, r, view)
}

// GetRole serves GET /api/v1/roles/{id}.
func (h *Handler) GetRole(w http.ResponseWriter, r *http.Request) {
	id, err := pathInt64(r, "id")
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	view, err := h.L.GetRole(h.ctx(r), id)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, view)
}

// UpdateRole serves PUT /api/v1/roles/{id}.
func (h *Handler) UpdateRole(w http.ResponseWriter, r *http.Request) {
	id, err := pathInt64(r, "id")
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	var body logic.RoleInput
	if err := httpx.DecodeJSON(r, &body); err != nil {
		httpx.Error(w, r, err)
		return
	}
	view, err := h.L.UpdateRole(h.ctx(r), id, body)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, view)
}

// DeleteRole serves DELETE /api/v1/roles/{id}.
func (h *Handler) DeleteRole(w http.ResponseWriter, r *http.Request) {
	id, err := pathInt64(r, "id")
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	if err := h.L.DeleteRole(h.ctx(r), id); err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, map[string]bool{"deleted": true})
}

// SetRolePermissions serves PUT /api/v1/roles/{id}/permissions.
func (h *Handler) SetRolePermissions(w http.ResponseWriter, r *http.Request) {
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
	if err := h.L.EnsureSecurityAdmin(p); err != nil {
		httpx.Error(w, r, err)
		return
	}
	var body struct {
		Permissions []string `json:"permissions"`
	}
	if err := httpx.DecodeJSON(r, &body); err != nil {
		httpx.Error(w, r, err)
		return
	}
	view, err := h.L.SetRolePermissions(h.ctx(r), p, id, body.Permissions)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, view)
}

// SetRoleMenus serves PUT /api/v1/roles/{id}/menus.
func (h *Handler) SetRoleMenus(w http.ResponseWriter, r *http.Request) {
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
	if err := h.L.EnsureSecurityAdmin(p); err != nil {
		httpx.Error(w, r, err)
		return
	}
	var body struct {
		MenuIDs []int64 `json:"menuIds"`
	}
	if err := httpx.DecodeJSON(r, &body); err != nil {
		httpx.Error(w, r, err)
		return
	}
	view, err := h.L.SetRoleMenus(h.ctx(r), id, body.MenuIDs)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, view)
}

// Catalog serves GET /api/v1/roles/catalog.
func (h *Handler) Catalog(w http.ResponseWriter, r *http.Request) {
	catalog, err := h.L.Catalog(h.ctx(r))
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, catalog)
}

// ListMenus serves GET /api/v1/menus.
func (h *Handler) ListMenus(w http.ResponseWriter, r *http.Request) {
	menus, err := h.L.ListMenus(h.ctx(r))
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, menus)
}

// MyMenus serves GET /api/v1/menus/mine.
func (h *Handler) MyMenus(w http.ResponseWriter, r *http.Request) {
	p, err := h.principal(r)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	menus, err := h.L.MyMenus(h.ctx(r), p)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, menus)
}
