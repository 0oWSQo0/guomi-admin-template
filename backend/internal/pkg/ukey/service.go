// Package ukey implements the V1.1 UKey/certificate login skeleton: a
// challenge-response contract between a local agent and the backend, SM2
// signature verification, certificate-chain validation, offline CRL/OCSP
// revocation policy and certificate-to-account binding.
//
// The feature is default-off. No code path in V1.0.4 calls into this package
// unless auth.ukey.enabled is explicitly set to true.
package ukey

import (
	"context"
	"crypto/ecdsa"
	"crypto/rand"
	"encoding/base64"
	"encoding/hex"
	"fmt"
	"strings"
	"sync"
	"time"

	"github.com/emmansun/gmsm/sm2"
	"github.com/emmansun/gmsm/sm3"
	"github.com/emmansun/gmsm/smx509"
)

const (
	Algorithm  = "SM2-with-SM3"
	maxPending = 4096
)

// Config is the runtime configuration of the UKey service.
type Config struct {
	Enabled        bool
	Mode           string // optional | required (policy placeholder)
	ChallengeTTL   time.Duration
	ClockSkew      time.Duration
	MaxChainDepth  int
	TrustRootsFile string
	CRLFile        string
	CRLMaxAge      time.Duration
	OCSPMode       string // off | optional | required
	OCSPChecker    OCSPChecker
	BindingsFile   string

	now func() time.Time
}

// ChallengeRequest asks the backend for a one-time signing challenge.
type ChallengeRequest struct {
	CertChain []string `json:"certChain"`
	Username  string   `json:"username,omitempty"`
}

// Challenge is returned to the local agent. Message is the base64 canonical
// string the agent must sign with the UKey private key (SM2 default user ID).
type Challenge struct {
	ChallengeID string    `json:"challengeId"`
	Purpose     string    `json:"purpose"`
	Nonce       string    `json:"nonce"`
	Message     string    `json:"message"`
	Algorithm   string    `json:"algorithm"`
	Fingerprint string    `json:"fingerprint"`
	Subject     string    `json:"subject"`
	ExpiresAt   time.Time `json:"expiresAt"`
}

// LoginRequest completes a login challenge.
type LoginRequest struct {
	ChallengeID string   `json:"challengeId"`
	CertChain   []string `json:"certChain"`
	Signature   string   `json:"signature"`
}

// BindRequest completes an account-binding challenge.
type BindRequest struct {
	ChallengeID string   `json:"challengeId"`
	CertChain   []string `json:"certChain"`
	Signature   string   `json:"signature"`
	Label       string   `json:"label,omitempty"`
}

// Presentation is the verified certificate after a successful challenge.
type Presentation struct {
	Fingerprint string
	Subject     string
	Issuer      string
	Serial      string
	NotAfter    time.Time
	Username    string
	UserID      int64
}

type challengeEntry struct {
	purpose     string
	userID      int64
	username    string
	fingerprint string
	canonical   []byte
	expiresAt   time.Time
}

// Service owns the challenge store, certificate verifier and binding store.
type Service struct {
	cfg        Config
	enabled    bool
	verifier   *certVerifier
	store      *fileBindingStore
	now        func() time.Time
	mu         sync.Mutex
	challenges map[string]*challengeEntry
}

// New builds the service. A disabled configuration never touches the
// filesystem, so existing installations are unaffected.
func New(cfg Config) (*Service, error) {
	if cfg.Mode == "" {
		cfg.Mode = "optional"
	}
	cfg.Mode = strings.ToLower(cfg.Mode)
	if cfg.Mode != "optional" && cfg.Mode != "required" {
		return nil, fmt.Errorf("%w: mode 必须是 optional 或 required", ErrInvalidInput)
	}
	if cfg.OCSPMode == "" {
		cfg.OCSPMode = "off"
	}
	cfg.OCSPMode = strings.ToLower(cfg.OCSPMode)
	switch cfg.OCSPMode {
	case "off", "optional", "required":
	default:
		return nil, fmt.Errorf("%w: ocspMode 必须是 off/optional/required", ErrInvalidInput)
	}
	if cfg.ChallengeTTL <= 0 {
		cfg.ChallengeTTL = 120 * time.Second
	}
	if cfg.ClockSkew < 0 {
		cfg.ClockSkew = 0
	}
	if cfg.ClockSkew == 0 {
		cfg.ClockSkew = 60 * time.Second
	}
	if cfg.MaxChainDepth <= 0 {
		cfg.MaxChainDepth = 4
	}
	if cfg.now == nil {
		cfg.now = time.Now
	}
	if !cfg.Enabled {
		return &Service{cfg: cfg, now: cfg.now, challenges: map[string]*challengeEntry{}}, nil
	}
	if strings.TrimSpace(cfg.TrustRootsFile) == "" {
		return nil, fmt.Errorf("%w: 启用 UKey 必须配置 trustRootsFile", ErrInvalidInput)
	}
	if strings.TrimSpace(cfg.CRLFile) == "" && cfg.OCSPMode == "off" {
		return nil, fmt.Errorf("%w: 启用 UKey 必须配置离线 CRL 或 OCSP", ErrInvalidInput)
	}
	if cfg.OCSPMode != "off" && cfg.OCSPChecker == nil {
		return nil, fmt.Errorf("%w: ocspMode=%s 但未注入 OCSP 适配器", ErrInvalidInput, cfg.OCSPMode)
	}
	verifier, err := newCertVerifier(cfg)
	if err != nil {
		return nil, err
	}
	store, err := newFileBindingStore(cfg.BindingsFile)
	if err != nil {
		return nil, err
	}
	return &Service{
		cfg: cfg, enabled: true, verifier: verifier, store: store, now: cfg.now,
		challenges: map[string]*challengeEntry{},
	}, nil
}

