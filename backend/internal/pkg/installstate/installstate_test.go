package installstate

import (
	"net"
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestTokenLifecycle(t *testing.T) {
	dir := t.TempDir()
	s := New(dir, time.Minute, false)
	token, expires, err := s.LoadOrCreateToken()
	if err != nil {
		t.Fatalf("生成令牌: %v", err)
	}
	if token == "" || !expires.After(time.Now()) {
		t.Fatal("令牌或有效期异常")
	}
	if err := s.VerifyToken(token); err != nil {
		t.Fatalf("令牌应校验通过: %v", err)
	}
	if err := s.VerifyToken("other"); err == nil {
		t.Fatal("错误令牌应被拒绝")
	}
	info, err := os.Stat(filepath.Join(dir, "install.token"))
	if err != nil {
		t.Fatalf("令牌文件: %v", err)
	}
	if info.Mode().Perm() != 0o600 {
		t.Fatalf("令牌文件权限应为 0600，实际 %o", info.Mode().Perm())
	}
	s.InvalidateToken()
	if err := s.VerifyToken(token); err == nil {
		t.Fatal("失效后令牌应被拒绝")
	}
}

func TestLockAndRuntime(t *testing.T) {
	dir := t.TempDir()
	s := New(dir, time.Minute, false)
	if s.Installed() {
		t.Fatal("初始状态不应为已安装")
	}
	if err := s.WriteLock("id-1", "1.0.0-M1"); err != nil {
		t.Fatalf("写入安装锁: %v", err)
	}
	if !s.Installed() {
		t.Fatal("写入安装锁后应为已安装")
	}
	rt := Runtime{DSN: "user:pass@tcp(127.0.0.1:3306)/db", InstallID: "id-1", Version: "1.0.0-M1", InstalledAt: time.Now()}
	if err := s.SaveRuntime(rt); err != nil {
		t.Fatalf("保存运行配置: %v", err)
	}
	loaded, err := s.LoadRuntime()
	if err != nil || loaded == nil || loaded.InstallID != "id-1" {
		t.Fatalf("运行配置回读失败: %v %+v", err, loaded)
	}
	info, _ := os.Stat(filepath.Join(dir, "install.json"))
	if info.Mode().Perm() != 0o600 {
		t.Fatalf("install.json 权限应为 0600，实际 %o", info.Mode().Perm())
	}
}

// A runtime file copied with a loose umask must be repaired on load instead of
// being trusted with group/world readable database credentials.
func TestLoadRuntimeRepairsPermissions(t *testing.T) {
	dir := t.TempDir()
	s := New(dir, time.Minute, false)
	path := filepath.Join(dir, "install.json")
	if err := os.WriteFile(path, []byte(`{"installId":"id-2"}`), 0o644); err != nil {
		t.Fatalf("写入 install.json: %v", err)
	}
	if err := os.Chmod(path, 0o644); err != nil {
		t.Fatalf("放宽权限: %v", err)
	}
	loaded, err := s.LoadRuntime()
	if err != nil || loaded == nil || loaded.InstallID != "id-2" {
		t.Fatalf("回读失败: %v %+v", err, loaded)
	}
	info, err := os.Stat(path)
	if err != nil {
		t.Fatalf("stat: %v", err)
	}
	if info.Mode().Perm() != 0o600 {
		t.Fatalf("install.json 加载后权限必须收敛为 0600，实际 %o", info.Mode().Perm())
	}
}

func TestAllowedRemote(t *testing.T) {
	s := New(t.TempDir(), time.Minute, false)
	if !s.AllowedRemote("127.0.0.1:5000") {
		t.Fatal("回环地址应允许安装")
	}
	if !s.AllowedRemote("192.168.1.10:5000") {
		t.Fatal("私网地址应允许安装")
	}
	if s.AllowedRemote("8.8.8.8:5000") {
		t.Fatal("公网地址默认应拒绝安装")
	}
	open := New(t.TempDir(), time.Minute, true)
	if !open.AllowedRemote("8.8.8.8:5000") {
		t.Fatal("显式允许公网时应放行")
	}
}

func TestIsPrivateOrLoopback(t *testing.T) {
	cases := map[string]bool{
		"127.0.0.1": true, "10.1.2.3": true, "172.16.0.9": true, "192.168.0.2": true,
		"100.64.0.1": true, "::1": true, "fd00::1": true, "8.8.8.8": false,
	}
	for raw, want := range cases {
		if got := IsPrivateOrLoopback(net.ParseIP(raw)); got != want {
			t.Errorf("%s 期望 %v，实际 %v", raw, want, got)
		}
	}
}
