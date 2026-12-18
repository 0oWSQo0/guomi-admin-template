package router_test

import (
	"net/http"
	"os"
	"strings"
	"testing"

	"gopkg.in/yaml.v3"

	"gmcms.local/server/internal/app"
	"gmcms.local/server/internal/logic"
	"gmcms.local/server/internal/modules"
	"gmcms.local/server/internal/pkg/config"
	"gmcms.local/server/internal/pkg/cryptosvc"
	"gmcms.local/server/internal/router"
)

func testRouter(t *testing.T) *router.Router {
	t.Helper()
	dir := t.TempDir()
	cfg := &config.Config{
		Server:   config.ServerConfig{Env: "test", Address: ":0"},
		Crypto:   config.CryptoConfig{Provider: "soft", KeyDir: dir + "/keys", PasswordIter: 10000},
		Install:  config.InstallConfig{DataDir: dir, TokenTTLMinutes: 30},
		Security: config.SecurityConfig{PasswordMinLength: 8, PasswordExpireDays: 90, PasswordHistory: 5, SessionIdleMinutes: 30, SessionAbsoluteHours: 8, MaxConcurrentSessions: 3, LoginFailureLimit: 5, LoginLockMinutes: 30, AuditExportMaxRows: 1000},
		Audit:    config.AuditConfig{BatchSize: 100},
	}
	crypto, err := cryptosvc.New(cfg.Crypto, cfg.Server.Env)
	if err != nil {
		t.Fatalf("crypto: %v", err)
	}
	env, err := app.New(cfg, crypto)
	if err != nil {
		t.Fatalf("env: %v", err)
	}
	return router.New(env, logic.New(env))
}

// TestOpenAPIMatchesRoutes guarantees the published contract and the actual
// mux never drift apart.
func TestOpenAPIMatchesRoutes(t *testing.T) {
	raw, err := os.ReadFile("../../contracts/openapi.yaml")
	if err != nil {
		t.Fatalf("read contract: %v", err)
	}
	var doc struct {
		Paths map[string]map[string]any `yaml:"paths"`
	}
	if err := yaml.Unmarshal(raw, &doc); err != nil {
		t.Fatalf("parse contract: %v", err)
	}
	spec := map[string]bool{}
	for path, ops := range doc.Paths {
		for method := range ops {
			spec[strings.ToUpper(method)+" "+path] = true
		}
	}
	rt := testRouter(t)
	actual := map[string]bool{}
	for _, route := range rt.Routes() {
		actual[route.Method+" "+route.Pattern] = true
	}
	for key := range spec {
		if !actual[key] {
			t.Errorf("契约声明但未实现: %s", key)
		}
	}
	for key := range actual {
		if !spec[key] {
			t.Errorf("已实现但契约缺失: %s", key)
		}
	}
}

// TestMountModuleWithoutRouterEdit proves BL-023: a business module can add
// routes through the registry without touching the core router.
func TestMountModuleWithoutRouterEdit(t *testing.T) {
	rt := testRouter(t)
	before := len(rt.Routes())
	rt.Mount(modules.Module{
		ID: "demo", Name: "演示模块",
		Permissions: []string{"demo:ping:view"},
		Routes: []modules.Route{{
			Method: "GET", Pattern: "/api/v1/demo/ping", Permission: "demo:ping:view",
			Handler: http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(http.StatusNoContent) }),
		}},
	})
	if len(rt.Routes()) != before+1 {
		t.Fatalf("模块路由未注册: before=%d after=%d", before, len(rt.Routes()))
	}
	found := false
	for _, route := range rt.Routes() {
		if route.Method == "GET" && route.Pattern == "/api/v1/demo/ping" && route.Permission == "demo:ping:view" {
			found = true
		}
	}
	if !found {
		t.Fatal("模块路由与权限码未出现在路由表")
	}
}

// TestSecuredRoutesDeclarePermission ensures every non-public API declares a
// permission code except the explicit self-service endpoints.
func TestSecuredRoutesDeclarePermission(t *testing.T) {
	rt := testRouter(t)
	selfService := map[string]bool{
		"POST /api/v1/auth/logout":               true,
		"GET /api/v1/auth/me":                    true,
		"POST /api/v1/auth/password/change":      true,
		"GET /api/v1/menus/mine":                 true,
		"GET /api/v1/layout/bootstrap":           true,
		"PUT /api/v1/layout/me":                  true,
		"DELETE /api/v1/layout/me":               true,
		"GET /api/v1/watermark/effective":        true,
		"POST /api/v1/auth/ukey/bind/challenge":  true,
		"POST /api/v1/auth/ukey/bind":            true,
		"GET /api/v1/auth/ukey":                  true,
		"DELETE /api/v1/auth/ukey/{fingerprint}": true,
	}
	for _, route := range rt.Routes() {
		if route.Public || route.Permission != "" {
			continue
		}
		if !selfService[route.Method+" "+route.Pattern] {
			t.Errorf("受保护接口缺少权限码: %s %s", route.Method, route.Pattern)
		}
	}
}
