package logic

import (
	"context"
	"crypto/x509"
	"fmt"
	"strings"
	"time"

	"gmcms.local/server/internal/model/entity"
	"gmcms.local/server/internal/pkg/authctx"
	"gmcms.local/server/internal/pkg/certmgr"
	"gmcms.local/server/internal/pkg/consts"
	"gmcms.local/server/internal/pkg/cryptosvc"
	"gmcms.local/server/internal/pkg/errcode"
)

// CryptoStatus is the operational view of the password service: provider,
// health, degradation state and key version counters. It never contains key
// material.
type CryptoStatus struct {
	cryptosvc.Health
	ActiveKeys   int            `json:"activeKeys"`
	RotatedKeys  int            `json:"rotatedKeys"`
	ArchivedKeys int            `json:"archivedKeys"`
	DestroyedKey int            `json:"destroyedKeys"`
	Certificates int            `json:"certificates"`
	Expiring     int            `json:"expiringCertificates"`
	Purposes     map[string]int `json:"activeVersions"`
}

// SyncCryptoKeys mirrors provider key metadata into sys_crypto_key. The
// provider remains the only holder of key material; the table exists so that
// administrators and auditors can review the lifecycle ledger.
func (l *Logic) SyncCryptoKeys(ctx context.Context) error {
	store, err := l.MustStore()
	if err != nil {
		return err
	}
	keys, err := l.Crypto.Keys(ctx)
	if err != nil {
		return err
	}
	known, err := store.ListCryptoKeys(ctx)
	if err != nil {
		return err
	}
	provisioned := map[string]bool{}
	for _, rec := range known {
		provisioned[rec.Purpose] = true
	}
	for _, k := range keys {
		rec := entity.CryptoKey{
			Purpose: string(k.Purpose), Version: k.Version, Algorithm: k.Algorithm, Provider: k.Provider,
			Status: k.Status, PublicKey: k.PublicKey, CreatedAt: k.CreatedAt,
			RotatedAt: k.RotatedAt, ArchivedAt: k.ArchivedAt, DestroyedAt: k.DestroyedAt,
		}
		if rec.CreatedAt.IsZero() {
			rec.CreatedAt = time.Now().UTC()
		}
		if err := store.UpsertCryptoKey(ctx, store.DB, rec); err != nil {
			return err
		}
		if k.Status == cryptosvc.KeyActive && !provisioned[string(k.Purpose)] {
			provisioned[string(k.Purpose)] = true
			ev := event(consts.ActionKeyCreated, "crypto_key", string(k.Purpose))
			ev.RiskLevel = consts.RiskMedium
			ev.Detail = map[string]any{"purpose": k.Purpose, "version": k.Version, "provider": k.Provider}
			l.record(ctx, ev)
		}
	}
	return nil
}

// CryptoStatus reports health without touching key material.
func (l *Logic) CryptoStatus(ctx context.Context) (*CryptoStatus, error) {
	health := l.Crypto.Health()
	status := &CryptoStatus{Health: health, Purposes: map[string]int{}}
	keys, err := l.Crypto.Keys(ctx)
	if err != nil {
		return nil, asAPIError(err, errcode.CryptoUnavailable)
	}
	for _, k := range keys {
		switch k.Status {
		case cryptosvc.KeyActive:
			status.ActiveKeys++
			status.Purposes[string(k.Purpose)] = k.Version
		case cryptosvc.KeyRotated:
			status.RotatedKeys++
		case cryptosvc.KeyArchived:
			status.ArchivedKeys++
		case cryptosvc.KeyDestroyed:
			status.DestroyedKey++
		}
	}
	if store := l.Store(); store != nil {
		certs, err := store.ListCertificates(ctx, "", "")
		if err == nil {
			status.Certificates = len(certs)
			now := time.Now().UTC()
			for _, c := range certs {
				if c.Status != "active" {
					continue
				}
				info := certmgr.Info{NotAfter: c.NotAfter, Fingerprint: c.Fingerprint}
				if info.DaysUntilExpiry(now) <= 30 {
					status.Expiring++
				}
			}
		}
	}
	return status, nil
}

// ListCryptoKeys returns key metadata only.
func (l *Logic) ListCryptoKeys(ctx context.Context) ([]cryptosvc.KeyInfo, error) {
	keys, err := l.Crypto.Keys(ctx)
	if err != nil {
		return nil, asAPIError(err, errcode.CryptoUnavailable)
	}
	if keys == nil {
		keys = []cryptosvc.KeyInfo{}
	}
	return keys, nil
}

