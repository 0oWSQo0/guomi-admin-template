// Package hsmload loads vendor HSM shared libraries without cgo. It is the
// V1.1 Iteration 0 pre-research skeleton for the frozen cryptosvc.Hardware
// contract: the vendor manifest pins the library digest, ABI and required
// symbols, and only a verified library is handed to the dynamic loader.
//
// The package is deliberately not wired into cryptosvc.NewHardware. Dynamic
// loading is opt-in (build tag hsm_purego) and default-off, so the released
// CGO_ENABLED=0 binary behaves exactly as before.
package hsmload

import (
	"bytes"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
)

const (
	// ManifestSchema is the only accepted manifest schema version.
	ManifestSchema = "gmcms.hsm.vendor/v1"
	// MaxLibraryBytes bounds the vendor library size accepted by the loader.
	MaxLibraryBytes = 256 << 20
)

var (
	// ErrManifestInvalid marks a manifest that is missing, malformed or
	// outside the accepted schema.
	ErrManifestInvalid = errors.New("HSM 厂商清单不合法")
	// ErrLibraryRejected marks a library file that failed path, type,
	// permission or digest checks.
	ErrLibraryRejected = errors.New("HSM 厂商库校验失败")
	// ErrLoaderUnavailable means the binary was built without the purego
	// dynamic loader (the default CGO_ENABLED=0 build).
	ErrLoaderUnavailable = errors.New("当前二进制未启用 HSM 动态加载器")
)

// Manifest describes one vendor library inside the offline package. The
// library path is always relative to the directory containing hsm.json.
//
//	<root>/hsm.json
//	<root>/lib/libvendor_sdf.so
type Manifest struct {
	Schema        string   `json:"schema"`
	Vendor        string   `json:"vendor"`
	Kind          string   `json:"kind"` // sdf | pkcs11
	ABI           string   `json:"abi"`  // gm/t-0018 | pkcs11
	Library       string   `json:"library"`
	SHA256        string   `json:"sha256"`
	Symbols       []string `json:"symbols"`
	MinAppVersion string   `json:"minAppVersion,omitempty"`
}

// Validate checks the manifest without touching the filesystem.
func (m Manifest) Validate() error {
	invalid := func(reason string) error {
		return fmt.Errorf("%w: %s", ErrManifestInvalid, reason)
	}
	if m.Schema != ManifestSchema {
		return invalid("schema 必须为 " + ManifestSchema)
	}
	if strings.TrimSpace(m.Vendor) == "" || len(m.Vendor) > 64 {
		return invalid("vendor 不能为空且不超过 64 字符")
	}
	switch strings.ToLower(m.Kind) {
	case "sdf", "pkcs11":
	default:
		return invalid("kind 必须是 sdf 或 pkcs11")
	}
	if strings.TrimSpace(m.ABI) == "" {
		return invalid("abi 不能为空")
	}
	if !isRelativeLibraryPath(m.Library) {
		return invalid("library 必须是清单目录下的相对路径，且不得包含 ..")
	}
	sum := strings.ToLower(strings.TrimSpace(m.SHA256))
	if len(sum) != sha256.Size*2 {
		return invalid("sha256 必须是 64 位十六进制")
	}
	if _, err := hex.DecodeString(sum); err != nil {
		return invalid("sha256 必须是 64 位十六进制")
	}
	if len(m.Symbols) == 0 {
		return invalid("symbols 不能为空")
	}
	seen := map[string]bool{}
	for _, s := range m.Symbols {
		if !isSymbolName(s) {
			return invalid("symbol 名称不合法: " + s)
		}
		if seen[s] {
			return invalid("symbol 重复: " + s)
		}
		seen[s] = true
	}
	return nil
}

func isRelativeLibraryPath(p string) bool {
	if p == "" || filepath.IsAbs(p) || strings.HasPrefix(p, "/") || strings.Contains(p, "\\") {
		return false
	}
	clean := filepath.Clean(p)
	if clean == "." || clean == ".." || strings.HasPrefix(clean, ".."+string(filepath.Separator)) {
		return false
	}
	return true
}

func isSymbolName(s string) bool {
	if s == "" || len(s) > 128 {
		return false
	}
	for i, r := range s {
		letter := r >= 'A' && r <= 'Z' || r >= 'a' && r <= 'z'
		if r == '_' || letter || i > 0 && r >= '0' && r <= '9' {
			continue
		}
		return false
	}
	return true
}

// LoadManifest reads and validates one hsm.json file.
func LoadManifest(path string) (Manifest, error) {
	raw, err := os.ReadFile(path)
	if err != nil {
		return Manifest{}, fmt.Errorf("%w: %v", ErrManifestInvalid, err)
	}
	var m Manifest
	dec := json.NewDecoder(bytes.NewReader(raw))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&m); err != nil {
		return Manifest{}, fmt.Errorf("%w: %v", ErrManifestInvalid, err)
	}
	if err := m.Validate(); err != nil {
		return Manifest{}, err
	}
	return m, nil
}

// VerifyLibrary resolves the manifest library path, rejects symlinks,
// non-regular files, group/world-writable files and digest mismatches, and
// returns the absolute library path.
func VerifyLibrary(manifestPath string, m Manifest) (string, error) {
	if err := m.Validate(); err != nil {
		return "", err
	}
	root, err := filepath.Abs(filepath.Dir(manifestPath))
	if err != nil {
		return "", fmt.Errorf("%w: %v", ErrLibraryRejected, err)
	}
	full := filepath.Join(root, filepath.FromSlash(m.Library))
	rel, err := filepath.Rel(root, full)
	if err != nil || rel == ".." || strings.HasPrefix(rel, ".."+string(filepath.Separator)) {
		return "", fmt.Errorf("%w: 库路径越出清单目录", ErrLibraryRejected)
	}
	info, err := os.Lstat(full)
	if err != nil {
		return "", fmt.Errorf("%w: %v", ErrLibraryRejected, err)
	}
	if info.Mode()&os.ModeSymlink != 0 {
		return "", fmt.Errorf("%w: 禁止符号链接", ErrLibraryRejected)
	}
	if !info.Mode().IsRegular() {
		return "", fmt.Errorf("%w: 必须是普通文件", ErrLibraryRejected)
	}
	if info.Mode().Perm()&0o022 != 0 {
		return "", fmt.Errorf("%w: 文件不得对组或其他用户可写", ErrLibraryRejected)
	}
	if info.Size() <= 0 || info.Size() > MaxLibraryBytes {
		return "", fmt.Errorf("%w: 文件大小超出范围", ErrLibraryRejected)
	}
	actual, err := fileSHA256(full)
	if err != nil {
		return "", fmt.Errorf("%w: %v", ErrLibraryRejected, err)
	}
	want := strings.ToLower(strings.TrimSpace(m.SHA256))
	if subtle.ConstantTimeCompare([]byte(actual), []byte(want)) != 1 {
		return "", fmt.Errorf("%w: SHA256 不匹配（期望 %s，实际 %s）", ErrLibraryRejected, want, actual)
	}
	return full, nil
}

func fileSHA256(path string) (string, error) {
	f, err := os.Open(path)
	if err != nil {
		return "", err
	}
	defer f.Close()
	h := sha256.New()
	if _, err := io.Copy(h, io.LimitReader(f, MaxLibraryBytes+1)); err != nil {
		return "", err
	}
	return hex.EncodeToString(h.Sum(nil)), nil
}
