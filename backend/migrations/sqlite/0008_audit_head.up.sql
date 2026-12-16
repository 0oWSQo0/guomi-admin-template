-- R-03 (SQLite): signed chain head.
CREATE TABLE IF NOT EXISTS sys_audit_head (
  id INTEGER NOT NULL DEFAULT 1 PRIMARY KEY,
  last_seq INTEGER NOT NULL DEFAULT 0,
  last_hash TEXT NOT NULL,
  signature TEXT NOT NULL,
  public_key TEXT NOT NULL,
  algorithm TEXT NOT NULL DEFAULT 'SM2-SM3',
  updated_at DATETIME NOT NULL
);

-- R-04: secure-by-default row scope for existing installations.
INSERT INTO sys_role_data_scope (role_id, scope, custom_dept_ids, updated_by, updated_at)
SELECT r.id, 'all', '', 'migration', CURRENT_TIMESTAMP
FROM sys_role r
WHERE r.code IN ('super_admin', 'sys_admin', 'sec_admin', 'aud_admin')
  AND NOT EXISTS (SELECT 1 FROM sys_role_data_scope s WHERE s.role_id = r.id);

INSERT INTO sys_role_data_scope (role_id, scope, custom_dept_ids, updated_by, updated_at)
SELECT r.id, 'self', '', 'migration', CURRENT_TIMESTAMP
FROM sys_role r
WHERE r.code = 'biz_user'
  AND NOT EXISTS (SELECT 1 FROM sys_role_data_scope s WHERE s.role_id = r.id);
