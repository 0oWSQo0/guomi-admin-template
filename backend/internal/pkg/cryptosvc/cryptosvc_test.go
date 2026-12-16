package cryptosvc

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"

	"gmcms.local/server/internal/pkg/config"
	"gmcms.local/server/internal/pkg/errcode"
)

func softProvider(t *testing.T) Service {
	t.Helper()
	svc, err := New(config.CryptoConfig{Provider: "soft", KeyDir: t.TempDir(), PasswordIter: 10000}, "test")
	if err != nil {
		t.Fatalf("new soft provider: %v", err)
	}
	return svc
}

func TestKeyRotationKeepsOldCiphertextReadable(t *testing.T) {
	svc := softProvider(t)
	ctx := context.Background()
	first, err := svc.Encrypt(PurposeFieldEncrypt, []byte("secret-1"))
	if err != nil {
		t.Fatalf("encrypt: %v", err)
	}
	info, err := svc.RotateKey(ctx, PurposeFieldEncrypt, "tester")
	if err != nil {
		t.Fatalf("rotate: %v", err)
	}
	if info.Version < 2 {
		t.Fatalf("version should advance, got %d", info.Version)
	}
	second, err := svc.Encrypt(PurposeFieldEncrypt, []byte("secret-2"))
	if err != nil {
		t.Fatalf("encrypt after rotation: %v", err)
	}
	if !strings.Contains(second, "."+strconv.Itoa(info.Version)+".") {
		t.Fatalf("new ciphertext must reference the active version: %s", second)
	}
	if plain, err := svc.Decrypt(PurposeFieldEncrypt, first); err != nil || string(plain) != "secret-1" {
		t.Fatalf("old version must remain readable: %q %v", plain, err)
	}
	if plain, err := svc.Decrypt(PurposeFieldEncrypt, second); err != nil || string(plain) != "secret-2" {
		t.Fatalf("new version decrypt: %q %v", plain, err)
	}
	archived, err := svc.ArchiveKey(ctx, PurposeFieldEncrypt, info.Version-1, "tester")
	if err != nil {
		t.Fatalf("archive: %v", err)
	}
	if archived.Status != KeyArchived {
		t.Fatalf("expected archived status, got %s", archived.Status)
	}
	if _, err := svc.ArchiveKey(ctx, PurposeFieldEncrypt, info.Version, "tester"); err == nil {
		t.Fatal("active key must not be archived")
	}
	if err := svc.DestroyKey(ctx, PurposeFieldEncrypt, info.Version-1, "tester"); err != nil {
		t.Fatalf("destroy: %v", err)
	}
	if _, err := svc.Decrypt(PurposeFieldEncrypt, first); err == nil {
		t.Fatal("destroyed key must not decrypt old ciphertext")
	}
}

func TestKeyMetadataNeverExportsMaterial(t *testing.T) {
	svc := softProvider(t)
	keys, err := svc.Keys(context.Background())
	if err != nil || len(keys) == 0 {
		t.Fatalf("keys: %v %d", err, len(keys))
	}
	raw, err := json.Marshal(keys)
	if err != nil {
		t.Fatalf("marshal: %v", err)
	}
	for _, forbidden := range []string{"wrapped", "Wrapped", "private", "Private", "root", "KEK"} {
		if strings.Contains(string(raw), forbidden) {
			t.Fatalf("key metadata leaks %q: %s", forbidden, raw)
		}
	}
}

func TestDegradationFailsWritesKeepsReads(t *testing.T) {
	svc := softProvider(t)
	fc, ok := svc.(FaultController)
	if !ok {
		t.Fatal("software provider must expose fault injection for testing")
	}
	cipher, err := svc.Encrypt(PurposeFieldEncrypt, []byte("stored"))
	if err != nil {
		t.Fatalf("encrypt: %v", err)
	}
	fc.SimulateFailure("device disconnected")
	if !svc.Health().Degraded || svc.Health().Writable {
		t.Fatalf("health should report degradation: %+v", svc.Health())
	}
	if _, err := svc.Encrypt(PurposeFieldEncrypt, []byte("new")); err == nil {
		t.Fatal("write must fail fast while degraded")
	} else if apiErr, ok := err.(*errcode.Error); !ok || apiErr.Code != "CRYPTO_UNAVAILABLE" {
		t.Fatalf("expected CRYPTO_UNAVAILABLE, got %v", err)
	}
	if plain, err := svc.Decrypt(PurposeFieldEncrypt, cipher); err != nil || string(plain) != "stored" {
		t.Fatalf("read must keep working from the key cache: %q %v", plain, err)
	}
	fc.Recover()
	if _, err := svc.Encrypt(PurposeFieldEncrypt, []byte("back")); err != nil {
		t.Fatalf("write after recovery: %v", err)
	}
}

