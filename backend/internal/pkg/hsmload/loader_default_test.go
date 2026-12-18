//go:build !hsm_purego

package hsmload

import (
	"errors"
	"testing"
)

// TestDefaultBuildDoesNotLoad proves the released CGO_ENABLED=0 binary keeps
// dynamic loading disabled: the manifest is verified, then Load fails closed
// with ErrLoaderUnavailable instead of falling back to software crypto.
func TestDefaultBuildDoesNotLoad(t *testing.T) {
	manifestPath, _ := writeStubTree(t, []byte("placeholder"))
	if _, err := Load(manifestPath); !errors.Is(err, ErrLoaderUnavailable) {
		t.Fatalf("want ErrLoaderUnavailable, got %v", err)
	}
}
