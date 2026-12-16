# 生产镜像与容器交付口径（V1.0.0-RC6）

## 1. 交付口径

- **离线包为主交付形态**：systemd + 二进制 + 前端 dist + MariaDB 介质说明，
  适用于麒麟/内网离线环境，仍是验收与生产的默认路径。
- **容器镜像为可选交付形态**：提供 `backend/deploy/Dockerfile.prod`，与离线包
  共用同一份后端源码、前端构建与配置；不内置 MariaDB 介质、不内置 HSM/SDF
  厂商驱动。
- 两种形态的差异仅在进程托管与静态文件服务：容器镜像内置前端 `dist`，由外部
  nginx/网关或直接 8080 提供访问；systemd 形态使用 `/opt/gm_cms/frontend` +
  nginx 示例配置。

## 2. 构建镜像

构建上下文为**仓库根目录**（需要同时访问 `frontend/`、`backend/`、`LICENSE`）：

```bash
# 单架构（当前机器）
docker build -f backend/deploy/Dockerfile.prod -t gm_cms:1.0.0-RC6 .

# 双架构（amd64/arm64），推送到镜像仓库
docker buildx build \
  --platform linux/amd64,linux/arm64 \
  -f backend/deploy/Dockerfile.prod \
  -t <registry>/gm_cms:1.0.0-RC6 --push .
```

镜像为多阶段构建：

1. `node:22-alpine`：`npm ci && npm run build` 生成前端 `dist`；
2. `golang:1.26.12-bookworm`：`CGO_ENABLED=0` 静态编译 `gm_cms`；
3. `debian:12-slim`：仅保留二进制、前端、配置、契约与许可证，非 root 用户
   `gmcms`（uid/gid 10001），数据目录 `/data`。

## 3. 运行

```bash
# 1) 首次/升级前执行迁移（连接外部 MariaDB）
docker run --rm \
  -e GM_DB_HOST=10.0.0.10 -e GM_DB_PORT=3306 \
  -e GM_DB_NAME=gm_cms -e GM_DB_USER=gm_app -e GM_DB_PASS='<强口令>' \
  -v gm_cms_data:/data \
  gm_cms:1.0.0-RC6 migrate up

# 2) 启动服务
docker run -d --name gm_cms \
  -p 8080:8080 \
  -e GM_ENV=test \
  -e GM_DB_HOST=10.0.0.10 -e GM_DB_PORT=3306 \
  -e GM_DB_NAME=gm_cms -e GM_DB_USER=gm_app -e GM_DB_PASS='<强口令>' \
  -e GM_TRUST_PROXY=true \
  -e GM_TRUSTED_PROXIES=127.0.0.1/32,::1/128 \
  -v gm_cms_data:/data \
  gm_cms:1.0.0-RC6
```

说明：

- `GM_ENV=test` 用于软件密码模块验收；生产接入 SDF/PKCS#11 厂商驱动后改为
  `GM_ENV=prod`（生产模式拒绝软件密码模块与 SQLite）。
- `/data` 必须持久化，包含 `data/keys`（密钥库）、上传、导出与审计归档；
  丢失密钥库将导致历史加密数据不可解密，服务会拒绝启动。
- 反向代理场景保持 `GM_TRUST_PROXY=true` 并严格配置 `GM_TRUSTED_PROXIES`，
  审计与安装来源才会采信真实 IP。
- 健康检查：`GET /healthz`；安装入口：`/install`（令牌在容器
  `/data/install.token`）。

## 4. 与离线包一致性

| 项 | 离线包 | 容器镜像 |
| --- | --- | --- |
| 后端二进制 | `bin/gm_cms` | `/app/bin/gm_cms` |
| 前端 | `/opt/gm_cms/frontend` | `/app/frontend` |
| 配置 | `/opt/gm_cms/manifest/config/config.yaml` | `/app/manifest/config/config.yaml` |
| 数据与密钥 | `/opt/gm_cms/data` | `/data` |
| MariaDB | 部署方安装 10.11/11.4 | 外部 MariaDB |
| 进程托管 | systemd | 容器运行时 |

两形态使用同一 `app.Version`、同一契约与同一迁移版本（0008）。

## 5. 已知限制

- 本仓库构建环境未安装 Docker，镜像构建命令未在本次 RC 验收中执行；Dockerfile
  与构建上下文已纳入版本管理，发布流水线需在具备 Docker/Buildx 的环境构建并
  回填镜像 digest。
- 镜像不包含 MariaDB 与硬件密码设备驱动，需由部署环境提供。
