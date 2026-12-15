-- M1 append-only audit store with SM3 hash chain and SM2 batch anchors.
CREATE TABLE IF NOT EXISTS sys_audit_event (
  seq BIGINT UNSIGNED NOT NULL,
  event_id CHAR(32) NOT NULL,
  occurred_at DATETIME(3) NOT NULL,
  actor_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
  actor_name VARCHAR(64) NOT NULL DEFAULT '',
  actor_roles VARCHAR(255) NOT NULL DEFAULT '',
  action VARCHAR(64) NOT NULL,
  target_type VARCHAR(64) NOT NULL DEFAULT '',
  target_id VARCHAR(128) NOT NULL DEFAULT '',
  result VARCHAR(16) NOT NULL DEFAULT 'success',
  ip VARCHAR(64) NOT NULL DEFAULT '',
  user_agent VARCHAR(512) NOT NULL DEFAULT '',
  trace_id VARCHAR(64) NOT NULL DEFAULT '',
  risk_level VARCHAR(16) NOT NULL DEFAULT 'low',
  detail LONGTEXT NOT NULL,
  prev_hash CHAR(64) NOT NULL,
  hash CHAR(64) NOT NULL,
  PRIMARY KEY (seq),
  UNIQUE KEY uk_audit_event_id (event_id),
  KEY idx_audit_time (occurred_at),
  KEY idx_audit_actor (actor_name),
  KEY idx_audit_action (action),
  KEY idx_audit_result (result)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS sys_audit_chain_state (
  id TINYINT UNSIGNED NOT NULL DEFAULT 1,
  last_seq BIGINT UNSIGNED NOT NULL DEFAULT 0,
  last_hash CHAR(64) NOT NULL,
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

INSERT INTO sys_audit_chain_state (id, last_seq, last_hash)
VALUES (1, 0, REPEAT('0', 64))
ON DUPLICATE KEY UPDATE last_hash = last_hash;

CREATE TABLE IF NOT EXISTS sys_audit_anchor (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  batch_no BIGINT UNSIGNED NOT NULL,
  start_seq BIGINT UNSIGNED NOT NULL,
  end_seq BIGINT UNSIGNED NOT NULL,
  chain_hash CHAR(64) NOT NULL,
  signature TEXT NOT NULL,
  public_key TEXT NOT NULL,
  algorithm VARCHAR(32) NOT NULL DEFAULT 'SM2-SM3',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uk_audit_anchor_batch (batch_no)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
