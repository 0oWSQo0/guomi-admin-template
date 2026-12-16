package integration_test

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"testing"
)

func changePassword(t *testing.T, h *sqliteHarness, token, oldPwd, newPwd string) {
	t.Helper()
	h.must("POST", "/api/v1/auth/password/change", token, map[string]string{
		"oldPassword": oldPwd, "newPassword": newPwd,
	}, http.StatusOK)
}

func roleIDsByCode(t *testing.T, h *sqliteHarness, token string) map[string]int64 {
	t.Helper()
	roles := decode[[]roleItem](t, h.must("GET", "/api/v1/roles", token, nil, http.StatusOK).Data)
	out := map[string]int64{}
	for _, r := range roles {
		out[r.Code] = r.ID
	}
	return out
}

// R-01: super administrator and three-admin roles cannot be parent roles, and
// legacy inheritance edges must not leak super-admin permissions.
func TestRCRoleInheritance(t *testing.T) {
	h := newSQLiteHarness(t)
	admin := h.login("admin", "Gm#Init2026Adm")
	changePassword(t, h, admin, "Gm#Init2026Adm", "Gm#Init2027Adm")
	roles := roleIDsByCode(t, h, admin)
	if roles["super_admin"] == 0 || roles["sec_admin"] == 0 {
		t.Fatalf("missing built-in roles: %+v", roles)
	}
	for _, parent := range []string{"super_admin", "sec_admin"} {
		_, env := h.call("POST", "/api/v1/roles", admin, map[string]any{
			"code": "evil_" + parent, "name": "非法继承", "parentId": roles[parent],
		})
		if env.Code != "INVALID_ARGUMENT" {
			t.Fatalf("parent %s must be rejected, got %s", parent, env.Code)
		}
	}

	child := decode[roleItem](t, h.must("POST", "/api/v1/roles", admin, map[string]any{
		"code": "legacy_child", "name": "历史继承角色",
	}, http.StatusCreated).Data)
	// Simulate a legacy bad edge that predates validation.
	if _, err := h.env.DB().Exec(context.Background(),
		"UPDATE sys_role SET parent_id = ? WHERE id = ?", roles["super_admin"], child.ID); err != nil {
		t.Fatalf("inject legacy parent: %v", err)
	}
	h.must("POST", "/api/v1/users", admin, map[string]any{
		"username": "legacyuser", "displayName": "历史用户", "password": "Legacy#2026A",
		"roleIds": []int64{child.ID},
	}, http.StatusCreated)
	legacy := h.login("legacyuser", "Legacy#2026A")
	profile := decode[struct {
		Permissions []string `json:"permissions"`
	}](t, h.must("GET", "/api/v1/auth/me", legacy, nil, http.StatusOK).Data)
	for _, p := range profile.Permissions {
		if p == "system:bootstrap:complete" {
			t.Fatal("legacy child inherited super administrator permissions")
		}
	}
}

// R-02: cross three-admin password reset is refused and cannot produce a
// directly usable account takeover.
func TestRCCrossAdminPasswordReset(t *testing.T) {
	h := newSQLiteHarness(t)
	admin := h.login("admin", "Gm#Init2026Adm")
	changePassword(t, h, admin, "Gm#Init2026Adm", "Gm#Init2027Adm")
	roles := roleIDsByCode(t, h, admin)
	makeUser := func(username, display, role string, roleID int64) int64 {
		created := decode[struct {
			ID int64 `json:"id"`
		}](t, h.must("POST", "/api/v1/users", admin, map[string]any{
			"username": username, "displayName": display, "password": "Init#2026Aa",
			"roleIds": []int64{roleID},
		}, http.StatusCreated).Data)
		return created.ID
	}
	makeUser("sysop", "系统管理员", "sys_admin", roles["sys_admin"])
	audID := makeUser("audop", "审计员", "aud_admin", roles["aud_admin"])
	sysToken := h.login("sysop", "Init#2026Aa")
	changePassword(t, h, sysToken, "Init#2026Aa", "Sys#2026Aa")
	audToken := h.login("audop", "Init#2026Aa")
	changePassword(t, h, audToken, "Init#2026Aa", "Aud#2026Aa")

	_, denied := h.call("POST", fmt.Sprintf("/api/v1/users/%d/reset-password", audID), sysToken,
		map[string]string{"password": "Known#2026Aa"})
	if denied.Code != "SOD_VIOLATION" {
		t.Fatalf("cross three-admin reset must be refused, got %s", denied.Code)
	}
	// The original auditor password still works, proving no silent takeover.
	h.login("audop", "Aud#2026Aa")

	// A normal-account reset never echoes the plaintext and forces a change.
	normalID := makeUser("normal1", "普通用户", "biz_user", roles["biz_user"])
	resetEnv := h.must("POST", fmt.Sprintf("/api/v1/users/%d/reset-password", normalID), sysToken,
		map[string]string{"password": "Qw3#Er5!Ty"}, http.StatusOK)
	if strings.Contains(string(resetEnv.Data), "Qw3#Er5!Ty") || !strings.Contains(string(resetEnv.Data), "mustChange") {
		t.Fatalf("reset response must force change and not leak plaintext: %s", resetEnv.Data)
	}
}

