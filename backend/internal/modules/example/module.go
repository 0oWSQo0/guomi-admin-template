// Package example is the DX-02 reference module. It is deliberately tiny but
// compiles as part of the build: copy it as the starting point for a business
// module, then rename the package, routes and permission codes.
//
// The module shows the conventions enforced by the base platform:
//   - every API declares a domain:resource:action permission code;
//   - menus are registered by code and rendered by the SPA;
//   - sensitive fields are encrypted before storage and masked on output;
//   - import/export/approval reuse the DATA-05/SYS-07 services instead of
//     writing private SQL or files.
//
// Registration happens in init(), so mounting the module never requires editing
// the core router (BL-023).
package example

import (
	"encoding/json"
	"net/http"

	"gmcms.local/server/internal/modules"
)

// Route is one HTTP endpoint contributed by the module.
type Route struct {
	Method     string
	Pattern    string
	Permission string
}

// Menu is one navigation entry contributed by the module.
type Menu struct {
	Code   string
	Parent string
	Name   string
	Path   string
}

// Descriptor describes what a module registers at build time.
type Descriptor struct {
	ID          string
	Name        string
	Permissions []string
	Routes      []Route
	Menus       []Menu
}

// Registration returns the example module registration. A real module calls
// modules.Register in init() with route handlers; the server mounts the registry
// at startup, so adding a module never requires editing the core router.
func Registration() Descriptor {
	return Descriptor{
		ID:   "example",
		Name: "示例业务模块",
		Permissions: []string{
			"example:contract:view",
			"example:contract:create",
			"example:contract:update",
			"example:contract:delete",
			"example:contract:export",
			"example:contract:import",
			"example:contract:approve",
		},
		Routes: []Route{
			{Method: "GET", Pattern: "/api/v1/examples/contracts", Permission: "example:contract:view"},
			{Method: "GET", Pattern: "/api/v1/examples/contracts/template", Permission: "example:contract:view"},
		},
		Menus: []Menu{
			{Code: "example", Parent: "", Name: "示例模块", Path: "/examples"},
			{Code: "example:contract", Parent: "example", Name: "合同示例", Path: "/examples/contracts"},
		},
	}
}

// Module converts the descriptor into a registry entry with real handlers.
func Module() modules.Module {
	desc := Registration()
	menus := make([]modules.Menu, 0, len(desc.Menus))
	for _, m := range desc.Menus {
		menus = append(menus, modules.Menu{Code: m.Code, Parent: m.Parent, Name: m.Name, Path: m.Path})
	}
	routes := make([]modules.Route, 0, len(desc.Routes))
	for _, r := range desc.Routes {
		routes = append(routes, modules.Route{
			Method: r.Method, Pattern: r.Pattern, Permission: r.Permission,
			Handler: handlerFor(r.Pattern),
		})
	}
	return modules.Module{
		ID: desc.ID, Name: desc.Name, Permissions: desc.Permissions,
		Routes: routes, Menus: menus,
	}
}

func init() {
	modules.Register(Module())
}

// handlerFor returns the demo handler for a registered route. A production
// module replaces these with logic-layer calls; the response shape below keeps
// the template self-describing without persisting business data.
func handlerFor(pattern string) http.Handler {
	switch pattern {
	case "/api/v1/examples/contracts/template":
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			writeJSON(w, http.StatusOK, map[string]any{
				"module": Registration(),
				"note":   "复制该模块作为业务模块起点，注册后无需修改核心路由",
			})
		})
	default:
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			writeJSON(w, http.StatusOK, map[string]any{
				"items": []map[string]any{{
					"title":       "示例合同（只读模板数据）",
					"contactName": "张三",
					"phoneMasked": "138****8000",
					"status":      "demo",
				}},
				"total":    1,
				"readOnly": true,
				"module":   "example",
			})
		})
	}
}

func writeJSON(w http.ResponseWriter, status int, body any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(body)
}
