-- M1 authentication, session and password history schema (SQLite profile).
CREATE TABLE IF NOT EXISTS sys_session (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  token_hash TEXT NOT NULL,
  ip TEXT NOT NULL DEFAULT '',
  user_agent TEXT NOT NULL DEFAULT '',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_seen_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at DATETIME NOT NULL,
  revoked_at DATETIME NULL,
  revoke_reason TEXT NOT NULL DEFAULT ''
);
CREATE UNIQUE INDEX IF NOT EXISTS uk_session_token ON sys_session(token_hash);
CREATE INDEX IF NOT EXISTS idx_session_user ON sys_session(user_id, revoked_at);
CREATE INDEX IF NOT EXISTS idx_session_expires ON sys_session(expires_at);

CREATE TABLE IF NOT EXISTS sys_login_failure (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL,
  ip TEXT NOT NULL DEFAULT '',
  failed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_login_failure_user ON sys_login_failure(username, failed_at);
CREATE INDEX IF NOT EXISTS idx_login_failure_ip ON sys_login_failure(ip, failed_at);

CREATE TABLE IF NOT EXISTS sys_password_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  password_hash TEXT NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_password_history_user ON sys_password_history(user_id, created_at);
