# V1.0.3 签收报告（轻量）

- 验证日期：2026-12-17
- 提交：`1e87c04df1ee0dbf5b9e13119b798f1422710c1e`（`release: V1.0.3（前端依赖审计门禁、精简/完整离线包双形态、版本统一）`）
- Tag：`v1.0.3`（annotated `16670178ac033b2c91dfbbd0e602be3802975ccb`）→ `1e87c04`
- 基线：`v1.0.2` = `b483423b39e2bea5041ef75448ccbe7a2c9e871e`
- 结论：**可交付（附 1 项复核限制：完整包哈希依赖 MariaDB 真实介质，本沙箱无法获取，见第 4.2 与第 5 节）**
- 声明：**未修改任何代码、未 commit、未 push**；仅 `git fetch`（只读）、`git archive` 导出与本地构建。

---

## 1. tag / 版本 / 四种包名一致 — PASS

| 维度 | 值 | 一致 |
| --- | --- | --- |
| `origin/main` HEAD | `1e87c04df1ee0dbf5b9e13119b798f1422710c1e` | 基准 |
| tag `v1.0.3` | annotated `16670178…` → `1e87c04` | ✔ |
| 后端 | `const Version = "1.0.3"`；构建二进制 `gm_cms 1.0.3 (schema 0009)` | ✔ |
| 契约 | `info.version: 1.0.3`、`title: …API（V1.0.3）`、`CONTRACT_VERSION = "1.0.3"` | ✔ |
| 前端 | `package.json` / `package-lock.json` 1.0.3；`Nav.tsx`、`Login.tsx` 显示 `V1.0.3`；mock `data.ts` 1.0.3 | ✔ |
| 种子 / 系统 | `seed.go` `system.version = "1.0.3"`；systemd `Description=…V1.0.3`；`Dockerfile.prod ARG VERSION=1.0.3`；`manifest/config/config.yaml` 注释 V1.0.3 | ✔ |
| 精简包名 | `gm_cms-1.0.3-linux-amd64.tar.gz`、`gm_cms-1.0.3-linux-arm64.tar.gz` | ✔ |
| 完整包名 | `gm_cms-1.0.3-linux-amd64-full.tar.gz`、`gm_cms-1.0.3-linux-arm64-full.tar.gz` | ✔ |
| 发布清单 | `docs/artifacts-V1.0.3.sha256`（精简 2 行）、`docs/artifacts-V1.0.3-full.sha256`（完整 2 行），文件名与包名一一对应；另回填 `docs/artifacts-V1.0.2-full.sha256` | ✔ |
| 包内材料 | `release-notes-V1.0.3.md`、`sbom-V1.0.3.json`、`vulnerability-assessment-V1.0.3.md`、`docs/contract.md`、`CHANGELOG.md` 首条 `V1.0.3（2026-12-17）` | ✔ |
| 脚本/构建器 | `build-offline.sh` 头注释 V1.0.3、新增 `PKG_SUFFIX`；`backup/restore/rollback/upgrade/gm_cms.service/nginx` 仅版本注释 | ✔ |

---

## 2. `git diff v1.0.2..v1.0.3` 变更分类 — PASS（无业务逻辑/路由/契约语义变更）

35 个文件。逐类核对：

| 类别 | 文件（数量） | 核对结果 |
| --- | --- | --- |
| 文档 | `README.md`、`CHANGELOG.md`、`docs/{deployment,container,backup-restore,reproducible-build,third-party-notices,upgrade-rollback,contract}.md`、`backend/docs/dependency-admission.md`、`backend/deploy/mariadb/README.md`、`docs/release-notes-V1.0.2.md`（15） | 文档/说明性修改 |
| 发布材料（新增） | `docs/release-notes-V1.0.3.md`、`docs/sbom-V1.0.3.json`、`docs/vulnerability-assessment-V1.0.3.md`、`docs/artifacts-V1.0.3.sha256`、`docs/artifacts-V1.0.3-full.sha256`、`docs/artifacts-V1.0.2-full.sha256`、`backend/deploy/mariadb/SHA256SUMS`（7） | 发布物 |
| 构建/部署脚本 | `backend/deploy/build-offline.sh`（`PKG_SUFFIX`、arm64 RPM 介质、`media=(*.tar.gz *.tar)`）；`Dockerfile.prod`、`backup.sh`、`restore.sh`、`rollback.sh`、`upgrade.sh`、`gm_cms.service`、`nginx/gm-cms.conf`、`manifest/config/config.yaml`（仅版本注释，各 1–4 行） | 打包能力 + 版本串，**无运行逻辑变更** |
| 前端 package scripts | `frontend/package.json`、`package-lock.json` | 新增 `audit` / `audit:ci` / `audit:prod` 三个脚本；lock 仅根版本 2 行 |
| 版本号 | `backend/internal/app/env.go`（1 行）、`backend/internal/pkg/seed/seed.go`（1 行）、`frontend/src/components/layout/Nav.tsx`、`frontend/src/pages/Login.tsx`、`frontend/mock/data.ts`、`frontend/mock/vite-plugin.ts` | 纯字符串 |
| 契约与生成物 | `backend/contracts/openapi.yaml`（仅 3 行：描述/title/version）、`contract.generated.ts`（版本+契约哈希）、`types.ts`（注释版本） | **schema 181 / paths 128 / operations 169 与 V1.0.2 完全相同**，`x-reserved` 仍为 10 个 |

