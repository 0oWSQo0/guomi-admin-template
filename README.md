# guomi-admin-template

国密合规后台管理系统模板（Monorepo），当前版本 **V1.0.4**。面向国密改造场景，
提供统一的认证、权限、审计、数据保护与国密算法接入能力，并以可替换品牌与模块化
方式承载后续业务域。

## 技术栈

| 层 | 技术 |
| --- | --- |
| 后端 | Go 1.26.12（`go.mod` 固定 toolchain），内置 HTTP 服务、安装器、迁移与审计工具 |
| 前端 | React 19 + TypeScript + Vite + Tailwind CSS |
| 数据库 | MariaDB 10.11（最低）/ 11.4（推荐）；SQLite 仅用于单机/演示 |
| 密码服务 | SM2 / SM3 / SM4，支持软件实现与 SDF（GM/T 0018）/ PKCS#11 硬件抽象 |
| 部署 | systemd + 可选 nginx（TLS 终止），离线包支持 amd64/arm64 |

## 目录说明

```text
.
├── backend/            Go 后端（cmd/internal/migrations/contracts/deploy）
│   ├── cmd/server/     单一二进制入口（serve/migrate/审计与密钥工具）
│   ├── internal/       认证、权限、审计、合规、数据保护等实现
│   ├── migrations/     向前兼容的增量 SQL 迁移（mysql/sqlite）
│   ├── contracts/      OpenAPI 契约
│   └── deploy/         systemd、安装、升级/回滚、备份/恢复、nginx 配置
├── frontend/           React 19 前端（构建产物 dist/ 打入离线包）
├── prototype/          交互原型
├── docs/               部署、升级、备份、发布说明、SBOM 与产品文档
├── LICENSE             Apache-2.0
└── CHANGELOG.md        版本变更记录
```

## 快速开始（开发）

```bash
# 后端
cd backend
go build ./...
go vet ./...
go test ./...
go run ./cmd/server serve        # 默认读取 manifest/config/config.yaml

# 前端
cd frontend
npm ci
npm run dev                      # http://127.0.0.1:5173
npm run build                    # 产物 frontend/dist
```

### 前端联调（Mock）

`npm run dev` 默认启用 `frontend/mock/vite-plugin.ts`，用于本地无后端联调。
Mock 对 SM2 密文的处理按后端 gmsm 约定兼容 `04` 未压缩点前缀：前端提交的
`*Cipher` 字段可能以 `04` 开头，插件在解密前会自行去除该前缀。该行为**仅用于
本地联调**，生产环境必须使用真实后端；不要据此在前端或网关中新增兼容逻辑。

单机 SQLite 首次启动需提供管理员口令：

```bash
GM_DB_DRIVER=sqlite GM_DB_NAME=data/gm_cms.db \
GM_ADMIN_USER=admin GM_ADMIN_PASSWORD='<强口令>' \
go run ./cmd/server serve
```

### 前端依赖审计（发布门禁）

发布前必须通过依赖漏洞门禁，阈值：**high 及以上（high / critical）即失败**，
同时覆盖 prod 与 dev 依赖。

```bash
cd frontend
npm run audit        # 全量清单（prod + dev），只报告不阻断
npm run audit:prod   # 仅生产依赖（--omit=dev）
npm run audit:ci     # 发布门禁：high/critical 存在时以非 0 退出码失败
```

- 审计依赖 npm 官方漏洞库接口 `/-/npm/v1/security/audits`，镜像源
  （如 `registry.npmmirror.com`）未实现该接口会返回 404，因此脚本默认使用
  `https://registry.npmjs.org`；使用支持审计的私有源时通过
  `AUDIT_REGISTRY=https://<your-registry> npm run audit:ci` 覆盖即可。
- 门禁口径：`moderate` 及以下不阻断，但需在发布说明中记录；`high/critical`
  必须升级或给出书面例外（影响面、临时缓解、修复计划）。
- 升级口径：优先 patch/minor；需要 major 升级时先评估 API 变更与回归范围，
  并在提交信息中写明原因与验证结论。
- 当前基线（V1.0.4）：prod 82 / dev 237 个依赖，`npm audit` 报告
  high/critical 均为 0。

## 构建离线包

离线包分两种形态，共用同一构建脚本，均产出 amd64 / arm64 双架构：

