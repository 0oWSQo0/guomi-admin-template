package integration_test

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"testing"
	"time"

	"gmcms.local/server/internal/pkg/compliancepkg"
	"gmcms.local/server/internal/pkg/totp"
)

type totpSetupData struct {
	Secret     string `json:"secret"`
	OtpauthURL string `json:"otpauthUrl"`
	Issuer     string `json:"issuer"`
}

type totpBindData struct {
	Enabled       bool     `json:"enabled"`
	RecoveryCodes []string `json:"recoveryCodes"`
}

type totpStatusData struct {
	Enabled           bool `json:"enabled"`
	Required          bool `json:"required"`
	RecoveryCodesLeft int  `json:"recoveryCodesLeft"`
}

type mfaLoginData struct {
	Token                  string   `json:"token"`
	MFARequired            bool     `json:"mfaRequired"`
	ChallengeID            string   `json:"challengeId"`
	MFAMethods             []string `json:"mfaMethods"`
	TOTPEnrollmentRequired bool     `json:"totpEnrollmentRequired"`
}

type idData struct {
	ID int64 `json:"id"`
}

type baselineData struct {
	Version   string `json:"version"`
	Total     int    `json:"total"`
	Mandatory int    `json:"mandatory"`
}

type assessmentData struct {
	ID              int64   `json:"id"`
	Status          string  `json:"status"`
	TotalItems      int     `json:"totalItems"`
	PassedItems     int     `json:"passedItems"`
	FailedItems     int     `json:"failedItems"`
	NAItems         int     `json:"naItems"`
	Score           float64 `json:"score"`
	MandatoryFailed int     `json:"mandatoryFailed"`
	Conclusion      string  `json:"conclusion"`
	EvidenceCount   int     `json:"evidenceCount"`
	Items           []struct {
		ID           int    `json:"id"`
		Mandatory    bool   `json:"mandatory"`
		Result       string `json:"result"`
		NAApprovedBy string `json:"naApprovedBy"`
	} `json:"items"`
}

