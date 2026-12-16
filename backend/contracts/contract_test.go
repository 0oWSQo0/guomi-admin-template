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
