# 第三方组件声明（V1.0.4）

本项目以 Apache License 2.0 发布，并包含以下第三方开源组件。完整传递依赖清单
见 [SBOM](sbom-V1.0.4.json)（CycloneDX 1.5，含 Go 模块与前端 npm 包）。

## 后端（Go）直接依赖

| 组件 | 版本 | 许可证 | 用途 |
| --- | --- | --- | --- |
| github.com/ebitengine/purego | v0.10.2 | Apache-2.0 | V1.1 迭代 0：无 cgo 的 dlopen/dlsym（仅 `hsm_purego` 构建标签） |
| github.com/emmansun/gmsm | v0.41.1 | MIT | SM2 / SM3 / SM4 / SM9 算法实现 |
| github.com/gogf/gf/v2 | v2.9.6 | MIT | Web、配置、数据库访问框架 |
| github.com/gogf/gf/contrib/drivers/mysql/v2 | v2.9.6 | MIT | MariaDB 驱动适配 |
| github.com/gogf/gf/contrib/drivers/sqlite/v2 | v2.9.6 | MIT | SQLite 单机驱动适配 |
| github.com/go-sql-driver/mysql | v1.7.1 | MPL-2.0 | MySQL/MariaDB 协议驱动 |
| golang.org/x/crypto | v0.60.0 | BSD-3-Clause | PBKDF2 等密码学原语 |
| golang.org/x/time | v0.12.0 | BSD-3-Clause | 限流器 |
| gopkg.in/yaml.v3 | v3.0.1 | MIT / Apache-2.0 | YAML 解析 |

V1.1 迭代 0 新增的 `purego` 只用于 HSM 厂商 `.so` 加载 PrePoC，默认
`CGO_ENABLED=0` 发布二进制不编译该代码路径；正式接入厂商设备前仍需按
`backend/docs/dependency-admission.md` 完成准入评审并更新 SBOM。

主要传递依赖（许可证以组件仓库为准）：

| 组件 | 版本 | 许可证 |
| --- | --- | --- |
| go.opentelemetry.io/otel 及 sdk/trace/metric/log | v1.47.0 | Apache-2.0 |
| go.opentelemetry.io/auto/sdk | v1.2.1 | Apache-2.0 |
| golang.org/x/net / sys / text | v0.64.0 / v0.50.0 / v0.44.0 | BSD-3-Clause |
| modernc.org/sqlite / libc / mathutil / memory | v1.23.1 / v1.22.5 / v1.5.0 / v1.5.0 | BSD-3-Clause |
| github.com/emirpasic/gods/v2 | v2.0.0-alpha | BSD-2-Clause |
| github.com/BurntSushi/toml | v1.5.0 | MIT |
| github.com/fsnotify/fsnotify | v1.9.0 | BSD-3-Clause |
| github.com/google/uuid | v1.6.0 | BSD-3-Clause |
| github.com/mattn/go-isatty 等 | 见 SBOM | MIT |

## 前端（npm）直接依赖

| 组件 | 版本范围 | 许可证 |
| --- | --- | --- |
| react / react-dom | ^19.3.1 | MIT |
| react-router-dom | ^7.18.7 | MIT |
| @tanstack/react-query | ^5.108.7 | MIT |
| react-hook-form | ^7.93.0 | MIT |
| zod | ^4.6.7 | MIT |
| zustand | ^5.1.0 | MIT |
| @radix-ui/* | 见 package.json | MIT |
| tailwindcss / @tailwindcss/vite | ^4.3.5 | MIT |
| lucide-react | ^1.92.0 | ISC |
| motion | ^15.0.2 | MIT |
| sm-crypto | ^0.5.9 | MIT |
| qrcode-generator | ^2.0.4 | MIT |
| sonner | ^2.0.8 | MIT |
| clsx | ^2.1.1 | MIT |
| class-variance-authority | ^0.7.1 | Apache-2.0 |
| tailwind-merge | ^3.7.3 | MIT |
| @hookform/resolvers | ^7.0.20 | MIT |

构建/测试工具（devDependencies，不随运行时发布）：TypeScript、Vite、ESLint、
Prettier、Vitest、@types/*，许可证见 SBOM。

## 运行时介质

- MariaDB 10.11 / 11.4：GPL-2.0（MariaDB 服务端），由部署方独立安装与授权，
  不包含在本仓库源码许可范围内。离线包中的 MariaDB tar.gz 以各自许可证分发。

## 合规说明

- 本清单随版本维护；升级依赖时同步更新 SBOM 与许可证信息。
- 如对某组件许可证有分发要求（如 MPL-2.0 的源码可得性），请在再分发时保留
  对应许可证文本与修改说明。
- 本项目不修改上述第三方组件的源代码；如有修改，将在本节列明。
