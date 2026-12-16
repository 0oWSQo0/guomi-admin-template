#!/usr/bin/env bash
# 国密合规后台管理系统模板 V1.0.0-RC7 — 升级脚本
# 用法:
#   sudo ./deploy/upgrade.sh --package /path/to/gm_cms-<version>-linux-amd64.tar.gz \
#        [--prefix /opt/gm_cms] [--skip-backup]
# 说明:
#   - 升级前自动调用 backup.sh 备份数据库与 data（含 data/keys）。
#   - 迁移只执行 migrate up；本脚本明确不使用 migrate down 作为回滚手段。
#   - 启动失败时自动回退二进制并重启旧版本，数据库保留升级后的结构。
#     如需同时回退数据，请使用 backup.sh 生成的归档按 restore.sh 恢复。
set -euo pipefail

PREFIX="/opt/gm_cms"
PACKAGE=""
SKIP_BACKUP="false"
ENV_FILE="/etc/gm_cms.env"
MIGRATOR_ENV="/etc/gm_cms-migrator.env"
BACKUP_DIR="/var/backups/gm_cms"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --prefix) PREFIX="$2"; shift 2 ;;
    --package) PACKAGE="$2"; shift 2 ;;
    --skip-backup) SKIP_BACKUP="true"; shift ;;
    *) echo "未知参数: $1" >&2; exit 2 ;;
  esac
done

[[ "$(id -u)" == "0" ]] || { echo "请使用 root 执行" >&2; exit 1; }
[[ -n "$PACKAGE" && -e "$PACKAGE" ]] || { echo "必须通过 --package 指定离线包（目录或 tar.gz）" >&2; exit 1; }
[[ -x "$PREFIX/bin/gm_cms" ]] || { echo "未发现已安装服务: $PREFIX/bin/gm_cms" >&2; exit 1; }

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

if [[ -d "$PACKAGE" ]]; then
  SRC="$(cd "$PACKAGE" && pwd)"
else
  echo "==> 解包 $PACKAGE"
  tar -C "$TMP" -xzf "$PACKAGE"
  SRC="$(find "$TMP" -maxdepth 1 -mindepth 1 -type d | head -n1)"
fi
[[ -x "$SRC/bin/gm_cms" && -f "$SRC/bin/gm_cms.sha256" ]] || { echo "离线包缺少 bin/gm_cms 或 SHA256 清单" >&2; exit 1; }

echo "==> 校验新二进制 SHA256"
( cd "$SRC" && sha256sum -c bin/gm_cms.sha256 )

NEW_VER="$("$SRC/bin/gm_cms" version | awk '{print $2}')"
OLD_VER="$("$PREFIX/bin/gm_cms" version 2>/dev/null | awk '{print $2}')"
OLD_VER="${OLD_VER:-unknown}"
echo "==> 升级版本: $OLD_VER -> $NEW_VER"

if [[ "$SKIP_BACKUP" != "true" && -x "$SCRIPT_DIR/backup.sh" ]]; then
  echo "==> 升级前备份"
  "$SCRIPT_DIR/backup.sh" --prefix "$PREFIX" --out "$BACKUP_DIR"
fi

OLD_BIN="$PREFIX/bin/gm_cms.rollback-$OLD_VER"
cp -a "$PREFIX/bin/gm_cms" "$OLD_BIN"
chmod 0755 "$OLD_BIN"

echo "==> 停止服务"
systemctl stop gm_cms

restore_old() {
  echo "==> 回退到旧版本 $OLD_VER"
  install -m 0755 -o gmcms -g gmcms "$OLD_BIN" "$PREFIX/bin/gm_cms"
  systemctl start gm_cms || true
  sleep 2
  systemctl --no-pager --lines=20 status gm_cms || true
  echo "回退完成。数据库结构保持已迁移状态；如需回退数据请使用 backup 归档执行 restore.sh。" >&2
}

echo "==> 安装新版本文件"
install -m 0755 -o gmcms -g gmcms "$SRC/bin/gm_cms" "$PREFIX/bin/gm_cms"
TEMPLATE="$PREFIX/manifest/config/config.example.yaml"
if [[ -f "$SRC/manifest/config/config.example.yaml" ]]; then
  install -m 0644 -o gmcms -g gmcms "$SRC/manifest/config/config.example.yaml" "$TEMPLATE"
