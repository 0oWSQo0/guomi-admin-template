package compliancepkg

import (
	"encoding/base64"
	"encoding/json"
	"testing"

	"gmcms.local/server/internal/pkg/config"
	"gmcms.local/server/internal/pkg/cryptosvc"
)

// TestVerifyPrettyPrintedPackage reproduces D-03: the package is stored with
// indentation, so the digest must be computed over canonical payload bytes.
func TestVerifyPrettyPrintedPackage(t *testing.T) {
	svc, err := cryptosvc.New(config.CryptoConfig{Provider: "soft", KeyDir: t.TempDir(), PasswordIter: 10000}, "test")
	if err != nil {
		t.Fatalf("crypto: %v", err)
	}
	payload := []byte(`{"packageId":"cmp-1","assessmentId":1,"items":[{"id":58,"title":"映射"}]}`)
	digest := Digest(svc, payload)
	sig, err := svc.Sign(cryptosvc.PurposeAuditSign, []byte(digest))
	if err != nil {
		t.Fatalf("sign: %v", err)
	}
	env := &Envelope{
		Payload: payload, Digest: digest,
		Signature: base64.StdEncoding.EncodeToString(sig), Algorithm: Algorithm,
	}
	if res := Verify(svc, env); !res.Valid {
		t.Fatalf("compact envelope must verify: %+v", res)
	}
	pretty, err := json.MarshalIndent(env, "", "  ")
	if err != nil {
		t.Fatalf("marshal: %v", err)
	}
	parsed, err := ParseEnvelope(pretty)
	if err != nil {
		t.Fatalf("parse: %v", err)
	}
	if res := Verify(svc, parsed); !res.Valid || !res.DigestMatch {
		t.Fatalf("pretty-printed package must still verify: %+v", res)
	}
	tampered := *parsed
	tampered.Payload = []byte(`{"packageId":"cmp-1","assessmentId":1,"items":[]}`)
	if res := Verify(svc, &tampered); res.Valid {
		t.Fatalf("tampered payload must fail: %+v", res)
	}
}
