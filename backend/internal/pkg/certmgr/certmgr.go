// Package certmgr parses, describes and validates the dual certificate pair:
// the signing certificate and the encryption certificate are managed
// separately. It also provides the handshake hook that refuses revoked
// certificates on an optional direct TLS listener.
package certmgr

import (
	"crypto/x509"
	"encoding/pem"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/emmansun/gmsm/sm3"
	"github.com/emmansun/gmsm/smx509"

	"gmcms.local/server/internal/pkg/errcode"
)

// Usage distinguishes the two certificates that must never be merged.
type Usage string

const (
	UsageSign    Usage = "sign"
	UsageEncrypt Usage = "encrypt"
)

// ValidUsage reports whether the value is a supported certificate purpose.
func ValidUsage(u Usage) bool { return u == UsageSign || u == UsageEncrypt }

// Info is the parsed metadata persisted for a certificate. Private keys are
// never part of this structure.
type Info struct {
	Subject      string
	Issuer       string
	SerialNumber string
	NotBefore    time.Time
	NotAfter     time.Time
	Algorithm    string
	Fingerprint  string
	Chain        []string
	DNSNames     []string
}

// DaysUntilExpiry returns the whole days left before the certificate expires.
// Negative values mean the certificate has already expired.
func (i Info) DaysUntilExpiry(now time.Time) int {
	return int(i.NotAfter.Sub(now).Hours() / 24)
}

type parsed struct {
	raw       []byte
	subject   string
	issuer    string
	serial    string
	notBefore time.Time
	notAfter  time.Time
	algorithm string
	dnsNames  []string
	std       *x509.Certificate // nil for SM2 certificates
}

func parsePEM(certPEM []byte) (*parsed, error) {
	block, _ := pem.Decode(certPEM)
	if block == nil || block.Type != "CERTIFICATE" {
		return nil, errcode.InvalidArgument.WithDetails(map[string]string{"certPem": "必须为 PEM 编码的 CERTIFICATE"})
	}
	return parseDER(block.Bytes)
}

func parseDER(der []byte) (*parsed, error) {
	if c, err := smx509.ParseCertificate(der); err == nil {
		return &parsed{
			raw: der, subject: c.Subject.String(), issuer: c.Issuer.String(),
			serial:    strings.ToUpper(c.SerialNumber.Text(16)),
			notBefore: c.NotBefore.UTC(), notAfter: c.NotAfter.UTC(),
			algorithm: c.PublicKeyAlgorithm.String(), dnsNames: append([]string{}, c.DNSNames...),
		}, nil
	}
	c, err := x509.ParseCertificate(der)
	if err != nil {
		return nil, errcode.InvalidArgument.WithDetails(map[string]string{"certPem": "证书解析失败"})
	}
	return &parsed{
		raw: der, subject: c.Subject.String(), issuer: c.Issuer.String(),
		serial:    strings.ToUpper(c.SerialNumber.Text(16)),
		notBefore: c.NotBefore.UTC(), notAfter: c.NotAfter.UTC(),
		algorithm: c.PublicKeyAlgorithm.String(), dnsNames: append([]string{}, c.DNSNames...), std: c,
	}, nil
}

func fingerprint(der []byte) string {
	sum := sm3.Sum(der)
	return fmt.Sprintf("%x", sum)
}

// Parse reads a PEM certificate and its optional chain.
func Parse(certPEM, chainPEM []byte) (*Info, error) {
	leaf, err := parsePEM(certPEM)
	if err != nil {
		return nil, err
	}
	info := &Info{
		Subject: leaf.subject, Issuer: leaf.issuer, SerialNumber: leaf.serial,
		NotBefore: leaf.notBefore, NotAfter: leaf.notAfter, Algorithm: leaf.algorithm,
		Fingerprint: fingerprint(leaf.raw), DNSNames: leaf.dnsNames,
	}
	rest := chainPEM
	for {
		var block *pem.Block
		block, rest = pem.Decode(rest)
		if block == nil {
			break
		}
		if block.Type != "CERTIFICATE" {
			continue
		}
		c, err := parseDER(block.Bytes)
		if err != nil {
			return nil, errcode.InvalidArgument.WithDetails(map[string]string{"chainPem": "证书链包含无法解析的证书"})
		}
		info.Chain = append(info.Chain, fingerprint(c.raw))
	}
	return info, nil
}

// VerifyChain checks a standard (RSA/ECDSA) chain when it can be built. SM2
// chains are terminated and validated by the national cryptography gateway, so
// only structural parsing is enforced here.
func VerifyChain(certPEM, chainPEM []byte) error {
	leaf, err := parsePEM(certPEM)
	if err != nil {
		return err
	}
	added := 0
	pool := x509.NewCertPool()
	rest := chainPEM
	for {
		var block *pem.Block
		block, rest = pem.Decode(rest)
		if block == nil {
			break
		}
		if block.Type != "CERTIFICATE" {
			continue
		}
		if pool.AppendCertsFromPEM(pem.EncodeToMemory(block)) {
			added++
		}
	}
	if added == 0 {
		return errors.New("证书链为空")
	}
	if leaf.std == nil {
		return nil
	}
	inter := x509.NewCertPool()
	if !inter.AppendCertsFromPEM(chainPEM) {
		return errors.New("证书链解析失败")
	}
	if _, err := leaf.std.Verify(x509.VerifyOptions{Roots: pool, Intermediates: inter, KeyUsages: []x509.ExtKeyUsage{x509.ExtKeyUsageAny}}); err != nil {
		return fmt.Errorf("证书链校验失败: %w", err)
	}
	return nil
}

// Fingerprint returns the SM3 fingerprint of a PEM certificate.
func Fingerprint(certPEM []byte) (string, error) {
	leaf, err := parsePEM(certPEM)
	if err != nil {
		return "", err
	}
	return fingerprint(leaf.raw), nil
}

// PeerVerifier refuses revoked certificates during a TLS handshake. The caller
// wraps it in tls.Config.VerifyPeerCertificate after the standard chain check.
func PeerVerifier(revoked map[string]bool) func(rawCerts [][]byte, _ [][]*x509.Certificate) error {
	return func(rawCerts [][]byte, _ [][]*x509.Certificate) error {
		if len(rawCerts) == 0 {
			return errors.New("客户端未提供证书")
		}
		fp := fingerprint(rawCerts[0])
		if revoked[fp] {
			return fmt.Errorf("证书 %s 已被吊销，拒绝握手", fp)
		}
		return nil
	}
}

// ExpiringWithin selects certificates that enter the warning window, excluding
// certificates that have already been revoked or expired.
func ExpiringWithin(certs []Info, status map[string]string, now time.Time, days int) []Info {
	out := []Info{}
	for _, c := range certs {
		if status[c.Fingerprint] == "revoked" {
			continue
		}
		if c.NotAfter.After(now) && c.DaysUntilExpiry(now) <= days {
			out = append(out, c)
		}
	}
	return out
}