// R-04: object-level writes must respect the caller's row scope before any
// mutation; unconfigured roles default to self rather than all.
func TestRCObjectScopeWrites(t *testing.T) {
	h := newSQLiteHarness(t)
	admin := h.login("admin", "Gm#Init2026Adm")
	changePassword(t, h, admin, "Gm#Init2026Adm", "Gm#Init2027Adm")
	roles := roleIDsByCode(t, h, admin)

	selfRole := decode[roleItem](t, h.must("POST", "/api/v1/roles", admin, map[string]any{
		"code": "self_ops", "name": "自助操作员",
	}, http.StatusCreated).Data)
	h.must("PUT", fmt.Sprintf("/api/v1/roles/%d/permissions", selfRole.ID), admin, map[string]any{
		"permissions": []string{
			"auth:me", "auth:logout", "auth:password",
			"system:user:list", "system:user:update", "system:user:status",
			"system:user:reset-password", "system:user:assign-role",
		},
	}, http.StatusOK)
	h.must("PUT", fmt.Sprintf("/api/v1/roles/%d/data-scope", selfRole.ID), admin, map[string]any{
		"scope": "self",
	}, http.StatusOK)
	selfUser := decode[struct {
		ID int64 `json:"id"`
	}](t, h.must("POST", "/api/v1/users", admin, map[string]any{
		"username": "selfop", "displayName": "自助操作员", "password": "Qx7#Lm2!Pr",
		"roleIds": []int64{selfRole.ID},
	}, http.StatusCreated).Data)
	victim := decode[struct {
		ID int64 `json:"id"`
	}](t, h.must("POST", "/api/v1/users", admin, map[string]any{
		"username": "victim", "displayName": "原始名称", "password": "Zr4#Wm9!Kp",
		"roleIds": []int64{roles["biz_user"]},
	}, http.StatusCreated).Data)
	self := h.login("selfop", "Qx7#Lm2!Pr")
	changePassword(t, h, self, "Qx7#Lm2!Pr", "Vb8#Nk3!Ts")

	for name, call := range map[string]func() (int, envelope){
		"update": func() (int, envelope) {
			return h.call("PUT", fmt.Sprintf("/api/v1/users/%d", victim.ID), self,
				map[string]any{"displayName": "越权修改"})
		},
		"reset": func() (int, envelope) {
			return h.call("POST", fmt.Sprintf("/api/v1/users/%d/reset-password", victim.ID), self,
				map[string]string{"password": "Hacked#2026A"})
		},
		"status": func() (int, envelope) {
			return h.call("PUT", fmt.Sprintf("/api/v1/users/%d/status", victim.ID), self,
				map[string]string{"status": "disabled"})
		},
		"roles": func() (int, envelope) {
			return h.call("PUT", fmt.Sprintf("/api/v1/users/%d/roles", victim.ID), self,
				map[string]any{"roleIds": []int64{selfRole.ID}})
		},
	} {
		if status, env := call(); status != http.StatusForbidden || env.Code != "PERMISSION_DENIED" {
			t.Fatalf("%s must be denied by object scope, got %d %s", name, status, env.Code)
		}
	}
	name, err := h.env.DB().GetValue(context.Background(), "SELECT display_name FROM sys_user WHERE id = ?", victim.ID)
	if err != nil || name.String() != "原始名称" {
		t.Fatalf("denied update must not reach the database: %q %v", name.String(), err)
	}
	// Self update is still allowed under scope=self.
	h.must("PUT", fmt.Sprintf("/api/v1/users/%d", selfUser.ID), self, map[string]any{
		"displayName": "自助操作员（本人）",
	}, http.StatusOK)

	// A role without a configured scope defaults to self, not all.
	noScopeRole := decode[roleItem](t, h.must("POST", "/api/v1/roles", admin, map[string]any{
		"code": "noscope_ops", "name": "未配置范围",
	}, http.StatusCreated).Data)
	h.must("PUT", fmt.Sprintf("/api/v1/roles/%d/permissions", noScopeRole.ID), admin, map[string]any{
		"permissions": []string{"auth:me", "auth:logout", "auth:password", "system:user:update"},
	}, http.StatusOK)
	h.must("POST", "/api/v1/users", admin, map[string]any{
		"username": "nosco", "displayName": "未配置范围用户", "password": "Hy6#Bq2!Ld",
		"roleIds": []int64{noScopeRole.ID},
	}, http.StatusCreated)
	nosco := h.login("nosco", "Hy6#Bq2!Ld")
	changePassword(t, h, nosco, "Hy6#Bq2!Ld", "Mc5#Vd8!Rn")
	if status, env := h.call("PUT", fmt.Sprintf("/api/v1/users/%d", victim.ID), nosco,
		map[string]any{"displayName": "仍然越权"}); status != http.StatusForbidden || env.Code != "PERMISSION_DENIED" {
		t.Fatalf("unconfigured scope must default to self, got %d %s", status, env.Code)
	}
}

