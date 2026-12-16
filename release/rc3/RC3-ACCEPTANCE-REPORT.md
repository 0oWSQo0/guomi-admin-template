# V1.0.0-RC3 发布阻塞复验报告

| 项目 | 内容 |
| --- | --- |
| 验收对象 | tag `v1.0.0-RC3`（annotated）→ commit `0552a3d` |
| 复验方式 | 从 tag `git archive` 导出源码构建，不动工作区代码、不提交、不推送 |
| 环境 | Debian 13；MariaDB 11.4.14；Go 1.26.12（go.mod toolchain 自动获取）；Node 22；nginx 1.26.3；systemd 以 harness 模拟（容器 PID1=tini） |
| 结论 | **不可发 RC**：9 个阻塞中 4 个 FAIL（文档、升级、备份恢复、安装），另有 5 个新发现的部署阻塞 |
| 明细清单 | `release/rc3/rc3-blocker-recheck.csv`（39 个子检查） |

## 1. 结论

**不可发 RC（FAIL）**。RC3 修好了离线包前端 74 文件、版本统一、govulncheck、代理真实 IP 与 keys 拒绝启动等上一轮问题，但按发布文档执行仍无法完成一次干净的安装、升级和备份恢复。

| 结果 | 数量 |
| --- | ---: |
| PASS | 27 |
| FAIL | 10 |
| PARTIAL | 2 |
| 合计 | 39 |

核心阻断链：**install.sh 最小权限 → 安装向导迁移无 DDL → 安装失败**；即便绕过安装，**备份脚本缺 EVENT、恢复脚本缺 DDL**；**升级脚本不复制 RC3 包布局的前端**且旧配置触发非法 CIDR。

## 2. 九个发布阻塞复验

| # | 阻塞主题 | 结果 | 最关键证据 |
| --- | --- | --- | --- |
| 1 | 部署/安装文档 | **FAIL** | 文档齐全，但按文档安装返回 500；nginx 静态页 403；kylin-verify 审计校验仍因 cwd 失败 |
| 2 | 离线包完整性 | **PASS** | 两个架构均含 74 个前端文件及 brand.json/nginx/LICENSE/MariaDB 说明；包内 SHA256 校验通过 |
| 3 | 版本与 tag 一致 | **PASS（有限定）** | tag/树内后端、前端、UI、OpenAPI、unit、文档均为 1.0.0-RC3；但工作区 HEAD=12b9ac0/M2，重建包哈希与 docs/artifacts 不同 |
| 4 | 升级/回滚脚本与文档 | **FAIL** | 旧配置升级报 `server.trustedProxies 非法 CIDR`；补配置后升级成功但 `$PREFIX/frontend` 为 0 文件；二进制回滚 PASS |
| 5 | 备份/恢复与 keys 缺失 | **FAIL** | 备份 `show events: Access denied`；恢复 `ERROR 1044 CREATE DATABASE`；keys 整目录缺失拒绝启动 PASS |
| 6 | govulncheck | **PASS** | `No vulnerabilities found`（govulncheck v1.11.0，Go 1.26.12） |
| 7 | Cookie Secure / GM_TRUST_PROXY / 真实 IP | **PASS** | `Secure; HttpOnly; SameSite=Strict`；`GM_TRUST_PROXY=true` 生效；会话 IP=203.0.113.9 |
| 8 | LICENSE/CHANGELOG/发布说明/第三方/SBOM | **PASS** | 均在 tag 与离线包内；Apache-2.0、RC3 SBOM 396 组件；tag/制品未签名 |
| 9 | install.sh 的 mariadb/prefix/SHA256 | **FAIL** | 三个子项均 PASS，但默认最小权限导致安装向导 500，端到端安装不可用 |

### 2.1 部署/安装文档

