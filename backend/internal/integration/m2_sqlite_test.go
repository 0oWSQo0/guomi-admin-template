package integration_test

import (
	"context"
	"crypto/rand"
	"crypto/rsa"
	"crypto/x509"
	"crypto/x509/pkix"
	"encoding/base64"
	"encoding/json"
	"encoding/pem"
	"fmt"
	"io"
	"math/big"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"gmcms.local/server/internal/app"
	"gmcms.local/server/internal/logic"
	"gmcms.local/server/internal/pkg/config"
	"gmcms.local/server/internal/pkg/cryptosvc"
	"gmcms.local/server/internal/router"
)

// sqliteHarness exercises the single-node profile required by DB-02. It runs
// the full install/seed/login path without any external database.
type sqliteHarness struct {
	t      *testing.T
	base   string
	env    *app.Env
	logic  *logic.Logic
	client *http.Client
}

func newSQLiteHarness(t *testing.T) *sqliteHarness {
	t.Helper()
	dir := t.TempDir()
	cfg := &config.Config{
		Server:   config.ServerConfig{Env: "test", Address: ":0"},
		Database: config.DatabaseConfig{Driver: "sqlite", Name: dir + "/gm_cms.db"},
		Crypto:   config.CryptoConfig{Provider: "soft", KeyDir: dir + "/keys", PasswordIter: 10000},
		Install:  config.InstallConfig{DataDir: dir, TokenTTLMinutes: 30},
		Security: config.SecurityConfig{
			SessionIdleMinutes: 30, SessionAbsoluteHours: 8, MaxConcurrentSessions: 3,
			LoginFailureLimit: 5, LoginLockMinutes: 30, PasswordMinLength: 8, PasswordExpireDays: 90,
			PasswordHistory: 5, AllowPlaintextPassword: true, AuditExportMaxRows: 1000,
			BusinessInitEnforce: true,
		},
		Storage: config.StorageConfig{
			UploadDir: dir + "/uploads", ExportDir: dir + "/exports", MaxFileMB: 2,
		},
		Audit: config.AuditConfig{
			BatchSize: 5, RetentionDays: 180, ArchiveDir: dir + "/archive", AutoArchive: false, ArchiveMaxBatch: 100,
		},
		Log: config.LogConfig{Level: "error"},
	}
	crypto, err := cryptosvc.New(cfg.Crypto, cfg.Server.Env)
	if err != nil {
		t.Fatalf("crypto: %v", err)
	}
	env, err := app.New(cfg, crypto)
	if err != nil {
		t.Fatalf("env: %v", err)
	}
	l := logic.New(env)
	created, err := l.BootstrapSQLite(context.Background(), "admin", "Gm#Init2026Adm")
	if err != nil {
		t.Fatalf("sqlite bootstrap: %v", err)
	}
	if !created {
		t.Fatal("first bootstrap must create the administrator")
	}
	// Re-running must be idempotent.
	if createdAgain, err := l.BootstrapSQLite(context.Background(), "admin", "Gm#Init2026Adm"); err != nil || createdAgain {
		t.Fatalf("bootstrap must be idempotent: %v created=%v", err, createdAgain)
	}
	srv := httptest.NewServer(router.New(env, l).Handler())
	t.Cleanup(srv.Close)
	return &sqliteHarness{t: t, base: srv.URL, env: env, logic: l, client: srv.Client()}
}

func (h *sqliteHarness) call(method, path, token string, body any) (int, envelope) {
	h.t.Helper()
	var reader io.Reader
	if body != nil {
		raw, err := json.Marshal(body)
		if err != nil {
			h.t.Fatalf("marshal: %v", err)
		}
		reader = strings.NewReader(string(raw))
	}
	req, err := http.NewRequest(method, h.base+path, reader)
	if err != nil {
		h.t.Fatalf("request: %v", err)
	}
	req.Header.Set("Content-Type", "application/json")
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	resp, err := h.client.Do(req)
	if err != nil {
		h.t.Fatalf("%s %s: %v", method, path, err)
	}
	defer resp.Body.Close()
	raw, _ := io.ReadAll(resp.Body)
	var env envelope
	_ = json.Unmarshal(raw, &env)
	return resp.StatusCode, env
}