// Enabled reports whether the feature is active.
func (s *Service) Enabled() bool { return s != nil && s.enabled }

// Mode returns the configured policy placeholder.
func (s *Service) Mode() string { return s.cfg.Mode }

// IssueChallenge verifies the certificate up front, then stores a one-time
// challenge bound to the leaf fingerprint, purpose and (for binding) account.
func (s *Service) IssueChallenge(ctx context.Context, purpose string, userID int64, username string, in ChallengeRequest) (*Challenge, error) {
	if !s.Enabled() {
		return nil, ErrDisabled
	}
	if purpose != "login" && purpose != "bind" {
		return nil, fmt.Errorf("%w: purpose 必须是 login 或 bind", ErrInvalidInput)
	}
	if purpose == "bind" && userID <= 0 {
		return nil, fmt.Errorf("%w: 绑定挑战必须来自已登录账号", ErrInvalidInput)
	}
	if len(username) > 64 || strings.ContainsAny(username, "\r\n\x00") {
		return nil, fmt.Errorf("%w: username 不合法", ErrInvalidInput)
	}
	chain, err := s.verifier.verifyChain(in.CertChain)
	if err != nil {
		return nil, err
	}
	if err := s.verifier.checkRevocation(ctx, chain); err != nil {
		return nil, err
	}
	leaf := chain[0]
	fingerprint := Fingerprint(leaf)
	id, err := randomHex(16)
	if err != nil {
		return nil, err
	}
	nonce, err := randomBase64(32)
	if err != nil {
		return nil, err
	}
	canonical := buildCanonical(purpose, id, nonce, fingerprint, username)
	now := s.now().UTC()
	entry := &challengeEntry{
		purpose: purpose, userID: userID, username: username, fingerprint: fingerprint,
		canonical: []byte(canonical), expiresAt: now.Add(s.cfg.ChallengeTTL),
	}
	s.mu.Lock()
	s.pruneLocked(now)
	if len(s.challenges) >= maxPending {
		s.mu.Unlock()
		return nil, ErrChallengeExceeded
	}
	s.challenges[id] = entry
	s.mu.Unlock()
	return &Challenge{
		ChallengeID: id, Purpose: purpose, Nonce: nonce, Message: base64.StdEncoding.EncodeToString(entry.canonical),
		Algorithm: Algorithm, Fingerprint: fingerprint, Subject: leaf.Subject.String(),
		ExpiresAt: entry.expiresAt,
	}, nil
}

// Login consumes a login challenge and resolves the bound account.
func (s *Service) Login(ctx context.Context, in LoginRequest) (*Presentation, error) {
	if !s.Enabled() {
		return nil, ErrDisabled
	}
	entry, err := s.consume("login", in.ChallengeID)
	if err != nil {
		return nil, err
	}
	leaf, err := s.verifyPresentation(ctx, entry, in.CertChain, in.Signature)
	if err != nil {
		return nil, err
	}
	binding, err := s.store.byFingerprint(entry.fingerprint)
	if err != nil {
		return nil, err
	}
	if entry.username != "" && !strings.EqualFold(entry.username, binding.Username) {
		return nil, ErrUsernameMismatch
	}
	now := s.now().UTC()
	_ = s.store.touch(entry.fingerprint, now)
	return &Presentation{
		Fingerprint: entry.fingerprint, Subject: binding.Subject, Issuer: binding.Issuer,
		Serial: binding.Serial, NotAfter: leaf.NotAfter, Username: binding.Username, UserID: binding.UserID,
	}, nil
}

// Bind consumes a bind challenge and stores the certificate-to-account link.
func (s *Service) Bind(ctx context.Context, userID int64, username string, in BindRequest) (*Binding, error) {
	if !s.Enabled() {
		return nil, ErrDisabled
	}
	entry, err := s.consume("bind", in.ChallengeID)
	if err != nil {
		return nil, err
	}
	if entry.userID != userID || entry.username != "" && !strings.EqualFold(entry.username, username) {
		return nil, ErrUsernameMismatch
	}
	leaf, err := s.verifyPresentation(ctx, entry, in.CertChain, in.Signature)
	if err != nil {
		return nil, err
	}
	label := strings.TrimSpace(in.Label)
	if len(label) > 64 || strings.ContainsAny(label, "\r\n\x00") {
		return nil, fmt.Errorf("%w: label 不合法", ErrInvalidInput)
	}
	if label == "" {
		label = leaf.Subject.CommonName
	}
	b := Binding{
		Fingerprint: entry.fingerprint, Subject: leaf.Subject.String(), Issuer: leaf.Issuer.String(),
		Serial: strings.ToUpper(leaf.SerialNumber.Text(16)), UserID: userID, Username: username,
		Label: label, BoundAt: s.now().UTC(),
	}
	if err := s.store.put(b); err != nil {
		return nil, err
	}
	stored, err := s.store.byFingerprint(entry.fingerprint)
	if err != nil {
		return nil, err
	}
	return stored, nil
}

