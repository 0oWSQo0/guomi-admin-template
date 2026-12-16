#!/usr/bin/env bash
# 麒麟 / 通用 Linux 离线安装脚本（amd64 / arm64）。
# 需 root 执行；可在离线包根目录或任意目录调用。
# 用法:
#   ./deploy/install.sh --db-pass '强口令' [--prefix /opt/gm_cms] [--db-host 127.0.0.1]
#                       [--db-port 3306] [--db-name gm_cms] [--db-user gm_app]
#                       [--env test] [--skip-db] [--trust-proxy]
#                       [--trusted-proxies 127.0.0.1/32,::1/128]
# 说明:
#   - 不访问网络；MariaDB 介质如随包提供，需由部署方先行安装并启动。
#   - 安装前校验 bin/gm_cms 的 SHA256（manifest 由 build-offline.sh 生成）。
#   - --prefix 会同步替换 systemd 单元中的路径，确保声明与真实安装目录一致。
#   - 数据库与应用账号在此创建，随后由 Web 安装向导完成建表、种子与初始管理员。
#   - 默认 --env test：开发/测试使用软件密码模块，符合“生产模式拒绝软实现”的口径；
#     正式生产需完成密码设备接入后使用 --env prod。
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PREFIX="/opt/gm_cms"
DB_HOST="127.0.0.1"
DB_PORT="3306"
DB_NAME="gm_cms"
DB_USER="gm_app"
DB_PASS=""
MIGRATOR_USER=""
MIGRATOR_PASS=""
APP_ENV="test"
SKIP_DB="false"
TRUST_PROXY="false"
TRUSTED_PROXIES="127.0.0.1/32,::1/128"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --prefix) PREFIX="$2"; shift 2 ;;
    --db-host) DB_HOST="$2"; shift 2 ;;
    --db-port) DB_PORT="$2"; shift 2 ;;
    --db-name) DB_NAME="$2"; shift 2 ;;
    --db-user) DB_USER="$2"; shift 2 ;;
    --db-pass) DB_PASS="$2"; shift 2 ;;
    --env) APP_ENV="$2"; shift 2 ;;
    --skip-db) SKIP_DB="true"; shift ;;
    --trust-proxy) TRUST_PROXY="true"; shift ;;
    --trusted-proxies) TRUSTED_PROXIES="$2"; shift 2 ;;
    *) echo "未知参数: $1" >&2; exit 1 ;;
  esac
done

[[ "$(id -u)" == "0" ]] || { echo "请使用 root 执行" >&2; exit 1; }
[[ -f "$ROOT/bin/gm_cms" ]] || { echo "缺少 $ROOT/bin/gm_cms，请在离线包内执行" >&2; exit 1; }
[[ -f "$ROOT/bin/gm_cms.sha256" ]] || { echo "缺少 $ROOT/bin/gm_cms.sha256，无法校验二进制完整性" >&2; exit 1; }

echo "==> 校验二进制 SHA256"
( cd "$ROOT" && sha256sum -c bin/gm_cms.sha256 )

ARCH="$(uname -m)"
case "$ARCH" in
  x86_64|aarch64|amd64|arm64) ;;
  *) echo "不支持的架构: $ARCH" >&2; exit 1 ;;
esac

if [[ -r /etc/os-release ]]; then
  . /etc/os-release
  echo "检测到系统: ${PRETTY_NAME:-unknown}"
  if [[ "${ID:-}" != "kylin" && "${NAME:-}" != *麒麟* ]]; then
    echo "警告: 当前系统不是麒麟，继续安装仅用于验证" >&2
  fi
fi

if [[ -f "$PREFIX/data/install.lock" ]]; then
  echo "检测到 $PREFIX/data/install.lock，系统已安装，拒绝重复部署" >&2
  exit 1
fi

if ! getent group gmcms >/dev/null; then groupadd --system gmcms; fi
if ! id gmcms >/dev/null 2>&1; then
  useradd --system --gid gmcms --home-dir "$PREFIX" --shell /sbin/nologin gmcms
fi

echo "==> 安装到 $PREFIX"
install -d -m 0750 -o gmcms -g gmcms "$PREFIX"
install -d -m 0700 -o gmcms -g gmcms "$PREFIX/data" "$PREFIX/data/keys"
install -d -m 0755 -o gmcms -g gmcms "$PREFIX/bin" "$PREFIX/manifest/config" "$PREFIX/contracts" \
  "$PREFIX/frontend" "$PREFIX/deploy/nginx" "$PREFIX/docs"
install -m 0755 -o gmcms -g gmcms "$ROOT/bin/gm_cms" "$PREFIX/bin/gm_cms"
install -m 0644 "$ROOT/manifest/config/config.example.yaml" "$PREFIX/manifest/config/config.yaml"
install -m 0644 "$ROOT/contracts/openapi.yaml" "$PREFIX/contracts/openapi.yaml"

if [[ -f "$ROOT/manifest/brand.json" ]]; then
  install -m 0644 "$ROOT/manifest/brand.json" "$PREFIX/manifest/brand.json"
fi
if [[ -f "$ROOT/LICENSE" ]]; then
  install -m 0644 "$ROOT/LICENSE" "$PREFIX/LICENSE"
fi
if [[ -f "$ROOT/deploy/nginx/gm-cms.conf" ]]; then
  install -m 0644 "$ROOT/deploy/nginx/gm-cms.conf" "$PREFIX/deploy/nginx/gm-cms.conf"
