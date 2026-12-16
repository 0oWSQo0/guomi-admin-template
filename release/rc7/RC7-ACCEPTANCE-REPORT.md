# RC7 发布复验报告

- 版本：**V1.0.0-RC7**
- 提交：`fc045e8ffd0c047847c5da2e9ba0c3336b811485`（用户简称 `fc045e8`）
- Tag：`v1.0.0-RC7`（annotated tag，指向上述提交）
- 复验日期：2026-12-16
- 最终结论：**9 个阻塞全部 PASS，可发 RC7；可转 GA**（附第 6 节环境限制）
- 声明：本轮**未修改任何代码**、**未 commit/push**；仅 `git fetch --tags`（只读）获取 RC7，并用 `git archive` 导出到 `/tmp/rc7` 构建验证。

---

## 1. 验证环境

| 项 | 值 |
| --- | --- |
| 系统 | Debian GNU/Linux 13 (trixie) 容器（非麒麟，功能验证） |
| 数据库 | MariaDB **11.8.9**（Debian 源；文档要求 10.11/11.4，本轮未重跑 10.11） |
| 反向代理 | nginx 1.26.3（自签 TLS，8081→301→9443） |
| 工具链 | Go 1.26.12、Node 22.23.4 / npm 10.9.9 |
| systemd | 容器无 PID1，用 harness 模拟 daemon-reload/enable/start/stop/is-active/status |
| 安装前缀 | `/opt/gm_cms_rc7`（库 `gm_cms_rc7`，运行账号 `gm_app_rc7` 仅 DML） |
| 升级基线 | 工作区 HEAD `1221eb8` 构建的 `1.0.0-M2`（schema 0007），安装于 `/opt/gm_cms_m2` |

构建/测试：`go build ./...`、`go test ./...`（17 个包 ok）均通过；前端 `npm ci && npm run build` 产出 74 文件。

---

## 2. 四项重点复验

### 2.1 完整安装链路 — PASS

1. `deploy/install.sh`：`bin/gm_cms` SHA256 `OK`；前端 74 文件；运行账号仅 `SELECT/INSERT/UPDATE/DELETE`（`GRANT USAGE` + 库级 DML），迁移账号独立 DDL；预迁移 `0009`；服务 active。
2. `POST /install/test-db`（运行账号 + SM2 密文口令）→ **HTTP 200**

```json
{"serverVersion":"11.8.9-MariaDB-0+deb13u1 from Debian","charset":"utf8mb4",
 "database":"gm_cms_rc7","privilegesOk":true,"ddlProbe":false,
 "schemaVersion":"0009","notice":"结构已是最新，仅校验连接、版本与 DML 权限，未执行 DDL"}
```

3. `POST /install/run` → **HTTP 201**，`installed=true`。
4. `POST /api/v1/auth/login` → **HTTP 200**（token 43 字节，admin）。
5. 安装后 `audit-verify`：`valid=true, checked=4`。

### 2.2 升级两种场景 — 均 PASS

| 场景 | 命令 | 结果 |
| --- | --- | --- |
| A：0700 包目录 | `upgrade.sh --package /root/rc7pkg`（`drwx------`） | `exit=0`；`已合并 2 个新增配置项`；frontend **74**；schema **0007→0009**；健康 ok |
| B：tar.gz | `upgrade.sh --package /root/gm_cms-1.0.0-RC7-linux-amd64.tar.gz`（解包到 mktemp 0700） | `exit=0`；`已合并 2 个新增配置项`；frontend **74**；schema **0007→0009**；健康 ok |

- 两个场景均无 `permission denied`，P1-1 已修复：模板改为 `$PREFIX/manifest/config/config.example.yaml`（显式 `chown gmcms:gmcms`、`chmod 0644`）。
- 回滚：`rollback.sh --to-version 1.0.0-M2` → 版本回到 `1.0.0-M2`、健康 ok、数据库保持 `0009`（不执行 migrate down）。

### 2.3 备份 → 恢复 → `audit-verify` — PASS

- `backup.sh`（迁移账号）产出 `gm_cms-backup-20261216-155308.tar.gz`，`SHA256SUMS` 校验全部 `OK`；备份点审计事件 10 条。
- 备份后新增 3 次登录 → 14 条；`restore.sh --yes` → `exit=0`，`db.sql/data.tar.gz/config.yaml/env` 校验全 `OK`，服务 active。
- 恢复后：事件数回到 **10**（备份后 4 条登录事件被清除）；`audit-verify` → `valid=true, fromSeq=1, toSeq=10`；恢复后登录 **200**。
- `data/keys` 缺失：移走目录后服务**拒绝启动**（`exit=1`）并提示从备份恢复，未静默重建密钥；恢复目录后正常启动。

### 2.4 连续两次构建 SHA256 一致 — PASS

