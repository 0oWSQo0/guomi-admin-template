package controller

import (
	"net/http"
	"strings"

	"gmcms.local/server/internal/logic"
	"gmcms.local/server/internal/pkg/errcode"
	"gmcms.local/server/internal/pkg/httpx"
)

// EffectiveDataScope serves GET /api/v1/authz/scopes.
func (h *Handler) EffectiveDataScope(w http.ResponseWriter, r *http.Request) {
	p, err := h.principal(r)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	view, err := h.L.EffectiveDataScope(h.ctx(r), p)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	roles, err := h.L.ListRoleDataScopes(h.ctx(r))
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, map[string]any{"effective": view, "roles": roles})
}

// GetRoleDataScope serves GET /api/v1/roles/{id}/data-scope.
func (h *Handler) GetRoleDataScope(w http.ResponseWriter, r *http.Request) {
	id, err := pathInt64(r, "id")
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	view, err := h.L.RoleDataScope(h.ctx(r), id)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, view)
}

// SetRoleDataScope serves PUT /api/v1/roles/{id}/data-scope.
func (h *Handler) SetRoleDataScope(w http.ResponseWriter, r *http.Request) {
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
	var body logic.SetRoleDataScopeInput
	if err := httpx.DecodeJSON(r, &body); err != nil {
		httpx.Error(w, r, err)
		return
	}
	view, err := h.L.SetRoleDataScope(h.ctx(r), p, id, body)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, view)
}

// AuthorizationRelations serves GET /api/v1/authz/relations.
func (h *Handler) AuthorizationRelations(w http.ResponseWriter, r *http.Request) {
	id := queryInt64(r, "roleId")
	if id <= 0 {
		httpx.Error(w, r, errcode.InvalidArgument.WithDetails(map[string]string{"roleId": "必须为正整数"}))
		return
	}
	view, err := h.L.AuthorizationRelations(h.ctx(r), id)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, view)
}

// AuthorizationResources serves GET /api/v1/authz/resources.
func (h *Handler) AuthorizationResources(w http.ResponseWriter, r *http.Request) {
	items, err := h.L.AuthorizationResources(h.ctx(r))
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, map[string]any{"items": items, "total": len(items)})
}

// CheckPermission serves GET /api/v1/authz/check.
func (h *Handler) CheckPermission(w http.ResponseWriter, r *http.Request) {
	p, err := h.principal(r)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	permission := strings.TrimSpace(r.URL.Query().Get("permission"))
	decision, err := h.L.CheckPermission(h.ctx(r), p, permission)
	if err != nil {
		httpx.Error(w, r, err)
		return
	}
	writeOK(w, r, decision)
}