func validPurpose(raw string) (cryptosvc.Purpose, error) {
	p := cryptosvc.Purpose(strings.TrimSpace(raw))
	switch p {
	case cryptosvc.PurposeFieldEncrypt, cryptosvc.PurposeConfigSecret, cryptosvc.PurposeAuditHMAC,
		cryptosvc.PurposeIndexHMAC, cryptosvc.PurposeAuditSign, cryptosvc.PurposeLoginTransport:
		return p, nil
	}
	return "", errcode.InvalidArgument.WithDetails(map[string]string{"purpose": "未知密钥用途"})
}

// RotateKey creates a new active version and retires the previous one. Blind
// index and field encryption keys are re-derived over stored personal data so
// that exact search keeps working after the rotation.
func (l *Logic) RotateKey(ctx context.Context, purpose, actor string) (cryptosvc.KeyInfo, error) {
	p, err := validPurpose(purpose)
	if err != nil {
		return cryptosvc.KeyInfo{}, err
	}
	info, err := l.Crypto.RotateKey(ctx, p, actor)
	if err != nil {
		return cryptosvc.KeyInfo{}, asAPIError(err, errcode.CryptoUnavailable)
	}
	_ = l.SyncCryptoKeys(ctx)
	detail := map[string]any{"purpose": purpose, "version": info.Version, "actor": actor}
	if p == cryptosvc.PurposeIndexHMAC || p == cryptosvc.PurposeFieldEncrypt {
		stats, err := l.BackfillUserEncryption(ctx)
		if err != nil {
			ev := failed(consts.ActionKeyRotated, "crypto_key", purpose)
			ev.RiskLevel = consts.RiskCritical
			ev.Detail = map[string]any{"purpose": purpose, "version": info.Version, "reason": "blind index rebuild failed"}
			l.record(ctx, ev)
			return cryptosvc.KeyInfo{}, asAPIError(err, errcode.CryptoUnavailable)
		}
		detail["reindexed"] = stats
	}
	ev := event(consts.ActionKeyRotated, "crypto_key", purpose)
	ev.RiskLevel = consts.RiskHigh
	ev.Detail = detail
	l.record(ctx, ev)
	return info, nil
}

// ArchiveKey retires a non-active key version while keeping it decryptable.
func (l *Logic) ArchiveKey(ctx context.Context, purpose string, version int, actor string) (cryptosvc.KeyInfo, error) {
	p, err := validPurpose(purpose)
	if err != nil {
		return cryptosvc.KeyInfo{}, err
	}
	info, err := l.Crypto.ArchiveKey(ctx, p, version, actor)
	if err != nil {
		return cryptosvc.KeyInfo{}, asAPIError(err, errcode.CryptoUnavailable)
	}
	_ = l.SyncCryptoKeys(ctx)
	ev := event(consts.ActionKeyArchived, "crypto_key", purpose)
	ev.RiskLevel = consts.RiskHigh
	ev.Detail = map[string]any{"purpose": purpose, "version": version}
	l.record(ctx, ev)
	return info, nil
}

// DestroyKey irreversibly removes a non-active key version.
func (l *Logic) DestroyKey(ctx context.Context, purpose string, version int, actor string) error {
	p, err := validPurpose(purpose)
	if err != nil {
		return err
	}
	if err := l.Crypto.DestroyKey(ctx, p, version, actor); err != nil {
		return asAPIError(err, errcode.CryptoUnavailable)
	}
	_ = l.SyncCryptoKeys(ctx)
	ev := event(consts.ActionKeyDestroy, "crypto_key", purpose)
	ev.RiskLevel = consts.RiskCritical
	ev.Detail = map[string]any{"purpose": purpose, "version": version, "actor": actor}
	l.record(ctx, ev)
	return nil
}

// CertificateView is the API representation of a certificate. Private keys are
// never included.
type CertificateView struct {
	ID            int64      `json:"id"`
	Name          string     `json:"name"`
	Usage         string     `json:"usage"`
	Subject       string     `json:"subject"`
	Issuer        string     `json:"issuer"`
	SerialNumber  string     `json:"serialNumber"`
	Fingerprint   string     `json:"fingerprint"`
	Algorithm     string     `json:"algorithm"`
	NotBefore     time.Time  `json:"notBefore"`
	NotAfter      time.Time  `json:"notAfter"`
	DaysLeft      int        `json:"daysLeft"`
	Status        string     `json:"status"`
	Source        string     `json:"source"`
	CertPEM       string     `json:"certPem"`
	ChainPEM      string     `json:"chainPem"`
	Chain         []string   `json:"chain"`
	HasPrivateKey bool       `json:"hasPrivateKey"`
	Expiring      bool       `json:"expiring"`
	ImportedBy    string     `json:"importedBy"`
	ImportedAt    time.Time  `json:"importedAt"`
	RevokedAt     *time.Time `json:"revokedAt,omitempty"`
	RevokeReason  string     `json:"revokeReason,omitempty"`
}

