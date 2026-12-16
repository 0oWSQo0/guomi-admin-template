# RC6 发布复验报告

- 版本：**V1.0.0-RC6**
- 提交：`3da76d56f458f7ffd02431639ab8c1fb3d382ae0`（用户简称 `3da76d5`）
- Tag：`v1.0.0-RC6`（annotated tag，指向上述提交）
- 复验日期：2026-12-16
- 复验结论：**不可发 RC6**——9 个发布阻塞中 8 个 PASS、1 个 FAIL（上一轮 P1-1 未修复）
- 声明：本轮**未修改任何代码**、**未 commit/push**；仅从 origin `git fetch --tags` 获取 RC6（只读），并以 `git archive` 导出到 `/tmp/rc6` 构建验证。

---

## 1. 验证环境与方法

| 项 | 值 |
| --- | --- |
| 系统 | Debian GNU/Linux 13 (trixie) 容器（非麒麟，仅功能验证） |
| 数据库 | MariaDB **11.8.9**（Debian 源；文档要求 10.11/11.4，本轮未重跑 10.11） |
| 反向代理 | nginx 1.26.3（TLS 自签，8081→9443 映射验证） |
| 工具链 | Go 1.26.12（与 `go.mod` toolchain 一致）、Node 22.23.4 / npm 10.9.9 |
| systemd | 容器无 PID1 systemd，用 harness 模拟 daemon-reload/enable/start/stop/is-active/status |
| 安装前缀 | `/opt/gm_cms_rc6`（库 `gm_cms_rc6`，运行账号 `gm_app_rc6` 仅 DML） |
| 升级基线 | 工作区 HEAD `1221eb8` 构建的 `1.0.0-M2`（schema 0007），安装于 `/opt/gm_cms_m2` |

---

## 2. 六项重点复验结果

### 2.1 完整安装链路 — PASS

1. `deploy/install.sh`（RC6 离线包）：二进制 SHA256 `OK`，前端 74 文件，运行账号仅 `SELECT/INSERT/UPDATE/DELETE`（`SHOW GRANTS` 首行为 `GRANT USAGE ON *.*`），迁移账号独立 DDL，预迁移到 `0009`，服务 active。
2. `POST /install/test-db`（运行账号 + SM2 密文口令）→ **HTTP 200**

```json
{"serverVersion":"11.8.9-MariaDB-0+deb13u1 from Debian","charset":"utf8mb4",
 "database":"gm_cms_rc6","privilegesOk":true,"schemaVersion":"0009",
 "ddlProbe":false,"notice":"结构已是最新，仅校验连接、版本与 DML 权限，未执行 DDL"}
```

3. `POST /install/run` → **HTTP 201**；`installed=true`。
4. `POST /api/v1/auth/login` → **HTTP 200**（token 43 字节，admin）。
5. 安装后 `gm_cms audit-verify`：`valid=true, checked=4`。

> 上一轮 RC5 的 D-17 缺陷（`SHOW GRANTS` 多行只取首行导致 DML 账号被误判）已确认修复：RC6 汇总全部授权行判定，最小权限账号可正常通过。

### 2.2 升级后 `$PREFIX/frontend` 为 74 个文件 — PASS

- `1.0.0-M2 → 1.0.0-RC6` 升级：`upgrade.sh` 输出「前端静态文件: 74 个」，实测 `find /opt/gm_cms_m2/frontend -type f | wc -l = 74`。
- 旧配置自动合并 2 个新增项：`server.trustedProxies`、`security.cookieSecure`。
- 迁移 `0007 → 0009`；健康检查 `status=ok`，版本 `1.0.0-RC6`。
- 回滚 `rollback.sh --to-version 1.0.0-M2`：二进制回退成功、健康 ok、数据库保持 `0009`（未执行 migrate down）。

### 2.3 备份 → 恢复 → `audit-verify` — PASS

