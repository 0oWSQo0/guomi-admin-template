package integration_test

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"testing"
)

// completeBusinessInit walks the OPS-03 wizard so business routes are usable.
func completeBusinessInit(t *testing.T, h *sqliteHarness, token string) {
	t.Helper()
	init := decode[m2s3Init](t, h.must("GET", "/api/v1/business-init", token, nil, http.StatusOK).Data)
	for _, step := range init.Steps {
		h.must("PUT", "/api/v1/business-init/steps/"+step.Key, token, map[string]string{
			"status": "done", "note": "回归测试",
		}, http.StatusOK)
	}
	h.must("POST", "/api/v1/business-init/complete", token, nil, http.StatusOK)
}

func createTestUser(t *testing.T, h *sqliteHarness, admin, username, display, password string, roleIDs []int64) int64 {
	t.Helper()
	raw := map[string]any{
		"username": username, "displayName": display, "password": password,
	}
	if roleIDs != nil {
		raw["roleIds"] = roleIDs
	}
	created := decode[struct {
		ID int64 `json:"id"`
	}](t, h.must("POST", "/api/v1/users", admin, raw, http.StatusCreated).Data)
	return created.ID
}

// R-01 (security retest): every role, custom ones included, must respect the
// three-member mutual exclusion, and the full permission catalogue is refused.
func TestRC2RoleDutyMutualExclusion(t *testing.T) {
	h := newSQLiteHarness(t)
	admin := h.login("admin", "Gm#Init2026Adm")
	changePassword(t, h, admin, "Gm#Init2026Adm", "Gm#Init2027Adm")

	cases := map[string][]string{
		"audit_and_system": {"auth:me", "audit:event:list", "system:user:update"},
		"audit_and_sec":    {"auth:me", "audit:event:list", "system:role:grant"},
		"system_and_sec":   {"auth:me", "system:user:status", "system:config:update"},
	}
	for code, perms := range cases {
		role := decode[roleItem](t, h.must("POST", "/api/v1/roles", admin, map[string]any{
			"code": code, "name": "职责冲突角色",
		}, http.StatusCreated).Data)
		_, env := h.call("PUT", fmt.Sprintf("/api/v1/roles/%d/permissions", role.ID), admin,
			map[string]any{"permissions": perms})
		if env.Code != "SOD_VIOLATION" {
			t.Fatalf("%s 必须被三员互斥拒绝，实际 %s", code, env.Code)
		}
	}

	// The whole catalogue cannot be granted to a custom role.
	catalog := decode[struct {
		Permissions []struct {
			Code string `json:"code"`
		} `json:"permissions"`
	}](t, h.must("GET", "/api/v1/roles/catalog", admin, nil, http.StatusOK).Data)
	all := make([]string, 0, len(catalog.Permissions))
	for _, p := range catalog.Permissions {
		all = append(all, p.Code)
	}
	if len(all) < 100 {
		t.Fatalf("权限目录异常: %d", len(all))
	}
	fullRole := decode[roleItem](t, h.must("POST", "/api/v1/roles", admin, map[string]any{
		"code": "full_access", "name": "全量权限角色",
	}, http.StatusCreated).Data)
	_, full := h.call("PUT", fmt.Sprintf("/api/v1/roles/%d/permissions", fullRole.ID), admin,
		map[string]any{"permissions": all})
	if full.Code != "SOD_VIOLATION" || !strings.Contains(string(full.Details), "全部权限") {
		t.Fatalf("全量权限角色必须被拒绝，实际 %s %s", full.Code, full.Details)
	}

	// A single-duty role is still accepted (control case).
	okRole := decode[roleItem](t, h.must("POST", "/api/v1/roles", admin, map[string]any{
		"code": "sec_only", "name": "仅安全职责",
	}, http.StatusCreated).Data)
	h.must("PUT", fmt.Sprintf("/api/v1/roles/%d/permissions", okRole.ID), admin, map[string]any{
		"permissions": []string{"auth:me", "system:role:grant", "system:config:update"},
	}, http.StatusOK)
}

