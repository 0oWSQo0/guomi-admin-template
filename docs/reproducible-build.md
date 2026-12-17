# 可复现构建说明（V1.0.4）

## 1. 结论

RC4 起离线包采用确定性构建：同一源码、同一 `go.mod`/`package-lock.json`、同一
工具链与 GNU tar 环境下，重复构建得到**相同的 tar.gz 与 SHA256**。

验证方法：

```bash
cd backend
./deploy/build-offline.sh
sha256sum dist/offline/*.tar.gz > /tmp/build1.sha
./deploy/build-offline.sh
sha256sum dist/offline/*.tar.gz > /tmp/build2.sha
diff -u /tmp/build1.sha /tmp/build2.sha && echo REPRODUCIBLE

# 完整包同理（两次构建）
MARIADB_DIR="$PWD/dist/mariadb-media" PKG_SUFFIX=-full DIST="$PWD/dist/offline-full" \
  ./deploy/build-offline.sh
```

发布时已对精简包与完整包分别执行两次构建并比对一致；
`docs/artifacts-V1.0.4.sha256`（精简包）与 `docs/artifacts-V1.0.4-full.sha256`
（完整包）与重建结果一致。

## 2. 固定项

| 环节 | 措施 |
| --- | --- |
| Go 二进制 | `-trimpath`、`-buildvcs=false`、`-ldflags "-s -w -buildid="`；`CGO_ENABLED=0` |
| 工具链 | `go.mod` 固定 `go 1.26.0` + `toolchain go1.26.12` |
| 前端 | `npm ci` 严格按 `package-lock.json`；Vite 产物内容确定性 |
| 归档元数据 | `tar --sort=name --mtime='@0' --owner=0 --group=0 --numeric-owner --format=gnu` |
| 环境 | `TZ=UTC`、`SOURCE_DATE_EPOCH=0`、`umask` 由脚本创建目录/文件权限 |
| 清单 | 包内 `find ... | sort -z | xargs -0 sha256sum`，顺序稳定 |
| SBOM | `deploy/gen-sbom.py` 固定时间戳 `2026-12-16T00:00:00Z` 与 UUIDv5 |
| 文档 | 发布说明/文档不内嵌自身制品哈希，避免自引用漂移 |

## 3. 环境要求

字节级一致要求构建机满足：

- Go **1.26.12**（与 `go.mod` toolchain 一致）；
- Node.js 22 与仓库 `package-lock.json`（`npm ci`）；
- GNU tar ≥ 1.34、gzip（Debian 12/13、麒麟 V10 自带版本均满足）；
- 仓库路径不影响产物（`-trimpath`）。

跨操作系统或不同 gzip 实现可能产生不同的压缩字节；此时应固定构建镜像/容器，
或仅比对解包后的文件清单哈希。

## 4. 已知非确定性来源

- 若未使用 `npm ci` 而执行 `npm install`，可能解析到新版本依赖；
- 若构建机 Go 补丁版本不同，标准库代码可能变化；
- 若 tar 不支持 `--sort/--mtime`（如 busybox tar），归档元数据会不同；
- SBOM 的组件集合依赖 `go list -m all` 与 `package-lock.json`，变更依赖后需重新
  生成并提交。

## 5. 发布校验

```bash
cd backend/dist/offline
sha256sum -c SHA256SUMS
diff -u SHA256SUMS ../../docs/artifacts-V1.0.4.sha256

cd ../offline-full
sha256sum -c SHA256SUMS
# 只核对已发布的架构（V1.0.4 完整包仅发布 amd64）
grep amd64-full SHA256SUMS | diff -u - ../../docs/artifacts-V1.0.4-full.sha256
```

精简包两者应完全一致；完整包按已发布架构比对。离线包内 `SHA256SUMS` 覆盖除
自身外的全部文件，完整包另含 `deploy/mariadb/SHA256SUMS` 覆盖数据库介质。

### 依赖漏洞门禁

打包前先通过前端依赖审计（阈值：high / critical 即失败，覆盖 prod + dev）：

```bash
cd frontend
npm run audit:ci    # 非 0 退出码表示存在 high/critical，需修复或登记书面例外
```

说明与阈值定义见根目录 [README · 前端依赖审计](../README.md#前端依赖审计发布门禁)。
镜像源不支持审计接口时用 `AUDIT_REGISTRY=https://<registry> npm run audit:ci` 覆盖。

