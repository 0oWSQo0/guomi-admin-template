#!/usr/bin/env bash
# 麒麟 V10 SP3 部署后核验：系统、架构、数据库、服务、接口与审计链。
# 用法: ./deploy/kylin-verify.sh [--base-url http://127.0.0.1:8080] [--prefix /opt/gm_cms]
set -uo pipefail

BASE_URL="http://127.0.0.1:8080"
PREFIX="/opt/gm_cms"
while [[ $# -gt 0 ]]; do
  case "$1" in
    --base-url) BASE_URL="$2"; shift 2 ;;
    --prefix) PREFIX="$2"; shift 2 ;;
    *) echo "未知参数: $1" >&2; exit 2 ;;
  esac
done

FAIL=0
pass() { echo "PASS  $*"; }
fail() { echo "FAIL  $*"; FAIL=$((FAIL+1)); }
warn() { echo "WARN  $*"; }

# 服务配置按 cwd 解析 manifest/config/config.yaml。无论从哪个目录调用，
# 都切到安装目录，避免 audit-verify 等命令因找不到配置而误报。
if [[ -d "$PREFIX" ]]; then
  cd "$PREFIX"
else
  fail "缺少安装目录 $PREFIX"
fi

# 1. 操作系统
if [[ -r /etc/os-release ]] && grep -qiE 'kylin|麒麟' /etc/os-release; then
  pass "操作系统: $(. /etc/os-release; echo "${PRETTY_NAME:-Kylin}")"
else
  warn "未检测到麒麟标识（非麒麟环境仅作功能验证）"
fi

# 2. 架构
case "$(uname -m)" in
  x86_64|aarch64) pass "CPU 架构: $(uname -m)" ;;
  *) fail "不支持的架构: $(uname -m)" ;;
esac

# 3. glibc
GLIBC="$(getconf GNU_LIBC_VERSION 2>/dev/null | awk '{print $2}')"
if [[ -n "$GLIBC" ]]; then
  pass "glibc: $GLIBC"
else
  warn "无法读取 glibc 版本"
fi

# 4. 二进制
if [[ -x "$PREFIX/bin/gm_cms" ]]; then
  if "$PREFIX/bin/gm_cms" version; then pass "服务二进制可执行"; else fail "服务二进制执行失败"; fi
else
  fail "缺少 $PREFIX/bin/gm_cms"
fi

# 5. MariaDB
if command -v mariadb >/dev/null || command -v mysql >/dev/null; then
  CLIENT="$(command -v mariadb || command -v mysql)"
  VER="$("$CLIENT" --version 2>/dev/null || true)"
  if echo "$VER" | grep -qE '1[0-9]\.[0-9]+'; then
    pass "数据库客户端: $VER"
  else
    warn "数据库客户端版本待确认: $VER"
  fi
else
  warn "未找到 mariadb/mysql 客户端，跳过数据库版本检查"
fi

# 6. systemd 服务
if command -v systemctl >/dev/null; then
  if systemctl is-active --quiet gm_cms; then pass "systemd 服务 gm_cms 运行中"; else fail "systemd 服务 gm_cms 未运行"; fi
fi

# 7. 健康检查
HEALTH="$(curl -fsS --max-time 5 "$BASE_URL/healthz" 2>/dev/null || true)"
if echo "$HEALTH" | grep -q '"status":"ok"'; then
  pass "健康检查 $BASE_URL/healthz"
elif echo "$HEALTH" | grep -q '"status"'; then
  warn "服务可达但数据库未就绪: $HEALTH"
else
  fail "健康检查不可达: $BASE_URL/healthz"
fi

# 8. 安装状态
STATUS="$(curl -fsS --max-time 5 "$BASE_URL/install/status" 2>/dev/null || true)"
if echo "$STATUS" | grep -q '"installed":true'; then
  pass "系统已安装"
elif echo "$STATUS" | grep -q '"installed":false'; then
  warn "系统尚未安装（安装令牌见 $PREFIX/data/install.token）"
else
  fail "无法读取安装状态"
fi

# 9. 安装入口关闭
CODE="$(curl -s -o /dev/null -w '%{http_code}' --max-time 5 -X POST "$BASE_URL/install/run" -H 'Content-Type: application/json' -d '{}' || true)"
if [[ "$CODE" == "410" || "$CODE" == "503" || "$CODE" == "403" ]]; then
  pass "安装入口受控（HTTP $CODE）"
else
  warn "安装入口返回 HTTP $CODE，请确认已安装后应返回 410"
fi

# 10. 审计链
if [[ -f /etc/gm_cms.env ]]; then
  # shellcheck disable=SC1091
  set -a; . /etc/gm_cms.env; set +a
  if "$PREFIX/bin/gm_cms" audit-verify >/dev/null 2>&1; then
    pass "审计链校验通过"
  else
    fail "审计链校验失败，请执行 gm_cms audit-verify 查看详情"
  fi
else
  warn "缺少 /etc/gm_cms.env，跳过审计链校验"
fi

echo "----------------------------------------"
if (( FAIL > 0 )); then
  echo "核验失败项: $FAIL"
  exit 1
fi
echo "核验通过"
