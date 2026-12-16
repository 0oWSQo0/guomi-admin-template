package app

import (
	"strings"
	"testing"

	"gmcms.local/server/internal/pkg/config"
	"gmcms.local/server/internal/pkg/installstate"
)

// D-12: install.json must never override the runtime account provided by the
// environment/config.
func TestSelectRuntimeDSNPrefersConfigOverInstallJSON(t *testing.T) {
	cfg := &config.Config{Database: config.DatabaseConfig{
		Driver: "mysql", Host: "127.0.0.1", Port: "3306", Name: "gm_cms",
		User: "gm_app", Pass: "app-secret",
	}}
	rt := &installstate.Runtime{DSN: "gm_migrator:ddl@tcp(127.0.0.1:3306)/gm_cms"}
	dsn := selectRuntimeDSN(cfg, rt)
	if !strings.Contains(dsn, "gm_app") || strings.Contains(dsn, "gm_migrator") {
		t.Fatalf("运行 DSN 必须来自运行账号: %s", dsn)
	}

	noPass := &config.Config{Database: config.DatabaseConfig{Driver: "mysql", Host: "127.0.0.1", Port: "3306", Name: "gm_cms", User: "gm_app"}}
	if got := selectRuntimeDSN(noPass, rt); got != rt.DSN {
		t.Fatalf("未提供运行账号口令时应回退 install.json: %s", got)
	}
	if got := selectRuntimeDSN(noPass, nil); got != "" {
		t.Fatalf("无运行配置且无 install.json 时应返回空: %s", got)
	}

	sqlite := &config.Config{Database: config.DatabaseConfig{Driver: "sqlite", Name: "file:test.db"}}
	if got := selectRuntimeDSN(sqlite, rt); !strings.Contains(got, "file:test.db") {
		t.Fatalf("SQLite 单机模式应使用配置 DSN: %s", got)
	}
}
