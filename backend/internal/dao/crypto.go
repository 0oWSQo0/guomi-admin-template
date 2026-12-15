package dao

import (
	"context"
	"database/sql"
	"errors"
	"strings"
	"time"

	"gmcms.local/server/internal/model/entity"
)

// ---- key metadata ----

// UpsertCryptoKey mirrors the metadata of one key version. It never stores key
// material: the wrapped private part stays with the provider.
func (s *Store) UpsertCryptoKey(ctx context.Context, q Querier, k entity.CryptoKey) error {
	clause := s.D.UpsertClause([]string{"purpose", "version"},
		[]string{"algorithm", "provider", "status", "public_key", "rotated_at", "archived_at", "destroyed_at"})
	_, err := q.Exec(ctx, `INSERT INTO sys_crypto_key
		(purpose, version, algorithm, provider, status, public_key, created_at, rotated_at, archived_at, destroyed_at)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`+clause,
		k.Purpose, k.Version, k.Algorithm, k.Provider, k.Status, nullable(k.PublicKey), k.CreatedAt,
		k.RotatedAt, k.ArchivedAt, k.DestroyedAt)
	return err
}

func nullable(v string) any {
	if v == "" {
		return nil
	}
	return v
}

// ListCryptoKeys returns key metadata only.
func (s *Store) ListCryptoKeys(ctx context.Context) ([]entity.CryptoKey, error) {
	var out []entity.CryptoKey
	err := s.DB.GetScan(ctx, &out, `SELECT purpose, version, algorithm, provider, status, public_key,
		created_at, rotated_at, archived_at, destroyed_at FROM sys_crypto_key ORDER BY purpose, version`)
	return out, err
}

