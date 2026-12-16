# V1.0.0 GA 签收验证报告

- 版本：**V1.0.0（GA）**
- 提交：`808f10c93f1b57909ce19504215e68b37e358484`（用户简称 `808f10c`，`release: V1.0.0 GA`）
- Tag：`v1.0.0`（annotated tag，指向上述提交）
- 签收日期：2026-12-16
- 最终结论：**9 个发布阻塞全部 PASS，可 GA 交付**
- 声明：本轮**未修改任何代码**、**未 commit/push**；仅 `git fetch --tags`（只读）获取 GA，并用 `git archive` 导出到 `/tmp/ga` 构建验证。

---

## 1. tag / 版本 / 离线包三者一致 — PASS

| 维度 | 值 | 一致性 |
| --- | --- | --- |
| Tag | `v1.0.0`（annotated）→ `808f10c93f1b57909ce19504215e68b37e358484` | 基准 |
| 后端版本 | `app.Version = "1.0.0"`；`gm_cms version` → `gm_cms 1.0.0 (schema 0009)` | 一致 |
| 契约 | `openapi.yaml` title/version = V1.0.0 / 1.0.0；`CONTRACT_VERSION = "1.0.0"` | 一致 |
| 前端 | `package.json` version 1.0.0；界面 `V1.0.0` | 一致 |
| 种子/系统 | `system.version = "1.0.0"`；systemd `Description=...V1.0.0`；config 注释 V1.0.0 | 一致 |
| 离线包命名 | `gm_cms-1.0.0-linux-amd64.tar.gz`、`gm_cms-1.0.0-linux-arm64.tar.gz` | 一致 |
| 发布清单 | `docs/artifacts-V1.0.0.sha256` 两行 | 一致 |
| 残留检查 | 代码/脚本/前端中无 `RC7` 字符串 | 无残留 |

---

## 2. 9 个发布阻塞 PASS/FAIL

| # | 阻塞项 | 结果 | 关键证据 |
| --- | --- | --- | --- |
| 1 | 部署/安装文档 | PASS | 文档齐全；install.sh→test-db 200→run 201→登录 200；kylin-verify 任意 cwd |
| 2 | 离线包完整性 | PASS | 双架构 frontend 74、brand/nginx/LICENSE/MariaDB 说明齐全；整包与包内 SHA256 均 OK |
| 3 | 版本与 tag 一致 | PASS | annotated `v1.0.0`→`808f10c`；代码/契约/前端/种子/UI/包名/文档全为 1.0.0 |
| 4 | 升级/回滚脚本与文档 | PASS | 0700 目录与 tar.gz 两场景 `exit=0`、frontend 74、schema 0009；回滚 M2 健康、DB 保持 0009 |
| 5 | 备份/恢复/keys | PASS | 备份/恢复成功、SHA256 全 OK、恢复后 14→10、`audit-verify valid=true`、keys 缺失拒绝启动 |
| 6 | govulncheck | PASS | `No vulnerabilities found`；`go test ./...` 17 包 ok；SBOM CycloneDX 1.5 / 396 组件 |
| 7 | 代理 Cookie Secure / 真实 IP | PASS | `Secure; HttpOnly; SameSite=Strict`；`sys_session.ip=203.0.113.9`；nginx 静态页 200 |
| 8 | LICENSE/CHANGELOG/发布说明/第三方/SBOM | PASS | 6 类材料齐全且版本一致（`release-notes-V1.0.0.md`、`sbom-V1.0.0.json`、`artifacts-V1.0.0.sha256`） |
| 9 | install.sh（mariadb/prefix/SHA256） | PASS | mariadb 客户端建库建号；`/opt/gm_cms_ga` 单元与 env 路径一致；安装前 SHA256 OK；仅 DML 账号安装成功 |

**统计：9 PASS / 0 FAIL**

---

## 3. 安装链路与两种升级场景

### 3.1 完整安装链路 — PASS

1. `deploy/install.sh`：`bin/gm_cms` SHA256 `OK`；前端 74 文件；运行账号仅 `SELECT/INSERT/UPDATE/DELETE`（`GRANT USAGE` + 库级 DML），迁移账号独立 DDL；预迁移 `0009`；服务 active，`version=1.0.0`。
2. `POST /install/test-db`（运行账号 + SM2 密文口令）→ **HTTP 200**

```json
{"serverVersion":"11.8.9-MariaDB-0+deb13u1 from Debian","charset":"utf8mb4",
 "database":"gm_cms_ga","privilegesOk":true,"ddlProbe":false,"schemaVersion":"0009"}
```

3. `POST /install/run` → **HTTP 201**，`installed=true`。
4. `POST /api/v1/auth/login` → **HTTP 200**（token 43 字节）。
5. 安装后 `audit-verify`：`valid=true, checked=4`。

### 3.2 升级两种场景 — 均 PASS

| 场景 | 命令 | 结果 |
| --- | --- | --- |
| A：0700 包目录 | `upgrade.sh --package /root/gapkg`（`drwx------`） | `exit=0`；合并 `trustedProxies`/`cookieSecure`；frontend **74**；schema **0007→0009**；健康 ok |
| B：tar.gz | `upgrade.sh --package /root/gm_cms-1.0.0-linux-amd64.tar.gz`（解包到 0700 mktemp） | `exit=0`；合并同上 2 项；frontend **74**；schema **0007→0009**；健康 ok |

