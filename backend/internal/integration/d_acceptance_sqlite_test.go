package integration_test

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"strings"
	"testing"

	"gmcms.local/server/internal/pkg/compliancepkg"
)

// TestD01InstallForcesInitialPasswordChange covers D-01: the bootstrap and the
// web wizard both persist must_change_password=1, login advertises it and every
// business API is blocked until the initial administrator rotates the password.
func TestD01InstallForcesInitialPasswordChange(t *testing.T) {
	h := newSQLiteHarness(t)

	env := h.must("POST", "/api/v1/auth/login", "", map[string]string{
		"username": "admin", "password": "Gm#Init2026Adm",
	}, http.StatusOK)
	login := decode[loginData](t, env.Data)
	if !login.MustChangePassword {
		t.Fatal("初始管理员登录必须返回 mustChangePassword=true")
	}
	flag, err := h.env.DB().GetValue(context.Background(),
		"SELECT must_change_password FROM sys_user WHERE username = 'admin'")
	if err != nil || flag.Int() != 1 {
		t.Fatalf("安装后 must_change_password 必须为 1: %v %v", flag, err)
	}
	blocked := h.must("GET", "/api/v1/users", login.Token, nil, http.StatusForbidden)
	if blocked.Code != "PASSWORD_CHANGE_REQUIRED" {
		t.Fatalf("未改密前业务接口必须被拦截，实际 %s", blocked.Code)
	}
	// Self-service endpoints stay reachable.
	h.must("GET", "/api/v1/auth/me", login.Token, nil, http.StatusOK)
	h.must("POST", "/api/v1/auth/password/change", login.Token, map[string]string{
		"oldPassword": "Gm#Init2026Adm", "newPassword": "Gm#Init2027Adm",
	}, http.StatusOK)
	h.must("GET", "/api/v1/users", login.Token, nil, http.StatusOK)
}

// TestD03OfflineEvidencePackage covers D-03: the package file on disk verifies
// unchanged, survives harmless re-formatting and fails on content tampering.
func TestD03OfflineEvidencePackage(t *testing.T) {
	h := newSQLiteHarness(t)
	token := h.login("admin", "Gm#Init2026Adm")
	h.must("POST", "/api/v1/auth/password/change", token, map[string]string{
		"oldPassword": "Gm#Init2026Adm", "newPassword": "Gm#Init2027Adm",
	}, http.StatusOK)

	assessment := decode[assessmentData](t, h.must("POST", "/api/v1/compliance/assessments", token, nil, http.StatusCreated).Data)
	fillAllItems(t, h, assessment.ID, "P")
	h.must("POST", fmt.Sprintf("/api/v1/compliance/assessments/%d/collect", assessment.ID), token, nil, http.StatusOK)
	h.must("POST", fmt.Sprintf("/api/v1/compliance/assessments/%d/complete", assessment.ID), token, nil, http.StatusOK)
	exported := decode[struct {
		Package compliancepkg.Envelope `json:"package"`
		Path    string                 `json:"filePath"`
	}](t, h.must("GET", fmt.Sprintf("/api/v1/compliance/assessments/%d/package", assessment.ID), token, nil, http.StatusOK).Data)
	if exported.Path == "" {
		t.Fatal("证据包必须落盘")
	}
	raw, err := os.ReadFile(exported.Path)
	if err != nil {
		t.Fatalf("读取证据包文件: %v", err)
	}
	// Verify the bytes exactly as they were written to disk (pretty-printed).
	env, err := compliancepkg.ParseEnvelope(raw)
	if err != nil {
		t.Fatalf("解析磁盘证据包: %v", err)
	}
	res := compliancepkg.Verify(h.env.Crypto, env)
	if !res.Valid || !res.DigestMatch || !res.SignatureValid {
		t.Fatalf("原样离线验签必须通过: %+v", res)
	}
	var payload compliancepkg.Payload
	if err := json.Unmarshal(env.Payload, &payload); err != nil {
		t.Fatalf("解析 payload: %v", err)
	}
	if len(payload.Items) != 64 || !payload.Items[57].MappingComplete {
		t.Fatalf("证据包必须携带第 58 项四方映射: %+v", payload.Items[57])
	}

	// Re-formatting the JSON must not break the digest.
	pretty, _ := json.MarshalIndent(env, "", "    ")
	reparsed, err := compliancepkg.ParseEnvelope(pretty)
	if err != nil {
		t.Fatalf("重新格式化后解析: %v", err)
	}
	if res2 := compliancepkg.Verify(h.env.Crypto, reparsed); !res2.Valid {
		t.Fatalf("空白重排不应破坏验签: %+v", res2)
	}

	// Changing the payload content invalidates the digest and the signature.
	tampered := *reparsed
	tampered.Payload = bytes.Replace(tampered.Payload, []byte("application-side baseline"), []byte("tampered baseline"), 1)
	res3 := compliancepkg.Verify(h.env.Crypto, &tampered)
	if res3.Valid || res3.DigestMatch || res3.SignatureValid {
		t.Fatalf("篡改 payload 必须验签失败: %+v", res3)
	}
}

