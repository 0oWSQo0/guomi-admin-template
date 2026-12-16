# 国密合规后台管理系统模板 V1.0 RC 发布就绪验收报告

| 项目 | 内容 |
| --- | --- |
| 仓库 | `/workspace/guomi-admin-template-lbjaher1` |
| 提交 | `be25e00`（`trae/agent-91372e00bbd9b263`，无 tag，仓库仅 1 个提交） |
| 版本 | 后端/离线包/OpenAPI `1.0.0-M2`；前端 `1.0.0-m1` |
| 验收日期 | 2026-12-16（Asia/Shanghai） |
| 验收方式 | 只读验收：未修改业务代码、未提交、未推送 |
| 详细检查表 | `release/release-checklist-V1.0.csv`（69 项） |
| 制品哈希清单 | `release/rc-artifacts-V1.0.sha256`（`sha256sum -c` 全部 OK） |

## 0. 结论

**不通过（Not Release Ready）**。V1.0 RC 目前不满足发布就绪门槛，需关闭 9 个阻塞主题后重新验收。

| 结果 | 数量 | 占比 |
| --- | ---: | ---: |
| PASS | 32 | 46% |
| FAIL | 27 | 39% |
| PARTIAL | 7 | 10% |
| BLOCKED | 3 | 4% |
| 合计 | 69 | 100% |

阻塞级检查项 19 个，归并为 9 个主题（BLK-01..BLK-09）；P1 风险 12 个、P2 风险 6 个。

已确认可用的核心能力（不代表可发布）：

- 后端可构建，默认测试与 MariaDB 11.4 集成测试均通过；前端 typecheck/lint/单测/构建通过。
- MariaDB 10.11.20 与 11.4.14 均完成“建库账号 + SM2 安装向导 + 健康检查 + 审计链”全流程。
- 前端可登录（SM2 传输加密）并进入工作台，无浏览器控制台错误；品牌由 `/api/v1/brand` 注入。
- 应用直连 TLS 与 nginx 反向代理 TLS 均可用，仅 TLS 1.2/1.3；审计导出可用。

## 1. 验收环境

| 组件 | 版本/状态 | 说明 |
| --- | --- | --- |
| OS | Debian GNU/Linux 13 (trixie) | 非麒麟；麒麟/SELinux 项无法覆盖 |
| Go | 1.25.1 | 未固定 toolchain（go.mod `go 1.23.0`） |
| Node / npm | 22.23.4 / 10.9.9 | npm 镜像不支持 audit |
| MariaDB | 11.4.14（3306）、10.11.20（3307） | 官方 deb12 仓库/包，在 trixie 上运行 |
| nginx / OpenSSL | 1.26.3 / 3.5.10 | 反向代理与自签证书 |
| 浏览器 | Chrome 157 headless | UI 登录与工作台验证 |
| systemd | 不可用（PID 1 = tini） | `systemctl` 无法运行，unit 仅静态检查 |
| 网络 | 经 HTTP 代理 | MariaDB 官方 375MB tar 下载受阻 |

## 2. 发布检查表

完整机器可读清单见 `release/release-checklist-V1.0.csv`。以下按维度展开。

### 2.1 构建

PASS 8 / FAIL 0 / PARTIAL 0 / BLOCKED 0

| 编号 | 检查项 | 证据/方法 | 结果 | 严重度 |
| --- | --- | --- | --- | --- |
| BUILD-01 | 后端编译 | go build ./... 成功 | **PASS** | - |
| BUILD-02 | 后端默认测试 | go test ./... 全部通过（MariaDB 用例因未设 GM_TEST_DSN 跳过） | **PASS** | - |
| BUILD-03 | MariaDB 集成测试 | GM_TEST_DSN 指向 gm_cms_test 后 TestM1EndToEnd / TestM2MariaDBSecurity 通过 | **PASS** | - |
| BUILD-04 | Go 代码规范 | gofmt -l 无输出；go vet ./... 通过 | **PASS** | - |
| BUILD-05 | 前端类型检查 | npm run typecheck 通过 | **PASS** | - |
| BUILD-06 | 前端 ESLint | npm run lint 0 error / 11 warning | **PASS** | - |
| BUILD-07 | 前端单元测试 | npm test 2 个文件 12 个用例全部通过 | **PASS** | - |
| BUILD-08 | 前端生产构建 | npm run build 成功 | **PASS** | - |

