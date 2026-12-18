package ukey

import (
	"bytes"
	"context"
	"crypto/x509"
	"encoding/base64"
	"encoding/pem"
	"fmt"
	"os"
	"strings"
	"time"

	"github.com/emmansun/gmsm/sm2"
	"github.com/emmansun/gmsm/smx509"
)

// OCSPStatus is the tri-state result required by RFC 6960.
type OCSPStatus int

const (
	OCSPGood OCSPStatus = iota
	OCSPRevoked
	OCSPUnknown
)

// OCSPChecker is the vendor-neutral OCSP hook. The V1.1 pre-research skeleton
// ships no network implementation: deployments either use the offline CRL
// file, or inject an OCSP adapter during real-device integration.
type OCSPChecker interface {
	Check(ctx context.Context, leaf, issuer *smx509.Certificate) (OCSPStatus, error)
}

type certVerifier struct {
	roots         *smx509.CertPool
	crlPath       string
	crl           *smx509.RevocationList
	crlMaxAge     time.Duration
	ocsp          OCSPChecker
	ocspMode      string
	clockSkew     time.Duration
	maxChainDepth int
	now           func() time.Time
}

func newCertVerifier(cfg Config) (*certVerifier, error) {
	roots, err := loadRoots(cfg.TrustRootsFile)
	if err != nil {
		return nil, err
	}
	v := &certVerifier{
		roots: roots, crlPath: cfg.CRLFile, crlMaxAge: cfg.CRLMaxAge,
		ocsp: cfg.OCSPChecker, ocspMode: cfg.OCSPMode, clockSkew: cfg.ClockSkew,
		maxChainDepth: cfg.MaxChainDepth, now: cfg.now,
	}
	if cfg.CRLFile != "" {
		if err := v.reloadCRL(); err != nil {
			return nil, err
		}
	}
	return v, nil
}

func loadRoots(path string) (*smx509.CertPool, error) {
	raw, err := os.ReadFile(path)
	if err != nil {
		return nil, fmt.Errorf("%w: 读取信任根失败: %v", ErrInvalidChain, err)
	}
	pool := smx509.NewCertPool()
	if !pool.AppendCertsFromPEM(raw) {
		return nil, fmt.Errorf("%w: 信任根文件中没有可解析的证书", ErrInvalidChain)
	}
	return pool, nil
}

func (v *certVerifier) reloadCRL() error {
	raw, err := os.ReadFile(v.crlPath)
	if err != nil {
		return fmt.Errorf("%w: 读取 CRL 失败: %v", ErrRevocationStale, err)
	}
	der := raw
	if block, _ := pem.Decode(raw); block != nil {
		der = block.Bytes
	}
	crl, err := smx509.ParseRevocationList(der)
	if err != nil {
		return fmt.Errorf("%w: 解析 CRL 失败: %v", ErrRevocationStale, err)
	}
	v.crl = crl
	return nil
}

// parseChain accepts PEM blocks or base64 DER, leaf first.
func parseChain(items []string) ([]*smx509.Certificate, error) {
	if len(items) == 0 {
		return nil, fmt.Errorf("%w: certChain 不能为空", ErrInvalidInput)
	}
	out := make([]*smx509.Certificate, 0, len(items))
	for _, item := range items {
		item = strings.TrimSpace(item)
		if item == "" {
			return nil, fmt.Errorf("%w: certChain 含空项", ErrInvalidInput)
		}
		if strings.Contains(item, "BEGIN CERTIFICATE") {
			rest := []byte(item)
			for {
				var block *pem.Block
				block, rest = pem.Decode(rest)
				if block == nil {
					break
				}
				cert, err := smx509.ParseCertificate(block.Bytes)
				if err != nil {
					return nil, fmt.Errorf("%w: %v", ErrInvalidChain, err)
				}
				out = append(out, cert)
			}
			continue
		}
		der, err := base64.StdEncoding.DecodeString(item)
		if err != nil {
			return nil, fmt.Errorf("%w: 证书不是 PEM 或 base64 DER", ErrInvalidInput)
		}
		cert, err := smx509.ParseCertificate(der)
		if err != nil {
			return nil, fmt.Errorf("%w: %v", ErrInvalidChain, err)
		}
		out = append(out, cert)
	}
	return out, nil
}

