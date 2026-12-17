#!/usr/bin/env bash
# 麒麟 / 通用 Linux 离线安装脚本（amd64 / arm64）。
# 需 root 执行；可在离线包根目录或任意目录调用。
# 用法:
#   ./deploy/install.sh --db-pass '强口令' [--prefix /opt/gm_cms] [--db-host 127.0.0.1]
#                       [--db-port 3306] [--db-name gm_cms] [--db-user gm_app]
#                       [--db-client /opt/mysql/bin/mariadb] [--db-socket /tmp/mysql.sock]
#                       [--env test] [--skip-db] [--trust-proxy]
#                       [--trusted-proxies 127.0.0.1/32,::1/128]
# 说明:
#   - 不访问网络；MariaDB 介质如随包提供，需由部署方先行安装并启动。
#   - 安装前校验 bin/gm_cms 的 SHA256（manifest 由 build-offline.sh 生成）。
#   - 数据库客户端按以下顺序探测：--db-client、PATH 中的 mariadb/mysql、
#     /opt/mysql/bin/mariadb、/usr/local/mysql/bin/mariadb、/opt/mariadb*/bin/mariadb；
#     因此按 deploy/mariadb/README.md 安装 bintar 后无需修改 PATH。
#   - --db-socket 透传客户端 -S 参数，适配非默认 socket 路径或多实例。
#   - --prefix 会同步替换 systemd 单元中的路径，确保声明与真实安装目录一致。
#   - 未检测到 systemd（/run/systemd/system 不存在，如容器/CI）时跳过 unit 安装与
#     服务启动，但安装视为成功（exit 0），并打印手工启动命令与后续步骤。
#   - 数据库与应用账号在此创建，随后由 Web 安装向导完成建表、种子与初始管理员。
#   - 默认 --env test：开发/测试使用软件密码模块，符合“生产模式拒绝软实现”的口径；
#     正式生产需完成密码设备接入后使用 --env prod。
set -euo pipefail

# install_frontend copies the packaged SPA into the install prefix.
# The offline package stores the build output directly under frontend/, while a
# source checkout keeps it under frontend/dist/. Both layouts are accepted; a
# missing or empty frontend aborts the install instead of silently continuing.
install_frontend() {
  local root="$1" prefix="$2"
  local src=""
  if [[ -f "$root/frontend/dist/index.html" ]]; then
    src="$root/frontend/dist"
  elif [[ -f "$root/frontend/index.html" ]]; then
    src="$root/frontend"
  fi
  if [[ -z "$src" ]]; then
    echo "错误: 未找到前端产物（期望 $root/frontend/index.html 或 $root/frontend/dist/index.html）" >&2
    return 1
  fi
  install -d -m 0755 "$prefix/frontend"
  cp -a "$src/." "$prefix/frontend/"
  local count
  count="$(find "$prefix/frontend" -type f | wc -l)"
  if [[ "$count" -eq 0 ]]; then
    echo "错误: $prefix/frontend 为空，安装中止" >&2
    return 1
  fi
  local entries
  entries="$(find "$prefix/frontend" | wc -l)"
  echo "前端静态文件: $count 个，目录条目 $entries 个 -> $prefix/frontend"
}

# discover_db_client prints the first usable MariaDB/MySQL client. Besides PATH
# it covers the bintar layout documented in deploy/mariadb/README.md, so that a
# deployment following that guide does not have to modify PATH.
discover_db_client() {
  local explicit="$1"
  local candidate
  if [[ -n "$explicit" ]]; then
    [[ -x "$explicit" ]] || {
      echo "错误: --db-client 指定的客户端不存在或不可执行: $explicit" >&2
      return 1
    }
    printf '%s\n' "$explicit"
    return 0
  fi
  local globbed=()
  shopt -s nullglob
  globbed=(/opt/mariadb-*/bin/mariadb /opt/mysql-*/bin/mariadb /usr/local/mariadb-*/bin/mariadb)
  shopt -u nullglob
  for candidate in \
    "$(command -v mariadb 2>/dev/null || true)" \
    "$(command -v mysql 2>/dev/null || true)" \
    /opt/mysql/bin/mariadb \
    /usr/local/mysql/bin/mariadb \
    /usr/local/mariadb/bin/mariadb \
    /opt/mariadb/bin/mariadb \
    "${globbed[@]}"; do
    if [[ -n "$candidate" && -x "$candidate" ]]; then
      printf '%s\n' "$candidate"
      return 0
    fi
  done
  return 1
}

