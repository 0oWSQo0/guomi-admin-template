-- M2-S1 contract completion (SQLite single-node profile).
ALTER TABLE sys_crypto_key ADD COLUMN requested_by TEXT NOT NULL DEFAULT '';
ALTER TABLE sys_crypto_key ADD COLUMN reviewed_by TEXT NOT NULL DEFAULT '';
ALTER TABLE sys_crypto_key ADD COLUMN reviewed_at DATETIME NULL;

CREATE TABLE IF NOT EXISTS sys_crypto_device (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  vendor TEXT NOT NULL DEFAULT '',
  model TEXT NOT NULL DEFAULT '',
  protocol TEXT NOT NULL DEFAULT 'SDF',
  endpoint TEXT NOT NULL DEFAULT '',
  slot_id TEXT NOT NULL DEFAULT '',
  enabled INTEGER NOT NULL DEFAULT 1,
  pool_size INTEGER NOT NULL DEFAULT 2,
  timeout_ms INTEGER NOT NULL DEFAULT 3000,
  retry INTEGER NOT NULL DEFAULT 1,
  sessions_max INTEGER NOT NULL DEFAULT 32,
  keys_max INTEGER NOT NULL DEFAULT 1024,
  firmware TEXT NOT NULL DEFAULT '',
  driver TEXT NOT NULL DEFAULT '',
  sdk TEXT NOT NULL DEFAULT '',
  cluster_mode TEXT NOT NULL DEFAULT 'standalone',
  status TEXT NOT NULL DEFAULT 'disconnected',
  last_heartbeat_at DATETIME NULL,
  latency_ms INTEGER NOT NULL DEFAULT 0,
  consecutive_failures INTEGER NOT NULL DEFAULT 0,
  health_message TEXT NOT NULL DEFAULT '',
  created_at DATETIME NOT NULL,
  updated_at DATETIME NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS uk_crypto_device_name ON sys_crypto_device(name);
CREATE INDEX IF NOT EXISTS idx_crypto_device_status ON sys_crypto_device(status);

CREATE TABLE IF NOT EXISTS sys_crypto_device_node (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  device_id INTEGER NOT NULL,
  node_id TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT 'active',
  status TEXT NOT NULL DEFAULT 'disconnected',
  endpoint TEXT NOT NULL DEFAULT '',
  last_heartbeat_at DATETIME NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS uk_crypto_device_node ON sys_crypto_device_node(device_id, node_id);
CREATE INDEX IF NOT EXISTS idx_crypto_node_device ON sys_crypto_device_node(device_id);

CREATE TABLE IF NOT EXISTS sys_crypto_approval (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  operation TEXT NOT NULL DEFAULT 'key_rotate',
  purpose TEXT NOT NULL,
  target_version INTEGER NULL,
  reason TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending',
  requested_by TEXT NOT NULL,
  requested_at DATETIME NOT NULL,
  reviewed_by TEXT NOT NULL DEFAULT '',
  reviewed_at DATETIME NULL,
  review_comment TEXT NOT NULL DEFAULT '',
  result_version INTEGER NULL,
  created_at DATETIME NOT NULL,
  updated_at DATETIME NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_crypto_approval_status ON sys_crypto_approval(status, created_at);

CREATE TABLE IF NOT EXISTS sys_data_field_policy (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  table_name TEXT NOT NULL,
  column_name TEXT NOT NULL,
  label TEXT NOT NULL DEFAULT '',
  level TEXT NOT NULL DEFAULT 'sensitive',
  encrypted INTEGER NOT NULL DEFAULT 1,
  algorithm TEXT NOT NULL DEFAULT 'SM4-GCM',
  key_alias TEXT NOT NULL DEFAULT 'field_encrypt',
  key_version INTEGER NOT NULL DEFAULT 0,
  blind_index INTEGER NOT NULL DEFAULT 0,
  index_key_alias TEXT NOT NULL DEFAULT 'index_hmac',
  mask_rule_id INTEGER NULL,
  masking_mode TEXT NOT NULL DEFAULT 'server',
  status TEXT NOT NULL DEFAULT 'enabled',
  updated_by TEXT NOT NULL DEFAULT '',
  created_at DATETIME NOT NULL,
  updated_at DATETIME NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS uk_data_field ON sys_data_field_policy(table_name, column_name);
CREATE INDEX IF NOT EXISTS idx_data_field_status ON sys_data_field_policy(status);

CREATE TABLE IF NOT EXISTS sys_data_masking_rule (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  target TEXT NOT NULL DEFAULT 'custom',
  pattern TEXT NOT NULL DEFAULT '',
  mask_expr TEXT NOT NULL DEFAULT '',
  example_before TEXT NOT NULL DEFAULT '',
  example_after TEXT NOT NULL DEFAULT '',
  applies_to_roles TEXT NOT NULL,
  mode TEXT NOT NULL DEFAULT 'server',
  builtin INTEGER NOT NULL DEFAULT 0,
  enabled INTEGER NOT NULL DEFAULT 1,
  updated_by TEXT NOT NULL DEFAULT '',
  created_at DATETIME NOT NULL,
  updated_at DATETIME NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS uk_masking_rule_name ON sys_data_masking_rule(name);

CREATE TABLE IF NOT EXISTS sys_database_instance (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  engine TEXT NOT NULL DEFAULT 'mariadb',
  role TEXT NOT NULL DEFAULT 'primary',
  dialect TEXT NOT NULL DEFAULT 'mysql',
  host TEXT NOT NULL DEFAULT '',
  port INTEGER NOT NULL DEFAULT 3306,
  database_name TEXT NOT NULL DEFAULT '',
  username TEXT NOT NULL DEFAULT '',
  password_wrapped TEXT NULL,
  max_open INTEGER NOT NULL DEFAULT 50,
  max_idle INTEGER NOT NULL DEFAULT 10,
  readonly INTEGER NOT NULL DEFAULT 0,
  encrypted INTEGER NOT NULL DEFAULT 0,
  is_default INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'unavailable',
  server_version TEXT NOT NULL DEFAULT '',
  schema_version TEXT NOT NULL DEFAULT '',
  last_checked_at DATETIME NULL,
  last_error TEXT NOT NULL DEFAULT '',
  created_by TEXT NOT NULL DEFAULT '',
  created_at DATETIME NOT NULL,
  updated_at DATETIME NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS uk_database_instance_name ON sys_database_instance(name);
CREATE INDEX IF NOT EXISTS idx_database_instance_role ON sys_database_instance(role);
