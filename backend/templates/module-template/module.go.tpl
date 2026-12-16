// Package __module__ is a copyable business module (DX-01/DX-02).
package __module__

// Route is one endpoint contributed by the module.
type Route struct {
	Method     string
	Pattern    string
	Permission string
}

// Menu is one navigation entry; the SPA renders it from the permission code.
type Menu struct {
	Code, Parent, Name, Path string
}

// Descriptor is registered during build; no runtime remote code loading.
type Descriptor struct {
	ID          string
	Name        string
	Permissions []string
	Routes      []Route
	Menus       []Menu
}

// Registration returns the module registration consumed by internal/router.
func Registration() Descriptor {
	return Descriptor{
		ID:   "__module__",
		Name: "__module__ 模块",
		Permissions: []string{
			"__domain__:record:view",
			"__domain__:record:create",
			"__domain__:record:update",
			"__domain__:record:delete",
			"__domain__:record:import",
			"__domain__:record:export",
			"__domain__:record:approve",
		},
		Routes: []Route{
			{Method: "GET", Pattern: "/api/v1/__module__/records", Permission: "__domain__:record:view"},
			{Method: "POST", Pattern: "/api/v1/__module__/records", Permission: "__domain__:record:create"},
			{Method: "PUT", Pattern: "/api/v1/__module__/records/{id}", Permission: "__domain__:record:update"},
			{Method: "DELETE", Pattern: "/api/v1/__module__/records/{id}", Permission: "__domain__:record:delete"},
			{Method: "POST", Pattern: "/api/v1/__module__/records/{id}/approve", Permission: "__domain__:record:approve"},
			{Method: "POST", Pattern: "/api/v1/__module__/records/imports", Permission: "__domain__:record:import"},
			{Method: "GET", Pattern: "/api/v1/__module__/records/export", Permission: "__domain__:record:export"},
		},
		Menus: []Menu{
			{Code: "__module__", Name: "__module__ 模块", Path: "/__module__"},
			{Code: "__module__:record", Parent: "__module__", Name: "记录", Path: "/__module__/records"},
		},
	}
}
