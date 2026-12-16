#!/usr/bin/env bash
# 国密合规后台管理系统模板 V1.0.0-RC5 — 恢复脚本
# 从 backup.sh 生成的归档恢复数据库与 data 目录（含密钥库）。
# 用法:
#   sudo ./deploy/restore.sh --backup /var/backups/gm_cms/gm_cms-backup-YYYYmmdd-HHMMSS.tar.gz \
#        [--prefix /opt/gm_cms] [--yes]
# 说明:
#   - 必须停机恢复；脚本会先停止 gm_cms 服务。
#   - 恢复前会把现有 data 目录改名为 data.bak.<时间戳>，不会直接删除。
#   - 恢复只做数据回灌，不执行 migrate down；数据库结构由备份时点决定。
set -euo pipefail

PREFIX="/opt/gm_cms"
BACKUP=""
ASSUME_YES="false"
ENV_FILE="/etc/gm_cms.env"
MIGRATOR_ENV="/etc/gm_cms-migrator.env"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --prefix) PREFIX="$2"; shift 2 ;;
    --backup) BACKUP="$2"; shift 2 ;;
    --yes|-y) ASSUME_YES="true"; shift ;;
    *) echo "未知参数: $1" >&2; exit 2 ;;
  esac
done

[[ "$(id -u)" == "0" ]] || { echo "请使用 root 执行" >&2; exit 1; }
[[ -n "$BACKUP" && -f "$BACKUP" ]] || { echo "必须通过 --backup 指定存在的备份归档" >&2; exit 1; }

if [[ "$ASSUME_YES" != "true" ]]; then
  echo "即将用 $BACKUP 覆盖 $PREFIX/data 与业务数据库。输入 RESTORE 确认:"
  read -r answer
  [[ "$answer" == "RESTORE" ]] || { echo "已取消"; exit 1; }
fi

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
echo "==> 解包备份"
tar -C "$TMP" -xzf "$BACKUP"
SRC="$(find "$TMP" -maxdepth 1 -mindepth 1 -type d | head -n1)"
[[ -n "$SRC" && -f "$SRC/db.sql" && -f "$SRC/data.tar.gz" ]] || { echo "备份归档结构不完整" >&2; exit 1; }
( cd "$SRC" && sha256sum -c SHA256SUMS )

# 恢复包含 CREATE DATABASE 等 DDL，优先使用迁移账号。
DB_ENV="$ENV_FILE"
[[ -r "$MIGRATOR_ENV" ]] && DB_ENV="$MIGRATOR_ENV"
# shellcheck disable=SC1090
if [[ -r "$DB_ENV" ]]; then set -a; . "$DB_ENV"; set +a; fi
DB_NAME="${GM_DB_NAME:-gm_cms}"
DB_USER="${GM_DB_USER:-gm_app}"
DB_PASS="${GM_DB_PASS:?缺少 GM_DB_PASS，无法恢复数据库}"
DB_HOST="${GM_DB_HOST:-127.0.0.1}"
DB_PORT="${GM_DB_PORT:-3306}"
CLIENT="$(command -v mariadb || command -v mysql || true)"
[[ -n "$CLIENT" ]] || { echo "缺少 mariadb/mysql 客户端" >&2; exit 1; }

echo "==> 停止服务"
systemctl stop gm_cms 2>/dev/null || true

STAMP="$(date +%Y%m%d-%H%M%S)"
if [[ -d "$PREFIX/data" ]]; then
  mv "$PREFIX/data" "$PREFIX/data.bak.$STAMP"
fi
install -d -m 0700 -o gmcms -g gmcms "$PREFIX/data"
echo "==> 恢复 data 目录（含 data/keys）"
tar -C "$PREFIX" -xzf "$SRC/data.tar.gz"
chown -R gmcms:gmcms "$PREFIX/data"
chmod 0700 "$PREFIX/data"

echo "==> 恢复数据库 $DB_NAME"
MYSQL_PWD="$DB_PASS" "$CLIENT" -h "$DB_HOST" -P "$DB_PORT" -u "$DB_USER" < "$SRC/db.sql"

echo "==> 启动服务"
systemctl start gm_cms
sleep 2
if ! systemctl is-active --quiet gm_cms; then
  echo "服务启动失败，请查看 journalctl -u gm_cms -n 100" >&2
  echo "原 data 目录保留在 $PREFIX/data.bak.$STAMP" >&2
  exit 1
fi

echo "============================================================"
echo " 恢复完成。原 data 目录保留于: $PREFIX/data.bak.$STAMP"
echo " 请执行 gm_cms audit-verify 校验审计链，并核对业务数据。"
echo "============================================================"
