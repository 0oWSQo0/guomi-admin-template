// Package integration contains end-to-end HTTP tests against a real MariaDB
// 11.4 instance. Set GM_TEST_DSN to a disposable database whose name contains
// "test"; the suite is skipped otherwise.
package integration_test

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/go-sql-driver/mysql"

	"gmcms.local/server/internal/app"
	"gmcms.local/server/internal/logic"
	"gmcms.local/server/internal/pkg/config"
	"gmcms.local/server/internal/pkg/cryptosvc"
	"gmcms.local/server/internal/router"
)

type harness struct {
	t      *testing.T
	base   string
	env    *app.Env
	client *http.Client
}

type envelope struct {
	Code    string          `json:"code"`
	Message string          `json:"message"`
	Data    json.RawMessage `json:"data"`
	Details json.RawMessage `json:"details"`
}

func newHarness(t *testing.T) *harness {
	t.Helper()
	dsn := os.Getenv("GM_TEST_DSN")
	if dsn == "" {
		t.Skip("GM_TEST_DSN 未设置，跳过集成测试")
	}
	parsed, err := mysql.ParseDSN(dsn)
	if err != nil {
		t.Fatalf("解析 GM_TEST_DSN 失败: %v", err)
	}
	if !strings.Contains(parsed.DBName, "test") {
		t.Fatalf("测试库名必须包含 test，当前为 %q", parsed.DBName)
	}
	dir := t.TempDir()
	cfg := &config.Config{
		Server: config.ServerConfig{Env: "test", Address: ":0"},
		Database: config.DatabaseConfig{
			Host: parsed.Addr, Port: "3306", Name: parsed.DBName, User: parsed.User, Pass: parsed.Passwd, Charset: "utf8mb4",
		},
		Crypto:  config.CryptoConfig{Provider: "soft", KeyDir: dir + "/keys", PasswordIter: 10000},
		Install: config.InstallConfig{DataDir: dir, TokenTTLMinutes: 30},
		Security: config.SecurityConfig{
			SessionIdleMinutes: 30, SessionAbsoluteHours: 8, MaxConcurrentSessions: 3,
			LoginFailureLimit: 5, LoginLockMinutes: 30, PasswordMinLength: 8, PasswordExpireDays: 90,
			PasswordHistory: 5, AllowPlaintextPassword: true, AuditExportMaxRows: 1000,
		},
		Audit: config.AuditConfig{BatchSize: 10},
		Log:   config.LogConfig{Level: "error"},
	}
	crypto, err := cryptosvc.New(cfg.Crypto, cfg.Server.Env)
	if err != nil {
		t.Fatalf("初始化密码服务: %v", err)
	}
	env, err := app.New(cfg, crypto)
	if err != nil {
		t.Fatalf("初始化容器: %v", err)
	}
	// Clean the disposable database.
	db, err := app.OpenDatabase(dsn, false)
	if err != nil {
		t.Fatalf("连接测试库: %v", err)
	}
	rows, err := db.GetAll(context.Background(), "SELECT table_name AS t FROM information_schema.tables WHERE table_schema = ?", parsed.DBName)
	if err != nil {
		t.Fatalf("读取表清单: %v", err)
	}
	for _, row := range rows {
		if _, err := db.Exec(context.Background(), "DROP TABLE IF EXISTS `"+row["t"].String()+"`"); err != nil {
			t.Fatalf("清理表 %s: %v", row["t"].String(), err)
		}
	}
	_ = db.Close(context.Background())

	srv := httptest.NewServer(router.New(env, logic.New(env)).Handler())
	t.Cleanup(srv.Close)
	return &harness{t: t, base: srv.URL, env: env, client: srv.Client()}
}

func (h *harness) call(method, path, token string, body any) (int, envelope) {
	h.t.Helper()
	var reader io.Reader
	if body != nil {
		raw, err := json.Marshal(body)
		if err != nil {
			h.t.Fatalf("编码请求: %v", err)
		}
		reader = bytes.NewReader(raw)
	}
	req, err := http.NewRequest(method, h.base+path, reader)
	if err != nil {
		h.t.Fatalf("构造请求: %v", err)
	}
	req.Header.Set("Content-Type", "application/json")
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	resp, err := h.client.Do(req)
	if err != nil {
		h.t.Fatalf("请求 %s %s: %v", method, path, err)
	}
	defer resp.Body.Close()
	raw, _ := io.ReadAll(resp.Body)
	var env envelope
	_ = json.Unmarshal(raw, &env)
	if env.Code == "" && resp.StatusCode != http.StatusOK {
		h.t.Fatalf("%s %s 返回非包络响应 %d: %s", method, path, resp.StatusCode, string(raw))
	}
	return resp.StatusCode, env
}