// List returns the current account's bindings.
func (s *Service) List(userID int64) ([]Binding, error) {
	if !s.Enabled() {
		return nil, ErrDisabled
	}
	return s.store.byUser(userID), nil
}

// Unbind removes one certificate from the current account.
func (s *Service) Unbind(userID int64, fingerprint string) error {
	if !s.Enabled() {
		return ErrDisabled
	}
	fingerprint = strings.ToLower(strings.TrimSpace(fingerprint))
	if len(fingerprint) != 64 {
		return fmt.Errorf("%w: fingerprint 必须是 64 位十六进制", ErrInvalidInput)
	}
	if _, err := hex.DecodeString(fingerprint); err != nil {
		return fmt.Errorf("%w: fingerprint 必须是 64 位十六进制", ErrInvalidInput)
	}
	return s.store.delete(userID, fingerprint)
}

// ReloadCRL hot-reloads the offline CRL file (ops action).
func (s *Service) ReloadCRL() error {
	if !s.Enabled() {
		return ErrDisabled
	}
	if s.cfg.CRLFile == "" {
		return fmt.Errorf("%w: 未配置离线 CRL", ErrRevocationStale)
	}
	return s.verifier.reloadCRL()
}

func (s *Service) consume(purpose, id string) (*challengeEntry, error) {
	id = strings.TrimSpace(id)
	if id == "" {
		return nil, fmt.Errorf("%w: challengeId 不能为空", ErrInvalidInput)
	}
	now := s.now().UTC()
	s.mu.Lock()
	defer s.mu.Unlock()
	entry, ok := s.challenges[id]
	if !ok {
		return nil, ErrChallengeInvalid
	}
	delete(s.challenges, id)
	s.pruneLocked(now)
	if entry.purpose != purpose {
		return nil, ErrChallengeInvalid
	}
	if !now.Before(entry.expiresAt) {
		return nil, ErrChallengeExpired
	}
	return entry, nil
}

func (s *Service) pruneLocked(now time.Time) {
	for id, entry := range s.challenges {
		if !now.Before(entry.expiresAt) {
			delete(s.challenges, id)
		}
	}
}

func (s *Service) verifyPresentation(ctx context.Context, entry *challengeEntry, certChain []string, signature string) (*smx509.Certificate, error) {
	chain, err := s.verifier.verifyChain(certChain)
	if err != nil {
		return nil, err
	}
	leaf := chain[0]
	if Fingerprint(leaf) != entry.fingerprint {
		return nil, fmt.Errorf("%w: 证书与挑战不匹配", ErrSignatureInvalid)
	}
	if err := s.verifier.checkRevocation(ctx, chain); err != nil {
		return nil, err
	}
	raw, err := decodeSignature(signature)
	if err != nil {
		return nil, err
	}
	pub, ok := leaf.PublicKey.(*ecdsa.PublicKey)
	if !ok || !sm2.IsSM2PublicKey(pub) {
		return nil, fmt.Errorf("%w: 证书公钥不是 SM2", ErrInvalidChain)
	}
	if !sm2.VerifyASN1WithSM2(pub, nil, entry.canonical, raw) {
		return nil, ErrSignatureInvalid
	}
	return leaf, nil
}

func decodeSignature(value string) ([]byte, error) {
	value = strings.TrimSpace(value)
	if value == "" {
		return nil, fmt.Errorf("%w: signature 不能为空", ErrInvalidInput)
	}
	if raw, err := base64.StdEncoding.DecodeString(value); err == nil && len(raw) > 0 {
		return raw, nil
	}
	if raw, err := base64.RawStdEncoding.DecodeString(value); err == nil && len(raw) > 0 {
		return raw, nil
	}
	return nil, fmt.Errorf("%w: signature 必须是 base64", ErrInvalidInput)
}

func buildCanonical(purpose, id, nonce, fingerprint, username string) string {
	return fmt.Sprintf("gmcms-ukey-v1\npurpose=%s\nchallenge=%s\nnonce=%s\nfingerprint=%s\nuser=%s",
		purpose, id, nonce, fingerprint, username)
}

// Fingerprint returns the SM3 digest of the leaf DER, used as the stable
// certificate identifier in bindings, audit records and API paths.
func Fingerprint(cert *smx509.Certificate) string {
	sum := sm3.Sum(cert.Raw)
	return hex.EncodeToString(sum[:])
}

func randomHex(n int) (string, error) {
	b := make([]byte, n)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	return hex.EncodeToString(b), nil
}

func randomBase64(n int) (string, error) {
	b := make([]byte, n)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	return base64.StdEncoding.EncodeToString(b), nil
}
