-- __module__ module (SQLite single-node). Keep identical columns to MySQL.
CREATE TABLE IF NOT EXISTS sys___module___record (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  phone_cipher TEXT NOT NULL,
  phone_index TEXT NOT NULL DEFAULT '',
  phone_masked TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'draft',
  created_by TEXT NOT NULL,
  created_at DATETIME NOT NULL,
  updated_at DATETIME NOT NULL
);
CREATE INDEX IF NOT EXISTS idx___module___record_owner ON sys___module___record(created_by, created_at);
CREATE INDEX IF NOT EXISTS idx___module___record_index ON sys___module___record(phone_index);
