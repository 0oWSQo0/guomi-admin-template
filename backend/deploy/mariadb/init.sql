-- M1 数据库初始化：库、运行账号与迁移账号分离（最小权限）。
-- 由 install.sh 生成口令后执行；也可手工替换 __DB_PASS__ / __MIGRATOR_PASS__ 后执行。
-- 运行账号仅 DML；DDL 只授予独立的迁移账号，且仅在升级窗口使用。

CREATE DATABASE IF NOT EXISTS `gm_cms`
  CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci;

-- 应用运行账号：最小权限，仅数据读写，不含任何 DDL。
CREATE USER IF NOT EXISTS 'gm_app'@'127.0.0.1' IDENTIFIED BY '__DB_PASS__';
ALTER USER 'gm_app'@'127.0.0.1' IDENTIFIED BY '__DB_PASS__';
REVOKE ALL PRIVILEGES, GRANT OPTION FROM 'gm_app'@'127.0.0.1';
GRANT SELECT, INSERT, UPDATE, DELETE ON `gm_cms`.* TO 'gm_app'@'127.0.0.1';

-- 迁移账号：仅用于 `gm_cms migrate up`，升级完成后可停用。
CREATE USER IF NOT EXISTS 'gm_migrator'@'127.0.0.1' IDENTIFIED BY '__MIGRATOR_PASS__';
ALTER USER 'gm_migrator'@'127.0.0.1' IDENTIFIED BY '__MIGRATOR_PASS__';
REVOKE ALL PRIVILEGES, GRANT OPTION FROM 'gm_migrator'@'127.0.0.1';
GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, INDEX, DROP, REFERENCES
  ON `gm_cms`.* TO 'gm_migrator'@'127.0.0.1';

FLUSH PRIVILEGES;
