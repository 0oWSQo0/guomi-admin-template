-- M2-S1 contract completion: crypto device registry, data policies, multi-database
-- instances and dual-approval workflow for key rotation.

ALTER TABLE sys_crypto_key
  ADD COLUMN IF NOT EXISTS requested_by VARCHAR(64) NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS reviewed_by VARCHAR(64) NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS reviewed_at DATETIME(3) NULL;

CREATE TABLE IF NOT EXISTS sys_crypto_device (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(128) NOT NULL,
  vendor VARCHAR(128) NOT NULL DEFAULT '',
  model VARCHAR(128) NOT NULL DEFAULT '',
  protocol VARCHAR(16) NOT NULL DEFAULT 'SDF',
  endpoint VARCHAR(255) NOT NULL DEFAULT '',
  slot_id VARCHAR(64) NOT NULL DEFAULT '',
  enabled TINYINT(1) NOT NULL DEFAULT 1,
  pool_size INT NOT NULL DEFAULT 2,
  timeout_ms INT NOT NULL DEFAULT 3000,
  retry INT NOT NULL DEFAULT 1,
  sessions_max INT NOT NULL DEFAULT 32,
  keys_max INT NOT NULL DEFAULT 1024,
  firmware VARCHAR(64) NOT NULL DEFAULT '',
  driver VARCHAR(64) NOT NULL DEFAULT '',
  sdk VARCHAR(64) NOT NULL DEFAULT '',
  cluster_mode VARCHAR(32) NOT NULL DEFAULT 'standalone',
  status VARCHAR(16) NOT NULL DEFAULT 'disconnected',
  last_heartbeat_at DATETIME(3) NULL,
  latency_ms INT NOT NULL DEFAULT 0,
  consecutive_failures INT NOT NULL DEFAULT 0,
  health_message VARCHAR(255) NOT NULL DEFAULT '',
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uk_crypto_device_name (name),
  KEY idx_crypto_device_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS sys_crypto_device_node (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  device_id BIGINT UNSIGNED NOT NULL,
  node_id VARCHAR(64) NOT NULL,
  name VARCHAR(128) NOT NULL DEFAULT '',
  role VARCHAR(16) NOT NULL DEFAULT 'active',
  status VARCHAR(16) NOT NULL DEFAULT 'disconnected',
  endpoint VARCHAR(255) NOT NULL DEFAULT '',
  last_heartbeat_at DATETIME(3) NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uk_crypto_device_node (device_id, node_id),
  KEY idx_crypto_node_device (device_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS sys_crypto_approval (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  operation VARCHAR(32) NOT NULL DEFAULT 'key_rotate',
  purpose VARCHAR(32) NOT NULL,
  target_version INT NULL,
  reason VARCHAR(255) NOT NULL DEFAULT '',
  status VARCHAR(16) NOT NULL DEFAULT 'pending',
  requested_by VARCHAR(64) NOT NULL,
  requested_at DATETIME(3) NOT NULL,
  reviewed_by VARCHAR(64) NOT NULL DEFAULT '',
  reviewed_at DATETIME(3) NULL,
  review_comment VARCHAR(255) NOT NULL DEFAULT '',
  result_version INT NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  PRIMARY KEY (id),
  KEY idx_crypto_approval_status (status, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS sys_data_field_policy (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  table_name VARCHAR(64) NOT NULL,
  column_name VARCHAR(64) NOT NULL,
  label VARCHAR(128) NOT NULL DEFAULT '',
  level VARCHAR(16) NOT NULL DEFAULT 'sensitive',
  encrypted TINYINT(1) NOT NULL DEFAULT 1,
  algorithm VARCHAR(32) NOT NULL DEFAULT 'SM4-GCM',
  key_alias VARCHAR(64) NOT NULL DEFAULT 'field_encrypt',
  key_version INT NOT NULL DEFAULT 0,
  blind_index TINYINT(1) NOT NULL DEFAULT 0,
  index_key_alias VARCHAR(64) NOT NULL DEFAULT 'index_hmac',
  mask_rule_id BIGINT UNSIGNED NULL,
  masking_mode VARCHAR(16) NOT NULL DEFAULT 'server',
  status VARCHAR(16) NOT NULL DEFAULT 'enabled',
  updated_by VARCHAR(64) NOT NULL DEFAULT '',
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uk_data_field (table_name, column_name),
  KEY idx_data_field_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS sys_data_masking_rule (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(128) NOT NULL,
  target VARCHAR(32) NOT NULL DEFAULT 'custom',
  pattern VARCHAR(255) NOT NULL DEFAULT '',
  mask_expr VARCHAR(255) NOT NULL DEFAULT '',
  example_before VARCHAR(255) NOT NULL DEFAULT '',
  example_after VARCHAR(255) NOT NULL DEFAULT '',
  applies_to_roles TEXT NOT NULL,
  mode VARCHAR(16) NOT NULL DEFAULT 'server',
  builtin TINYINT(1) NOT NULL DEFAULT 0,
  enabled TINYINT(1) NOT NULL DEFAULT 1,
  updated_by VARCHAR(64) NOT NULL DEFAULT '',
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uk_masking_rule_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS sys_database_instance (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(128) NOT NULL,
  engine VARCHAR(32) NOT NULL DEFAULT 'mariadb',
  role VARCHAR(16) NOT NULL DEFAULT 'primary',
  dialect VARCHAR(32) NOT NULL DEFAULT 'mysql',
  host VARCHAR(255) NOT NULL DEFAULT '',
  port INT NOT NULL DEFAULT 3306,
  database_name VARCHAR(128) NOT NULL DEFAULT '',
  username VARCHAR(128) NOT NULL DEFAULT '',
  password_wrapped TEXT NULL,
  max_open INT NOT NULL DEFAULT 50,
  max_idle INT NOT NULL DEFAULT 10,
  readonly TINYINT(1) NOT NULL DEFAULT 0,
  encrypted TINYINT(1) NOT NULL DEFAULT 0,
  is_default TINYINT(1) NOT NULL DEFAULT 0,
  status VARCHAR(16) NOT NULL DEFAULT 'unavailable',
  server_version VARCHAR(64) NOT NULL DEFAULT '',
  schema_version VARCHAR(32) NOT NULL DEFAULT '',
  last_checked_at DATETIME(3) NULL,
  last_error VARCHAR(255) NOT NULL DEFAULT '',
  created_by VARCHAR(64) NOT NULL DEFAULT '',
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uk_database_instance_name (name),
  KEY idx_database_instance_role (role)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
