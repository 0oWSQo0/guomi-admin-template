# 部署与安装指南（V1.0.4）

适用范围：麒麟 V10 SP3 / 通用 Linux，amd64 与 arm64。生产数据库为 MariaDB
10.11（最低）或 11.4（推荐）；单机 SQLite 仅用于开发、演示与边缘节点，`prod`
模式会拒绝 SQLite。

## 1. 环境要求

| 项 | 要求 |
| --- | --- |
| 操作系统 | 麒麟 V10 SP3（x86_64/aarch64）；其他 glibc 2.28+ 发行版可用于验证 |
| CPU 架构 | amd64（x86_64）或 arm64（aarch64） |
| 数据库 | MariaDB 10.11 / 11.4，字符集 `utf8mb4`，时区 UTC |
| 运行时 | systemd；可选 nginx（TLS 终止与静态前端） |
| 端口 | 应用默认 `:8080`（仅监听内网/本机，由 nginx 对外） |
| 磁盘 | 应用 + 前端约 200 MB；`data/` 需为上传、审计归档与密钥预留空间 |
| 账户 | 安装需 root；服务以系统用户 `gmcms` 运行 |

## 2. 部署形态

1. **单机 + MariaDB（推荐）**：一台服务器同时运行 MariaDB、`gm_cms` 与 nginx。
2. **单机 SQLite（仅限非生产）**：`database.driver=sqlite`，首次启动通过
   `GM_ADMIN_USER` / `GM_ADMIN_PASSWORD` 初始化管理员；`prod` 模式禁止。
3. **应用与数据库分离**：`GM_DB_HOST` 指向独立 MariaDB；安装来源限制与审计
   真实 IP 依赖反向代理配置（见第 6 节）。

## 3. 离线安装

离线包分两种形态：

| 形态 | 包名 | 说明 |
| --- | --- | --- |
| 精简包 | `gm_cms-1.0.4-linux-<arch>.tar.gz` | 二进制、前端、契约与文档，不含数据库介质 |
| 完整包 | `gm_cms-1.0.4-linux-<arch>-full.tar.gz` | 额外包含 `deploy/mariadb/` 官方介质：amd64 为 MariaDB 11.4.14 / 10.11.20 的 `linux-systemd-x86_64` bintar，arm64 为同版本官方 `rhel-8-aarch64-rpms.tar`（适配麒麟 V10 SP3 aarch64） |

> V1.0.4 完整包**只发布 amd64**：上游 arm64 RPM 介质
> `mariadb-<version>-rhel-8-aarch64-rpms.tar` 目前在官方 archive/dlm 与主流镜像
> 均返回 404。取得官方介质后按 `deploy/mariadb/README.md` 的构建命令可补出
> arm64 完整包；精简包仍覆盖 amd64/arm64。

发布目录附带 `SHA256SUMS`；介质版本、放置路径与校验方式见
`deploy/mariadb/README.md`。

```bash
# 1) 校验离线包
sha256sum -c SHA256SUMS --ignore-missing

# 2) 解压
tar -xzf gm_cms-1.0.4-linux-amd64.tar.gz
cd gm_cms-1.0.4-linux-amd64

# 3) 安装 MariaDB 介质（如随包提供；否则先由部署方安装 10.11/11.4）
ls deploy/mariadb/
sha256sum -c deploy/mariadb/SHA256SUMS   # 含介质时
# 安装步骤见 deploy/mariadb/README.md

# 4) 执行安装（root）
sudo ./deploy/install.sh \
  --prefix /opt/gm_cms \
  --db-name gm_cms --db-user gm_app --db-pass '<强口令>' \
  --env test \
  --trust-proxy
# 介质装在非标准位置或多实例时，可显式指定客户端与 socket：
#   --db-client /opt/mysql/bin/mariadb --db-socket /tmp/mysql.sock
```

`install.sh` 行为：

- 安装前执行 `sha256sum -c bin/gm_cms.sha256`，校验失败即中止；
- 创建 `gmcms` 系统用户与 `/opt/gm_cms`，安装二进制、配置样例、契约、
  前端 `frontend/`、`brand.json`、LICENSE 与文档；