fi
# 既有 config.yaml 必须与新版模板合并（N-01）：RC1/RC2 的配置缺少
# server.trustedProxies 等新键，直接沿用会导致新版本启动失败。
CONFIG="$PREFIX/manifest/config/config.yaml"
if [[ -f "$CONFIG" && -f "$TEMPLATE" ]]; then
  CONFIG_BAK="$CONFIG.bak-$(date +%Y%m%d%H%M%S)"
  echo "==> 备份并合并现有配置（新增项追加，既有值保持不变）"
  cp -a "$CONFIG" "$CONFIG_BAK"
  chown gmcms:gmcms "$CONFIG" "$TEMPLATE"
  chmod 0600 "$CONFIG"
  chmod 0644 "$TEMPLATE"
  # 模板必须使用 $PREFIX 下的副本：--package 解包目录常为 0700，运行账号
  # gmcms 无法遍历，直接读 $SRC 会因 permission denied 导致升级失败。
  if ! runuser -u gmcms -- "$PREFIX/bin/gm_cms" config-migrate \
      --path "$CONFIG" --template "$TEMPLATE"; then
    echo "配置合并失败，恢复原配置并回退二进制" >&2
    install -m 0600 -o gmcms -g gmcms "$CONFIG_BAK" "$CONFIG"
    restore_old
    exit 1
  fi
  echo "==> 合并后配置差异（原配置备份: $CONFIG_BAK）"
  diff -u "$CONFIG_BAK" "$CONFIG" || true
fi
if [[ -f "$SRC/contracts/openapi.yaml" ]]; then
  install -m 0644 "$SRC/contracts/openapi.yaml" "$PREFIX/contracts/openapi.yaml"
fi
if [[ -f "$SRC/manifest/brand.json" ]]; then
  install -m 0644 "$SRC/manifest/brand.json" "$PREFIX/manifest/brand.json"
fi
if [[ -f "$SRC/LICENSE" ]]; then
  install -m 0644 "$SRC/LICENSE" "$PREFIX/LICENSE"
fi
FRONTEND_SRC=""
if [[ -f "$SRC/frontend/dist/index.html" ]]; then
  FRONTEND_SRC="$SRC/frontend/dist"
elif [[ -f "$SRC/frontend/index.html" ]]; then
  FRONTEND_SRC="$SRC/frontend"
fi
if [[ -z "$FRONTEND_SRC" ]]; then
  echo "离线包缺少前端产物（frontend/index.html 或 frontend/dist/index.html）" >&2
  restore_old
  exit 1
fi
install -d -m 0755 -o gmcms -g gmcms "$PREFIX/frontend"
cp -a "$FRONTEND_SRC/." "$PREFIX/frontend/"
FE_COUNT="$(find "$PREFIX/frontend" -type f | wc -l)"
FE_EXPECTED="${GM_FRONTEND_FILE_COUNT:-74}"
if [[ "$FE_COUNT" -lt "$FE_EXPECTED" ]]; then
  echo "前端文件不完整: $FE_COUNT 个，期望至少 $FE_EXPECTED 个" >&2
  restore_old
  exit 1
fi
echo "==> 前端静态文件: $FE_COUNT 个"
if [[ -d "$SRC/docs" ]]; then
  install -d -m 0755 "$PREFIX/docs"
  cp -a "$SRC/docs/." "$PREFIX/docs/"
fi
if [[ -f "$SRC/deploy/gm_cms.service" ]]; then
  sed "s|/opt/gm_cms|${PREFIX}|g" "$SRC/deploy/gm_cms.service" > /etc/systemd/system/gm_cms.service
  systemctl daemon-reload
fi
chown -R gmcms:gmcms "$PREFIX/frontend" "$PREFIX/docs" "$PREFIX/manifest" "$PREFIX/contracts" 2>/dev/null || true

echo "==> 执行数据库迁移（仅 migrate up，使用迁移账号）"
DB_ENV="$ENV_FILE"
[[ -r "$MIGRATOR_ENV" ]] && DB_ENV="$MIGRATOR_ENV"
if [[ -r "$DB_ENV" ]]; then
  set -a
  # shellcheck disable=SC1090
  . "$DB_ENV"
  set +a
fi
if ! ( cd "$PREFIX" && runuser -u gmcms --preserve-environment -- "$PREFIX/bin/gm_cms" migrate up ); then
  echo "迁移失败，开始回退二进制" >&2
  restore_old
  exit 1
fi

echo "==> 启动新版本"
systemctl start gm_cms
sleep 3
HEALTH="$(curl -fsS --max-time 5 "http://127.0.0.1:8080/healthz" 2>/dev/null || true)"
if ! echo "$HEALTH" | grep -q '"status":"ok"'; then
  echo "健康检查失败: $HEALTH" >&2
  restore_old
  exit 1
fi

echo "============================================================"
echo " 升级完成: $OLD_VER -> $NEW_VER"
echo " 审计链校验: $PREFIX/bin/gm_cms audit-verify"
echo " 回滚二进制: install -m 0755 $OLD_BIN $PREFIX/bin/gm_cms && systemctl restart gm_cms"
echo " 数据回滚: ./deploy/restore.sh --backup $BACKUP_DIR/gm_cms-backup-*.tar.gz"
echo "============================================================"
