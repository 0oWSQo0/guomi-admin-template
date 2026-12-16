-- M2-S3: export approval & watermark, dictionary, file, import/export jobs,
-- role/user layout delivery, business initialisation wizard (PRD V4.5 §3.7).

CREATE TABLE IF NOT EXISTS sys_export_request (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  resource VARCHAR(64) NOT NULL,
  format VARCHAR(16) NOT NULL DEFAULT 'csv',
  query_summary VARCHAR(512) NOT NULL DEFAULT '',
  reason VARCHAR(512) NOT NULL DEFAULT '',
  row_count INT NOT NULL DEFAULT 0,
  status VARCHAR(16) NOT NULL DEFAULT 'pending',
  requested_by VARCHAR(64) NOT NULL,
  requested_at DATETIME(3) NOT NULL,
  reviewed_by VARCHAR(64) NOT NULL DEFAULT '',
  reviewed_at DATETIME(3) NULL,
  review_comment VARCHAR(512) NOT NULL DEFAULT '',
  watermark_params TEXT NOT NULL,
  file_path VARCHAR(512) NOT NULL DEFAULT '',
  file_hash CHAR(64) NOT NULL DEFAULT '',
  file_bytes BIGINT NOT NULL DEFAULT 0,
  downloaded_at DATETIME(3) NULL,
  download_count INT NOT NULL DEFAULT 0,
  expires_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  PRIMARY KEY (id),
  KEY idx_export_request_status (status, requested_at),
  KEY idx_export_request_owner (requested_by, requested_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS sys_watermark_policy (
  permission_code VARCHAR(64) NOT NULL,
  enabled TINYINT(1) NOT NULL DEFAULT 1,
  opacity INT NOT NULL DEFAULT 12,
  rotate INT NOT NULL DEFAULT -22,
  fields VARCHAR(128) NOT NULL DEFAULT 'name,account,time',
  include_export TINYINT(1) NOT NULL DEFAULT 1,
  updated_by VARCHAR(64) NOT NULL DEFAULT '',
  updated_at DATETIME(3) NOT NULL,
  PRIMARY KEY (permission_code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS sys_dictionary (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  code VARCHAR(64) NOT NULL,
  name VARCHAR(128) NOT NULL,
  category VARCHAR(32) NOT NULL DEFAULT 'business',
  description VARCHAR(512) NOT NULL DEFAULT '',
  status VARCHAR(16) NOT NULL DEFAULT 'active',
  builtin TINYINT(1) NOT NULL DEFAULT 0,
  created_by VARCHAR(64) NOT NULL DEFAULT '',
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uk_dictionary_code (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS sys_dictionary_item (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  dict_id BIGINT UNSIGNED NOT NULL,
  label VARCHAR(128) NOT NULL,
  value VARCHAR(128) NOT NULL,
  sort INT NOT NULL DEFAULT 0,
  status VARCHAR(16) NOT NULL DEFAULT 'active',
  extra VARCHAR(512) NOT NULL DEFAULT '',
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uk_dictionary_item (dict_id, value),
  KEY idx_dictionary_item_sort (dict_id, sort)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS sys_file (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  original_name VARCHAR(255) NOT NULL,
  stored_name VARCHAR(128) NOT NULL,
  path VARCHAR(512) NOT NULL,
  size_bytes BIGINT NOT NULL DEFAULT 0,
  mime VARCHAR(128) NOT NULL DEFAULT '',
  ext VARCHAR(16) NOT NULL DEFAULT '',
  sha256 CHAR(64) NOT NULL DEFAULT '',
  category VARCHAR(32) NOT NULL DEFAULT 'attachment',
  visibility VARCHAR(16) NOT NULL DEFAULT 'private',
  scan_status VARCHAR(16) NOT NULL DEFAULT 'skipped',
  scan_message VARCHAR(255) NOT NULL DEFAULT '',
  uploaded_by VARCHAR(64) NOT NULL,
  created_at DATETIME(3) NOT NULL,
  deleted_at DATETIME(3) NULL,
  PRIMARY KEY (id),
  KEY idx_file_owner (uploaded_by, created_at),
  KEY idx_file_category (category, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS sys_import_job (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  resource VARCHAR(64) NOT NULL,
  file_name VARCHAR(255) NOT NULL DEFAULT '',
  status VARCHAR(16) NOT NULL DEFAULT 'validating',
  total_rows INT NOT NULL DEFAULT 0,
  success_rows INT NOT NULL DEFAULT 0,
  failed_rows INT NOT NULL DEFAULT 0,
  applied TINYINT(1) NOT NULL DEFAULT 0,
  summary VARCHAR(512) NOT NULL DEFAULT '',
  created_by VARCHAR(64) NOT NULL,
  created_at DATETIME(3) NOT NULL,
  completed_at DATETIME(3) NULL,
  PRIMARY KEY (id),
  KEY idx_import_job_owner (created_by, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS sys_import_error (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  job_id BIGINT UNSIGNED NOT NULL,
  row_no INT NOT NULL,
  column_name VARCHAR(64) NOT NULL DEFAULT '',
  message VARCHAR(255) NOT NULL,
  raw VARCHAR(512) NOT NULL DEFAULT '',
  PRIMARY KEY (id),
  KEY idx_import_error_job (job_id, row_no)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS sys_role_layout (
  role_id BIGINT UNSIGNED NOT NULL,
  layout TEXT NOT NULL,
  version BIGINT NOT NULL DEFAULT 1,
  updated_by VARCHAR(64) NOT NULL DEFAULT '',
  updated_at DATETIME(3) NOT NULL,
  PRIMARY KEY (role_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS sys_user_layout (
  user_id BIGINT UNSIGNED NOT NULL,
  preferences TEXT NOT NULL,
  version BIGINT NOT NULL DEFAULT 1,
  updated_by VARCHAR(64) NOT NULL DEFAULT '',
  updated_at DATETIME(3) NOT NULL,
  PRIMARY KEY (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS sys_business_init (
  id INT NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'pending',
  current_step VARCHAR(32) NOT NULL DEFAULT '',
  steps TEXT NOT NULL,
  completed_at DATETIME(3) NULL,
  updated_by VARCHAR(64) NOT NULL DEFAULT '',
  updated_at DATETIME(3) NOT NULL,
  PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
