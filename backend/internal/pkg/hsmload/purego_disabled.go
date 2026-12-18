//go:build !linux || (!amd64 && !arm64) || !hsm_purego

package hsmload

// The default release build keeps opener nil: Load returns
// ErrLoaderUnavailable after verifying the manifest, so an operator still gets
// an actionable failure instead of a silent fallback to software crypto.
