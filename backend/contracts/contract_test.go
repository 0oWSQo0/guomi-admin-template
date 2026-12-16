package contracts

import (
	"os"
	"strings"
	"testing"
)

// TestGeneratedTSInSync prevents contract drift: the checked-in TypeScript
// module must be exactly what the generator renders from openapi.yaml. When
// this fails run `cd backend && go run ./cmd/gencontract` (BL-005 / BL-068).
func TestGeneratedTSInSync(t *testing.T) {
	want, err := GeneratedTS()
	if err != nil {
		t.Fatalf("render ts: %v", err)
	}
	got, err := os.ReadFile("../../frontend/src/lib/api/contract.generated.ts")
	if err != nil {
		t.Fatalf("read generated ts: %v", err)
	}
	if string(got) != string(want) {
		t.Fatal("前端契约类型已漂移，请运行 go run ./cmd/gencontract")
	}
}

func TestVersionAndDigest(t *testing.T) {
	if Version() == "" {
		t.Fatal("contract version must be parsed from openapi.yaml")
	}
	if len(SHA256()) != 64 {
		t.Fatalf("unexpected digest: %q", SHA256())
	}
	routes, err := Routes()
	if err != nil || len(routes) == 0 {
		t.Fatalf("routes: %v %d", err, len(routes))
	}
	if !strings.Contains(strings.Join(routes, "\n"), "GET /api/v1/contract") {
		t.Fatal("debug contract route must be declared")
	}
}

// TestGeneratedDTOsCoverSchemas guarantees every component schema becomes a TS
// DTO, so the frontend can stop hand-writing request/response types
// (BL-005 / BL-068 / D-11).
func TestGeneratedDTOsCoverSchemas(t *testing.T) {
	schemas, err := Schemas()
	if err != nil || len(schemas) == 0 {
		t.Fatalf("schemas: %v %d", err, len(schemas))
	}
	ts, err := GeneratedTS()
	if err != nil {
		t.Fatalf("render ts: %v", err)
	}
	text := string(ts)
	for _, name := range schemas {
		if !strings.Contains(text, "interface "+name+" ") && !strings.Contains(text, "type "+name+" =") {
			t.Fatalf("schema %s 未生成 TS DTO", name)
		}
	}
	for _, required := range []string{"CryptoAlert", "CryptoAlertStatus", "ModuleInfo", "ModuleRouteInfo"} {
		if !strings.Contains(text, "interface "+required+" ") && !strings.Contains(text, "type "+required+" =") {
			t.Fatalf("缺少关键 DTO %s", required)
		}
	}
	if !strings.Contains(text, "status: CryptoAlertStatus") {
		t.Fatal("DTO 未引用枚举类型")
	}
}

// TestFrontendDoesNotHandWriteContractTypes enforces the single-source rule:
// types that exist in the generated module must not be re-declared by hand.
func TestFrontendDoesNotHandWriteContractTypes(t *testing.T) {
	schemas, err := Schemas()
	if err != nil {
		t.Fatalf("schemas: %v", err)
	}
	raw, err := os.ReadFile("../../frontend/src/lib/api/types.ts")
	if err != nil {
		t.Fatalf("read types.ts: %v", err)
	}
	text := string(raw)
	// LoginResult/Profile carry UI-only extensions (MFA challenge、布局合并)
	// that are still wider than the published schema; they are tracked for the
	// next DTO migration pass instead of being silently duplicated.
	legacy := map[string]bool{"LoginResult": true, "Profile": true}
	for _, name := range schemas {
		if legacy[name] {
			continue
		}
		direct := "export type " + name + " = {"
		iface := "export interface " + name + " "
		if strings.Contains(text, direct) || strings.Contains(text, iface) {
			t.Errorf("types.ts 仍手写 %s，请改为 re-export contract.generated", name)
		}
	}
	for _, migrated := range []string{"CryptoAlert", "CryptoAlertStatus", "ModuleInfo"} {
		if !strings.Contains(text, "from './contract.generated'") {
			t.Fatal("types.ts 必须从 contract.generated 导入 DTO")
		}
		if !strings.Contains(text, migrated) {
			t.Fatalf("%s 必须改为生成类型", migrated)
		}
	}
}