// ImportCertificateInput is the certificate import form.
type ImportCertificateInput struct {
	Name          string `json:"name"`
	Usage         string `json:"usage"`
	CertPEM       string `json:"certPem"`
	ChainPEM      string `json:"chainPem"`
	PrivateKeyPEM string `json:"privateKeyPem"`
}

func certView(c entity.Certificate, now time.Time) CertificateView {
	parsed, _ := certmgr.Parse([]byte(c.CertPEM), []byte(c.ChainPEM))
	view := CertificateView{
		ID: c.ID, Name: c.Name, Usage: c.Usage, Subject: c.Subject, Issuer: c.Issuer,
		SerialNumber: c.SerialNumber, Fingerprint: c.Fingerprint, Algorithm: c.Algorithm,
		NotBefore: c.NotBefore, NotAfter: c.NotAfter, Status: c.Status, Source: c.Source,
		CertPEM: c.CertPEM, ChainPEM: c.ChainPEM, HasPrivateKey: c.PrivateKeyWrapped != "",
		ImportedBy: c.ImportedBy, ImportedAt: c.ImportedAt, RevokedAt: c.RevokedAt, RevokeReason: c.RevokeReason,
		Chain: []string{},
	}
	if parsed != nil {
		view.Chain = parsed.Chain
		view.DaysLeft = parsed.DaysUntilExpiry(now)
	} else {
		view.DaysLeft = int(c.NotAfter.Sub(now).Hours() / 24)
	}
	view.Expiring = c.Status == "active" && view.DaysLeft <= 30
	return view
}

// ImportCertificate stores a signing or encryption certificate. The private key
// is wrapped by the password service and is never returned.
func (l *Logic) ImportCertificate(ctx context.Context, p *authctx.Principal, in ImportCertificateInput) (*CertificateView, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	usage := certmgr.Usage(strings.TrimSpace(in.Usage))
	if !certmgr.ValidUsage(usage) {
		return nil, errcode.InvalidArgument.WithDetails(map[string]string{"usage": "必须为 sign 或 encrypt"})
	}
	name := strings.TrimSpace(in.Name)
	if name == "" || len([]rune(name)) > 128 {
		return nil, errcode.InvalidArgument.WithDetails(map[string]string{"name": "不能为空且不超过 128 字"})
	}
	info, err := certmgr.Parse([]byte(in.CertPEM), []byte(in.ChainPEM))
	if err != nil {
		return nil, err
	}
	if strings.TrimSpace(in.ChainPEM) != "" {
		if err := certmgr.VerifyChain([]byte(in.CertPEM), []byte(in.ChainPEM)); err != nil {
			return nil, errcode.InvalidArgument.WithDetails(map[string]string{"chainPem": err.Error()})
		}
	}
	if existing, err := store.CertificateByFingerprint(ctx, info.Fingerprint); err != nil {
		return nil, errcode.Internal.Wrap(err)
	} else if existing != nil {
		return nil, errcode.Conflict.WithDetails(map[string]string{"reason": "同一指纹的证书已存在"})
	}
	wrapped := ""
	if strings.TrimSpace(in.PrivateKeyPEM) != "" {
		wrapped, err = l.Crypto.Encrypt(cryptosvc.PurposeConfigSecret, []byte(in.PrivateKeyPEM))
		if err != nil {
			return nil, asAPIError(err, errcode.CryptoUnavailable)
		}
	}
	rec := &entity.Certificate{
		Name: name, Usage: string(usage), Subject: info.Subject, Issuer: info.Issuer,
		SerialNumber: info.SerialNumber, Fingerprint: info.Fingerprint, Algorithm: info.Algorithm,
		NotBefore: info.NotBefore, NotAfter: info.NotAfter, CertPEM: in.CertPEM, ChainPEM: in.ChainPEM,
		PrivateKeyWrapped: wrapped, Source: "import", Status: "active",
		ImportedBy: p.Username, ImportedAt: time.Now().UTC(),
	}
	id, err := store.InsertCertificate(ctx, store.DB, rec)
	if err != nil {
		if isDuplicate(err) {
			return nil, errcode.Conflict.WithDetails(map[string]string{"reason": "证书已存在"})
		}
		return nil, errcode.Internal.Wrap(err)
	}
	rec.ID = id
	ev := event(consts.ActionCertImported, "certificate", info.Fingerprint)
	ev.RiskLevel = consts.RiskMedium
	ev.Detail = map[string]any{"name": name, "usage": usage, "subject": info.Subject, "notAfter": info.NotAfter}
	l.record(ctx, ev)
	view := certView(*rec, time.Now().UTC())
	return &view, nil
}

