package logic

import (
	"strings"
	"testing"

	"github.com/gogf/gf/v2/container/gvar"
	"github.com/gogf/gf/v2/database/gdb"

	"gmcms.local/server/internal/app"
	"gmcms.local/server/internal/pkg/config"
)

// D-17: MariaDB answers SHOW GRANTS with one row per grant and the first row is
// always `GRANT USAGE ON *.*`. Every row has to be aggregated before the check.
func TestGrantTextCollectsEveryRow(t *testing.T) {
	column := "Grants for gm_app@127.0.0.1"
	rows := gdb.Result{
		gdb.Record{column: gvar.New("GRANT USAGE ON *.* TO `gm_app`@`127.0.0.1`")},
		gdb.Record{column: gvar.New("GRANT SELECT, INSERT, UPDATE, DELETE ON `gm_cms`.* TO `gm_app`@`127.0.0.1`")},
		gdb.Record{column: gvar.New("GRANT SELECT, INSERT, UPDATE, DELETE ON `gm_cms`.`sys_user` TO `gm_app`@`127.0.0.1`")},
		gdb.Record{column: gvar.New("GRANT PROXY ON ``@`` TO `gm_app`@`127.0.0.1`")},
	}
	all := grantText(rows)
	if !strings.Contains(all, "GRANT USAGE") || !strings.Contains(all, "SELECT") {
		t.Fatalf("必须汇总全部授权行，实际 %q", all)
	}
	if !grantsPermitDML(all) {
		t.Fatalf("多行授权应通过 DML 校验，实际 %q", all)
	}
	// The historical bug: only the first row (USAGE) was inspected.
	if grantsPermitDML(grantText(rows[:1])) {
		t.Fatal("仅首行 USAGE 不应被判为具备 DML 权限")
	}
}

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
