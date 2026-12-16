package integration_test

import (
	"context"
	"fmt"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/go-sql-driver/mysql"

	"gmcms.local/server/internal/app"
	"gmcms.local/server/migrations"
)

// installMariaDB drives the web install wizard and returns the admin token.
func installMariaDB(t *testing.T, h *harness, password string) string {
	t.Helper()
	status := h.must("GET", "/install/status", "", nil, 200)
	if decode[map[string]any](t, status.Data)["installed"] != false {
		t.Fatal("数据库应处于未安装状态")
	}
	token, _, err := h.env.State.LoadOrCreateToken()
	if err != nil {
		t.Fatalf("读取安装令牌: %v", err)
	}
	h.must("POST", "/install/token/verify", "", map[string]string{"token": token}, 200)
	parsed, _ := mysql.ParseDSN(os.Getenv("GM_TEST_DSN"))
	host := parsed.Addr
	port := 3306
	if i := strings.LastIndex(host, ":"); i > 0 {
		fmt.Sscanf(host[i+1:], "%d", &port)
		host = host[:i]
	}
	db := map[string]any{
		"host": host, "port": port, "name": parsed.DBName, "user": parsed.User,
		"password": parsed.Passwd, "charset": "utf8mb4",
	}
	h.must("POST", "/install/test-db", "", map[string]any{"token": token, "db": db}, 200)
	h.must("POST", "/install/run", "", map[string]any{
		"token": token, "db": db,
		"admin": map[string]any{"username": "admin", "displayName": "初始管理员", "password": password},
	}, 201)
	return h.login("admin", password).Token
}

// D-12/D-13: installing against an already-migrated schema (the documented
// install.sh flow) must not require DDL in the wizard, and a bad password must
// surface the real driver reason.
func TestM2MariaDBInstallPrerunMigrations(t *testing.T) {
	h := newHarness(t)
	token, _, err := h.env.State.LoadOrCreateToken()
	if err != nil {
		t.Fatalf("读取安装令牌: %v", err)
	}
	dsn := os.Getenv("GM_TEST_DSN")
	parsed, _ := mysql.ParseDSN(dsn)
	host := parsed.Addr
	port := 3306
	if i := strings.LastIndex(host, ":"); i > 0 {
		fmt.Sscanf(host[i+1:], "%d", &port)
		host = host[:i]
	}
	db := map[string]any{
		"host": host, "port": port, "name": parsed.DBName, "user": parsed.User,
		"password": parsed.Passwd, "charset": "utf8mb4",
	}

	// A wrong password must return the real driver message (D-13).
	bad := map[string]any{"host": host, "port": port, "name": parsed.DBName, "user": parsed.User, "password": "definitely-wrong"}
	status, env := h.call("POST", "/install/test-db", "", map[string]any{"token": token, "db": bad})
	if status != 400 || env.Code != "INSTALL_DB_AUTH_FAILED" {
		t.Fatalf("错误口令应返回 400/INSTALL_DB_AUTH_FAILED，实际 %d %s", status, env.Code)
	}
	if !strings.Contains(string(env.Details), "连接失败") {
		t.Fatalf("错误提示必须包含真实原因: %s", env.Details)
	}

	// Pre-migrate like install.sh does with the migration account.
	mdb, err := app.OpenDatabase(dsn, false)
	if err != nil {
		t.Fatalf("连接测试库: %v", err)
	}
	if err := migrations.New(mdb, dsn, h.env.Dialect).Up(context.Background(), nil); err != nil {
		t.Fatalf("预迁移失败: %v", err)
	}
	_ = mdb.Close(context.Background())

	probe := decode[struct {
		PrivilegesOK  bool   `json:"privilegesOk"`
		SchemaVersion string `json:"schemaVersion"`
		DDLProbe      bool   `json:"ddlProbe"`
		Notice        string `json:"notice"`
	}](t, h.must("POST", "/install/test-db", "", map[string]any{"token": token, "db": db}, 200).Data)
	if !probe.PrivilegesOK || probe.SchemaVersion != migrations.CurrentVersion() {
		t.Fatalf("预迁移后探测结果异常: %+v", probe)
	}
	if probe.DDLProbe {
		t.Fatalf("结构已最新时不得执行 CREATE TABLE 探测: %+v", probe)
	}

	// D-17: MariaDB returns one row per grant (first row is `GRANT USAGE ON *.*`).
	// The probe must aggregate all rows; a single-row read made DML-only runtime
	// accounts fail with 400.
	grantRows, err := h.env.DB().GetAll(context.Background(), "SHOW GRANTS FOR CURRENT_USER")
	if err != nil {
		t.Fatalf("读取账号授权失败: %v", err)
	}
	if len(grantRows) < 2 {
		t.Fatalf("MariaDB 账号应返回多行授权，实际 %d 行: %v", len(grantRows), grantRows)
	}
	grantTexts := make([]string, 0, len(grantRows))
	for _, row := range grantRows {
		for _, value := range row {
			grantTexts = append(grantTexts, value.String())
			break
		}
	}
	if !strings.Contains(strings.ToUpper(strings.Join(grantTexts, "\n")), "SELECT") {
		t.Fatalf("多行授权中应包含 DML 权限: %v", grantTexts)
	}

	h.must("POST", "/install/run", "", map[string]any{
		"token": token, "db": db,
		"admin": map[string]any{"username": "admin", "displayName": "初始管理员", "password": "Gm#Init2026Adm"},
	}, 201)
	if token := h.login("admin", "Gm#Init2026Adm"); token.Token == "" {
		t.Fatal("安装后必须能登录")
	}
}

