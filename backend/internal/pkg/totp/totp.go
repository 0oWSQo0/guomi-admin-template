// Package totp implements RFC 6238 time-based one-time passwords with the
// parameters fixed by PRD V4.5: HMAC-SHA1, 6 digits, 30 second period.
// TOTP is an authentication factor only; it is explicitly not a national
// cryptography algorithm and never replaces SM2/SM3/SM4 where those apply.
package totp

import (
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha1"
	"crypto/subtle"
	"encoding/base32"
	"encoding/binary"
	"fmt"
	"net/url"
	"strings"
	"time"
)

const (
	// Digits is the number of decimal digits in a code.
	Digits = 6
	// Period is the time step in seconds.
	Period = 30
	// SecretBytes is the raw secret length (160 bits, RFC 4226 recommendation).
	SecretBytes = 20
)

var encoding = base32.StdEncoding.WithPadding(base32.NoPadding)

// GenerateSecret returns a new base32 encoded secret without padding.
func GenerateSecret() (string, error) {
	buf := make([]byte, SecretBytes)
	if _, err := rand.Read(buf); err != nil {
		return "", err
	}
	return encoding.EncodeToString(buf), nil
}

// Normalize upper-cases and strips spaces from a user-supplied secret or code.
func Normalize(s string) string {
	return strings.ToUpper(strings.ReplaceAll(strings.TrimSpace(s), " ", ""))
}

func decodeSecret(secret string) ([]byte, error) {
	return encoding.DecodeString(Normalize(secret))
}

// Step returns the RFC 6238 time step for t.
func Step(t time.Time) int64 { return t.Unix() / Period }

// CodeAt returns the 6 digit code for the given secret and counter value.
func CodeAt(secret string, counter int64) (string, error) {
	key, err := decodeSecret(secret)
	if err != nil {
		return "", fmt.Errorf("invalid TOTP secret: %w", err)
	}
	var msg [8]byte
	binary.BigEndian.PutUint64(msg[:], uint64(counter))
	mac := hmac.New(sha1.New, key)
	mac.Write(msg[:])
	sum := mac.Sum(nil)
	offset := sum[len(sum)-1] & 0x0f
	value := (uint32(sum[offset])&0x7f)<<24 |
		uint32(sum[offset+1])<<16 |
		uint32(sum[offset+2])<<8 |
		uint32(sum[offset+3])
	mod := uint32(1)
	for i := 0; i < Digits; i++ {
		mod *= 10
	}
	return fmt.Sprintf("%06d", value%mod), nil
}

// Code returns the code valid at t.
func Code(secret string, t time.Time) (string, error) { return CodeAt(secret, Step(t)) }

// Validate checks a code against the current step and a +/- window. It returns
// the matched step so the caller can reject replays, and the number of steps
// of drift for diagnostics.
func Validate(secret, code string, now time.Time, window int) (step int64, drift int, ok bool) {
	code = Normalize(code)
	if len(code) != Digits {
		return 0, 0, false
	}
	current := Step(now)
	for delta := -window; delta <= window; delta++ {
		candidate := current + int64(delta)
		if candidate < 0 {
			continue
		}
		want, err := CodeAt(secret, candidate)
		if err != nil {
			return 0, 0, false
		}
		if subtle.ConstantTimeCompare([]byte(want), []byte(code)) == 1 {
			return candidate, delta, true
		}
	}
	return 0, 0, false
}

// ProvisioningURL builds the otpauth:// URI consumed by authenticator apps.
func ProvisioningURL(issuer, account, secret string) string {
	label := url.PathEscape(issuer + ":" + account)
	q := url.Values{}
	q.Set("secret", Normalize(secret))
	q.Set("issuer", issuer)
	q.Set("algorithm", "SHA1")
	q.Set("digits", fmt.Sprintf("%d", Digits))
	q.Set("period", fmt.Sprintf("%d", Period))
	return "otpauth://totp/" + label + "?" + q.Encode()
}
