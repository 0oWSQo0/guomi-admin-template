// Package compliancepkg defines the signed evidence package format used by
// COMP-04. The envelope keeps the payload bytes untouched so that an offline
// verifier can recompute the SM3 digest and check the SM2 signature.
package compliancepkg

import (
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"time"

	"gmcms.local/server/internal/model/entity"
	"gmcms.local/server/internal/pkg/cryptosvc"
)

// Algorithm identifies the digest and signature algorithms.
const Algorithm = "SM3withSM2"

// Item is one assessed baseline check inside the package.
type Item struct {
	ID             int        `json:"id"`
	Category       string     `json:"category"`
	Title          string     `json:"title"`
	Requirement    string     `json:"requirement"`
	EvidenceMethod string     `json:"evidenceMethod"`
	Mandatory      bool       `json:"mandatory"`
	Weight         int        `json:"weight"`
	Result         string     `json:"result"`
	Note           string     `json:"note"`
	EvidenceRef    string     `json:"evidenceRef"`
	NAReason       string     `json:"naReason"`
	NAApprovedBy   string     `json:"naApprovedBy"`
	NAApprovedAt   *time.Time `json:"naApprovedAt,omitempty"`
}

// Evidence is a metadata + content snapshot in the package.
type Evidence struct {
	ID          int64           `json:"id"`
	ItemID      int             `json:"itemId"`
	Type        string          `json:"type"`
	Name        string          `json:"name"`
	ContentHash string          `json:"contentHash"`
	Content     json.RawMessage `json:"content"`
	CollectedBy string          `json:"collectedBy"`
	CollectedAt time.Time       `json:"collectedAt"`
}

// Payload is the signed portion of the package.
type Payload struct {
	PackageID       string                      `json:"packageId"`
	AssessmentID    int64                       `json:"assessmentId"`
	BaselineVersion string                      `json:"baselineVersion"`
	GeneratedAt     time.Time                   `json:"generatedAt"`
	GeneratedBy     string                      `json:"generatedBy"`
	Scope           string                      `json:"scope"`
	Assessment      entity.ComplianceAssessment `json:"assessment"`
	Items           []Item                      `json:"items"`
	Evidence        []Evidence                  `json:"evidence"`
}

// Envelope bundles payload bytes, digest, signature and public key.
type Envelope struct {
	Payload   json.RawMessage `json:"payload"`
	Digest    string          `json:"digest"`
	Signature string          `json:"signature"`
	PublicKey string          `json:"publicKey"`
	Algorithm string          `json:"algorithm"`
}

// Verification is the outcome of an offline check.
type Verification struct {
	Valid          bool      `json:"valid"`
	DigestMatch    bool      `json:"digestMatch"`
	SignatureValid bool      `json:"signatureValid"`
	PackageID      string    `json:"packageId,omitempty"`
	AssessmentID   int64     `json:"assessmentId,omitempty"`
	GeneratedAt    time.Time `json:"generatedAt,omitempty"`
	Items          int       `json:"items"`
	Evidence       int       `json:"evidence"`
	ExpectedDigest string    `json:"expectedDigest"`
	ActualDigest   string    `json:"actualDigest"`
	Reason         string    `json:"reason,omitempty"`
}

// Verify recomputes the SM3 digest and verifies the SM2 signature against the
// audit signing key held by the password service. It never trusts the digest or
// public key embedded in the envelope.
func Verify(svc cryptosvc.Service, env *Envelope) Verification {
	out := Verification{ExpectedDigest: env.Digest}
	if len(env.Payload) == 0 {
		out.Reason = "payload 为空"
		return out
	}
	digest := hex.EncodeToString(svc.Hash(env.Payload))
	out.ActualDigest = digest
	out.DigestMatch = digest == env.Digest
	sig, err := base64.StdEncoding.DecodeString(env.Signature)
	if err != nil {
		out.Reason = "signature 不是合法 base64"
		return out
	}
	out.SignatureValid = svc.Verify(cryptosvc.PurposeAuditSign, []byte(env.Digest), sig)
	out.Valid = out.DigestMatch && out.SignatureValid
	var payload Payload
	if err := json.Unmarshal(env.Payload, &payload); err == nil {
		out.PackageID = payload.PackageID
		out.AssessmentID = payload.AssessmentID
		out.GeneratedAt = payload.GeneratedAt
		out.Items = len(payload.Items)
		out.Evidence = len(payload.Evidence)
	}
	if !out.Valid && out.Reason == "" {
		if !out.DigestMatch {
			out.Reason = "SM3 摘要不一致，证据包已被修改"
		} else {
			out.Reason = "SM2 签名校验失败"
		}
	}
	return out
}

// ParseEnvelope decodes a raw package file.
func ParseEnvelope(raw []byte) (*Envelope, error) {
	var env Envelope
	if err := json.Unmarshal(raw, &env); err != nil {
		return nil, err
	}
	return &env, nil
}
