DROP TABLE IF EXISTS sys_audit_archive;
DROP TABLE IF EXISTS sys_certificate;
DROP TABLE IF EXISTS sys_crypto_key;
DROP INDEX IF EXISTS idx_user_phone_index;
DROP INDEX IF EXISTS idx_user_email_index;
ALTER TABLE sys_user DROP COLUMN phone_index;
ALTER TABLE sys_user DROP COLUMN email_index;