| 原检查项 | 子检查 | 证据 | 结果 |
| --- | --- | --- | --- |
| DOC-02 | 文档存在性 | docs/deployment.md 等 5 份部署/升级/备份文档齐全 | **PASS** |
| DOC-02 | 按文档安装可完成 | install.sh 完成后向导返回 500 INSTALL_MIGRATION_FAILED（运行账号仅 DML，向导迁移无 DDL） | **FAIL** |
| DOC-02 | 文档 nginx 步骤可用 | 按文档配置 nginx 后访问 / 返回 403（prefix 0750 gmcms，nginx 用户不可穿越） | **FAIL** |
| DOC-02 | 文档验收命令可用 | kylin-verify.sh 从包目录执行 audit-verify 因配置相对路径失败（仍无 cd PREFIX）  | **FAIL** |

### 2.2 离线包完整性

| 原检查项 | 子检查 | 证据 | 结果 |
| --- | --- | --- | --- |
| PKG-05 | 前端入包 | amd64/arm64 包内 frontend/ 均为 74 个文件 | **PASS** |
| PKG-05 | 品牌/许可证/nginx 入包 | manifest/brand.json、LICENSE、deploy/nginx/gm-cms.conf 均存在 | **PASS** |
| PKG-05 | MariaDB 介质说明 | deploy/mariadb/README.md + init.sql；未提供介质时明确警告并说明获取方式 | **PASS** |
| PKG-05 | 包内校验 | sha256sum -c SHA256SUMS 两个 tar.gz 均 OK | **PASS** |
| PKG-05 | 升级可消费前端布局 | upgrade.sh 仅识别 frontend/dist，RC3 包布局为 frontend/，升级后前端 0 文件 | **FAIL** |
| PKG-04 | PREFIX/frontend 文件数 | install.sh 输出 74，find 复核 74 | **PASS** |
| UI-01 | nginx 托管登录 | 修组后 / 200，SM2 登录 200，me 200 | **PASS** |

### 2.3 版本与 tag 一致

| 原检查项 | 子检查 | 证据 | 结果 |
| --- | --- | --- | --- |
| VER-02 | 版本一致性 | 后端/前端/UI/OpenAPI/unit/文档均为 1.0.0-RC3 | **PASS** |
| VER-04 | tag 与提交 | v1.0.0-RC3 为 annotated tag，指向 0552a3d | **PASS** |
| VER-04 | 工作区 HEAD 溯源 | 当前分支 HEAD=12b9ac0 且 app.Version=1.0.0-M2，不在 tag 上 | **PARTIAL** |
| PKG-07 | 重建包哈希 | 重建包 52d7…/16ae… 与 docs/artifacts 4c33…/f6b5… 不一致 | **PARTIAL** |

### 2.4 升级/回滚脚本与文档

| 原检查项 | 子检查 | 证据 | 结果 |
| --- | --- | --- | --- |
| UPG-02 | 脚本与文档 | upgrade.sh/rollback.sh/docs/upgrade-rollback.md 齐全 | **PASS** |
| UPG-02 | 从旧配置升级 | M2 配置升级失败：server.trustedProxies 非法 CIDR（127.0.0.1/32 与 ::1/128 被当成单个字符串） | **FAIL** |
| UPG-02 | 升级前端更新 | 补 trustedProxies 后升级成功，但 $PREFIX/frontend=0 文件 | **FAIL** |
| UPG-02 | schema 迁移 | 补配置后 migrate up 0007→0008 成功 | **PASS** |
| UPG-03 | 二进制回滚 | rollback.sh 回退到 1.0.0-M2，服务健康（DB 保持 0008） | **PASS** |

### 2.5 备份/恢复与 keys 缺失

| 原检查项 | 子检查 | 证据 | 结果 |
| --- | --- | --- | --- |
| BKP-02 | 脚本与文档 | backup.sh/restore.sh/docs/backup-restore.md 齐全 | **PASS** |
| BKP-02 | 按安装账号备份 | mariadb-dump --events 失败：Access denied for user gm_app_rc3（未授 EVENT） | **FAIL** |
| BKP-03 | 按安装账号恢复 | 恢复导入失败：ERROR 1044 CREATE DATABASE（运行账号仅 DML） | **FAIL** |
| BKP-03 | 归档完整性 | 备份包 SHA256SUMS/db.sql/data.tar.gz 校验通过 | **PASS** |
| BKP-03 | keys 缺失拒绝启动 | 整目录移走 data/keys 后服务拒绝启动，keystore 未被重建 | **PASS** |