- 数据库客户端按 `--db-client` → PATH 中的 `mariadb`/`mysql` →
  `/opt/mysql/bin/mariadb`、`/usr/local/mysql/bin/mariadb`、`/opt/mariadb*/bin/mariadb`
  顺序探测，因此按 `deploy/mariadb/README.md` 安装 bintar 后**无需修改 PATH**；
  `--db-socket` 会透传客户端 `-S` 参数，适配非默认 socket 路径；
- 使用探测到的客户端创建业务库与最小权限账号：
  运行账号 `gm_app` 仅 `SELECT/INSERT/UPDATE/DELETE`，迁移账号 `gm_app_migrator`
  额外具备 DDL，仅用于升级窗口；
- `install.sh` 先以迁移账号执行 `gm_cms migrate up` 预建结构，再启动服务；
- 检测到 systemd（`/run/systemd/system` 存在）时，按 `--prefix` 替换单元中的
  路径，写入 `/etc/systemd/system/gm_cms.service`，写入 `/etc/gm_cms.env`
  （0600，仅运行账号），启动并检查 `gm_cms` 服务；
- 未检测到 systemd（容器/CI）时，跳过 unit 安装与服务启动，但**安装仍视为成功
  （exit 0）**，并打印 `/etc/gm_cms.env` 下的手工启动命令与后续步骤。

## 4. 安装向导

### 4.1 访问入口

后端 `:8080` 是**纯 API 服务**，不托管前端静态文件，也没有 `/install` 页面
路由。直接访问 `http://<服务器IP>:8080/install` 会返回 **404**，这是预期行为，
不是安装失败。

安装向导必须经 nginx（或其它前端静态服务）访问：

```text
浏览器 → https://<域名>/install      （nginx 返回前端 index.html）
         https://<域名>/install/run  （nginx 代理到 127.0.0.1:8080）
```

1. 浏览器访问 `https://<域名>/install`；若暂未配置域名/TLS，可用 nginx 的
   内网地址（例如 `http://<服务器IP>/install`），不要把 8080 端口直接暴露给
   浏览器。
2. 从 `/opt/gm_cms/data/install.token` 读取一次性安装令牌（有效期默认 30 分钟）。
   该文件是 **JSON**（`{"token":"...","expiresAt":"...","createdAt":"..."}`），
   向导里只需填写 `token` 字段的值，不要粘贴整段 JSON：

   ```bash
   sudo jq -r .token /opt/gm_cms/data/install.token
   ```
3. 校验数据库连接 → 设置初始管理员 → 完成安装。
4. 成功后安装入口关闭（返回 410），令牌文件被删除。

> 仅调试前端时，可用 `npm run dev` 的 Vite 静态服务访问 `/install`；
> 生产与验收必须使用 nginx 入口。若 nginx 尚未部署，请先完成第 6 节。

数据库账号约定（D-12）：

- 结构已由 `install.sh` 预建时，向导里填写**运行账号**（`gm_app`）即可；
  `/install/test-db` 检测到 `schema_migration` 已是最新时只校验连接、版本与
  `SELECT/INSERT/UPDATE/DELETE` 权限，**不会执行 CREATE TABLE**。
- 结构尚未创建时（例如跳过了预迁移），向导需填写迁移账号；该账号只用于执行
  DDL 与种子写入，**不会写入 `data/install.json`**。
- 服务启动时始终优先使用 `GM_DB_USER/GM_DB_PASS`（运行账号），
  `install.json` 中的 DSN 不会覆盖环境变量。

安全约束：

- 仅允许回环/内网来源执行安装；公网来源需显式 `security.installAllowPublic=true`
  且不推荐。
- 启用反向代理时，安装来源取 `X-Forwarded-For`，但**仅当直连对端命中
  `server.trustedProxies`** 才采信，避免客户端伪造来源绕过限制。
- 生产模式（`GM_ENV=prod`）禁止明文口令与 SQLite；软件密码模块默认拒绝启动。

