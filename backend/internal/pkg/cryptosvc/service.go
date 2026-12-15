// Package cryptosvc is the only place in the code base that knows about
// cryptographic algorithms, key material and key hierarchy. Business code
// calls semantic operations only.
package cryptosvc

import (
	"crypto/cipher"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/hmac"
	"crypto/rand"
	"crypto/subtle"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"github.com/emmansun/gmsm/sm2"
	"github.com/emmansun/gmsm/sm3"
	"github.com/emmansun/gmsm/sm4"
	"golang.org/x/crypto/pbkdf2"

	"gmcms.local/server/internal/pkg/config"
	"gmcms.local/server/internal/pkg/errcode"
)

// Purpose labels a key's allowed usage. Keys must never be used across purposes.
type Purpose string

const (
	PurposeFieldEncrypt   Purpose = "field_encrypt"
	PurposeConfigSecret   Purpose = "config_secret"
	PurposeAuditHMAC      Purpose = "audit_hmac"
	PurposeIndexHMAC      Purpose = "index_hmac"
	PurposeAuditSign      Purpose = "audit_sign"
	PurposeLoginTransport Purpose = "login_transport"
)

var allowedPurposes = map[Purpose]bool{
	PurposeFieldEncrypt: true, PurposeConfigSecret: true, PurposeAuditHMAC: true,
	PurposeIndexHMAC: true, PurposeAuditSign: true, PurposeLoginTransport: true,
}

// Service is the language-neutral password service contract. It intentionally
// returns handles/opaque values, never raw key material.
type Service interface {
	RandomBytes(n int) ([]byte, error)
	Hash(data []byte) []byte
	HMAC(purpose Purpose, data []byte) ([]byte, error)
	Encrypt(purpose Purpose, plaintext []byte) (string, error)
	Decrypt(purpose Purpose, ciphertext string) ([]byte, error)
	HashPassword(plain string) (string, error)
	VerifyPassword(stored, plain string) bool
	SM2EncryptTransport(plain []byte) (string, error)
	SM2DecryptTransport(ciphertext []byte) ([]byte, error)
	SM2PublicKey() ([]byte, error)
	Sign(purpose Purpose, message []byte) ([]byte, error)
	Verify(purpose Purpose, message, signature []byte) bool
	SignPublicKey(purpose Purpose) ([]byte, error)
	Provider() string
}

type keyEntry struct {
	Purpose   Purpose `json:"purpose"`
	Version   int     `json:"version"`
	Algorithm string  `json:"algorithm"`
	Wrapped   string  `json:"wrapped"`
	CreatedAt string  `json:"createdAt"`
}

type keyFile struct {
	Version int        `json:"version"`
	Keys    []keyEntry `json:"keys"`
	SM2     []sm2Entry `json:"sm2"`
}

type sm2Entry struct {
	Purpose   Purpose `json:"purpose"`
	Version   int     `json:"version"`
	Private   string  `json:"privateWrapped"`
	Public    string  `json:"public"`
	CreatedAt string  `json:"createdAt"`
}

type softService struct {
	mu         sync.RWMutex
	dir        string
	iterations int
	root       []byte
	kek        []byte
	file       keyFile
	dek        map[Purpose][]byte
	sm2Keys    map[Purpose]*sm2.PrivateKey
}

// New creates the configured password service. Production mode refuses the
// software provider unless an explicit, audited override is set.
func New(cfg config.CryptoConfig, env string) (Service, error) {
	switch strings.ToLower(cfg.Provider) {
	case "soft":
		if env == "prod" && !cfg.AllowSoftInProd {
			return nil, errcode.CryptoSoftForbidden
		}
		s := &softService{
			dir:        cfg.KeyDir,
			iterations: cfg.PasswordIter,
			dek:        map[Purpose][]byte{},
			sm2Keys:    map[Purpose]*sm2.PrivateKey{},
		}
		if err := s.loadOrInit(); err != nil {
			return nil, err
		}
		return s, nil
	case "hsm", "sdf", "pkcs11":
		return nil, fmt.Errorf("password provider %q is reserved for M2 (HSM integration)", cfg.Provider)
	default:
		return nil, fmt.Errorf("unknown password provider %q", cfg.Provider)
	}
}

func (s *softService) Provider() string { return "soft" }