func (h *harness) must(method, path, token string, body any, want int) envelope {
	h.t.Helper()
	status, env := h.call(method, path, token, body)
	if status != want {
		h.t.Fatalf("%s %s 期望 HTTP %d，实际 %d: %s %s", method, path, want, status, env.Code, env.Message)
	}
	return env
}

func decode[T any](t *testing.T, raw json.RawMessage) T {
	t.Helper()
	var out T
	if err := json.Unmarshal(raw, &out); err != nil {
		t.Fatalf("解析响应: %v (%s)", err, string(raw))
	}
	return out
}

type loginData struct {
	Token              string `json:"token"`
	MustChangePassword bool   `json:"mustChangePassword"`
	BootstrapRequired  bool   `json:"bootstrapRequired"`
	User               struct {
		ID          int64 `json:"id"`
		Permissions []string
	} `json:"user"`
}

type roleItem struct {
	ID   int64  `json:"id"`
	Code string `json:"code"`
}

type userItem struct {
	ID       int64  `json:"id"`
	Username string `json:"username"`
}

type sessionPage struct {
	Items []struct {
		ID      int64 `json:"id"`
		Current bool  `json:"current"`
	}
}

func (h *harness) login(username, password string) loginData {
	h.t.Helper()
	env := h.must("POST", "/api/v1/auth/login", "", map[string]string{"username": username, "password": password}, http.StatusOK)
	return decode[loginData](h.t, env.Data)
}