| 制品 | 第 1 次 | 第 2 次 | 发布值（docs/artifacts-V1.0.0-RC7.sha256） |
| --- | --- | --- | --- |
| amd64 | `12e8213e790911868d616f58c997c6a575c4413d26732083e527e717bc604fb1` | 同左 | 同左 |
| arm64 | `81beeaeaa6547cf4634e79b6432ec1f3c17bdbb3401992ce4c0796be71412a5e` | 同左 | 同左 |

两次产物 `cmp` 字节一致，且与发布清单完全相同。

---

## 3. 9 个发布阻塞 PASS/FAIL

| # | 阻塞项 | 结果 | 关键证据 |
| --- | --- | --- | --- |
| 1 | 部署/安装文档 | PASS | 文档齐全；install.sh→test-db 200→run 201→登录 200；kylin-verify 任意 cwd |
| 2 | 离线包完整性与可重现构建 | PASS | 双架构 frontend 74、brand/nginx/LICENSE/MariaDB 说明齐全、sha256 OK；两次构建一致且与发布值相同 |
| 3 | 版本与 tag 一致 | PASS | annotated `v1.0.0-RC7`→`fc045e8`；代码/契约/前端/种子/UI 全为 RC7，无 RC6 残留 |
| 4 | 升级/回滚脚本与文档 | PASS | 0700 目录与 tar.gz 两场景 `exit=0`、frontend 74、schema 0009；回滚 M2 健康、DB 保持 0009；P1-1 已修 |
| 5 | 备份/恢复/keys | PASS | 备份/恢复成功、SHA256 全 OK、`audit-verify valid=true`、keys 缺失拒绝启动 |
| 6 | govulncheck | PASS | `No vulnerabilities found`；SBOM CycloneDX 1.5 / 396 组件 |
| 7 | 代理 Cookie Secure / 真实 IP | PASS | `Secure; HttpOnly; SameSite=Strict`；`sys_session.ip=203.0.113.9` |
| 8 | LICENSE/CHANGELOG/发布说明/第三方/SBOM | PASS | 6 类材料齐全且版本一致 |
| 9 | install.sh（mariadb/prefix/SHA256） | PASS | mariadb 客户端建库建号；`/opt/gm_cms_rc7` 单元与 env 路径一致；安装前 SHA256 OK；仅 DML 账号安装成功 |

**统计：9 PASS / 0 FAIL**（上一轮唯一阻塞 P1-1 已关闭）

---

## 4. 是否可发 RC7 / 转 GA

- **可发 RC7**：9 个发布阻塞全部 PASS，上一轮 P1-1（`upgrade.sh` 在 0700 目录/tar.gz 读模板 permission denied）已修复并在两种场景实测通过。
- **可转 GA**：功能、安装、升级回滚、备份恢复、审计链、权限最小化、可重现构建、漏洞扫描与发布材料均无阻塞项。

转 GA 前建议补齐以下非阻塞验证（P2，不影响 RC7 发布结论）：

1. 在真实 **systemd** 环境跑一次 install/upgrade/rollback 生命周期（本轮为 harness 模拟）。
2. 在 **arm64（麒麟 V10 SP3）实机**执行安装与升级（本轮仅静态校验 ELF + 74 文件 + 哈希）。
3. 在 **MariaDB 10.11 / 11.4** 上复跑安装与迁移（本轮为 11.8.9，版本更高）。

---

## 5. RC7 制品清单（本地重建，路径 + SHA256）

| 制品 | 路径 | SHA256 |
| --- | --- | --- |
| amd64 离线包 | `release/rc7/offline/gm_cms-1.0.0-RC7-linux-amd64.tar.gz` | `12e8213e790911868d616f58c997c6a575c4413d26732083e527e717bc604fb1` |
| arm64 离线包 | `release/rc7/offline/gm_cms-1.0.0-RC7-linux-arm64.tar.gz` | `81beeaeaa6547cf4634e79b6432ec1f3c17bdbb3401992ce4c0796be71412a5e` |

两包与 `docs/artifacts-V1.0.0-RC7.sha256` 完全一致；包内 `frontend` 74 文件，含 `manifest/brand.json`、`deploy/nginx/gm-cms.conf`、`LICENSE`、`deploy/mariadb/{README.md,init.sql}`。

---

## 6. 限制与说明

1. **systemd 为模拟**：容器无 PID1 systemd，harness 按单元 `ExecStart/WorkingDirectory/EnvironmentFile` 启动并模拟 `is-active/status`；单元路径、启动失败退出码与日志已验证，未在真实 systemd 跑完整生命周期。
2. **arm64 未实机执行**：仅校验 ELF `e_machine=0xB7`、包内 74 文件与可重现哈希。
3. **MariaDB 版本**：本轮为 11.8.9（Debian trixie 源，高于文档 10.11/11.4；MariaDB 官方仓库本轮不可达）。
4. 非麒麟环境，`kylin-verify` 操作系统项为 WARN，其余全部 PASS。
5. 本轮验证全部在 `/tmp` 与 `/opt` 临时环境完成，仓库代码与提交未变；`release/rc7/` 仅新增本报告、阻塞清单、制品哈希与离线包副本。
