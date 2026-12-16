-- __module__ module (MySQL). Copy to migrations/mysql/00NN___module__.up.sql and
-- bump migrations/runner.go currentVersion. Keep the SQLite twin in sync.
CREATE TABLE IF NOT EXISTS sys___module___record (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  title VARCHAR(128) NOT NULL,
  note VARCHAR(512) NOT NULL DEFAULT '',
  phone_cipher TEXT NOT NULL,
  phone_index CHAR(64) NOT NULL DEFAULT '',
  phone_masked VARCHAR(32) NOT NULL DEFAULT '',
  status VARCHAR(16) NOT NULL DEFAULT 'draft',
  created_by VARCHAR(64) NOT NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  PRIMARY KEY (id),
  KEY idx___module___record_owner (created_by, created_at),
  KEY idx___module___record_index (phone_index)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
