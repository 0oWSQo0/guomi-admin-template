-- M2-S1: field encryption blind indexes, key lifecycle, dual certificates and
-- audit archiving metadata.

ALTER TABLE sys_user
  ADD COLUMN IF NOT EXISTS email_index VARCHAR(80) NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS phone_index VARCHAR(80) NOT NULL DEFAULT '',
  MODIFY COLUMN email VARCHAR(255) NOT NULL DEFAULT '',
  MODIFY COLUMN phone VARCHAR(255) NOT NULL DEFAULT '';

ALTER TABLE sys_user
  ADD KEY idx_user_email_index (email_index),
  ADD KEY idx_user_phone_index (phone_index);

CREATE TABLE IF NOT EXISTS sys_crypto_key (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  purpose VARCHAR(32) NOT NULL,
  version INT NOT NULL,
  algorithm VARCHAR(32) NOT NULL,
  provider VARCHAR(16) NOT NULL DEFAULT 'soft',
  status VARCHAR(16) NOT NULL DEFAULT 'active',
  public_key TEXT NULL,
  created_at DATETIME(3) NOT NULL,
  rotated_at DATETIME(3) NULL,
  archived_at DATETIME(3) NULL,
  destroyed_at DATETIME(3) NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uk_crypto_key_version (purpose, version),
  KEY idx_crypto_key_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS sys_certificate (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(128) NOT NULL,
  usage_type VARCHAR(16) NOT NULL,
  subject_dn VARCHAR(512) NOT NULL DEFAULT '',
  issuer_dn VARCHAR(512) NOT NULL DEFAULT '',
  serial_number VARCHAR(128) NOT NULL DEFAULT '',
  fingerprint CHAR(64) NOT NULL,
  algorithm VARCHAR(64) NOT NULL DEFAULT '',
  not_before DATETIME(3) NOT NULL,
  not_after DATETIME(3) NOT NULL,
  cert_pem TEXT NOT NULL,
  chain_pem TEXT NOT NULL,
  private_key_wrapped TEXT NULL,
  source VARCHAR(16) NOT NULL DEFAULT 'import',
  status VARCHAR(16) NOT NULL DEFAULT 'active',
  warned_at DATETIME(3) NULL,
  imported_by VARCHAR(64) NOT NULL DEFAULT '',
  imported_at DATETIME(3) NOT NULL,
  revoked_at DATETIME(3) NULL,
  revoke_reason VARCHAR(255) NOT NULL DEFAULT '',
  PRIMARY KEY (id),
  UNIQUE KEY uk_certificate_fingerprint (fingerprint),
  KEY idx_certificate_usage (usage_type, status),
  KEY idx_certificate_expiry (not_after)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS sys_audit_archive (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  start_seq BIGINT UNSIGNED NOT NULL,
  end_seq BIGINT UNSIGNED NOT NULL,
  event_count BIGINT UNSIGNED NOT NULL,
  period_start DATETIME(3) NOT NULL,
  period_end DATETIME(3) NOT NULL,
  file_path VARCHAR(512) NOT NULL,
  file_hash CHAR(64) NOT NULL,
  chain_hash CHAR(64) NOT NULL,
  created_by VARCHAR(64) NOT NULL DEFAULT '',
  created_at DATETIME(3) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uk_audit_archive_range (start_seq, end_seq),
  KEY idx_audit_archive_period (period_end)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
