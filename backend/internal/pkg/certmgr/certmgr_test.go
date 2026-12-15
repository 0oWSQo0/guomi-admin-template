package certmgr

import (
	"crypto/rand"
	"crypto/rsa"
	"crypto/x509"
	"crypto/x509/pkix"
	"encoding/pem"
	"math/big"
	"testing"
	"time"
)

func createCert(t *testing.T, parent *x509.Certificate, parentKey *rsa.PrivateKey, cn string, notAfter time.Time) ([]byte, *rsa.PrivateKey) {
	t.Helper()
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatalf("key: %v", err)
	}
	tpl := &x509.Certificate{
		SerialNumber:          big.NewInt(time.Now().UnixNano()),
		Subject:               pkix.Name{CommonName: cn},
		NotBefore:             time.Now().Add(-time.Hour),
		NotAfter:              notAfter,
		KeyUsage:              x509.KeyUsageDigitalSignature | x509.KeyUsageCertSign,
		BasicConstraintsValid: true,
		IsCA:                  parent == nil,
	}
	signer, signerKey := tpl, key
	if parent != nil {
		signer, signerKey = parent, parentKey
	}
	der, err := x509.CreateCertificate(rand.Reader, tpl, signer, &key.PublicKey, signerKey)
	if err != nil {
		t.Fatalf("create cert: %v", err)
	}
	tpl.Raw = der
	return pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: der}), key
}

func TestParseAndChain(t *testing.T) {
	rootPEM, rootKey := createCert(t, nil, nil, "root", time.Now().Add(365*24*time.Hour))
	rootBlock, _ := pem.Decode(rootPEM)
	root, err := x509.ParseCertificate(rootBlock.Bytes)
	if err != nil {
		t.Fatalf("parse root: %v", err)
	}
	leafPEM, _ := createCert(t, root, rootKey, "leaf", time.Now().Add(10*24*time.Hour))
	info, err := Parse(leafPEM, rootPEM)
	if err != nil {
		t.Fatalf("parse: %v", err)
	}
	if info.Subject == "" || info.Fingerprint == "" {
		t.Fatalf("missing metadata: %+v", info)
	}
	if len(info.Chain) != 1 {
		t.Fatalf("chain should contain the issuer, got %d", len(info.Chain))
	}
	if info.DaysUntilExpiry(time.Now()) > 11 {
		t.Fatalf("unexpected expiry: %d", info.DaysUntilExpiry(time.Now()))
	}
	if err := VerifyChain(leafPEM, rootPEM); err != nil {
		t.Fatalf("chain verify: %v", err)
	}
}

func TestExpiringWindowSkipsRevoked(t *testing.T) {
	now := time.Now().UTC()
	soon := Info{Fingerprint: "aa", NotAfter: now.Add(10 * 24 * time.Hour)}
	later := Info{Fingerprint: "bb", NotAfter: now.Add(100 * 24 * time.Hour)}
	revoked := Info{Fingerprint: "cc", NotAfter: now.Add(5 * 24 * time.Hour)}
	got := ExpiringWithin([]Info{soon, later, revoked}, map[string]string{"cc": "revoked"}, now, 30)
	if len(got) != 1 || got[0].Fingerprint != "aa" {
		t.Fatalf("unexpected expiring set: %+v", got)
	}
}

func TestPeerVerifierRefusesRevokedCertificate(t *testing.T) {
	rootPEM, _ := createCert(t, nil, nil, "root", time.Now().Add(24*time.Hour))
	block, _ := pem.Decode(rootPEM)
	fp := fingerprint(block.Bytes)
	verify := PeerVerifier(map[string]bool{fp: true})
	if err := verify([][]byte{block.Bytes}, nil); err == nil {
		t.Fatal("revoked certificate must be refused during the handshake")
	}
	verify = PeerVerifier(map[string]bool{})
	if err := verify([][]byte{block.Bytes}, nil); err != nil {
		t.Fatalf("active certificate should pass: %v", err)
	}
	if err := verify(nil, nil); err == nil {
		t.Fatal("missing client certificate must be refused")
	}
}
