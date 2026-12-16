-- M2-S2: TOTP second factor, row-level data scope, account governance and the
-- 64-item compliance self-assessment baseline (PRD V4.5 §3.7, appendix C).

ALTER TABLE sys_role
  ADD COLUMN IF NOT EXISTS totp_required TINYINT(1) NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS sys_user_totp (
  user_id BIGINT UNSIGNED NOT NULL,
  secret_wrapped TEXT NOT NULL,
  confirmed TINYINT(1) NOT NULL DEFAULT 0,
  last_used_step BIGINT NOT NULL DEFAULT 0,
  created_at DATETIME(3) NOT NULL,
  confirmed_at DATETIME(3) NULL,
  PRIMARY KEY (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS sys_user_totp_recovery_code (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id BIGINT UNSIGNED NOT NULL,
  code_hash CHAR(64) NOT NULL,
  used_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uk_totp_recovery_hash (code_hash),
  KEY idx_totp_recovery_user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS sys_login_challenge (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id BIGINT UNSIGNED NOT NULL,
  token_hash CHAR(64) NOT NULL,
  expires_at DATETIME(3) NOT NULL,
  attempts INT NOT NULL DEFAULT 0,
  consumed_at DATETIME(3) NULL,
  ip VARCHAR(64) NOT NULL DEFAULT '',
  user_agent VARCHAR(256) NOT NULL DEFAULT '',
  created_at DATETIME(3) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uk_login_challenge_token (token_hash),
  KEY idx_login_challenge_user (user_id, expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS sys_role_data_scope (
  role_id BIGINT UNSIGNED NOT NULL,
  scope VARCHAR(16) NOT NULL DEFAULT 'all',
  custom_dept_ids TEXT NOT NULL,
  updated_by VARCHAR(64) NOT NULL DEFAULT '',
  updated_at DATETIME(3) NOT NULL,
  PRIMARY KEY (role_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS sys_account_governance (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id BIGINT UNSIGNED NOT NULL,
  issue_type VARCHAR(32) NOT NULL,
  severity VARCHAR(16) NOT NULL DEFAULT 'medium',
  status VARCHAR(16) NOT NULL DEFAULT 'open',
  note VARCHAR(255) NOT NULL DEFAULT '',
  evidence TEXT NOT NULL,
  detected_at DATETIME(3) NOT NULL,
  handled_by VARCHAR(64) NOT NULL DEFAULT '',
  handled_at DATETIME(3) NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uk_account_governance (user_id, issue_type),
  KEY idx_account_governance_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS sys_compliance_item (
  id INT NOT NULL,
  category VARCHAR(32) NOT NULL,
  title VARCHAR(255) NOT NULL,
  requirement VARCHAR(64) NOT NULL DEFAULT '',
  evidence_method VARCHAR(255) NOT NULL DEFAULT '',
  mandatory TINYINT(1) NOT NULL DEFAULT 0,
  weight INT NOT NULL DEFAULT 1,
  baseline_version VARCHAR(32) NOT NULL,
  sort INT NOT NULL DEFAULT 0,
  PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS sys_compliance_assessment (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  baseline_version VARCHAR(32) NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'in_progress',
  started_by VARCHAR(64) NOT NULL,
  started_at DATETIME(3) NOT NULL,
  completed_at DATETIME(3) NULL,
  total_items INT NOT NULL DEFAULT 0,
  passed_items INT NOT NULL DEFAULT 0,
  partial_items INT NOT NULL DEFAULT 0,
  failed_items INT NOT NULL DEFAULT 0,
  na_items INT NOT NULL DEFAULT 0,
  score DECIMAL(5,2) NOT NULL DEFAULT 0,
  mandatory_failed INT NOT NULL DEFAULT 0,
  conclusion VARCHAR(32) NOT NULL DEFAULT '',
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  PRIMARY KEY (id),
  KEY idx_compliance_assessment_status (status, started_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS sys_compliance_result (
  assessment_id BIGINT UNSIGNED NOT NULL,
  item_id INT NOT NULL,
  result VARCHAR(2) NOT NULL DEFAULT '',
  note VARCHAR(500) NOT NULL DEFAULT '',
  evidence_ref VARCHAR(255) NOT NULL DEFAULT '',
  na_reason VARCHAR(255) NOT NULL DEFAULT '',
  na_approved_by VARCHAR(64) NOT NULL DEFAULT '',
  na_approved_at DATETIME(3) NULL,
  updated_by VARCHAR(64) NOT NULL DEFAULT '',
  updated_at DATETIME(3) NOT NULL,
  PRIMARY KEY (assessment_id, item_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS sys_compliance_evidence (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  assessment_id BIGINT UNSIGNED NOT NULL,
  item_id INT NOT NULL DEFAULT 0,
  evidence_type VARCHAR(32) NOT NULL,
  name VARCHAR(128) NOT NULL,
  content MEDIUMTEXT NOT NULL,
  content_hash CHAR(64) NOT NULL,
  collected_by VARCHAR(64) NOT NULL,
  collected_at DATETIME(3) NOT NULL,
  PRIMARY KEY (id),
  KEY idx_compliance_evidence (assessment_id, item_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