// verifyChain builds and validates a chain against the configured roots and
// returns the verified chain (leaf first).
func (v *certVerifier) verifyChain(items []string) ([]*smx509.Certificate, error) {
	parsed, err := parseChain(items)
	if err != nil {
		return nil, err
	}
	if len(parsed) > v.maxChainDepth {
		return nil, fmt.Errorf("%w: 证书链超过 %d 级", ErrInvalidChain, v.maxChainDepth)
	}
	leaf := parsed[0]
	if leaf.IsCA {
		return nil, fmt.Errorf("%w: 登录证书不能是 CA 证书", ErrInvalidChain)
	}
	if leaf.KeyUsage != 0 && leaf.KeyUsage&x509.KeyUsageDigitalSignature == 0 {
		return nil, fmt.Errorf("%w: 证书用途不包含数字签名", ErrInvalidChain)
	}
	if !sm2.IsSM2PublicKey(leaf.PublicKey) {
		return nil, fmt.Errorf("%w: 证书公钥不是 SM2", ErrInvalidChain)
	}
	intermediates := smx509.NewCertPool()
	for _, ca := range parsed[1:] {
		intermediates.AddCert(ca)
	}
	now := v.now()
	if now.Add(v.clockSkew).Before(leaf.NotBefore) || now.Add(-v.clockSkew).After(leaf.NotAfter) {
		return nil, ErrCertExpired
	}
	chains, err := leaf.Verify(smx509.VerifyOptions{
		Roots:         v.roots,
		Intermediates: intermediates,
		CurrentTime:   now,
		KeyUsages:     []smx509.ExtKeyUsage{smx509.ExtKeyUsageAny},
	})
	if err != nil {
		return nil, fmt.Errorf("%w: %v", ErrInvalidChain, err)
	}
	if len(chains) == 0 || len(chains[0]) == 0 {
		return nil, fmt.Errorf("%w: 未形成有效证书链", ErrInvalidChain)
	}
	leaf = chains[0][0]
	if now.Add(v.clockSkew).Before(leaf.NotBefore) || now.Add(-v.clockSkew).After(leaf.NotAfter) {
		return nil, ErrCertExpired
	}
	return chains[0], nil
}

// checkRevocation enforces fail-closed revocation: a stale or unverifiable CRL
// never degrades into "assume valid".
func (v *certVerifier) checkRevocation(ctx context.Context, chain []*smx509.Certificate) error {
	leaf := chain[0]
	now := v.now()
	checked := false
	if v.crl != nil {
		if err := v.checkCRL(leaf, chain, now); err != nil {
			return err
		}
		checked = true
	}
	if v.ocspMode != "off" && v.ocsp != nil {
		issuer := issuerOf(chain)
		if issuer == nil {
			return fmt.Errorf("%w: 缺少签发者证书", ErrInvalidChain)
		}
		status, err := v.ocsp.Check(ctx, leaf, issuer)
		switch {
		case err != nil || status == OCSPUnknown:
			if v.ocspMode == "required" || !checked {
				return ErrOCSPUnavailable
			}
		case status == OCSPRevoked:
			return ErrCertRevoked
		default:
			checked = true
		}
	}
	if !checked {
		return ErrRevocationStale
	}
	return nil
}

func (v *certVerifier) checkCRL(leaf *smx509.Certificate, chain []*smx509.Certificate, now time.Time) error {
	crl := v.crl
	if crl.NextUpdate.IsZero() || !now.Add(-v.clockSkew).Before(crl.NextUpdate) {
		return fmt.Errorf("%w: CRL 已超过 nextUpdate", ErrRevocationStale)
	}
	if v.crlMaxAge > 0 && now.Add(-v.crlMaxAge).After(crl.ThisUpdate) {
		return fmt.Errorf("%w: CRL 超过最大缓存时间", ErrRevocationStale)
	}
	var issuer *smx509.Certificate
	for _, ca := range chain[1:] {
		if bytes.Equal(crl.RawIssuer, ca.RawSubject) {
			issuer = ca
			break
		}
	}
	if issuer == nil {
		return fmt.Errorf("%w: CRL 签发者不在证书链中", ErrRevocationStale)
	}
	if !issuer.IsCA {
		return fmt.Errorf("%w: CRL 签发者不是 CA", ErrRevocationStale)
	}
	if issuer.KeyUsage != 0 && issuer.KeyUsage&x509.KeyUsageCRLSign == 0 {
		return fmt.Errorf("%w: CRL 签发者缺少 CRLSign 用途", ErrRevocationStale)
	}
	if err := issuer.CheckSignature(crl.SignatureAlgorithm, crl.RawTBSRevocationList, crl.Signature); err != nil {
		return fmt.Errorf("%w: CRL 签名校验失败: %v", ErrRevocationStale, err)
	}
	for _, entry := range crl.RevokedCertificateEntries {
		if entry.SerialNumber != nil && entry.SerialNumber.Cmp(leaf.SerialNumber) == 0 {
			return ErrCertRevoked
		}
	}
	return nil
}

func issuerOf(chain []*smx509.Certificate) *smx509.Certificate {
	if len(chain) < 2 {
		return nil
	}
	return chain[1]
}
