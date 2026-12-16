package config

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func writeTemp(t *testing.T, dir, name, body string) string {
	t.Helper()
	path := filepath.Join(dir, name)
	if err := os.WriteFile(path, []byte(body), 0o600); err != nil {
		t.Fatalf("write %s: %v", name, err)
	}
	return path
}

// N-01: a config without server.trustedProxies (RC1 style) must boot and keep
// the loopback defaults.
func TestLoadWithoutTrustedProxiesUsesLoopbackDefaults(t *testing.T) {
	path := writeTemp(t, t.TempDir(), "config.yaml", `
server:
  address: ":8080"
  env: dev
database:
  driver: sqlite
  name: "file:test.db"
`)
	cfg, err := Load(path)
	if err != nil {
		t.Fatalf("RC1 配置应能启动: %v", err)
	}
	if len(cfg.Server.TrustedProxies) != 2 {
		t.Fatalf("默认可信代理应为 2 项，实际 %v", cfg.Server.TrustedProxies)
	}
	for _, host := range []string{"127.0.0.1", "::1", "[::1]"} {
		if !cfg.ProxyTrusted(host) {
			t.Fatalf("默认应信任 %s", host)
		}
	}
	if cfg.ProxyTrusted("10.1.2.3") {
		t.Fatal("默认不应信任非本机地址")
	}
}

// A scalar "cidr,cidr" value must be split on commas instead of being parsed as
// one invalid CIDR.
func TestLoadCommaSeparatedTrustedProxies(t *testing.T) {
	path := writeTemp(t, t.TempDir(), "config.yaml", `
server:
  env: dev
  trustProxy: true
  trustedProxies: "10.0.0.0/8, 192.168.1.5"
database:
  driver: sqlite
  name: "file:test.db"
`)
	cfg, err := Load(path)
	if err != nil {
		t.Fatalf("逗号分隔的可信代理应能解析: %v", err)
	}
	if len(cfg.Server.TrustedProxies) != 2 {
		t.Fatalf("应拆分为 2 项: %v", cfg.Server.TrustedProxies)
	}
	if !cfg.ProxyTrusted("10.9.8.7") || !cfg.ProxyTrusted("192.168.1.5") {
		t.Fatalf("逗号分隔配置未生效: %v", cfg.Server.TrustedProxies)
	}
	if cfg.ProxyTrusted("172.16.0.1") {
		t.Fatal("不应信任未声明网段")
	}
}

// An explicitly empty list disables proxy trust instead of failing startup.
func TestLoadEmptyTrustedProxies(t *testing.T) {
	path := writeTemp(t, t.TempDir(), "config.yaml", `
server:
  env: dev
  trustedProxies: ""
database:
  driver: sqlite
  name: "file:test.db"
`)
	cfg, err := Load(path)
	if err != nil {
		t.Fatalf("空可信代理应能启动: %v", err)
	}
	if len(cfg.Server.TrustedProxies) != 0 || cfg.ProxyTrusted("127.0.0.1") {
		t.Fatalf("空配置应关闭代理信任: %v", cfg.Server.TrustedProxies)
	}
}

func TestLoadRejectsInvalidProxyCIDR(t *testing.T) {
	path := writeTemp(t, t.TempDir(), "config.yaml", `
server:
  env: dev
  trustedProxies: "not-a-cidr"
database:
  driver: sqlite
  name: "file:test.db"
`)
	if _, err := Load(path); err == nil || !strings.Contains(err.Error(), "trustedProxies") {
		t.Fatalf("非法 CIDR 应报错并指出配置键，实际 %v", err)
	}
}

// The shipped template must always be loadable by the released binary.
func TestShippedConfigTemplateLoads(t *testing.T) {
	cfg, err := Load("../../../manifest/config/config.yaml")
	if err != nil {
		t.Fatalf("模板配置应能加载: %v", err)
	}
	if len(cfg.Server.TrustedProxies) != 2 {
		t.Fatalf("模板可信代理应为 2 项: %v", cfg.Server.TrustedProxies)
	}
}

// RC1 upgrade: keys added later are appended to the installed config while the
// operator's existing values stay untouched.
func TestMergeMissingConfigKeepsExistingValues(t *testing.T) {
	template := []byte(`
server:
  address: ":8080"
  trustProxy: false
  # 仅当直连对端命中可信代理时采信转发头
  trustedProxies:
    - "127.0.0.1/32"
    - "::1/128"
storage:
  scanCommand: ""
database:
  driver: mysql
`)
	target := []byte(`
server:
  address: "0.0.0.0:8080"
  env: prod
database:
  driver: mysql
  host: "10.0.0.9"
`)
	merged, added, err := MergeMissingConfig(template, target)
	if err != nil {
		t.Fatalf("merge: %v", err)
	}
	if len(added) == 0 {
		t.Fatal("应报告新增配置项")
	}
	joined := strings.Join(added, ",")
	for _, want := range []string{"server.trustProxy", "server.trustedProxies", "storage"} {
		if !strings.Contains(joined, want) {
			t.Fatalf("缺少新增配置项 %s: %v", want, added)
		}
	}
	text := string(merged)
	if !strings.Contains(text, "0.0.0.0:8080") || !strings.Contains(text, "10.0.0.9") {
		t.Fatalf("既有值被覆盖:\n%s", text)
	}
	if !strings.Contains(text, "127.0.0.1/32") || !strings.Contains(text, "可信代理") {
		t.Fatalf("新增段落的取值或注释缺失:\n%s", text)
	}

	path := writeTemp(t, t.TempDir(), "config.yaml", text)
	cfg, err := Load(path)
	if err != nil {
		t.Fatalf("合并后配置应能启动: %v", err)
	}
	if !cfg.ProxyTrusted("127.0.0.1") {
		t.Fatal("合并后的可信代理未生效")
	}

	// Idempotent: a second run adds nothing.
	again, addedAgain, err := MergeMissingConfig(template, merged)
	if err != nil {
		t.Fatalf("merge again: %v", err)
	}
	if len(addedAgain) != 0 || string(again) != text {
		t.Fatalf("重复合并应无变化: %v", addedAgain)
	}
}

func TestMergeMissingConfigFromEmptyTarget(t *testing.T) {
	template, err := os.ReadFile("../../../manifest/config/config.yaml")
	if err != nil {
		t.Fatalf("read template: %v", err)
	}
	merged, added, err := MergeMissingConfig(template, nil)
	if err != nil {
		t.Fatalf("merge empty: %v", err)
	}
	if len(added) == 0 {
		t.Fatal("空配置应补齐全部顶层键")
	}
	path := writeTemp(t, t.TempDir(), "config.yaml", string(merged))
	if _, err := Load(path); err != nil {
		t.Fatalf("补齐后的空配置应能启动: %v", err)
	}
}

func TestRenderMergedConfigMissingTarget(t *testing.T) {
	dir := t.TempDir()
	out, added, err := RenderMergedConfig("../../../manifest/config/config.yaml", filepath.Join(dir, "absent.yaml"))
	if err != nil || len(out) == 0 || len(added) == 0 {
		t.Fatalf("缺失配置应生成完整模板: %v %d %d", err, len(out), len(added))
	}
}
