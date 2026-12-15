DROP TABLE IF EXISTS sys_audit_archive;
DROP TABLE IF EXISTS sys_certificate;
DROP TABLE IF EXISTS sys_crypto_key;
ALTER TABLE sys_user DROP COLUMN IF EXISTS phone_index;
ALTER TABLE sys_user DROP COLUMN IF EXISTS email_index;
