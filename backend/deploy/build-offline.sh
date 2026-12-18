#!/usr/bin/env bash
# 构建 V1.0.4 离线部署包（amd64 / arm64）。
# 用法: ./deploy/build-offline.sh
# 可选环境变量:
#   MARIADB_DIR  存放 MariaDB 10.11/11.4 介质的目录；提供后一并打入离线包（完整包）
#                amd64: mariadb-*-linux-systemd-x86_64.tar.gz
#                arm64: mariadb-*-linux-systemd-aarch64.tar.gz 或
#                       mariadb-*-rhel-8-aarch64-rpms.tar（官方 ARM64 RPM 包集合）
#   DIST         输出目录，默认 dist/offline
#   PKG_SUFFIX   包名后缀，完整包建议设为 -full，例如 gm_cms-1.0.4-linux-amd64-full.tar.gz
#   FRONTEND_DIST 前端构建产物目录，默认 ../frontend/dist
#   HSM_VENDOR_DIR 已校验的厂商库目录（<vendor>/hsm.json + lib/*.so）；
#                提供后复制到包内 vendor/hsm/ 并生成独立 SHA256SUMS
# 前置条件:
#   - Go 工具链可用；
#   - 已在前端目录执行 npm ci && npm run build（或提前准备 FRONTEND_DIST）。
set -euo pipefail

# 固定时间与时区，配合 tar/binary 参数保证可复现。
export TZ=UTC
export SOURCE_DATE_EPOCH=0

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
REPO="$(cd "$ROOT/.." && pwd)"
VERSION="$(cd "$ROOT" && go run ./cmd/server version | awk '{print $2}')"
DIST="${DIST:-$ROOT/dist/offline}"
SUFFIX="${PKG_SUFFIX:-}"
FRONTEND_DIST="${FRONTEND_DIST:-$REPO/frontend/dist}"
cd "$ROOT"

command -v go >/dev/null || { echo "缺少 go 工具链" >&2; exit 1; }
[[ -f "$FRONTEND_DIST/index.html" ]] || {
  echo "缺少前端构建产物 $FRONTEND_DIST；请先执行 (cd frontend && npm ci && npm run build)" >&2
  exit 1
}
[[ -f "$REPO/LICENSE" ]] || { echo "缺少仓库根目录 LICENSE" >&2; exit 1; }

# 预热模块缓存（含 SQLite 纯 Go 驱动），保证离线构建可重复。
go mod download

rm -rf "$DIST"
mkdir -p "$DIST"

for arch in amd64 arm64; do
  name="gm_cms-${VERSION}-linux-${arch}${SUFFIX}"
  out="$DIST/$name"
  mkdir -p "$out"/{bin,manifest/config,deploy/mariadb,deploy/nginx,contracts,docs,frontend}
  echo "==> 构建 $name"
  # 可复现构建：去除 VCS 信息与 build id，固定路径（-trimpath）。
  CGO_ENABLED=0 GOOS=linux GOARCH="$arch" go build -trimpath -buildvcs=false \
    -ldflags "-s -w -buildid=" -o "$out/bin/gm_cms" ./cmd/server

  cp deploy/gm_cms.service deploy/install.sh deploy/kylin-verify.sh \
     deploy/upgrade.sh deploy/rollback.sh deploy/backup.sh deploy/restore.sh "$out/deploy/"
  cp deploy/nginx/gm-cms.conf "$out/deploy/nginx/"
  cp deploy/mariadb/init.sql "$out/deploy/mariadb/"
  cp deploy/mariadb/README.md "$out/deploy/mariadb/"
  cp manifest/config/config.yaml "$out/manifest/config/config.example.yaml"
  cp manifest/brand.json "$out/manifest/brand.json"
  cp contracts/openapi.yaml "$out/contracts/"
  cp "$REPO/LICENSE" "$out/LICENSE"
  cp docs/*.md "$out/docs/"
  cp "$REPO"/docs/*.md "$out/docs/"
  cp "$REPO"/docs/sbom-*.json "$out/docs/"
  cp "$REPO/CHANGELOG.md" "$out/docs/"
  cp -a "$FRONTEND_DIST/." "$out/frontend/"
  chmod 0755 "$out/bin/gm_cms" "$out/deploy/install.sh" "$out/deploy/kylin-verify.sh" \
    "$out/deploy/upgrade.sh" "$out/deploy/rollback.sh" "$out/deploy/backup.sh" "$out/deploy/restore.sh"

  if [[ -n "${HSM_VENDOR_DIR:-}" ]]; then
    [[ -d "$HSM_VENDOR_DIR" ]] || { echo "HSM_VENDOR_DIR 不存在: $HSM_VENDOR_DIR" >&2; exit 1; }
    mkdir -p "$out/vendor/hsm"
    cp -a "$HSM_VENDOR_DIR/." "$out/vendor/hsm/"
    (
      cd "$out/vendor/hsm"
      find . -type f ! -name SHA256SUMS -print0 | sort -z | xargs -0 sha256sum > SHA256SUMS
    )
  else
    echo "提示: 未设置 HSM_VENDOR_DIR，离线包不含厂商密码设备库"
  fi

  if [[ -n "${MARIADB_DIR:-}" ]]; then
    shopt -s nullglob
    case "$arch" in
      amd64) files=( "$MARIADB_DIR"/mariadb-11.4.*-linux-systemd-x86_64.tar.gz \
                     "$MARIADB_DIR"/mariadb-10.11.*-linux-systemd-x86_64.tar.gz ) ;;
      arm64) files=( "$MARIADB_DIR"/mariadb-11.4.*-linux-systemd-aarch64.tar.gz \
                     "$MARIADB_DIR"/mariadb-10.11.*-linux-systemd-aarch64.tar.gz \
                     "$MARIADB_DIR"/mariadb-11.4.*-rhel-8-aarch64-rpms.tar \
                     "$MARIADB_DIR"/mariadb-10.11.*-rhel-8-aarch64-rpms.tar ) ;;
    esac
    shopt -u nullglob
    if (( ${#files[@]} == 0 )); then
      echo "警告: 未找到 $arch 对应的 MariaDB 离线包（10.11/11.4 systemd tar.gz），离线部署将缺少数据库介质" >&2
    else
      cp "${files[@]}" "$out/deploy/mariadb/"
    fi
  else
    echo "提示: 未设置 MARIADB_DIR，离线包不含 MariaDB 介质（介质要求见 deploy/mariadb/README.md）"
  fi

  (
    cd "$out/deploy/mariadb"
    shopt -s nullglob
    media=( ./*.tar.gz ./*.tar )
    shopt -u nullglob
    if (( ${#media[@]} > 0 )); then sha256sum "${media[@]}" > SHA256SUMS; fi
  )

  ( cd "$out" && sha256sum bin/gm_cms > bin/gm_cms.sha256 )
  ( cd "$out" && find . -type f ! -name SHA256SUMS -print0 | sort -z | xargs -0 sha256sum > SHA256SUMS )

  # 固定 tar 元数据（mtime/owner/sort），使同一输入可得到相同归档哈希。
  tar --sort=name --mtime='@0' --owner=0 --group=0 --numeric-owner --format=gnu \
    -C "$DIST" -czf "$DIST/$name.tar.gz" "$name"
  ( cd "$DIST" && sha256sum "$name.tar.gz" >> SHA256SUMS )
done

echo "离线包输出: $DIST"
ls -lh "$DIST"/*.tar.gz
echo "校验清单: $DIST/SHA256SUMS"