```bash
cd frontend && npm ci && npm run build && cd ../backend

# 精简包（不含 MariaDB 介质，约数十 MB）
./deploy/build-offline.sh
# 输出: dist/offline/gm_cms-1.0.4-linux-{amd64,arm64}.tar.gz + SHA256SUMS

# 完整包（含 MariaDB 11.4.14 / 10.11.20 官方介质）
MARIADB_DIR="$PWD/dist/mariadb-media" PKG_SUFFIX=-full \
  DIST="$PWD/dist/offline-full" ./deploy/build-offline.sh
# 输出: dist/offline-full/gm_cms-1.0.4-linux-{amd64,arm64}-full.tar.gz
```

离线包包含：后端二进制与 SHA256、前端 `dist`、`brand.json`、nginx 配置、
systemd 单元、安装/升级/回滚/备份/恢复脚本、契约、LICENSE、文档与 MariaDB
介质说明；设置 `MARIADB_DIR` 时额外打入对应架构的数据库介质（amd64 为官方
`linux-systemd-x86_64` bintar，arm64 为官方 `rhel-8-aarch64-rpms.tar`）。
两种形态的差异与介质放置路径见 [deploy/mariadb/README.md](backend/deploy/mariadb/README.md)。

> V1.0.4 只发布 amd64 完整包：上游 arm64 RPM 介质当前在官方 archive/dlm 与
> 主流镜像均 404。精简包仍覆盖 amd64/arm64。

## 部署

- [部署与安装指南](docs/deployment.md)：单机与 MariaDB 10.11/11.4、systemd、
  nginx/TLS、离线安装、故障排查。
- [升级与回滚指南](docs/upgrade-rollback.md)：只做 `migrate up`，回滚默认二进制回退，
  禁止把破坏性 `migrate down` 作为默认回滚。
- [备份与恢复指南](docs/backup-restore.md)：数据库、`data/keys`、上传与配置的
  备份/恢复，以及密钥缺失时的拒绝启动策略。
- [生产镜像与容器交付口径](docs/container.md)：`Dockerfile.prod` 构建/运行、
  与离线包的一致性及已知限制。
- [可复现构建](docs/reproducible-build.md)：确定性二进制、tar 与 SBOM，
  以及两次构建哈希比对方法。
- [发布说明 V1.0.4](docs/release-notes-V1.0.4.md)、
  [CHANGELOG](CHANGELOG.md)、[第三方声明](docs/third-party-notices.md)、
  [SBOM](docs/sbom-V1.0.4.json)、
  [依赖漏洞评估](docs/vulnerability-assessment-V1.0.4.md)、
  [制品校验值](docs/artifacts-V1.0.4.sha256)。

## 安全与合规要点

- 口令使用 SM2 传输加密，存储为 PBKDF2-HMAC-SM3；审计链为追加写并支持 SM3 摘要
  与 SM2 签名校验。
- 会话 Cookie 为 HttpOnly + SameSite=Strict，`Secure` 可通过
  `security.cookieSecure`（auto/true/false）配置。
- 反向代理场景通过 `GM_TRUST_PROXY` 与 `GM_TRUSTED_PROXIES` 限制可信代理，
  审计与安装来源只采信可信代理的转发头。
- 系统已安装但 `data/keys` 缺失时拒绝启动，不会静默重建密钥。
- 生产模式禁止 SQLite、模拟密码设备与明文口令；软件密码模块需显式豁免。

## 产品文档

| 文件 | 说明 |
| --- | --- |
| docs/国密合规后台管理系统模板-产品需求文档-V4.5.html | 产品需求文档 V4.5（网页版） |
| docs/国密合规后台管理系统模板-产品需求文档-V4.5.pdf | 产品需求文档 V4.5（PDF 版） |
| docs/管理系统模板-P0开发Backlog与M1M2迭代计划-V1.1.html | P0 开发 Backlog 与迭代计划（网页版） |
| docs/管理系统模板-P0开发Backlog与M1M2迭代计划-V1.1.pdf | P0 开发 Backlog 与迭代计划（PDF 版） |
| docs/管理系统模板-P0开发Backlog与M1M2迭代计划-V1.1.xlsx | P0 开发 Backlog 与迭代计划（表格版） |
| docs/管理系统模板-P0开发Backlog-V1.1.csv | P0 开发 Backlog（CSV 版） |
| docs/adr/ADR-001-hsm-vendor-library-loading.md | V1.1 HSM 厂商库加载方式决策 |
| docs/adr/ADR-002-ukey-certificate-login.md | V1.1 UKey / 证书登录契约决策 |
| docs/V1.1-estimation.md | V1.1 迭代 0 预研后的增量估算 |

## 许可

Apache License 2.0，见 [LICENSE](LICENSE)。第三方组件许可见
[third-party-notices.md](docs/third-party-notices.md)。