- `backup.sh`（迁移账号）产出 `gm_cms-backup-20261216-153254.tar.gz`，内含 `db.sql`/`data.tar.gz`/`config.yaml`/env/version 与 `SHA256SUMS`（全部 `OK`）；备份点审计事件 4 条。
- 备份后新增 3 次登录（事件增至 8 条），执行 `restore.sh --yes`：SHA256SUMS `OK`、data 目录回灌、数据库回灌、服务 active。
- 恢复后：备份后新增的登录事件已清除；`audit-verify` → `valid=true`，`fromSeq=1`，`toSeq=10`。
- 观察（P2，不阻塞）：恢复后首次启动因密钥账本与备份 keystore 对齐，追加 6 条 `CRYPTO_KEY_CREATED` 事件，审计链仍 valid。
- keys 缺失：移走 `data/keys` 后服务**拒绝启动**并提示从备份恢复，未静默重建密钥。

### 2.4 nginx 静态页、`kylin-verify` 任意 cwd — PASS

- 按 `deploy/nginx/gm-cms.conf`（仅改监听端口与 root 前缀）启动 nginx：
  - `GET /` → 200（index.html，1375 字节）
  - `GET /assets/<hash>.js` → 200，`application/javascript`
  - `GET /healthz` → 200；HTTP 8081 → 301 HTTPS
  - 登录响应：`Set-Cookie: gm_session=…; Path=/; Max-Age=28799; HttpOnly; Secure; SameSite=Strict`
  - 传递 `X-Forwarded-For: 203.0.113.9` 后 `sys_session.ip=203.0.113.9`
- `kylin-verify.sh --prefix /opt/gm_cms_rc6` 从 `/tmp` 调用：`exit=0`，全部 PASS（含「审计链校验通过」「安装入口受控 HTTP 410」）。

### 2.5 连续两次构建 SHA256 一致 — PASS

| 制品 | 第 1 次 | 第 2 次 | 发布值（docs/artifacts-V1.0.0-RC6.sha256） |
| --- | --- | --- | --- |
| amd64 | `7f832b9996625e6e7e8a38e7088a0a9db500f7e29111e9be2618c67dfb5da002` | 同左 | 同左 |
| arm64 | `57e0e3a6d8c1a16ae30b620fe309dbcb57fe8b5f6f973409cd497d7802e3bfdc` | 同左 | 同左 |

两次构建产物 `cmp` 字节一致；与发布清单完全一致。

### 2.6 上一轮 P1-1（`upgrade.sh` 在 0700 目录读不到配置）— **FAIL（未修复）**

RC6 `deploy/upgrade.sh` 仍以运行账号读取**包内**模板：

```bash
runuser -u gmcms -- "$PREFIX/bin/gm_cms" config-migrate \
    --path "$CONFIG" --template "$SRC/manifest/config/config.example.yaml"
```

实测两种文档用法均失败：

1. `--package /root/rc6pkg`（root 0700 目录）
   `open /root/rc6pkg/manifest/config/config.example.yaml: permission denied`
2. `--package /root/gm_cms-1.0.0-RC6-linux-amd64.tar.gz`（解包到 `mktemp -d` 的 0700 目录）
   `open /tmp/tmp.XXXX/gm_cms-1.0.0-RC6-linux-amd64/manifest/config/config.example.yaml: permission denied`

两者随后均触发「配置合并失败，恢复原配置并回退二进制」→ `exit=1`，升级失败。注意脚本第 78 行其实已把模板复制到 `$PREFIX/manifest/config/config.example.yaml`，`config-migrate` 却仍指向 `$SRC`，属一行路径选择的遗留缺陷。文档 `docs/upgrade-rollback.md` 的首选用法正是 tar.gz，因此**文档主路径 100% 失败**。

---

## 3. 9 个发布阻塞 PASS/FAIL

