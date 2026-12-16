# MariaDB 介质说明（V1.0.0-RC7）

应用最低支持 **MariaDB 10.11**，推荐 **11.4 LTS**。安装向导会校验
`SELECT VERSION()` 包含 `MariaDB` 且版本 ≥ 10.11，否则拒绝安装。

## 离线介质命名

构建离线包时通过 `MARIADB_DIR` 指定介质目录；脚本会收集下列文件并生成
`deploy/mariadb/SHA256SUMS`：

| 架构 | 文件名模式 |
| --- | --- |
| x86_64 / amd64 | `mariadb-11.4.*-linux-systemd-x86_64.tar.gz` 或 `mariadb-10.11.*-linux-systemd-x86_64.tar.gz` |
| aarch64 / arm64 | `mariadb-11.4.*-linux-systemd-aarch64.tar.gz` 或 `mariadb-10.11.*-linux-systemd-aarch64.tar.gz` |

介质来自 MariaDB 官方下载页（`mariadb-<version>-linux-systemd-<arch>.tar.gz`）。
离线环境需由部署方提前把 tar.gz 放入 `MARIADB_DIR` 后再执行
`./deploy/build-offline.sh`；未提供时离线包仍可生成，但会打印警告且不含数据库介质。

## 校验

```bash
cd deploy/mariadb
sha256sum -c SHA256SUMS
```

## 安装（systemd 二进制包）

```bash
tar -xzf mariadb-11.4.*-linux-systemd-x86_64.tar.gz -C /opt
ln -s /opt/mariadb-11.4.*-linux-systemd-x86_64 /opt/mysql
cd /opt/mysql
./scripts/mariadb-install-db --user=mysql --basedir=/opt/mysql --datadir=/var/lib/mysql
cp support-files/systemd/mariadb.service /etc/systemd/system/
systemctl daemon-reload && systemctl enable --now mariadb
```

`install.sh` 使用本机 socket 以 `root` 初始化业务库与应用账号；若 root 使用
`unix_socket` 认证，请以 root 身份在本机执行。应用账号需要安装期 DDL 权限，
安装完成后建议回收为仅 DML：

```sql
REVOKE CREATE, ALTER, INDEX, DROP, REFERENCES ON `gm_cms`.* FROM 'gm_app'@'127.0.0.1';
```

## 关键参数建议

- 字符集：`utf8mb4` / `utf8mb4_general_ci`
- 时区：应用以 UTC 写入，建议 `default-time-zone='+00:00'`
- 连接数：`max_connections` 不低于应用 `database.maxOpen`（默认 50）+ 运维余量
- 审计：数据库自身审计可选；应用审计链由 `gm_cms audit-verify` 校验
