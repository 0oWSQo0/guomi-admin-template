//go:build linux && (amd64 || arm64) && hsm_purego

package hsmload

import (
	"fmt"

	"github.com/ebitengine/purego"
)

func init() {
	opener = openPureGo
}

type puregoLibrary struct {
	handle uintptr
}

func openPureGo(path string) (Library, error) {
	handle, err := purego.Dlopen(path, purego.RTLD_NOW|purego.RTLD_LOCAL)
	if err != nil {
		return nil, err
	}
	return &puregoLibrary{handle: handle}, nil
}

func (l *puregoLibrary) Symbol(name string) (uintptr, error) {
	addr, err := purego.Dlsym(l.handle, name)
	if err != nil {
		return 0, fmt.Errorf("dlsym %s: %w", name, err)
	}
	if addr == 0 {
		return 0, fmt.Errorf("dlsym %s: 空地址", name)
	}
	return addr, nil
}

func (l *puregoLibrary) Close() error {
	return purego.Dlclose(l.handle)
}
