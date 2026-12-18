// Package mockagent provides an in-process stand-in for the local UKey agent.
// It generates an SM2 CA/leaf pair, signs the canonical challenge and can
// issue an offline CRL. It never touches a real token and is only used by
// tests and the ukey-agent-mock demo command.
package mockagent

import (
	"crypto/rand"
	"crypto/x509"
	"crypto/x509/pkix"
	"encoding/pem"
	"fmt"
	"math/big"
	"time"

	"github.com/emmansun/gmsm/sm2"
	"github.com/emmansun/gmsm/smx509"
)

// Identity is one mock UKey with its issuing CA.
type Identity struct {
	CA          *smx509.Certificate
	CAPrivate   *sm2.PrivateKey
	Leaf        *smx509.Certificate
	LeafPrivate *sm2.PrivateKey
}

// New generates a mock CA and a client-auth leaf certificate for commonName.
func New(commonName string) (*Identity, error) {
	if commonName == "" {
		commonName = "mock-ukey-user"
	}
	caKey, err := sm2.GenerateKey(rand.Reader)
	if err != nil {
		return nil, err
	}
	now := time.Now().UTC()
	caTemplate := &smx509.Certificate{
		SerialNumber:          big.NewInt(1),
		Subject:               pkix.Name{CommonName: "gmcms mock UKey CA", Organization: []string{"gmcms"}},
		NotBefore:             now.Add(-time.Hour),
		NotAfter:              now.AddDate(10, 0, 0),
		IsCA:                  true,
		BasicConstraintsValid: true,
		KeyUsage:              x509.KeyUsageCertSign | x509.KeyUsageCRLSign,
		SignatureAlgorithm:    smx509.SM2WithSM3,
	}
	caDER, err := smx509.CreateCertificate(rand.Reader, caTemplate, caTemplate, &caKey.PublicKey, caKey)
	if err != nil {
		return nil, fmt.Errorf("create mock CA: %w", err)
	}
	caCert, err := smx509.ParseCertificate(caDER)
	if err != nil {
		return nil, err
	}

	leafKey, err := sm2.GenerateKey(rand.Reader)
	if err != nil {
		return nil, err
	}
	leafTemplate := &smx509.Certificate{
		SerialNumber:       big.NewInt(2),
		Subject:            pkix.Name{CommonName: commonName, Organization: []string{"gmcms"}},
		NotBefore:          now.Add(-time.Hour),
		NotAfter:           now.AddDate(1, 0, 0),
		KeyUsage:           x509.KeyUsageDigitalSignature,
		ExtKeyUsage:        []x509.ExtKeyUsage{x509.ExtKeyUsageClientAuth},
		SignatureAlgorithm: smx509.SM2WithSM3,
	}
	leafDER, err := smx509.CreateCertificate(rand.Reader, leafTemplate, caCert, &leafKey.PublicKey, caKey)
	if err != nil {
		return nil, fmt.Errorf("create mock leaf: %w", err)
	}
	leaf, err := smx509.ParseCertificate(leafDER)
	if err != nil {
		return nil, err
	}
	return &Identity{CA: caCert, CAPrivate: caKey, Leaf: leaf, LeafPrivate: leafKey}, nil
}

// ChainPEM returns leaf then CA PEM blocks.
func (id *Identity) ChainPEM() []string {
	return []string{
		string(pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: id.Leaf.Raw})),
		string(pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: id.CA.Raw})),
	}
}

// CAPEM returns the trust-root PEM block.
func (id *Identity) CAPEM() []byte {
	return pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: id.CA.Raw})
}

// Sign produces an SM2-with-SM3 ASN.1 signature over message.
func (id *Identity) Sign(message []byte) ([]byte, error) {
	return sm2.SignASN1(rand.Reader, id.LeafPrivate, message, sm2.DefaultSM2SignerOpts)
}

// CRLPEM issues an offline CRL. A malformed or stale CRL can be produced by
// passing nextUpdate in the past, which the backend must reject.
func (id *Identity) CRLPEM(revoked bool, thisUpdate, nextUpdate time.Time) ([]byte, error) {
	template := &x509.RevocationList{
		Number:     big.NewInt(1),
		ThisUpdate: thisUpdate,
		NextUpdate: nextUpdate,
	}
	if revoked {
		template.RevokedCertificateEntries = []x509.RevocationListEntry{{
			SerialNumber:   id.Leaf.SerialNumber,
			RevocationTime: thisUpdate,
		}}
	}
	der, err := smx509.CreateRevocationList(rand.Reader, template, id.CA, id.CAPrivate)
	if err != nil {
		return nil, fmt.Errorf("create mock CRL: %w", err)
	}
	return pem.EncodeToMemory(&pem.Block{Type: "X509 CRL", Bytes: der}), nil
}