fi
if [[ -d "$ROOT/frontend/dist" ]]; then
  cp -a "$ROOT/frontend/dist/." "$PREFIX/frontend/"
fi
if [[ -d "$ROOT/docs" ]]; then
  cp -a "$ROOT/docs/." "$PREFIX/docs/"
fi

# systemd 单元中的路径必须与 --prefix 一致。
sed "s|/opt/gm_cms|${PREFIX}|g" "$ROOT/deploy/gm_cms.service" > /etc/systemd/system/gm_cms.service
chmod 0644 /etc/systemd/system/gm_cms.service

if [[ -z "$DB_PASS" ]]; then
  DB_PASS="$(head -c 24 /dev/urandom | base64 | tr -d '/+=' | cut -c1-24)"
  echo "已生成数据库口令: $DB_PASS"
fi
MIGRATOR_USER="${DB_USER}_migrator"
MIGRATOR_PASS="$(head -c 24 /dev/urandom | base64 | tr -d '/+=' | cut -c1-24)"

if [[ "$SKIP_DB" != "true" ]]; then
  DB_CLIENT="$(command -v mariadb || command -v mysql || true)"
  [[ -n "$DB_CLIENT" ]] || { echo "缺少 mariadb/mysql 客户端，无法初始化数据库；可加 --skip-db 手工建库" >&2; exit 1; }
  echo "==> 初始化数据库与最小权限账号（运行账号仅 DML，迁移账号独立 DDL；客户端: $DB_CLIENT）"
  "$DB_CLIENT" --protocol=socket -uroot <<SQL
CREATE DATABASE IF NOT EXISTS \`${DB_NAME}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci;
CREATE USER IF NOT EXISTS '${DB_USER}'@'${DB_HOST}' IDENTIFIED BY '${DB_PASS}';
ALTER USER '${DB_USER}'@'${DB_HOST}' IDENTIFIED BY '${DB_PASS}';
REVOKE ALL PRIVILEGES, GRANT OPTION FROM '${DB_USER}'@'${DB_HOST}';
GRANT SELECT, INSERT, UPDATE, DELETE ON \`${DB_NAME}\`.* TO '${DB_USER}'@'${DB_HOST}';
CREATE USER IF NOT EXISTS '${MIGRATOR_USER}'@'${DB_HOST}' IDENTIFIED BY '${MIGRATOR_PASS}';
ALTER USER '${MIGRATOR_USER}'@'${DB_HOST}' IDENTIFIED BY '${MIGRATOR_PASS}';
REVOKE ALL PRIVILEGES, GRANT OPTION FROM '${MIGRATOR_USER}'@'${DB_HOST}';
GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, INDEX, DROP, REFERENCES ON \`${DB_NAME}\`.* TO '${MIGRATOR_USER}'@'${DB_HOST}';
FLUSH PRIVILEGES;
SQL
fi

cat > /etc/gm_cms.env <<ENV
GM_ENV=${APP_ENV}
GM_DB_HOST=${DB_HOST}
GM_DB_PORT=${DB_PORT}
GM_DB_NAME=${DB_NAME}
GM_DB_USER=${DB_USER}
GM_DB_PASS=${DB_PASS}
GM_CRYPTO_KEY_DIR=${PREFIX}/data/keys
GM_DATA_DIR=${PREFIX}/data
GM_TRUST_PROXY=${TRUST_PROXY}
GM_TRUSTED_PROXIES=${TRUSTED_PROXIES}
ENV
chmod 0600 /etc/gm_cms.env
chown root:root /etc/gm_cms.env

# 迁移账号口令单独保存为 root-only 文件，仅用于结构升级。
cat > /etc/gm_cms-migrator.env <<ENV
GM_ENV=${APP_ENV}
GM_DB_HOST=${DB_HOST}
GM_DB_PORT=${DB_PORT}
GM_DB_NAME=${DB_NAME}
GM_DB_USER=${MIGRATOR_USER}
GM_DB_PASS=${MIGRATOR_PASS}
GM_CRYPTO_KEY_DIR=${PREFIX}/data/keys
GM_DATA_DIR=${PREFIX}/data
ENV
chmod 0600 /etc/gm_cms-migrator.env
chown root:root /etc/gm_cms-migrator.env

# 安装向导以运行账号（仅 DML）执行种子写入，因此结构迁移先由迁移账号完成。
echo "==> 以迁移账号预建库结构"
set -a
# shellcheck disable=SC1091
. /etc/gm_cms-migrator.env
set +a
"$PREFIX/bin/gm_cms" migrate up -c "$PREFIX/manifest/config/config.yaml"

chown -R gmcms:gmcms "$PREFIX"
systemctl daemon-reload
systemctl enable gm_cms >/dev/null
systemctl restart gm_cms

sleep 2
if ! systemctl is-active --quiet gm_cms; then
  echo "服务启动失败，请查看 journalctl -u gm_cms -n 100" >&2
  exit 1
fi

echo "============================================================"
echo " 部署完成。安装令牌位于: $PREFIX/data/install.token"
echo " 安装地址: http://<服务器IP>:8080/install"
echo " 数据库账号: $DB_USER（口令见 /etc/gm_cms.env）"
echo " 前端静态文件: $PREFIX/frontend（nginx 示例见 $PREFIX/deploy/nginx/gm-cms.conf）"
echo " 安装完成后请回收数据库 DDL 权限并删除安装令牌文件。"
echo "============================================================"
