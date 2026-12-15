-- M1 数据库初始化：库与最小权限应用账号。
-- 由 install.sh 生成口令后执行；也可手工替换 __DB_PASS__ 后执行。
-- 注意：应用账号需要迁移期 DDL 权限；安装完成后建议回收为仅 DML。

CREATE DATABASE IF NOT EXISTS `gm_cms`
  CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci;

CREATE USER IF NOT EXISTS 'gm_app'@'127.0.0.1' IDENTIFIED BY '__DB_PASS__';
ALTER USER 'gm_app'@'127.0.0.1' IDENTIFIED BY '__DB_PASS__';

GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, INDEX, DROP, REFERENCES
  ON `gm_cms`.* TO 'gm_app'@'127.0.0.1';

FLUSH PRIVILEGES;
