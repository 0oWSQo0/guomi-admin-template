-- D-08: crypto alert inbox with acknowledge/close lifecycle.
CREATE TABLE IF NOT EXISTS sys_crypto_alert (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  alert_type VARCHAR(32) NOT NULL,
  severity VARCHAR(16) NOT NULL,
  title VARCHAR(128) NOT NULL,
  message VARCHAR(512) NOT NULL DEFAULT '',
  source_type VARCHAR(16) NOT NULL,
  source_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
  source_name VARCHAR(128) NOT NULL DEFAULT '',
  status VARCHAR(16) NOT NULL DEFAULT 'open',
  occurred_at DATETIME(3) NOT NULL,
  acknowledged_by VARCHAR(64) NOT NULL DEFAULT '',
  acknowledged_at DATETIME(3) NULL,
  closed_by VARCHAR(64) NOT NULL DEFAULT '',
  closed_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_crypto_alert_status (status, occurred_at),
  KEY idx_crypto_alert_source (alert_type, source_id, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