- 两个场景升级后 `gm_cms version` = `1.0.0 (schema 0009)`，健康检查 `status=ok`。
- 回滚：`rollback.sh --to-version 1.0.0-M2` → 版本 `1.0.0-M2`、健康 ok、数据库保持 `0009`（不执行 migrate down）。

---

## 4. 整包与包内 SHA256、两次构建可复现 — PASS

| 检查 | 结果 |
| --- | --- |
| 整包校验 `sha256sum -c SHA256SUMS` | amd64 / arm64 均 `OK` |
| 包内校验 `sha256sum -c bin/gm_cms.sha256` | `bin/gm_cms: OK` |
| 第 1 次构建 | amd64 `67bf1df8601996d46220c69299b17f622b03c23674b123615747bca9d6180245`；arm64 `b9c4b6646381d8ca85cf0d8f23fb94045e0800c1a51f032345d4d0929ee100e9` |
| 第 2 次构建 | 与第 1 次逐字节相同（`cmp` 通过） |
| 与发布清单 | 与 `docs/artifacts-V1.0.0.sha256` 完全相同 |
| arm64 架构 | ELF `e_machine=0xB7` |

---

## 5. GA 是否包含 RC7 全部修复 — 是

| RC7 修复 | GA 代码证据 | 结论 |
| --- | --- | --- |
| P1-1：`upgrade.sh` 在 0700 目录/tar.gz 读不到配置 | `deploy/upgrade.sh` 第 77 行 `TEMPLATE="$PREFIX/manifest/config/config.example.yaml"`，第 90-91 行显式 `chown gmcms:gmcms`/`chmod 0644`，第 94 行 `--template "$TEMPLATE"` | 已包含，两场景实测 `exit=0` |
| D-17：`SHOW GRANTS` 多行只取首行导致 DML 账号误判 | `internal/logic/install.go`：`grantText(rows gdb.Result)` + `db.GetAll(ctx, "SHOW GRANTS FOR CURRENT_USER")` | 已包含，最小权限账号 `privilegesOk=true` |

- `git diff v1.0.0-RC7 v1.0.0` 仅 34 个文件变更，全部为版本号统一（1.0.0-RC7→1.0.0）与发布材料（GA 发布说明/CHANGELOG/SBOM/artifacts），**未回退任何功能修复**。
- GA 发布说明与 CHANGELOG 均注明「基线：RC7（fc045e8），RC7 验收 9/9 PASS、0 阻塞」。

---

## 6. 是否可 GA 交付

**可以 GA 交付。**

- 9 个发布阻塞 9 PASS / 0 FAIL；
- tag `v1.0.0`、代码版本 `1.0.0`、离线包名与 `docs/artifacts-V1.0.0.sha256` 三者一致；
- 完整安装链路、两种升级场景（0700 目录、tar.gz）、回滚、备份恢复、审计链、keys 保护、nginx 静态页与真实 IP、kylin-verify 均实测通过；
- 整包与包内 SHA256 校验通过，两次独立构建哈希一致且与发布值相同；
- GA 完整继承 RC7 的 P1-1 与 D-17 修复。

交付时建议随附以下非阻塞限制说明（P2）：

1. 真实 **systemd** 环境生命周期（本轮 harness 模拟，单元路径/退出码/日志已验证）。
2. **arm64 / 麒麟 V10 SP3 实机**安装与升级（本轮仅静态校验 ELF + 74 文件 + 哈希）。
3. **MariaDB 10.11 / 11.4** 复跑（本轮为 11.8.9，版本更高）。

---

## 7. GA 制品清单（本地重建，路径 + SHA256）

| 制品 | 路径 | SHA256 |
| --- | --- | --- |
| amd64 离线包 | `release/ga/offline/gm_cms-1.0.0-linux-amd64.tar.gz` | `67bf1df8601996d46220c69299b17f622b03c23674b123615747bca9d6180245` |
| arm64 离线包 | `release/ga/offline/gm_cms-1.0.0-linux-arm64.tar.gz` | `b9c4b6646381d8ca85cf0d8f23fb94045e0800c1a51f032345d4d0929ee100e9` |

两包与 `docs/artifacts-V1.0.0.sha256` 完全一致；包内 `frontend` 74 文件，含 `manifest/brand.json`、`deploy/nginx/gm-cms.conf`、`LICENSE`、`deploy/mariadb/{README.md,init.sql}`。

---

## 8. 验证环境

| 项 | 值 |
| --- | --- |
| 系统 | Debian GNU/Linux 13 (trixie) 容器（非麒麟，功能验证） |
| 数据库 | MariaDB **11.8.9**（Debian 源） |
| 反向代理 | nginx 1.26.3（自签 TLS，8081→301→9443） |
| 工具链 | Go 1.26.12、Node 22.23.4 / npm 10.9.9 |
| systemd | 容器无 PID1，harness 模拟 daemon-reload/enable/start/stop/is-active/status |
| 安装前缀 | `/opt/gm_cms_ga`（库 `gm_cms_ga`，运行账号 `gm_app_ga` 仅 DML） |
| 升级基线 | 工作区 HEAD `1221eb8` 构建的 `1.0.0-M2`（schema 0007），安装于 `/opt/gm_cms_m2` |