// TestM1EndToEnd walks the M1 acceptance path: install wizard, admin login,
// three-member separation, RBAC, lockout, idle timeout and audit chain.
func TestM1EndToEnd(t *testing.T) {
	h := newHarness(t)

	// 1. Install status and token.
	status := h.must("GET", "/install/status", "", nil, http.StatusOK)
	if decode[map[string]any](t, status.Data)["installed"] != false {
		t.Fatal("新库应处于未安装状态")
	}
	token, _, err := h.env.State.LoadOrCreateToken()
	if err != nil {
		t.Fatalf("读取安装令牌: %v", err)
	}
	bad := h.must("POST", "/install/token/verify", "", map[string]string{"token": "wrong"}, http.StatusForbidden)
	if bad.Code != "INSTALL_TOKEN_INVALID" {
		t.Fatalf("错误令牌应被拒绝，实际 %s", bad.Code)
	}
	h.must("POST", "/install/token/verify", "", map[string]string{"token": token}, http.StatusOK)

	parsed, _ := mysql.ParseDSN(os.Getenv("GM_TEST_DSN"))
	host := parsed.Addr
	port := 3306
	if i := strings.LastIndex(host, ":"); i > 0 {
		fmt.Sscanf(host[i+1:], "%d", &port)
		host = host[:i]
	}
	dbBody := map[string]any{
		"token": token,
		"db": map[string]any{
			"host": host, "port": port, "name": parsed.DBName, "user": parsed.User,
			"password": parsed.Passwd, "charset": "utf8mb4",
		},
	}
	h.must("POST", "/install/test-db", "", dbBody, http.StatusOK)

	adminPassword := "Gm#Init2026Adm"
	runBody := map[string]any{
		"token": token,
		"db":    dbBody["db"],
		"admin": map[string]any{
			"username": "admin", "displayName": "初始管理员", "password": adminPassword,
		},
	}
	h.must("POST", "/install/run", "", runBody, http.StatusCreated)
	if !h.env.Installed() {
		t.Fatal("安装完成后应处于已安装状态")
	}
	// Baseline reload must not weaken deployment-level transport policy.
	if err := logic.New(h.env).LoadBaseline(context.Background()); err != nil {
		t.Fatalf("加载基线: %v", err)
	}
	if !h.env.Cfg.Security.AllowPlaintextPassword {
		t.Fatal("数据库基线不得覆盖部署层允许明文口令的显式配置")
	}
	// Reinstall must be refused.
	closed := h.must("POST", "/install/run", "", runBody, http.StatusGone)
	if closed.Code != "INSTALL_CLOSED" {
		t.Fatalf("重复安装应返回 INSTALL_CLOSED，实际 %s", closed.Code)
	}
	// A fresh login is required. D-01: the wizard-created administrator must
	// rotate the initial password before any business API is usable.
	admin := h.login("admin", adminPassword)
	if !admin.BootstrapRequired {
		t.Fatal("初始超级管理员应要求完成三员配置")
	}
	if !admin.MustChangePassword {
		t.Fatal("安装向导创建的初始管理员必须强制改密")
	}
	blockedInstall := h.must("GET", "/api/v1/users", admin.Token, nil, http.StatusForbidden)
	if blockedInstall.Code != "PASSWORD_CHANGE_REQUIRED" {
		t.Fatalf("未改密前业务接口必须被拦截，实际 %s", blockedInstall.Code)
	}

	// 1.1 SM2 transport encryption is accepted for the same account.
	cipherText, err := h.env.Crypto.SM2EncryptTransport([]byte(adminPassword))
	if err != nil {
		t.Fatalf("SM2 加密: %v", err)
	}
	h.must("POST", "/api/v1/auth/login", "", map[string]string{"username": "admin", "passwordCipher": cipherText}, http.StatusOK)
	h.must("POST", "/api/v1/auth/password/change", admin.Token, map[string]string{
		"oldPassword": adminPassword, "newPassword": "Gm#Init2027Adm",
	}, http.StatusOK)
	adminPassword = "Gm#Init2027Adm"
	adminToken := admin.Token

	// 2. Weak passwords are rejected.
	weak := h.must("POST", "/api/v1/users", adminToken, map[string]any{
		"username": "weakuser", "displayName": "弱口令", "password": "abcd1234",
	}, http.StatusBadRequest)
	if weak.Code != "PASSWORD_WEAK" {
		t.Fatalf("弱口令应被拒绝，实际 %s", weak.Code)
	}

	// 3. Roles catalog and built-in role ids.
	rolesEnv := h.must("GET", "/api/v1/roles", adminToken, nil, http.StatusOK)
	roles := decode[[]roleItem](t, rolesEnv.Data)
	roleID := map[string]int64{}
	for _, r := range roles {
		roleID[r.Code] = r.ID
	}
	for _, code := range []string{"sys_admin", "sec_admin", "aud_admin"} {
		if roleID[code] == 0 {
			t.Fatalf("缺少内置角色 %s", code)
		}
	}

	// 4. Bootstrap before creating the other two administrators must fail.
	sod := h.must("POST", "/api/v1/system/bootstrap/complete", adminToken, nil, http.StatusForbidden)
	if sod.Code != "SOD_VIOLATION" {
		t.Fatalf("未配置三员时应拒绝降权，实际 %s", sod.Code)
	}

	// 5. Three-member mutual exclusion on creation.
	sodCreate := h.must("POST", "/api/v1/users", adminToken, map[string]any{
		"username": "bothadmin", "displayName": "兼岗", "password": "Gm#Both2026X",
		"roleIds": []int64{roleID["sys_admin"], roleID["sec_admin"]},
	}, http.StatusForbidden)
	if sodCreate.Code != "SOD_VIOLATION" {
		t.Fatalf("三员兼岗应被拒绝，实际 %s", sodCreate.Code)
	}

	// 6. Create security and audit administrators.
	secEnv := h.must("POST", "/api/v1/users", adminToken, map[string]any{
		"username": "secadmin", "displayName": "安全管理员", "password": "Gm#Sec2026Role",
		"roleIds": []int64{roleID["sec_admin"]},
	}, http.StatusCreated)
	secUser := decode[userItem](t, secEnv.Data)
	audEnv := h.must("POST", "/api/v1/users", adminToken, map[string]any{
		"username": "audadmin", "displayName": "审计员", "password": "Gm#Aud2026Role",
		"roleIds": []int64{roleID["aud_admin"]},
	}, http.StatusCreated)
	audUser := decode[userItem](t, audEnv.Data)
	_ = secUser
	_ = audUser

	// 7. Complete bootstrap: admin is demoted to system administrator.
	h.must("POST", "/api/v1/system/bootstrap/complete", adminToken, nil, http.StatusOK)
	me := h.must("GET", "/api/v1/auth/me", adminToken, nil, http.StatusOK)
	profile := decode[struct {
		Roles []struct {
			Code string `json:"code"`
		} `json:"roles"`
	}](t, me.Data)
	demoted := false
	for _, r := range profile.Roles {
		if r.Code == "sys_admin" {
			demoted = true
		}
		if r.Code == "super_admin" {
			t.Fatal("降权后不应保留 super_admin")
		}
	}
	if !demoted {
		t.Fatal("降权后应为 sys_admin")
	}
	// System administrator must not read audit events.
	denied := h.must("GET", "/api/v1/audit/events", adminToken, nil, http.StatusForbidden)
	if denied.Code != "PERMISSION_DENIED" {
		t.Fatalf("系统管理员访问审计应被拒绝，实际 %s", denied.Code)
	}

	// 8. Security administrator: forced password change then authorization works.
	secLogin := h.login("secadmin", "Gm#Sec2026Role")
	if !secLogin.MustChangePassword {
		t.Fatal("管理员创建的用户首次登录必须改密")
	}
	blocked := h.must("GET", "/api/v1/users", secLogin.Token, nil, http.StatusForbidden)
	if blocked.Code != "PASSWORD_CHANGE_REQUIRED" {
		t.Fatalf("未改密前应限制访问，实际 %s", blocked.Code)
	}
	h.must("GET", "/api/v1/auth/me", secLogin.Token, nil, http.StatusOK)
	// Reuse is rejected.
	reused := h.must("POST", "/api/v1/auth/password/change", secLogin.Token, map[string]string{
		"oldPassword": "Gm#Sec2026Role", "newPassword": "Gm#Sec2026Role",
	}, http.StatusBadRequest)
	if reused.Code != "PASSWORD_REUSED" {
		t.Fatalf("重复口令应被拒绝，实际 %s", reused.Code)
	}
	h.must("POST", "/api/v1/auth/password/change", secLogin.Token, map[string]string{
		"oldPassword": "Gm#Sec2026Role", "newPassword": "Gm#Sec2027Next",
	}, http.StatusOK)
	// Old session still valid, new password required for next login.
	h.must("GET", "/api/v1/users", secLogin.Token, nil, http.StatusOK)
	// Security administrator cannot see audit events, and cannot get audit permission.
	secAudit := h.must("GET", "/api/v1/audit/events", secLogin.Token, nil, http.StatusForbidden)
	if secAudit.Code != "PERMISSION_DENIED" {
		t.Fatalf("安全管理员访问审计应被拒绝，实际 %s", secAudit.Code)
	}
	grantAudit := h.must("PUT", fmt.Sprintf("/api/v1/roles/%d/permissions", roleID["sec_admin"]), secLogin.Token,
		map[string]any{"permissions": []string{"auth:me", "system:role:grant", "audit:event:list"}}, http.StatusForbidden)
	if grantAudit.Code != "SOD_VIOLATION" {
		t.Fatalf("安全管理员授予自身审计权限应被拒绝，实际 %s", grantAudit.Code)
	}

	// 9. Audit administrator: password change, audit read, chain verify, export.
	audLogin := h.login("audadmin", "Gm#Aud2026Role")
	h.must("POST", "/api/v1/auth/password/change", audLogin.Token, map[string]string{
		"oldPassword": "Gm#Aud2026Role", "newPassword": "Gm#Aud2027Next",
	}, http.StatusOK)
	h.must("GET", "/api/v1/audit/events?pageSize=50", audLogin.Token, nil, http.StatusOK)
	verify := h.must("POST", "/api/v1/audit/verify", audLogin.Token, map[string]any{}, http.StatusOK)
	verifyResult := decode[struct {
		Valid   bool `json:"valid"`
		Checked int  `json:"checked"`
	}](t, verify.Data)
	if !verifyResult.Valid || verifyResult.Checked == 0 {
		t.Fatalf("审计链应校验通过: %+v", verifyResult)
	}
	exportReq, _ := http.NewRequest("GET", h.base+"/api/v1/audit/export", nil)
	exportReq.Header.Set("Authorization", "Bearer "+audLogin.Token)
	exportResp, err := h.client.Do(exportReq)
	if err != nil {
		t.Fatalf("导出审计: %v", err)
	}
	exportRaw, _ := io.ReadAll(exportResp.Body)
	exportResp.Body.Close()
	if exportResp.StatusCode != http.StatusOK || !strings.Contains(string(exportRaw), `"eventId"`) {
		t.Fatalf("审计导出应返回 JSONL，状态 %d", exportResp.StatusCode)
	}
	// Audit deletion is forbidden.
	del := h.must("DELETE", "/api/v1/audit/events/anything", audLogin.Token, nil, http.StatusMethodNotAllowed)
	if del.Code != "AUDIT_IMMUTABLE" {
		t.Fatalf("删除审计应返回 AUDIT_IMMUTABLE，实际 %s", del.Code)
	}
	// Audit administrator must not maintain users.
	audUsers := h.must("GET", "/api/v1/users", audLogin.Token, nil, http.StatusForbidden)
	if audUsers.Code != "PERMISSION_DENIED" {
		t.Fatalf("审计员访问用户应被拒绝，实际 %s", audUsers.Code)
	}

	// 10. Account lockout after five failures.
	lockUser := "locktest"
	h.must("POST", "/api/v1/users", adminToken, map[string]any{
		"username": lockUser, "displayName": "锁定测试", "password": "Gm#Lock2026Xy",
	}, http.StatusCreated)
	for i := 0; i < 5; i++ {
		status, _ := h.call("POST", "/api/v1/auth/login", "", map[string]string{"username": lockUser, "password": "Wrong#Pass1"})
		if status != http.StatusUnauthorized && status != http.StatusLocked {
			t.Fatalf("第 %d 次失败登录状态异常: %d", i+1, status)
		}
	}
	lockedStatus, lockedEnv := h.call("POST", "/api/v1/auth/login", "", map[string]string{"username": lockUser, "password": "Gm#Lock2026Xy"})
	if lockedStatus != http.StatusLocked || lockedEnv.Code != "ACCOUNT_LOCKED" {
		t.Fatalf("达到失败阈值后应锁定，实际 %d %s", lockedStatus, lockedEnv.Code)
	}

	// 10.1 Disabling an account takes effect immediately for existing sessions.
	disabledEnv := h.must("POST", "/api/v1/users", adminToken, map[string]any{
		"username": "disableme", "displayName": "离职测试", "password": "Gm#Leave2026X",
	}, http.StatusCreated)
	disabledUser := decode[userItem](t, disabledEnv.Data)
	disabledLogin := h.login("disableme", "Gm#Leave2026X")
	h.must("PUT", fmt.Sprintf("/api/v1/users/%d/status", disabledUser.ID), adminToken,
		map[string]string{"status": "disabled"}, http.StatusOK)
	gone := h.must("GET", "/api/v1/auth/me", disabledLogin.Token, nil, http.StatusUnauthorized)
	if gone.Code != "SESSION_EXPIRED" {
		t.Fatalf("停用后会话应立即失效，实际 %s", gone.Code)
	}

	// 11. Idle timeout: age the session beyond 30 minutes.
	admin2 := h.login("admin", adminPassword)
	hash := fmt.Sprintf("%x", h.env.Crypto.Hash([]byte(admin2.Token)))
	if _, err := h.env.DB().Exec(context.Background(),
		"UPDATE sys_session SET last_seen_at = ? WHERE token_hash = ?", time.Now().UTC().Add(-31*time.Minute), hash); err != nil {
		t.Fatalf("调整会话时间: %v", err)
	}
	idle := h.must("GET", "/api/v1/auth/me", admin2.Token, nil, http.StatusUnauthorized)
	if idle.Code != "SESSION_EXPIRED" {
		t.Fatalf("空闲超时应失效，实际 %s", idle.Code)
	}

	// 12. Concurrent session limit: the fourth login revokes the oldest.
	tokens := []string{}
	for i := 0; i < 4; i++ {
		tokens = append(tokens, h.login("admin", adminPassword).Token)
	}
	if status, _ := h.call("GET", "/api/v1/auth/me", tokens[0], nil); status != http.StatusUnauthorized {
		t.Fatalf("并发会话超限后最旧会话应失效，实际 %d", status)
	}
	// Force logout through the session administration API.
	sessions := decode[sessionPage](t, h.must("GET", "/api/v1/sessions?pageSize=50", tokens[3], nil, http.StatusOK).Data)
	var target int64
	for _, s := range sessions.Items {
		if !s.Current {
			target = s.ID
			break
		}
	}
	if target == 0 {
		t.Fatal("未找到可强制下线的会话")
	}
	h.must("DELETE", fmt.Sprintf("/api/v1/sessions/%d", target), tokens[3], nil, http.StatusOK)

	// 13. Audit chain tamper detection.
	var seq int64
	v, err := h.env.DB().GetValue(context.Background(), "SELECT MIN(seq) FROM sys_audit_event")
	if err != nil {
		t.Fatalf("读取审计序号: %v", err)
	}
	seq = v.Int64()
	if _, err := h.env.DB().Exec(context.Background(),
		"UPDATE sys_audit_event SET detail = '{\"tampered\":true}' WHERE seq = ?", seq); err != nil {
		t.Fatalf("篡改审计: %v", err)
	}
	tamper := h.must("POST", "/api/v1/audit/verify", audLogin.Token, map[string]any{}, http.StatusOK)
	tamperResult := decode[struct {
		Valid     bool  `json:"valid"`
		BrokenSeq int64 `json:"brokenSeq"`
	}](t, tamper.Data)
	if tamperResult.Valid || tamperResult.BrokenSeq != seq {
		t.Fatalf("篡改应被链路校验发现: %+v", tamperResult)
	}
}