// R-03: deleting the newest audit event and rewriting chain_state must fail
// verification because the signed head still points at the removed seq.
func TestRCAuditTailTruncation(t *testing.T) {
	h := newSQLiteHarness(t)
	admin := h.login("admin", "Gm#Init2026Adm")
	changePassword(t, h, admin, "Gm#Init2026Adm", "Gm#Init2027Adm")
	me := decode[struct {
		ID int64 `json:"id"`
	}](t, h.must("GET", "/api/v1/auth/me", admin, nil, http.StatusOK).Data)
	for i := 0; i < 3; i++ {
		h.must("PUT", fmt.Sprintf("/api/v1/users/%d", me.ID), admin, map[string]any{
			"displayName": fmt.Sprintf("初始管理员%d", i),
		}, http.StatusOK)
	}
	verified := decode[struct {
		Valid       bool `json:"valid"`
		HeadChecked bool `json:"headChecked"`
	}](t, h.must("POST", "/api/v1/audit/verify", admin, nil, http.StatusOK).Data)
	if !verified.Valid || !verified.HeadChecked {
		t.Fatalf("baseline chain must verify with signed head: %+v", verified)
	}
	ctx := context.Background()
	last, err := h.env.DB().GetValue(ctx, "SELECT MAX(seq) FROM sys_audit_event")
	if err != nil || last.Int64() < 2 {
		t.Fatalf("not enough audit events: %v", err)
	}
	prev, err := h.env.DB().GetOne(ctx, "SELECT seq, hash FROM sys_audit_event WHERE seq < ? ORDER BY seq DESC LIMIT 1", last.Int64())
	if err != nil || prev.IsEmpty() {
		t.Fatalf("previous event missing: %v", err)
	}
	if _, err := h.env.DB().Exec(ctx, "DELETE FROM sys_audit_event WHERE seq = ?", last.Int64()); err != nil {
		t.Fatalf("delete tail: %v", err)
	}
	if _, err := h.env.DB().Exec(ctx, "UPDATE sys_audit_chain_state SET last_seq = ?, last_hash = ? WHERE id = 1",
		prev["seq"].Int64(), prev["hash"].String()); err != nil {
		t.Fatalf("rewrite chain state: %v", err)
	}
	tampered := decode[struct {
		Valid  bool   `json:"valid"`
		Reason string `json:"reason"`
	}](t, h.must("POST", "/api/v1/audit/verify", admin, nil, http.StatusOK).Data)
	if tampered.Valid || !strings.Contains(tampered.Reason, "截断") {
		t.Fatalf("tail truncation must be detected, got %+v", tampered)
	}
}

// R-05: direct rotation/generation is closed; the approval flow still rotates.
func TestRCDirectKeyRotationClosed(t *testing.T) {
	h := newSQLiteHarness(t)
	admin := h.login("admin", "Gm#Init2026Adm")
	changePassword(t, h, admin, "Gm#Init2026Adm", "Gm#Init2027Adm")
	ctx := context.Background()
	before, _ := h.env.DB().GetValue(ctx,
		"SELECT MAX(version) FROM sys_crypto_key WHERE purpose = 'field_encrypt'")
	for _, path := range []string{"/api/v1/crypto/keys/field_encrypt/rotate", "/api/v1/crypto/keys"} {
		body := map[string]any{"purpose": "field_encrypt"}
		if status, env := h.call("POST", path, admin, body); status != http.StatusForbidden || env.Code != "APPROVAL_REQUIRED" {
			t.Fatalf("direct %s must be refused, got %d %s", path, status, env.Code)
		}
	}
	after, _ := h.env.DB().GetValue(ctx,
		"SELECT MAX(version) FROM sys_crypto_key WHERE purpose = 'field_encrypt'")
	if after.Int64() != before.Int64() {
		t.Fatalf("direct call must not rotate the key: %d -> %d", before.Int64(), after.Int64())
	}
	request := decode[struct {
		ID int64 `json:"id"`
	}](t, h.must("POST", "/api/v1/crypto/key-rotations", admin, map[string]any{
		"purpose": "field_encrypt", "reason": "RC 回归轮换",
	}, http.StatusCreated).Data)
	if status, _ := h.call("POST", fmt.Sprintf("/api/v1/crypto/key-rotations/%d/approve", request.ID), admin, map[string]any{}); status != http.StatusForbidden {
		t.Fatalf("requester must not self-approve, got %d", status)
	}
}