**无业务逻辑、无路由、无契约语义变更**：`backend/internal/{controller,dao,logic,router,model}`、`backend/migrations`、`frontend/src`（除版本串/注释）均无改动；`.go` 变更仅 2 行版本常量。

---

## 3. `npm run audit:ci` 与门禁有效性 — PASS

| 检查 | 结果 |
| --- | --- |
| `npm ci`（V1.0.3 导出树） | exit 0 |
| `npm run audit:ci` | **exit 0**，`found 0 vulnerabilities`（prod + dev 全量，`--audit-level=high`） |
| 门禁阻断验证 | 在临时工程中安装 `lodash@4.17.15`（已知 high 级原型污染 `GHSA-xxjr-mmjv-4gpg`），执行同一条脚本命令：**exit 1**，输出 `1 high severity vulnerability` → 门禁在 high 级存在时确实阻断 |
| 脚本语义 | `audit:ci = npm audit --audit-level=high`（覆盖 prod + dev）；`audit:prod = --omit=dev`；默认 registry 为 `registry.npmjs.org`，`AUDIT_REGISTRY` 可覆盖（与文档一致） |
| 文档/发布说明一致性 | CHANGELOG、`release-notes-V1.0.3.md` §1.1、`vulnerability-assessment-V1.0.3.md`、`reproducible-build.md`、README 均描述同一门禁口径 |

---

## 4. 四种包 SHA256 与 artifacts 清单 — 2 项完全一致 / 2 项受介质限制（见 4.2）

### 4.1 精简包（可完整复核）— PASS

| 包 | 本次构建（两次）| `docs/artifacts-V1.0.3.sha256` | 结论 |
| --- | --- | --- | --- |
| `gm_cms-1.0.3-linux-amd64.tar.gz` | `00f94ac000ade87aabcd135af77837631af45c1d9967446d7a4cc58cd8ac04ca` | 同值 | **一致** |
| `gm_cms-1.0.3-linux-arm64.tar.gz` | `832570aafb5b82cde93545e5c72bfc0129ac923aeb104b095f4ab5aab810ea52` | 同值 | **一致** |

包内容：`frontend` **74** 文件；`deploy/mariadb/` 仅 `README.md` + `init.sql`（**不含**数据库介质，符合精简包定义）；包根 `SHA256SUMS` 校验通过；二进制 `gm_cms 1.0.3 (schema 0009)`。

### 4.2 完整包（结构与机制已复核；哈希未能独立复现）

| 包 | 发布值 | 本次结果 |
| --- | --- | --- |
| `gm_cms-1.0.3-linux-amd64-full.tar.gz` | `69b4bfd9053df13a67d67e20a62d230983e386c90597d5adfc70a809c9299d14` | 未能复现（缺真实介质） |
| `gm_cms-1.0.3-linux-arm64-full.tar.gz` | `cc4382e592693e522b2a3e0700dd06298a61720de0cbcec7a8b9a3a85fd80294` | 未能复现（缺真实介质） |

**原因（环境限制，非缺陷）**：本沙箱到 `archive.mariadb.org` 的实测下载速率约 **27 KB/s**（20 秒仅 0.5 MB），单包 x86_64 bintar 为 360 MB，两个 bintar 约需数小时；arm64 使用的 `mariadb-<ver>-rhel-8-aarch64-rpms.tar` 在 MariaDB 官方 REST API 与 archive 目录中均未提供可取地址，无法下载。因此无法用真实介质重跑完整包。

**已完成的替代验证（结构与介质溯源）**：

