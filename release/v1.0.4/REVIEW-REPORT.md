# V1.0.4 独立复核报告

- 验证日期：2026-12-17
- 提交：`e2b5da2f233ac34e53420e6164e64706c8b205ec`（`release: V1.0.4（install.sh 无 systemd 可安装、数据库客户端自动发现）`）
- Tag：`v1.0.4`（annotated `548c98cf40b2beacd9d01fd057411eacbf6cbe08`）→ `e2b5da2`
- 基线：`v1.0.3` = `1e87c04`
- 结论：**可交付**（唯一复核限制：完整包整体哈希未能用真实 MariaDB 介质重建，见第 4.2 节）
- 声明：**未修改任何代码、未 commit、未 push**；仅 `git fetch`（只读）、`git archive` 导出与本地构建。

---

## 1. tag / 版本 / 三个包名与两份清单一致 — PASS

| 维度 | 值 | 一致 |
| --- | --- | --- |
| `origin/main` HEAD | `e2b5da2f233ac34e53420e6164e64706c8b205ec` | 基准 |
| tag `v1.0.4` | annotated `548c98cf…` → `e2b5da2` | ✔ |
| 后端 | `const Version = "1.0.4"`；`gm_cms 1.0.4 (schema 0009)` | ✔ |
| 契约 | `info.version: 1.0.4`、`title: …API（V1.0.4）`、`CONTRACT_VERSION = "1.0.4"`（schema 181 / paths 128 / operations 169 不变） | ✔ |
| 前端 | `package.json` 1.0.4；`Nav.tsx`/`Login.tsx` 显示 V1.0.4；mock 1.0.4 | ✔ |
| 系统/镜像/配置 | `seed.go` `system.version=1.0.4`；systemd `Description=…V1.0.4`；`Dockerfile.prod ARG VERSION=1.0.4`；`config.yaml` 注释 V1.0.4 | ✔ |
| 三个包名 | `gm_cms-1.0.4-linux-amd64.tar.gz`、`gm_cms-1.0.4-linux-arm64.tar.gz`（`docs/artifacts-V1.0.4.sha256`）；`gm_cms-1.0.4-linux-amd64-full.tar.gz`（`docs/artifacts-V1.0.4-full.sha256`，仅 amd64） | ✔ |
| 发布材料 | `release-notes-V1.0.4.md`、`sbom-V1.0.4.json`、`vulnerability-assessment-V1.0.4.md`、`CHANGELOG.md` 首条 V1.0.4 | ✔ |

---

## 2. `git diff v1.0.3..v1.0.4` 范围（37 个文件）— PASS（无业务代码改动）

| 类别 | 文件 | 说明 |
| --- | --- | --- |
| **安装脚本** | `backend/deploy/install.sh`（+106/−16） | ① systemd 可选：`/run/systemd/system` 不存在时跳过 unit 安装与服务启动，安装仍 exit 0 并打印手工启动命令；② 新增 `discover_db_client`（`--db-client` → PATH 中 mariadb/mysql → `/opt/mysql/bin`、`/usr/local/mysql/bin`、`/opt/mariadb*/bin` 等 bintar 布局）；③ 新增 `--db-socket`（透传 `-S`）；④ 完成提示改为"经 nginx 访问 /install，8080 为纯 API" |
| 文档 | `CHANGELOG.md`、`README.md`、`docs/{deployment,container,backup-restore,reproducible-build,third-party-notices,upgrade-rollback,contract}.md`、`backend/docs/dependency-admission.md`、`backend/deploy/mariadb/README.md`（+20/−6，新增客户端探测与 socket 说明） | 文档 |
| 发布材料 | `docs/artifacts-V1.0.4{,-full}.sha256`、`release-notes-V1.0.4.md`、`sbom-V1.0.4.json`、`vulnerability-assessment-V1.0.4.md` | 发布物 |
| 版本号 | `app/env.go` 1 行、`seed/seed.go` 1 行、`openapi.yaml` 3 行、`Dockerfile.prod`/`gm_cms.service`/`backup.sh`/`restore.sh`/`rollback.sh`/`upgrade.sh`/`nginx`/`build-offline.sh` 注释各 1–2 行、`config.yaml` 1 行、`package.json`/`package-lock.json`、`Nav.tsx`、`Login.tsx`、`mock/data.ts`、`vite-plugin.ts`、`contract.generated.ts`（版本+契约哈希 2 行）、`types.ts`（4 行注释） | 纯字符串 |

