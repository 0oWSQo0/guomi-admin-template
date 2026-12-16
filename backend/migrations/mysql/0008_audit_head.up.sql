-- R-03: signed chain head so deleting the newest events and rewriting
-- sys_audit_chain_state is detected by /audit/verify.
CREATE TABLE IF NOT EXISTS sys_audit_head (
  id TINYINT UNSIGNED NOT NULL DEFAULT 1,
  last_seq BIGINT UNSIGNED NOT NULL DEFAULT 0,
  last_hash CHAR(64) NOT NULL,
  signature TEXT NOT NULL,
  public_key TEXT NOT NULL,
  algorithm VARCHAR(32) NOT NULL DEFAULT 'SM2-SM3',
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- R-04: secure-by-default row scope for existing installations. Administrator
-- roles keep full visibility; business users only see themselves.
INSERT INTO sys_role_data_scope (role_id, scope, custom_dept_ids, updated_by, updated_at)
SELECT r.id, 'all', '', 'migration', CURRENT_TIMESTAMP(3)
FROM sys_role r
WHERE r.code IN ('super_admin', 'sys_admin', 'sec_admin', 'aud_admin')
  AND NOT EXISTS (SELECT 1 FROM sys_role_data_scope s WHERE s.role_id = r.id);

INSERT INTO sys_role_data_scope (role_id, scope, custom_dept_ids, updated_by, updated_at)
SELECT r.id, 'self', '', 'migration', CURRENT_TIMESTAMP(3)
FROM sys_role r
WHERE r.code = 'biz_user'
  AND NOT EXISTS (SELECT 1 FROM sys_role_data_scope s WHERE s.role_id = r.id);