// TestD05ComplianceFourWayMapping covers D-05: every indicator carries the
// 等保/密评 control clause, config item, implementation and evidence route, and
// baseline item 58 itself satisfies the mapping.
func TestD05ComplianceFourWayMapping(t *testing.T) {
	h := newSQLiteHarness(t)
	token := h.login("admin", "Gm#Init2026Adm")
	h.must("POST", "/api/v1/auth/password/change", token, map[string]string{
		"oldPassword": "Gm#Init2026Adm", "newPassword": "Gm#Init2027Adm",
	}, http.StatusOK)

	type mappedItem struct {
		ID              int      `json:"id"`
		DengbaoControls []string `json:"dengbaoControls"`
		MipingControls  []string `json:"mipingControls"`
		ConfigItems     []string `json:"configItems"`
		Implementations []string `json:"implementations"`
		EvidenceRefs    []string `json:"evidenceRefs"`
		MappingComplete bool     `json:"mappingComplete"`
	}
	base := decode[struct {
		Total int          `json:"total"`
		Items []mappedItem `json:"items"`
	}](t, h.must("GET", "/api/v1/compliance/baseline", token, nil, http.StatusOK).Data)
	if base.Total != 64 || len(base.Items) != 64 {
		t.Fatalf("基线必须为 64 项: %+v", base.Total)
	}
	missing := []int{}
	for _, it := range base.Items {
		if !it.MappingComplete || len(it.DengbaoControls) == 0 || len(it.MipingControls) == 0 ||
			len(it.ConfigItems) == 0 || len(it.Implementations) == 0 || len(it.EvidenceRefs) == 0 {
			missing = append(missing, it.ID)
		}
	}
	if len(missing) > 0 {
		t.Fatalf("以下指标缺少四方映射: %v", missing)
	}
	var item58 *mappedItem
	for i := range base.Items {
		if base.Items[i].ID == 58 {
			item58 = &base.Items[i]
		}
	}
	if item58 == nil || !item58.MappingComplete || len(item58.EvidenceRefs) == 0 {
		t.Fatalf("基线第 58 项自身必须满足四方映射: %+v", item58)
	}
	if !strings.Contains(strings.Join(item58.EvidenceRefs, ","), "/api/v1/compliance/baseline") {
		t.Fatalf("第 58 项证据跳转必须指向映射视图: %+v", item58.EvidenceRefs)
	}
}

// TestBL005ContractSingleSource covers BL-005/BL-068: the debug endpoints serve
// the same embedded contract that generated the frontend types.
func TestBL005ContractSingleSource(t *testing.T) {
	h := newSQLiteHarness(t)
	info := decode[struct {
		Version  string `json:"version"`
		SHA256   string `json:"sha256"`
		SpecPath string `json:"specPath"`
		Routes   int    `json:"routes"`
	}](t, h.must("GET", "/api/v1/contract", "", nil, http.StatusOK).Data)
	if info.Version == "" || len(info.SHA256) != 64 || info.SpecPath != "/openapi.yaml" || info.Routes == 0 {
		t.Fatalf("契约调试信息异常: %+v", info)
	}
	status, _, raw := h.rawRequest("GET", "/openapi.yaml", "", nil, nil)
	if status != http.StatusOK || !bytes.Contains(raw, []byte("/api/v1/contract")) ||
		!bytes.Contains(raw, []byte("openapi: 3.0.3")) {
		t.Fatalf("OpenAPI 原文调试入口异常: %d", status)
	}
	generated, err := os.ReadFile("../../../frontend/src/lib/api/contract.generated.ts")
	if err != nil {
		t.Fatalf("读取生成的契约类型: %v", err)
	}
	if !strings.Contains(string(generated), info.SHA256) || !strings.Contains(string(generated), info.Version) {
		t.Fatalf("前端生成类型与契约摘要不一致，请运行 go run ./cmd/gencontract")
	}
}