// TestM2MariaDBSecurity verifies the MariaDB path of the M2 security modules:
// encrypted columns with blind indexes, masking, key ledger, certificates and
// audit archiving.
func TestM2MariaDBSecurity(t *testing.T) {
	h := newHarness(t)
	adminToken := installMariaDB(t, h, "Gm#Init2026Adm")
	h.must("POST", "/api/v1/auth/password/change", adminToken, map[string]string{
		"oldPassword": "Gm#Init2026Adm", "newPassword": "Gm#Init2027Adm",
	}, 200)

	// A low-privilege role that may only list users.
	roleEnv := h.must("POST", "/api/v1/roles", adminToken, map[string]any{
		"code": "pii_viewer", "name": "只读用户查看", "description": "仅列表权限",
	}, 201)
	role := decode[roleItem](t, roleEnv.Data)
	h.must("PUT", fmt.Sprintf("/api/v1/roles/%d/permissions", role.ID), adminToken, map[string]any{
		"permissions": []string{"auth:me", "auth:logout", "auth:password", "system:user:list"},
	}, 200)
	h.must("PUT", fmt.Sprintf("/api/v1/roles/%d/data-scope", role.ID), adminToken, map[string]any{
		"scope": "all",
	}, 200)
	h.must("POST", "/api/v1/users", adminToken, map[string]any{
		"username": "piiuser", "displayName": "张三", "email": "Pii@Example.com", "phone": "138-0013-8000",
		"password": "Gm#Pii2026User", "roleIds": []int64{role.ID},
	}, 201)

	rec, err := h.env.DB().GetOne(context.Background(), "SELECT phone, email, phone_index, email_index FROM sys_user WHERE username = 'piiuser'")
	if err != nil {
		t.Fatalf("读取用户行: %v", err)
	}
	if !strings.HasPrefix(rec["phone"].String(), "v1.field_encrypt.") || !strings.HasPrefix(rec["email"].String(), "v1.field_encrypt.") {
		t.Fatalf("个人字段必须为密文: %v", rec)
	}
	if !strings.HasPrefix(rec["phone_index"].String(), "bi1_") {
		t.Fatalf("盲索引缺失: %v", rec)
	}

	hit := decode[m2UserList](t, h.must("GET", "/api/v1/users?keyword=13800138000", adminToken, nil, 200).Data)
	if hit.Total != 1 || hit.Items[0].Phone != "138-0013-8000" {
		t.Fatalf("MariaDB 盲索引精确查询失败: %+v", hit)
	}
	miss := decode[m2UserList](t, h.must("GET", "/api/v1/users?keyword=1380013", adminToken, nil, 200).Data)
	if miss.Total != 0 {
		t.Fatalf("模糊查询不应命中: %+v", miss)
	}

	piiToken := h.login("piiuser", "Gm#Pii2026User").Token
	h.must("POST", "/api/v1/auth/password/change", piiToken, map[string]string{
		"oldPassword": "Gm#Pii2026User", "newPassword": "Gm#Pii2027User",
	}, 200)
	listed := decode[m2UserList](t, h.must("GET", "/api/v1/users", piiToken, nil, 200).Data)
	if len(listed.Items) == 0 {
		t.Fatal("低权限用户应能看到列表")
	}
	masked := 0
	for _, item := range listed.Items {
		if item.Masked {
			masked++
		}
	}
	if masked == 0 || len(listed.Items) == 0 {
		t.Fatalf("其他用户应脱敏: %+v", listed.Items)
	}

	// R-05: direct rotation must be refused; approval flow is tested on SQLite.
	direct := h.must("POST", "/api/v1/crypto/keys/field_encrypt/rotate", adminToken, nil, 403)
	if direct.Code != "APPROVAL_REQUIRED" {
		t.Fatalf("直连轮换必须要求审批: %s", direct.Code)
	}
	again := decode[m2UserList](t, h.must("GET", "/api/v1/users?keyword=13800138000", adminToken, nil, 200).Data)
	if again.Total != 1 {
		t.Fatalf("旧密文必须仍可解密: %+v", again)
	}

	// Dual certificates and revocation.
	certPEM := selfSignedCert(t, "signing", time.Now().Add(5*24*time.Hour))
	imported := decode[m2Cert](t, h.must("POST", "/api/v1/crypto/certificates", adminToken, map[string]any{
		"name": "签名证书", "usage": "sign", "certPem": string(certPEM),
	}, 201).Data)
	h.must("POST", fmt.Sprintf("/api/v1/crypto/certificates/%d/revoke", imported.ID), adminToken,
		map[string]string{"reason": "演练"}, 200)
	revoked, err := h.env.DB().GetValue(context.Background(), "SELECT COUNT(*) FROM sys_certificate WHERE status = 'revoked'")
	if err != nil || revoked.Int() != 1 {
		t.Fatalf("吊销状态未落库: %v %v", revoked, err)
	}

	// New contract tables on MariaDB: device, data policy, archive policy.
	device := decode[struct {
		ID    int64 `json:"id"`
		Quota struct {
			SessionsMax int `json:"sessionsMax"`
		} `json:"quota"`
	}](t, h.must("POST", "/api/v1/crypto/devices", adminToken, map[string]any{
		"name": "MariaDB 测试设备", "protocol": "PKCS11", "endpoint": "simulator://pkcs11",
		"sessionsMax": 8, "keysMax": 64,
	}, 201).Data)
	if device.ID == 0 || device.Quota.SessionsMax != 8 {
		t.Fatalf("MariaDB 设备登记失败: %+v", device)
	}
	h.must("POST", fmt.Sprintf("/api/v1/crypto/devices/%d/test", device.ID), adminToken, nil, 200)
	h.must("DELETE", fmt.Sprintf("/api/v1/crypto/devices/%d", device.ID), adminToken, nil, 200)

	h.must("POST", "/api/v1/data/fields", adminToken, map[string]any{
		"tableName": "sys_user", "columnName": "email", "encrypted": true, "blindIndex": true,
	}, 201)
	preview := decode[struct {
		After string `json:"after"`
	}](t, h.must("POST", "/api/v1/data/masking-rules/preview", adminToken, map[string]any{
		"target": "phone", "exampleBefore": "13800138000",
	}, 200).Data)
	if preview.After != "138****8000" {
		t.Fatalf("MariaDB 脱敏预览错误: %+v", preview)
	}
	policy := decode[struct {
		RetentionDays int `json:"retentionDays"`
	}](t, h.must("GET", "/api/v1/audit/archive-policy", adminToken, nil, 200).Data)
	if policy.RetentionDays < 180 {
		t.Fatalf("MariaDB 归档策略错误: %+v", policy)
	}

	// Audit archive and chain verification on MariaDB.
	h.env.Cfg.Audit.ArchiveDir = t.TempDir()
	archive, err := h.env.Audit().Archive(context.Background(), time.Now().UTC().Add(time.Hour), h.env.Cfg.Audit.ArchiveDir, "tester", 5000)
	if err != nil || archive == nil {
		t.Fatalf("归档失败: %v %+v", err, archive)
	}
	verify := decode[struct {
		Valid bool `json:"valid"`
	}](t, h.must("POST", "/api/v1/audit/verify", adminToken, map[string]any{}, 200).Data)
	if !verify.Valid {
		t.Fatal("归档后审计链必须仍可校验")
	}
	page := decode[AuditPage](t, h.must("GET",
		fmt.Sprintf("/api/v1/audit/archives/%d/events?pageSize=3", archive.ID), adminToken, nil, 200).Data)
	if page.Total == 0 {
		t.Fatal("归档检索应有结果")
	}
}