func isDuplicate(err error) bool {
	if err == nil {
		return false
	}
	msg := err.Error()
	return strings.Contains(msg, "Duplicate entry") || strings.Contains(msg, "UNIQUE constraint failed")
}

// ListCertificates returns metadata and public chains only.
func (l *Logic) ListCertificates(ctx context.Context, usage, status string) ([]CertificateView, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	certs, err := store.ListCertificates(ctx, strings.TrimSpace(usage), strings.TrimSpace(status))
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	now := time.Now().UTC()
	out := make([]CertificateView, 0, len(certs))
	for _, c := range certs {
		out = append(out, certView(c, now))
	}
	return out, nil
}

// RevokeCertificate marks a certificate revoked; the TLS verifier rejects it
// immediately on the next handshake.
func (l *Logic) RevokeCertificate(ctx context.Context, id int64, reason string) error {
	store, err := l.MustStore()
	if err != nil {
		return errcode.InstallRequired
	}
	cert, err := store.CertificateByID(ctx, id)
	if err != nil {
		return errcode.Internal.Wrap(err)
	}
	if cert == nil {
		return errcode.NotFound
	}
	if cert.Status == "revoked" {
		return nil
	}
	if err := store.RevokeCertificate(ctx, store.DB, id, strings.TrimSpace(reason), time.Now().UTC()); err != nil {
		return errcode.Internal.Wrap(err)
	}
	ev := event(consts.ActionCertRevoked, "certificate", cert.Fingerprint)
	ev.RiskLevel = consts.RiskHigh
	ev.Detail = map[string]any{"id": id, "name": cert.Name, "usage": cert.Usage, "reason": reason}
	l.record(ctx, ev)
	return nil
}

// WarnExpiringCertificates audits certificates that enter the 30-day window.
// It is idempotent: warned_at prevents duplicate alerts.
func (l *Logic) WarnExpiringCertificates(ctx context.Context) (int, error) {
	store, err := l.MustStore()
	if err != nil {
		return 0, nil
	}
	certs, err := store.CertificatesExpiringBefore(ctx, time.Now().UTC().AddDate(0, 0, 30))
	if err != nil {
		return 0, errcode.Internal.Wrap(err)
	}
	for _, c := range certs {
		ev := event(consts.ActionCertExpiring, "certificate", c.Fingerprint)
		ev.RiskLevel = consts.RiskMedium
		ev.Detail = map[string]any{"id": c.ID, "name": c.Name, "usage": c.Usage, "notAfter": c.NotAfter}
		l.record(ctx, ev)
		severity := AlertSeverityMedium
		if c.NotAfter.Before(time.Now().UTC().AddDate(0, 0, 7)) {
			severity = AlertSeverityHigh
		}
		_, _ = l.RaiseCryptoAlert(ctx, RaiseCryptoAlertInput{
			Type: AlertTypeCertExpiring, Severity: severity,
			Title:      "证书即将到期：" + c.Name,
			Message:    fmt.Sprintf("证书 %s 将于 %s 到期，请及时续期或更换", c.Name, c.NotAfter.UTC().Format(time.RFC3339)),
			SourceType: AlertSourceCertificate, SourceID: c.ID, SourceName: c.Name,
		})
		if err := store.MarkCertificateWarned(ctx, c.ID, time.Now().UTC()); err != nil {
			return 0, errcode.Internal.Wrap(err)
		}
	}
	return len(certs), nil
}

// TLSVerifier returns a handshake verifier that rejects revoked certificates.
// It reads the revocation list on every handshake, so revocation takes effect
// without restarting the service.
func (l *Logic) TLSVerifier() func(rawCerts [][]byte, chains [][]*x509.Certificate) error {
	return func(rawCerts [][]byte, chains [][]*x509.Certificate) error {
		store := l.Store()
		if store == nil {
			return nil
		}
		revoked, err := store.RevokedFingerprints(context.Background())
		if err != nil {
			return err
		}
		return certmgr.PeerVerifier(revoked)(rawCerts, chains)
	}
}