func (s *softService) loadOrInit() error {
	if err := os.MkdirAll(s.dir, 0o700); err != nil {
		return fmt.Errorf("create key dir: %w", err)
	}
	rootPath := filepath.Join(s.dir, "root.key")
	root, err := os.ReadFile(rootPath)
	if errors.Is(err, os.ErrNotExist) {
		root = make([]byte, 32)
		if _, err = rand.Read(root); err != nil {
			return err
		}
		if err = writeFile0600(rootPath, root); err != nil {
			return err
		}
	} else if err != nil {
		return err
	}
	if len(root) != 32 {
		return fmt.Errorf("root key has invalid length")
	}
	s.root = root
	kekSum := sm3.Sum(append(append([]byte{}, root...), []byte("gmcms-kek-v1")...))
	s.kek = kekSum[:16]

	keyPath := filepath.Join(s.dir, "keystore.json")
	raw, err := os.ReadFile(keyPath)
	if errors.Is(err, os.ErrNotExist) {
		s.file = keyFile{Version: 1}
		if err := s.ensurePurposeLocked(PurposeFieldEncrypt); err != nil {
			return err
		}
		if err := s.ensurePurposeLocked(PurposeConfigSecret); err != nil {
			return err
		}
		if err := s.ensurePurposeLocked(PurposeAuditHMAC); err != nil {
			return err
		}
		if err := s.ensurePurposeLocked(PurposeIndexHMAC); err != nil {
			return err
		}
		if err := s.ensureSM2Locked(PurposeAuditSign); err != nil {
			return err
		}
		if err := s.ensureSM2Locked(PurposeLoginTransport); err != nil {
			return err
		}
		if err := s.persistLocked(); err != nil {
			return err
		}
		return nil
	}
	if err != nil {
		return err
	}
	if err := json.Unmarshal(raw, &s.file); err != nil {
		return fmt.Errorf("decode keystore: %w", err)
	}
	for _, k := range s.file.Keys {
		plain, err := s.unwrap(k.Wrapped)
		if err != nil {
			return fmt.Errorf("unwrap key %s: %w", k.Purpose, err)
		}
		s.dek[k.Purpose] = plain
	}
	for _, k := range s.file.SM2 {
		der, err := s.unwrap(k.Private)
		if err != nil {
			return fmt.Errorf("unwrap sm2 key %s: %w", k.Purpose, err)
		}
		priv, err := sm2.NewPrivateKey(der)
		if err != nil {
			return fmt.Errorf("parse sm2 key %s: %w", k.Purpose, err)
		}
		s.sm2Keys[k.Purpose] = priv
	}
	return nil
}

func (s *softService) ensurePurposeLocked(p Purpose) error {
	if _, ok := s.dek[p]; ok {
		return nil
	}
	key := make([]byte, 16)
	if _, err := rand.Read(key); err != nil {
		return err
	}
	wrapped, err := s.wrap(key)
	if err != nil {
		return err
	}
	s.dek[p] = key
	s.file.Keys = append(s.file.Keys, keyEntry{
		Purpose: p, Version: 1, Algorithm: "SM4-GCM", Wrapped: wrapped,
		CreatedAt: time.Now().UTC().Format(time.RFC3339),
	})
	return nil
}

func (s *softService) ensureSM2Locked(p Purpose) error {
	if _, ok := s.sm2Keys[p]; ok {
		return nil
	}
	priv, err := sm2.GenerateKey(rand.Reader)
	if err != nil {
		return err
	}
	der := priv.D.FillBytes(make([]byte, 32))
	wrapped, err := s.wrap(der)
	if err != nil {
		return err
	}
	pub := elliptic.Marshal(sm2.P256(), priv.PublicKey.X, priv.PublicKey.Y)
	s.sm2Keys[p] = priv
	s.file.SM2 = append(s.file.SM2, sm2Entry{
		Purpose: p, Version: 1, Private: wrapped, Public: base64.StdEncoding.EncodeToString(pub),
		CreatedAt: time.Now().UTC().Format(time.RFC3339),
	})
	return nil
}

func (s *softService) persistLocked() error {
	raw, err := json.MarshalIndent(s.file, "", "  ")
	if err != nil {
		return err
	}
	tmp := filepath.Join(s.dir, "keystore.json.tmp")
	if err := writeFile0600(tmp, raw); err != nil {
		return err
	}
	return os.Rename(tmp, filepath.Join(s.dir, "keystore.json"))
}

func (s *softService) wrap(plain []byte) (string, error) {
	block, err := sm4.NewCipher(s.kek)
	if err != nil {
		return "", err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return "", err
	}
	nonce := make([]byte, gcm.NonceSize())
	if _, err := rand.Read(nonce); err != nil {
		return "", err
	}
	out := gcm.Seal(nonce, nonce, plain, []byte("gmcms-keystore-v1"))
	return base64.StdEncoding.EncodeToString(out), nil
}