### 2.2 制品

PASS 3 / FAIL 2 / PARTIAL 2 / BLOCKED 0

| 编号 | 检查项 | 证据/方法 | 结果 | 严重度 |
| --- | --- | --- | --- | --- |
| PKG-01 | amd64 离线包 | deploy/build-offline.sh 生成 gm_cms-1.0.0-M2-linux-amd64.tar.gz | **PASS** | - |
| PKG-02 | arm64 离线包 | deploy/build-offline.sh 交叉编译生成 arm64 包 | **PASS** | - |
| PKG-03 | 包 SHA256 | sha256sum -c SHA256SUMS 两个包均 OK | **PASS** | - |
| PKG-04 | 架构与可执行性 | amd64 运行 version 正常；arm64 仅校验 ELF e_machine=0xB7 | **PARTIAL** | P2 |
| PKG-05 | 包内容完整性 | tar 列表仅含 bin/contracts/deploy/docs/manifest/config；缺前端 dist、manifest/brand.json、MariaDB 介质、部署指南、许可证 | **FAIL** | Blocker |
| PKG-06 | 构建可重现性 | 两次构建内层二进制 SHA256 相同；tar.gz SHA256 不同（mtime 变化） | **PARTIAL** | P2 |
| PKG-07 | 签名与来源 | 无 GPG/cosign 签名、无 SBOM、无 RC tag | **FAIL** | Blocker |

### 2.3 版本

PASS 1 / FAIL 3 / PARTIAL 0 / BLOCKED 0

| 编号 | 检查项 | 证据/方法 | 结果 | 严重度 |
| --- | --- | --- | --- | --- |
| VER-01 | 后端/制品/契约版本 | app.Version=1.0.0-M2；包名 1.0.0-M2；openapi 1.0.0-M2 | **PASS** | - |
| VER-02 | 前端版本一致性 | frontend/package.json=1.0.0-m1（描述 M1） | **FAIL** | Blocker |
| VER-03 | UI 版本标注 | 登录页显示 V1.0.0-M1、V1.0 · M1 | **FAIL** | Blocker |
| VER-04 | RC 溯源 | 仓库无 tag；HEAD=be25e00（单提交）；分支 trae/agent-91372e00bbd9b263 | **FAIL** | Blocker |

### 2.4 安装

PASS 5 / FAIL 3 / PARTIAL 0 / BLOCKED 2

| 编号 | 检查项 | 证据/方法 | 结果 | 严重度 |
| --- | --- | --- | --- | --- |
| INST-01 | MariaDB 11.4 全流程 | mariadb 11.4.14 上执行 install.sh 等价步骤 + SM2 安装向导成功 | **PASS** | - |
| INST-02 | MariaDB 10.11 全流程 | mariadb 10.11.20 独立实例 + 安装向导成功 | **PASS** | - |
| INST-03 | 数据库版本门禁 | 安装向导仅接受 MariaDB 且 >=10.11 | **PASS** | - |
| INST-04 | 安装令牌生命周期 | token 文件 0600；安装成功后删除；/install/run 返回 410 | **PASS** | - |
| INST-05 | 健康检查与入口关闭 | /healthz 返回 installed=true/database=ok；重复安装被拒绝 | **PASS** | - |
| INST-06 | install.sh 客户端依赖 | 系统仅有 /usr/bin/mariadb 时脚本报"缺少 mysql 客户端"退出 | **FAIL** | Blocker |
| INST-07 | install.sh --prefix 一致性 | 脚本支持 --prefix 但 gm_cms.service 固定 /opt/gm_cms | **FAIL** | Blocker |
| INST-08 | 二进制完整性 | install.sh 未校验 bin/gm_cms.sha256 | **FAIL** | P1 |
| INST-09 | systemd 运行 | 环境 PID1=tini，systemctl 不可用；仅静态检查 unit | **BLOCKED** | P1 |
| INST-10 | 麒麟 V10 SP3/SELinux | 无麒麟环境；未验证 SELinux enforcing 下的文件访问 | **BLOCKED** | P1 |

