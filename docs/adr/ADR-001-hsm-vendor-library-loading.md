# ADR-001：HSM 厂商 `.so` 加载方式

- 状态：Proposed（V1.1 迭代 0 技术预研）
- 决策日期：2026-12-18
- 基线：`main` / V1.0.4
- 关联：CRYPTO-03、CRYPTO-08、OPS-02；`backend/internal/pkg/cryptosvc/hardware.go`

## 1. 背景

V1.0.4 固定使用 `CGO_ENABLED=0` 构建，`cryptosvc.Hardware`、`SDFDriver`、
`PKCS11Driver` 接口已冻结，但 `RegisterHardware` 没有调用方。设备到场后必须在不
改动业务代码、不引入 cgo、不静默降级软件密码的前提下接入厂商 `.so`。

约束：

1. 发布二进制必须保持 `CGO_ENABLED=0`，可交叉编译 amd64 / arm64；
2. 密钥不出设备，`Hardware` 接口不返回密钥材料；
3. 内网离线部署，厂商库、信任清单与校验值随离线包分发；
4. 厂商库缺失、校验失败、ABI 不匹配时必须启动失败（fail-closed），不得回退
   `soft` Provider；
5. 新能力默认关闭，V1.0.4 已发布行为不变。

## 2. 决策

采用 **purego/dlopen 进程内加载 + 厂商清单校验**，作为 V1.1 的推荐方案：

- 新增 `internal/pkg/hsmload`：读取 `hsm.json`，校验库路径、文件类型、权限、
  SHA-256 与必需符号，再交给 purego `Dlopen`/`Dlsym`；
- 动态加载代码位于构建标签 `hsm_purego` 之后，默认构建不引入 purego，也不改变
  `CGO_ENABLED=0` 发布二进制；
- 厂商适配器仍实现已冻结的 `Hardware` / `SDFDriver` / `PKCS11Driver`，在启动时
  通过 `cryptosvc.RegisterHardware("sdf"|"pkcs11", factory)` 注册；
- 厂商库和清单作为离线包可选目录 `vendor/hsm/<vendor>/` 分发，构建脚本
  `deploy/build-offline.sh` 在设置 `HSM_VENDOR_DIR` 时一并打包并生成
  `vendor/hsm/SHA256SUMS`；
- 运维可用 `gm_cms hsm-verify -manifest <path>` 在启动前做离线校验。

PoC 只验证“校验 → dlopen → 符号解析 → C ABI 调用 → 关闭”链路，不实现真实
SDF/PKCS#11 语义，也不接入 `NewHardware`，因此默认路径零行为变化。

## 3. 备选方案比较

| 方案 | 可行性 | 优点 | 缺点 | 结论 |
| --- | --- | --- | --- | --- |
| purego/dlopen | 高 | 纯 Go、`CGO_ENABLED=0` 可交叉编译；进程内调用延迟最低；符号按需解析 | 厂商库崩溃会带崩主进程；需自行处理 ABI/线程/符号冲突 | **推荐** |
| Go `plugin` | 低 | 原生 `plugin.Open`，类型安全 | Linux 上要求 cgo + 外部链接；插件与主程序 Go 版本、依赖、构建参数必须完全一致；交叉编译困难；升级即需重编所有插件 | 拒绝 |
| 独立 sidecar | 中 | 崩溃隔离、可独立升级/限权、可跨语言 | 新增进程、IPC 协议、鉴权、超时、健康检查、部署与资源开销；离线包和 systemd 单元变复杂 | 作为不支持架构或厂商 SDK 强依赖 cgo 时的兜底 |
| 恢复 cgo 编译 | 低 | 直接链接厂商 SDK，最“传统” | 破坏 `CGO_ENABLED=0`、可复现构建与交叉编译；与 V1.0.4 发布门禁冲突 | 拒绝 |

## 4. PoC 与验证

代码：`backend/internal/pkg/hsmload`，stub C 源码：
`backend/internal/pkg/hsmload/testdata/stub_sdf.c`。

默认构建（不开标签）验证清单、路径、权限、摘要与“未启用加载器”失败策略：

```bash
cd backend
CGO_ENABLED=0 go test ./internal/pkg/hsmload/
```

动态加载 PoC（用自建 stub `.so` 验证调用链；需要本机 C 编译器，可用
`GM_HSM_CC` 指定）：

```bash
cd backend
CGO_ENABLED=0 GM_HSM_CC=cc go test -tags hsm_purego -v ./internal/pkg/hsmload/
```

已验证：

- `TestPureGoStubCallChain`：编译 stub `.so` → 校验 SHA-256 → purego 打开 →
  解析 4 个符号 → 调用 open/info/random/close，返回值符合 C ABI；
- `TestPureGoRejectsDigestAndMissingSymbol`：摘要被篡改、清单声明不存在的符号时
  拒绝加载；
- `TestVerifyLibraryRejectsTamperedAndUnsafeFiles`：符号链接、组/其他用户可写、
  摘要不匹配均拒绝；