### 2.6 govulncheck

| 原检查项 | 子检查 | 证据 | 结果 |
| --- | --- | --- | --- |
| SEC-01 | 可达漏洞扫描 | govulncheck v1.11.0 + Go1.26.12：No vulnerabilities found | **PASS** |
| SEC-01 | SBOM/评估 | RC3 SBOM（396 组件）与漏洞评估文件独立存在 | **PASS** |

### 2.7 Cookie Secure / GM_TRUST_PROXY / 真实 IP

| 原检查项 | 子检查 | 证据 | 结果 |
| --- | --- | --- | --- |
| PROXY-06 | Cookie Secure | 实测 Set-Cookie: Secure; HttpOnly; SameSite=Strict | **PASS** |
| PROXY-07 | GM_TRUST_PROXY | GM_TRUST_PROXY=true + trustedProxies 生效 | **PASS** |
| PROXY-07 | 真实客户端 IP | 经 nginx 传 XFF 后 sys_session.ip=203.0.113.9 | **PASS** |
| PROXY-05 | nginx 配置 | nginx -t 通过；但静态目录权限需人工修组（见 DOC-02） | **PASS** |

### 2.8 发布材料

| 原检查项 | 子检查 | 证据 | 结果 |
| --- | --- | --- | --- |
| DOC-05 | LICENSE | Apache-2.0 LICENSE 存在且入包 | **PASS** |
| DOC-05 | CHANGELOG/发布说明 | CHANGELOG.md 与 release-notes-V1.0.0-RC3.md 存在 | **PASS** |
| DOC-05 | 第三方声明/SBOM | third-party-notices.md 与 CycloneDX SBOM 存在 | **PASS** |

### 2.9 install.sh

| 原检查项 | 子检查 | 证据 | 结果 |
| --- | --- | --- | --- |
| INST-06 | mariadb 客户端优先 | 系统仅有 mariadb 时数据库初始化成功 | **PASS** |
| INST-07 | --prefix 同步 unit | 安装到 /opt/gm_cms_rc3，unit/环境文件路径一致 | **PASS** |
| INST-08 | 安装前 SHA256 | bin/gm_cms: OK 校验通过 | **PASS** |
| INST-04 | 安装向导完成 | 默认最小权限下 500 失败；手工授予 DDL 后 201 成功 | **FAIL** |
| INST-01 | 端到端可安装 | 按发布文档/脚本默认权限不能完成安装 | **FAIL** |

## 3. 新发现/仍存在的阻塞

