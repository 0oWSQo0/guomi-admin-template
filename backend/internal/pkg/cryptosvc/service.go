// Package cryptosvc is the only place in the code base that knows about
// cryptographic algorithms, key material and key hierarchy. Business code
// calls semantic operations only.
//
// M2 adds three properties on top of M1:
//   - versioned keys with an explicit lifecycle (active → rotated → archived →
//     destroyed) and metadata that never contains key material;
//   - a vendor-neutral SDF (GM/T 0018) / PKCS#11 device abstraction with a
//     connection pool, timeouts, retries and health checks;
//   - a degradation policy: when the password service is unavailable, write
//     operations fail fast while read operations keep working from the
//     in-memory key cache. There is never a fallback to plaintext or to a
//     software algorithm behind an operator's back.
package cryptosvc

import (
	"context"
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
	"strconv"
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

// Key lifecycle states.
const (
	KeyActive    = "active"
	KeyRotated   = "rotated"
	KeyArchived  = "archived"
	KeyDestroyed = "destroyed"
)

var allowedPurposes = map[Purpose]bool{
	PurposeFieldEncrypt: true, PurposeConfigSecret: true, PurposeAuditHMAC: true,
	PurposeIndexHMAC: true, PurposeAuditSign: true, PurposeLoginTransport: true,
}

// KeyInfo is the only key representation that may leave this package. It never
// carries key bytes, wrapped blobs or device session handles.
type KeyInfo struct {
	Purpose     Purpose    `json:"purpose"`
	Version     int        `json:"version"`
	Algorithm   string     `json:"algorithm"`
	Status      string     `json:"status"`
	Provider    string     `json:"provider"`
	CreatedAt   time.Time  `json:"createdAt"`
	RotatedAt   *time.Time `json:"rotatedAt,omitempty"`
	ArchivedAt  *time.Time `json:"archivedAt,omitempty"`
	DestroyedAt *time.Time `json:"destroyedAt,omitempty"`
	PublicKey   string     `json:"publicKey,omitempty"`
}

// Health is the externally visible state of the password service.
type Health struct {
	Provider   string            `json:"provider"`
	Healthy    bool              `json:"healthy"`
	Writable   bool              `json:"writable"`
	Degraded   bool              `json:"degraded"`
	Reason     string            `json:"reason,omitempty"`
	CheckedAt  time.Time         `json:"checkedAt"`
	Details    map[string]string `json:"details,omitempty"`
	KeyBackend string            `json:"keyBackend"`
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

	// Key lifecycle. All methods return metadata only.
	Keys(ctx context.Context) ([]KeyInfo, error)
	ActiveKey(p Purpose) (KeyInfo, error)
	RotateKey(ctx context.Context, p Purpose, actor string) (KeyInfo, error)
	ArchiveKey(ctx context.Context, p Purpose, version int, actor string) (KeyInfo, error)
	DestroyKey(ctx context.Context, p Purpose, version int, actor string) error

	// Health and degradation.
	Health() Health
	CheckHealth(ctx context.Context) error
}

// FaultController is implemented by development and test providers so that the
// degradation policy can be exercised without a physical device.
type FaultController interface {
	SimulateFailure(reason string)
	Recover()
}

type keyEntry struct {
	Purpose     Purpose `json:"purpose"`
	Version     int     `json:"version"`
	Algorithm   string  `json:"algorithm"`
	Wrapped     string  `json:"wrapped"`
	Status      string  `json:"status"`
	CreatedAt   string  `json:"createdAt"`
	RotatedAt   string  `json:"rotatedAt,omitempty"`
	ArchivedAt  string  `json:"archivedAt,omitempty"`
	DestroyedAt string  `json:"destroyedAt,omitempty"`
}

type keyFile struct {
	Version int        `json:"version"`
	Keys    []keyEntry `json:"keys"`
	SM2     []sm2Entry `json:"sm2"`
}

type sm2Entry struct {
	Purpose     Purpose `json:"purpose"`
	Version     int     `json:"version"`
	Private     string  `json:"privateWrapped"`
	Public      string  `json:"public"`
	Status      string  `json:"status"`
	CreatedAt   string  `json:"createdAt"`
	RotatedAt   string  `json:"rotatedAt,omitempty"`
	ArchivedAt  string  `json:"archivedAt,omitempty"`
	DestroyedAt string  `json:"destroyedAt,omitempty"`
}

type softService struct {
	mu         sync.RWMutex
	dir        string
	iterations int
	root       []byte
	kek        []byte
	file       keyFile
	deks       map[Purpose]map[int][]byte
	sm2Keys    map[Purpose]map[int]*sm2.PrivateKey
	active     map[Purpose]int
	maxVersion map[Purpose]int

	degraded bool
	reason   string
	lastErr  string
	checked  time.Time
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
			deks:       map[Purpose]map[int][]byte{},
			sm2Keys:    map[Purpose]map[int]*sm2.PrivateKey{},
			active:     map[Purpose]int{},
			maxVersion: map[Purpose]int{},
		}
		if err := s.loadOrInit(); err != nil {
			return nil, err
		}
		return s, nil
	case "hsm", "sdf", "pkcs11":
		if env == "prod" && cfg.Device.Simulator {
			return nil, fmt.Errorf("生产模式禁止使用模拟密码设备")
		}
		return newHardwareService(cfg)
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
	keyPath := filepath.Join(s.dir, "keystore.json")
	hardenFile0600(rootPath)
	hardenFile0600(keyPath)
	_, keystoreErr := os.Stat(keyPath)
	root, err := os.ReadFile(rootPath)
	if err == nil && errors.Is(keystoreErr, os.ErrNotExist) {
		return fmt.Errorf("root key 存在但 keystore.json 缺失，拒绝重建密钥；请从备份恢复 %s", s.dir)
	}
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
	for i := range s.file.Keys {
		k := &s.file.Keys[i]
		if k.Version <= 0 {
			k.Version = 1
		}
		if k.Status == "" {
			k.Status = KeyActive
		}
		if k.Status == KeyDestroyed {
			s.bumpVersionLocked(k.Purpose, k.Version)
			continue
		}
		plain, err := s.unwrap(k.Wrapped)
		if err != nil {
			return fmt.Errorf("unwrap key %s v%d: %w", k.Purpose, k.Version, err)
		}
		if s.deks[k.Purpose] == nil {
			s.deks[k.Purpose] = map[int][]byte{}
		}
		s.deks[k.Purpose][k.Version] = plain
		s.bumpVersionLocked(k.Purpose, k.Version)
		s.pickActiveLocked(k.Purpose, k.Version, k.Status)
	}
	for i := range s.file.SM2 {
		k := &s.file.SM2[i]
		if k.Version <= 0 {
			k.Version = 1
		}
		if k.Status == "" {
			k.Status = KeyActive
		}
		if k.Status == KeyDestroyed {
			s.bumpVersionLocked(k.Purpose, k.Version)
			continue
		}
		der, err := s.unwrap(k.Private)
		if err != nil {
			return fmt.Errorf("unwrap sm2 key %s v%d: %w", k.Purpose, k.Version, err)
		}
		priv, err := sm2.NewPrivateKey(der)
		if err != nil {
			return fmt.Errorf("parse sm2 key %s v%d: %w", k.Purpose, k.Version, err)
		}
		if s.sm2Keys[k.Purpose] == nil {
			s.sm2Keys[k.Purpose] = map[int]*sm2.PrivateKey{}
		}
		s.sm2Keys[k.Purpose][k.Version] = priv
		s.bumpVersionLocked(k.Purpose, k.Version)
		s.pickActiveLocked(k.Purpose, k.Version, k.Status)
	}
	created := false
	for _, p := range []Purpose{PurposeFieldEncrypt, PurposeConfigSecret, PurposeAuditHMAC, PurposeIndexHMAC} {
		if s.active[p] == 0 {
			if err := s.ensurePurposeLocked(p); err != nil {
				return err
			}
			created = true
		}
	}
	for _, p := range []Purpose{PurposeAuditSign, PurposeLoginTransport} {
		if s.active[p] == 0 {
			if err := s.ensureSM2Locked(p); err != nil {
				return err
			}
			created = true
		}
	}
	if created {
		if err := s.persistLocked(); err != nil {
			return err
		}
	}
	return nil
}