### 2.5 代理

PASS 4 / FAIL 4 / PARTIAL 0 / BLOCKED 0

| 编号 | 检查项 | 证据/方法 | 结果 | 严重度 |
| --- | --- | --- | --- | --- |
| PROXY-01 | 应用直连 TLS | GM_TLS_ENABLED=true + 自签证书，/healthz HTTPS 200 | **PASS** | - |
| PROXY-02 | nginx 反向代理+TLS | 自建 nginx 1.26.3 转发 /api /install /healthz 并托管前端 | **PASS** | - |
| PROXY-03 | TLS 版本 | openssl s_client 仅 TLS1.2/1.3 成功 | **PASS** | - |
| PROXY-04 | 安全响应头 | nginx 返回 HSTS/CSP/X-Frame-Options/nosniff | **PASS** | - |
| PROXY-05 | 仓库内代理配置 | 仓库/离线包无 nginx/caddy 配置或部署说明 | **FAIL** | Blocker |
| PROXY-06 | 会话 Cookie 安全属性 | Set-Cookie: gm_session=...; HttpOnly; SameSite=Strict，无 Secure | **FAIL** | Blocker |
| PROXY-07 | 客户端 IP 与审计 | config.trustProxy=false 且无环境变量开关；X-Forwarded-For 被忽略，审计 IP=127.0.0.1 | **FAIL** | Blocker |
| PROXY-08 | 安装来源限制 | 代理后源地址=127.0.0.1，installGate 判定为内网放行 | **FAIL** | P1 |

### 2.6 前端

PASS 2 / FAIL 0 / PARTIAL 0 / BLOCKED 0

| 编号 | 检查项 | 证据/方法 | 结果 | 严重度 |
| --- | --- | --- | --- | --- |
| UI-01 | 登录与工作台 | headless Chrome 打开 /、SM2 登录成功进入 /dashboard，无 console error | **PASS** | - |
| UI-02 | 品牌注入 | 页面 title 由 /api/v1/brand 注入"国密合规管理平台" | **PASS** | - |

### 2.7 升级

PASS 0 / FAIL 2 / PARTIAL 1 / BLOCKED 0

| 编号 | 检查项 | 证据/方法 | 结果 | 严重度 |
| --- | --- | --- | --- | --- |
| UPG-01 | 迁移机制 | scratch 库 migrate up 47 表、migrate down 回退成功 | **PARTIAL** | P1 |
| UPG-02 | 版本升级流程 | 无 upgrade 脚本/文档/上一版本制品；启动遇 schema 不匹配仅报错不自动迁移 | **FAIL** | Blocker |
| UPG-03 | 应用回滚流程 | 仅 migrate down；无二进制回滚、无数据备份前置步骤 | **FAIL** | Blocker |

### 2.8 备份

PASS 1 / FAIL 2 / PARTIAL 0 / BLOCKED 0

| 编号 | 检查项 | 证据/方法 | 结果 | 严重度 |
| --- | --- | --- | --- | --- |
| BKP-01 | 手工备份恢复 | mariadb-dump + data 目录备份；DROP/重建/导入后登录与审计链校验通过 | **PASS** | - |
| BKP-02 | 自动化与文档 | 仓库/离线包无 backup/restore 脚本与文档 | **FAIL** | Blocker |
| BKP-03 | 密钥缺失保护 | 移走 data/keys 后服务静默重建 root.key/keystore，加密邮箱/手机号变为空 | **FAIL** | Blocker |