## 5. systemd 运维

```bash
systemctl status gm_cms
journalctl -u gm_cms -f
systemctl restart gm_cms
systemctl stop gm_cms
```

单元关键路径（随 `--prefix` 同步）：

```ini
WorkingDirectory=/opt/gm_cms
EnvironmentFile=-/etc/gm_cms.env
ExecStart=/opt/gm_cms/bin/gm_cms serve
ReadWritePaths=/opt/gm_cms/data
```

服务加固：`ProtectSystem=strict`、`ProtectHome=true`、`NoNewPrivileges=true`、
`PrivateTmp=true`、`UMask=0077`。证书、配置与 `/etc/gm_cms.env` 均只读挂载。

## 6. nginx 与 TLS

示例配置：`/opt/gm_cms/deploy/nginx/gm-cms.conf`（仓库内为
`backend/deploy/nginx/gm-cms.conf`）。

```bash
sudo install -d -m 0700 /etc/gm_cms/tls
sudo cp server.crt server.key /etc/gm_cms/tls/
sudo cp /opt/gm_cms/deploy/nginx/gm-cms.conf /etc/nginx/conf.d/gm-cms.conf
sudo sed -i 's/gm.example.com/<实际域名>/' /etc/nginx/conf.d/gm-cms.conf
sudo nginx -t && sudo systemctl reload nginx
```

代理相关环境变量（写入 `/etc/gm_cms.env` 后重启服务）：

| 变量 | 说明 |
| --- | --- |
| `GM_TRUST_PROXY=true` | 允许在可信直连对端上采信转发头 |
| `GM_TRUSTED_PROXIES=127.0.0.1/32,::1/128` | 允许设置转发头的代理 CIDR（逗号分隔） |
| `GM_COOKIE_SECURE=auto` | `auto`：直连 TLS 或启用可信代理时为 Cookie 加 `Secure`；也可 `true`/`false` |

### 静态文件 403（组权限）

`install.sh` 将 `/opt/gm_cms` 设为 `gmcms:gmcms 0750`，前端目录为 `0755`、文件
`0644`，`data/` 保持 `0700`。nginx 运行用户默认不在 `gmcms` 组，遍历安装目录会
被拒绝，表现为 `index.html`/`assets/*` 403。按发行版把 nginx 用户加入组：

```bash
# Debian / Ubuntu
sudo usermod -aG gmcms www-data
# 麒麟 / RHEL / CentOS
sudo usermod -aG gmcms nginx

sudo chmod 0750 /opt/gm_cms
sudo systemctl restart nginx
namei -l /opt/gm_cms/frontend/index.html   # 逐级确认权限
```

验证：

```bash
curl -I https://<域名>/            # 期望 200
curl -I https://<域名>/assets/<任一文件>  # 期望 200
```

安装向导深链：

- `/install` 与 `/install/` 是前端页面，nginx 需回落到 `index.html`；
- `/install/*`（如 `/install/run`、`/install/test-db`）是 API，仍代理到后端；
- 示例配置已按此拆分，直接从 `/` 进入的 SPA 行为不变。

要求：

- nginx 必须传递 `X-Real-IP`、`X-Forwarded-For`、`X-Forwarded-Proto`；
- `GM_TRUSTED_PROXIES` 只填写实际代理地址，不要放行任意来源；
- 启用 TLS 后保持 `GM_COOKIE_SECURE=auto`（或显式 `true`），避免会话 Cookie
  在 HTTP 明文下传输；
- 若应用直接对外提供 TLS，可启用 `server.tls.enabled=true` 并配置证书与可选
  客户端 CA（`clientCAFile`），吊销证书在握手阶段被拒绝。

## 7. 配置与环境变量

配置文件：`/opt/gm_cms/manifest/config/config.yaml`（安装时由
`config.example.yaml` 复制）。敏感值通过 `/etc/gm_cms.env` 注入：

