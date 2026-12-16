#!/usr/bin/env bash
# 国密合规后台管理系统模板 V1.0.0-RC1 — 回滚脚本
# 默认只回退二进制（推荐）：数据库结构保持已迁移状态，迁移均为向前兼容的增量。
# 绝不把 `gm_cms migrate down` 作为默认回滚手段——Down 会删除表与数据。
# 仅当需要连同数据一起回到备份时点，才使用 --with-backup 触发 restore.sh。
# 用法:
#   sudo ./deploy/rollback.sh [--prefix /opt/gm_cms] [--to-version 1.0.0-M2]
#        [--with-backup /var/backups/gm_cms/gm_cms-backup-YYYYmmdd-HHMMSS.tar.gz] [--yes]
set -euo pipefail

PREFIX="/opt/gm_cms"
TO_VERSION=""
BACKUP=""
ASSUME_YES="false"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --prefix) PREFIX="$2"; shift 2 ;;
    --to-version) TO_VERSION="$2"; shift 2 ;;
    --with-backup) BACKUP="$2"; shift 2 ;;
    --yes|-y) ASSUME_YES="true"; shift ;;
    *) echo "未知参数: $1" >&2; exit 2 ;;
  esac
done

[[ "$(id -u)" == "0" ]] || { echo "请使用 root 执行" >&2; exit 1; }
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"

mapfile -t CANDIDATES < <(ls -1 "$PREFIX"/bin/gm_cms.rollback-* 2>/dev/null || true)
[[ ${#CANDIDATES[@]} -gt 0 ]] || { echo "未找到可回滚的旧版本二进制（$PREFIX/bin/gm_cms.rollback-*）" >&2; exit 1; }

if [[ -n "$TO_VERSION" ]]; then
  TARGET="$PREFIX/bin/gm_cms.rollback-$TO_VERSION"
  [[ -x "$TARGET" ]] || { echo "未找到版本 $TO_VERSION 的回滚二进制: $TARGET" >&2; exit 1; }
else
  TARGET="$(ls -1t "$PREFIX"/bin/gm_cms.rollback-* | head -n1)"
fi

echo "即将回滚到: $TARGET"
echo "当前版本: $("$PREFIX/bin/gm_cms" version 2>/dev/null || echo unknown)"
if [[ "$ASSUME_YES" != "true" ]]; then
  echo "输入 ROLLBACK 确认:"
  read -r answer
  [[ "$answer" == "ROLLBACK" ]] || { echo "已取消"; exit 1; }
fi

echo "==> 停止服务"
systemctl stop gm_cms

echo "==> 回退二进制"
install -m 0755 -o gmcms -g gmcms "$TARGET" "$PREFIX/bin/gm_cms"

if [[ -n "$BACKUP" ]]; then
  echo "==> 使用备份恢复数据（restore.sh 会重新启停服务）"
  "$SCRIPT_DIR/restore.sh" --prefix "$PREFIX" --backup "$BACKUP" --yes
  exit $?
fi

echo "==> 启动服务"
systemctl start gm_cms
sleep 2
if ! systemctl is-active --quiet gm_cms; then
  echo "服务启动失败，请查看 journalctl -u gm_cms -n 100" >&2
  exit 1
fi

echo "============================================================"
echo " 回滚完成: $("$PREFIX/bin/gm_cms" version)"
echo " 数据库结构未回退（未执行 migrate down）。"
echo " 如需回到备份时点: ./deploy/restore.sh --backup <归档> --yes"
echo "============================================================"
