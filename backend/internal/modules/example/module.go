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
package example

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
			{Method: "POST", Pattern: "/api/v1/examples/contracts", Permission: "example:contract:create"},
			{Method: "PUT", Pattern: "/api/v1/examples/contracts/{id}", Permission: "example:contract:update"},
			{Method: "DELETE", Pattern: "/api/v1/examples/contracts/{id}", Permission: "example:contract:delete"},
			{Method: "POST", Pattern: "/api/v1/examples/contracts/{id}/approve", Permission: "example:contract:approve"},
			{Method: "POST", Pattern: "/api/v1/examples/contracts/imports", Permission: "example:contract:import"},
			{Method: "GET", Pattern: "/api/v1/examples/contracts/export", Permission: "example:contract:export"},
		},
		Menus: []Menu{
			{Code: "example", Parent: "", Name: "示例模块", Path: "/examples"},
			{Code: "example:contract", Parent: "example", Name: "合同示例", Path: "/examples/contracts"},
		},
	}
}