```ini
GM_ENV=test
GM_DB_HOST=127.0.0.1
GM_DB_PORT=3306
GM_DB_NAME=gm_cms
GM_DB_USER=gm_app
GM_DB_PASS=<强口令>
GM_CRYPTO_KEY_DIR=/opt/gm_cms/data/keys
GM_DATA_DIR=/opt/gm_cms/data
GM_TRUST_PROXY=true
GM_TRUSTED_PROXIES=127.0.0.1/32,::1/128
GM_COOKIE_SECURE=auto
```

修改后 `systemctl restart gm_cms` 生效。

`install.sh` 还会创建 root-only 的 `/etc/gm_cms-migrator.env`，保存独立迁移账号
（DDL/EVENT/LOCK TABLES）。该账号只供安装预建 schema、`upgrade.sh`、`backup.sh`、
`restore.sh` 使用；服务进程仅使用 `gm_app` 的 DML 权限。

## 8. 安装后验收

```bash
sudo ./deploy/kylin-verify.sh --base-url https://<域名> --prefix /opt/gm_cms
sudo /opt/gm_cms/bin/gm_cms audit-verify
curl -fsS https://<域名>/healthz
```

验收项：系统/架构、二进制可执行、MariaDB 版本、systemd 运行状态、健康检查、
安装状态、安装入口关闭、审计链校验。

安装完成后建议：

```sql
REVOKE CREATE, ALTER, INDEX, DROP, REFERENCES ON `gm_cms`.* FROM 'gm_app'@'127.0.0.1';
```

并删除 `data/install.token`（安装成功时已自动删除）与临时数据库口令记录。

## 9. 故障排查

| 现象 | 排查 |
| --- | --- |
| 服务启动即退出 | `journalctl -u gm_cms -n 100`；检查 `/etc/gm_cms.env` 权限与语法 |
| `缺少 keystore.json / 拒绝启动` | `data/keys` 丢失但系统已安装；从备份恢复 `root.key` 与 `keystore.json`，不要重建 |
| 数据库连接失败 | 核对 `GM_DB_*`；`mariadb -h ... -u gm_app -p` 手工验证；检查防火墙 |
| 直连 `:8080/install` 返回 404 | 8080 是纯 API，不提供安装页面；改经 nginx 访问 `https://<域名>/install`，并确认 nginx 的 `location = /install` 已回落 `index.html`、`/install/*` 已代理到后端 |
| 安装页 403/来源不允许 | 安装请求来自公网或未经可信代理；改为内网直连，或配置 `GM_TRUST_PROXY` + `GM_TRUSTED_PROXIES` |
| 登录后立即掉线 | 经 HTTP 访问但 Cookie 带 `Secure`；为站点启用 TLS，或内网调试时显式 `GM_COOKIE_SECURE=false` |
| 审计真实 IP 为代理地址 | 未设置 `GM_TRUST_PROXY=true`，或代理地址不在 `GM_TRUSTED_PROXIES` |
| nginx 静态资源 403 | nginx 用户未加入 `gmcms` 组；执行第 6 节 `usermod -aG gmcms` 后重启 nginx，并用 `namei -l` 核对逐级权限 |
| `kylin-verify` 报审计链失败 | 旧版脚本受 cwd 影响；RC4 已自动 `cd $PREFIX`，请使用随包脚本或显式 `--prefix` |
| `schema is not at expected version` | 升级后未执行 `gm_cms migrate up`；见升级文档，禁止用 `migrate down` 回滚 |
| 迁移 checksum mismatch | 二进制与数据库迁移文件不一致；回退到匹配版本二进制，勿手改迁移文件 |
| 上传/导出失败 | 检查 `data/uploads`、`data/exports` 属主与磁盘空间；`storage.maxFileMB` 与 nginx `client_max_body_size` |
| arm64 无法执行 | 确认使用 `-linux-arm64` 包与 `uname -m` 为 `aarch64` |
| SELinux/防火墙拦截 | 放行 nginx→127.0.0.1:8080；按需配置 SELinux 布尔值与文件上下文 |

更多：证书到期、密钥轮换与审计归档见 `backend/docs/m2-security.md`。