// R-01 (security retest): a granter cannot delegate a permission they do not
// hold themselves.
func TestRC2GranterCannotExceedAuthority(t *testing.T) {
	h := newSQLiteHarness(t)
	admin := h.login("admin", "Gm#Init2026Adm")
	changePassword(t, h, admin, "Gm#Init2026Adm", "Gm#Init2027Adm")
	roles := roleIDsByCode(t, h, admin)

	createTestUser(t, h, admin, "secgrant", "授权安全管理员", "Sec#Grant2026", []int64{roles["sec_admin"]})
	sec := h.login("secgrant", "Sec#Grant2026")
	changePassword(t, h, sec, "Sec#Grant2026", "Sec#Grant2027")

	target := decode[roleItem](t, h.must("POST", "/api/v1/roles", admin, map[string]any{
		"code": "limit_ops", "name": "受限授权目标",
	}, http.StatusCreated).Data)

	_, denied := h.call("PUT", fmt.Sprintf("/api/v1/roles/%d/permissions", target.ID), sec, map[string]any{
		"permissions": []string{"auth:me", "system:file:upload"},
	})
	if denied.Code != "PERMISSION_DENIED" || !strings.Contains(string(denied.Details), "system:file:upload") {
		t.Fatalf("授予超出自身权限必须被拒绝，实际 %s %s", denied.Code, denied.Details)
	}
	// The denial keeps the previous (empty) permission set.
	view := decode[struct {
		Permissions []string `json:"permissions"`
	}](t, h.must("GET", fmt.Sprintf("/api/v1/roles/%d", target.ID), admin, nil, http.StatusOK).Data)
	if len(view.Permissions) != 0 {
		t.Fatalf("被拒绝的授权不得落库: %+v", view.Permissions)
	}
	// Granting within the caller's own authority still works.
	h.must("PUT", fmt.Sprintf("/api/v1/roles/%d/permissions", target.ID), sec, map[string]any{
		"permissions": []string{"auth:me", "system:role:grant"},
	}, http.StatusOK)
}

// Cross three-member deactivation: the system administrator must not disable an
// auditor or security administrator, and the account stays usable.
func TestRC2CrossMemberDeactivate(t *testing.T) {
	h := newSQLiteHarness(t)
	admin := h.login("admin", "Gm#Init2026Adm")
	changePassword(t, h, admin, "Gm#Init2026Adm", "Gm#Init2027Adm")
	roles := roleIDsByCode(t, h, admin)

	sysID := createTestUser(t, h, admin, "sysdeact", "系统管理员", "Sys#Deact2026", []int64{roles["sys_admin"]})
	audID := createTestUser(t, h, admin, "auddeact", "审计员", "Aud#Deact2026", []int64{roles["aud_admin"]})
	secID := createTestUser(t, h, admin, "secdeact", "安全管理员", "Sec#Deact2026", []int64{roles["sec_admin"]})
	bizID := createTestUser(t, h, admin, "bizdeact", "业务用户", "Biz#Deact2026", []int64{roles["biz_user"]})
	sysToken := h.login("sysdeact", "Sys#Deact2026")
	changePassword(t, h, sysToken, "Sys#Deact2026", "Sys#Deact2027")

	for _, target := range []int64{audID, secID} {
		_, env := h.call("PUT", fmt.Sprintf("/api/v1/users/%d/status", target), sysToken,
			map[string]string{"status": "disabled"})
		if env.Code != "SOD_VIOLATION" {
			t.Fatalf("跨三员停用必须被拒绝，实际 %s", env.Code)
		}
	}
	// Neither account was disabled.
	h.login("auddeact", "Aud#Deact2026")
	h.login("secdeact", "Sec#Deact2026")
	// A non-member account can still be disabled by the system administrator.
	h.must("PUT", fmt.Sprintf("/api/v1/users/%d/status", bizID), sysToken,
		map[string]string{"status": "disabled"}, http.StatusOK)
	_ = sysID
}

