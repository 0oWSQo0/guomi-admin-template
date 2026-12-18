package hsmload

import "fmt"

// Library is one opened vendor shared object. Symbol returns a raw C function
// pointer that the vendor adapter passes to purego.SyscallN.
type Library interface {
	Symbol(name string) (uintptr, error)
	Close() error
}

// Opener is installed by the build-tag gated purego implementation. It stays
// nil in the default CGO_ENABLED=0 release binary.
type Opener func(path string) (Library, error)

var opener Opener

// Loaded couples a verified library with its manifest.
type Loaded struct {
	Library  Library
	Manifest Manifest
	Path     string
}

// Close releases the dynamic library handle.
func (l *Loaded) Close() error {
	if l == nil || l.Library == nil {
		return nil
	}
	return l.Library.Close()
}

// Load verifies the manifest and library digest, opens the shared object and
// resolves every symbol pinned by the manifest. A failure at any step closes
// the handle and returns a wrapped error so startup can fail closed.
func Load(manifestPath string) (*Loaded, error) {
	m, err := LoadManifest(manifestPath)
	if err != nil {
		return nil, err
	}
	libPath, err := VerifyLibrary(manifestPath, m)
	if err != nil {
		return nil, err
	}
	if opener == nil {
		return nil, fmt.Errorf("%w: 请使用 -tags hsm_purego 构建", ErrLoaderUnavailable)
	}
	lib, err := opener(libPath)
	if err != nil {
		return nil, fmt.Errorf("%w: 打开 %s: %v", ErrLibraryRejected, libPath, err)
	}
	for _, symbol := range m.Symbols {
		if _, err := lib.Symbol(symbol); err != nil {
			_ = lib.Close()
			return nil, fmt.Errorf("%w: 缺少符号 %s: %v", ErrLibraryRejected, symbol, err)
		}
	}
	return &Loaded{Library: lib, Manifest: m, Path: libPath}, nil
}