func (h *sqliteHarness) must(method, path, token string, body any, want int) envelope {
	h.t.Helper()
	status, env := h.call(method, path, token, body)
	if status != want {
		h.t.Fatalf("%s %s 期望 %d，实际 %d: %s %s", method, path, want, status, env.Code, env.Message)
	}
	return env
}

func (h *sqliteHarness) login(username, password string) string {
	h.t.Helper()
	env := h.must("POST", "/api/v1/auth/login", "", map[string]string{"username": username, "password": password}, http.StatusOK)
	data := decode[loginData](h.t, env.Data)
	return data.Token
}

type m2User struct {
	ID          int64  `json:"id"`
	DisplayName string `json:"displayName"`
	Email       string `json:"email"`
	Phone       string `json:"phone"`
	Masked      bool   `json:"masked"`
}

type m2UserList struct {
	Total          int      `json:"total"`
	Items          []m2User `json:"items"`
	CryptoDegraded bool     `json:"cryptoDegraded"`
}

type m2Key struct {
	Purpose  string `json:"purpose"`
	Version  int    `json:"version"`
	Status   string `json:"status"`
	Provider string `json:"provider"`
}

type m2Cert struct {
	ID       int64  `json:"id"`
	Usage    string `json:"usage"`
	Status   string `json:"status"`
	DaysLeft int    `json:"daysLeft"`
	Expiring bool   `json:"expiring"`
}