# print_manual_start documents how to run the service without systemd. The env
# file is root-only, so it is sourced by root and started as the service user
# with environment preserved.
print_manual_start() {
  local prefix="$1"
  cat <<EOF
未检测到 systemd（/run/systemd/system 不存在），已跳过 systemd 单元安装与服务启动。
数据库、配置文件与库结构均已完成，安装视为成功。请按下列步骤继续：

  1) 启动服务（前台运行，便于查看日志；生产建议自行注册进程守护）：
     sudo bash -c 'set -a; . /etc/gm_cms.env; set +a; cd ${prefix}; \\
       exec runuser -u gmcms -- ./bin/gm_cms serve -c ${prefix}/manifest/config/config.yaml'

  2) 通过 nginx（或前端静态服务）访问 https://<域名>/install 完成安装向导；
     后端 :8080 为纯 API，直连 /install 会返回 404。

  3) 安装完成后回收迁移账号 DDL 权限，并删除 ${prefix}/data/install.token。

  4) 在具备 systemd 的目标机上，可直接使用包内
     deploy/gm_cms.service 与 --prefix ${prefix} 重新执行本脚本。
EOF
}

main() {
  local root prefix db_host db_port db_name db_user db_pass app_env skip_db trust_proxy trusted_proxies
  local migrator_user migrator_pass db_client_opt db_socket db_client have_systemd client_args
  root="$(cd "$(dirname "$0")/.." && pwd)"
  prefix="/opt/gm_cms"
  db_host="127.0.0.1"
  db_port="3306"
  db_name="gm_cms"
  db_user="gm_app"
  db_pass=""
  migrator_user=""
  migrator_pass=""
  db_client_opt=""
  db_socket=""
  app_env="test"
  skip_db="false"
  trust_proxy="false"
  trusted_proxies="127.0.0.1/32,::1/128"

  while [[ $# -gt 0 ]]; do
    case "$1" in
      --prefix) prefix="$2"; shift 2 ;;
      --db-host) db_host="$2"; shift 2 ;;
      --db-port) db_port="$2"; shift 2 ;;
      --db-name) db_name="$2"; shift 2 ;;
      --db-user) db_user="$2"; shift 2 ;;
      --db-pass) db_pass="$2"; shift 2 ;;
      --db-client) db_client_opt="$2"; shift 2 ;;
      --db-socket) db_socket="$2"; shift 2 ;;
      --env) app_env="$2"; shift 2 ;;
      --skip-db) skip_db="true"; shift ;;
      --trust-proxy) trust_proxy="true"; shift ;;
      --trusted-proxies) trusted_proxies="$2"; shift 2 ;;
      *) echo "未知参数: $1" >&2; exit 1 ;;
    esac
  done

  # systemd is optional: containers/CI commonly run without it. The install must
  # still complete successfully there and print manual start instructions.
  have_systemd="false"
  if [[ -d /run/systemd/system ]]; then have_systemd="true"; fi

  [[ "$(id -u)" == "0" ]] || { echo "请使用 root 执行" >&2; exit 1; }
  [[ -f "$root/bin/gm_cms" ]] || { echo "缺少 $root/bin/gm_cms，请在离线包内执行" >&2; exit 1; }
  [[ -f "$root/bin/gm_cms.sha256" ]] || { echo "缺少 $root/bin/gm_cms.sha256，无法校验二进制完整性" >&2; exit 1; }
  [[ -f "$root/frontend/index.html" || -f "$root/frontend/dist/index.html" ]] || {
    echo "缺少前端产物，离线包不完整（$root/frontend）" >&2
    exit 1
  }

  echo "==> 校验二进制 SHA256"
  ( cd "$root" && sha256sum -c bin/gm_cms.sha256 )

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

  if [[ -f "$prefix/data/install.lock" ]]; then
    echo "检测到 $prefix/data/install.lock，系统已安装，拒绝重复部署" >&2
    exit 1
  fi

  if ! getent group gmcms >/dev/null; then groupadd --system gmcms; fi
  if ! id gmcms >/dev/null 2>&1; then
    useradd --system --gid gmcms --home-dir "$prefix" --shell /sbin/nologin gmcms
  fi

  echo "==> 安装到 $prefix"
  install -d -m 0750 -o gmcms -g gmcms "$prefix"
  install -d -m 0700 -o gmcms -g gmcms "$prefix/data" "$prefix/data/keys"
  install -d -m 0755 -o gmcms -g gmcms "$prefix/bin" "$prefix/manifest/config" "$prefix/contracts" \
    "$prefix/frontend" "$prefix/deploy/nginx" "$prefix/docs"
  install -m 0755 -o gmcms -g gmcms "$root/bin/gm_cms" "$prefix/bin/gm_cms"
  install -m 0644 "$root/manifest/config/config.example.yaml" "$prefix/manifest/config/config.yaml"
  install -m 0644 "$root/contracts/openapi.yaml" "$prefix/contracts/openapi.yaml"

  if [[ -f "$root/manifest/brand.json" ]]; then
    install -m 0644 "$root/manifest/brand.json" "$prefix/manifest/brand.json"
  fi
  if [[ -f "$root/LICENSE" ]]; then
    install -m 0644 "$root/LICENSE" "$prefix/LICENSE"
  fi
  if [[ -f "$root/deploy/nginx/gm-cms.conf" ]]; then
    install -m 0644 "$root/deploy/nginx/gm-cms.conf" "$prefix/deploy/nginx/gm-cms.conf"
  fi

  install_frontend "$root" "$prefix"

  if [[ -d "$root/docs" ]]; then
    cp -a "$root/docs/." "$prefix/docs/"
  fi

  if [[ "$have_systemd" == "true" ]]; then
    # systemd 单元中的路径必须与 --prefix 一致。
    sed "s|/opt/gm_cms|${prefix}|g" "$root/deploy/gm_cms.service" > /etc/systemd/system/gm_cms.service
    chmod 0644 /etc/systemd/system/gm_cms.service
  fi

  if [[ -z "$db_pass" ]]; then
    db_pass="$(head -c 24 /dev/urandom | base64 | tr -d '/+=' | cut -c1-24)"
    echo "已生成数据库口令: $db_pass"
  fi
  migrator_user="${db_user}_migrator"
  migrator_pass="$(head -c 24 /dev/urandom | base64 | tr -d '/+=' | cut -c1-24)"

  if [[ "$skip_db" != "true" ]]; then
    db_client="$(discover_db_client "$db_client_opt")" || {
      echo "缺少 MariaDB/MySQL 客户端：请把客户端加入 PATH、安装到 /opt/mysql/bin，" >&2
      echo "或用 --db-client /path/to/mariadb 指定（见 deploy/mariadb/README.md）。" >&2
      exit 1
    }
    client_args=(--protocol=socket -uroot)
    if [[ -n "$db_socket" ]]; then
      client_args+=(--socket="$db_socket")
      echo "使用数据库 socket: $db_socket"
    fi
    echo "==> 初始化数据库与最小权限账号（运行账号仅 DML，迁移账号独立 DDL；客户端: $db_client）"
    "$db_client" "${client_args[@]}" <<SQL
