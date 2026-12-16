package controller

import (
	"net/http"

	"gmcms.local/server/internal/modules"
)

// ModuleRouteView is one route contributed by a registered module.
type ModuleRouteView struct {
	Module     string `json:"module"`
	Method     string `json:"method"`
	Pattern    string `json:"pattern"`
	Permission string `json:"permission"`
}

// ModuleView is the API representation of a registered module.
type ModuleView struct {
	ID          string            `json:"id"`
	Name        string            `json:"name"`
	Permissions []string          `json:"permissions"`
	Routes      []ModuleRouteView `json:"routes"`
	Menus       []modules.Menu    `json:"menus"`
}

// ModuleRegistry returns every module registered through modules.Register.
func ModuleRegistry() []ModuleView {
	mods := modules.All()
	out := make([]ModuleView, 0, len(mods))
	for _, m := range mods {
		routes := make([]ModuleRouteView, 0, len(m.Routes))
		for _, r := range m.Routes {
			routes = append(routes, ModuleRouteView{Module: m.ID, Method: r.Method, Pattern: r.Pattern, Permission: r.Permission})
		}
		permissions := m.Permissions
		if permissions == nil {
			permissions = []string{}
		}
		menus := m.Menus
		if menus == nil {
			menus = []modules.Menu{}
		}
		out = append(out, ModuleView{ID: m.ID, Name: m.Name, Permissions: permissions, Routes: routes, Menus: menus})
	}
	return out
}

// ListModules serves GET /api/v1/modules.
func (h *Handler) ListModules(w http.ResponseWriter, r *http.Request) {
	writeOK(w, r, map[string]any{"modules": ModuleRegistry()})
}

// ListModuleRoutes serves GET /api/v1/modules/routes.
func (h *Handler) ListModuleRoutes(w http.ResponseWriter, r *http.Request) {
	routes := []ModuleRouteView{}
	for _, m := range ModuleRegistry() {
		routes = append(routes, m.Routes...)
	}
	writeOK(w, r, map[string]any{"routes": routes})
}