- `TestDefaultBuildDoesNotLoad`：默认发布二进制校验清单后返回
  `ErrLoaderUnavailable`，不会静默加载或降级。

## 5. 离线包目录布局与校验

```text
gm_cms-<version>-linux-<arch>/
  bin/gm_cms
  vendor/hsm/                      # 可选，仅设置 HSM_VENDOR_DIR 时存在
    SHA256SUMS                     # 本目录所有文件摘要
    acme/
      hsm.json                     # 厂商清单（唯一入口）
      lib/libacme_sdf.so           # 厂商库，清单内相对路径
  SHA256SUMS                       # 整包摘要，覆盖 vendor/hsm
```

`hsm.json` 示例：

```json
{
  "schema": "gmcms.hsm.vendor/v1",
  "vendor": "acme",
  "kind": "sdf",
  "abi": "gm/t-0018",
  "library": "lib/libacme_sdf.so",
  "sha256": "<64 位十六进制>",
  "symbols": ["SDF_OpenDevice", "SDF_CloseDevice", "SDF_GetDeviceInfo", "SDF_GenerateRandom"],
  "minAppVersion": "1.1.0"
}
```

校验规则（`hsmload.VerifyLibrary`）：

1. `library` 必须是清单目录下的相对路径，禁止绝对路径、`..`、反斜杠；
2. 拒绝符号链接、非普通文件、组或其他用户可写文件、空文件、超过 256 MiB；
3. SHA-256 与清单一致（常量时间比较）；
4. 清单声明的每个符号必须能 `dlsym` 解析成功；
5. 整包 `SHA256SUMS` 由发布流程签名/带外分发摘要，部署侧先校验整包再启动。

## 6. 启动失败策略

- `crypto.provider=soft`（开发/测试）或 `crypto.device.simulator=true` 时不受
  影响；
- `crypto.provider=sdf|pkcs11` 且非 simulator：
  - 未注册厂商适配器 → 保持现有 `ErrVendorDriverMissing`，拒绝启动；
  - 启用动态加载但清单缺失/非法、库缺失、摘要不符、符号缺失、ABI 不匹配 →
    启动失败并输出明确原因；
  - 任何情况下都不回退 `soft`，不生成软件密钥；
- V1.1 迭代 0 未把 `hsmload` 接入 `NewHardware`；即使运维设置
  `HSM_VENDOR_DIR`，默认二进制行为也不变。真正接入需在 V1.1 厂商适配器中显式
  调用，并保持 fail-closed。

## 7. 风险与缓解

| 风险 | 影响 | 缓解 |
| --- | --- | --- |
| 厂商 `.so` 段错误/死锁带崩主进程 | 服务不可用 | 启动前冒烟调用；连接池超时与健康检查；关键部署用 sidecar 兜底 |
| glibc/musl、CPU 架构不匹配 | 加载失败 | 离线包按 `arch` 分目录；清单记录 ABI；启动前校验；麒麟环境实机验证 |
| 符号冲突或全局符号污染 | 行为异常 | `RTLD_LOCAL`；仅按清单解析；不导出厂商符号到全局 |
| 厂商库版本漂移 | 验签/加解密失败 | 清单固定 SHA-256、ABI、minAppVersion；升级需重新出包并走依赖准入 |
| 线程安全与并发会话 | 数据竞争/设备锁死 | 复用 `hsmService` 连接池；适配器内串行化设备会话；压测与故障注入 |
| 供应链与许可 | 合规风险 | 厂商库入离线包前登记来源、版本、许可证与摘要；`SHA256SUMS` 带外签名 |
| 未来 Go 版本 purego 兼容性 | 构建失败 | PoC 固定 `purego v0.10.2`；纳入依赖准入与升级门禁 |

## 8. 对工期的影响

| 工作项 | 估算（人天） | 说明 |
| --- | --- | --- |
| 本迭代 0 预研 + PoC + 清单校验 | 已完成 | 约 2 人天量级，不进入 V1.1 功能估算 |
| SDF 通用适配器 + 厂商适配 | 8–10 | 设备联调、密钥生命周期映射、错误码 |
| PKCS#11 适配器（如需要） | 5–7 | 会话/登录/对象生命周期 |
| 加载器产品化 + 离线包 + 运维校验 | 2–3 | 清单签名、升级流程、安装脚本 |
| 故障注入/压测/密评证据 | 4–5 | 断连、并发、密钥不出设备证明 |

相对 Go plugin 方案，purego 方案预计节省 3–5 人天（无需 cgo/工具链对齐与插件
重编）；相对 sidecar 方案节省 8–10 人天（无 IPC、独立进程与运维单元）。详见
[V1.1 估算](../V1.1-estimation.md)。

## 9. 待拍板事项

1. 首批厂商与设备型号（决定 SDF 还是 PKCS#11、符号集与 ABI 版本）；
2. 是否接受“进程内加载”的崩溃域，还是对关键系统强制 sidecar；
3. 厂商库的许可、来源与签名责任方；
4. 离线包是否需要把厂商库纳入统一签名清单（当前仅 SHA-256 摘要）。
