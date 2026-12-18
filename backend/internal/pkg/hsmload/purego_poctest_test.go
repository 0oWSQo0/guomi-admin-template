//go:build linux && (amd64 || arm64) && hsm_purego

package hsmload

import (
	"bytes"
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"unsafe"

	"github.com/ebitengine/purego"
)

// TestPureGoStubCallChain is the V1.1 Iteration 0 PoC: a self-built stub .so is
// verified against its manifest, opened through purego/dlopen with
// CGO_ENABLED=0, and every pinned symbol is called through the C ABI.
//
// Run with:
//
//	GM_HSM_CC="cc" go test -tags hsm_purego ./internal/pkg/hsmload/
func TestPureGoStubCallChain(t *testing.T) {
	lib := buildStub(t)
	manifestPath, _ := writeStubTree(t, lib)

	loaded, err := Load(manifestPath)
	if err != nil {
		t.Fatalf("load stub: %v", err)
	}
	defer loaded.Close()
	if loaded.Manifest.Vendor != "gm-stub" || loaded.Path == "" {
		t.Fatalf("unexpected manifest: %+v", loaded.Manifest)
	}

	open := mustSymbol(t, loaded.Library, "gm_stub_open")
	info := mustSymbol(t, loaded.Library, "gm_stub_info")
	random := mustSymbol(t, loaded.Library, "gm_stub_random")
	closeFn := mustSymbol(t, loaded.Library, "gm_stub_close")

	cfg := append([]byte("device=stub"), 0)
	if r, _, _ := purego.SyscallN(open, uintptr(unsafe.Pointer(&cfg[0]))); int32(r) != 0 {
		t.Fatalf("gm_stub_open = %d", int32(r))
	}

	buf := make([]byte, 32)
	n, _, _ := purego.SyscallN(info, uintptr(unsafe.Pointer(&buf[0])), uintptr(len(buf)))
	if got := string(buf[:int32(n)]); got != "GM-STUB-SDF/1.0" {
		t.Fatalf("info = %q", got)
	}

	out := make([]byte, 8)
	n, _, _ = purego.SyscallN(random, uintptr(unsafe.Pointer(&out[0])), uintptr(len(out)))
	if int32(n) != int32(len(out)) || !bytes.Equal(out, []byte{1, 2, 3, 4, 5, 6, 7, 8}) {
		t.Fatalf("random = %d %v", int32(n), out)
	}

	if r, _, _ := purego.SyscallN(closeFn); int32(r) != 0 {
		t.Fatalf("gm_stub_close = %d", int32(r))
	}
	if r, _, _ := purego.SyscallN(random, uintptr(unsafe.Pointer(&out[0])), uintptr(len(out))); int32(r) != -1 {
		t.Fatalf("random after close = %d, want -1", int32(r))
	}
}

func TestPureGoRejectsDigestAndMissingSymbol(t *testing.T) {
	lib := buildStub(t)
	manifestPath, _ := writeStubTree(t, lib)
	base, err := LoadManifest(manifestPath)
	if err != nil {
		t.Fatalf("manifest: %v", err)
	}

	bad := base
	bad.SHA256 = strings.Repeat("0", 64)
	writeManifest(t, manifestPath, bad)
	if _, err := Load(manifestPath); !errors.Is(err, ErrLibraryRejected) {
		t.Fatalf("digest mismatch must fail, got %v", err)
	}

	missing := base
	missing.Symbols = append(append([]string{}, base.Symbols...), "gm_stub_missing")
	writeManifest(t, manifestPath, missing)
	if _, err := Load(manifestPath); !errors.Is(err, ErrLibraryRejected) {
		t.Fatalf("missing symbol must fail, got %v", err)
	}
}

func buildStub(t *testing.T) []byte {
	t.Helper()
	cc := strings.TrimSpace(os.Getenv("GM_HSM_CC"))
	if cc == "" {
		cc = "cc"
	}
	fields := strings.Fields(cc)
	bin, err := exec.LookPath(fields[0])
	if err != nil {
		t.Skipf("缺少 C 编译器 %q，跳过 stub .so PoC（可用 GM_HSM_CC 指定）", fields[0])
	}
	src, err := filepath.Abs(filepath.Join("testdata", "stub_sdf.c"))
	if err != nil {
		t.Fatalf("stub source: %v", err)
	}
	out := filepath.Join(t.TempDir(), "libgm_stub.so")
	args := append(append([]string{}, fields[1:]...), "-shared", "-fPIC", "-O2", "-o", out, src)
	cmd := exec.Command(bin, args...)
	if combined, err := cmd.CombinedOutput(); err != nil {
		t.Fatalf("build stub .so: %v\n%s", err, combined)
	}
	raw, err := os.ReadFile(out)
	if err != nil {
		t.Fatalf("read stub: %v", err)
	}
	return raw
}

func mustSymbol(t *testing.T, lib Library, name string) uintptr {
	t.Helper()
	addr, err := lib.Symbol(name)
	if err != nil {
		t.Fatalf("symbol %s: %v", name, err)
	}
	return addr
}
