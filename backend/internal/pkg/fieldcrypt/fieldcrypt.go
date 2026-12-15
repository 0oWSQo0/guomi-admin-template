// Package fieldcrypt implements application-level encryption of sensitive
// columns plus deterministic blind indexes for exact-match lookups.
//
// Ciphertext format is the generic crypto service envelope
// "v1.field_encrypt.<version>.<base64>". The column name is bound into the
// plaintext before encryption, so a ciphertext copied from one column to
// another fails to decrypt instead of silently disclosing data.
//
// Blind indexes are HMAC-SM3 over the normalised value and the field name with
// a key dedicated to indexing. They only support equality filters; fuzzy
// search on encrypted columns is not possible and is rejected explicitly by
// the business layer.
package fieldcrypt

import (
	"fmt"
	"strings"

	"gmcms.local/server/internal/pkg/cryptosvc"
	"gmcms.local/server/internal/pkg/errcode"
)

// Field identifies an encrypted column.
type Field string

const (
	FieldUserPhone Field = "user.phone"
	FieldUserEmail Field = "user.email"
)

// IndexPrefix marks a blind index value so that plaintext never collides.
const IndexPrefix = "bi1_"

var known = map[Field]bool{FieldUserPhone: true, FieldUserEmail: true}

// Manager couples the crypto service with field semantics.
type Manager struct {
	crypto cryptosvc.Service
}

func New(svc cryptosvc.Service) *Manager { return &Manager{crypto: svc} }

func valid(field Field) bool { return known[field] }

// IsEncrypted reports whether a stored value already uses the envelope format.
func IsEncrypted(value string) bool {
	return strings.HasPrefix(value, "v1.field_encrypt.")
}

// Normalize canonicalises a value before encryption and blind indexing.
func Normalize(field Field, value string) string {
	v := strings.TrimSpace(value)
	switch field {
	case FieldUserPhone:
		var b strings.Builder
		for _, r := range v {
			if r >= '0' && r <= '9' {
				b.WriteRune(r)
			}
		}
		return b.String()
	case FieldUserEmail:
		return strings.ToLower(v)
	default:
		return v
	}
}

func boundPlain(field Field, value string) []byte {
	return []byte(string(field) + "\x00" + value)
}

// Encrypt seals a value. Empty input stays empty so optional columns remain
// NULL-like and blind indexes are not generated for absent data.
func (m *Manager) Encrypt(field Field, plain string) (string, error) {
	if !valid(field) {
		return "", errcode.InvalidArgument.WithDetails(map[string]string{"field": "未登记的个人信息字段"})
	}
	if plain == "" {
		return "", nil
	}
	if IsEncrypted(plain) {
		return plain, nil
	}
	out, err := m.crypto.Encrypt(cryptosvc.PurposeFieldEncrypt, boundPlain(field, plain))
	if err != nil {
		return "", err
	}
	return out, nil
}

// Decrypt opens a stored value. Legacy plaintext rows are returned unchanged so
// that the online backfill command can be rolled out without downtime; such
// rows are reported separately by the backfill tooling.
func (m *Manager) Decrypt(field Field, stored string) (string, error) {
	if !valid(field) {
		return "", errcode.InvalidArgument.WithDetails(map[string]string{"field": "未登记的个人信息字段"})
	}
	if stored == "" || !IsEncrypted(stored) {
		return stored, nil
	}
	raw, err := m.crypto.Decrypt(cryptosvc.PurposeFieldEncrypt, stored)
	if err != nil {
		return "", err
	}
	prefix := string(field) + "\x00"
	s := string(raw)
	if !strings.HasPrefix(s, prefix) {
		return "", errcode.CryptoPurposeMismatch.WithDetails(map[string]string{"reason": "密文与字段不匹配"})
	}
	return strings.TrimPrefix(s, prefix), nil
}

// BlindIndex derives the deterministic index for exact-match queries.
func (m *Manager) BlindIndex(field Field, plain string) (string, error) {
	if !valid(field) {
		return "", errcode.InvalidArgument.WithDetails(map[string]string{"field": "未登记的个人信息字段"})
	}
	normalized := Normalize(field, plain)
	if normalized == "" {
		return "", nil
	}
	sum, err := m.crypto.HMAC(cryptosvc.PurposeIndexHMAC, []byte(string(field)+":"+normalized))
	if err != nil {
		return "", err
	}
	return IndexPrefix + fmt.Sprintf("%x", sum), nil
}

// MatchesIndex reports whether an index column value corresponds to a plain
// value. Used by tests and by the backfill verifier.
func (m *Manager) MatchesIndex(field Field, plain, index string) bool {
	want, err := m.BlindIndex(field, plain)
	if err != nil || want == "" {
		return false
	}
	return want == index
}