// Audit head external anchoring: restoring a historical signed head together
// with the chain state must still be detected.
func TestRC2AuditHeadExternalAnchor(t *testing.T) {
	h := newSQLiteHarness(t)
	admin := h.login("admin", "Gm#Init2026Adm")
	changePassword(t, h, admin, "Gm#Init2026Adm", "Gm#Init2027Adm")
	me := decode[struct {
		ID int64 `json:"id"`
	}](t, h.must("GET", "/api/v1/auth/me", admin, nil, http.StatusOK).Data)
	for i := 0; i < 2; i++ {
		h.must("PUT", fmt.Sprintf("/api/v1/users/%d", me.ID), admin, map[string]any{
			"displayName": fmt.Sprintf("外部锚定%d", i),
		}, http.StatusOK)
	}
	baseline := decode[struct {
		Valid         bool `json:"valid"`
		HeadChecked   bool `json:"headChecked"`
		AnchorChecked bool `json:"externalAnchorChecked"`
	}](t, h.must("POST", "/api/v1/audit/verify", admin, nil, http.StatusOK).Data)
	if !baseline.Valid || !baseline.HeadChecked || !baseline.AnchorChecked {
		t.Fatalf("基线链必须带签名链头与外部锚定: %+v", baseline)
	}

	ctx := context.Background()
	head, err := h.env.DB().GetOne(ctx,
		"SELECT last_seq, last_hash, signature, public_key FROM sys_audit_head WHERE id = 1")
	if err != nil || head.IsEmpty() {
		t.Fatalf("读取签名链头失败: %v", err)
	}
	savedSeq := head["last_seq"].Int64()
	savedHash := head["last_hash"].String()
	savedSig := head["signature"].String()
	savedPub := head["public_key"].String()

	// Two more audited writes move the external anchor forward.
	for i := 0; i < 2; i++ {
		h.must("PUT", fmt.Sprintf("/api/v1/users/%d", me.ID), admin, map[string]any{
			"displayName": fmt.Sprintf("新增事件%d", i),
		}, http.StatusOK)
	}

	// Roll the database back to the historical head: delete the newer events and
	// restore the signed head row byte for byte.
	if _, err := h.env.DB().Exec(ctx, "DELETE FROM sys_audit_event WHERE seq > ?", savedSeq); err != nil {
		t.Fatalf("删除尾部事件失败: %v", err)
	}
	if _, err := h.env.DB().Exec(ctx, "UPDATE sys_audit_chain_state SET last_seq = ?, last_hash = ? WHERE id = 1",
		savedSeq, savedHash); err != nil {
		t.Fatalf("回写链状态失败: %v", err)
	}
	if _, err := h.env.DB().Exec(ctx,
		"UPDATE sys_audit_head SET last_seq = ?, last_hash = ?, signature = ?, public_key = ? WHERE id = 1",
		savedSeq, savedHash, savedSig, savedPub); err != nil {
		t.Fatalf("恢复历史链头失败: %v", err)
	}

	tampered := decode[struct {
		Valid  bool   `json:"valid"`
		Reason string `json:"reason"`
	}](t, h.must("POST", "/api/v1/audit/verify", admin, nil, http.StatusOK).Data)
	if tampered.Valid {
		t.Fatalf("恢复历史链头后仍返回 valid=true: %+v", tampered)
	}
	if !strings.Contains(tampered.Reason, "外部锚定") && !strings.Contains(tampered.Reason, "恢复历史链头") {
		t.Fatalf("应报告外部锚定不一致，实际 %q", tampered.Reason)
	}
}

// Audit writes are fail-closed: once the trail cannot be appended the next
// mutation is refused instead of silently losing the record.
func TestRC2AuditFailClosed(t *testing.T) {
	h := newSQLiteHarness(t)
	admin := h.login("admin", "Gm#Init2026Adm")
	changePassword(t, h, admin, "Gm#Init2026Adm", "Gm#Init2027Adm")
	me := decode[struct {
		ID int64 `json:"id"`
	}](t, h.must("GET", "/api/v1/auth/me", admin, nil, http.StatusOK).Data)

	if _, err := h.env.DB().Exec(context.Background(), "DROP TABLE sys_audit_head"); err != nil {
		t.Fatalf("破坏审计链表失败: %v", err)
	}
	// The first write cannot be audited; it trips the breaker.
	h.must("PUT", fmt.Sprintf("/api/v1/users/%d", me.ID), admin, map[string]any{
		"displayName": "审计故障写入",
	}, http.StatusOK)
	if !h.env.AuditDegraded() {
		t.Fatal("审计写入失败后必须标记为降级")
	}
	// The following mutation is refused before touching business data.
	status, env := h.call("PUT", fmt.Sprintf("/api/v1/users/%d", me.ID), admin, map[string]any{
		"displayName": "阻断写入",
	})
	if status != http.StatusServiceUnavailable || env.Code != "AUDIT_UNAVAILABLE" {
		t.Fatalf("审计不可用时必须 fail-closed，实际 %d %s", status, env.Code)
	}
	// Reads stay available for diagnosis.
	h.must("GET", "/api/v1/auth/me", admin, nil, http.StatusOK)
}