**未改动**：`backend/internal/{controller,dao,logic,router,model,pkg(除 seed)}`、`backend/migrations`、`frontend/src` 业务逻辑（仅版本显示/注释）；契约仅 3 行版本串，schema/paths/operations 与 V1.0.3 完全相同。

---

## 3. 完整包独立复跑安装脚本（不改 PATH、无 systemd）— PASS

### 3.1 运行条件

- 包：`gm_cms-1.0.4-linux-amd64-full.tar.gz`（本地按**同一 commit** 重建，见 4.2 关于介质与哈希的说明），解包后 `sha256sum -c SHA256SUMS` 与 `deploy/mariadb/SHA256SUMS` 均 OK。
- 环境：容器内 **无 `/run/systemd/system`**（脚本据此判定无 systemd）；**未修改 PATH**（`/app/bin:/home/trae/.local/bin:...:/usr/local/bin:/usr/bin:/bin:...`），未注入任何 systemd stub；`systemctl` 虽存在于 `/usr/bin`，但脚本全程未调用。
- 命令：`sudo ./deploy/install.sh --prefix /opt/gm_cms_v104 --db-name gm_cms_v104 --db-user gm_app_v104 --db-pass 'Gm#V104App2026'`

### 3.2 结果

| 检查 | 结果 |
| --- | --- |
| 退出码 | **0** |
| 二进制校验 | `bin/gm_cms: OK` |
| 数据库客户端自动发现 | `客户端: /usr/bin/mariadb`（来自 PATH，未额外配置） |
| 建库建号与迁移 | 运行账号仅 DML、迁移账号独立 DDL；`迁移完成，当前版本 0009` |
| 前端 | `前端静态文件: 74 个，目录条目 76 个` |
| systemd 单元 | **未写入** `/etc/systemd/system/gm_cms.service`（符合无 systemd 分支） |
| 服务未自动启动 | 安装后 `127.0.0.1:8080` 无监听（`000`） |
| 手工启动提示 | 打印"未检测到 systemd（/run/systemd/system 不存在）…安装视为成功"及 4 步指引，含可复制的 `sudo bash -c 'set -a; . /etc/gm_cms.env; set +a; cd /opt/gm_cms_v104; exec runuser -u gmcms -- ./bin/gm_cms serve -c …'` |
| 安装地址提示 | 已改为"经 nginx 访问 https://<域名>/install；后端 :8080 为纯 API，直连 /install 返回 404" |

### 3.3 按打印命令手工启动 + 功能链路

| 步骤 | 结果 |
| --- | --- |
| 按提示命令启动（`runuser -u gmcms`，非 root 运行） | 成功；`/healthz` **200** `{"status":"ok","installed":false,"version":"1.0.4"}` |
| `POST /install/token/verify` | 200 `{"valid":true}` |
| `POST /install/test-db` | 200，`11.8.9-MariaDB`、`utf8mb4`、`privilegesOk=true`、`ddlProbe=false`、`schemaVersion=0009` |
| `POST /install/run` | **201**，`installId=61e2c0c4be6586f11e64244840ef36cd`，`version=1.0.4` |
| `POST /api/v1/auth/login`（SM2 密文） | 200，返回令牌，`mustChangePassword=true` |
| `gm_cms audit-verify` | `valid=true, checked=4, headChecked=true, externalAnchorChecked=true` |
| `GET /install/status`（安装后） | 200，`installed=true, version=1.0.4, tokenRequired=false` |

---

## 4. 包内容与哈希

### 4.1 精简包 — PASS（哈希与清单完全一致、可复现）

