package hsmload

import (
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestManifestValidate(t *testing.T) {
	valid := Manifest{
		Schema: ManifestSchema, Vendor: "acme", Kind: "sdf", ABI: "gm/t-0018",
		Library: "lib/libacme.so", SHA256: strings.Repeat("a", 64),
		Symbols: []string{"SDF_OpenDevice", "SDF_CloseDevice"},
	}
	if err := valid.Validate(); err != nil {
		t.Fatalf("valid manifest rejected: %v", err)
	}
	cases := []struct {
		name string
		edit func(*Manifest)
	}{
		{"schema", func(m *Manifest) { m.Schema = "v2" }},
		{"kind", func(m *Manifest) { m.Kind = "soft" }},
		{"absolute", func(m *Manifest) { m.Library = "/usr/lib/libacme.so" }},
		{"traversal", func(m *Manifest) { m.Library = "../libacme.so" }},
		{"windows", func(m *Manifest) { m.Library = `lib\libacme.so` }},
		{"digest", func(m *Manifest) { m.SHA256 = "xyz" }},
		{"symbols", func(m *Manifest) { m.Symbols = nil }},
		{"symbol-name", func(m *Manifest) { m.Symbols = []string{"bad symbol"} }},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			m := valid
			tc.edit(&m)
			if err := m.Validate(); !errors.Is(err, ErrManifestInvalid) {
				t.Fatalf("want ErrManifestInvalid, got %v", err)
			}
		})
	}
}

func TestVerifyLibraryRejectsTamperedAndUnsafeFiles(t *testing.T) {
	manifestPath, libPath := writeStubTree(t, []byte("not-a-real-so"))
	m, err := LoadManifest(manifestPath)
	if err != nil {
		t.Fatalf("load manifest: %v", err)
	}
	if _, err := VerifyLibrary(manifestPath, m); err != nil {
		t.Fatalf("valid library rejected: %v", err)
	}

	m.SHA256 = strings.Repeat("0", 64)
	if _, err := VerifyLibrary(manifestPath, m); !errors.Is(err, ErrLibraryRejected) {
		t.Fatalf("tampered digest must fail, got %v", err)
	}

	if err := os.Chmod(libPath, 0o666); err != nil {
		t.Fatalf("chmod: %v", err)
	}
	m.SHA256 = sha256File(t, libPath)
	if _, err := VerifyLibrary(manifestPath, m); !errors.Is(err, ErrLibraryRejected) {
		t.Fatalf("world-writable library must fail, got %v", err)
	}

	if err := os.Remove(libPath); err != nil {
		t.Fatalf("remove: %v", err)
	}
	target := filepath.Join(filepath.Dir(libPath), "real.so")
	if err := os.WriteFile(target, []byte("real"), 0o755); err != nil {
		t.Fatalf("write target: %v", err)
	}
	if err := os.Symlink(target, libPath); err != nil {
		t.Fatalf("symlink: %v", err)
	}
	m.SHA256 = sha256File(t, target)
	if _, err := VerifyLibrary(manifestPath, m); !errors.Is(err, ErrLibraryRejected) {
		t.Fatalf("symlink must fail, got %v", err)
	}
}

func TestLoadManifestRejectsUnknownFields(t *testing.T) {
	root := t.TempDir()
	path := filepath.Join(root, "hsm.json")
	raw := `{"schema":"gmcms.hsm.vendor/v1","vendor":"acme","kind":"sdf","abi":"gm/t-0018",
	"library":"lib/lib.so","sha256":"` + strings.Repeat("a", 64) + `","symbols":["f"],"extra":1}`
	if err := os.WriteFile(path, []byte(raw), 0o644); err != nil {
		t.Fatalf("write: %v", err)
	}
	if _, err := LoadManifest(path); !errors.Is(err, ErrManifestInvalid) {
		t.Fatalf("unknown field must fail, got %v", err)
	}
}
