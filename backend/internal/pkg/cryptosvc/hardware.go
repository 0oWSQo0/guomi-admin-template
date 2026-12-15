package cryptosvc

import (
	"context"
	"crypto/cipher"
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

// ErrVendorDriverMissing is returned when a hardware provider is configured but
// no vendor adapter has been registered for the requested device kind. Only the
// SDF (GM/T 0018) and PKCS#11 abstractions are frozen in M2; the vendor and the
// number of devices are decided at project kickoff, after which a single
// adapter registration replaces this error.
var ErrVendorDriverMissing = errors.New("未注册硬件密码设备厂商驱动")

// DeviceInfo describes a hardware device without exposing key material.
type DeviceInfo struct {
	Kind         string `json:"kind"`
	Vendor       string `json:"vendor"`
	Model        string `json:"model"`
	Serial       string `json:"serial"`
	Library      string `json:"library"`
	KeysInDevice bool   `json:"keysInDevice"`
}

// Hardware is the vendor-neutral contract every SDF or PKCS#11 adapter
// implements. Keys are created and used inside the device; keyRef is an opaque
// handle that is safe to persist.
type Hardware interface {
	Info() DeviceInfo
	Open(ctx context.Context) error
	Close() error
	Health(ctx context.Context) error
	RandomBytes(ctx context.Context, n int) ([]byte, error)
	Encrypt(ctx context.Context, keyRef string, plaintext, aad []byte) ([]byte, error)
	Decrypt(ctx context.Context, keyRef string, ciphertext, aad []byte) ([]byte, error)
	HMAC(ctx context.Context, keyRef string, data []byte) ([]byte, error)
	Sign(ctx context.Context, keyRef string, message []byte) ([]byte, error)
	Verify(ctx context.Context, keyRef string, message, signature []byte) (bool, error)
	AsymmetricDecrypt(ctx context.Context, keyRef string, ciphertext []byte) ([]byte, error)
	GenerateKey(ctx context.Context, purpose string, algorithm string) (keyRef string, publicKey []byte, err error)
	DestroyKey(ctx context.Context, keyRef string) error
}

// SDFDriver is the frozen GM/T 0018 (SDF) adapter surface. A vendor adapter
// maps these methods onto SDF_OpenDevice, SDF_GenerateRandom,
// SDF_GenerateKeyPair_ECC, SDF_Encrypt/SDF_Decrypt, SDF_CalculateMAC and
// SDF_InternalSign_ECC / SDF_InternalVerify_ECC.
type SDFDriver interface {
	OpenDevice() error
	CloseDevice() error
	DeviceInfo() DeviceInfo
	GenerateRandom(n int) ([]byte, error)
	GenerateKeyPairECC(purpose string) (keyHandle string, publicKey []byte, err error)
	Encrypt(keyHandle string, plaintext, aad []byte) ([]byte, error)
	Decrypt(keyHandle string, ciphertext, aad []byte) ([]byte, error)
	CalculateMAC(keyHandle string, data []byte) ([]byte, error)
	InternalSignECC(keyHandle string, message []byte) ([]byte, error)
	InternalVerifyECC(keyHandle string, message, signature []byte) (bool, error)
	DestroyKey(keyHandle string) error
}

// PKCS11Driver is the frozen PKCS#11 adapter surface. A vendor adapter maps
// these methods onto C_Initialize, C_OpenSession, C_Login, C_GenerateKeyPair,
// C_Encrypt/C_Decrypt, C_Sign/C_Verify and C_DestroyObject.
type PKCS11Driver interface {
	Initialize() error
	Finalize() error
	TokenInfo() DeviceInfo
	OpenSession() error
	CloseSession() error
	Login(pin string) error
	GenerateRandom(n int) ([]byte, error)
	GenerateKeyPair(purpose string) (keyHandle string, publicKey []byte, err error)
	Encrypt(keyHandle string, plaintext, aad []byte) ([]byte, error)
	Decrypt(keyHandle string, ciphertext, aad []byte) ([]byte, error)
	Sign(keyHandle string, message []byte) ([]byte, error)
	Verify(keyHandle string, message, signature []byte) (bool, error)
	DestroyObject(keyHandle string) error
}

// Factory builds an adapter from configuration. It is called once at startup.
type Factory func(cfg config.DeviceConfig) (Hardware, error)

var (
	registryMu sync.RWMutex
	registry   = map[string]Factory{}
)

// RegisterHardware registers a vendor adapter for "sdf" or "pkcs11".
func RegisterHardware(kind string, f Factory) {
	registryMu.Lock()
	defer registryMu.Unlock()
	registry[strings.ToLower(kind)] = f
}

// NewHardware creates the configured adapter. The in-memory simulator is only
// available for development, test and fault-injection runs.
func NewHardware(cfg config.DeviceConfig) (Hardware, error) {
	kind := strings.ToLower(strings.TrimSpace(cfg.Kind))
	if kind != "sdf" && kind != "pkcs11" {
		return nil, fmt.Errorf("crypto.device.kind 必须是 sdf 或 pkcs11，当前为 %q", cfg.Kind)
	}
	if cfg.Simulator {
		return newSimulator(kind, cfg), nil
	}
	registryMu.RLock()
	factory := registry[kind]
	registryMu.RUnlock()
	if factory == nil {
		return nil, fmt.Errorf("%w: kind=%s library=%s（设备到场后注册适配器即可，无需改动业务代码）",
			ErrVendorDriverMissing, kind, cfg.Library)
	}
	return factory(cfg)
}

// pool bounds concurrent device sessions and applies a per-call timeout.
type pool struct {
	tokens  chan struct{}
	timeout time.Duration
	retries int
}

func newPool(size int, timeout time.Duration, retries int) *pool {
	if size <= 0 {
		size = 1
	}
	return &pool{tokens: make(chan struct{}, size), timeout: timeout, retries: retries}
}

func (p *pool) acquire(ctx context.Context) (context.Context, context.CancelFunc, error) {
	cctx, cancel := context.WithTimeout(ctx, p.timeout)
	select {
	case p.tokens <- struct{}{}:
		return cctx, func() { <-p.tokens; cancel() }, nil
	case <-cctx.Done():
		cancel()
		return nil, nil, errcode.CryptoUnavailable.WithDetails(map[string]string{"reason": "密码设备连接池等待超时"})
	}
}

type hsmKey struct {
	Purpose     Purpose `json:"purpose"`
	Version     int     `json:"version"`
	Ref         string  `json:"ref"`
	Algorithm   string  `json:"algorithm"`
	Status      string  `json:"status"`
	Public      string  `json:"public,omitempty"`
	CreatedAt   string  `json:"createdAt"`
	RotatedAt   string  `json:"rotatedAt,omitempty"`
	ArchivedAt  string  `json:"archivedAt,omitempty"`
	DestroyedAt string  `json:"destroyedAt,omitempty"`
}

type deviceKeyFile struct {
	Version int      `json:"version"`
	Keys    []hsmKey `json:"keys"`
}

type hsmService struct {
	cfg        config.CryptoConfig
	hw         Hardware
	info       DeviceInfo
	pool       *pool
	iterations int
	metaPath   string

	mu         sync.RWMutex
	keys       map[Purpose][]*hsmKey
	active     map[Purpose]int
	maxVersion map[Purpose]int

	degraded bool
	reason   string
	lastErr  string
	checked  time.Time
}

func newHardwareService(cfg config.CryptoConfig) (Service, error) {
	hw, err := NewHardware(cfg.Device)
	if err != nil {
		return nil, err
	}
	s := &hsmService{
		cfg: cfg, hw: hw, info: hw.Info(), iterations: cfg.PasswordIter,
		pool:       newPool(cfg.Device.PoolSize, time.Duration(cfg.Device.TimeoutMs)*time.Millisecond, cfg.Device.Retries),
		metaPath:   filepath.Join(cfg.KeyDir, "device-keys.json"),
		keys:       map[Purpose][]*hsmKey{},
		active:     map[Purpose]int{},
		maxVersion: map[Purpose]int{},
	}
	if err := os.MkdirAll(cfg.KeyDir, 0o700); err != nil {
		return nil, fmt.Errorf("创建密钥元数据目录: %w", err)
	}
	if err := s.open(); err != nil {
		return nil, err
	}
	return s, nil
}

func (s *hsmService) open() error {
	ctx, cancel := context.WithTimeout(context.Background(), time.Duration(s.cfg.Device.TimeoutMs)*time.Millisecond*3)
	defer cancel()
	if err := s.hw.Open(ctx); err != nil {
		return fmt.Errorf("打开密码设备失败: %w", err)
	}
	if err := s.loadMetadata(); err != nil {
		return err
	}
	if err := s.ensureKeys(ctx); err != nil {
		return err
	}
	s.checked = time.Now().UTC()
	return nil
}

func (s *hsmService) loadMetadata() error {
	raw, err := os.ReadFile(s.metaPath)
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	var file deviceKeyFile
	if err := json.Unmarshal(raw, &file); err != nil {
		return fmt.Errorf("解析设备密钥元数据: %w", err)
	}
	for i := range file.Keys {
		k := file.Keys[i]
		if k.Status == "" {
			k.Status = KeyActive
		}
		s.keys[k.Purpose] = append(s.keys[k.Purpose], &k)
		if k.Version > s.maxVersion[k.Purpose] {
			s.maxVersion[k.Purpose] = k.Version
		}
		if k.Status == KeyActive && k.Version > s.active[k.Purpose] {
			s.active[k.Purpose] = k.Version
		}
	}
	return nil
}

func (s *hsmService) persistMetadata() error {
	file := deviceKeyFile{Version: 1}
	for _, list := range s.keys {
		for _, k := range list {
			file.Keys = append(file.Keys, *k)
		}
	}
	raw, err := json.MarshalIndent(file, "", "  ")
	if err != nil {
		return err
	}
	tmp := s.metaPath + ".tmp"
	f, err := os.OpenFile(tmp, os.O_WRONLY|os.O_CREATE|os.O_TRUNC, 0o600)
	if err != nil {
		return err
	}
	if _, err := f.Write(raw); err != nil {
		f.Close()
		return err
	}
	if err := f.Close(); err != nil {
		return err
	}
	return os.Rename(tmp, s.metaPath)
}

func (s *hsmService) ensureKeys(ctx context.Context) error {
	dirty := false
	for _, p := range []Purpose{PurposeFieldEncrypt, PurposeConfigSecret, PurposeAuditHMAC, PurposeIndexHMAC} {
		if s.active[p] != 0 {
			continue
		}
		info, err := s.generate(ctx, p, "SM4")
		if err != nil {
			return err
		}
		s.active[p] = info.Version
		dirty = true
	}
	for _, p := range []Purpose{PurposeAuditSign, PurposeLoginTransport} {
		if s.active[p] != 0 {
			continue
		}
		info, err := s.generate(ctx, p, "SM2")
		if err != nil {
			return err
		}
		s.active[p] = info.Version
		dirty = true
	}
	if dirty {
		return s.persistMetadata()
	}
	return nil
}

func (s *hsmService) generate(ctx context.Context, p Purpose, algorithm string) (KeyInfo, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	next := s.maxVersion[p] + 1
	ref, pub, err := s.hw.GenerateKey(ctx, string(p), algorithm)
	if err != nil {
		s.markDegradedLocked(err)
		return KeyInfo{}, errcode.CryptoUnavailable.WithDetails(map[string]string{"reason": "密码设备生成密钥失败"})
	}
	entry := &hsmKey{
		Purpose: p, Version: next, Ref: ref, Algorithm: algorithm, Status: KeyActive,
		Public: base64.StdEncoding.EncodeToString(pub), CreatedAt: time.Now().UTC().Format(time.RFC3339),
	}
	s.keys[p] = append(s.keys[p], entry)
	s.active[p] = next
	s.maxVersion[p] = next
	return s.infoFrom(entry), nil
}

func (s *hsmService) infoFrom(k *hsmKey) KeyInfo {
	provider := s.info.Kind
	if provider == "" {
		provider = "hsm"
	}
	return KeyInfo{
		Purpose: k.Purpose, Version: k.Version, Algorithm: k.Algorithm, Status: normalizeStatus(k.Status),
		Provider: provider, CreatedAt: parseKeyTime(k.CreatedAt), RotatedAt: parseKeyTimePtr(k.RotatedAt),
		ArchivedAt: parseKeyTimePtr(k.ArchivedAt), DestroyedAt: parseKeyTimePtr(k.DestroyedAt), PublicKey: k.Public,
	}
}

func (s *hsmService) Provider() string {
	if s.info.Kind != "" {
		return s.info.Kind
	}
	return "hsm"
}

func (s *hsmService) keyRef(p Purpose, version int) (*hsmKey, error) {
	if !allowedPurposes[p] {
		return nil, errcode.CryptoPurposeMismatch
	}
	s.mu.RLock()
	defer s.mu.RUnlock()
	if version == 0 {
		version = s.active[p]
	}
	for _, k := range s.keys[p] {
		if k.Version == version {
			if k.Status == KeyDestroyed {
				return nil, errcode.CryptoUnavailable.WithDetails(map[string]string{"reason": "密钥已销毁"})
			}
			return k, nil
		}
	}
	return nil, errcode.CryptoUnavailable.WithDetails(map[string]string{"reason": "密钥版本不存在"})
}

func (s *hsmService) markDegradedLocked(err error) {
	s.degraded = true
	s.checked = time.Now().UTC()
	if err != nil {
		s.reason = "密码设备不可用"
		s.lastErr = err.Error()
	}
}

func (s *hsmService) writable() error {
	s.mu.RLock()
	defer s.mu.RUnlock()
	if s.degraded {
		reason := s.reason
		if reason == "" {
			reason = "密码设备处于降级状态，写操作快速失败"
		}
		return errcode.CryptoUnavailable.WithDetails(map[string]string{"reason": reason})
	}
	return nil
}

// call runs one device operation with pool, timeout and bounded retries. A
// persistent failure flips the service into degraded mode so that subsequent
// writes fail fast instead of queueing behind a dead device.
func (s *hsmService) call(ctx context.Context, op func(ctx context.Context) error) error {
	return s.callOpt(ctx, true, op)
}

// readCall performs a read-only device operation. A failure (for example an
// authentication tag mismatch on a single record) does not degrade the whole
// service; it is reported to the caller so that it can degrade the response
// instead of leaking plaintext.
func (s *hsmService) readCall(ctx context.Context, op func(ctx context.Context) error) error {
	return s.callOpt(ctx, false, op)
}

func (s *hsmService) callOpt(ctx context.Context, degrade bool, op func(ctx context.Context) error) error {
	if err := s.writable(); err != nil {
		return err
	}
	attempts := s.pool.retries + 1
	if attempts < 1 {
		attempts = 1
	}
	var last error
	for i := 0; i < attempts; i++ {
		cctx, release, err := s.pool.acquire(ctx)
		if err != nil {
			last = err
			break
		}
		err = op(cctx)
		release()
		if err == nil {
			s.mu.Lock()
			s.checked = time.Now().UTC()
			s.mu.Unlock()
			return nil
		}
		last = err
	}
	if !degrade {
		return errcode.CryptoUnavailable.WithDetails(map[string]string{"reason": "密码设备读取失败"})
	}
	s.mu.Lock()
	s.markDegradedLocked(last)
	s.mu.Unlock()
	return errcode.CryptoUnavailable.WithDetails(map[string]string{"reason": "密码设备调用失败"})
}

func (s *hsmService) RandomBytes(n int) ([]byte, error) {
	var out []byte
	err := s.call(context.Background(), func(ctx context.Context) error {
		b, err := s.hw.RandomBytes(ctx, n)
		if err != nil {
			return err
		}
		out = b
		return nil
	})
	return out, err
}

func (s *hsmService) Hash(data []byte) []byte {
	sum := sm3.Sum(data)
	return sum[:]
}

func (s *hsmService) HMAC(p Purpose, data []byte) ([]byte, error) {
	if p != PurposeAuditHMAC && p != PurposeIndexHMAC {
		return nil, errcode.CryptoPurposeMismatch
	}
	k, err := s.keyRef(p, 0)
	if err != nil {
		return nil, err
	}
	var out []byte
	err = s.call(context.Background(), func(ctx context.Context) error {
		v, err := s.hw.HMAC(ctx, k.Ref, data)
		if err != nil {
			return err
		}
		out = v
		return nil
	})
	return out, err
}

func (s *hsmService) Encrypt(p Purpose, plaintext []byte) (string, error) {
	if p != PurposeFieldEncrypt && p != PurposeConfigSecret {
		return "", errcode.CryptoPurposeMismatch
	}
	k, err := s.keyRef(p, 0)
	if err != nil {
		return "", err
	}
	aad := []byte("gmcms:" + string(p))
	var ct []byte
	err = s.call(context.Background(), func(ctx context.Context) error {
		v, err := s.hw.Encrypt(ctx, k.Ref, plaintext, aad)
		if err != nil {
			return err
		}
		ct = v
		return nil
	})
	if err != nil {
		return "", err
	}
	return fmt.Sprintf("v1.%s.%d.%s", p, k.Version, base64.StdEncoding.EncodeToString(ct)), nil
}

func (s *hsmService) Decrypt(p Purpose, ciphertext string) ([]byte, error) {
	parts := strings.Split(ciphertext, ".")
	if len(parts) != 4 || parts[0] != "v1" || Purpose(parts[1]) != p {
		return nil, errcode.CryptoPurposeMismatch
	}
	version, err := strconv.Atoi(parts[2])
	if err != nil || version <= 0 {
		return nil, errcode.CryptoPurposeMismatch
	}
	k, err := s.keyRef(p, version)
	if err != nil {
		return nil, err
	}
	raw, err := base64.StdEncoding.DecodeString(parts[3])
	if err != nil {
		return nil, errcode.CryptoPurposeMismatch
	}
	aad := []byte("gmcms:" + string(p))
	var plain []byte
	err = s.readCall(context.Background(), func(ctx context.Context) error {
		v, err := s.hw.Decrypt(ctx, k.Ref, raw, aad)
		if err != nil {
			return err
		}
		plain = v
		return nil
	})
	if err != nil {
		return nil, err
	}
	return plain, nil
}

func (s *hsmService) HashPassword(plain string) (string, error) {
	if err := s.writable(); err != nil {
		return "", err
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

func (s *hsmService) VerifyPassword(stored, plain string) bool {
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

func (s *hsmService) sm2Public(p Purpose) ([]byte, error) {
	k, err := s.keyRef(p, 0)
	if err != nil {
		return nil, err
	}
	pub, err := base64.StdEncoding.DecodeString(k.Public)
	if err != nil || len(pub) == 0 {
		return nil, errcode.CryptoUnavailable
	}
	return pub, nil
}

func (s *hsmService) SM2EncryptTransport(plain []byte) (string, error) {
	pubRaw, err := s.sm2Public(PurposeLoginTransport)
	if err != nil {
		return "", err
	}
	pub, err := sm2.NewPublicKey(pubRaw)
	if err != nil {
		return "", errcode.CryptoUnavailable.Wrap(err)
	}
	ct, err := sm2.Encrypt(rand.Reader, pub, plain, nil)
	if err != nil {
		return "", errcode.CryptoUnavailable.Wrap(err)
	}
	return base64.StdEncoding.EncodeToString(ct), nil
}

func (s *hsmService) SM2DecryptTransport(ciphertext []byte) ([]byte, error) {
	k, err := s.keyRef(PurposeLoginTransport, 0)
	if err != nil {
		return nil, err
	}
	var plain []byte
	err = s.readCall(context.Background(), func(ctx context.Context) error {
		v, err := s.hw.AsymmetricDecrypt(ctx, k.Ref, ciphertext)
		if err != nil {
			return err
		}
		plain = v
		return nil
	})
	if err != nil {
		return nil, errcode.SM2DecryptFailed
	}
	return plain, nil
}

func (s *hsmService) SM2PublicKey() ([]byte, error) { return s.sm2Public(PurposeLoginTransport) }

func (s *hsmService) Sign(p Purpose, message []byte) ([]byte, error) {
	if p != PurposeAuditSign {
		return nil, errcode.CryptoPurposeMismatch
	}
	k, err := s.keyRef(p, 0)
	if err != nil {
		return nil, err
	}
	var sig []byte
	err = s.call(context.Background(), func(ctx context.Context) error {
		v, err := s.hw.Sign(ctx, k.Ref, message)
		if err != nil {
			return err
		}
		sig = v
		return nil
	})
	return sig, err
}

func (s *hsmService) Verify(p Purpose, message, signature []byte) bool {
	if p != PurposeAuditSign {
		return false
	}
	k, err := s.keyRef(p, 0)
	if err != nil {
		return false
	}
	ok := false
	err = s.readCall(context.Background(), func(ctx context.Context) error {
		v, err := s.hw.Verify(ctx, k.Ref, message, signature)
		if err != nil {
			return err
		}
		ok = v
		return nil
	})
	return err == nil && ok
}

func (s *hsmService) SignPublicKey(p Purpose) ([]byte, error) {
	if p != PurposeAuditSign {
		return nil, errcode.CryptoPurposeMismatch
	}
	return s.sm2Public(p)
}

func (s *hsmService) Keys(ctx context.Context) ([]KeyInfo, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	out := []KeyInfo{}
	for _, list := range s.keys {
		for _, k := range list {
			out = append(out, s.infoFrom(k))
		}
	}
	return out, nil
}

func (s *hsmService) ActiveKey(p Purpose) (KeyInfo, error) {
	k, err := s.keyRef(p, 0)
	if err != nil {
		return KeyInfo{}, err
	}
	return s.infoFrom(k), nil
}

func (s *hsmService) RotateKey(ctx context.Context, p Purpose, actor string) (KeyInfo, error) {
	if !allowedPurposes[p] {
		return KeyInfo{}, errcode.CryptoPurposeMismatch
	}
	if err := s.writable(); err != nil {
		return KeyInfo{}, err
	}
	algorithm := "SM4"
	if p == PurposeAuditSign || p == PurposeLoginTransport {
		algorithm = "SM2"
	}
	info, err := s.generate(ctx, p, algorithm)
	if err != nil {
		return KeyInfo{}, err
	}
	s.mu.Lock()
	now := time.Now().UTC().Format(time.RFC3339)
	for _, k := range s.keys[p] {
		if k.Version < info.Version && k.Status == KeyActive {
			k.Status = KeyRotated
			k.RotatedAt = now
		}
	}
	if err := s.persistMetadata(); err != nil {
		s.mu.Unlock()
		return KeyInfo{}, errcode.Internal.Wrap(err)
	}
	s.mu.Unlock()
	return info, nil
}

func (s *hsmService) ArchiveKey(ctx context.Context, p Purpose, version int, actor string) (KeyInfo, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.active[p] == version {
		return KeyInfo{}, errcode.Conflict.WithDetails(map[string]string{"reason": "活动密钥不能归档，请先轮换"})
	}
	for _, k := range s.keys[p] {
		if k.Version == version {
			if k.Status == KeyDestroyed {
				return KeyInfo{}, errcode.Conflict.WithDetails(map[string]string{"reason": "密钥已销毁"})
			}
			k.Status = KeyArchived
			k.ArchivedAt = time.Now().UTC().Format(time.RFC3339)
			if err := s.persistMetadata(); err != nil {
				return KeyInfo{}, errcode.Internal.Wrap(err)
			}
			return s.infoFrom(k), nil
		}
	}
	return KeyInfo{}, errcode.NotFound
}

func (s *hsmService) DestroyKey(ctx context.Context, p Purpose, version int, actor string) error {
	s.mu.Lock()
	if s.active[p] == version {
		s.mu.Unlock()
		return errcode.Conflict.WithDetails(map[string]string{"reason": "活动密钥不能销毁，请先轮换"})
	}
	var target *hsmKey
	for _, k := range s.keys[p] {
		if k.Version == version {
			target = k
			break
		}
	}
	if target == nil {
		s.mu.Unlock()
		return errcode.NotFound
	}
	if target.Status == KeyDestroyed {
		s.mu.Unlock()
		return nil
	}
	ref := target.Ref
	s.mu.Unlock()
	if err := s.call(ctx, func(ctx context.Context) error { return s.hw.DestroyKey(ctx, ref) }); err != nil {
		return err
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	target.Status = KeyDestroyed
	target.DestroyedAt = time.Now().UTC().Format(time.RFC3339)
	target.Ref = ""
	if err := s.persistMetadata(); err != nil {
		return errcode.Internal.Wrap(err)
	}
	return nil
}

func (s *hsmService) Health() Health {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return Health{
		Provider: s.Provider(), Healthy: !s.degraded, Writable: !s.degraded, Degraded: s.degraded,
		Reason: s.reason, CheckedAt: s.checked, KeyBackend: "hardware",
		Details: map[string]string{
			"kind": s.info.Kind, "vendor": s.info.Vendor, "model": s.info.Model,
			"serial": s.info.Serial, "lastError": s.lastErr,
		},
	}
}

func (s *hsmService) CheckHealth(ctx context.Context) error {
	cctx, cancel := context.WithTimeout(ctx, time.Duration(s.cfg.Device.TimeoutMs)*time.Millisecond)
	defer cancel()
	err := s.hw.Health(cctx)
	s.mu.Lock()
	defer s.mu.Unlock()
	s.checked = time.Now().UTC()
	if err != nil {
		s.degraded = true
		s.reason = "密码设备健康检查失败"
		s.lastErr = err.Error()
		return errcode.CryptoUnavailable.WithDetails(map[string]string{"reason": s.reason})
	}
	s.degraded = false
	s.reason = ""
	return nil
}

// SimulateFailure is exposed for CRYPTO-08 fault injection tests.
func (s *hsmService) SimulateFailure(reason string) {
	if sim, ok := s.hw.(*simulator); ok {
		sim.setDown(true)
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	s.degraded = true
	s.reason = reason
	s.lastErr = reason
	s.checked = time.Now().UTC()
}

func (s *hsmService) Recover() {
	if sim, ok := s.hw.(*simulator); ok {
		sim.setDown(false)
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	s.degraded = false
	s.reason = ""
	s.checked = time.Now().UTC()
}

// ---- in-memory simulator ----

type simKey struct {
	kind   string
	sm4Key []byte
	sm2    *sm2.PrivateKey
}

type simulator struct {
	mu    sync.RWMutex
	kind  string
	down  bool
	keys  map[string]*simKey
	seq   int
	delay time.Duration
}

func newSimulator(kind string, cfg config.DeviceConfig) *simulator {
	return &simulator{
		kind: kind, keys: map[string]*simKey{},
		delay: time.Duration(cfg.TimeoutMs/6) * time.Millisecond,
	}
}

func (s *simulator) setDown(down bool) {
	s.mu.Lock()
	s.down = down
	s.mu.Unlock()
}

func (s *simulator) ensureUp() error {
	s.mu.RLock()
	defer s.mu.RUnlock()
	if s.down {
		return errors.New("simulated device disconnected")
	}
	return nil
}

func (s *simulator) Info() DeviceInfo {
	return DeviceInfo{
		Kind: s.kind, Vendor: "simulator", Model: "GM/T 0018 / PKCS#11 simulated token",
		Serial: "SIM-0001", Library: "internal", KeysInDevice: true,
	}
}

func (s *simulator) Open(ctx context.Context) error { return nil }
func (s *simulator) Close() error                   { return nil }
func (s *simulator) Health(ctx context.Context) error {
	return s.ensureUp()
}

func (s *simulator) RandomBytes(ctx context.Context, n int) ([]byte, error) {
	if err := s.ensureUp(); err != nil {
		return nil, err
	}
	b := make([]byte, n)
	_, err := rand.Read(b)
	return b, err
}

func (s *simulator) key(ref string) (*simKey, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	k, ok := s.keys[ref]
	if !ok {
		return nil, errors.New("unknown key handle")
	}
	return k, nil
}

func (s *simulator) GenerateKey(ctx context.Context, purpose, algorithm string) (string, []byte, error) {
	if err := s.ensureUp(); err != nil {
		return "", nil, err
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	s.seq++
	ref := fmt.Sprintf("sim-%s-%d", purpose, s.seq)
	k := &simKey{kind: algorithm}
	var pub []byte
	if algorithm == "SM2" {
		priv, err := sm2.GenerateKey(rand.Reader)
		if err != nil {
			return "", nil, err
		}
		k.sm2 = priv
		pub = elliptic.Marshal(sm2.P256(), priv.PublicKey.X, priv.PublicKey.Y)
	} else {
		key := make([]byte, 16)
		if _, err := rand.Read(key); err != nil {
			return "", nil, err
		}
		k.sm4Key = key
	}
	s.keys[ref] = k
	return ref, pub, nil
}

func (s *simulator) Encrypt(ctx context.Context, ref string, plaintext, aad []byte) ([]byte, error) {
	if err := s.ensureUp(); err != nil {
		return nil, err
	}
	k, err := s.key(ref)
	if err != nil {
		return nil, err
	}
	block, err := sm4.NewCipher(k.sm4Key)
	if err != nil {
		return nil, err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return nil, err
	}
	nonce := make([]byte, gcm.NonceSize())
	if _, err := rand.Read(nonce); err != nil {
		return nil, err
	}
	return gcm.Seal(nonce, nonce, plaintext, aad), nil
}

func (s *simulator) Decrypt(ctx context.Context, ref string, ciphertext, aad []byte) ([]byte, error) {
	if err := s.ensureUp(); err != nil {
		return nil, err
	}
	k, err := s.key(ref)
	if err != nil {
		return nil, err
	}
	block, err := sm4.NewCipher(k.sm4Key)
	if err != nil {
		return nil, err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return nil, err
	}
	if len(ciphertext) < gcm.NonceSize() {
		return nil, errors.New("ciphertext too short")
	}
	nonce, ct := ciphertext[:gcm.NonceSize()], ciphertext[gcm.NonceSize():]
	return gcm.Open(nil, nonce, ct, aad)
}

func (s *simulator) HMAC(ctx context.Context, ref string, data []byte) ([]byte, error) {
	if err := s.ensureUp(); err != nil {
		return nil, err
	}
	k, err := s.key(ref)
	if err != nil {
		return nil, err
	}
	h := hmac.New(sm3.New, k.sm4Key)
	_, _ = h.Write(data)
	return h.Sum(nil), nil
}

func (s *simulator) Sign(ctx context.Context, ref string, message []byte) ([]byte, error) {
	if err := s.ensureUp(); err != nil {
		return nil, err
	}
	k, err := s.key(ref)
	if err != nil || k.sm2 == nil {
		return nil, errors.New("signing key unavailable")
	}
	return sm2.SignASN1(rand.Reader, k.sm2, message, sm2.DefaultSM2SignerOpts)
}

func (s *simulator) Verify(ctx context.Context, ref string, message, signature []byte) (bool, error) {
	if err := s.ensureUp(); err != nil {
		return false, err
	}
	k, err := s.key(ref)
	if err != nil || k.sm2 == nil {
		return false, errors.New("signing key unavailable")
	}
	return sm2.VerifyASN1WithSM2(&k.sm2.PublicKey, nil, message, signature), nil
}

func (s *simulator) AsymmetricDecrypt(ctx context.Context, ref string, ciphertext []byte) ([]byte, error) {
	if err := s.ensureUp(); err != nil {
		return nil, err
	}
	k, err := s.key(ref)
	if err != nil || k.sm2 == nil {
		return nil, errors.New("transport key unavailable")
	}
	return sm2.Decrypt(k.sm2, ciphertext)
}

func (s *simulator) DestroyKey(ctx context.Context, ref string) error {
	if err := s.ensureUp(); err != nil {
		return err
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if k, ok := s.keys[ref]; ok {
		if k.sm4Key != nil {
			wipe(k.sm4Key)
		}
		if k.sm2 != nil {
			k.sm2.D.SetInt64(0)
		}
		delete(s.keys, ref)
	}
	return nil
}

// FingerprintDevice returns a stable identifier for audit records.
func FingerprintDevice(info DeviceInfo) string {
	return strings.TrimSpace(info.Kind + "/" + info.Vendor + "/" + info.Serial)
}

// DeviceKeyFingerprint is a helper used by tests and tooling.
func DeviceKeyFingerprint(pub []byte) string {
	sum := sm3.Sum(pub)
	return hex.EncodeToString(sum[:])
}