### 2.9 日志

PASS 3 / FAIL 0 / PARTIAL 1 / BLOCKED 0

| 编号 | 检查项 | 证据/方法 | 结果 | 严重度 |
| --- | --- | --- | --- | --- |
| LOG-01 | 运行日志与停机 | slog 结构化日志；SIGTERM 优雅停机 | **PASS** | - |
| LOG-02 | 审计链 | CLI audit-verify 有效（13→23 条） | **PASS** | - |
| LOG-03 | 审计导出 | GET /api/v1/audit/export 返回 23 行 NDJSON | **PASS** | - |
| LOG-04 | 审计归档 | 留存 180 天，近期事件不满足归档条件，未实测归档文件与验证 | **PARTIAL** | P2 |

### 2.10 监控

PASS 0 / FAIL 3 / PARTIAL 1 / BLOCKED 0

| 编号 | 检查项 | 证据/方法 | 结果 | 严重度 |
| --- | --- | --- | --- | --- |
| LOG-05 | 访问日志 | 无 HTTP 访问日志中间件 | **FAIL** | P2 |
| LOG-06 | 指标与告警 | /metrics 404；无 Prometheus/OTel 导出、无告警规则 | **FAIL** | P1 |
| LOG-07 | 健康降级 | 代码在 DB 不可达时返回 503 degraded；runtime DSN 固定，未构造故障实测 | **PARTIAL** | P2 |
| LOG-08 | 验收脚本可用性 | deploy/kylin-verify.sh 在非 /opt/gm_cms 工作目录执行 audit-verify 触发 panic 并误报审计链失败 | **FAIL** | P1 |

### 2.11 文档

PASS 1 / FAIL 4 / PARTIAL 1 / BLOCKED 0

| 编号 | 检查项 | 证据/方法 | 结果 | 严重度 |
| --- | --- | --- | --- | --- |
| DOC-01 | README 准确性 | 仍称目录"占位、待初始化""尚未实现业务代码"，文档表列 V4.4/V1.0（实际 V4.5/V1.1） | **FAIL** | Blocker |
| DOC-02 | 部署/安装文档 | 无 DEPLOY/INSTALL 文档；仅有脚本头注释 | **FAIL** | Blocker |
| DOC-03 | 升级/回滚/备份文档 | 全部缺失 | **FAIL** | Blocker |
| DOC-04 | 安全与依赖文档 | backend/docs/m2-security.md、dependency-admission.md 存在且较完整 | **PARTIAL** | P2 |
| DOC-05 | 发布治理 | 无 CHANGELOG/RELEASE NOTES/LICENSE/THIRD-PARTY NOTICES/SBOM | **FAIL** | Blocker |
| DOC-06 | 产品文档 | docs/ 下 PRD V4.5 与 Backlog V1.1（html/pdf/xlsx/csv）齐全 | **PASS** | - |

### 2.12 品牌

PASS 2 / FAIL 2 / PARTIAL 0 / BLOCKED 0

| 编号 | 检查项 | 证据/方法 | 结果 | 严重度 |
| --- | --- | --- | --- | --- |
| BRAND-01 | 占位标识 | manifest/brand.json placeholders=true，ICP/公安备案/版权均标注"占位，生产必须替换" | **PASS** | - |
| BRAND-02 | 运行时注入 | GET /api/v1/brand 返回 tokens，前端注入 title/主题 | **PASS** | - |
| BRAND-03 | 包内品牌文件 | 离线包未包含 manifest/brand.json，运行 source=builtin | **FAIL** | P1 |
| BRAND-04 | 品牌覆盖指南 | 无品牌替换步骤、无示例文件 | **FAIL** | P1 |

### 2.13 安全

PASS 2 / FAIL 2 / PARTIAL 1 / BLOCKED 1