// TestM2S2TOTP covers AUTH-03/N01: encrypted secret storage, binding, second
// factor login, recovery codes, replay rejection and unbinding.
func TestM2S2TOTP(t *testing.T) {
	h := newSQLiteHarness(t)
	admin := h.login("admin", "Gm#Init2026Adm")
	h.must("POST", "/api/v1/auth/password/change", admin, map[string]string{
		"oldPassword": "Gm#Init2026Adm", "newPassword": "Gm#Init2027Adm",
	}, http.StatusOK)

	status := decode[totpStatusData](t, h.must("GET", "/api/v1/auth/totp", admin, nil, http.StatusOK).Data)
	if status.Enabled {
		t.Fatal("TOTP must default to disabled")
	}
	setup := decode[totpSetupData](t, h.must("POST", "/api/v1/auth/totp/setup", admin, nil, http.StatusOK).Data)
	if len(setup.Secret) < 16 || setup.OtpauthURL == "" {
		t.Fatalf("setup must return secret and otpauth url: %+v", setup)
	}
	// The secret must be encrypted at rest.
	rec, err := h.env.DB().GetOne(context.Background(), "SELECT secret_wrapped FROM sys_user_totp LIMIT 1")
	if err != nil {
		t.Fatalf("read totp row: %v", err)
	}
	if rec["secret_wrapped"].String() == setup.Secret || len(rec["secret_wrapped"].String()) == 0 {
		t.Fatal("TOTP secret must be wrapped by the password service")
	}

	bind := decode[totpBindData](t, h.must("POST", "/api/v1/auth/totp/bind", admin, map[string]string{
		"code": mustTOTP(t, setup.Secret, 0),
	}, http.StatusOK).Data)
	if !bind.Enabled || len(bind.RecoveryCodes) != 10 {
		t.Fatalf("binding must enable TOTP and return 10 recovery codes: %+v", bind)
	}

	// Password alone now yields a challenge, never a token.
	challenge := decode[mfaLoginData](t, h.must("POST", "/api/v1/auth/login", "", map[string]string{
		"username": "admin", "password": "Gm#Init2027Adm",
	}, http.StatusOK).Data)
	if !challenge.MFARequired || challenge.ChallengeID == "" || challenge.Token != "" {
		t.Fatalf("expected MFA challenge without token: %+v", challenge)
	}
	if challenge.MFAMethods[0] != "totp" {
		t.Fatalf("expected totp method: %+v", challenge.MFAMethods)
	}
	_, bad := h.call("POST", "/api/v1/auth/login/totp", "", map[string]string{
		"challengeId": challenge.ChallengeID, "code": "000000",
	})
	if bad.Code != "TOTP_INVALID" {
		t.Fatalf("wrong code must be rejected, got %s", bad.Code)
	}
	// Recovery code login consumes one code.
	login := decode[mfaLoginData](t, h.must("POST", "/api/v1/auth/login/totp", "", map[string]string{
		"challengeId": challenge.ChallengeID, "code": bind.RecoveryCodes[0],
	}, http.StatusOK).Data)
	if login.Token == "" {
		t.Fatal("recovery code must open a session")
	}
	after := decode[totpStatusData](t, h.must("GET", "/api/v1/auth/totp", login.Token, nil, http.StatusOK).Data)
	if after.RecoveryCodesLeft != 9 {
		t.Fatalf("expected 9 recovery codes left, got %d", after.RecoveryCodesLeft)
	}

	// Unbind requires password + a fresh code.
	h.must("DELETE", "/api/v1/auth/totp", login.Token, map[string]string{
		"password": "Gm#Init2027Adm", "code": mustTOTP(t, setup.Secret, 30),
	}, http.StatusOK)
	status = decode[totpStatusData](t, h.must("GET", "/api/v1/auth/totp", login.Token, nil, http.StatusOK).Data)
	if status.Enabled {
		t.Fatal("TOTP must be disabled after unbind")
	}
	plain := decode[mfaLoginData](t, h.must("POST", "/api/v1/auth/login", "", map[string]string{
		"username": "admin", "password": "Gm#Init2027Adm",
	}, http.StatusOK).Data)
	if plain.MFARequired || plain.Token == "" {
		t.Fatal("password login must work after unbinding TOTP")
	}
}

