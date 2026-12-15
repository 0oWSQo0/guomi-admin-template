-- M2-S1 SQLite single-node profile: blind indexes, key lifecycle, dual
-- certificates and audit archive metadata.
ALTER TABLE sys_user ADD COLUMN email_index TEXT NOT NULL DEFAULT '';
ALTER TABLE sys_user ADD COLUMN phone_index TEXT NOT NULL DEFAULT '';
CREATE INDEX IF NOT EXISTS idx_user_email_index ON sys_user(email_index);
CREATE INDEX IF NOT EXISTS idx_user_phone_index ON sys_user(phone_index);

CREATE TABLE IF NOT EXISTS sys_crypto_key (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  purpose TEXT NOT NULL,
  version INTEGER NOT NULL,
  algorithm TEXT NOT NULL,
  provider TEXT NOT NULL DEFAULT 'soft',
  status TEXT NOT NULL DEFAULT 'active',
  public_key TEXT NULL,
  created_at DATETIME NOT NULL,
  rotated_at DATETIME NULL,
  archived_at DATETIME NULL,
  destroyed_at DATETIME NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS uk_crypto_key_version ON sys_crypto_key(purpose, version);
CREATE INDEX IF NOT EXISTS idx_crypto_key_status ON sys_crypto_key(status);

CREATE TABLE IF NOT EXISTS sys_certificate (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  usage_type TEXT NOT NULL,
  subject_dn TEXT NOT NULL DEFAULT '',
  issuer_dn TEXT NOT NULL DEFAULT '',
  serial_number TEXT NOT NULL DEFAULT '',
  fingerprint TEXT NOT NULL,
  algorithm TEXT NOT NULL DEFAULT '',
  not_before DATETIME NOT NULL,
  not_after DATETIME NOT NULL,
  cert_pem TEXT NOT NULL,
  chain_pem TEXT NOT NULL,
  private_key_wrapped TEXT NULL,
  source TEXT NOT NULL DEFAULT 'import',
  status TEXT NOT NULL DEFAULT 'active',
  warned_at DATETIME NULL,
  imported_by TEXT NOT NULL DEFAULT '',
  imported_at DATETIME NOT NULL,
  revoked_at DATETIME NULL,
  revoke_reason TEXT NOT NULL DEFAULT ''
);
CREATE UNIQUE INDEX IF NOT EXISTS uk_certificate_fingerprint ON sys_certificate(fingerprint);
CREATE INDEX IF NOT EXISTS idx_certificate_usage ON sys_certificate(usage_type, status);
CREATE INDEX IF NOT EXISTS idx_certificate_expiry ON sys_certificate(not_after);

CREATE TABLE IF NOT EXISTS sys_audit_archive (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  start_seq INTEGER NOT NULL,
  end_seq INTEGER NOT NULL,
  event_count INTEGER NOT NULL,
  period_start DATETIME NOT NULL,
  period_end DATETIME NOT NULL,
  file_path TEXT NOT NULL,
  file_hash TEXT NOT NULL,
  chain_hash TEXT NOT NULL,
  created_by TEXT NOT NULL DEFAULT '',
  created_at DATETIME NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS uk_audit_archive_range ON sys_audit_archive(start_seq, end_seq);
CREATE INDEX IF NOT EXISTS idx_audit_archive_period ON sys_audit_archive(period_end);