func (s *softService) unwrap(encoded string) ([]byte, error) {
	raw, err := base64.StdEncoding.DecodeString(encoded)
	if err != nil {
		return nil, err
	}
	block, err := sm4.NewCipher(s.kek)
	if err != nil {
		return nil, err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return nil, err
	}
	if len(raw) < gcm.NonceSize() {
		return nil, errors.New("wrapped key too short")
	}
	nonce, ct := raw[:gcm.NonceSize()], raw[gcm.NonceSize():]
	return gcm.Open(nil, nonce, ct, []byte("gmcms-keystore-v1"))
}

func writeFile0600(path string, data []byte) error {
	f, err := os.OpenFile(path, os.O_WRONLY|os.O_CREATE|os.O_TRUNC, 0o600)
	if err != nil {
		return err
	}
	defer f.Close()
	_, err = f.Write(data)
	return err
}

func (s *softService) RandomBytes(n int) ([]byte, error) {
	b := make([]byte, n)
	if _, err := rand.Read(b); err != nil {
		return nil, errcode.CryptoUnavailable.Wrap(err)
	}
	return b, nil
}

func (s *softService) Hash(data []byte) []byte {
	sum := sm3.Sum(data)
	return sum[:]
}

func (s *softService) keyFor(p Purpose) ([]byte, error) {
	if !allowedPurposes[p] {
		return nil, errcode.CryptoPurposeMismatch
	}
	s.mu.RLock()
	defer s.mu.RUnlock()
	k, ok := s.dek[p]
	if !ok {
		return nil, errcode.CryptoUnavailable
	}
	return k, nil
}

func (s *softService) HMAC(p Purpose, data []byte) ([]byte, error) {
	if p != PurposeAuditHMAC && p != PurposeIndexHMAC {
		return nil, errcode.CryptoPurposeMismatch
	}
	key, err := s.keyFor(p)
	if err != nil {
		return nil, err
	}
	h := hmac.New(sm3.New, key)
	_, _ = h.Write(data)
	return h.Sum(nil), nil
}

func (s *softService) Encrypt(p Purpose, plaintext []byte) (string, error) {
	if p != PurposeFieldEncrypt && p != PurposeConfigSecret {
		return "", errcode.CryptoPurposeMismatch
	}
	key, err := s.keyFor(p)
	if err != nil {
		return "", err
	}
	block, err := sm4.NewCipher(key)
	if err != nil {
		return "", errcode.CryptoUnavailable.Wrap(err)
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return "", errcode.CryptoUnavailable.Wrap(err)
	}
	nonce := make([]byte, gcm.NonceSize())
	if _, err := rand.Read(nonce); err != nil {
		return "", errcode.CryptoUnavailable.Wrap(err)
	}
	ct := gcm.Seal(nil, nonce, plaintext, []byte("gmcms:"+string(p)))
	return fmt.Sprintf("v1.%s.1.%s", p, base64.StdEncoding.EncodeToString(append(nonce, ct...))), nil
}

func (s *softService) Decrypt(p Purpose, ciphertext string) ([]byte, error) {
	parts := strings.Split(ciphertext, ".")
	if len(parts) != 4 || parts[0] != "v1" {
		return nil, errcode.CryptoPurposeMismatch
	}
	if Purpose(parts[1]) != p || parts[2] != "1" {
		return nil, errcode.CryptoPurposeMismatch
	}
	key, err := s.keyFor(p)
	if err != nil {
		return nil, err
	}
	raw, err := base64.StdEncoding.DecodeString(parts[3])
	if err != nil {
		return nil, errcode.CryptoPurposeMismatch
	}
	block, err := sm4.NewCipher(key)
	if err != nil {
		return nil, errcode.CryptoUnavailable.Wrap(err)
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return nil, errcode.CryptoUnavailable.Wrap(err)
	}
	if len(raw) < gcm.NonceSize() {
		return nil, errcode.CryptoPurposeMismatch
	}
	nonce, ct := raw[:gcm.NonceSize()], raw[gcm.NonceSize():]
	plain, err := gcm.Open(nil, nonce, ct, []byte("gmcms:"+string(p)))
	if err != nil {
		return nil, errcode.CryptoPurposeMismatch
	}
	return plain, nil
}

// HashPassword uses PBKDF2-HMAC-SM3. Format: pbkdf2-sm3$iter$salt$hash.
func (s *softService) HashPassword(plain string) (string, error) {
	salt := make([]byte, 16)
	if _, err := rand.Read(salt); err != nil {
		return "", errcode.CryptoUnavailable.Wrap(err)
	}
	iter := s.iterations
	if iter <= 0 {
		iter = 120000
	}
	dk := pbkdf2.Key([]byte(plain), salt, iter, 32, sm3.New)
	return fmt.Sprintf("pbkdf2-sm3$%d$%s$%s", iter, base64.StdEncoding.EncodeToString(salt),
		base64.StdEncoding.EncodeToString(dk)), nil
}