func (s *Store) CryptoKey(ctx context.Context, purpose string, version int) (*entity.CryptoKey, error) {
	var k entity.CryptoKey
	err := s.DB.GetScan(ctx, &k, `SELECT purpose, version, algorithm, provider, status, public_key,
		created_at, rotated_at, archived_at, destroyed_at FROM sys_crypto_key WHERE purpose = ? AND version = ?`, purpose, version)
	if errors.Is(err, sql.ErrNoRows) || (err == nil && k.Purpose == "") {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &k, nil
}

// ---- certificates ----

func (s *Store) InsertCertificate(ctx context.Context, q Querier, c *entity.Certificate) (int64, error) {
	res, err := q.Exec(ctx, `INSERT INTO sys_certificate
		(name, usage_type, subject_dn, issuer_dn, serial_number, fingerprint, algorithm, not_before, not_after,
		 cert_pem, chain_pem, private_key_wrapped, source, status, warned_at, imported_by, imported_at, revoked_at, revoke_reason)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, '')`,
		c.Name, c.Usage, c.Subject, c.Issuer, c.SerialNumber, c.Fingerprint, c.Algorithm, c.NotBefore, c.NotAfter,
		c.CertPEM, c.ChainPEM, nullable(c.PrivateKeyWrapped), c.Source, c.Status, c.WarnedAt, c.ImportedBy, c.ImportedAt)
	if err != nil {
		return 0, err
	}
	return res.LastInsertId()
}

const certificateColumns = `SELECT id, name, usage_type, subject_dn, issuer_dn, serial_number, fingerprint, algorithm,
	not_before, not_after, cert_pem, chain_pem, private_key_wrapped, source, status, warned_at, imported_by, imported_at,
	revoked_at, revoke_reason FROM sys_certificate`

func (s *Store) CertificateByID(ctx context.Context, id int64) (*entity.Certificate, error) {
	var c entity.Certificate
	err := s.DB.GetScan(ctx, &c, certificateColumns+" WHERE id = ?", id)
	if errors.Is(err, sql.ErrNoRows) || (err == nil && c.ID == 0) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &c, nil
}

func (s *Store) CertificateByFingerprint(ctx context.Context, fingerprint string) (*entity.Certificate, error) {
	var c entity.Certificate
	err := s.DB.GetScan(ctx, &c, certificateColumns+" WHERE fingerprint = ?", fingerprint)
	if errors.Is(err, sql.ErrNoRows) || (err == nil && c.ID == 0) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &c, nil
}

// ListCertificates filters by usage and status; empty values return all rows.
func (s *Store) ListCertificates(ctx context.Context, usage, status string) ([]entity.Certificate, error) {
	where := []string{"1=1"}
	args := []any{}
	if usage != "" {
		where = append(where, "usage_type = ?")
		args = append(args, usage)
	}
	if status != "" {
		where = append(where, "status = ?")
		args = append(args, status)
	}
	var out []entity.Certificate
	err := s.DB.GetScan(ctx, &out, certificateColumns+" WHERE "+strings.Join(where, " AND ")+" ORDER BY not_after ASC", args...)
	return out, err
}

// CertificatesExpiringBefore returns active certificates whose expiry falls
// before the given instant and that have not been warned yet.
func (s *Store) CertificatesExpiringBefore(ctx context.Context, before time.Time) ([]entity.Certificate, error) {
	var out []entity.Certificate
	err := s.DB.GetScan(ctx, &out, certificateColumns+` WHERE status = 'active' AND warned_at IS NULL
		AND not_after <= ? ORDER BY not_after ASC`, before.UTC())
	return out, err
}

func (s *Store) MarkCertificateWarned(ctx context.Context, id int64, at time.Time) error {
	_, err := s.DB.Exec(ctx, "UPDATE sys_certificate SET warned_at = ? WHERE id = ?", at.UTC(), id)
	return err
}

func (s *Store) RevokeCertificate(ctx context.Context, q Querier, id int64, reason string, at time.Time) error {
	_, err := q.Exec(ctx, `UPDATE sys_certificate SET status = 'revoked', revoked_at = ?, revoke_reason = ? WHERE id = ? AND status = 'active'`,
		at.UTC(), reason, id)
	return err
}

// RevokedFingerprints powers the TLS handshake verifier.
func (s *Store) RevokedFingerprints(ctx context.Context) (map[string]bool, error) {
	rows, err := s.DB.GetAll(ctx, "SELECT fingerprint FROM sys_certificate WHERE status = 'revoked'")
	if err != nil {
		return nil, err
	}
	out := map[string]bool{}
	for _, row := range rows {
		out[row["fingerprint"].String()] = true
	}
	return out, nil
}

// UpdateUserEncryptedFields writes the encrypted payload plus blind index for
// the online backfill command.
func (s *Store) UpdateUserEncryptedFields(ctx context.Context, id int64, email, emailIndex, phone, phoneIndex string) error {
	_, err := s.DB.Exec(ctx, `UPDATE sys_user SET email = ?, email_index = ?, phone = ?, phone_index = ?, updated_at = ? WHERE id = ?`,
		email, emailIndex, phone, phoneIndex, time.Now().UTC(), id)
	return err
}

// AllUsers returns every user for the backfill command (bounded by caller).
func (s *Store) AllUsers(ctx context.Context) ([]entity.User, error) {
	var out []entity.User
	err := s.DB.GetScan(ctx, &out, userColumns+" FROM sys_user ORDER BY id")
	return out, err
}

// RenewCertificate replaces the material of an existing certificate while
// keeping its identifier and usage stable.
func (s *Store) RenewCertificate(ctx context.Context, q Querier, c *entity.Certificate) error {
	_, err := q.Exec(ctx, `UPDATE sys_certificate SET subject_dn = ?, issuer_dn = ?, serial_number = ?, fingerprint = ?,
		algorithm = ?, not_before = ?, not_after = ?, cert_pem = ?, chain_pem = ?, private_key_wrapped = ?,
		status = 'active', warned_at = NULL, revoked_at = NULL, revoke_reason = '' WHERE id = ?`,
		c.Subject, c.Issuer, c.SerialNumber, c.Fingerprint, c.Algorithm, c.NotBefore, c.NotAfter,
		c.CertPEM, c.ChainPEM, nullable(c.PrivateKeyWrapped), c.ID)
	return err
}