| 编号 | 检查项 | 证据/方法 | 结果 | 严重度 |
| --- | --- | --- | --- | --- |
| SEC-01 | Go 漏洞扫描 | govulncheck：43 个可达漏洞（stdlib Go1.25.1、x/net v0.42.0、otel v1.38.0 等） | **FAIL** | Blocker |
| SEC-02 | 前端依赖审计 | npm audit 被镜像 404 拒绝执行 | **BLOCKED** | P1 |
| SEC-03 | 数据库传输加密 | DSN 无 TLS 参数，安装向导允许远程 DB 主机 | **FAIL** | P1 |
| SEC-04 | 数据库权限回收 | 安装授予 DDL 权限，仅文档提示装完手工回收 | **PARTIAL** | P1 |
| SEC-05 | HTTP 安全头 | 应用返回 CSP/X-Frame-Options/nosniff/Referrer-Policy | **PASS** | - |
| SEC-06 | 口令与传输 | SM2 传输加密、口令强度/弱口令/历史校验生效 | **PASS** | - |

## 3. 阻塞项

| 编号 | 阻塞主题 | 关联检查项 | 证据 | 影响 | 修复建议 |
| --- | --- | --- | --- | --- | --- |
| BLK-01 | 部署/安装文档缺失且 README 失真 | DOC-01、DOC-02 | 仓库无 DEPLOY/INSTALL 文档，仅脚本头注释；README 仍写“目录占位、尚未实现业务代码”，文档表引用不存在的 V4.4/V1.0（实际为 V4.5/V1.1）。 | 无法“按 deploy 文档从干净环境安装”，验收不可复现，交付即失败。 | 新增 DEPLOY/INSTALL 文档：OS 与架构、MariaDB 10.11/11.4、systemd、反向代理/TLS、端口与防火墙、目录与权限、SELinux、安装/验收/回滚/备份步骤；同步修正 README。 |
| BLK-02 | 离线包不自包含（缺前端与代理配置） | PKG-05、PROXY-05、BRAND-03 | tar 内容仅 bin、contracts、deploy、docs、config.example.yaml；缺 frontend/dist、manifest/brand.json、nginx 配置、MariaDB 介质、LICENSE。安装后无 UI。 | air-gapped 环境无法仅凭离线包完成可用部署；品牌只能回退 builtin 占位。 | 将前端 dist、brand.json 模板、nginx/caddy 示例、LICENSE/第三方声明纳入包；install.sh 负责安装静态站点与 vhost；MariaDB 介质是否随包明确为交付选项并在清单标注。 |
| BLK-03 | 版本号不一致且无 RC 溯源 | VER-02、VER-03、VER-04、PKG-07 | 后端/包/OpenAPI=1.0.0-M2；frontend/package.json=1.0.0-m1；UI 显示 V1.0.0-M1 / V1.0·M1；仓库无 tag，HEAD 为单提交，制品无签名。 | 无法证明“验收的就是发布的”，制品与界面版本互相矛盾。 | 建立单一版本源并注入前后端；打 signed/annotated tag（如 v1.0.0-rc.1）；包内写入 commit/构建时间/工具链；GPG 或 cosign 签名并生成 SBOM。 |
| BLK-04 | 升级与回滚不可执行 | UPG-02、UPG-03 | 无 upgrade/rollback 脚本与文档，无上一版本制品；`migrate down` 为全量破坏性回退；启动遇 schema 不匹配只报错不自动迁移。 | 无法安全升级或回滚；回滚将丢失业务数据。 | 提供 upgrade.sh/rollback.sh：前置备份、schema/checksum 校验、迁移、健康检查、失败回退；给出 N-1 版本兼容矩阵并完成升级/回滚演练。 |
| BLK-05 | 备份恢复缺失且密钥会静默重建 | BKP-02、BKP-03 | 手工 mysqldump + data 目录可恢复（已实测）；但无备份/恢复脚本与文档。移走 data/keys 后服务静默生成新 root.key/keystore，加密邮箱/手机号变为空（已实测）。 | 仅备份数据库会静默丢失密文可读性；现场难以发现，属于数据不可恢复风险。 | 交付 backup/restore 脚本与 RPO/RTO 文档；备份必须包含 data/keys、install.json、install.lock；安装锁存在而密钥缺失时拒绝启动并告警；补充密钥托管/轮换预案。 |
| BLK-06 | 存在可达安全漏洞且工具链未固定 | SEC-01 | govulncheck 报告 43 个可达漏洞：Go 1.25.1 标准库（net/http、crypto/tls、crypto/x509 等）以及 golang.org/x/net v0.42.0、go.opentelemetry.io/otel v1.38.0 等；go.mod 未固定 toolchain。 | RC 二进制携带已知可利用漏洞，且重建工具链漂移。 | 固定 Go 工具链至修复版本（>=1.26.x 对应修复版本），升级 x/net>=v0.60.0、otel>=v1.47.0 等；CI 阻断 govulncheck>0；输出 SBOM 与扫描报告。 |
| BLK-07 | 反向代理场景会话与审计失真 | PROXY-06、PROXY-07、PROXY-08 | 登录 Set-Cookie 无 Secure；config.trustProxy=false 且无环境变量开关，X-Forwarded-For 被忽略，会话/审计 IP 恒为 127.0.0.1；安装来源限制因此把代理当内网放行；全局限流按代理 IP 计数。 | TLS 代理下 Cookie 仍可能明文回传；审计证据 IP 失真；多用户共享限流；安装入口来源校验失效（仅靠 token）。 | TLS 下 Cookie 增加 Secure；新增 GM_TRUST_PROXY + 可信代理 CIDR；审计记录真实客户端 IP；按真实 IP 限流与安装来源判断；提供代理配置示例。 |
| BLK-08 | 发布治理材料缺失 | DOC-05、PKG-07 | 无 LICENSE、CHANGELOG、RELEASE NOTES、THIRD-PARTY NOTICES、SBOM；制品未签名。 | 分发与合规风险，用户无法判断许可与变更范围。 | 补齐许可证与第三方声明，生成 SBOM；发布说明包含变更、已知问题、升级/回滚步骤、校验值；增加制品签名。 |
| BLK-09 | 安装脚本可移植性与完整性校验缺陷 | INST-06、INST-07、INST-08 | 系统仅有 `mariadb` 客户端时脚本以“缺少 mysql 客户端”退出；`--prefix` 可改但 unit 固定 `/opt/gm_cms`，生成不可用服务；安装前不校验 `bin/gm_cms.sha256`。 | 部分 MariaDB 发行版无法安装；自定义前缀静默破坏 systemd；供应链完整性未校验。 | 客户端探测改为 mariadb\|\|mysql；按 PREFIX 渲染 unit/env/路径；安装前 `sha256sum -c` 并校验架构/GLIBC；补充 SELinux 上下文处理。 |

