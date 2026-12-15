-- M1 append-only audit store (SQLite profile).
CREATE TABLE IF NOT EXISTS sys_audit_event (
  seq INTEGER PRIMARY KEY,
  event_id TEXT NOT NULL,
  occurred_at DATETIME NOT NULL,
  actor_id INTEGER NOT NULL DEFAULT 0,
  actor_name TEXT NOT NULL DEFAULT '',
  actor_roles TEXT NOT NULL DEFAULT '',
  action TEXT NOT NULL,
  target_type TEXT NOT NULL DEFAULT '',
  target_id TEXT NOT NULL DEFAULT '',
  result TEXT NOT NULL DEFAULT 'success',
  ip TEXT NOT NULL DEFAULT '',
  user_agent TEXT NOT NULL DEFAULT '',
  trace_id TEXT NOT NULL DEFAULT '',
  risk_level TEXT NOT NULL DEFAULT 'low',
  detail TEXT NOT NULL,
  prev_hash TEXT NOT NULL,
  hash TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS uk_audit_event_id ON sys_audit_event(event_id);
CREATE INDEX IF NOT EXISTS idx_audit_time ON sys_audit_event(occurred_at);
CREATE INDEX IF NOT EXISTS idx_audit_actor ON sys_audit_event(actor_name);
CREATE INDEX IF NOT EXISTS idx_audit_action ON sys_audit_event(action);
CREATE INDEX IF NOT EXISTS idx_audit_result ON sys_audit_event(result);

CREATE TABLE IF NOT EXISTS sys_audit_chain_state (
  id INTEGER NOT NULL DEFAULT 1,
  last_seq INTEGER NOT NULL DEFAULT 0,
  last_hash TEXT NOT NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id)
);

INSERT OR IGNORE INTO sys_audit_chain_state (id, last_seq, last_hash)
VALUES (1, 0, '0000000000000000000000000000000000000000000000000000000000000000');

CREATE TABLE IF NOT EXISTS sys_audit_anchor (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  batch_no INTEGER NOT NULL,
  start_seq INTEGER NOT NULL,
  end_seq INTEGER NOT NULL,
  chain_hash TEXT NOT NULL,
  signature TEXT NOT NULL,
  public_key TEXT NOT NULL,
  algorithm TEXT NOT NULL DEFAULT 'SM2-SM3',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS uk_audit_anchor_batch ON sys_audit_anchor(batch_no);