| # | 阻塞项 | 结果 | 关键证据 |
| --- | --- | --- | --- |
| 1 | 部署/安装文档 | PASS | 文档齐全；install.sh→test-db 200→run 201→登录 200；kylin-verify 任意 cwd |
| 2 | 离线包完整性与可重现构建 | PASS | 双架构 frontend 74、brand.json/nginx/LICENSE/MariaDB 说明齐全、sha256 OK；两次构建一致且与发布值相同 |
| 3 | 版本与 tag 一致 | PASS | annotated tag `v1.0.0-RC6`→`3da76d5`；代码/契约/前端/种子/UI 均 `1.0.0-RC6`，无 RC5 残留 |
| 4 | 升级/回滚脚本与文档 | **FAIL** | 正常包目录升级与回滚均 PASS，但 **P1-1 未修复**：0700 目录与 tar.gz 升级 permission denied |
| 5 | 备份/恢复/keys | PASS | 备份/恢复成功，SHA256 校验通过，`audit-verify valid=true`，keys 缺失拒绝启动 |
| 6 | govulncheck | PASS | `No vulnerabilities found`；SBOM CycloneDX 1.5 / 396 组件 |
| 7 | 代理 Cookie Secure / 真实 IP | PASS | `Secure; HttpOnly; SameSite=Strict`；`sys_session.ip=203.0.113.9` |
| 8 | LICENSE/CHANGELOG/发布说明/第三方/SBOM | PASS | 6 类材料齐全且版本一致 |
| 9 | install.sh（mariadb 客户端/prefix/SHA256） | PASS | 用 mariadb 客户端建库建号；`--prefix /opt/gm_cms_rc6` 单元与 env 路径一致；安装前 SHA256 OK；仅 DML 账号安装成功 |

**统计：8 PASS / 1 FAIL（阻塞项 4，严重级别 P1）**

---

## 4. 是否可发 RC6

**不可以发 RC6。** 唯一但确定性的阻塞是 P1-1：

- `deploy/upgrade.sh` 的 `config-migrate --template` 使用了 `$SRC`（升级包内模板），而运行账号 `gmcms` 对 `mktemp` 目录（0700）或 0700 包目录无读权限。
- 影响面：文档首选的 `--package <tar.gz>` 升级路径 + 任何放在 0700 目录的升级包，全部失败；失败时虽能自动回退二进制，但升级功能不可用。
- 修复建议（仅建议，本轮未改代码）：把 `--template` 改为已复制到 `$PREFIX/manifest/config/config.example.yaml` 的路径（或先 `install -m0644` 到 `$PREFIX` 再引用），并在 0700 目录/tar.gz 两种用法上补充回归用例。

其余 8 项（含上一轮 D-17 安装阻塞）均已验证通过；P1-1 修复并重新出包后，预计可发。

---

## 5. RC6 制品清单（本地重建，路径 + SHA256）

| 制品 | 路径 | SHA256 |
| --- | --- | --- |
| amd64 离线包 | `release/rc6/offline/gm_cms-1.0.0-RC6-linux-amd64.tar.gz` | `7f832b9996625e6e7e8a38e7088a0a9db500f7e29111e9be2618c67dfb5da002` |
| arm64 离线包 | `release/rc6/offline/gm_cms-1.0.0-RC6-linux-arm64.tar.gz` | `57e0e3a6d8c1a16ae30b620fe309dbcb57fe8b5f6f973409cd497d7802e3bfdc` |

两包与 `docs/artifacts-V1.0.0-RC6.sha256` 完全一致；包内 `frontend` 74 文件，含 `manifest/brand.json`、`deploy/nginx/gm-cms.conf`、`LICENSE`、`deploy/mariadb/{README.md,init.sql}`。

---

## 6. 限制与说明

1. **systemd 为模拟**：容器无 PID1 systemd，使用 harness 执行单元 `ExecStart/WorkingDirectory/EnvironmentFile` 并模拟 `is-active/status`；单元路径、启动失败退出码与日志均已验证，但未在真实 systemd 上跑生命周期。
2. **arm64 未实机执行**：仅校验 ELF `e_machine=0xB7`、包内 74 文件与可重现哈希。
3. **MariaDB 版本**：本轮为 11.8.9（Debian trixie 源，高于文档 10.11/11.4；MariaDB 官方仓库本轮不可达），未重跑 10.11。
4. 非麒麟环境，`kylin-verify` 的操作系统项为 WARN，其余项 PASS。
5. 本轮所有验证均在 `/tmp` 与 `/opt` 的临时环境完成，未改动仓库代码与提交；`release/rc6/` 下仅新增本报告、阻塞清单、制品哈希与离线包副本。