## 4. RC 制品清单（路径与 SHA256）

构建来源：`be25e00`，Go 1.25.1，`CGO_ENABLED=0`，产出时间 2026-12-16 12:14–12:15（Asia/Shanghai）。

| # | 路径 | 大小(bytes) | SHA256 | 说明 |
| --- | --- | ---: | --- | --- |
| 1 | `backend/dist/offline/gm_cms-1.0.0-M2-linux-amd64.tar.gz` | 7,340,063 | `5c37e22821e2c443cb47e02bac1fd01d0c296c757f2046fe9141eef1e1ed62d7` | amd64 离线包（不含前端/MariaDB 介质） |
| 2 | `backend/dist/offline/gm_cms-1.0.0-M2-linux-arm64.tar.gz` | 6,587,854 | `299220dd32bacf51b78d8f9054edf28d151802b510035a01e8d9fec2ebe6ee90` | arm64 离线包（未实机执行） |
| 3 | `backend/dist/offline/SHA256SUMS` | 202 | `d899eb702c865847ef834637d637b7a8db2ae56c1d5d9666ee2420ce80f1e323` | 包级 SHA256 清单（独立于 tar） |
| 4 | `backend/dist/offline/gm_cms-1.0.0-M2-linux-amd64/bin/gm_cms` | 18,186,424 | `8b86f30d2e93792ae158c9c27304839a71d383e622bc53ec169e0d13c1c43356` | amd64 二进制（可重现） |
| 5 | `backend/dist/offline/gm_cms-1.0.0-M2-linux-arm64/bin/gm_cms` | 16,515,256 | `393b3bec423fef2a522ac7b5c37aaf055ffe9d5ea0566b4a955907b2b7cd5361` | arm64 二进制（可重现） |
| 6 | `frontend/dist/index.html` | 1,255 | `bc9eec460e07c1af528e96826803af5f523162380d9833016caa21b5aeccd35c` | 前端入口（未纳入离线包） |
| 7 | `frontend/dist/assets/index-BPQIiBN3.js` | 649,322 | `fa5584daff18f306fa329519ed901a67be09c2561f27ee545d112fdb56697a30` | 前端主包 649KB（未纳入离线包） |
| 8 | `backend/contracts/openapi.yaml` | 57,999 | `c1eab28992149bb7029646d5e045c1d5e2613f0206197ec78bc8874c9b24cc76` | OpenAPI 1.0.0-M2 |
| 9 | `backend/manifest/brand.json` | 863 | `e020c67d6fc1e467759789b9dcea199cd985c14e21026b40ef81cb18cc43c996` | 品牌占位清单（包内缺失） |
| 10 | `backend/manifest/config/config.yaml` | 2,540 | `4284b13f985e6c75f74fb288b22f61ab962718fd3898c123fea768d8971450af` | 服务端配置示例 |
| 11 | `backend/deploy/install.sh` | 4,528 | `a23d7a60bd7ff309cca31bafeccebf6be5544d50d89d25ffb61a233aa755ed53` | 离线安装脚本 |
| 12 | `backend/deploy/gm_cms.service` | 817 | `97d82f77f41a742501766e4c2102779c64c7d036fed73c607fb25909be5f3098` | systemd unit（固定 /opt/gm_cms） |
| 13 | `backend/deploy/kylin-verify.sh` | 3,532 | `4c9e2d084e54c4f75ff0af8787cb8f22d2be1718ada7bab8cfee10780d7263e6` | 部署后核验脚本 |
| 14 | `backend/deploy/build-offline.sh` | 2,376 | `72c3f91111619d13e837ef02e21447424eea2880dbeef5b06e7c12c4dafd7355` | 离线包构建脚本 |
| 15 | `backend/deploy/mariadb/init.sql` | 609 | `d4c689d3eb41615d76cdfb3cb0b053e2c9bad5661f79395a6c9d29b06d3f2c3e` | 数据库初始化模板 |