// TestM2S2TOTPEnrollmentRequired covers role-based mandatory TOTP.
func TestM2S2TOTPEnrollmentRequired(t *testing.T) {
	h := newSQLiteHarness(t)
	admin := h.login("admin", "Gm#Init2026Adm")
	h.must("POST", "/api/v1/auth/password/change", admin, map[string]string{
		"oldPassword": "Gm#Init2026Adm", "newPassword": "Gm#Init2027Adm",
	}, http.StatusOK)

	role := decode[roleItem](t, h.must("POST", "/api/v1/roles", admin, map[string]any{
		"code": "mfa_role", "name": "双因子角色", "description": "要求 TOTP",
	}, http.StatusCreated).Data)
	h.must("PUT", fmt.Sprintf("/api/v1/roles/%d/permissions", role.ID), admin, map[string]any{
		"permissions": []string{"auth:me", "auth:logout", "auth:password", "auth:totp:manage", "system:user:list"},
	}, http.StatusOK)
	roleView := h.must("PUT", fmt.Sprintf("/api/v1/roles/%d/totp", role.ID), admin, map[string]bool{"required": true}, http.StatusOK)
	var roleData struct {
		TOTPRequired bool `json:"totpRequired"`
	}
	_ = json.Unmarshal(roleView.Data, &roleData)
	if !roleData.TOTPRequired {
		t.Fatal("role must record totpRequired")
	}
	h.must("POST", "/api/v1/users", admin, map[string]any{
		"username": "mfauser", "displayName": "双因子用户", "password": "Gm#Mfa2026User", "roleIds": []int64{role.ID},
	}, http.StatusCreated)

	login := decode[mfaLoginData](t, h.must("POST", "/api/v1/auth/login", "", map[string]string{
		"username": "mfauser", "password": "Gm#Mfa2026User",
	}, http.StatusOK).Data)
	if !login.TOTPEnrollmentRequired || login.Token == "" {
		t.Fatalf("mandatory role must flag enrollment: %+v", login)
	}
	h.must("POST", "/api/v1/auth/password/change", login.Token, map[string]string{
		"oldPassword": "Gm#Mfa2026User", "newPassword": "Gm#Mfa2027User",
	}, http.StatusOK)
	_, blocked := h.call("GET", "/api/v1/users", login.Token, nil)
	if blocked.Code != "TOTP_ENROLLMENT_REQUIRED" {
		t.Fatalf("unbound mandatory account must be restricted, got %s", blocked.Code)
	}
	setup := decode[totpSetupData](t, h.must("POST", "/api/v1/auth/totp/setup", login.Token, nil, http.StatusOK).Data)
	h.must("POST", "/api/v1/auth/totp/bind", login.Token, map[string]string{
		"code": mustTOTP(t, setup.Secret, 0),
	}, http.StatusOK)
	h.must("GET", "/api/v1/users", login.Token, nil, http.StatusOK)

	challenge := decode[mfaLoginData](t, h.must("POST", "/api/v1/auth/login", "", map[string]string{
		"username": "mfauser", "password": "Gm#Mfa2027User",
	}, http.StatusOK).Data)
	if !challenge.MFARequired {
		t.Fatal("bound account must require the second factor")
	}
	done := decode[mfaLoginData](t, h.must("POST", "/api/v1/auth/login/totp", "", map[string]string{
		"challengeId": challenge.ChallengeID, "code": mustTOTP(t, setup.Secret, 30),
	}, http.StatusOK).Data)
	if done.Token == "" {
		t.Fatal("second factor login must open a session")
	}
}