| 编号 | 级别 | 问题 | 证据 | 建议 |
| --- | --- | --- | --- | --- |
| N-01 | Blocker | 安装向导权限模型冲突 | install.sh 把运行账号 `gm_app_*` 收紧为仅 DML，但安装向导 `/install/run` 仍以该账号执行迁移（需要 CREATE/ALTER）。实测默认安装返回 500 `INSTALL_MIGRATION_FAILED`；手工 `GRANT CREATE,ALTER,INDEX,DROP,REFERENCES` 后同一请求返回 201。 | 安装向导改用迁移账号（/etc/gm_cms-migrator.env），或在安装窗口临时授权后回收；重新执行干净安装回归。 |
| N-02 | Blocker | 备份/恢复账号权限不足 | backup.sh 使用运行账号执行 `mariadb-dump --events`，失败：`Could not execute show events: Access denied`；restore.sh 用运行账号导入，失败：`ERROR 1044 CREATE DATABASE`。 | 备份/恢复使用迁移账号或专用备份账号，至少授予 SELECT、LOCK TABLES、EVENT、SHOW VIEW、TRIGGER；恢复需要 DDL；并在文档写明最小授权。 |
| N-03 | Blocker | 升级不更新前端 | upgrade.sh 只复制 `$SRC/frontend/dist`，而 RC3 离线包布局为 `frontend/index.html`。实测 M2→RC3 升级成功后 `/opt/gm_cms_m2/frontend` 为 0 文件；若旧版已有前端则保留旧资源。 | 与 install.sh 一致，同时识别 `frontend/` 与 `frontend/dist/`，并校验 74 文件/计数。 |
| N-04 | Blocker | 旧配置升级触发非法 CIDR | 旧 config.yaml 无 `trustedProxies` 时，RC3 默认值以单字符串 `127.0.0.1/32,::1/128` 进入校验，报 `server.trustedProxies 包含非法 CIDR`，升级迁移直接失败。 | 默认值按逗号拆分，或迁移/升级时写入列表；增加“无 trustedProxies 的旧配置”回归用例。 |
| N-05 | Blocker | nginx 无法读取前端 | `/opt/gm_cms_rc3` 为 0750 gmcms:gmcms，文档未要求把 nginx 用户加入 gmcms 组或设置 ACL，按文档启动后 `/` 返回 403 `Permission denied`。 | install.sh 设置 0751 或 ACL，或文档明确 `usermod -aG gmcms www-data` 并验证；将 nginx 访问纳入验收。 |
| N-06 | P1 | kylin-verify 审计误报 | 脚本仍未先 `cd "$PREFIX"` 或传 `-c`，从离线包目录执行时 `audit-verify` 使用相对配置路径失败，误报审计链失败。 | 改为 `cd "$PREFIX" && ./bin/gm_cms audit-verify` 或显式 `-c`。 |
| N-07 | P1 | 可溯源性与工作区不一致 | tag 指向 0552a3d，但当前工作区 HEAD=12b9ac0 且版本为 M2；重建包 SHA256 与 `docs/artifacts-V1.0.0-RC3.sha256` 不一致（4c33…/f6b5… vs 52d7…/16ae…）。 | CI 从 tag 构建并发布该次哈希；保证发布分支包含 tag；说明归档级哈希非确定性的原因或改用确定性打包。 |
| N-08 | P1 | 发布说明与实际不符 | release-notes 声称安装、备份、升级验证通过，但本次实机在默认配置下均失败。 | 按实际回归结果修订发布说明与“已验证”范围。 |

## 4. RC3 复验制品

| # | 路径 | 大小(bytes) | SHA256 | 说明 |
| --- | --- | ---: | --- | --- |
| 1 | `release/rc3/offline/gm_cms-1.0.0-RC3-linux-amd64.tar.gz` | 7,809,181 | `52d76f971f3d5691644b134c52f48e3e2dbfdcd8fcdbcf5111f95d82e124d063` | amd64 离线包（74 前端文件） |
| 2 | `release/rc3/offline/gm_cms-1.0.0-RC3-linux-arm64.tar.gz` | 7,334,825 | `16aeb8358fc2a23b1d1b51b2532690fc5ec92e9fbfa66409d4eb198afb159146` | arm64 离线包（仅静态校验） |
| 3 | `release/rc3/offline/SHA256SUMS` | 204 | `456fa29c1d90990523bf14e3e3580b87186ea6ca67e223d3c075e33102f04517` | 包级 SHA256 清单 |
| 4 | `release/rc3/offline/gm_cms-1.0.0-RC3-linux-amd64/bin/gm_cms` | 18,825,378 | `df57228c275827d6ae0a98b3e6aa6c616b7a8f2ad7c7205cc8e9299f723f2b02` | amd64 二进制 |
| 5 | `release/rc3/offline/gm_cms-1.0.0-RC3-linux-arm64/bin/gm_cms` | 17,170,594 | `c9b3abda7e764938cfb36f11e331627a2d6c5dbdac926bd4b7bdaaed18eff382` | arm64 二进制 |
| 6 | `release/rc3/offline/gm_cms-1.0.0-RC3-linux-amd64/frontend/index.html` | 1,375 | `db8bdcf7d3f64da743e73b9303dcaf7df7007a521fd14aa724c02cd973b46f9f` | 前端入口 |