校验：`sha256sum -c release/rc-artifacts-V1.0.sha256` 全部 OK；包内 `bin/gm_cms.sha256` 亦通过。

包内容（amd64/arm64 相同）：`bin/gm_cms`、`bin/gm_cms.sha256`、`contracts/openapi.yaml`、`deploy/install.sh`、`deploy/gm_cms.service`、`deploy/kylin-verify.sh`、`deploy/mariadb/init.sql`、`docs/dependency-admission.md`、`docs/m2-security.md`、`manifest/config/config.example.yaml`。

注意：
- 包内**不含**前端 `dist`、`manifest/brand.json`、nginx 配置、MariaDB 介质与许可证，因此该包不能独立完成可用部署。
- 二次构建验证：两个架构的内层二进制 SHA256 完全一致；但 tar.gz 因 mtime 不同导致**归档级 SHA256 不可重现**（二次构建 amd64=`a033f294…`、arm64=`bf4ad7a2…`）。发布时应固定构建时间/使用确定性打包，并以清单中的哈希为准。
- 制品未签名，SHA256SUMS 与 tar 分离，需通过可信渠道分发。

## 5. 未覆盖项与环境限制

1. systemd 运行未验证：容器 PID 1 为 tini，`systemctl` 不可用；`install.sh` 在 `systemctl daemon-reload` 处退出，只能以 `setpriv --reuid=gmcms` 手工复刻 unit 环境。
2. 麒麟 V10 SP3 / SELinux 未验证：无麒麟环境，未验证 enforcing 下的文件访问与端口标签。
3. arm64 未实机执行：无 qemu/arm 主机，仅校验 ELF `e_machine=0xB7` 与交叉编译产物哈希。
4. MariaDB 官方离线介质未打入：官方 tar（375MB）经代理下载受阻；`MARIADB_DIR` 打包逻辑仅用占位文件验证，正式包不含介质。
5. npm audit 未执行：镜像仓库不支持 audit 接口（HTTP 404），前端依赖漏洞未核验。
6. 反向代理配置为验收临时编写，不是仓库交付物；因此"代理/TLS 可用"不等于"交付即可用"。
7. 审计归档未实测：在线留存 180 天，近期事件不满足归档条件；归档文件权限、SHA 记录、归档后链校验未演练。
8. 未做性能/压力/长稳、未做国密硬件（SDF/PKCS11）联调、未验证 prod 模式拒绝 soft provider 的实际启动行为（验收使用 test）。
9. 未做跨版本升级实测（无旧版本制品），仅验证 migrate up/down 机制。
10. 仅 Chromium headless 验证 UI，未覆盖 Firefox/Safari/信创浏览器。

