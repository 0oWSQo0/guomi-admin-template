#!/usr/bin/env bash
# 麒麟 V10 SP3 离线安装脚本（x86_64 / aarch64）。
# 需 root 执行，且当前目录为解压后的离线包根目录。
# 用法:
#   ./deploy/install.sh --db-pass '强口令' [--prefix /opt/gm_cms] [--db-host 127.0.0.1]
#                       [--db-port 3306] [--db-name gm_cms] [--db-user gm_app]
#                       [--env test] [--skip-db]
# 说明:
#   - 不访问网络；MariaDB 介质如随包提供，需由部署方先行安装并启动。
#   - 数据库与应用账号在此创建，随后由 Web 安装向导完成建表、种子与初始管理员。
#   - 默认 --env test：开发/测试使用软件密码模块，符合“生产模式拒绝软实现”的口径；
#     正式生产需等待 M2 的 HSM 接入后再使用 --env prod。
set -euo pipefail

PREFIX="/opt/gm_cms"
DB_HOST="127.0.0.1"
DB_PORT="3306"
DB_NAME="gm_cms"
DB_USER="gm_app"
DB_PASS=""
APP_ENV="test"
SKIP_DB="false"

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
    *) echo "未知参数: $1" >&2; exit 1 ;;
  esac
done

[[ "$(id -u)" == "0" ]] || { echo "请使用 root 执行" >&2; exit 1; }
[[ -f bin/gm_cms ]] || { echo "请在离线包根目录执行（缺少 bin/gm_cms）" >&2; exit 1; }

ARCH="$(uname -m)"
case "$ARCH" in
  x86_64|aarch64) ;;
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
install -d -m 0700 -o gmcms -g gmcms "$PREFIX/data"
install -d -m 0755 -o gmcms -g gmcms "$PREFIX/bin" "$PREFIX/manifest/config" "$PREFIX/contracts"
install -m 0755 -o gmcms -g gmcms bin/gm_cms "$PREFIX/bin/gm_cms"
install -m 0644 manifest/config/config.example.yaml "$PREFIX/manifest/config/config.yaml"
install -m 0644 contracts/openapi.yaml "$PREFIX/contracts/openapi.yaml"
install -m 0644 deploy/gm_cms.service /etc/systemd/system/gm_cms.service

if [[ -z "$DB_PASS" ]]; then
  DB_PASS="$(head -c 24 /dev/urandom | base64 | tr -d '/+=' | cut -c1-24)"
  echo "已生成数据库口令: $DB_PASS"
fi

if [[ "$SKIP_DB" != "true" ]]; then
  command -v mysql >/dev/null || { echo "缺少 mysql 客户端，无法初始化数据库；可加 --skip-db 手工建库" >&2; exit 1; }
  echo "==> 初始化数据库与最小权限账号"
  mysql --protocol=socket -uroot <<SQL
CREATE DATABASE IF NOT EXISTS \`${DB_NAME}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci;
CREATE USER IF NOT EXISTS '${DB_USER}'@'${DB_HOST}' IDENTIFIED BY '${DB_PASS}';
ALTER USER '${DB_USER}'@'${DB_HOST}' IDENTIFIED BY '${DB_PASS}';
GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, INDEX, DROP, REFERENCES ON \`${DB_NAME}\`.* TO '${DB_USER}'@'${DB_HOST}';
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
ENV
chmod 0600 /etc/gm_cms.env
chown root:root /etc/gm_cms.env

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
echo " 安装完成后请回收数据库 DDL 权限并删除安装令牌文件。"
echo "============================================================"
