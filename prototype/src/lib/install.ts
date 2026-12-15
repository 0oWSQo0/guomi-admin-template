/* ---------------------------------------------------------------
 * Web 安装初始化（PN-OPS-01~07 / OPS-08 / §5.4.4）的本地模拟。
 * 只模拟「安装状态 + 令牌 + 基线取值」，不连接真实数据库；
 * 业务界面与安装状态解耦，便于同屏评审（生产行为以 OPS-08 为准）。
 * ------------------------------------------------------------- */

export type InstallState = {
  installed: boolean
  completedAt?: string
  tokenUsedAt?: string
  version?: string
  license?: { type: string; seats: number; expiry: string }
  baseline?: Baseline
  admin?: { account: string; name: string; email: string }
}

export const DEMO_TOKEN = 'GMP-INSTALL-8F2C-4A91'
export const INSTALL_VERSION = '1.0.0 (build 2026.12.15)'

const KEY = 'atm.install.v3'
const EMPTY: InstallState = { installed: false }

export function loadInstall(): InstallState {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return EMPTY
    return { ...EMPTY, ...(JSON.parse(raw) as InstallState) }
  } catch {
    return EMPTY
  }
}

export function saveInstall(next: InstallState) {
  localStorage.setItem(KEY, JSON.stringify(next))
}

export function clearInstall() {
  localStorage.removeItem(KEY)
}

/* ------------------------------- 基线 ------------------------------- */

export type Baseline = {
  pwdMin: number
  pwdClasses: number
  pwdDays: number
  pwdHistory: number
  lockCount: number
  lockMinutes: number
  idleMinutes: number
  concurrent: number
  absoluteHours: number
  auditOnlineDays: number
  auditArchiveYears: number
  cryptoMode: 'hardware' | 'software'
  transport: 'https' | 'tlcp'
  exportApproval: boolean
  watermark: boolean
  production: boolean
}

export const BASELINE_DEFAULT: Baseline = {
  pwdMin: 8,
  pwdClasses: 3,
  pwdDays: 90,
  pwdHistory: 5,
  lockCount: 5,
  lockMinutes: 30,
  idleMinutes: 30,
  concurrent: 3,
  absoluteHours: 8,
  auditOnlineDays: 180,
  auditArchiveYears: 3,
  cryptoMode: 'hardware',
  transport: 'https',
  exportApproval: true,
  watermark: true,
  production: true,
}

export type BaselineIssue = { field: keyof Baseline; text: string }

/** 按 PRD §3.5 的区间校验；生产环境软实现直接拒绝（OPS-08） */
export function validateBaseline(b: Baseline): BaselineIssue[] {
  const issues: BaselineIssue[] = []
  if (b.pwdMin < 8) issues.push({ field: 'pwdMin', text: '口令长度不得低于 8 位' })
  if (b.pwdClasses < 3) issues.push({ field: 'pwdClasses', text: '口令至少包含 3 类字符' })
  if (b.pwdDays > 180) issues.push({ field: 'pwdDays', text: '口令有效期不得超过 180 天' })
  if (b.pwdHistory < 5) issues.push({ field: 'pwdHistory', text: '历史口令不得少于最近 5 次' })
  if (b.lockCount < 3) issues.push({ field: 'lockCount', text: '失败锁定次数不得低于 3 次' })
  if (b.lockMinutes < 10) issues.push({ field: 'lockMinutes', text: '锁定时长不得低于 10 分钟' })
  if (b.idleMinutes > 60) issues.push({ field: 'idleMinutes', text: '会话空闲超时不得超过 60 分钟' })
  if (b.concurrent < 1) issues.push({ field: 'concurrent', text: '并发会话数至少为 1' })
  if (b.absoluteHours > 24) issues.push({ field: 'absoluteHours', text: '会话绝对上限不得超过 24 小时' })
  if (b.auditOnlineDays < 180) issues.push({ field: 'auditOnlineDays', text: '审计在线留存不得低于 180 天' })
  if (b.auditArchiveYears < 1) issues.push({ field: 'auditArchiveYears', text: '归档年限至少 1 年' })
  if (b.production && b.cryptoMode === 'software')
    issues.push({ field: 'cryptoMode', text: '生产环境拒绝软件密码实现，必须选择硬件密码服务' })
  return issues
}

/* ----------------------------- 环境检测 ----------------------------- */

export type EnvLevel = 'BLOCK' | 'WARN' | 'INFO'
export type EnvStatus = 'pass' | 'warn' | 'fail' | 'info'

export type EnvItem = {
  id: string
  name: string
  detail: string
  level: EnvLevel
  status: EnvStatus
  fix?: string
}

export const ENV_ITEMS: EnvItem[] = [
  { id: 'os', name: '操作系统与架构', detail: '麒麟 V10 SP3 · aarch64（飞腾）', level: 'BLOCK', status: 'pass' },
  { id: 'dbver', name: '数据库版本', detail: 'MariaDB 11.4.2 · utf8mb4', level: 'BLOCK', status: 'pass' },
  { id: 'migrate', name: '迁移脚本完整性', detail: 'V1.0.0 共 18 个版本化迁移，已校验 SM3', level: 'BLOCK', status: 'pass' },
  { id: 'crypto', name: '密码服务模式', detail: '硬件密码机可达 · 生产模式禁用软实现', level: 'BLOCK', status: 'pass' },
  { id: 'state', name: '安装状态', detail: 'install.lock 不存在，数据库无安装标记', level: 'BLOCK', status: 'pass' },
  { id: 'disk', name: '磁盘空间', detail: '/data 剩余 126 GB（要求 ≥ 20 GB）', level: 'BLOCK', status: 'pass' },
  { id: 'hsm', name: '密码机连通性', detail: '10.20.9.11:9000 可达，会话密钥协商成功', level: 'WARN', status: 'pass' },
  { id: 'ca', name: 'CA / OCSP 连通性', detail: 'OCSP 响应超时 3.2s，证书状态暂不可验证', level: 'WARN', status: 'warn', fix: '检查 OCSP 地址或改用 CRL 兜底' },
  { id: 'redis', name: 'Redis（可选依赖）', detail: '未检测到 Redis，单机模式可运行，集群必须启用', level: 'WARN', status: 'warn', fix: '单机部署可忽略；集群部署前必须配置' },
  { id: 'ntp', name: 'NTP 时间偏差', detail: '与 time1.aliyun.com 偏差 0.42s（阈值 1s）', level: 'WARN', status: 'pass' },
  { id: 'chrome', name: '浏览器版本', detail: 'Chrome 131（基线：最近三个稳定版本）', level: 'WARN', status: 'pass' },
  { id: 'tz', name: '时区与字符集', detail: 'Asia/Shanghai · utf8mb4 · InnoDB', level: 'INFO', status: 'info' },
  { id: 'proxy', name: '反向代理头', detail: 'X-Forwarded-For 未开启，直连模式', level: 'INFO', status: 'info' },
  { id: 'port', name: '端口占用', detail: '8443 / 3306 可用，8080 被 nginx 占用', level: 'INFO', status: 'info' },
]
