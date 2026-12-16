package logic

import (
	"strings"
	"testing"

	"gmcms.local/server/internal/app"
	"gmcms.local/server/internal/pkg/config"
)

func TestGrantsPermitDML(t *testing.T) {
	cases := []struct {
		name   string
		grants string
		want   bool
	}{
		{"dml only", "GRANT SELECT, INSERT, UPDATE, DELETE ON `gm_cms`.* TO `gm_app`@`127.0.0.1`", true},
		{"all privileges", "GRANT ALL PRIVILEGES ON `gm_cms`.* TO `gm_app`@`%`", true},
		{"missing delete", "GRANT SELECT, INSERT, UPDATE ON `gm_cms`.* TO `gm_app`@`%`", false},
		{"select only", "GRANT SELECT ON `gm_cms`.* TO `gm_app`@`%`", false},
		{"usage only", "GRANT USAGE ON *.* TO `gm_app`@`%`", false},
	}
	for _, tc := range cases {
		if got := grantsPermitDML(tc.grants); got != tc.want {
			t.Fatalf("%s: got %v want %v", tc.name, got, tc.want)
		}
	}
}

// D-12: the runtime DSN stored by the installer must come from the configured
// DML account, never from the migration account typed into the wizard.
func TestRuntimeDSNPrefersConfiguredAccount(t *testing.T) {
	cfg := &config.Config{Database: config.DatabaseConfig{
		Driver: "mysql", Host: "10.0.0.5", Port: "3306", Name: "gm_cms",
		User: "gm_app", Pass: "app-secret",
	}}
	l := &Logic{Env: &app.Env{Cfg: cfg}}
	installDSN := "gm_migrator:ddl@tcp(10.0.0.5:3306)/gm_cms?parseTime=true"
	dsn, fromConfig := l.runtimeDSNFor(installDSN)
	if !fromConfig {
		t.Fatal("配置了运行账号时必须采用环境/配置 DSN")
	}
	if !strings.Contains(dsn, "gm_app") || strings.Contains(dsn, "gm_migrator") {
		t.Fatalf("运行 DSN 应使用运行账号: %s", dsn)
	}

	empty := &config.Config{Database: config.DatabaseConfig{Driver: "mysql", Host: "10.0.0.5", Port: "3306", Name: "gm_cms", User: "gm_app"}}
	l2 := &Logic{Env: &app.Env{Cfg: empty}}
	dsn, fromConfig = l2.runtimeDSNFor(installDSN)
	if fromConfig || dsn != installDSN {
		t.Fatalf("未配置运行账号口令时应沿用安装 DSN: %v %s", fromConfig, dsn)
	}

	sqlite := &config.Config{Database: config.DatabaseConfig{Driver: "sqlite", Name: "file:test.db", Pass: "ignored"}}
	l3 := &Logic{Env: &app.Env{Cfg: sqlite}}
	dsn, fromConfig = l3.runtimeDSNFor("file:test.db")
	if fromConfig || dsn != "file:test.db" {
		t.Fatalf("SQLite 单机模式应沿用安装 DSN: %v %s", fromConfig, dsn)
	}
}
