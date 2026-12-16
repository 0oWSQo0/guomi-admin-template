package router_test

import (
	"os"
	"strings"
	"testing"

	"gopkg.in/yaml.v3"

	"gmcms.local/server/internal/app"
	"gmcms.local/server/internal/logic"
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

// TestSecuredRoutesDeclarePermission ensures every non-public API declares a
// permission code except the explicit self-service endpoints.
func TestSecuredRoutesDeclarePermission(t *testing.T) {
	rt := testRouter(t)
	selfService := map[string]bool{
		"POST /api/v1/auth/logout":          true,
		"GET /api/v1/auth/me":               true,
		"POST /api/v1/auth/password/change": true,
		"GET /api/v1/menus/mine":            true,
		"GET /api/v1/layout/bootstrap":      true,
		"PUT /api/v1/layout/me":             true,
		"DELETE /api/v1/layout/me":          true,
		"GET /api/v1/watermark/effective":   true,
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