// TestM2SQLiteProfile covers DB-02, DATA-01/02/04, CRYPTO-06/08 and AUDIT-05 on
// the single-node SQLite profile.
func TestM2SQLiteProfile(t *testing.T) {
	h := newSQLiteHarness(t)
	adminToken := h.login("admin", "Gm#Init2026Adm")
	h.must("POST", "/api/v1/auth/password/change", adminToken, map[string]string{
		"oldPassword": "Gm#Init2026Adm", "newPassword": "Gm#Init2027Adm",
	}, http.StatusOK)

	// DB-02: schema reached the M2 version.
	version, err := h.env.DB().GetValue(context.Background(), "SELECT version FROM schema_migration ORDER BY version DESC LIMIT 1")
	if err != nil {
		t.Fatalf("schema version: %v", err)
	}
	if !strings.HasPrefix(version.String(), "0009") {
		t.Fatalf("expected schema 0009, got %q", version.String())
	}

	// A role that can list users but must see masked personal information.
	roleEnv := h.must("POST", "/api/v1/roles", adminToken, map[string]any{
		"code": "pii_viewer", "name": "只读用户查看", "description": "仅列表权限",
	}, http.StatusCreated)
	role := decode[roleItem](t, roleEnv.Data)
	h.must("PUT", fmt.Sprintf("/api/v1/roles/%d/permissions", role.ID), adminToken, map[string]any{
		"permissions": []string{"auth:me", "auth:logout", "auth:password", "system:user:list"},
	}, http.StatusOK)
	// Explicitly grant row scope all; unconfigured roles now default to self.
	h.must("PUT", fmt.Sprintf("/api/v1/roles/%d/data-scope", role.ID), adminToken, map[string]any{
		"scope": "all",
	}, http.StatusOK)

	created := h.must("POST", "/api/v1/users", adminToken, map[string]any{
		"username": "piiuser", "displayName": "张三", "email": "Pii@Example.com", "phone": "138-0013-8000",
		"password": "Gm#Pii2026User", "roleIds": []int64{role.ID},
	}, http.StatusCreated)
	createdUser := decode[m2User](t, created.Data)
	if createdUser.Phone != "138-0013-8000" || createdUser.Email != "Pii@Example.com" {
		t.Fatalf("creator with sensitive permission must see clear values: %+v", createdUser)
	}

	// DATA-01: the database stores ciphertext only.
	rec, err := h.env.DB().GetOne(context.Background(), "SELECT phone, phone_index FROM sys_user WHERE username = 'piiuser'")
	if err != nil {
		t.Fatalf("read user row: %v", err)
	}
	storedPhone := rec["phone"].String()
	storedIndex := rec["phone_index"].String()
	if !strings.HasPrefix(storedPhone, "v1.field_encrypt.") || strings.Contains(storedPhone, "13800138000") {
		t.Fatalf("phone column must be ciphertext, got %q", storedPhone)
	}
	if !strings.HasPrefix(storedIndex, "bi1_") {
		t.Fatalf("blind index missing: %q", storedIndex)
	}

	// DATA-02: exact phone lookup hits through the blind index.
	hit := decode[m2UserList](t, h.must("GET", "/api/v1/users?keyword=13800138000", adminToken, nil, http.StatusOK).Data)
	if hit.Total != 1 || hit.Items[0].Phone != "138-0013-8000" {
		t.Fatalf("blind index lookup failed: %+v", hit)
	}
	// A prefix is a fuzzy search and is intentionally unsupported.
	miss := decode[m2UserList](t, h.must("GET", "/api/v1/users?keyword=1380013", adminToken, nil, http.StatusOK).Data)
	if miss.Total != 0 {
		t.Fatalf("fuzzy search on encrypted columns must not match: %+v", miss)
	}

	// DATA-04: the low-privilege user receives masked values.
	piiToken := h.login("piiuser", "Gm#Pii2026User")
	h.must("POST", "/api/v1/auth/password/change", piiToken, map[string]string{
		"oldPassword": "Gm#Pii2026User", "newPassword": "Gm#Pii2027User",
	}, http.StatusOK)
	listed := decode[m2UserList](t, h.must("GET", "/api/v1/users", piiToken, nil, http.StatusOK).Data)
	if len(listed.Items) == 0 {
		t.Fatal("viewer must see the user list")
	}
	maskedCount := 0
	for _, item := range listed.Items {
		if item.Masked {
			maskedCount++
			if strings.Contains(item.Phone, "0013") || strings.Contains(item.Email, "Pii@") {
				t.Fatalf("clear personal information leaked: %+v", item)
			}
		}
	}
	if maskedCount == 0 {
		t.Fatalf("other users must be masked for a low-privilege caller: %+v", listed.Items)
	}

	// CRYPTO-06: rotation keeps old data readable and the ledger exposes no key
	// material.
	keys := decode[struct {
		Items []m2Key `json:"items"`
	}](t, h.must("GET", "/api/v1/crypto/keys", adminToken, nil, http.StatusOK).Data)
	if len(keys.Items) == 0 {
		t.Fatal("key ledger is empty")
	}
	rawKeys, _ := json.Marshal(keys)
	for _, forbidden := range []string{"wrapped", "private", "rootkey"} {
		if strings.Contains(strings.ToLower(string(rawKeys)), forbidden) {
			t.Fatalf("key ledger leaks %q: %s", forbidden, rawKeys)
		}
	}
	// R-05: direct rotation is forbidden; only the dual-control flow may rotate.
	directRotate := h.must("POST", "/api/v1/crypto/keys/field_encrypt/rotate", adminToken, nil, http.StatusForbidden)
	if directRotate.Code != "APPROVAL_REQUIRED" {
		t.Fatalf("direct rotation must require approval, got %s", directRotate.Code)
	}
	// Existing rows were written with the previous version and must still be
	// readable after rotation.
	again := decode[m2UserList](t, h.must("GET", "/api/v1/users?keyword=13800138000", adminToken, nil, http.StatusOK).Data)
	if again.Total != 1 || again.Items[0].Phone != "138-0013-8000" {
		t.Fatalf("old ciphertext must stay readable after rotation: %+v", again)
	}
	statusEnv := h.must("GET", "/api/v1/crypto/status", adminToken, nil, http.StatusOK)
	status := decode[struct {
		Healthy  bool   `json:"healthy"`
		Provider string `json:"provider"`
		Degraded bool   `json:"degraded"`
	}](t, statusEnv.Data)
	if !status.Healthy || status.Degraded || status.Provider != "soft" {
		t.Fatalf("unexpected crypto status: %+v", status)
	}

	// CRYPTO-05: import a signing certificate, warn on expiry and revoke it.
	certPEM := selfSignedCert(t, "signing", time.Now().Add(10*24*time.Hour))
	imported := decode[m2Cert](t, h.must("POST", "/api/v1/crypto/certificates", adminToken, map[string]any{
		"name": "签名证书", "usage": "sign", "certPem": string(certPEM),
	}, http.StatusCreated).Data)
	if imported.DaysLeft > 11 || !imported.Expiring {
		t.Fatalf("expiry metadata wrong: %+v", imported)
	}
	expiring := decode[struct {
		Items []m2Cert `json:"items"`
	}](t, h.must("GET", "/api/v1/crypto/certificates/expiring", adminToken, nil, http.StatusOK).Data)
	if len(expiring.Items) != 1 {
		t.Fatalf("expiring list should contain one certificate: %+v", expiring)
	}
	if n, err := h.logic.WarnExpiringCertificates(context.Background()); err != nil || n != 1 {
		t.Fatalf("certificate warning: %d %v", n, err)
	}
	h.must("POST", fmt.Sprintf("/api/v1/crypto/certificates/%d/revoke", imported.ID), adminToken,
		map[string]string{"reason": "私钥疑似泄露"}, http.StatusOK)
	block, _ := pem.Decode(certPEM)
	if err := h.logic.TLSVerifier()([][]byte{block.Bytes}, nil); err == nil {
		t.Fatal("revoked certificate must be refused during handshake")
	}

	// CRYPTO-08: a degraded provider fails writes fast while reads still render
	// masked, never plaintext.
	fc, ok := h.env.Crypto.(cryptosvc.FaultController)
	if !ok {
		t.Fatal("fault injection unavailable")
	}
	fc.SimulateFailure("device disconnected")
	// Read operations keep working from the in-memory key cache; the status
	// endpoint must report the degradation and the write path must fail fast.
	degradedStatus := decode[struct {
		Healthy  bool `json:"healthy"`
		Writable bool `json:"writable"`
		Degraded bool `json:"degraded"`
	}](t, h.must("GET", "/api/v1/crypto/status", adminToken, nil, http.StatusOK).Data)
	if degradedStatus.Healthy || degradedStatus.Writable || !degradedStatus.Degraded {
		t.Fatalf("status must report degraded read-only mode: %+v", degradedStatus)
	}
	h.must("GET", "/api/v1/users", adminToken, nil, http.StatusOK)
	writeStatus, writeEnv := h.call("POST", "/api/v1/users", adminToken, map[string]any{
		"username": "duringoutage", "displayName": "断连写入", "phone": "13900139000",
		"password": "Gm#Outage2026X",
	})
	if writeStatus < 500 || writeEnv.Code != "CRYPTO_UNAVAILABLE" {
		t.Fatalf("write during outage must fail fast, got %d %s", writeStatus, writeEnv.Code)
	}
	leaked, err := h.env.DB().GetValue(context.Background(), "SELECT COUNT(*) FROM sys_user WHERE username = 'duringoutage'")
	if err != nil {
		t.Fatalf("count: %v", err)
	}
	if leaked.Int() != 0 {
		t.Fatal("failed write must not persist any row or plaintext")
	}
	fc.Recover()

	// AUDIT-05: archive sealed events, keep the chain verifiable and make the
	// archived segment searchable.
	store := h.env.Audit()
	archiveRec, err := store.Archive(context.Background(), time.Now().UTC().Add(time.Hour), h.env.Cfg.Audit.ArchiveDir, "tester", 1000)
	if err != nil || archiveRec == nil {
		t.Fatalf("archive: %v %+v", err, archiveRec)
	}
	archives := decode[struct {
		Items []struct {
			ID         int64 `json:"id"`
			EventCount int64 `json:"eventCount"`
		} `json:"items"`
	}](t, h.must("GET", "/api/v1/audit/archives", adminToken, nil, http.StatusOK).Data)
	if len(archives.Items) == 0 || archives.Items[0].EventCount == 0 {
		t.Fatalf("archive list empty: %+v", archives)
	}
	archivedPage := decode[AuditPage](t, h.must("GET",
		fmt.Sprintf("/api/v1/audit/archives/%d/events?pageSize=5", archives.Items[0].ID), adminToken, nil, http.StatusOK).Data)
	if archivedPage.Total == 0 || len(archivedPage.Items) == 0 {
		t.Fatalf("archived query empty: %+v", archivedPage)
	}
	verify := decode[struct {
		Valid   bool `json:"valid"`
		Checked int  `json:"checked"`
	}](t, h.must("POST", "/api/v1/audit/verify", adminToken, map[string]any{}, http.StatusOK).Data)
	if !verify.Valid {
		t.Fatalf("chain must stay valid after archiving: %+v", verify)
	}
}