// Upload content validation and the fail-closed virus-scan hook.
func TestRC2UploadContentAndScan(t *testing.T) {
	h := newSQLiteHarness(t)
	admin := h.login("admin", "Gm#Init2026Adm")
	changePassword(t, h, admin, "Gm#Init2026Adm", "Gm#Init2027Adm")
	completeBusinessInit(t, h, admin)

	if status, env := h.upload("/api/v1/files", admin, nil, "fake.pdf", []byte("not a pdf")); status != http.StatusBadRequest || env.Code != "FILE_TYPE_REJECTED" {
		t.Fatalf("伪装扩展名必须被拒绝，实际 %d %s", status, env.Code)
	}
	if status, env := h.upload("/api/v1/files", admin, nil, "payload.csv", []byte("<script>alert(1)</script>")); status != http.StatusBadRequest || env.Code != "FILE_TYPE_REJECTED" {
		t.Fatalf("文本文件中的主动内容必须被拒绝，实际 %d %s", status, env.Code)
	}
	if status, env := h.upload("/api/v1/files", admin, nil, "ok.txt", []byte("正常文本内容")); status != http.StatusCreated {
		t.Fatalf("合法文本必须可上传，实际 %d %s", status, env.Code)
	}

	// An infected result from the scan hook rejects the upload.
	h.env.Cfg.Storage.ScanCommand = "false"
	t.Cleanup(func() { h.env.Cfg.Storage.ScanCommand = "" })
	if status, env := h.upload("/api/v1/files", admin, nil, "clean.txt", []byte("扫描命中")); status == http.StatusCreated || env.Code != "FILE_TYPE_REJECTED" {
		t.Fatalf("病毒扫描命中必须拒绝上传，实际 %d %s", status, env.Code)
	}
}

// Rotating the blind-index key must re-derive stored indexes so exact search
// keeps working on encrypted columns.
func TestRC2BlindIndexRebuildAfterRotation(t *testing.T) {
	h := newSQLiteHarness(t)
	admin := h.login("admin", "Gm#Init2026Adm")
	changePassword(t, h, admin, "Gm#Init2026Adm", "Gm#Init2027Adm")
	h.must("POST", "/api/v1/users", admin, map[string]any{
		"username": "phoneuser", "displayName": "手机号用户", "password": "Ph#One2026",
		"phone": "13800138000", "email": "phone.user@example.com",
	}, http.StatusCreated)

	search := func() int {
		page := decode[struct {
			Total int `json:"total"`
		}](t, h.must("GET", "/api/v1/users?keyword=13800138000", admin, nil, http.StatusOK).Data)
		return page.Total
	}
	if search() == 0 {
		t.Fatal("轮换前盲索引检索应命中")
	}
	if _, err := h.logic.RotateKey(context.Background(), "index_hmac", "regression"); err != nil {
		t.Fatalf("轮换盲索引密钥失败: %v", err)
	}
	if search() == 0 {
		t.Fatal("轮换盲索引密钥后必须重建检索索引")
	}
}

// The public install status must not disclose the install identifier.
func TestRC2InstallStatusHidesInstallID(t *testing.T) {
	h := newSQLiteHarness(t)
	status := h.must("GET", "/install/status", "", nil, http.StatusOK)
	if strings.Contains(string(status.Data), "installId") {
		t.Fatalf("安装状态不得泄露 installId: %s", status.Data)
	}
	if h.env.InstallID() == "" {
		t.Fatal("安装标识仍应保存在服务端")
	}
}
