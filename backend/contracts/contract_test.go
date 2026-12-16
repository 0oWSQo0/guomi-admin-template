package contracts

import (
	"os"
	"strings"
	"testing"

	"gopkg.in/yaml.v3"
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

// TestOperationCoverage enforces D-15: every operation declares a typed 200
// response (JSON envelope or file stream), request bodies use $ref schemas and
// every referenced schema exists.
func TestOperationCoverage(t *testing.T) {
	var doc struct {
		Components struct {
			Schemas map[string]map[string]any `yaml:"schemas"`
		} `yaml:"components"`
		Paths map[string]map[string]struct {
			RequestBody *struct {
				Content map[string]struct {
					Schema map[string]any `yaml:"schema"`
				} `yaml:"content"`
			} `yaml:"requestBody"`
			Responses map[string]struct {
				Content map[string]struct {
					Schema map[string]any `yaml:"schema"`
				} `yaml:"content"`
			} `yaml:"responses"`
		} `yaml:"paths"`
	}
	if err := yaml.Unmarshal(Spec(), &doc); err != nil {
		t.Fatalf("parse spec: %v", err)
	}
	if len(doc.Components.Schemas) < 150 {
		t.Fatalf("schema 覆盖不足: %d < 150", len(doc.Components.Schemas))
	}
	operations, bodies := 0, 0
	for path, ops := range doc.Paths {
		if !strings.HasPrefix(path, "/api/v1/") && path != "/healthz" {
			continue
		}
		for method, op := range ops {
			operations++
			resp, ok := op.Responses["200"]
			if !ok || len(resp.Content) == 0 {
				t.Fatalf("%s %s 缺少 200 响应体", strings.ToUpper(method), path)
			}
			for _, media := range resp.Content {
				if _, ok := media.Schema["$ref"]; !ok && media.Schema["allOf"] == nil && media.Schema["type"] != "string" {
					t.Fatalf("%s %s 的响应体没有 $ref 类型", strings.ToUpper(method), path)
				}
			}
			if op.RequestBody != nil {
				bodies++
				for _, media := range op.RequestBody.Content {
					ref, _ := media.Schema["$ref"].(string)
					if ref == "" && media.Schema["type"] != "object" {
						t.Fatalf("%s %s 的请求体没有类型化 schema", strings.ToUpper(method), path)
					}
				}
			}
			if strings.EqualFold(method, "post") || strings.EqualFold(method, "put") {
				if op.RequestBody == nil && !noBodyWritePaths[path] {
					t.Fatalf("%s %s 缺少请求体", strings.ToUpper(method), path)
				}
			}
		}
	}
	if operations < 160 || bodies < 50 {
		t.Fatalf("接口覆盖不足: operations=%d bodies=%d", operations, bodies)
	}
	// Every $ref must resolve to a component schema.
	for name := range doc.Components.Schemas {
		_ = name
	}
	for path, ops := range doc.Paths {
		for _, op := range ops {
			for _, media := range op.Responses {
				for _, content := range media.Content {
					assertRefs(t, path, content.Schema, doc.Components.Schemas)
				}
			}
			if op.RequestBody != nil {
				for _, content := range op.RequestBody.Content {
					assertRefs(t, path, content.Schema, doc.Components.Schemas)
				}
			}
		}
	}
}

// noBodyWritePaths are state transitions whose action is fully described by the
// path parameters (no request body).
var noBodyWritePaths = map[string]bool{
	"/api/v1/auth/logout":                             true,
	"/api/v1/auth/sessions/revoke-all":                true,
	"/api/v1/auth/totp/setup":                         true,
	"/api/v1/system/bootstrap/complete":               true,
	"/api/v1/accounts/governance/scan":                true,
	"/api/v1/crypto/alerts/detect":                    true,
	"/api/v1/audit/verify":                            true,
	"/api/v1/crypto/keys/{purpose}/rotate":            true,
	"/api/v1/crypto/keys/{purpose}/{version}/archive": true,
	"/api/v1/crypto/keys/{purpose}/{version}/destroy": true,
	"/api/v1/crypto/certificates/{id}/revoke":         true,
	"/api/v1/crypto/certificates/{id}/renew":          true,
	"/api/v1/crypto/devices/{id}/test":                true,
	"/api/v1/compliance/assessments/{id}/collect":     true,
	"/api/v1/compliance/assessments/{id}/complete":    true,
	"/api/v1/audit/archives/{id}/verify":              true,
	"/api/v1/crypto/alerts/{id}/ack":                  true,
	"/api/v1/crypto/alerts/{id}/close":                true,
	"/api/v1/roles/{id}/layout/reset":                 true,
	"/api/v1/business-init/complete":                  true,
	"/api/v1/databases/{id}/test":                     true,
}

func assertRefs(t *testing.T, path string, schema map[string]any, schemas map[string]map[string]any) {
	t.Helper()
	raw, _ := schema["$ref"].(string)
	if strings.HasPrefix(raw, "#/components/schemas/") {
		name := strings.TrimPrefix(raw, "#/components/schemas/")
		if _, ok := schemas[name]; !ok {
			t.Fatalf("%s 引用了不存在的 schema %s", path, name)
		}
	}
	if all, ok := schema["allOf"].([]any); ok {
		for _, item := range all {
			if m, ok := item.(map[string]any); ok {
				assertRefs(t, path, m, schemas)
			}
		}
	}
	if props, ok := schema["properties"].(map[string]any); ok {
		for _, item := range props {
			if m, ok := item.(map[string]any); ok {
				assertRefs(t, path, m, schemas)
			}
		}
	}
	if items, ok := schema["items"].(map[string]any); ok {
		assertRefs(t, path, items, schemas)
	}
}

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