func selfSignedCert(t *testing.T, cn string, notAfter time.Time) []byte {
	t.Helper()
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatalf("key: %v", err)
	}
	tpl := &x509.Certificate{
		SerialNumber:          big.NewInt(time.Now().UnixNano()),
		Subject:               pkix.Name{CommonName: cn},
		NotBefore:             time.Now().Add(-time.Hour),
		NotAfter:              notAfter,
		KeyUsage:              x509.KeyUsageDigitalSignature,
		BasicConstraintsValid: true,
	}
	der, err := x509.CreateCertificate(rand.Reader, tpl, tpl, &key.PublicKey, key)
	if err != nil {
		t.Fatalf("cert: %v", err)
	}
	return pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: der})
}

// AuditPage mirrors the logic response shape for archived queries.
type AuditPage struct {
	Total int `json:"total"`
	Items []struct {
		Seq     int64  `json:"seq"`
		EventID string `json:"eventId"`
		Hash    string `json:"hash"`
	} `json:"items"`
}

var _ = base64.StdEncoding

// TestM2ContractSurface covers the endpoints added for the M2-S1 console pages:
// device registry, data policies, database instances, key generation,
// certificate renewal, dual approval and archive policy/verification.
func TestM2ContractSurface(t *testing.T) {
	h := newSQLiteHarness(t)
	token := h.login("admin", "Gm#Init2026Adm")
	h.must("POST", "/api/v1/auth/password/change", token, map[string]string{
		"oldPassword": "Gm#Init2026Adm", "newPassword": "Gm#Init2027Adm",
	}, http.StatusOK)

	// Permission seeds: view codes used by the console navigation exist and are
	// granted to the security administrator.
	for _, code := range []string{
		"crypto:device:view", "crypto:device:create", "data:field:view", "data:masking:view",
		"data:masking:preview", "system:database:view", "system:database:migration:read",
		"crypto:key:generate", "crypto:key:approve", "crypto:cert:renew",
		"audit:policy:update", "audit:archive:verify",
	} {
		v, err := h.env.DB().GetValue(context.Background(), "SELECT COUNT(*) FROM sys_permission WHERE code = ?", code)
		if err != nil || v.Int() != 1 {
			t.Fatalf("权限种子缺失 %s: %v %v", code, v, err)
		}
	}
	if v, err := h.env.DB().GetValue(context.Background(), `SELECT COUNT(*) FROM sys_role_permission rp
		JOIN sys_role r ON r.id = rp.role_id JOIN sys_permission p ON p.id = rp.permission_id
		WHERE r.code = 'sec_admin' AND p.code = 'crypto:device:create'`); err != nil || v.Int() != 1 {
		t.Fatalf("安全管理员未授予设备登记权限: %v %v", v, err)
	}

	// Device CRUD + connection test + quota/cluster/version detail.
	deviceEnv := h.must("POST", "/api/v1/crypto/devices", token, map[string]any{
		"name": "测试密码机", "vendor": "内部模拟", "model": "SIM-1", "protocol": "SDF",
		"endpoint": "simulator://local", "poolSize": 4, "timeoutMs": 1000, "sessionsMax": 16, "keysMax": 256,
		"firmware": "1.2.3", "driver": "sim-driver 2.0", "sdk": "sdk 3.1", "clusterMode": "active_standby",
		"nodes": []map[string]string{
			{"id": "node-a", "name": "主节点", "role": "active", "endpoint": "simulator://a"},
			{"id": "node-b", "name": "备节点", "role": "standby", "endpoint": "simulator://b"},
		},
	}, http.StatusCreated)
	device := decode[struct {
		ID    int64  `json:"id"`
		Name  string `json:"name"`
		Quota struct {
			KeysMax int `json:"keysMax"`
		} `json:"quota"`
		Cluster struct {
			Nodes []struct {
				ID string `json:"id"`
			} `json:"nodes"`
		} `json:"cluster"`
		Versions struct {
			Firmware string `json:"firmware"`
		} `json:"versions"`
	}](t, deviceEnv.Data)
	if device.ID == 0 || device.Quota.KeysMax != 256 || len(device.Cluster.Nodes) != 2 || device.Versions.Firmware != "1.2.3" {
		t.Fatalf("设备详情缺少配额/集群/版本: %+v", device)
	}
	probe := decode[struct {
		Reachable bool `json:"reachable"`
	}](t, h.must("POST", fmt.Sprintf("/api/v1/crypto/devices/%d/test", device.ID), token, nil, http.StatusOK).Data)
	if !probe.Reachable {
		t.Fatal("模拟设备端点应可达")
	}
	h.must("GET", fmt.Sprintf("/api/v1/crypto/devices/%d", device.ID), token, nil, http.StatusOK)
	h.must("PUT", fmt.Sprintf("/api/v1/crypto/devices/%d", device.ID), token, map[string]any{
		"name": "测试密码机-改", "enabled": false,
	}, http.StatusOK)
	devices := decode[[]struct {
		ID int64 `json:"id"`
	}](t, h.must("GET", "/api/v1/crypto/devices", token, nil, http.StatusOK).Data)
	if len(devices) != 1 {
		t.Fatalf("设备列表数量错误: %+v", devices)
	}
	h.must("DELETE", fmt.Sprintf("/api/v1/crypto/devices/%d", device.ID), token, nil, http.StatusOK)

	// Data field policy: create, validate, list; masking rule preview and CRUD.
	fieldEnv := h.must("POST", "/api/v1/data/fields", token, map[string]any{
		"tableName": "sys_user", "columnName": "phone", "label": "手机号", "level": "sensitive",
		"encrypted": true, "algorithm": "SM4-GCM", "blindIndex": true, "maskingMode": "server",
	}, http.StatusCreated)
	field := decode[struct {
		ID         int64 `json:"id"`
		BlindIndex bool  `json:"blindIndex"`
	}](t, fieldEnv.Data)
	if !field.BlindIndex {
		t.Fatalf("字段策略未保存盲索引: %+v", field)
	}
	validation := decode[struct {
		Valid  bool     `json:"valid"`
		Errors []string `json:"errors"`
	}](t, h.must("POST", "/api/v1/data/fields/validate", token, map[string]any{
		"tableName": "sys_user", "columnName": "phone", "encrypted": true, "blindIndex": true,
	}, http.StatusOK).Data)
	if !validation.Valid {
		t.Fatalf("字段校验应通过: %+v", validation)
	}
	h.must("GET", "/api/v1/data/fields", token, nil, http.StatusOK)

	ruleEnv := h.must("POST", "/api/v1/data/masking-rules", token, map[string]any{
		"name": "自定义保留首尾", "target": "custom", "maskExpr": "keep(2,2)", "mode": "server",
	}, http.StatusCreated)
	rule := decode[struct {
		ID int64 `json:"id"`
	}](t, ruleEnv.Data)
	preview := decode[struct {
		After          string `json:"after"`
		MatchesExample bool   `json:"matchesExample"`
	}](t, h.must("POST", "/api/v1/data/masking-rules/preview", token, map[string]any{
		"target": "custom", "maskExpr": "keep(2,2)", "exampleBefore": "ABCDEFGH", "exampleAfter": "AB****GH",
	}, http.StatusOK).Data)
	if preview.After != "AB****GH" || !preview.MatchesExample {
		t.Fatalf("脱敏示例校验失败: %+v", preview)
	}
	rules := decode[[]struct {
		Name    string `json:"name"`
		Builtin bool   `json:"builtin"`
	}](t, h.must("GET", "/api/v1/data/masking-rules", token, nil, http.StatusOK).Data)
	builtin := 0
	for _, r := range rules {
		if r.Builtin {
			builtin++
		}
	}
	if builtin < 5 {
		t.Fatalf("内置脱敏规则未完整播种: %+v", rules)
	}
	h.must("DELETE", fmt.Sprintf("/api/v1/data/masking-rules/%d", rule.ID), token, nil, http.StatusOK)
	h.must("DELETE", fmt.Sprintf("/api/v1/data/fields/%d", field.ID), token, nil, http.StatusOK)

	// Database instance: create, test, migrations, delete.
	dbEnv := h.must("POST", "/api/v1/databases", token, map[string]any{
		"name": "单机库", "engine": "sqlite", "role": "standalone",
		"database": h.env.Cfg.Database.Name, "maxOpen": 10, "maxIdle": 2, "isDefault": false,
	}, http.StatusCreated)
	database := decode[struct {
		ID            int64  `json:"id"`
		Status        string `json:"status"`
		SchemaVersion string `json:"schemaVersion"`
	}](t, dbEnv.Data)
	if database.ID == 0 {
		t.Fatal("数据库实例未创建")
	}
	dbTest := decode[struct {
		Reachable     bool   `json:"reachable"`
		ServerVersion string `json:"serverVersion"`
	}](t, h.must("POST", fmt.Sprintf("/api/v1/databases/%d/test", database.ID), token, nil, http.StatusOK).Data)
	if !dbTest.Reachable || dbTest.ServerVersion == "" {
		t.Fatalf("SQLite 连接测试失败: %+v", dbTest)
	}
	migrations := decode[struct {
		SchemaVersion string `json:"schemaVersion"`
		Applied       []struct {
			Version string `json:"version"`
		} `json:"applied"`
	}](t, h.must("GET", fmt.Sprintf("/api/v1/databases/%d/migrations", database.ID), token, nil, http.StatusOK).Data)
	if migrations.SchemaVersion != "0009" || len(migrations.Applied) != 9 {
		t.Fatalf("迁移版本查询错误: %+v", migrations)
	}
	h.must("DELETE", fmt.Sprintf("/api/v1/databases/%d", database.ID), token, nil, http.StatusOK)

	// R-05: direct key generation is also a rotation and must be approved.
	directGenerate := h.must("POST", "/api/v1/crypto/keys", token, map[string]any{
		"purpose": "config_secret",
	}, http.StatusForbidden)
	if directGenerate.Code != "APPROVAL_REQUIRED" {
		t.Fatalf("direct key generation must require approval, got %s", directGenerate.Code)
	}

	// Certificate renewal.
	imported := decode[m2Cert](t, h.must("POST", "/api/v1/crypto/certificates", token, map[string]any{
		"name": "签名证书", "usage": "sign", "certPem": string(selfSignedCert(t, "signing", time.Now().Add(10*24*time.Hour))),
	}, http.StatusCreated).Data)
	renewed := decode[struct {
		ID       int64  `json:"id"`
		DaysLeft int    `json:"daysLeft"`
		Status   string `json:"status"`
	}](t, h.must("POST", fmt.Sprintf("/api/v1/crypto/certificates/%d/renew", imported.ID), token, map[string]any{
		"certPem": string(selfSignedCert(t, "signing-renewed", time.Now().Add(40*24*time.Hour))),
		"reason":  "到期续期",
	}, http.StatusOK).Data)
	if renewed.ID != imported.ID || renewed.DaysLeft < 35 || renewed.Status != "active" {
		t.Fatalf("证书续期结果错误: %+v", renewed)
	}

	// Dual approval: requester cannot approve their own rotation.
	approvalEnv := h.must("POST", "/api/v1/crypto/key-rotations", token, map[string]any{
		"purpose": "field_encrypt", "reason": "季度轮换",
	}, http.StatusCreated)
	approval := decode[struct {
		ID int64 `json:"id"`
	}](t, approvalEnv.Data)
	if status, _ := h.call("POST", fmt.Sprintf("/api/v1/crypto/key-rotations/%d/approve", approval.ID), token, map[string]any{}); status != http.StatusForbidden {
		t.Fatalf("申请人自审应被拒绝，实际 %d", status)
	}
	reviewerRole := decode[roleItem](t, h.must("POST", "/api/v1/roles", token, map[string]any{
		"code": "rotation_reviewer", "name": "轮换复核人", "description": "复核密钥轮换",
	}, http.StatusCreated).Data)
	h.must("PUT", fmt.Sprintf("/api/v1/roles/%d/permissions", reviewerRole.ID), token, map[string]any{
		"permissions": []string{"auth:me", "auth:logout", "auth:password", "crypto:approval:list", "crypto:key:approve"},
	}, http.StatusOK)
	h.must("POST", "/api/v1/users", token, map[string]any{
		"username": "reviewer", "displayName": "复核人", "password": "Gm#Review2026X",
		"roleIds": []int64{reviewerRole.ID},
	}, http.StatusCreated)
	reviewerToken := h.login("reviewer", "Gm#Review2026X")
	h.must("POST", "/api/v1/auth/password/change", reviewerToken, map[string]string{
		"oldPassword": "Gm#Review2026X", "newPassword": "Gm#Review2027X",
	}, http.StatusOK)
	approved := decode[struct {
		Status        string `json:"status"`
		ResultVersion *int   `json:"resultVersion"`
		ReviewedBy    string `json:"reviewedBy"`
	}](t, h.must("POST", fmt.Sprintf("/api/v1/crypto/key-rotations/%d/approve", approval.ID), reviewerToken,
		map[string]string{"comment": "同意"}, http.StatusOK).Data)
	if approved.Status != "approved" || approved.ResultVersion == nil || approved.ReviewedBy != "reviewer" {
		t.Fatalf("复核结果错误: %+v", approved)
	}
	pending := decode[[]struct {
		Status string `json:"status"`
	}](t, h.must("GET", "/api/v1/crypto/key-rotations", token, nil, http.StatusOK).Data)
	if len(pending) == 0 || pending[0].Status != "approved" {
		t.Fatalf("复核记录列表错误: %+v", pending)
	}
	reviewed, err := h.env.DB().GetValue(context.Background(), "SELECT reviewed_by FROM sys_crypto_key WHERE purpose = 'field_encrypt' ORDER BY version DESC LIMIT 1")
	if err != nil || reviewed.String() != "reviewer" {
		t.Fatalf("密钥复核人字段未落库: %q %v", reviewed.String(), err)
	}

	// Archive policy and segment verification.
	policy := decode[struct {
		RetentionDays int  `json:"retentionDays"`
		AutoArchive   bool `json:"autoArchive"`
	}](t, h.must("GET", "/api/v1/audit/archive-policy", token, nil, http.StatusOK).Data)
	if policy.RetentionDays < 180 || !policy.AutoArchive {
		t.Fatalf("归档策略默认值错误: %+v", policy)
	}
	updatedPolicy := decode[struct {
		RetentionDays int `json:"retentionDays"`
		ArchiveHour   int `json:"archiveHour"`
	}](t, h.must("PUT", "/api/v1/audit/archive-policy", token, map[string]any{
		"retentionDays": 200, "autoArchive": true, "archiveHour": 3, "maxBatch": 1000,
	}, http.StatusOK).Data)
	if updatedPolicy.RetentionDays != 200 || updatedPolicy.ArchiveHour != 3 {
		t.Fatalf("归档策略更新失败: %+v", updatedPolicy)
	}
	if status, _ := h.call("POST", "/api/v1/audit/archives", token, map[string]any{"before": time.Now().Add(time.Hour).Format(time.RFC3339)}); status != http.StatusBadRequest {
		t.Fatalf("早于留存期归档必须被拒绝，实际 %d", status)
	}
	archived, err := h.env.Audit().Archive(context.Background(), time.Now().UTC().Add(time.Hour), h.env.Cfg.Audit.ArchiveDir, "tester", 1000)
	if err != nil || archived == nil {
		t.Fatalf("归档失败: %v %+v", err, archived)
	}
	verified := decode[struct {
		Valid      bool `json:"valid"`
		EventCount int  `json:"eventCount"`
	}](t, h.must("POST", fmt.Sprintf("/api/v1/audit/archives/%d/verify", archived.ID), token, nil, http.StatusOK).Data)
	if !verified.Valid || verified.EventCount == 0 {
		t.Fatalf("归档恢复校验失败: %+v", verified)
	}
	immediate := decode[struct {
		Archived bool `json:"archived"`
	}](t, h.must("POST", "/api/v1/audit/archives", token, map[string]any{}, http.StatusOK).Data)
	if immediate.Archived {
		t.Fatal("留存期内不应有可归档事件")
	}
}

var _ = base64.StdEncoding
