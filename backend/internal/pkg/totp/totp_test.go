package totp

import (
	"testing"
	"time"
)

// RFC 6238 SHA-1 reference secret (ASCII "12345678901234567890").
const rfcSecret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ"

func TestCodeMatchesRFC6238Vector(t *testing.T) {
	code, err := Code(rfcSecret, time.Unix(59, 0))
	if err != nil {
		t.Fatalf("code: %v", err)
	}
	// RFC 6238 8-digit vector 94287082 truncated to the 6-digit profile.
	if code != "287082" {
		t.Fatalf("unexpected code %q", code)
	}
}

func TestValidateWindowAndStep(t *testing.T) {
	now := time.Unix(1_700_000_000, 0)
	next, err := Code(rfcSecret, now.Add(30*time.Second))
	if err != nil {
		t.Fatalf("code: %v", err)
	}
	step, drift, ok := Validate(rfcSecret, next, now, 1)
	if !ok || drift != 1 || step != Step(now)+1 {
		t.Fatalf("expected next-step acceptance: ok=%v drift=%d step=%d", ok, drift, step)
	}
	far, _ := Code(rfcSecret, now.Add(3*time.Minute))
	if _, _, ok := Validate(rfcSecret, far, now, 1); ok {
		t.Fatal("code outside the window must be rejected")
	}
	if _, _, ok := Validate(rfcSecret, "12345", now, 1); ok {
		t.Fatal("short code must be rejected")
	}
}

func TestGenerateSecretRoundTrip(t *testing.T) {
	secret, err := GenerateSecret()
	if err != nil {
		t.Fatalf("secret: %v", err)
	}
	if len(secret) != 32 {
		t.Fatalf("expected 32 base32 chars, got %d", len(secret))
	}
	now := time.Now()
	code, err := Code(secret, now)
	if err != nil {
		t.Fatalf("code: %v", err)
	}
	if _, _, ok := Validate(secret, code, now, 0); !ok {
		t.Fatal("generated secret must validate its own code")
	}
}
