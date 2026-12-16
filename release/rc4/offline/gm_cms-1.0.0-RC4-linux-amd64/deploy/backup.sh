#!/usr/bin/env bash
# 国密合规后台管理系统模板 V1.0.0-RC4 — 备份脚本
# 备份内容：MariaDB 业务库、/opt/gm_cms/data（含 data/keys 密钥库、上传文件、
#           安装状态）、/etc/gm_cms.env、config.yaml 与版本信息。
# 用法:
#   sudo ./deploy/backup.sh [--prefix /opt/gm_cms] [--out /var/backups/gm_cms]
# 说明:
#   - 请在业务低峰执行；数据库使用 --single-transaction 保证一致性。
#   - 备份含密钥与数据库口令，目录权限强制 0700，文件 0600，请妥善保管。
set -euo pipefail

PREFIX="/opt/gm_cms"
OUT="/var/backups/gm_cms"
ENV_FILE="/etc/gm_cms.env"
MIGRATOR_ENV="/etc/gm_cms-migrator.env"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --prefix) PREFIX="$2"; shift 2 ;;
    --out) OUT="$2"; shift 2 ;;
    *) echo "未知参数: $1" >&2; exit 2 ;;
  esac
done

[[ "$(id -u)" == "0" ]] || { echo "请使用 root 执行" >&2; exit 1; }
[[ -d "$PREFIX/data" ]] || { echo "缺少 $PREFIX/data，无法备份" >&2; exit 1; }

# 备份/恢复需要 SELECT、EVENT、CREATE DATABASE 等权限，优先使用迁移账号。
DB_ENV="$ENV_FILE"
[[ -r "$MIGRATOR_ENV" ]] && DB_ENV="$MIGRATOR_ENV"
# shellcheck disable=SC1090
if [[ -r "$DB_ENV" ]]; then set -a; . "$DB_ENV"; set +a; fi
DB_NAME="${GM_DB_NAME:-gm_cms}"
DB_USER="${GM_DB_USER:-gm_app}"
DB_PASS="${GM_DB_PASS:?缺少 GM_DB_PASS，无法备份数据库}"
DB_HOST="${GM_DB_HOST:-127.0.0.1}"
DB_PORT="${GM_DB_PORT:-3306}"

CLIENT="$(command -v mariadb-dump || command -v mysqldump || true)"
[[ -n "$CLIENT" ]] || { echo "缺少 mariadb-dump/mysqldump 客户端" >&2; exit 1; }

STAMP="$(date +%Y%m%d-%H%M%S)"
WORK="$OUT/$STAMP"
install -d -m 0700 "$OUT" "$WORK"

echo "==> 导出数据库 $DB_NAME"
MYSQL_PWD="$DB_PASS" "$CLIENT" -h "$DB_HOST" -P "$DB_PORT" -u "$DB_USER" \
  --single-transaction --quick --skip-add-locks --routines --events --databases "$DB_NAME" \
  > "$WORK/db.sql"
chmod 0600 "$WORK/db.sql"

echo "==> 归档数据目录（含 data/keys）"
tar -C "$PREFIX" -czf "$WORK/data.tar.gz" data
chmod 0600 "$WORK/data.tar.gz"

echo "==> 归档配置与版本"
cp -a "$ENV_FILE" "$WORK/gm_cms.env" 2>/dev/null || true
cp -a "$MIGRATOR_ENV" "$WORK/gm_cms-migrator.env" 2>/dev/null || true
cp -a "$PREFIX/manifest/config/config.yaml" "$WORK/config.yaml" 2>/dev/null || true
"$PREFIX/bin/gm_cms" version > "$WORK/version.txt" 2>/dev/null || true
chmod 0600 "$WORK"/* 2>/dev/null || true

( cd "$WORK" && sha256sum ./* > SHA256SUMS && chmod 0600 SHA256SUMS )

echo "==> 打包备份"
tar -C "$OUT" -czf "$OUT/gm_cms-backup-$STAMP.tar.gz" "$STAMP"
chmod 0600 "$OUT/gm_cms-backup-$STAMP.tar.gz"
rm -rf "$WORK"

( cd "$OUT" && sha256sum "gm_cms-backup-$STAMP.tar.gz" >> SHA256SUMS && chmod 0600 SHA256SUMS )

echo "============================================================"
echo " 备份完成: $OUT/gm_cms-backup-$STAMP.tar.gz"
echo " 校验清单: $OUT/SHA256SUMS"
echo " 注意: 备份包含密钥库与数据库口令，请离线加密保存。"
echo "============================================================"
