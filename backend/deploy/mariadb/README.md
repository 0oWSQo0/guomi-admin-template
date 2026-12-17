# MariaDB 介质说明（V1.0.4）

应用最低支持 **MariaDB 10.11**，推荐 **11.4 LTS**。安装向导会校验
`SELECT VERSION()` 包含 `MariaDB` 且版本 ≥ 10.11，否则拒绝安装。

## 离线包形态与介质版本

离线包分两种形态：

| 形态 | 包名 | 内容 | 适用场景 |
| --- | --- | --- | --- |
| 精简包（默认） | `gm_cms-<版本>-linux-<arch>.tar.gz` | 二进制、前端、契约与文档，**不含**数据库介质 | 目标机可自行安装 MariaDB，或已有内网仓库 |
| 完整包 | `gm_cms-<版本>-linux-<arch>-full.tar.gz` | 在精简包基础上增加 `deploy/mariadb/` 下的官方介质与 `SHA256SUMS` | 完全离线、无内网仓库 |

V1.0.4 完整包使用的介质版本：

| 架构 | MariaDB 11.4 | MariaDB 10.11 | 文件形态 |
| --- | --- | --- | --- |
| x86_64 / amd64 | 11.4.14 | 10.11.20 | 官方 `linux-systemd-x86_64` 二进制包（`.tar.gz`） |
| aarch64 / arm64 | 11.4.14 | 10.11.20 | 官方 `rhel-8-aarch64-rpms.tar` RPM 包集合（适配麒麟 V10 SP3 aarch64 等 EL8 兼容系统） |

> MariaDB 上游只发布 x86_64 的通用 `linux-systemd` 二进制包，不提供 aarch64
> 通用 tar.gz；arm64 因此使用官方发布的 RPM 包集合
> `mariadb-<version>-rhel-8-aarch64-rpms.tar`（dlm.mariadb.com），x86_64 仍为
> 官方 bintar。x86_64 bintar 的 SHA256 与 MariaDB 下载 REST API 一致；RPM
> 集合官方未发布校验值，按官方文件大小与 tar 完整性核验后登记到 `SHA256SUMS`。

## 介质放置与构建

构建机把介质统一放在 `backend/dist/mariadb-media/`（该目录被 `.gitignore`
忽略，不入库）；仓库内 `deploy/mariadb/SHA256SUMS` 登记构建所用介质的
SHA256（bintar 与官方 API 一致，RPM 集合为本地核验值）：

```bash
cd backend
sha256sum -c deploy/mariadb/SHA256SUMS --ignore-missing

MARIADB_DIR="$PWD/dist/mariadb-media" \
PKG_SUFFIX=-full DIST="$PWD/dist/offline-full" \
  ./deploy/build-offline.sh
```

脚本按架构收集下列文件并生成包内 `deploy/mariadb/SHA256SUMS`：

| 架构 | 文件名模式 |
| --- | --- |
| x86_64 / amd64 | `mariadb-11.4.*-linux-systemd-x86_64.tar.gz`、`mariadb-10.11.*-linux-systemd-x86_64.tar.gz` |
| aarch64 / arm64 | `mariadb-11.4.*-rhel-8-aarch64-rpms.tar`、`mariadb-10.11.*-rhel-8-aarch64-rpms.tar`（亦兼容 `*-linux-systemd-aarch64.tar.gz`） |

未设置 `MARIADB_DIR` 时生成精简包，并打印不含数据库介质的提示。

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
`unix_socket` 认证，请以 root 身份在本机执行。客户端探测顺序为
`--db-client` → PATH → `/opt/mysql/bin/mariadb` 等常见 bintar 路径，因此按上述
步骤装到 `/opt/mysql` 后**无需修改 PATH**；如需手工调用客户端，可自行执行
`export PATH=/opt/mysql/bin:$PATH`。非默认 socket 或多实例场景用
`--db-socket /path/to/mysql.sock` 透传（等价于客户端 `-S`）。

`install.sh` 以运行账号 `gm_app`（仅 DML）与迁移账号 `gm_app_migrator`（DDL，
仅升级窗口使用）最小化授权，无需事后再回收权限；手工建库时请遵循同样口径：

```sql
GRANT SELECT, INSERT, UPDATE, DELETE ON `gm_cms`.* TO 'gm_app'@'127.0.0.1';
GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, INDEX, DROP, REFERENCES,
      EVENT, LOCK TABLES ON `gm_cms`.* TO 'gm_app_migrator'@'127.0.0.1';
```

## 安装（arm64 官方 RPM 包集合）

arm64 介质为官方 RPM 集合（`mariadb-<version>-rhel-8-aarch64-rpms.tar`），
适用于麒麟 V10 SP3 aarch64 等 EL8 兼容系统。

> V1.0.4 发布时该介质在 archive.mariadb.org（含 hasky 回源）、dlm.mariadb.com
> 与清华/华为云/腾讯云镜像均为 404，因此 V1.0.4 **未发布 arm64 完整包**。
> 取得官方介质后放入 `MARIADB_DIR` 重新构建即可，构建参数不变。

取得介质后的安装步骤：

```bash
mkdir -p /tmp/mariadb-rpms && tar -xf mariadb-11.4.*-rhel-8-aarch64-rpms.tar -C /tmp/mariadb-rpms
dnf install /tmp/mariadb-rpms/*.rpm      # 或 rpm -ivh /tmp/mariadb-rpms/*.rpm
systemctl enable --now mariadb
```

RPM 的 `postinst` 会自动完成 `mariadb-install-db` 与 systemd 注册；若目标机
缺少 `galera-4`、`perl`、`libdbi-perl` 等基础依赖，需先由 OS 介质补齐，或把
RPM 目录用 `createrepo_c` 建成本地仓库后 `dnf --disablerepo=* --enablerepo=local ...` 安装。

## 关键参数建议

- 字符集：`utf8mb4` / `utf8mb4_general_ci`
- 时区：应用以 UTC 写入，建议 `default-time-zone='+00:00'`
- 连接数：`max_connections` 不低于应用 `database.maxOpen`（默认 50）+ 运维余量
- 审计：数据库自身审计可选；应用审计链由 `gm_cms audit-verify` 校验
