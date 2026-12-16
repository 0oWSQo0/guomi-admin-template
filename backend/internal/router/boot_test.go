package router_test

import (
	"os"
	"path/filepath"
	"testing"

	"gmcms.local/server/internal/app"
	"gmcms.local/server/internal/logic"
	"gmcms.local/server/internal/pkg/config"
	"gmcms.local/server/internal/pkg/cryptosvc"
	"gmcms.local/server/internal/router"
)

// bootFromConfig loads a YAML file and wires the same objects main.go builds, so
// a configuration change that breaks startup fails here instead of on a host
// (N-01: missing server.trustedProxies made the process exit).
func bootFromConfig(t *testing.T, body string) {
	t.Helper()
	dir := t.TempDir()
	// Keep every writable path inside the test sandbox so booting the template
	// never pollutes the package directory.
	for key, value := range map[string]string{
		"GM_DATA_DIR":          dir + "/data",
		"GM_CRYPTO_KEY_DIR":    dir + "/keys",
		"GM_UPLOAD_DIR":        dir + "/uploads",
		"GM_EXPORT_DIR":        dir + "/exports",
		"GM_AUDIT_ARCHIVE_DIR": dir + "/audit-archive",
		"GM_BRAND_FILE":        dir + "/brand.json",
	} {
		t.Setenv(key, value)
	}
	path := filepath.Join(dir, "config.yaml")
	if err := os.WriteFile(path, []byte(body), 0o600); err != nil {
		t.Fatalf("write config: %v", err)
	}
	cfg, err := config.Load(path)
	if err != nil {
		t.Fatalf("load config: %v", err)
	}
	crypto, err := cryptosvc.New(cfg.Crypto, cfg.Server.Env)
	if err != nil {
		t.Fatalf("crypto: %v", err)
	}
	env, err := app.New(cfg, crypto)
	if err != nil {
		t.Fatalf("app: %v", err)
	}
	if router.New(env, logic.New(env)).Handler() == nil {
		t.Fatal("router handler is nil")
	}
}

func TestBootWithEmptyConfig(t *testing.T) {
	body := `
server:
  env: dev
database:
  driver: sqlite
  name: "file:empty.db"
crypto:
  keyDir: "` + t.TempDir() + `"
install:
  dataDir: "` + t.TempDir() + `"
`
	bootFromConfig(t, body)
}

func TestBootWithShippedTemplate(t *testing.T) {
	raw, err := os.ReadFile("../../manifest/config/config.yaml")
	if err != nil {
		t.Fatalf("read template: %v", err)
	}
	bootFromConfig(t, string(raw))
}

// An RC1 config lacks every key added since; defaults must fill the gap.
func TestBootWithRC1Config(t *testing.T) {
	body := `
server:
  address: ":8080"
  env: dev
database:
  driver: sqlite
  name: "file:rc1.db"
crypto:
  provider: soft
  keyDir: "` + t.TempDir() + `"
`
	bootFromConfig(t, body)
}

// A comma separated trustedProxies value must not abort startup.
func TestBootWithCommaSeparatedTrustedProxies(t *testing.T) {
	body := `
server:
  env: dev
  trustProxy: true
  trustedProxies: "127.0.0.1/32,::1/128"
database:
  driver: sqlite
  name: "file:proxies.db"
crypto:
  keyDir: "` + t.TempDir() + `"
`
	bootFromConfig(t, body)
}
