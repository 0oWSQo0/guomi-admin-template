package hsmload

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"os"
	"path/filepath"
	"testing"
)

func sha256File(t *testing.T, path string) string {
	t.Helper()
	raw, err := os.ReadFile(path)
	if err != nil {
		t.Fatalf("read library: %v", err)
	}
	sum := sha256.Sum256(raw)
	return hex.EncodeToString(sum[:])
}

func writeStubTree(t *testing.T, lib []byte) (manifestPath, libPath string) {
	t.Helper()
	root := t.TempDir()
	libDir := filepath.Join(root, "lib")
	if err := os.MkdirAll(libDir, 0o755); err != nil {
		t.Fatalf("mkdir lib: %v", err)
	}
	libPath = filepath.Join(libDir, "libgm_stub.so")
	if err := os.WriteFile(libPath, lib, 0o755); err != nil {
		t.Fatalf("write library: %v", err)
	}
	sum := sha256.Sum256(lib)
	m := Manifest{
		Schema: ManifestSchema, Vendor: "gm-stub", Kind: "sdf", ABI: "gm/t-0018",
		Library: "lib/libgm_stub.so", SHA256: hex.EncodeToString(sum[:]),
		Symbols: []string{"gm_stub_open", "gm_stub_info", "gm_stub_random", "gm_stub_close"},
	}
	manifestPath = filepath.Join(root, "hsm.json")
	writeManifest(t, manifestPath, m)
	return manifestPath, libPath
}

func writeManifest(t *testing.T, path string, m Manifest) {
	t.Helper()
	raw, err := json.MarshalIndent(m, "", "  ")
	if err != nil {
		t.Fatalf("marshal manifest: %v", err)
	}
	if err := os.WriteFile(path, raw, 0o644); err != nil {
		t.Fatalf("write manifest: %v", err)
	}
}
