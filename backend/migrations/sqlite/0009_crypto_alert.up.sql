-- D-08 (SQLite): crypto alert inbox with acknowledge/close lifecycle.
CREATE TABLE IF NOT EXISTS sys_crypto_alert (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  alert_type TEXT NOT NULL,
  severity TEXT NOT NULL,
  title TEXT NOT NULL,
  message TEXT NOT NULL DEFAULT '',
  source_type TEXT NOT NULL,
  source_id INTEGER NOT NULL DEFAULT 0,
  source_name TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open',
  occurred_at DATETIME NOT NULL,
  acknowledged_by TEXT NOT NULL DEFAULT '',
  acknowledged_at DATETIME,
  closed_by TEXT NOT NULL DEFAULT '',
  closed_at DATETIME,
  created_at DATETIME NOT NULL,
  updated_at DATETIME NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_crypto_alert_status ON sys_crypto_alert (status, occurred_at);
CREATE INDEX IF NOT EXISTS idx_crypto_alert_source ON sys_crypto_alert (alert_type, source_id, status);