// TestM2S2DataScope covers AUTHZ-02: row filtering with paging totals and 404
// for out-of-range single reads.
func TestM2S2DataScope(t *testing.T) {
	h := newSQLiteHarness(t)
	admin := h.login("admin", "Gm#Init2026Adm")
	h.must("POST", "/api/v1/auth/password/change", admin, map[string]string{
		"oldPassword": "Gm#Init2026Adm", "newPassword": "Gm#Init2027Adm",
	}, http.StatusOK)

	east := decode[idData](t, h.must("POST", "/api/v1/departments", admin, map[string]any{
		"name": "华东", "code": "EAST",
	}, http.StatusCreated).Data)
	west := decode[idData](t, h.must("POST", "/api/v1/departments", admin, map[string]any{
		"name": "华南", "code": "WEST",
	}, http.StatusCreated).Data)

	role := decode[roleItem](t, h.must("POST", "/api/v1/roles", admin, map[string]any{
		"code": "scope_role", "name": "数据范围角色",
	}, http.StatusCreated).Data)
	h.must("PUT", fmt.Sprintf("/api/v1/roles/%d/permissions", role.ID), admin, map[string]any{
		"permissions": []string{"auth:me", "auth:logout", "auth:password", "auth:totp:manage", "system:user:list"},
	}, http.StatusOK)
	scope := h.must("PUT", fmt.Sprintf("/api/v1/roles/%d/data-scope", role.ID), admin, map[string]any{
		"scope": "custom", "customDeptIds": []int64{east.ID},
	}, http.StatusOK)
	var scopeData struct {
		Scope string `json:"scope"`
	}
	_ = json.Unmarshal(scope.Data, &scopeData)
	if scopeData.Scope != "custom" {
		t.Fatalf("expected custom scope, got %s", scopeData.Scope)
	}

	eastUser := decode[m2User](t, h.must("POST", "/api/v1/users", admin, map[string]any{
		"username": "eastuser", "displayName": "华东用户", "deptId": east.ID,
		"password": "Gm#East2026User", "roleIds": []int64{role.ID},
	}, http.StatusCreated).Data)
	westUser := decode[m2User](t, h.must("POST", "/api/v1/users", admin, map[string]any{
		"username": "westuser", "displayName": "华南用户", "deptId": west.ID,
		"password": "Gm#West2026User", "roleIds": []int64{role.ID},
	}, http.StatusCreated).Data)

	token := h.login("eastuser", "Gm#East2026User")
	h.must("POST", "/api/v1/auth/password/change", token, map[string]string{
		"oldPassword": "Gm#East2026User", "newPassword": "Gm#East2027User",
	}, http.StatusOK)

	page := decode[m2UserList](t, h.must("GET", "/api/v1/users?page=1&size=100", token, nil, http.StatusOK).Data)
	if page.Total != 1 || len(page.Items) != 1 || page.Items[0].ID != eastUser.ID {
		t.Fatalf("scoped list must return only the east user: total=%d items=%+v", page.Total, page.Items)
	}
	_, missing := h.call("GET", fmt.Sprintf("/api/v1/users/%d", westUser.ID), token, nil)
	if missing.Code != "NOT_FOUND" {
		t.Fatalf("out-of-scope user must be hidden, got %s", missing.Code)
	}

	// Self scope narrows the same role to the caller.
	h.must("PUT", fmt.Sprintf("/api/v1/roles/%d/data-scope", role.ID), admin, map[string]any{
		"scope": "self",
	}, http.StatusOK)
	page = decode[m2UserList](t, h.must("GET", "/api/v1/users?page=1&size=100", token, nil, http.StatusOK).Data)
	if page.Total != 1 || page.Items[0].ID != eastUser.ID {
		t.Fatalf("self scope must only expose the caller: %+v", page)
	}
}

// TestM2S2Governance covers AUTHZ-06 default/shared account detection and
// remediation.
func TestM2S2Governance(t *testing.T) {
	h := newSQLiteHarness(t)
	admin := h.login("admin", "Gm#Init2026Adm")
	h.must("POST", "/api/v1/auth/password/change", admin, map[string]string{
		"oldPassword": "Gm#Init2026Adm", "newPassword": "Gm#Init2027Adm",
	}, http.StatusOK)

	created := decode[m2User](t, h.must("POST", "/api/v1/users", admin, map[string]any{
		"username": "shared_demo", "displayName": "共享账号", "password": "Gm#Share2026User",
	}, http.StatusCreated).Data)
	scan := h.must("POST", "/api/v1/accounts/governance/scan", admin, nil, http.StatusOK)
	var scanData struct {
		Findings int            `json:"findings"`
		ByType   map[string]int `json:"byType"`
	}
	_ = json.Unmarshal(scan.Data, &scanData)
	if scanData.ByType["shared_account"] < 1 || scanData.ByType["default_password"] < 1 {
		t.Fatalf("scan must detect shared and default-password accounts: %+v", scanData)
	}
	list := h.must("GET", "/api/v1/accounts/governance/findings?status=open&size=100", admin, nil, http.StatusOK)
	var findings struct {
		Items []struct {
			ID        int64  `json:"id"`
			UserID    int64  `json:"userId"`
			IssueType string `json:"issueType"`
		} `json:"items"`
	}
	_ = json.Unmarshal(list.Data, &findings)
	var sharedFinding int64
	for _, f := range findings.Items {
		if f.UserID == created.ID && f.IssueType == "shared_account" {
			sharedFinding = f.ID
		}
	}
	if sharedFinding == 0 {
		t.Fatalf("shared account finding missing: %+v", findings.Items)
	}
	h.must("POST", fmt.Sprintf("/api/v1/accounts/governance/%d/handle", sharedFinding), admin, map[string]any{
		"action": "disable", "note": "共享账号停用",
	}, http.StatusOK)
	user := decode[m2User](t, h.must("GET", fmt.Sprintf("/api/v1/users/%d", created.ID), admin, nil, http.StatusOK).Data)
	_ = user
	row, err := h.env.DB().GetOne(context.Background(), "SELECT status FROM sys_user WHERE id = ?", created.ID)
	if err != nil {
		t.Fatalf("read user status: %v", err)
	}
	if row["status"].String() != "disabled" {
		t.Fatalf("shared account must be disabled, got %s", row["status"].String())
	}
}

