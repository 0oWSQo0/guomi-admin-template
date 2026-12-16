-- M2-S2 (SQLite single-node profile).
ALTER TABLE sys_role ADD COLUMN totp_required INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS sys_user_totp (
  user_id INTEGER NOT NULL PRIMARY KEY,
  secret_wrapped TEXT NOT NULL,
  confirmed INTEGER NOT NULL DEFAULT 0,
  last_used_step INTEGER NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL,
  confirmed_at DATETIME NULL
);

CREATE TABLE IF NOT EXISTS sys_user_totp_recovery_code (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  code_hash TEXT NOT NULL,
  used_at DATETIME NULL,
  created_at DATETIME NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS uk_totp_recovery_hash ON sys_user_totp_recovery_code(code_hash);
CREATE INDEX IF NOT EXISTS idx_totp_recovery_user ON sys_user_totp_recovery_code(user_id);

CREATE TABLE IF NOT EXISTS sys_login_challenge (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  token_hash TEXT NOT NULL,
  expires_at DATETIME NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  consumed_at DATETIME NULL,
  ip TEXT NOT NULL DEFAULT '',
  user_agent TEXT NOT NULL DEFAULT '',
  created_at DATETIME NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS uk_login_challenge_token ON sys_login_challenge(token_hash);
CREATE INDEX IF NOT EXISTS idx_login_challenge_user ON sys_login_challenge(user_id, expires_at);

CREATE TABLE IF NOT EXISTS sys_role_data_scope (
  role_id INTEGER NOT NULL PRIMARY KEY,
  scope TEXT NOT NULL DEFAULT 'all',
  custom_dept_ids TEXT NOT NULL,
  updated_by TEXT NOT NULL DEFAULT '',
  updated_at DATETIME NOT NULL
);

CREATE TABLE IF NOT EXISTS sys_account_governance (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  issue_type TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'medium',
  status TEXT NOT NULL DEFAULT 'open',
  note TEXT NOT NULL DEFAULT '',
  evidence TEXT NOT NULL,
  detected_at DATETIME NOT NULL,
  handled_by TEXT NOT NULL DEFAULT '',
  handled_at DATETIME NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS uk_account_governance ON sys_account_governance(user_id, issue_type);
CREATE INDEX IF NOT EXISTS idx_account_governance_status ON sys_account_governance(status);

CREATE TABLE IF NOT EXISTS sys_compliance_item (
  id INTEGER NOT NULL PRIMARY KEY,
  category TEXT NOT NULL,
  title TEXT NOT NULL,
  requirement TEXT NOT NULL DEFAULT '',
  evidence_method TEXT NOT NULL DEFAULT '',
  mandatory INTEGER NOT NULL DEFAULT 0,
  weight INTEGER NOT NULL DEFAULT 1,
  baseline_version TEXT NOT NULL,
  sort INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS sys_compliance_assessment (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  baseline_version TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'in_progress',
  started_by TEXT NOT NULL,
  started_at DATETIME NOT NULL,
  completed_at DATETIME NULL,
  total_items INTEGER NOT NULL DEFAULT 0,
  passed_items INTEGER NOT NULL DEFAULT 0,
  partial_items INTEGER NOT NULL DEFAULT 0,
  failed_items INTEGER NOT NULL DEFAULT 0,
  na_items INTEGER NOT NULL DEFAULT 0,
  score REAL NOT NULL DEFAULT 0,
  mandatory_failed INTEGER NOT NULL DEFAULT 0,
  conclusion TEXT NOT NULL DEFAULT '',
  created_at DATETIME NOT NULL,
  updated_at DATETIME NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_compliance_assessment_status ON sys_compliance_assessment(status, started_at);

CREATE TABLE IF NOT EXISTS sys_compliance_result (
  assessment_id INTEGER NOT NULL,
  item_id INTEGER NOT NULL,
  result TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  evidence_ref TEXT NOT NULL DEFAULT '',
  na_reason TEXT NOT NULL DEFAULT '',
  na_approved_by TEXT NOT NULL DEFAULT '',
  na_approved_at DATETIME NULL,
  updated_by TEXT NOT NULL DEFAULT '',
  updated_at DATETIME NOT NULL,
  PRIMARY KEY (assessment_id, item_id)
);

CREATE TABLE IF NOT EXISTS sys_compliance_evidence (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  assessment_id INTEGER NOT NULL,
  item_id INTEGER NOT NULL DEFAULT 0,
  evidence_type TEXT NOT NULL,
  name TEXT NOT NULL,
  content TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  collected_by TEXT NOT NULL,
  collected_at DATETIME NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_compliance_evidence ON sys_compliance_evidence(assessment_id, item_id);