## 6. 关键复现命令

```bash
# 构建与测试
cd backend && go build ./... && go test ./...
cd backend && GM_TEST_DSN="gm_app:***@tcp(127.0.0.1:3306)/gm_cms_test?parseTime=true&loc=UTC" \
  go test ./internal/integration -run "TestM1EndToEnd|TestM2MariaDBSecurity" -v
cd frontend && npm ci && npm run typecheck && npm run lint && npm test && npm run build

# 离线包与校验
cd backend && ./deploy/build-offline.sh
cd backend/dist/offline && sha256sum -c SHA256SUMS
tar -tzf gm_cms-1.0.0-M2-linux-amd64.tar.gz

# 安装（systemd 可用环境）
tar -xzf gm_cms-1.0.0-M2-linux-amd64.tar.gz && cd gm_cms-1.0.0-M2-linux-amd64
sudo ./deploy/install.sh --db-pass "***" --env test
cat /opt/gm_cms/data/install.token   # 浏览器访问 http://<host>:8080/install

# 部署后核验（必须在安装目录执行，否则 audit-verify 会 panic）
cd /opt/gm_cms && sudo ./deploy/kylin-verify.sh

# 备份/恢复（当前无脚本，需手工）
mysqldump --single-transaction --routines --triggers gm_cms > gm_cms.sql
tar -czf gm_cms-data.tar.gz -C /opt/gm_cms data
# 恢复：重导 SQL + 还原 data（含 keys/install.json/install.lock）后再启动
```

## 7. 发布建议

1. 关闭 BLK-01..BLK-09，重点补齐“文档 + 自包含离线包 + 版本/签名 + 升级回滚 + 备份密钥”。
2. 在麒麟 V10 SP3 x86_64 与 aarch64 上以 systemd 实测两个架构的离线包，MariaDB 分别用 10.11 与 11.4 各跑一遍。
3. 以真实 MariaDB 介质构建并签名 RC2，执行 govulncheck 至 0 可达漏洞，输出 SBOM。
4. 在 TLS 代理后验证 Secure Cookie、真实客户端 IP、安装来源限制与限流。
5. 完成一次 N-1 → RC2 升级与回滚演练、一次含密钥的备份恢复演练，并留存记录。
6. 重新执行本检查表，全部 PASS 或经批准的 PARTIAL 后方可发布 V1.0 GA。