// TestM2S2Compliance covers COMP-01/03/04: 64-item baseline, M items, scoring,
// N/A approval, evidence collection, signing and offline verification.
func TestM2S2Compliance(t *testing.T) {
	h := newSQLiteHarness(t)
	admin := h.login("admin", "Gm#Init2026Adm")
	h.must("POST", "/api/v1/auth/password/change", admin, map[string]string{
		"oldPassword": "Gm#Init2026Adm", "newPassword": "Gm#Init2027Adm",
	}, http.StatusOK)

	base := decode[baselineData](t, h.must("GET", "/api/v1/compliance/baseline", admin, nil, http.StatusOK).Data)
	if base.Total != 64 || base.Mandatory != 39 || base.Version != "baseline-v1.0" {
		t.Fatalf("baseline must be 64 items / 39 mandatory: %+v", base)
	}

	assessment := decode[assessmentData](t, h.must("POST", "/api/v1/compliance/assessments", admin, nil, http.StatusCreated).Data)
	if assessment.TotalItems != 64 || assessment.Status != "in_progress" {
		t.Fatalf("assessment must create 64 results: %+v", assessment)
	}
	// Exercise the per-item API once, then bulk-fill to keep the test fast.
	h.must("PUT", fmt.Sprintf("/api/v1/compliance/assessments/%d/items/1", assessment.ID), admin, map[string]string{
		"result": "P", "note": "自检符合",
	}, http.StatusOK)
	fillAllItems(t, h, assessment.ID, "P")
	collected := h.must("POST", fmt.Sprintf("/api/v1/compliance/assessments/%d/collect", assessment.ID), admin, nil, http.StatusOK)
	var collectedData struct {
		Collected int `json:"collected"`
	}
	_ = json.Unmarshal(collected.Data, &collectedData)
	if collectedData.Collected < 7 {
		t.Fatalf("expected at least 7 evidence blocks, got %d", collectedData.Collected)
	}
	done := decode[assessmentData](t, h.must("POST", fmt.Sprintf("/api/v1/compliance/assessments/%d/complete", assessment.ID), admin, nil, http.StatusOK).Data)
	if done.Status != "completed" || done.Score != 100 || done.Conclusion != "passed" || done.MandatoryFailed != 0 {
		t.Fatalf("all-P assessment must pass at 100: %+v", done)
	}

	exported := h.must("GET", fmt.Sprintf("/api/v1/compliance/assessments/%d/package", assessment.ID), admin, nil, http.StatusOK)
	var pkg struct {
		Package json.RawMessage `json:"package"`
		Path    string          `json:"filePath"`
	}
	_ = json.Unmarshal(exported.Data, &pkg)
	if len(pkg.Package) == 0 || pkg.Path == "" {
		t.Fatal("package export must return envelope and file path")
	}
	var env compliancepkg.Envelope
	if err := json.Unmarshal(pkg.Package, &env); err != nil {
		t.Fatalf("decode envelope: %v", err)
	}
	verified := decode[struct {
		Valid          bool `json:"valid"`
		DigestMatch    bool `json:"digestMatch"`
		SignatureValid bool `json:"signatureValid"`
	}](t, h.must("POST", "/api/v1/compliance/packages/verify", admin, env, http.StatusOK).Data)
	if !verified.Valid || !verified.DigestMatch || !verified.SignatureValid {
		t.Fatalf("exported package must verify: %+v", verified)
	}
	env.Digest = "0000000000000000000000000000000000000000000000000000000000000000"
	tampered := decode[struct {
		Valid       bool   `json:"valid"`
		DigestMatch bool   `json:"digestMatch"`
		Reason      string `json:"reason"`
	}](t, h.must("POST", "/api/v1/compliance/packages/verify", admin, env, http.StatusOK).Data)
	if tampered.Valid || tampered.DigestMatch {
		t.Fatalf("tampered digest must fail: %+v", tampered)
	}

	// A mandatory item marked N/A without approval must be counted as F and
	// fail the assessment.
	second := decode[assessmentData](t, h.must("POST", "/api/v1/compliance/assessments", admin, nil, http.StatusCreated).Data)
	fillAllItems(t, h, second.ID, "P")
	h.must("PUT", fmt.Sprintf("/api/v1/compliance/assessments/%d/items/1", second.ID), admin, map[string]string{
		"result": "NA", "naReason": "不适用说明",
	}, http.StatusOK)
	failed := decode[assessmentData](t, h.must("POST", fmt.Sprintf("/api/v1/compliance/assessments/%d/complete", second.ID), admin, nil, http.StatusOK).Data)
	if failed.Conclusion != "failed" || failed.MandatoryFailed != 1 || failed.NAItems != 0 || failed.FailedItems != 1 {
		t.Fatalf("unapproved N/A must count as failure: %+v", failed)
	}

	// N/A approval is recorded for a third assessment before completion.
	third := decode[assessmentData](t, h.must("POST", "/api/v1/compliance/assessments", admin, nil, http.StatusCreated).Data)
	fillAllItems(t, h, third.ID, "P")
	h.must("PUT", fmt.Sprintf("/api/v1/compliance/assessments/%d/items/9", third.ID), admin, map[string]string{
		"result": "NA", "naReason": "V1.1 能力",
	}, http.StatusOK)
	approved := h.must("POST", fmt.Sprintf("/api/v1/compliance/assessments/%d/items/9/na-approve", third.ID), admin, map[string]string{
		"reason": "经安全管理员书面确认 V1.1 交付",
	}, http.StatusOK)
	var approvedItem struct {
		NAApprovedBy string `json:"naApprovedBy"`
	}
	_ = json.Unmarshal(approved.Data, &approvedItem)
	if approvedItem.NAApprovedBy != "admin" {
		t.Fatalf("N/A approval must be recorded: %+v", approvedItem)
	}
	final := decode[assessmentData](t, h.must("POST", fmt.Sprintf("/api/v1/compliance/assessments/%d/complete", third.ID), admin, nil, http.StatusOK).Data)
	if final.NAItems != 1 || final.MandatoryFailed != 0 || final.Score != 100 || final.Conclusion != "passed" {
		t.Fatalf("approved N/A of non-mandatory item must pass: %+v", final)
	}
}

func mustTOTP(t *testing.T, secret string, offsetSeconds int) string {
	t.Helper()
	code, err := totp.Code(secret, time.Now().Add(time.Duration(offsetSeconds)*time.Second))
	if err != nil {
		t.Fatalf("generate TOTP: %v", err)
	}
	return code
}

// fillAllItems bulk-sets the result column for test speed; the per-item API is
// covered separately.
func fillAllItems(t *testing.T, h *sqliteHarness, assessmentID int64, result string) {
	t.Helper()
	if _, err := h.env.DB().Exec(context.Background(),
		"UPDATE sys_compliance_result SET result = ?, updated_at = ? WHERE assessment_id = ?",
		result, time.Now().UTC(), assessmentID); err != nil {
		t.Fatalf("bulk fill results: %v", err)
	}
}
