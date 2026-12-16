package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"gmcms.local/server/internal/pkg/config"
)

func TestDemoSeedAllowedUsesCanonicalProdEnv(t *testing.T) {
	prod := &config.Config{Server: config.ServerConfig{Env: "prod"}}
	if err := demoSeedAllowed(prod, false); err == nil {
		t.Fatal("生产环境（env=prod）必须默认禁止写入演示账号")
	}
	if err := demoSeedAllowed(prod, true); err != nil {
		t.Fatalf("显式 -force 应放行: %v", err)
	}
	for _, env := range []string{"dev", "test"} {
		cfg := &config.Config{Server: config.ServerConfig{Env: env}}
		if err := demoSeedAllowed(cfg, false); err != nil {
			t.Fatalf("%s 环境应允许演示账号: %v", env, err)
		}
	}
}

func TestCLIRotationDisabledInProduction(t *testing.T) {
	prod := &config.Config{Server: config.ServerConfig{Env: "prod"}}
	if err := cliRotationAllowed(prod); err == nil {
		t.Fatal("生产环境必须禁止 CLI 直接轮换密钥")
	}
	test := &config.Config{Server: config.ServerConfig{Env: "test"}}
	if err := cliRotationAllowed(test); err != nil {
		t.Fatalf("非生产环境应允许 CLI 轮换: %v", err)
	}
}

// N-01: upgrade.sh merges the shipped template into an RC1 config.yaml, which
// previously made the new binary exit at startup.
func TestConfigMigrateMakesRC1ConfigBootable(t *testing.T) {
	dir := t.TempDir()
	target := filepath.Join(dir, "config.yaml")
	rc1 := `server:
  address: ":18080"
  env: dev
database:
  driver: sqlite
  name: "file:rc1.db"
`
	if err := os.WriteFile(target, []byte(rc1), 0o640); err != nil {
		t.Fatalf("write rc1 config: %v", err)
	}
	if _, err := config.Load(target); err != nil {
		t.Fatalf("RC1 配置本身应能加载: %v", err)
	}
	if err := run([]string{"config-migrate", "--path", target, "--template", "../../manifest/config/config.yaml"}); err != nil {
		t.Fatalf("config-migrate 失败: %v", err)
	}
	merged, err := os.ReadFile(target)
	if err != nil {
		t.Fatalf("read merged: %v", err)
	}
	if !strings.Contains(string(merged), "trustedProxies") {
		t.Fatalf("合并后缺少 server.trustedProxies:\n%s", merged)
	}
	info, err := os.Stat(target)
	if err != nil {
		t.Fatalf("stat: %v", err)
	}
	if info.Mode().Perm() != 0o600 {
		t.Fatalf("配置权限应收敛为 0600，实际 %o", info.Mode().Perm())
	}
	cfg, err := config.Load(target)
	if err != nil {
		t.Fatalf("合并后的配置应能启动: %v", err)
	}
	if cfg.Server.Address != ":18080" || !cfg.ProxyTrusted("127.0.0.1") {
		t.Fatalf("合并后既有值或默认代理异常: %q %v", cfg.Server.Address, cfg.Server.TrustedProxies)
	}
	// Running it again is a no-op.
	if err := run([]string{"config-migrate", "--path", target, "--template", "../../manifest/config/config.yaml"}); err != nil {
		t.Fatalf("重复合并应成功: %v", err)
	}
}
