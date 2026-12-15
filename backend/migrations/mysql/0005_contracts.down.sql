DROP TABLE IF EXISTS sys_database_instance;
DROP TABLE IF EXISTS sys_data_masking_rule;
DROP TABLE IF EXISTS sys_data_field_policy;
DROP TABLE IF EXISTS sys_crypto_approval;
DROP TABLE IF EXISTS sys_crypto_device_node;
DROP TABLE IF EXISTS sys_crypto_device;
ALTER TABLE sys_crypto_key DROP COLUMN IF EXISTS reviewed_at;
ALTER TABLE sys_crypto_key DROP COLUMN IF EXISTS reviewed_by;
ALTER TABLE sys_crypto_key DROP COLUMN IF EXISTS requested_by;