func (s *softService) bumpVersionLocked(p Purpose, v int) {
	if v > s.maxVersion[p] {
		s.maxVersion[p] = v
	}
}

func (s *softService) pickActiveLocked(p Purpose, v int, status string) {
	if status == KeyActive && v > s.active[p] {
		s.active[p] = v
	}
}

func (s *softService) activeVersion(p Purpose) int {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return s.active[p]
}

func (s *softService) ensurePurposeLocked(p Purpose) error {
	if s.active[p] > 0 {
		return nil
	}
	v := s.maxVersion[p] + 1
	key := make([]byte, 16)
	if _, err := rand.Read(key); err != nil {
		return err
	}
	wrapped, err := s.wrap(key)
	if err != nil {
		return err
	}
	s.deks[p] = map[int][]byte{v: key}
	s.active[p] = v
	s.maxVersion[p] = v
	s.file.Keys = append(s.file.Keys, keyEntry{
		Purpose: p, Version: v, Algorithm: "SM4-GCM", Wrapped: wrapped, Status: KeyActive,
		CreatedAt: time.Now().UTC().Format(time.RFC3339),
	})
	return nil
}

func (s *softService) ensureSM2Locked(p Purpose) error {
	if s.active[p] > 0 {
		return nil
	}
	v := s.maxVersion[p] + 1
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
	s.sm2Keys[p] = map[int]*sm2.PrivateKey{v: priv}
	s.active[p] = v
	s.maxVersion[p] = v
	s.file.SM2 = append(s.file.SM2, sm2Entry{
		Purpose: p, Version: v, Private: wrapped, Public: base64.StdEncoding.EncodeToString(pub),
		Status: KeyActive, CreatedAt: time.Now().UTC().Format(time.RFC3339),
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
	if err := f.Chmod(0o600); err != nil {
		return err
	}
	_, err = f.Write(data)
	return err
}

// hardenFile0600 repairs the mode of an existing key material file so a loose
// umask or a manual copy cannot leave root.key/keystore.json readable by others.
func hardenFile0600(path string) {
	info, err := os.Stat(path)
	if err != nil || !info.Mode().IsRegular() {
		return
	}
	if info.Mode().Perm()&0o077 != 0 {
		_ = os.Chmod(path, 0o600)
	}
}

func (s *softService) RandomBytes(n int) ([]byte, error) {
	if !s.readable() {
		return nil, errcode.CryptoUnavailable
	}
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

func (s *softService) readable() bool { return true }

func (s *softService) writable() bool {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return !s.degraded
}

func (s *softService) unavailable() error {
	s.mu.RLock()
	reason := s.reason
	s.mu.RUnlock()
	if reason == "" {
		return errcode.CryptoUnavailable
	}
	return errcode.CryptoUnavailable.WithDetails(map[string]string{"reason": reason})
}

func (s *softService) keyFor(p Purpose, version int) ([]byte, error) {
	if !allowedPurposes[p] {
		return nil, errcode.CryptoPurposeMismatch
	}
	s.mu.RLock()
	defer s.mu.RUnlock()
	if version == 0 {
		version = s.active[p]
	}
	k, ok := s.deks[p][version]
	if !ok {
		return nil, errcode.CryptoUnavailable.WithDetails(map[string]string{"reason": "密钥版本不可用或已销毁"})
	}
	return k, nil
}

func (s *softService) HMAC(p Purpose, data []byte) ([]byte, error) {
	if p != PurposeAuditHMAC && p != PurposeIndexHMAC {
		return nil, errcode.CryptoPurposeMismatch
	}
	if !s.writable() {
		return nil, s.unavailable()
	}
	key, err := s.keyFor(p, 0)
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
	if !s.writable() {
		return "", s.unavailable()
	}
	version := s.activeVersion(p)
	key, err := s.keyFor(p, version)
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
	return fmt.Sprintf("v1.%s.%d.%s", p, version, base64.StdEncoding.EncodeToString(append(nonce, ct...))), nil
}

func (s *softService) Decrypt(p Purpose, ciphertext string) ([]byte, error) {
	parts := strings.Split(ciphertext, ".")
	if len(parts) != 4 || parts[0] != "v1" {
		return nil, errcode.CryptoPurposeMismatch
	}
	if Purpose(parts[1]) != p {
		return nil, errcode.CryptoPurposeMismatch
	}
	version, err := strconv.Atoi(parts[2])
	if err != nil || version <= 0 {
		return nil, errcode.CryptoPurposeMismatch
	}
	key, err := s.keyFor(p, version)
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
	if !s.writable() {
		return "", s.unavailable()
	}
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
	if !s.writable() {
		return "", s.unavailable()
	}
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
	priv := s.transportKey()
	if priv == nil {
		return nil, errcode.CryptoUnavailable
	}
	plain, err := sm2.Decrypt(priv, ciphertext)
	if err != nil {
		return nil, errcode.SM2DecryptFailed.Wrap(err)
	}
	return plain, nil
}

func (s *softService) transportKey() *sm2.PrivateKey {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return s.sm2Keys[PurposeLoginTransport][s.active[PurposeLoginTransport]]
}

func (s *softService) SM2PublicKey() ([]byte, error) {
	pub, err := s.SM2PublicKeyObject()
	if err != nil {
		return nil, err
	}
	return elliptic.Marshal(sm2.P256(), pub.X, pub.Y), nil
}

func (s *softService) SM2PublicKeyObject() (*ecdsa.PublicKey, error) {
	priv := s.transportKey()
	if priv == nil {
		return nil, errcode.CryptoUnavailable
	}
	return &priv.PublicKey, nil
}

func (s *softService) signKey(p Purpose) *sm2.PrivateKey {
	s.mu.RLock()
	defer s.mu.RUnlock()
	if p != PurposeAuditSign {
		return nil
	}
	return s.sm2Keys[p][s.active[p]]
}

func (s *softService) Sign(p Purpose, message []byte) ([]byte, error) {
	if p != PurposeAuditSign {
		return nil, errcode.CryptoPurposeMismatch
	}
	if !s.writable() {
		return nil, s.unavailable()
	}
	priv := s.signKey(p)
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
	priv := s.signKey(p)
	if priv == nil {
		return false
	}
	return sm2.VerifyASN1WithSM2(&priv.PublicKey, nil, message, signature)
}

func (s *softService) SignPublicKey(p Purpose) ([]byte, error) {
	return s.PublicKeyFor(p, 0)
}

// PublicKeyFor returns the SM2 public key of a specific signing key version so
// that archived audit anchors remain verifiable.
func (s *softService) PublicKeyFor(p Purpose, version int) ([]byte, error) {
	if p != PurposeAuditSign && p != PurposeLoginTransport {
		return nil, errcode.CryptoPurposeMismatch
	}
	s.mu.RLock()
	defer s.mu.RUnlock()
	if version == 0 {
		version = s.active[p]
	}
	priv := s.sm2Keys[p][version]
	if priv == nil {
		return nil, errcode.CryptoUnavailable
	}
	return elliptic.Marshal(sm2.P256(), priv.PublicKey.X, priv.PublicKey.Y), nil
}

// ---- key lifecycle ----

func (s *softService) Keys(ctx context.Context) ([]KeyInfo, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	out := make([]KeyInfo, 0, len(s.file.Keys)+len(s.file.SM2))
	for _, k := range s.file.Keys {
		out = append(out, keyInfoFromEntry(k))
	}
	for _, k := range s.file.SM2 {
		out = append(out, keyInfoFromSM2(k))
	}
	return out, nil
}

func keyInfoFromEntry(k keyEntry) KeyInfo {
	return KeyInfo{
		Purpose: k.Purpose, Version: k.Version, Algorithm: k.Algorithm, Status: normalizeStatus(k.Status),
		Provider: "soft", CreatedAt: parseKeyTime(k.CreatedAt), RotatedAt: parseKeyTimePtr(k.RotatedAt),
		ArchivedAt: parseKeyTimePtr(k.ArchivedAt), DestroyedAt: parseKeyTimePtr(k.DestroyedAt),
	}
}

func keyInfoFromSM2(k sm2Entry) KeyInfo {
	return KeyInfo{
		Purpose: k.Purpose, Version: k.Version, Algorithm: "SM2", Status: normalizeStatus(k.Status),
		Provider: "soft", CreatedAt: parseKeyTime(k.CreatedAt), RotatedAt: parseKeyTimePtr(k.RotatedAt),
		ArchivedAt: parseKeyTimePtr(k.ArchivedAt), DestroyedAt: parseKeyTimePtr(k.DestroyedAt),
		PublicKey: k.Public,
	}
}

func normalizeStatus(status string) string {
	if status == "" {
		return KeyActive
	}
	return status
}

func parseKeyTime(raw string) time.Time {
	t, _ := time.Parse(time.RFC3339, raw)
	return t
}

func parseKeyTimePtr(raw string) *time.Time {
	if raw == "" {
		return nil
	}
	t, err := time.Parse(time.RFC3339, raw)
	if err != nil {
		return nil
	}
	return &t
}

func (s *softService) ActiveKey(p Purpose) (KeyInfo, error) {
	if !allowedPurposes[p] {
		return KeyInfo{}, errcode.CryptoPurposeMismatch
	}
	s.mu.RLock()
	defer s.mu.RUnlock()
	v := s.active[p]
	for _, k := range s.file.Keys {
		if k.Purpose == p && k.Version == v {
			return keyInfoFromEntry(k), nil
		}
	}
	for _, k := range s.file.SM2 {
		if k.Purpose == p && k.Version == v {
			return keyInfoFromSM2(k), nil
		}
	}
	return KeyInfo{}, errcode.NotFound
}

func (s *softService) RotateKey(ctx context.Context, p Purpose, actor string) (KeyInfo, error) {
	if !allowedPurposes[p] {
		return KeyInfo{}, errcode.CryptoPurposeMismatch
	}
	if !s.writable() {
		return KeyInfo{}, s.unavailable()
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	now := time.Now().UTC().Format(time.RFC3339)
	next := s.maxVersion[p] + 1
	if p == PurposeAuditSign || p == PurposeLoginTransport {
		priv, err := sm2.GenerateKey(rand.Reader)
		if err != nil {
			return KeyInfo{}, errcode.CryptoUnavailable.Wrap(err)
		}
		der := priv.D.FillBytes(make([]byte, 32))
		wrapped, err := s.wrap(der)
		if err != nil {
			return KeyInfo{}, errcode.CryptoUnavailable.Wrap(err)
		}
		pub := elliptic.Marshal(sm2.P256(), priv.PublicKey.X, priv.PublicKey.Y)
		s.sm2Keys[p][next] = priv
		s.file.SM2 = append(s.file.SM2, sm2Entry{
			Purpose: p, Version: next, Private: wrapped, Public: base64.StdEncoding.EncodeToString(pub),
			Status: KeyActive, CreatedAt: now,
		})
		for i := range s.file.SM2 {
			entry := &s.file.SM2[i]
			if entry.Purpose == p && entry.Version < next && entry.Status == KeyActive {
				entry.Status = KeyRotated
				entry.RotatedAt = now
			}
		}
		s.active[p] = next
		s.maxVersion[p] = next
		if err := s.persistLocked(); err != nil {
			return KeyInfo{}, errcode.Internal.Wrap(err)
		}
		for _, k := range s.file.SM2 {
			if k.Purpose == p && k.Version == next {
				return keyInfoFromSM2(k), nil
			}
		}
		return KeyInfo{}, errcode.Internal
	}
	key := make([]byte, 16)
	if _, err := rand.Read(key); err != nil {
		return KeyInfo{}, errcode.CryptoUnavailable.Wrap(err)
	}
	wrapped, err := s.wrap(key)
	if err != nil {
		return KeyInfo{}, errcode.CryptoUnavailable.Wrap(err)
	}
	if s.deks[p] == nil {
		s.deks[p] = map[int][]byte{}
	}
	s.deks[p][next] = key
	for i := range s.file.Keys {
		entry := &s.file.Keys[i]
		if entry.Purpose == p && entry.Status == KeyActive {
			entry.Status = KeyRotated
			entry.RotatedAt = now
		}
	}
	info := KeyInfo{Purpose: p, Version: next, Algorithm: "SM4-GCM", Status: KeyActive, Provider: "soft",
		CreatedAt: time.Now().UTC()}
	s.file.Keys = append(s.file.Keys, keyEntry{
		Purpose: p, Version: next, Algorithm: "SM4-GCM", Wrapped: wrapped, Status: KeyActive, CreatedAt: now,
	})
	s.active[p] = next
	s.maxVersion[p] = next
	if err := s.persistLocked(); err != nil {
		return KeyInfo{}, errcode.Internal.Wrap(err)
	}
	return info, nil
}

func (s *softService) ArchiveKey(ctx context.Context, p Purpose, version int, actor string) (KeyInfo, error) {
	if !allowedPurposes[p] {
		return KeyInfo{}, errcode.CryptoPurposeMismatch
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	now := time.Now().UTC().Format(time.RFC3339)
	if s.active[p] == version {
		return KeyInfo{}, errcode.Conflict.WithDetails(map[string]string{"reason": "活动密钥不能归档，请先轮换"})
	}
	for i := range s.file.Keys {
		k := &s.file.Keys[i]
		if k.Purpose == p && k.Version == version {
			if k.Status == KeyDestroyed {
				return KeyInfo{}, errcode.Conflict.WithDetails(map[string]string{"reason": "密钥已销毁"})
			}
			k.Status = KeyArchived
			k.ArchivedAt = now
			if err := s.persistLocked(); err != nil {
				return KeyInfo{}, errcode.Internal.Wrap(err)
			}
			return keyInfoFromEntry(*k), nil
		}
	}
	for i := range s.file.SM2 {
		k := &s.file.SM2[i]
		if k.Purpose == p && k.Version == version {
			if k.Status == KeyDestroyed {
				return KeyInfo{}, errcode.Conflict.WithDetails(map[string]string{"reason": "密钥已销毁"})
			}
			k.Status = KeyArchived
			k.ArchivedAt = now
			if err := s.persistLocked(); err != nil {
				return KeyInfo{}, errcode.Internal.Wrap(err)
			}
			return keyInfoFromSM2(*k), nil
		}
	}
	return KeyInfo{}, errcode.NotFound
}

func (s *softService) DestroyKey(ctx context.Context, p Purpose, version int, actor string) error {
	if !allowedPurposes[p] {
		return errcode.CryptoPurposeMismatch
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.active[p] == version {
		return errcode.Conflict.WithDetails(map[string]string{"reason": "活动密钥不能销毁，请先轮换"})
	}
	now := time.Now().UTC().Format(time.RFC3339)
	for i := range s.file.Keys {
		k := &s.file.Keys[i]
		if k.Purpose == p && k.Version == version {
			wipe(s.deks[p][version])
			delete(s.deks[p], version)
			k.Status = KeyDestroyed
			k.DestroyedAt = now
			k.Wrapped = ""
			if err := s.persistLocked(); err != nil {
				return errcode.Internal.Wrap(err)
			}
			return nil
		}
	}
	for i := range s.file.SM2 {
		k := &s.file.SM2[i]
		if k.Purpose == p && k.Version == version {
			if priv := s.sm2Keys[p][version]; priv != nil {
				priv.D.SetInt64(0)
			}
			delete(s.sm2Keys[p], version)
			k.Status = KeyDestroyed
			k.DestroyedAt = now
			k.Private = ""
			if err := s.persistLocked(); err != nil {
				return errcode.Internal.Wrap(err)
			}
			return nil
		}
	}
	return errcode.NotFound
}

func wipe(b []byte) {
	for i := range b {
		b[i] = 0
	}
}

// ---- health ----

func (s *softService) Health() Health {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return Health{
		Provider: "soft", Healthy: !s.degraded, Writable: !s.degraded, Degraded: s.degraded,
		Reason: s.reason, CheckedAt: s.checked, KeyBackend: "keystore.json (SM4-GCM wrapped)",
		Details: map[string]string{"lastError": s.lastErr},
	}
}

func (s *softService) CheckHealth(ctx context.Context) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.checked = time.Now().UTC()
	if s.degraded {
		return errcode.CryptoUnavailable.WithDetails(map[string]string{"reason": s.reason})
	}
	return nil
}

// SimulateFailure puts the software provider into degraded mode. It exists so
// that CRYPTO-08 fault injection can be tested without hardware.
func (s *softService) SimulateFailure(reason string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.degraded = true
	s.reason = reason
	s.lastErr = reason
	s.checked = time.Now().UTC()
}

// Recover leaves degraded mode.
func (s *softService) Recover() {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.degraded = false
	s.reason = ""
	s.checked = time.Now().UTC()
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