CREATE DATABASE IF NOT EXISTS \`${db_name}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci;
CREATE USER IF NOT EXISTS '${db_user}'@'${db_host}' IDENTIFIED BY '${db_pass}';
ALTER USER '${db_user}'@'${db_host}' IDENTIFIED BY '${db_pass}';
REVOKE ALL PRIVILEGES, GRANT OPTION FROM '${db_user}'@'${db_host}';
GRANT SELECT, INSERT, UPDATE, DELETE ON \`${db_name}\`.* TO '${db_user}'@'${db_host}';
CREATE USER IF NOT EXISTS '${migrator_user}'@'${db_host}' IDENTIFIED BY '${migrator_pass}';
ALTER USER '${migrator_user}'@'${db_host}' IDENTIFIED BY '${migrator_pass}';
REVOKE ALL PRIVILEGES, GRANT OPTION FROM '${migrator_user}'@'${db_host}';
GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, INDEX, DROP, REFERENCES, EVENT, LOCK TABLES ON \`${db_name}\`.* TO '${migrator_user}'@'${db_host}';
FLUSH PRIVILEGES;
SQL
  fi

  cat > /etc/gm_cms.env <<ENV
GM_ENV=${app_env}
GM_DB_HOST=${db_host}
GM_DB_PORT=${db_port}
GM_DB_NAME=${db_name}
GM_DB_USER=${db_user}
GM_DB_PASS=${db_pass}
GM_CRYPTO_KEY_DIR=${prefix}/data/keys
GM_DATA_DIR=${prefix}/data
GM_TRUST_PROXY=${trust_proxy}
GM_TRUSTED_PROXIES=${trusted_proxies}
ENV
  chmod 0600 /etc/gm_cms.env
  chown root:root /etc/gm_cms.env

  # 迁移账号口令单独保存为 root-only 文件，仅用于结构升级。
  cat > /etc/gm_cms-migrator.env <<ENV
GM_ENV=${app_env}
GM_DB_HOST=${db_host}
GM_DB_PORT=${db_port}
GM_DB_NAME=${db_name}
GM_DB_USER=${migrator_user}
GM_DB_PASS=${migrator_pass}
GM_CRYPTO_KEY_DIR=${prefix}/data/keys
GM_DATA_DIR=${prefix}/data
ENV
  chmod 0600 /etc/gm_cms-migrator.env
  chown root:root /etc/gm_cms-migrator.env

  # 安装向导以运行账号（仅 DML）执行种子写入，因此结构迁移先由迁移账号完成。
  echo "==> 以迁移账号预建库结构"
  set -a
  # shellcheck disable=SC1091
  . /etc/gm_cms-migrator.env
  set +a
  "$prefix/bin/gm_cms" migrate up -c "$prefix/manifest/config/config.yaml"

  chown -R gmcms:gmcms "$prefix"

  if [[ "$have_systemd" == "true" ]]; then
    systemctl daemon-reload
    systemctl enable gm_cms >/dev/null
    systemctl restart gm_cms

    sleep 2
    if ! systemctl is-active --quiet gm_cms; then
      echo "服务启动失败，请查看 journalctl -u gm_cms -n 100" >&2
      exit 1
    fi
  fi

  echo "============================================================"
  echo " 部署完成。安装令牌位于: $prefix/data/install.token"
  echo " 安装向导: 经 nginx（或前端静态服务）访问 https://<域名>/install"
  echo " 后端 :8080 为纯 API，直连 /install 会返回 404"
  echo " 数据库运行账号: $db_user（口令见 /etc/gm_cms.env）"
  echo " 数据库迁移账号: $migrator_user（口令见 /etc/gm_cms-migrator.env，仅升级时使用）"
  echo " 前端静态文件: $prefix/frontend（nginx 示例见 $prefix/deploy/nginx/gm-cms.conf）"
  echo " nginx 若报 403: 将 nginx 运行用户加入 gmcms 组（见 docs/deployment.md 第 6 节）"
  echo " 安装完成后请回收数据库 DDL 权限并删除安装令牌文件。"
  echo "============================================================"

  if [[ "$have_systemd" != "true" ]]; then
    print_manual_start "$prefix"
  fi
}

# Sourcing this file (e.g. from a packaging test) only defines the helpers.
if [[ "${BASH_SOURCE[0]}" == "$0" ]]; then
  main "$@"
fi