// RecordHealthChange appends the degradation/recovery event when the password
// service health flips. It never contains device error internals.
func (l *Logic) RecordHealthChange(healthy bool, reason string) {
	action := consts.ActionCryptoBack
	risk := consts.RiskMedium
	if !healthy {
		action = consts.ActionCryptoDown
		risk = consts.RiskHigh
	}
	ev := event(action, "crypto_provider", l.Crypto.Provider())
	ev.RiskLevel = risk
	ev.Detail = map[string]any{"reason": reason}
	l.Record(context.Background(), ev)
	if !healthy {
		_, _ = l.RaiseCryptoAlert(context.Background(), RaiseCryptoAlertInput{
			Type: AlertTypeDeviceDegraded, Severity: AlertSeverityCritical,
			Title: "密码服务降级：" + l.Crypto.Provider(), Message: reason,
			SourceType: AlertSourceDevice, SourceName: l.Crypto.Provider(),
		})
	}
}

// RenewCertificateInput replaces certificate material while keeping its usage.
type RenewCertificateInput struct {
	CertPEM       string `json:"certPem"`
	ChainPEM      string `json:"chainPem"`
	PrivateKeyPEM string `json:"privateKeyPem"`
	Reason        string `json:"reason"`
}

// RenewCertificate implements CRYPTO-05 certificate update. A revoked
// certificate cannot be renewed; import a new one instead.
func (l *Logic) RenewCertificate(ctx context.Context, p *authctx.Principal, id int64, in RenewCertificateInput) (*CertificateView, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	cert, err := store.CertificateByID(ctx, id)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	if cert == nil {
		return nil, errcode.NotFound
	}
	if cert.Status == "revoked" {
		return nil, errcode.Conflict.WithDetails(map[string]string{"reason": "已吊销证书不可续期，请重新导入"})
	}
	if strings.TrimSpace(in.CertPEM) == "" {
		return nil, errcode.InvalidArgument.WithDetails(map[string]string{"certPem": "不能为空"})
	}
	info, err := certmgr.Parse([]byte(in.CertPEM), []byte(in.ChainPEM))
	if err != nil {
		return nil, err
	}
	if strings.TrimSpace(in.ChainPEM) != "" {
		if err := certmgr.VerifyChain([]byte(in.CertPEM), []byte(in.ChainPEM)); err != nil {
			return nil, errcode.InvalidArgument.WithDetails(map[string]string{"chainPem": err.Error()})
		}
	}
	if other, err := store.CertificateByFingerprint(ctx, info.Fingerprint); err != nil {
		return nil, errcode.Internal.Wrap(err)
	} else if other != nil && other.ID != id {
		return nil, errcode.Conflict.WithDetails(map[string]string{"reason": "同一指纹的证书已存在"})
	}
	wrapped := cert.PrivateKeyWrapped
	if strings.TrimSpace(in.PrivateKeyPEM) != "" {
		wrapped, err = l.Crypto.Encrypt(cryptosvc.PurposeConfigSecret, []byte(in.PrivateKeyPEM))
		if err != nil {
			return nil, asAPIError(err, errcode.CryptoUnavailable)
		}
	}
	oldFingerprint := cert.Fingerprint
	cert.Subject, cert.Issuer, cert.SerialNumber = info.Subject, info.Issuer, info.SerialNumber
	cert.Algorithm, cert.NotBefore, cert.NotAfter = info.Algorithm, info.NotBefore, info.NotAfter
	cert.Fingerprint, cert.CertPEM, cert.ChainPEM = info.Fingerprint, in.CertPEM, in.ChainPEM
	cert.PrivateKeyWrapped = wrapped
	if err := store.RenewCertificate(ctx, store.DB, cert); err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	cert.Status = "active"
	ev := event(consts.ActionCertRenewed, "certificate", info.Fingerprint)
	ev.RiskLevel = consts.RiskHigh
	ev.Detail = map[string]any{
		"id": id, "name": cert.Name, "usage": cert.Usage, "oldFingerprint": oldFingerprint,
		"newFingerprint": info.Fingerprint, "notAfter": info.NotAfter, "reason": strings.TrimSpace(in.Reason),
	}
	l.record(ctx, ev)
	view := certView(*cert, time.Now().UTC())
	return &view, nil
}