| 检查 | 结果 |
| --- | --- |
| 完整包构建机制 | `MARIADB_DIR=… PKG_SUFFIX=-full` 能正确产出 `…-full.tar.gz`，arm64 收集 `*.tar`（RPM 集合）与 `*.tar.gz`，`deploy/mariadb/SHA256SUMS` 随介质生成 |
| 完整包含 4 个介质 | amd64-full 含 `mariadb-11.4.14-linux-systemd-x86_64.tar.gz`、`mariadb-10.11.20-linux-systemd-x86_64.tar.gz`；arm64-full 含 `mariadb-11.4.14-rhel-8-aarch64-rpms.tar`、`mariadb-10.11.20-rhel-8-aarch64-rpms.tar` —— **合计 4 个官方介质**，与 `deploy/mariadb/README.md` 表格一致 |
| 包内校验 | 两包 `sha256sum -c SHA256SUMS`（包根）通过；`deploy/mariadb/SHA256SUMS` 校验通过；`frontend` 均 74 文件 |
| 介质 SHA256 溯源 | `mariadb-11.4.14-linux-systemd-x86_64.tar.gz` = `6fa13ea1…`、`mariadb-10.11.20-linux-systemd-x86_64.tar.gz` = `3e28539f…`，与 **MariaDB 官方 REST API** 的 `sha256sum` **完全一致**；arm64 两项（`493c1c24…`、`3362753c…`）官方未发布校验值，按 README 声明为本地登记值 |
| 完整包可复现性 | 相同输入（占位介质）两次构建 **逐字节一致**（`cmp` 通过），说明打包流程本身确定性良好 |

> 说明：占位介质构建出的完整包哈希（amd64 `93cf9b52…`、arm64 `06493569…`）与发布值不同，**属预期**（介质内容不同），仅用于验证打包机制与可复现性，不作为交付判据。

---

## 5. 两次构建可复现 — PASS

| 形态 | amd64 | arm64 | `cmp` 两次结果 |
| --- | --- | --- | --- |
| 精简包 | `00f94ac0…` | `832570aa…` | IDENTICAL |
| 完整包（同输入介质） | `93cf9b52…` | `06493569…` | IDENTICAL |

构建使用 `tar --sort=name --mtime=@0 --owner=0 --group=0 --numeric-owner`（V1.0.2 起固定元数据），`-trimpath -buildvcs=false` 编译；两次构建在独立输出目录完成。

---

## 6. 结论：可交付

1. `v1.0.3` tag、代码/契约/前端/种子/包名/发布材料均为 **1.0.3**，四种包名与两份 artifacts 清单严格对应。
2. 变更仅限文档、构建/部署脚本、前端 `package.json` scripts 与版本号；**无业务逻辑、路由或契约语义变更**（181 schema / 128 paths / 169 operations 不变）。
3. `npm run audit:ci` **exit 0（0 漏洞）**，且在注入 high 级漏洞时**正确非 0 阻断**，门禁有效。
4. 精简包两架构 SHA256 与发布清单**逐字节一致**、`frontend` 74 文件；完整包结构、4 个 MariaDB 介质、包内 SHA256SUMS、`frontend` 74 文件均验证通过；**完整包整体哈希未能在本沙箱独立复现**（介质下载不可行，详见 4.2），已通过官方 API 校验 x86_64 介质哈希与发布登记的 `deploy/mariadb/SHA256SUMS` 一致来间接佐证。
5. 精简/完整两种形态两次构建均逐字节可复现。

**建议（不阻塞交付）**

- 在可访问 MariaDB 介质的构建机/CI 上补跑一次完整包构建，使 `artifacts-V1.0.3-full.sha256` 两行获得第二次独立复现（本轮仅完成结构、介质溯源与流程可复现性验证）。
- `docs/reproducible-build.md` 可补充完整包复现所需的介质获取方式与校验步骤（当前 `deploy/mariadb/README.md` 已覆盖，两处可互相引用）。

---

## 7. 验证环境

| 项 | 值 |
| --- | --- |
| 系统 | Debian GNU/Linux 13 (trixie) 容器 |
| 工具链 | Go 1.26.12（`GOPROXY=https://proxy.golang.org`）、Node 22.23.4 / npm 10.9.9 |
| 前端构建 | `npm ci --no-audit` + `npm run build` → `dist` **74** 文件 |
| 后端构建 | `build-offline.sh`（`-trimpath -buildvcs=false`，amd64 + arm64） |
| 网络限制 | `archive.mariadb.org` 约 27 KB/s；arm64 RPM 介质无公开直链 |
| 构建输出 | `/tmp/v103-lite1`、`/tmp/v103-lite2`、`/tmp/v103-full1`、`/tmp/v103-full2` |