| 包 | 两次构建 | `docs/artifacts-V1.0.4.sha256` |
| --- | --- | --- |
| `gm_cms-1.0.4-linux-amd64.tar.gz` | `be1cb7af…`（两次相同） | `be1cb7aff25ae705be50be001e492aa0cd1179b6b76842df53411caf0ba6c976` ✔ |
| `gm_cms-1.0.4-linux-arm64.tar.gz` | `84f8fdde…`（两次相同） | `84f8fdde13d2b1c435e63b4c5ee1d5824a5bfd6bb7f0c595dfec26a160469737` ✔ |

内容：`frontend` **74** 文件；`deploy/mariadb/` 仅 `README.md` + `init.sql`（不含介质）；包根 `SHA256SUMS` 校验 OK。

### 4.2 完整包（amd64）— 结构 PASS；整体哈希未能用真实介质重建

| 项 | 结果 |
| --- | --- |
| 发布值 | `da1543aa7820a0b9c775f239ca3875627ef04b5f3ab214d87820d2f1fd68fe6a` |
| 本地（占位介质）重建 | `2a2938c8…` —— 与发布值不同，**属预期**（介质内容不同） |
| 原因 | 本沙箱到 `archive.mariadb.org` 实测约 **21 KB/s**（90 秒 1.88 MB），单包 x86_64 bintar 为 359,741,460 B，两个 bintar 约需 10 小时，无法在本次复核窗口内完成 |
| 包结构 | `frontend` **74** 文件；含 2 个 MariaDB 介质（11.4.14 / 10.11.20 `linux-systemd-x86_64.tar.gz`）；包根 `SHA256SUMS` 与 `deploy/mariadb/SHA256SUMS` 校验 OK |
| 非介质内容 | 由同一 commit、同一 `build-offline.sh` 产出，与精简包内容一致（仅多介质与介质清单） |
| 安装脚本一致性 | install.sh 与本 commit 源码逐字节一致（`cmp` 通过），故第 3 节的安装验证对发布包同样成立 |

> 与 V1.0.3 相同的限制：完整包哈希需在可获取 MariaDB 介质的构建机上复现；本轮已通过"同 commit 重建 + 包内校验 + 脚本逐字节一致"证明安装行为，但整体 SHA256 未获第二次独立核对。

---

## 5. 结论：**可交付**

1. tag `v1.0.4`、代码/契约/前端/种子/镜像/包名/发布材料全部为 1.0.4；三个包（slim amd64/arm64 + amd64 full）与两份 artifacts 清单严格对应。
2. 相对 V1.0.3 仅 `install.sh`、文档与版本号变更，**无业务代码、路由或契约语义改动**（181 schema / 128 paths / 169 operations 不变）。
3. 完整包 `install.sh` 在**不改 PATH、无 systemd** 环境下 **exit 0**，正确跳过 unit 安装与服务启动，并打印可用的手工启动命令；按该命令启动后 `test-db 200（privilegesOk=true, ddlProbe=false, 0009）→ run 201 → 登录 200 → audit-verify valid=true` 全链路通过。
4. 精简包两架构 SHA256 与清单逐字节一致且两次构建可复现；精简/完整包 `frontend` 均 74 文件，完整包含 MariaDB 介质，包内两层 SHA256 校验通过。
5. 附条件：完整包整体 SHA256（`da1543aa…`）因介质下载受限未独立复现，建议在可访问介质的构建机/CI 上补一次。

---

## 6. 验证环境

| 项 | 值 |
| --- | --- |
| 系统 | Debian GNU/Linux 13 (trixie) 容器；**无 `/run/systemd/system`** |
| 数据库 | MariaDB **11.8.9**（本机 socket `/run/mysqld/mysqld.sock`） |
| 工具链 | Go 1.26.12（`GOPROXY=proxy.golang.org`）、Node 22.23.4 / npm 10.9.9 |
| 安装前缀 | `/opt/gm_cms_v104`（库 `gm_cms_v104`，运行账号 `gm_app_v104` 仅 DML） |
| 启动方式 | 按 install.sh 打印的手工命令 `runuser -u gmcms -- ./bin/gm_cms serve` |
| 构建产物 | `/tmp/v104-slim1`、`/tmp/v104-slim2`、`/tmp/v104-full`（占位介质） |