func TestHardwareSimulatorProvider(t *testing.T) {
	cfg := config.CryptoConfig{
		Provider: "sdf", KeyDir: t.TempDir(), PasswordIter: 10000,
		Device: config.DeviceConfig{Kind: "sdf", Simulator: true, PoolSize: 2, TimeoutMs: 1000, Retries: 0},
	}
	svc, err := New(cfg, "test")
	if err != nil {
		t.Fatalf("hardware simulator: %v", err)
	}
	if svc.Provider() != "sdf" {
		t.Fatalf("provider name: %s", svc.Provider())
	}
	ctx := context.Background()
	cipher, err := svc.Encrypt(PurposeFieldEncrypt, []byte("hardware"))
	if err != nil {
		t.Fatalf("encrypt: %v", err)
	}
	if plain, err := svc.Decrypt(PurposeFieldEncrypt, cipher); err != nil || string(plain) != "hardware" {
		t.Fatalf("decrypt: %q %v", plain, err)
	}
	transport, err := svc.SM2EncryptTransport([]byte("password"))
	if err != nil {
		t.Fatalf("transport encrypt: %v", err)
	}
	raw, _ := decodeBase64(transport)
	if plain, err := svc.SM2DecryptTransport(raw); err != nil || string(plain) != "password" {
		t.Fatalf("transport decrypt: %q %v", plain, err)
	}
	if _, err := svc.RotateKey(ctx, PurposeFieldEncrypt, "tester"); err != nil {
		t.Fatalf("rotate: %v", err)
	}
	fc := svc.(FaultController)
	fc.SimulateFailure("device disconnected")
	if _, err := svc.Encrypt(PurposeFieldEncrypt, []byte("x")); err == nil {
		t.Fatal("write must fail fast when the device is gone")
	}
	if svc.Health().Healthy {
		t.Fatal("health must report the device as unavailable")
	}
	fc.Recover()
	if _, err := svc.Encrypt(PurposeFieldEncrypt, []byte("y")); err != nil {
		t.Fatalf("write after recovery: %v", err)
	}
}

func TestVendorDriverMissingIsExplicit(t *testing.T) {
	cfg := config.CryptoConfig{
		Provider: "pkcs11", KeyDir: t.TempDir(),
		Device: config.DeviceConfig{Kind: "pkcs11", Library: "/nonexistent/libpkcs11.so"},
	}
	if _, err := New(cfg, "test"); err == nil || !strings.Contains(err.Error(), "未注册硬件密码设备厂商驱动") {
		t.Fatalf("expected explicit vendor-driver error, got %v", err)
	}
}

// TestMissingKeystoreIsNotRebuilt ensures an existing root key without a
// keystore is treated as data loss: silently rebuilding would render all
// previously encrypted fields undecryptable.
func TestMissingKeystoreIsNotRebuilt(t *testing.T) {
	dir := t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, "root.key"), make([]byte, 32), 0o600); err != nil {
		t.Fatalf("seed root key: %v", err)
	}
	_, err := New(config.CryptoConfig{Provider: "soft", KeyDir: dir, PasswordIter: 10000}, "test")
	if err == nil {
		t.Fatal("missing keystore must refuse to start instead of rebuilding keys")
	}
	if !strings.Contains(err.Error(), "keystore.json") {
		t.Fatalf("expected an actionable keystore error, got %v", err)
	}
	if _, statErr := os.Stat(filepath.Join(dir, "keystore.json")); !os.IsNotExist(statErr) {
		t.Fatal("keystore.json must not be recreated")
	}
}

func decodeBase64(s string) ([]byte, error) {
	return base64.StdEncoding.DecodeString(s)
}

// Root key material must always end up 0600, even when it was copied with a
// looser mode before startup.
func TestRootKeyPermissionsHardened(t *testing.T) {
	dir := t.TempDir()
	cfg := config.CryptoConfig{Provider: "soft", KeyDir: dir, PasswordIter: 10000}
	if _, err := New(cfg, "test"); err != nil {
		t.Fatalf("new soft provider: %v", err)
	}
	rootPath := filepath.Join(dir, "root.key")
	// Simulate a key copied with a looser mode before startup.
	if err := os.Chmod(rootPath, 0o644); err != nil {
		t.Fatalf("chmod root.key: %v", err)
	}
	if _, err := New(cfg, "test"); err != nil {
		t.Fatalf("reload soft provider: %v", err)
	}
	info, err := os.Stat(rootPath)
	if err != nil {
		t.Fatalf("stat root.key: %v", err)
	}
	if info.Mode().Perm() != 0o600 {
		t.Fatalf("root.key 权限必须收敛为 0600，实际 %o", info.Mode().Perm())
	}
	if info, err := os.Stat(filepath.Join(dir, "keystore.json")); err != nil || info.Mode().Perm() != 0o600 {
		t.Fatalf("keystore.json 权限必须为 0600: %v", err)
	}
}
