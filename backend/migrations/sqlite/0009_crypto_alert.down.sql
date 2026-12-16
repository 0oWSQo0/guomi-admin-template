-- D-08: crypto alert inbox.
DROP INDEX IF EXISTS idx_crypto_alert_source;
DROP INDEX IF EXISTS idx_crypto_alert_status;
DROP TABLE IF EXISTS sys_crypto_alert;