补充事实：
- `$PREFIX/frontend` 实机计数 **74**（install.sh 输出 74，`find -type f` 复核 74；两个架构包内均为 74）。
- 发布渠道声明值（docs/artifacts-V1.0.0-RC3.sha256）：amd64 `4c33102c…`、arm64 `f6b51510…`；本次从 tag 重建为 `52d76f97…`、`16aeb835…`，**不能复现发布哈希**。
- 包内 `bin/gm_cms` 版本 `1.0.0-RC3 (schema 0008)`；arm64 ELF `e_machine=0xB7`。
- 制品未签名；tag 为 annotated 但未 GPG 签名。

## 5. 实机验证记录（关键命令与输出）

```text
安装：
  install.sh → 前端静态文件: 74 个；迁移完成 0008；systemctl 启动后 /healthz installed=true
  /install/run → HTTP 500 {"code":"INSTALL_MIGRATION_FAILED"}
  GRANT CREATE,ALTER,INDEX,DROP,REFERENCES → /install/run → HTTP 201 installed=true

备份：
  backup.sh → mariadb-dump: Couldn't execute 'show events': Access denied for user 'gm_app_rc3'
  （补授 EVENT 后备份成功，归档 SHA256SUMS/db.sql/data.tar.gz 校验通过）

恢复：
  restore.sh → ERROR 1044 (42000) at line 23: Access denied ... CREATE DATABASE

升级：
  upgrade.sh → 迁移失败: server.trustedProxies 包含非法 CIDR "127.0.0.1/32,::1/128"
  补 trustedProxies 后 → 升级完成 1.0.0-M2 -> 1.0.0-RC3；frontend 文件数 0
  回滚 rollback.sh → 1.0.0-M2，健康检查 ok，DB schema 保持 0008

代理：
  Set-Cookie: gm_session=...; Path=/; Max-Age=28799; HttpOnly; Secure; SameSite=Strict
  sys_session.ip = 203.0.113.9（X-Forwarded-For 经可信代理生效）
  nginx / → 403 Permission denied（prefix 0750）→ 加入 gmcms 组后 200

keys：
  移走 data/keys → 启动失败：检测到已有安装或加密数据，但密钥库 ... 缺失；已拒绝启动
```

## 6. 限制与未覆盖

1. 容器 PID1=tini，systemd 生命周期由验收 harness 模拟；麒麟/SELinux/真实 systemd 未覆盖。
2. arm64 仅做静态与包内容校验，无 qemu/arm 实机。
3. 本轮 MariaDB 使用 11.4.14；RC3 的 MariaDB 10.11 未重新执行。
4. 未验证 Dockerfile.prod 构建（环境无 Docker，发布说明亦声明未构建）。
5. 未执行完整 69 项非阻塞项回归；本报告聚焦 9 个发布阻塞及其直接关联子项。
6. 未验证 prod 模式 + 硬件密码设备（验收使用 --env test 与软件密码模块）。

## 7. 放行建议

1. 先修 N-01（安装向导 DDL/DML 冲突），以离线包默认权限完成一次干净安装。
2. 修 N-02（备份/恢复改用迁移/备份账号）并完成一次“备份→删库→恢复→audit-verify”闭环。
3. 修 N-03/N-04（升级前端布局与旧配置默认值），完成 RC2→RC3 与 M2→RC3 两条升级路径。
4. 修 N-05（nginx 读取权限）并把 nginx 访问、登录、74 文件纳入自动验收。
5. 修 N-06（kylin-verify cwd）与 N-07（从 tag 构建、发布一致哈希、分支对齐）。
6. 上述通过后重新执行 9 阻塞与 69 项检查表；当前结论保持 **不可发 RC**。
