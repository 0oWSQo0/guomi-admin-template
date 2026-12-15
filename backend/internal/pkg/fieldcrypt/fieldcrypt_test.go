package fieldcrypt

import (
	"strings"
	"testing"

	"gmcms.local/server/internal/pkg/config"
	"gmcms.local/server/internal/pkg/cryptosvc"
)

func newCrypto(t *testing.T) cryptosvc.Service {
	t.Helper()
	svc, err := cryptosvc.New(config.CryptoConfig{Provider: "soft", KeyDir: t.TempDir(), PasswordIter: 10000}, "test")
	if err != nil {
		t.Fatalf("crypto: %v", err)
	}
	return svc
}

func TestEncryptDecryptRoundTrip(t *testing.T) {
	m := New(newCrypto(t))
	cipher, err := m.Encrypt(FieldUserPhone, "13800138000")
	if err != nil {
		t.Fatalf("encrypt: %v", err)
	}
	if !strings.HasPrefix(cipher, "v1.field_encrypt.") {
		t.Fatalf("ciphertext must carry the envelope version, got %q", cipher)
	}
	if strings.Contains(cipher, "13800138000") {
		t.Fatal("ciphertext must not contain plaintext")
	}
	plain, err := m.Decrypt(FieldUserPhone, cipher)
	if err != nil {
		t.Fatalf("decrypt: %v", err)
	}
	if plain != "13800138000" {
		t.Fatalf("round trip mismatch: %q", plain)
	}
}

func TestCiphertextIsBoundToField(t *testing.T) {
	m := New(newCrypto(t))
	cipher, err := m.Encrypt(FieldUserPhone, "13800138000")
	if err != nil {
		t.Fatalf("encrypt: %v", err)
	}
	if _, err := m.Decrypt(FieldUserEmail, cipher); err == nil {
		t.Fatal("ciphertext from another field must be rejected")
	}
}

func TestBlindIndexIsDeterministic(t *testing.T) {
	m := New(newCrypto(t))
	a, err := m.BlindIndex(FieldUserPhone, "138-0013-8000")
	if err != nil {
		t.Fatalf("index: %v", err)
	}
	b, err := m.BlindIndex(FieldUserPhone, "13800138000")
	if err != nil {
		t.Fatalf("index: %v", err)
	}
	if a != b {
		t.Fatalf("normalisation must make the index stable: %q vs %q", a, b)
	}
	if !strings.HasPrefix(a, IndexPrefix) {
		t.Fatalf("index must carry the %q prefix", IndexPrefix)
	}
	other, _ := m.BlindIndex(FieldUserPhone, "13900139000")
	if other == a {
		t.Fatal("different numbers must not collide")
	}
	email, _ := m.BlindIndex(FieldUserEmail, "A@Example.com")
	email2, _ := m.BlindIndex(FieldUserEmail, "a@example.com")
	if email != email2 {
		t.Fatal("email index must be case-insensitive")
	}
	if !m.MatchesIndex(FieldUserPhone, "13800138000", a) {
		t.Fatal("index match helper failed")
	}
}

func TestEmptyValuesStayEmpty(t *testing.T) {
	m := New(newCrypto(t))
	if v, err := m.Encrypt(FieldUserEmail, ""); err != nil || v != "" {
		t.Fatalf("empty encrypt: %q %v", v, err)
	}
	if v, err := m.BlindIndex(FieldUserEmail, "  "); err != nil || v != "" {
		t.Fatalf("empty index: %q %v", v, err)
	}
}

func TestLegacyPlaintextIsReadable(t *testing.T) {
	m := New(newCrypto(t))
	plain, err := m.Decrypt(FieldUserEmail, "legacy@example.com")
	if err != nil || plain != "legacy@example.com" {
		t.Fatalf("legacy plaintext should pass through for backfill: %q %v", plain, err)
	}
}