func (s *softService) VerifyPassword(stored, plain string) bool {
	parts := strings.Split(stored, "$")
	if len(parts) != 4 || parts[0] != "pbkdf2-sm3" {
		return false
	}
	var iter int
	if _, err := fmt.Sscanf(parts[1], "%d", &iter); err != nil || iter < 10000 {
		return false
	}
	salt, err := base64.StdEncoding.DecodeString(parts[2])
	if err != nil {
		return false
	}
	want, err := base64.StdEncoding.DecodeString(parts[3])
	if err != nil {
		return false
	}
	got := pbkdf2.Key([]byte(plain), salt, iter, len(want), sm3.New)
	return subtle.ConstantTimeCompare(got, want) == 1
}

func (s *softService) SM2EncryptTransport(plain []byte) (string, error) {
	pub, err := s.SM2PublicKeyObject()
	if err != nil {
		return "", err
	}
	ct, err := sm2.Encrypt(rand.Reader, pub, plain, nil)
	if err != nil {
		return "", errcode.CryptoUnavailable.Wrap(err)
	}
	return base64.StdEncoding.EncodeToString(ct), nil
}

func (s *softService) SM2DecryptTransport(ciphertext []byte) ([]byte, error) {
	s.mu.RLock()
	priv := s.sm2Keys[PurposeLoginTransport]
	s.mu.RUnlock()
	if priv == nil {
		return nil, errcode.CryptoUnavailable
	}
	plain, err := sm2.Decrypt(priv, ciphertext)
	if err != nil {
		return nil, errcode.SM2DecryptFailed.Wrap(err)
	}
	return plain, nil
}

func (s *softService) SM2PublicKey() ([]byte, error) {
	pub, err := s.SM2PublicKeyObject()
	if err != nil {
		return nil, err
	}
	return elliptic.Marshal(sm2.P256(), pub.X, pub.Y), nil
}

func (s *softService) SM2PublicKeyObject() (*ecdsa.PublicKey, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	priv := s.sm2Keys[PurposeLoginTransport]
	if priv == nil {
		return nil, errcode.CryptoUnavailable
	}
	return &priv.PublicKey, nil
}

func (s *softService) Sign(p Purpose, message []byte) ([]byte, error) {
	if p != PurposeAuditSign {
		return nil, errcode.CryptoPurposeMismatch
	}
	s.mu.RLock()
	priv := s.sm2Keys[p]
	s.mu.RUnlock()
	if priv == nil {
		return nil, errcode.CryptoUnavailable
	}
	sig, err := sm2.SignASN1(rand.Reader, priv, message, sm2.DefaultSM2SignerOpts)
	if err != nil {
		return nil, errcode.CryptoUnavailable.Wrap(err)
	}
	return sig, nil
}

func (s *softService) Verify(p Purpose, message, signature []byte) bool {
	if p != PurposeAuditSign {
		return false
	}
	s.mu.RLock()
	priv := s.sm2Keys[p]
	s.mu.RUnlock()
	if priv == nil {
		return false
	}
	return sm2.VerifyASN1WithSM2(&priv.PublicKey, nil, message, signature)
}

func (s *softService) SignPublicKey(p Purpose) ([]byte, error) {
	if p != PurposeAuditSign {
		return nil, errcode.CryptoPurposeMismatch
	}
	s.mu.RLock()
	defer s.mu.RUnlock()
	priv := s.sm2Keys[p]
	if priv == nil {
		return nil, errcode.CryptoUnavailable
	}
	return elliptic.Marshal(sm2.P256(), priv.PublicKey.X, priv.PublicKey.Y), nil
}

// ParsePublicKey parses an uncompressed SM2 public key.
func ParsePublicKey(raw []byte) (*ecdsa.PublicKey, error) {
	return sm2.NewPublicKey(raw)
}

// VerifyWithPublicKey verifies an SM2 signature against an explicit public key.
func VerifyWithPublicKey(publicKey, message, signature []byte) bool {
	pub, err := sm2.NewPublicKey(publicKey)
	if err != nil {
		return false
	}
	return sm2.VerifyASN1WithSM2(pub, nil, message, signature)
}

// ParsePrivateKey parses a raw 32-byte SM2 private key (used by audit tooling).
func ParsePrivateKey(raw []byte) (*sm2.PrivateKey, error) {
	return sm2.NewPrivateKey(raw)
}

// HexDigest returns the lowercase hex SM3 digest of data.
func HexDigest(data []byte) string {
	sum := sm3.Sum(data)
	return hex.EncodeToString(sum[:])
}
