#!/usr/bin/env bash
# 构建 M2-S1 离线部署包（x86_64 / aarch64）。
# 用法: ./deploy/build-offline.sh
# 可选环境变量:
#   MARIADB_DIR  存放 mariadb-11.4.*-linux-*.tar.gz 的目录；提供后会一并打入离线包
#   DIST         输出目录，默认 dist/offline
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
VERSION="$(cd "$ROOT" && go run ./cmd/server version | awk '{print $2}')"
DIST="${DIST:-$ROOT/dist/offline}"
cd "$ROOT"

command -v go >/dev/null || { echo "缺少 go 工具链" >&2; exit 1; }
# 预热模块缓存（含 SQLite 纯 Go 驱动），保证离线构建可重复。
go mod download

rm -rf "$DIST"
mkdir -p "$DIST"

for arch in amd64 arm64; do
  name="gm_cms-${VERSION}-linux-${arch}"
  out="$DIST/$name"
  mkdir -p "$out"/{bin,manifest/config,deploy/mariadb,contracts,docs}
  echo "==> 构建 $name"
  CGO_ENABLED=0 GOOS=linux GOARCH="$arch" go build -trimpath -ldflags "-s -w" -o "$out/bin/gm_cms" ./cmd/server
  cp deploy/gm_cms.service "$out/deploy/"
  cp deploy/install.sh "$out/deploy/"
  cp deploy/kylin-verify.sh "$out/deploy/"
  cp deploy/mariadb/init.sql "$out/deploy/mariadb/"
  cp manifest/config/config.yaml "$out/manifest/config/config.example.yaml"
  cp contracts/openapi.yaml "$out/contracts/"
  cp docs/dependency-admission.md "$out/docs/"
  cp docs/m2-security.md "$out/docs/"
  chmod 0755 "$out/bin/gm_cms" "$out/deploy/install.sh" "$out/deploy/kylin-verify.sh"
  (cd "$out" && sha256sum bin/gm_cms > bin/gm_cms.sha256)

  if [[ -n "${MARIADB_DIR:-}" ]]; then
    case "$arch" in
      amd64) pattern="mariadb-11.4.*-linux-systemd-x86_64.tar.gz" ;;
      arm64) pattern="mariadb-11.4.*-linux-systemd-aarch64.tar.gz" ;;
    esac
    shopt -s nullglob
    files=( "$MARIADB_DIR"/$pattern )
    shopt -u nullglob
    if (( ${#files[@]} == 0 )); then
      echo "警告: 未找到 $arch 对应的 MariaDB 离线包（$pattern），离线部署将缺少数据库介质" >&2
    else
      cp "${files[0]}" "$out/deploy/mariadb/"
      (cd "$out/deploy/mariadb" && sha256sum ./*.tar.gz > SHA256SUMS)
    fi
  else
    echo "提示: 未设置 MARIADB_DIR，离线包不含 MariaDB 介质（由部署方提供 mariadb 11.4 tar.gz）"
  fi

  tar -C "$DIST" -czf "$DIST/$name.tar.gz" "$name"
  (cd "$DIST" && sha256sum "$name.tar.gz" >> SHA256SUMS)
done

echo "离线包输出: $DIST"
ls -lh "$DIST"/*.tar.gz
