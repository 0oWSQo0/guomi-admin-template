-- M2-S3 (SQLite single-node profile).

CREATE TABLE IF NOT EXISTS sys_export_request (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  resource TEXT NOT NULL,
  format TEXT NOT NULL DEFAULT 'csv',
  query_summary TEXT NOT NULL DEFAULT '',
  reason TEXT NOT NULL DEFAULT '',
  row_count INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending',
  requested_by TEXT NOT NULL,
  requested_at DATETIME NOT NULL,
  reviewed_by TEXT NOT NULL DEFAULT '',
  reviewed_at DATETIME NULL,
  review_comment TEXT NOT NULL DEFAULT '',
  watermark_params TEXT NOT NULL,
  file_path TEXT NOT NULL DEFAULT '',
  file_hash TEXT NOT NULL DEFAULT '',
  file_bytes INTEGER NOT NULL DEFAULT 0,
  downloaded_at DATETIME NULL,
  download_count INTEGER NOT NULL DEFAULT 0,
  expires_at DATETIME NULL,
  created_at DATETIME NOT NULL,
  updated_at DATETIME NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_export_request_status ON sys_export_request(status, requested_at);
CREATE INDEX IF NOT EXISTS idx_export_request_owner ON sys_export_request(requested_by, requested_at);

CREATE TABLE IF NOT EXISTS sys_watermark_policy (
  permission_code TEXT NOT NULL PRIMARY KEY,
  enabled INTEGER NOT NULL DEFAULT 1,
  opacity INTEGER NOT NULL DEFAULT 12,
  rotate INTEGER NOT NULL DEFAULT -22,
  fields TEXT NOT NULL DEFAULT 'name,account,time',
  include_export INTEGER NOT NULL DEFAULT 1,
  updated_by TEXT NOT NULL DEFAULT '',
  updated_at DATETIME NOT NULL
);

CREATE TABLE IF NOT EXISTS sys_dictionary (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'business',
  description TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active',
  builtin INTEGER NOT NULL DEFAULT 0,
  created_by TEXT NOT NULL DEFAULT '',
  created_at DATETIME NOT NULL,
  updated_at DATETIME NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS uk_dictionary_code ON sys_dictionary(code);

CREATE TABLE IF NOT EXISTS sys_dictionary_item (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  dict_id INTEGER NOT NULL,
  label TEXT NOT NULL,
  value TEXT NOT NULL,
  sort INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active',
  extra TEXT NOT NULL DEFAULT '',
  created_at DATETIME NOT NULL,
  updated_at DATETIME NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS uk_dictionary_item ON sys_dictionary_item(dict_id, value);
CREATE INDEX IF NOT EXISTS idx_dictionary_item_sort ON sys_dictionary_item(dict_id, sort);

CREATE TABLE IF NOT EXISTS sys_file (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  original_name TEXT NOT NULL,
  stored_name TEXT NOT NULL,
  path TEXT NOT NULL,
  size_bytes INTEGER NOT NULL DEFAULT 0,
  mime TEXT NOT NULL DEFAULT '',
  ext TEXT NOT NULL DEFAULT '',
  sha256 TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'attachment',
  visibility TEXT NOT NULL DEFAULT 'private',
  scan_status TEXT NOT NULL DEFAULT 'skipped',
  scan_message TEXT NOT NULL DEFAULT '',
  uploaded_by TEXT NOT NULL,
  created_at DATETIME NOT NULL,
  deleted_at DATETIME NULL
);
CREATE INDEX IF NOT EXISTS idx_file_owner ON sys_file(uploaded_by, created_at);
CREATE INDEX IF NOT EXISTS idx_file_category ON sys_file(category, created_at);

CREATE TABLE IF NOT EXISTS sys_import_job (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  resource TEXT NOT NULL,
  file_name TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'validating',
  total_rows INTEGER NOT NULL DEFAULT 0,
  success_rows INTEGER NOT NULL DEFAULT 0,
  failed_rows INTEGER NOT NULL DEFAULT 0,
  applied INTEGER NOT NULL DEFAULT 0,
  summary TEXT NOT NULL DEFAULT '',
  created_by TEXT NOT NULL,
  created_at DATETIME NOT NULL,
  completed_at DATETIME NULL
);
CREATE INDEX IF NOT EXISTS idx_import_job_owner ON sys_import_job(created_by, created_at);

CREATE TABLE IF NOT EXISTS sys_import_error (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  job_id INTEGER NOT NULL,
  row_no INTEGER NOT NULL,
  column_name TEXT NOT NULL DEFAULT '',
  message TEXT NOT NULL,
  raw TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_import_error_job ON sys_import_error(job_id, row_no);

CREATE TABLE IF NOT EXISTS sys_role_layout (
  role_id INTEGER NOT NULL PRIMARY KEY,
  layout TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  updated_by TEXT NOT NULL DEFAULT '',
  updated_at DATETIME NOT NULL
);

CREATE TABLE IF NOT EXISTS sys_user_layout (
  user_id INTEGER NOT NULL PRIMARY KEY,
  preferences TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  updated_by TEXT NOT NULL DEFAULT '',
  updated_at DATETIME NOT NULL
);

CREATE TABLE IF NOT EXISTS sys_business_init (
  id INTEGER NOT NULL PRIMARY KEY,
  status TEXT NOT NULL DEFAULT 'pending',
  current_step TEXT NOT NULL DEFAULT '',
  steps TEXT NOT NULL,
  completed_at DATETIME NULL,
  updated_by TEXT NOT NULL DEFAULT '',
  updated_at DATETIME NOT NULL
);
