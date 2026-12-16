import { createHash, createHmac, randomBytes } from 'node:crypto'
import { createRequire } from 'node:module'
import type { IncomingMessage, ServerResponse } from 'node:http'

import type { Plugin } from 'vite'

import {
  DEMO_PASSWORD,
  ROLE_PERMISSIONS,
  anchors,
  archivePolicy,
  auditArchives,
  audits,
  configs,
  cryptoAlerts,
  cryptoCertificates,
  cryptoDevices,
  cryptoKeys,
  dataFieldPolicies,
  databases,
  keyRotations,
  departments,
  license,
  maskingRules,
  menus,
  permissions,
  positions,
  roles,
  sessions,
  users,
  type MockAudit,
  type MockConfig,
  type MockSession,
  type MockUser,
} from './data.ts'
import type {
  ArchivePolicy,
  AssessmentItem,
  ComplianceAssessment,
  ComplianceResultCode,
  CryptoAlert,
  CryptoCertificate,
  CryptoDevice,
  CryptoKey,
  DataFieldPolicy,
  DataScopeType,
  DatabaseEngine,
  DatabaseInstance,
  EvidenceEnvelope,
  GovernanceFinding,
  KeyRotationRequest,
  MaskingRule,
  RoleDataScope,
} from '../src/lib/api/types.ts'
import {
  BASELINE_VERSION,
  COMPLIANCE_THRESHOLD,
  TOTP_SEEDS,
  baselineItems,
  computeAssessment,
  seedAssessments,
  seedDataScopes,
  seedGovernance,
} from './m2s2.ts'
import {
  EXPORT_RESOURCES,
  FILE_CATEGORIES,
  brandingSeed,
  contractsSeed,
  dictTypesSeed,
  exportRequestsSeed,
  exportTasksSeed,
  filesSeed,
  layoutOverridesSeed,
  layoutUserPrefsSeed,
  onboardingSeed,
  roleLayoutsSeed,
  seedDictItems,
  SYSTEM_LAYOUT,
  transferJobsSeed,
  watermarkPolicySeed,
} from './m2s3.ts'
import type {
  BrandingSettings,
  DictItem,
  DictType,
  ExampleContract,
  ExportRequest,
  ExportTask,
  FileObject,
  LayoutConfigPatch,
  LayoutOverrideUser,
  LayoutSource,
  OnboardingView,
  RoleLayoutView,
  TransferJob,
  WatermarkPolicy,
} from '../src/lib/api/types.ts'

const require = createRequire(import.meta.url)
const { sm2 } = require('sm-crypto') as {
  sm2: {
    generateKeyPairHex(): { publicKey: string; privateKey: string }
    doDecrypt(data: string, key: string, mode?: number): string
  }
}

const keyPair = sm2.generateKeyPairHex()
const PUBLIC_KEY_BASE64 = Buffer.from(keyPair.publicKey, 'hex').toString('base64')
const INSTALL_TOKEN = 'GM-INSTALL-2026'
const TRACE = () => `tr_${Math.random().toString(16).slice(2, 10)}`

type Session = MockSession

type State = {
  installed: boolean
  installId: string
  installTokenUsed: boolean
  tokenAttempts: number
  bootstrapCompleted: boolean
  tampered: boolean
  users: MockUser[]
  sessions: Session[]
  tokens: Map<string, number>
  audits: MockAudit[]
  configs: MockConfig[]
  license: typeof license
  roles: typeof roles
  departments: typeof departments
  positions: typeof positions
  menus: typeof menus
  cryptoDevices: CryptoDevice[]
  cryptoCertificates: CryptoCertificate[]
  cryptoKeys: CryptoKey[]
  cryptoAlerts: CryptoAlert[]
  dataFieldPolicies: DataFieldPolicy[]
  maskingRules: MaskingRule[]
  databases: DatabaseInstance[]
  auditArchives: typeof auditArchives
  archivePolicy: ArchivePolicy
  keyRotations: KeyRotationRequest[]
  totp: Map<number, { secret: string; confirmedAt: string; recoveryCodes: string[] }>
  totpPending: Map<number, { secret: string; expiresAt: number }>
  totpChallenges: Map<string, { userId: number; expiresAt: number; attempts: number }>
  roleDataScopes: RoleDataScope[]
  governance: GovernanceFinding[]
  assessments: Array<{
    assessment: ComplianceAssessment
    items: AssessmentItem[]
    evidenceCount: number
  }>
  nextUserId: number
  nextSessionId: number
  nextRoleId: number
  nextAuditSeq: number
  nextCryptoDeviceId: number
  nextCertificateId: number
  nextKeyId: number
  nextAlertId: number
  nextFieldId: number
  nextMaskingId: number
  nextDatabaseId: number
  nextRotationId: number
  exportRequests: ExportRequest[]
  exportTasks: ExportTask[]
  watermarkPolicy: WatermarkPolicy
  dictTypes: DictType[]
  dictItems: DictItem[]
  files: FileObject[]
  transfers: TransferJob[]
  branding: BrandingSettings
  roleLayouts: RoleLayoutView[]
  layoutOverrides: LayoutOverrideUser[]
  layoutUserPrefs: Record<number, LayoutConfigPatch>
  onboarding: OnboardingView
  contracts: ExampleContract[]
  nextExportRequestId: number
  nextExportTaskId: number
  nextDictId: number
  nextDictItemId: number
  nextFileId: number
  nextTransferId: number
  nextContractId: number
}

function initialState(): State {
  return {
    installed: true,
    installId: 'inst_demo_0001',
    installTokenUsed: false,
    tokenAttempts: 0,
    bootstrapCompleted: false,
    tampered: false,
    users: structuredClone(users),
    sessions: structuredClone(sessions),
    tokens: new Map(),
    audits: structuredClone(audits),
    configs: structuredClone(configs),
    license: structuredClone(license),
    roles: structuredClone(roles),
    departments: structuredClone(departments),
    positions: structuredClone(positions),
    menus: structuredClone(menus),
    cryptoDevices: structuredClone(cryptoDevices),
    cryptoCertificates: structuredClone(cryptoCertificates),
    cryptoKeys: structuredClone(cryptoKeys),
    cryptoAlerts: structuredClone(cryptoAlerts),
    dataFieldPolicies: structuredClone(dataFieldPolicies),
    maskingRules: structuredClone(maskingRules),
    databases: structuredClone(databases),
    auditArchives: structuredClone(auditArchives),
    archivePolicy: structuredClone(archivePolicy),
    keyRotations: structuredClone(keyRotations),
    totp: new Map(
      Object.entries(TOTP_SEEDS)
        .map(([username, seed]): [number, { secret: string; confirmedAt: string; recoveryCodes: string[] }] | null => {
          const user = users.find((item) => item.username === username)
          return user
            ? [user.id, { secret: seed.secret, confirmedAt: seed.confirmedAt, recoveryCodes: [...seed.recoveryCodes] }]
            : null
        })
        .filter((item): item is [number, { secret: string; confirmedAt: string; recoveryCodes: string[] }] => item !== null),
    ),
    totpPending: new Map(),
    totpChallenges: new Map(),
    roleDataScopes: seedDataScopes(roles),
    governance: seedGovernance(users),
    assessments: seedAssessments(),
    nextUserId: 100,
    nextSessionId: 100,
    nextRoleId: 100,
    nextAuditSeq: 1000,
    nextCryptoDeviceId: 100,
    nextCertificateId: 100,
    nextKeyId: 100,
    nextAlertId: 100,
    nextFieldId: 100,
    nextMaskingId: 100,
    nextDatabaseId: 100,
    nextRotationId: 100,
    exportRequests: structuredClone(exportRequestsSeed),
    exportTasks: structuredClone(exportTasksSeed),
    watermarkPolicy: structuredClone(watermarkPolicySeed),
    dictTypes: structuredClone(dictTypesSeed),
    dictItems: seedDictItems(),
    files: structuredClone(filesSeed),
    transfers: structuredClone(transferJobsSeed),
    branding: structuredClone(brandingSeed),
    roleLayouts: structuredClone(roleLayoutsSeed),
    layoutOverrides: structuredClone(layoutOverridesSeed),
    layoutUserPrefs: structuredClone(layoutUserPrefsSeed),
    onboarding: structuredClone(onboardingSeed),
    contracts: structuredClone(contractsSeed),
    nextExportRequestId: 100,
    nextExportTaskId: 100,
    nextDictId: 100,
    nextDictItemId: 100,
    nextFileId: 100,
    nextTransferId: 100,
    nextContractId: 100,
  }
}

let state = initialState()

function seedExampleAudits() {
  const actor = state.users.find((user) => user.username === 'zhangsan') ?? state.users[0]
  const seeds: Array<[number, string, string]> = [
    [1, 'EXAMPLE_CONTRACT_CREATED', '{"level":"sensitive"}'],
    [1, 'EXAMPLE_CONTRACT_UPDATED', '{"status":"pending"}'],
    [1, 'EXAMPLE_CONTRACT_UPDATED', '{"status":"approved"}'],
    [3, 'EXAMPLE_CONTRACT_CREATED', '{"level":"sensitive"}'],
  ]
  for (const [id, action, detail] of seeds) {
    addAudit(actor, action, 'example_contract', String(id), {
      risk: 'medium',
      detail: { note: detail },
    })
  }
}

seedExampleAudits()

function json(res: ServerResponse, status: number, body: unknown) {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  res.end(JSON.stringify(body))
}

function ok(res: ServerResponse, data: unknown, status = 200) {
  json(res, status, { code: 'OK', message: '成功', traceId: TRACE(), data })
}

function fail(res: ServerResponse, status: number, code: string, message: string, details?: unknown) {
  json(res, status, { code, message, traceId: TRACE(), details })
}

function readBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve) => {
    let raw = ''
    req.on('data', (chunk) => {
      raw += chunk
      if (raw.length > 1_000_000) req.destroy()
    })
    req.on('end', () => {
      if (!raw) return resolve({})
      try {
        resolve(JSON.parse(raw) as Record<string, unknown>)
      } catch {
        resolve({})
      }
    })
  })
}

function str(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback
}

function num(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

function decryptSecret(cipher?: string, plain?: string): string {
  if (cipher) {
    try {
      const hex = Buffer.from(cipher, 'base64').toString('hex')
      return sm2.doDecrypt(hex, keyPair.privateKey, 1) || ''
    } catch {
      return ''
    }
  }
  return plain ?? ''
}

/* ---- AUTH-03：TOTP（Mock 与后端同口径：setup → bind → challenge/verify） ---- */

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'

function base32Encode(buffer: Buffer) {
  let bits = 0
  let value = 0
  let output = ''
  for (const byte of buffer) {
    value = (value << 8) | byte
    bits += 8
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31]
      bits -= 5
    }
  }
  if (bits > 0) output += BASE32_ALPHABET[(value << (5 - bits)) & 31]
  return output
}

function base32Decode(input: string) {
  let bits = 0
  let value = 0
  const bytes: number[] = []
  for (const char of input.toUpperCase().replace(/[^A-Z2-7]/g, '')) {
    const index = BASE32_ALPHABET.indexOf(char)
    if (index < 0) continue
    value = (value << 5) | index
    bits += 5
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff)
      bits -= 8
    }
  }
  return Buffer.from(bytes)
}

function totpCode(secret: string, at = Date.now()) {
  const counter = Math.floor(at / 30_000)
  const message = Buffer.alloc(8)
  message.writeUInt32BE(Math.floor(counter / 2 ** 32), 0)
  message.writeUInt32BE(counter >>> 0, 4)
  const digest = createHmac('sha1', base32Decode(secret)).update(message).digest()
  const offset = digest[digest.length - 1] & 0x0f
  const binary =
    ((digest[offset] & 0x7f) << 24) |
    (digest[offset + 1] << 16) |
    (digest[offset + 2] << 8) |
    digest[offset + 3]
  return String(binary % 1_000_000).padStart(6, '0')
}

function verifyTotp(secret: string, code: string) {
  const clean = code.replace(/\s/g, '')
  if (!/^\d{6}$/.test(clean)) return false
  return [-1, 0, 1].some((window) => totpCode(secret, Date.now() + window * 30_000) === clean)
}

function userTotpRequired(user: MockUser) {
  return user.roleIds.some((id) => state.roles.find((role) => role.id === id)?.totpRequired)
}

function totpStatus(user: MockUser) {
  const bound = state.totp.get(user.id)
  return {
    enabled: Boolean(bound),
    required: userTotpRequired(user),
    confirmedAt: bound?.confirmedAt,
    recoveryCodesLeft: bound?.recoveryCodes.length ?? 0,
    issuer: '国密合规管理平台',
    digits: 6,
    period: 30,
    algorithm: 'SHA1',
  }
}

function randomRecoveryCodes(count = 10) {
  return Array.from({ length: count }, () => {
    const raw = randomBytes(5).toString('hex').toUpperCase().slice(0, 8)
    return `${raw.slice(0, 4)}-${raw.slice(4)}`
  })
}

function assessmentDetail(id: number) {
  const entry = state.assessments.find((item) => item.assessment.id === id)
  if (!entry) return null
  return { ...entry.assessment, items: entry.items, evidenceCount: entry.evidenceCount }
}

function assessmentList() {
  return state.assessments.map((item) => item.assessment).sort((a, b) => b.id - a.id)
}

function refreshAssessment(entry: { assessment: ComplianceAssessment; items: AssessmentItem[] }) {
  entry.assessment = computeAssessment(entry.assessment, entry.items)
  entry.assessment.updatedAt = new Date().toISOString()
}

function governanceView(finding: GovernanceFinding) {
  return { ...finding }
}

/* ---- M2-S3 辅助：布局合并、导出任务推进、文件与导入导出校验 ---- */

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function deepMerge<T extends Record<string, unknown>>(base: T, layer: Record<string, unknown>): T {
  const out: Record<string, unknown> = { ...base }
  for (const [key, value] of Object.entries(layer)) {
    if (value === undefined) continue
    const current = base[key]
    if (isPlainObject(value) && isPlainObject(current)) out[key] = deepMerge(current, value)
    else out[key] = value
  }
  return out as T
}

function flattenLayout(
  value: Record<string, unknown>,
  prefix = '',
): Array<{ key: string; value: unknown }> {
  const out: Array<{ key: string; value: unknown }> = []
  for (const [key, entry] of Object.entries(value)) {
    const path = prefix ? `${prefix}.${key}` : key
    if (isPlainObject(entry)) out.push(...flattenLayout(entry, path))
    else out.push({ key: path, value: entry })
  }
  return out
}

function layoutSources(
  system: LayoutConfigPatch,
  role: LayoutConfigPatch,
  user: LayoutConfigPatch,
): Record<string, LayoutSource> {
  const sources: Record<string, LayoutSource> = {}
  for (const key of Object.keys(flattenLayout(system as Record<string, unknown>))) sources[key] = 'system'
  for (const key of Object.keys(flattenLayout(role as Record<string, unknown>))) sources[key] = 'role'
  for (const key of Object.keys(flattenLayout(user as Record<string, unknown>))) sources[key] = 'user'
  return sources
}

function userRolesLayout(user: MockUser) {
  const role = state.roles.find((item) => user.roleIds.includes(item.id))
  const layout = role ? state.roleLayouts.find((item) => item.roleId === role.id) : undefined
  return {
    roleId: role?.id ?? 0,
    roleCode: role?.code ?? '',
    roleName: role?.name ?? '',
    config: layout?.config ?? {},
  }
}

function layoutMe(user: MockUser) {
  const role = userRolesLayout(user)
  const userConfig = state.layoutUserPrefs[user.id] ?? {}
  const roleConfig = role.config as Record<string, unknown>
  const merged = deepMerge(deepMerge(SYSTEM_LAYOUT as Record<string, unknown>, roleConfig), userConfig as Record<string, unknown>)
  return {
    version: `v${Date.now()}`,
    etag: `W/"layout-${role.roleId}-${Object.keys(userConfig).length}"`,
    system: SYSTEM_LAYOUT,
    role: role.config,
    user: userConfig,
    merged,
    sources: layoutSources(SYSTEM_LAYOUT, role.config, userConfig),
  }
}

function advanceExportTasks() {
  const now = Date.now()
  for (const task of state.exportTasks) {
    if (task.status !== 'processing') continue
    if (now - new Date(task.createdAt).getTime() < 8_000) continue
    task.status = 'completed'
    task.finishedAt = new Date().toISOString()
    task.sizeBytes = Math.max(2_048, task.rowCount * 96)
    const request = state.exportRequests.find((item) => item.id === task.requestId)
    if (request && request.status === 'processing') {
      request.status = 'completed'
      request.updatedAt = task.finishedAt
    }
  }
  for (const request of state.exportRequests) {
    if (request.status === 'approved') {
      const task = state.exportTasks.find((item) => item.requestId === request.id)
      if (task && task.status === 'processing' && Date.now() - new Date(task.createdAt).getTime() >= 8_000) {
        request.status = 'completed'
        request.updatedAt = task.finishedAt ?? new Date().toISOString()
      }
    }
  }
}

function createExportTask(request: ExportRequest) {
  const id = state.nextExportTaskId++
  const task: ExportTask = {
    id,
    requestId: request.id,
    code: `TSK-${String(id).padStart(4, '0')}`,
    resource: request.resource,
    fileName: `${request.resource}-${new Date().toISOString().slice(0, 10)}.${request.format}`,
    rowCount: request.rowCount,
    status: 'processing',
    watermark: request.watermark,
    requestedBy: request.applicantName,
    approvedBy: request.approverName ?? '',
    createdAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 7 * 86400_000).toISOString(),
    sizeBytes: 0,
  }
  state.exportTasks.unshift(task)
  request.status = 'processing'
  request.updatedAt = task.createdAt
  return task
}

function exportCsv(task: ExportTask, actor: MockUser, ip: string, traceId: string) {
  const request = state.exportRequests.find((item) => item.id === task.requestId)
  const stamp = new Date().toISOString()
  const lines = [
    `# 导出水印：姓名=${actor.displayName}；账号=${actor.username}；时间=${stamp}；IP=${ip}；TraceId=${traceId}`,
    `# 导出单号：${request?.code ?? task.code}；审批人：${task.approvedBy}；条数：${task.rowCount}`,
    `# 水印字段：${state.watermarkPolicy.exportFields.join(',')}`,
    '序号,资源,申请人,审批人,导出时间',
    ...Array.from({ length: Math.min(task.rowCount, 20) }, (_, index) =>
      [index + 1, task.resource, task.requestedBy, task.approvedBy, stamp].join(','),
    ),
  ]
  return `\uFEFF${lines.join('\n')}`
}

function maskPhone(phone: string) {
  return phone.length >= 7 ? `${phone.slice(0, 3)}****${phone.slice(-4)}` : '***'
}

function contractView(contract: ExampleContract, user: MockUser): ExampleContract {
  const canView = userPermissions(user).includes('data:field:view')
  return { ...contract, contactPhone: canView ? contract.contactPhone : maskPhone(contract.contactPhone) }
}

function paginateSlice<T>(items: T[], query: URLSearchParams) {
  const page = Math.max(1, Number(query.get('page') ?? 1))
  const pageSize = Math.max(1, Number(query.get('size') ?? query.get('pageSize') ?? 20))
  return { page, pageSize, total: items.length, items: items.slice((page - 1) * pageSize, page * pageSize) }
}

const WEAK = new Set([
  '12345678',
  '123456789',
  'password',
  'password1',
  'password123',
  'admin123',
  'admin@123',
  'changeme',
  'qwerty123',
  'abc12345',
  'abcd1234',
  'a1234567',
  'test1234',
  'test@123',
])

function passwordIssues(password: string, user?: { username: string; displayName: string; phone: string }) {
  const issues: string[] = []
  if ([...password].length < 8) issues.push('长度不得少于 8 位')
  if ([...password].length > 128) issues.push('长度不得超过 128 位')
  if (password !== password.trim()) issues.push('首尾不得包含空白字符')
  const classes = [/[a-z]/, /[A-Z]/, /\d/, /[^\w\s]/].filter((re) => re.test(password)).length
  if (classes < 3) issues.push('至少包含大写字母、小写字母、数字、特殊字符中的 3 类')
  if (/\s/.test(password)) issues.push('不得包含空白字符')
  if (WEAK.has(password.toLowerCase())) issues.push('命中弱口令库')
  if (user) {
    const lower = password.toLowerCase()
    for (const identity of [user.username, user.displayName, user.phone]) {
      const value = identity.toLowerCase().trim()
      if (value.length >= 4 && lower.includes(value)) {
        issues.push('不得包含账号、姓名或手机号')
        break
      }
    }
  }
  return issues
}

function userRoles(user: MockUser) {
  return state.roles
    .filter((role) => user.roleIds.includes(role.id))
    .map((role) => ({ id: role.id, code: role.code, name: role.name }))
}

function userPermissions(user: MockUser): string[] {
  const set = new Set<string>()
  for (const role of state.roles.filter((item) => user.roleIds.includes(item.id))) {
    for (const code of ROLE_PERMISSIONS[role.code] ?? []) set.add(code)
  }
  return [...set]
}

function menuTree(list: typeof menus) {
  const nodes = new Map<number, Record<string, unknown>>()
  for (const menu of list) {
    nodes.set(menu.id, { ...menu, children: [] as Array<Record<string, unknown>> })
  }
  const roots: Array<Record<string, unknown>> = []
  for (const menu of list) {
    const node = nodes.get(menu.id)!
    if (menu.parentId && nodes.has(menu.parentId)) {
      ;(nodes.get(menu.parentId)!.children as Array<Record<string, unknown>>).push(node)
    } else {
      roots.push(node)
    }
  }
  return roots
}

function menusFor(user: MockUser) {
  const perms = userPermissions(user)
  const allowed = new Set<number>([1, 14])
  const rules: Array<[string, number[]]> = [
    ['system:user:list', [2, 3]],
    ['system:role:list', [2, 4]],
    ['system:menu:list', [2, 5]],
    ['system:dept:list', [2, 6]],
    ['system:position:list', [2, 7]],
    ['system:session:list', [2, 8]],
    ['system:config:read', [2, 9]],
    ['system:license:read', [2, 10]],
    ['audit:event:list', [11, 12]],
    ['audit:verify', [11, 13]],
  ]
  for (const [permission, ids] of rules) {
    if (perms.includes(permission)) ids.forEach((id) => allowed.add(id))
  }
  return menuTree(state.menus.filter((menu) => allowed.has(menu.id)))
}

function profile(user: MockUser, session: Session) {
  void session
  return {
    id: user.id,
    username: user.username,
    displayName: user.displayName,
    email: user.email,
    phone: user.phone,
    deptId: user.deptId,
    positionId: user.positionId,
    status: user.status,
    roles: userRoles(user),
    permissions: userPermissions(user),
    menus: menusFor(user),
    mustChangePassword: user.mustChangePassword,
    passwordExpired: Boolean(user.passwordExpired),
    passwordExpiresAt: new Date(new Date(user.passwordUpdatedAt).getTime() + 90 * 86400_000).toISOString(),
    bootstrapRequired: user.id === 1 && !state.bootstrapCompleted,
    lastLoginAt: user.lastLoginAt,
  }
}

function currentSession(req: IncomingMessage): { user: MockUser; session: Session } | null {
  const header = req.headers.authorization
  let token = header?.startsWith('Bearer ') ? header.slice(7) : ''
  if (!token) {
    const cookie = req.headers.cookie ?? ''
    const match = /(?:^|;\s*)gm_session=([^;]+)/.exec(cookie)
    if (match) token = decodeURIComponent(match[1])
  }
  if (!token) return null
  const sessionId = state.tokens.get(token)
  if (!sessionId) return null
  const session = state.sessions.find((item) => item.id === sessionId)
  if (!session || session.revokedAt) return null
  if (new Date(session.expiresAt).getTime() < Date.now()) return null
  const user = state.users.find((item) => item.id === session.userId)
  if (!user) return null
  session.lastSeenAt = new Date().toISOString()
  return { user, session }
}

function requirePerm(
  req: IncomingMessage,
  res: ServerResponse,
  permission?: string,
): { user: MockUser; session: Session } | null {
  if (!state.installed) {
    fail(res, 503, 'INSTALL_REQUIRED', '系统尚未安装，请完成安装向导')
    return null
  }
  const principal = currentSession(req)
  if (!principal) {
    fail(res, 401, 'SESSION_EXPIRED', '会话已超时或已被强制下线')
    return null
  }
  if (permission && !userPermissions(principal.user).includes(permission)) {
    fail(res, 403, 'PERMISSION_DENIED', '无权限执行该操作')
    return null
  }
  return principal
}

function addAudit(
  actor: MockUser | null,
  action: string,
  targetType: string,
  targetId: string,
  options: {
    result?: 'success' | 'failure'
    risk?: MockAudit['riskLevel']
    detail?: Record<string, unknown>
    ip?: string
  } = {},
) {
  const seq = state.nextAuditSeq++
  const prev = state.audits[0]
  state.audits.unshift({
    seq,
    eventId: `evt_${seq}_${Math.random().toString(16).slice(2, 8)}`,
    occurredAt: new Date().toISOString(),
    actorId: actor?.id ?? 0,
    actorName: actor?.username ?? 'system',
    actorRoles: actor ? userRoles(actor).map((role) => role.code) : ['system'],
    action,
    targetType,
    targetId,
    result: options.result ?? 'success',
    ip: options.ip ?? '127.0.0.1',
    userAgent: 'Mozilla/5.0 (X11; Linux x86_64) Chrome/142.0 Safari/537.36',
    traceId: TRACE(),
    riskLevel: options.risk ?? 'low',
    detail: options.detail ?? {},
    prevHash: prev?.hash ?? '0'.repeat(64),
    hash: Math.random().toString(16).slice(2).padEnd(64, '0').slice(0, 64),
  })
}

function userView(user: MockUser) {
  return {
    id: user.id,
    username: user.username,
    displayName: user.displayName,
    email: user.email,
    phone: user.phone,
    deptId: user.deptId,
    positionId: user.positionId,
    status: user.status,
    roles: userRoles(user),
    mustChangePassword: user.mustChangePassword,
    lockedUntil: user.lockedUntil,
    lastLoginAt: user.lastLoginAt,
    passwordUpdatedAt: user.passwordUpdatedAt,
    createdAt: user.createdAt,
  }
}

function paginate<T>(items: T[], page: number, pageSize: number) {
  const safePage = Math.max(1, page || 1)
  const size = Math.max(1, Math.min(100, pageSize || 10))
  return {
    total: items.length,
    page: safePage,
    size,
    items: items.slice((safePage - 1) * size, safePage * size),
  }
}

function query(req: IncomingMessage) {
  const url = new URL(req.url ?? '/', 'http://mock.local')
  return url.searchParams
}

function sessionView(session: Session, currentId: number) {
  const user = state.users.find((item) => item.id === session.userId)
  return {
    id: session.id,
    userId: session.userId,
    username: user?.username ?? '',
    ip: session.ip,
    userAgent: session.userAgent,
    createdAt: session.createdAt,
    lastSeenAt: session.lastSeenAt,
    expiresAt: session.expiresAt,
    revokedAt: session.revokedAt,
    revokeReason: session.revokeReason,
    current: session.id === currentId,
  }
}

function roleView(role: (typeof roles)[number]) {
  const pcodes = ROLE_PERMISSIONS[role.code] ?? []
  return {
    ...role,
    userCount: state.users.filter((user) => user.roleIds.includes(role.id)).length,
    permissions: pcodes,
    menuIds: state.menus
      .filter((menu) => pcodes.some((code) => menu.code.startsWith(code.split(':').slice(0, 2).join(':'))))
      .map((menu) => menu.id),
  }
}

function createSession(user: MockUser, req: IncomingMessage) {
  const active = state.sessions.filter((item) => item.userId === user.id && !item.revokedAt)
  const maxConcurrent = 3
  if (active.length >= maxConcurrent) {
    const oldest = active.sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0]
    oldest.revokedAt = new Date().toISOString()
    oldest.revokeReason = 'concurrency_limit'
  }
  const token = `mock_${user.id}_${Math.random().toString(36).slice(2)}`
  const session: Session = {
    id: state.nextSessionId++,
    userId: user.id,
    token,
    ip: '127.0.0.1',
    userAgent: str(req.headers['user-agent'], 'Mock Browser'),
    createdAt: new Date().toISOString(),
    lastSeenAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 8 * 3_600_000).toISOString(),
  }
  state.sessions.push(session)
  state.tokens.set(token, session.id)
  return { token, session }
}

async function handleInstall(req: IncomingMessage, res: ServerResponse, path: string) {
  if (path === '/install/status' && req.method === 'GET') {
    ok(res, {
      installed: state.installed,
      version: '1.0.0-M1',
      installId: state.installed ? state.installId : undefined,
      tokenRequired: !state.installed && !state.installTokenUsed,
      sourceAllowed: true,
      plaintextPasswordAllowed: true,
      sm2PublicKey: PUBLIC_KEY_BASE64,
      requiredDatabase: 'MariaDB 11.4（最低 10.11）',
      requiredOs: '麒麟 V10 SP3 x86_64 / aarch64',
      minimumSchema: '18',
    })
    return true
  }

  if (path === '/install/token/verify' && req.method === 'POST') {
    if (state.installed) {
      fail(res, 410, 'INSTALL_CLOSED', '系统已完成安装，安装入口已关闭')
      return true
    }
    state.tokenAttempts += 1
    if (state.tokenAttempts > 5) {
      fail(res, 429, 'TOO_MANY_REQUESTS', '请求过于频繁，请稍后重试', { retryAfterSeconds: 60 })
      return true
    }
    const body = await readBody(req)
    if (state.installTokenUsed) {
      fail(res, 403, 'INSTALL_TOKEN_INVALID', '安装令牌已使用', { reason: 'token_used' })
      return true
    }
    if (str(body.token) !== INSTALL_TOKEN) {
      addAudit(null, 'INSTALL_TOKEN_REJECTED', 'install', 'token', { result: 'failure', risk: 'medium' })
      fail(res, 403, 'INSTALL_TOKEN_INVALID', '安装令牌缺失、错误或已过期', {
        remainingAttempts: Math.max(0, 5 - state.tokenAttempts),
      })
      return true
    }
    ok(res, { valid: true })
    return true
  }

  if (path === '/install/test-db' && req.method === 'POST') {
    if (state.installed) {
      fail(res, 410, 'INSTALL_CLOSED', '系统已完成安装，安装入口已关闭')
      return true
    }
    const body = await readBody(req)
    const db = (body.db ?? {}) as Record<string, unknown>
    const host = str(db.host)
    const port = num(db.port, 3306)
    const name = str(db.name)
    const user = str(db.user)
    const password = decryptSecret(str(db.passwordCipher), str(db.password))
    if (!host || !name || !user) {
      fail(res, 400, 'INVALID_ARGUMENT', '请求参数不合法', { reason: '主机、库名与账号不能为空' })
      return true
    }
    if (!password) {
      fail(res, 400, 'SM2_DECRYPT_FAILED', '口令密文解析失败')
      return true
    }
    if (host.includes('fail') || port !== 3306) {
      fail(res, 400, 'INSTALL_DB_FAILED', '数据库连接失败', { reason: '网络不可达，请检查地址与端口' })
      return true
    }
    if (name === 'unknown') {
      fail(res, 400, 'INSTALL_DB_FAILED', '数据库不存在', { reason: '目标库不存在或账号无访问权限' })
      return true
    }
    if (user === 'readonly') {
      fail(res, 400, 'INSTALL_DB_FAILED', '账号权限不足', { reason: '账号缺少建表权限' })
      return true
    }
    addAudit(null, 'INSTALL_DB_TESTED', 'install', name, { risk: 'medium', detail: { host, port, name } })
    ok(res, { serverVersion: '11.4.2-MariaDB', charset: 'utf8mb4', database: name, privilegesOk: true })
    return true
  }

  if (path === '/install/run' && req.method === 'POST') {
    if (state.installed) {
      fail(res, 409, 'INSTALL_IN_PROGRESS', '已有安装任务正在执行或系统已安装')
      return true
    }
    const body = await readBody(req)
    if (state.installTokenUsed || str(body.token) !== INSTALL_TOKEN) {
      fail(res, 403, 'INSTALL_TOKEN_INVALID', '安装令牌缺失、错误或已过期')
      return true
    }
    const admin = (body.admin ?? {}) as Record<string, unknown>
    const username = str(admin.username).trim()
    const displayName = str(admin.displayName).trim()
    if (!/^[A-Za-z][A-Za-z0-9_.-]{2,31}$/.test(username)) {
      fail(res, 400, 'INVALID_ARGUMENT', '请求参数不合法', {
        'admin.username': '3-32 位，以字母开头，仅允许字母、数字、下划线、点与短横线',
      })
      return true
    }
    if (!displayName) {
      fail(res, 400, 'INVALID_ARGUMENT', '请求参数不合法', { 'admin.displayName': '不能为空' })
      return true
    }
    const password = decryptSecret(str(admin.passwordCipher), str(admin.password))
    const issues = passwordIssues(password, { username, displayName, phone: str(admin.phone) })
    if (issues.length > 0) {
      fail(res, 400, 'PASSWORD_WEAK', '口令不满足安全策略', { reasons: issues })
      return true
    }
    const db = (body.db ?? {}) as Record<string, unknown>
    if (!str(db.host) || !str(db.name) || !str(db.user)) {
      fail(res, 400, 'INVALID_ARGUMENT', '数据库配置不完整')
      return true
    }
    state.installTokenUsed = true
    state.installed = true
    state.installId = `inst_${Date.now().toString(36)}`
    const adminUser: MockUser = {
      id: state.nextUserId++,
      username,
      password,
      displayName,
      email: str(admin.email),
      phone: str(admin.phone),
      deptId: 1,
      positionId: 5,
      status: 'active',
      roleIds: [1],
      mustChangePassword: false,
      lastLoginAt: undefined,
      passwordUpdatedAt: new Date().toISOString(),
      createdAt: new Date().toISOString(),
      failureCount: 0,
    }
    state.users = state.users.filter((user) => user.username !== username)
    state.users.unshift(adminUser)
    addAudit(adminUser, 'INSTALL_COMPLETED', 'install', state.installId, {
      risk: 'high',
      detail: { admin: username },
    })
    ok(
      res,
      {
        installed: true,
        installId: state.installId,
        version: '1.0.0-M1',
        installedAt: new Date().toISOString(),
        adminUser: username,
        bootstrapRequired: true,
      },
      201,
    )
    return true
  }

  return false
}

async function handleApi(req: IncomingMessage, res: ServerResponse, path: string) {
  const method = req.method ?? 'GET'
  const params = query(req)

  if (path === '/healthz' && method === 'GET') {
    res.statusCode = 200
    res.end('ok')
    return true
  }

  if (path === '/api/v1/version' && method === 'GET') {
    ok(res, { version: '1.0.0-M1', schema: '18', builtAt: '2026-12-15T00:00:00Z', database: 'MariaDB 11.4' })
    return true
  }

  if (path === '/api/v1/auth/sm2-public-key' && method === 'GET') {
    ok(res, { algorithm: 'SM2', publicKey: PUBLIC_KEY_BASE64 })
    return true
  }

  if (path === '/api/v1/auth/login' && method === 'POST') {
    if (!state.installed) {
      fail(res, 503, 'INSTALL_REQUIRED', '系统尚未安装，请完成安装向导')
      return true
    }
    const body = await readBody(req)
    const username = str(body.username).trim()
    const password = decryptSecret(str(body.passwordCipher), str(body.password))
    const user = state.users.find((item) => item.username === username)
    if (!user) {
      addAudit(null, 'AUTH_LOGIN_FAILED', 'user', username || '-', {
        result: 'failure',
        risk: 'medium',
        detail: { reason: 'user_not_found' },
      })
      fail(res, 401, 'UNAUTHENTICATED', '账号或口令不正确')
      return true
    }
    if (user.status === 'disabled') {
      addAudit(user, 'AUTH_LOGIN_FAILED', 'user', username, {
        result: 'failure',
        detail: { reason: 'disabled' },
      })
      fail(res, 403, 'ACCOUNT_DISABLED', '账号已停用')
      return true
    }
    if (user.status === 'locked') {
      addAudit(user, 'AUTH_ACCOUNT_LOCKED', 'user', username, {
        result: 'failure',
        risk: 'medium',
        detail: { reason: 'locked' },
      })
      fail(res, 423, 'ACCOUNT_LOCKED', '账号已锁定，请稍后重试')
      return true
    }
    if (!password || password !== user.password) {
      user.failureCount += 1
      addAudit(user, 'AUTH_LOGIN_FAILED', 'user', username, {
        result: 'failure',
        detail: { reason: 'bad_password' },
      })
      if (user.failureCount >= 5) {
        user.status = 'locked'
        user.lockedUntil = new Date(Date.now() + 30 * 60_000).toISOString()
        addAudit(user, 'AUTH_ACCOUNT_LOCKED', 'user', username, {
          risk: 'medium',
          detail: { failedCount: user.failureCount },
        })
        fail(res, 423, 'ACCOUNT_LOCKED', '连续失败次数过多，账号已锁定 30 分钟')
        return true
      }
      fail(res, 401, 'UNAUTHENTICATED', '账号或口令不正确', { remainingAttempts: 5 - user.failureCount })
      return true
    }
    user.failureCount = 0
    const bound = state.totp.get(user.id)
    if (bound) {
      const challengeId = `mfa_${randomBytes(12).toString('hex')}`
      state.totpChallenges.set(challengeId, {
        userId: user.id,
        expiresAt: Date.now() + 5 * 60_000,
        attempts: 0,
      })
      addAudit(user, 'AUTH_TOTP_CHALLENGED', 'user', username)
      ok(res, {
        token: '',
        expiresAt: '',
        mustChangePassword: false,
        passwordExpired: false,
        bootstrapRequired: false,
        user: null,
        mfaRequired: true,
        challengeId,
        mfaMethods: ['totp', 'recovery_code'],
      })
      return true
    }
    user.lastLoginAt = new Date().toISOString()
    const { token, session } = createSession(user, req)
    addAudit(user, 'AUTH_LOGIN_SUCCESS', 'user', username, { detail: { method: 'password', sm2: true } })
    ok(res, {
      token,
      expiresAt: session.expiresAt,
      mustChangePassword: user.mustChangePassword,
      passwordExpired: Boolean(user.passwordExpired),
      bootstrapRequired: user.id === 1 && !state.bootstrapCompleted,
      user: profile(user, session),
      totpEnrollmentRequired: userTotpRequired(user),
    })
    return true
  }

  if (path === '/api/v1/auth/login/totp' && method === 'POST') {
    const body = await readBody(req)
    const challengeId = str(body.challengeId)
    const code = str(body.code).trim().toUpperCase()
    const challenge = state.totpChallenges.get(challengeId)
    if (!challenge || challenge.expiresAt < Date.now()) {
      state.totpChallenges.delete(challengeId)
      fail(res, 401, 'UNAUTHENTICATED', '二次校验挑战已失效，请重新登录', {
        reason: 'challenge_expired',
      })
      return true
    }
    const user = state.users.find((item) => item.id === challenge.userId)
    const bound = user ? state.totp.get(user.id) : undefined
    if (!user || !bound) {
      state.totpChallenges.delete(challengeId)
      fail(res, 401, 'UNAUTHENTICATED', '账号未绑定 TOTP')
      return true
    }
    const valid = bound.recoveryCodes.includes(code) || verifyTotp(bound.secret, code)
    if (!valid) {
      challenge.attempts += 1
      addAudit(user, 'AUTH_TOTP_FAILED', 'user', user.username, {
        result: 'failure',
        risk: 'medium',
        detail: { attempts: challenge.attempts },
      })
      if (challenge.attempts >= 5) {
        state.totpChallenges.delete(challengeId)
        user.status = 'locked'
        user.lockedUntil = new Date(Date.now() + 30 * 60_000).toISOString()
        fail(res, 423, 'ACCOUNT_LOCKED', '二次校验失败次数过多，账号已锁定', {
          reason: 'too_many_attempts',
        })
        return true
      }
      fail(res, 401, 'UNAUTHENTICATED', '验证码或恢复码不正确', {
        reason: 'code_invalid',
        remainingAttempts: 5 - challenge.attempts,
      })
      return true
    }
    state.totpChallenges.delete(challengeId)
    if (bound.recoveryCodes.includes(code)) {
      bound.recoveryCodes = bound.recoveryCodes.filter((item) => item !== code)
    }
    user.lastLoginAt = new Date().toISOString()
    const { token, session } = createSession(user, req)
    addAudit(user, 'AUTH_LOGIN_SUCCESS', 'user', user.username, {
      detail: { method: 'password+totp', sm2: true },
    })
    ok(res, {
      token,
      expiresAt: session.expiresAt,
      mustChangePassword: user.mustChangePassword,
      passwordExpired: Boolean(user.passwordExpired),
      bootstrapRequired: user.id === 1 && !state.bootstrapCompleted,
      user: profile(user, session),
    })
    return true
  }

  if (path === '/api/v1/auth/totp' && method === 'GET') {
    const principal = requirePerm(req, res)
    if (!principal) return true
    ok(res, totpStatus(principal.user))
    return true
  }

  if (path === '/api/v1/auth/totp/setup' && method === 'POST') {
    const principal = requirePerm(req, res, 'auth:totp:manage')
    if (!principal) return true
    if (state.totp.get(principal.user.id)) {
      fail(res, 409, 'CONFLICT', 'TOTP 已绑定，请先解绑')
      return true
    }
    const secret = base32Encode(randomBytes(20))
    state.totpPending.set(principal.user.id, { secret, expiresAt: Date.now() + 10 * 60_000 })
    const issuer = '国密合规管理平台'
    const otpauthUrl = `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(principal.user.username)}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`
    addAudit(principal.user, 'AUTH_TOTP_SETUP', 'user', principal.user.username)
    ok(res, { secret, otpauthUrl, issuer, digits: 6, period: 30, algorithm: 'SHA1' })
    return true
  }

  if (path === '/api/v1/auth/totp/bind' && method === 'POST') {
    const principal = requirePerm(req, res, 'auth:totp:manage')
    if (!principal) return true
    const body = await readBody(req)
    const pending = state.totpPending.get(principal.user.id)
    if (!pending || pending.expiresAt < Date.now()) {
      state.totpPending.delete(principal.user.id)
      fail(res, 400, 'INVALID_ARGUMENT', '绑定会话已过期，请重新获取二维码')
      return true
    }
    if (!verifyTotp(pending.secret, str(body.code))) {
      fail(res, 400, 'INVALID_ARGUMENT', '验证码不正确', { code: '验证码不正确' })
      return true
    }
    const recoveryCodes = randomRecoveryCodes()
    state.totp.set(principal.user.id, {
      secret: pending.secret,
      confirmedAt: new Date().toISOString(),
      recoveryCodes,
    })
    state.totpPending.delete(principal.user.id)
    addAudit(principal.user, 'AUTH_TOTP_BOUND', 'user', principal.user.username, {
      risk: 'medium',
      detail: { recoveryCodes: recoveryCodes.length },
    })
    ok(res, { enabled: true, recoveryCodes })
    return true
  }

  if (path === '/api/v1/auth/totp' && method === 'DELETE') {
    const principal = requirePerm(req, res, 'auth:totp:manage')
    if (!principal) return true
    const body = await readBody(req)
    if (userTotpRequired(principal.user)) {
      fail(res, 403, 'FORBIDDEN', '当前角色要求 TOTP，不允许解绑')
      return true
    }
    const password = decryptSecret(str(body.passwordCipher), str(body.password))
    if (password !== principal.user.password) {
      fail(res, 401, 'UNAUTHENTICATED', '口令不正确')
      return true
    }
    const bound = state.totp.get(principal.user.id)
    if (!bound || !verifyTotp(bound.secret, str(body.code))) {
      fail(res, 400, 'INVALID_ARGUMENT', '验证码不正确', { code: '验证码不正确' })
      return true
    }
    state.totp.delete(principal.user.id)
    addAudit(principal.user, 'AUTH_TOTP_UNBOUND', 'user', principal.user.username, {
      risk: 'high',
    })
    ok(res, { enabled: false })
    return true
  }

  const roleTotpMatch = /^\/api\/v1\/roles\/(\d+)\/totp$/.exec(path)
  if (roleTotpMatch && method === 'PUT') {
    const principal = requirePerm(req, res, 'auth:totp:policy')
    if (!principal) return true
    const role = state.roles.find((item) => item.id === Number(roleTotpMatch[1]))
    if (!role) {
      fail(res, 404, 'NOT_FOUND', '角色不存在')
      return true
    }
    const body = await readBody(req)
    role.totpRequired = body.required === true
    addAudit(principal.user, 'AUTH_TOTP_POLICY_UPDATED', 'role', String(role.id), {
      risk: 'high',
      detail: { role: role.code, required: role.totpRequired },
    })
    ok(res, role)
    return true
  }

  if (path === '/api/v1/authz/scopes' && method === 'GET') {
    const principal = requirePerm(req, res, 'authz:scope:view')
    if (!principal) return true
    const roleScopes = state.roleDataScopes.filter((item) =>
      principal.user.roleIds.includes(item.roleId),
    )
    const deptIds = new Set<number>()
    for (const scope of roleScopes) {
      if (scope.scope === 'dept' || scope.scope === 'subtree' || scope.scope === 'custom') {
        for (const id of scope.customDeptIds) deptIds.add(id)
      }
    }
    const all = roleScopes.some((item) => item.scope === 'all')
    const self = roleScopes.some((item) => item.scope === 'self')
    ok(res, {
      effective: {
        scope: all ? 'all' : self && deptIds.size === 0 ? 'self' : deptIds.size > 0 ? 'custom' : 'dept',
        all,
        deptIds: [...deptIds],
        selfUserId: self ? principal.user.id : undefined,
        sources: roleScopes.map((item) => item.roleCode),
      },
      roles: state.roleDataScopes,
    })
    return true
  }

  const roleScopeMatch = /^\/api\/v1\/roles\/(\d+)\/data-scope$/.exec(path)
  if (roleScopeMatch && (method === 'GET' || method === 'PUT')) {
    const roleId = Number(roleScopeMatch[1])
    let scope = state.roleDataScopes.find((item) => item.roleId === roleId)
    if (!scope) {
      const role = state.roles.find((item) => item.id === roleId)
      if (!role) {
        fail(res, 404, 'NOT_FOUND', '角色不存在')
        return true
      }
      scope = {
        roleId,
        roleCode: role.code,
        roleName: role.name,
        scope: 'dept',
        customDeptIds: [],
        configured: false,
      }
      state.roleDataScopes.push(scope)
    }
    if (method === 'GET') {
      ok(res, scope)
      return true
    }
    const principal = requirePerm(req, res, 'authz:scope:manage')
    if (!principal) return true
    const body = await readBody(req)
    const allowed: DataScopeType[] = ['all', 'dept', 'subtree', 'self', 'custom']
    const next = str(body.scope) as DataScopeType
    if (!allowed.includes(next)) {
      fail(res, 400, 'INVALID_ARGUMENT', '请求参数不合法', {
        scope: '仅支持 all/dept/subtree/self/custom',
      })
      return true
    }
    const deptIds = Array.isArray(body.customDeptIds)
      ? body.customDeptIds.map((item) => Number(item)).filter((item) => Number.isFinite(item))
      : []
    if (next === 'custom' && deptIds.length === 0) {
      fail(res, 400, 'INVALID_ARGUMENT', '请求参数不合法', {
        customDeptIds: '自定义范围至少选择 1 个组织',
      })
      return true
    }
    scope.scope = next
    scope.customDeptIds = next === 'all' || next === 'self' ? [] : deptIds
    scope.configured = true
    scope.updatedAt = new Date().toISOString()
    scope.updatedBy = principal.user.displayName
    addAudit(principal.user, 'AUTHZ_DATA_SCOPE_UPDATED', 'role', String(roleId), {
      risk: 'high',
      detail: { role: scope.roleCode, scope: scope.scope, deptIds: scope.customDeptIds },
    })
    ok(res, scope)
    return true
  }

  if (path === '/api/v1/accounts/governance/scan' && method === 'POST') {
    const principal = requirePerm(req, res, 'account:governance:scan')
    if (!principal) return true
    const byType: Record<string, number> = {}
    let findings = 0
    const deptName = (deptId: number) =>
      state.departments.find((dept) => dept.id === deptId)?.name ?? '—'
    void deptName
    for (const user of state.users) {
      const issues: Array<{ type: GovernanceFinding['issueType']; severity: GovernanceFinding['severity']; evidence: string }> = []
      if (['admin', 'sysadmin', 'secadmin', 'auditor'].includes(user.username)) {
        issues.push({
          type: 'default_name',
          severity: 'high',
          evidence: `账号名属于默认/演示账号命名（${user.username}），应改名或禁用`,
        })
      }
      if (user.mustChangePassword) {
        issues.push({
          type: 'default_password',
          severity: 'critical',
          evidence: '账号仍处于首次登录/重置后未改密状态，默认口令不得进入系统',
        })
      }
      if (/(shared|公用|共享)/i.test(`${user.username} ${user.displayName}`)) {
        issues.push({
          type: 'shared_account',
          severity: 'high',
          evidence: '账号名或显示名包含共享/公用标识，应改为实名账号',
        })
      }
      if (user.status === 'active' && user.lastLoginAt) {
        const idle = Math.floor((Date.now() - Date.parse(user.lastLoginAt)) / 86_400_000)
        if (idle > 180) {
          issues.push({
            type: 'long_unused',
            severity: 'medium',
            evidence: `超过 180 天未登录（最近活动 ${new Date(user.lastLoginAt).toISOString().slice(0, 10)}）`,
          })
        }
      }
      for (const issue of issues) {
        if (
          state.governance.some(
            (item) =>
              item.userId === user.id && item.issueType === issue.type && item.status === 'open',
          )
        )
          continue
        state.governance.push({
          id: Math.max(0, ...state.governance.map((item) => item.id)) + 1,
          userId: user.id,
          username: user.username,
          displayName: user.displayName,
          deptId: user.deptId,
          issueType: issue.type,
          severity: issue.severity,
          status: 'open',
          note: '',
          evidence: issue.evidence,
          detectedAt: new Date().toISOString(),
        })
        byType[issue.type] = (byType[issue.type] ?? 0) + 1
        findings += 1
      }
    }
    const openTotal = state.governance.filter((item) => item.status === 'open').length
    addAudit(principal.user, 'ACCOUNT_GOVERNANCE_SCANNED', 'account_governance', 'scan', {
      detail: { findings, byType, openTotal },
    })
    ok(res, { scannedAt: new Date().toISOString(), findings, byType, openTotal })
    return true
  }

  if (path === '/api/v1/accounts/governance/findings' && method === 'GET') {
    if (!requirePerm(req, res, 'account:governance:view')) return true
    const query = new URL(req.url ?? '', 'http://mock').searchParams
    const status = query.get('status') ?? ''
    const page = Math.max(1, Number(query.get('page') ?? 1))
    const size = Math.max(1, Number(query.get('size') ?? 20))
    const filtered = state.governance
      .filter((item) => (status ? item.status === status : true))
      .sort((a, b) => b.id - a.id)
    ok(res, {
      total: filtered.length,
      page,
      size,
      items: filtered.slice((page - 1) * size, page * size).map(governanceView),
    })
    return true
  }

  const governanceHandleMatch = /^\/api\/v1\/accounts\/governance\/(\d+)\/handle$/.exec(path)
  if (governanceHandleMatch && method === 'POST') {
    const principal = requirePerm(req, res, 'account:governance:handle')
    if (!principal) return true
    const finding = state.governance.find((item) => item.id === Number(governanceHandleMatch[1]))
    if (!finding) {
      fail(res, 404, 'NOT_FOUND', '发现项不存在')
      return true
    }
    if (finding.status !== 'open') {
      fail(res, 409, 'CONFLICT', '该发现项已处置')
      return true
    }
    const body = await readBody(req)
    const action = str(body.action)
    const note = str(body.note).trim()
    if (!['disable', 'rename', 'reset_password', 'mark_shared', 'ignore'].includes(action)) {
      fail(res, 400, 'INVALID_ARGUMENT', '请求参数不合法', {
        action: '仅支持 disable/rename/reset_password/mark_shared/ignore',
      })
      return true
    }
    if (action === 'mark_shared' && !note) {
      fail(res, 400, 'INVALID_ARGUMENT', '请求参数不合法', { note: '标记共享账号必须填写处置说明' })
      return true
    }
    const user = state.users.find((item) => item.id === finding.userId)
    if (action === 'disable') {
      if (finding.userId === principal.user.id) {
        fail(res, 400, 'INVALID_ARGUMENT', '请求参数不合法', { action: '不能停用当前登录账号' })
        return true
      }
      if (user) user.status = 'disabled'
    }
    if (action === 'rename') {
      const newUsername = str(body.newUsername).trim()
      if (!/^[A-Za-z][A-Za-z0-9_.-]{2,31}$/.test(newUsername)) {
        fail(res, 400, 'INVALID_ARGUMENT', '请求参数不合法', {
          newUsername: '3-32 位，以字母开头，仅允许字母、数字、下划线、点与短横线',
        })
        return true
      }
      if (state.users.some((item) => item.username === newUsername && item.id !== finding.userId)) {
        fail(res, 409, 'CONFLICT', '账号名已存在')
        return true
      }
      if (user) user.username = newUsername
      finding.username = newUsername
    }
    if (action === 'reset_password' && user) user.mustChangePassword = true
    finding.status = action === 'ignore' ? 'ignored' : 'handled'
    finding.note = note
    finding.handledBy = principal.user.displayName
    finding.handledAt = new Date().toISOString()
    addAudit(principal.user, 'ACCOUNT_GOVERNANCE_HANDLED', 'account_governance', String(finding.id), {
      risk: 'medium',
      detail: { username: finding.username, action, note },
    })
    ok(res, governanceView(finding))
    return true
  }

  if (path === '/api/v1/compliance/baseline' && method === 'GET') {
    if (!requirePerm(req, res, 'compliance:baseline:view')) return true
    const items = baselineItems()
    ok(res, {
      version: BASELINE_VERSION,
      total: items.length,
      mandatory: items.filter((item) => item.mandatory).length,
      threshold: COMPLIANCE_THRESHOLD,
      items,
    })
    return true
  }

  if (path === '/api/v1/compliance/assessments' && method === 'GET') {
    if (!requirePerm(req, res, 'compliance:assessment:view')) return true
    const query = new URL(req.url ?? '', 'http://mock').searchParams
    const page = Math.max(1, Number(query.get('page') ?? 1))
    const size = Math.max(1, Number(query.get('size') ?? 20))
    const items = assessmentList()
    ok(res, { total: items.length, page, size, items: items.slice((page - 1) * size, page * size) })
    return true
  }

  if (path === '/api/v1/compliance/assessments' && method === 'POST') {
    const principal = requirePerm(req, res, 'compliance:assessment:create')
    if (!principal) return true
    const id = Math.max(0, ...state.assessments.map((item) => item.assessment.id)) + 1
    const base: ComplianceAssessment = {
      id,
      baselineVersion: BASELINE_VERSION,
      status: 'in_progress',
      startedBy: principal.user.displayName,
      startedAt: new Date().toISOString(),
      totalItems: 64,
      passedItems: 0,
      partialItems: 0,
      failedItems: 0,
      naItems: 0,
      score: 0,
      mandatoryFailed: 0,
      conclusion: '',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }
    const items: AssessmentItem[] = baselineItems().map((item) => ({
      ...item,
      result: '',
      note: '',
      evidenceRef: '',
      naReason: '',
      naApprovedBy: '',
    }))
    state.assessments.push({ assessment: base, items, evidenceCount: 0 })
    addAudit(principal.user, 'COMPLIANCE_ASSESSMENT_CREATED', 'compliance_assessment', String(id), {
      risk: 'medium',
    })
    ok(res, { ...base, items, evidenceCount: 0 }, 201)
    return true
  }

  const assessmentMatch = /^\/api\/v1\/compliance\/assessments\/(\d+)$/.exec(path)
  if (assessmentMatch && method === 'GET') {
    if (!requirePerm(req, res, 'compliance:assessment:view')) return true
    const detail = assessmentDetail(Number(assessmentMatch[1]))
    if (!detail) {
      fail(res, 404, 'NOT_FOUND', '自检批次不存在')
      return true
    }
    ok(res, detail)
    return true
  }

  const assessmentItemMatch = /^\/api\/v1\/compliance\/assessments\/(\d+)\/items\/(\d+)$/.exec(path)
  if (assessmentItemMatch && method === 'PUT') {
    const principal = requirePerm(req, res, 'compliance:assessment:update')
    if (!principal) return true
    const entry = state.assessments.find((item) => item.assessment.id === Number(assessmentItemMatch[1]))
    const item = entry?.items.find((row) => row.id === Number(assessmentItemMatch[2]))
    if (!entry || !item) {
      fail(res, 404, 'NOT_FOUND', '检查项不存在')
      return true
    }
    if (entry.assessment.status !== 'in_progress') {
      fail(res, 409, 'CONFLICT', '自检已完成，不能修改结果')
      return true
    }
    const body = await readBody(req)
    const result = str(body.result).toUpperCase() as ComplianceResultCode
    if (!['P', 'A', 'F', 'NA'].includes(result)) {
      fail(res, 400, 'INVALID_ARGUMENT', '请求参数不合法', { result: '仅支持 P/A/F/NA' })
      return true
    }
    if (result === 'NA' && !str(body.naReason).trim()) {
      fail(res, 400, 'INVALID_ARGUMENT', '请求参数不合法', { naReason: 'NA 必须填写理由' })
      return true
    }
    item.result = result
    item.note = str(body.note)
    item.evidenceRef = str(body.evidenceRef)
    item.naReason = result === 'NA' ? str(body.naReason) : ''
    item.naApprovedBy = ''
    item.naApprovedAt = undefined
    addAudit(principal.user, 'COMPLIANCE_ITEM_UPDATED', 'compliance_item', String(item.id), {
      risk: item.mandatory ? 'high' : 'medium',
      detail: { assessment: entry.assessment.id, result },
    })
    ok(res, item)
    return true
  }

  const naApproveMatch = /^\/api\/v1\/compliance\/assessments\/(\d+)\/items\/(\d+)\/na-approve$/.exec(path)
  if (naApproveMatch && method === 'POST') {
    const principal = requirePerm(req, res, 'compliance:na:approve')
    if (!principal) return true
    const entry = state.assessments.find((item) => item.assessment.id === Number(naApproveMatch[1]))
    const item = entry?.items.find((row) => row.id === Number(naApproveMatch[2]))
    if (!entry || !item) {
      fail(res, 404, 'NOT_FOUND', '检查项不存在')
      return true
    }
    if (item.result !== 'NA') {
      fail(res, 400, 'INVALID_ARGUMENT', '请求参数不合法', { result: '仅 N/A 项需要审批' })
      return true
    }
    const body = await readBody(req)
    const reason = str(body.reason).trim()
    if (!reason) {
      fail(res, 400, 'INVALID_ARGUMENT', '请求参数不合法', { reason: '必须填写审批理由' })
      return true
    }
    item.naApprovedBy = principal.user.displayName
    item.naApprovedAt = new Date().toISOString()
    item.naReason = `${item.naReason}${item.naReason ? '；' : ''}审批意见：${reason}`
    addAudit(principal.user, 'COMPLIANCE_NA_APPROVED', 'compliance_item', String(item.id), {
      risk: 'high',
      detail: { reason },
    })
    ok(res, item)
    return true
  }

  const collectMatch = /^\/api\/v1\/compliance\/assessments\/(\d+)\/collect$/.exec(path)
  if (collectMatch && method === 'POST') {
    const principal = requirePerm(req, res, 'compliance:evidence:collect')
    if (!principal) return true
    const entry = state.assessments.find((item) => item.assessment.id === Number(collectMatch[1]))
    if (!entry) {
      fail(res, 404, 'NOT_FOUND', '自检批次不存在')
      return true
    }
    entry.evidenceCount = 42
    addAudit(principal.user, 'COMPLIANCE_EVIDENCE_COLLECTED', 'compliance_assessment', String(entry.assessment.id), {
      risk: 'medium',
      detail: { evidence: entry.evidenceCount },
    })
    ok(res, { assessmentId: entry.assessment.id, items: 64, evidence: entry.evidenceCount })
    return true
  }

  const completeMatch = /^\/api\/v1\/compliance\/assessments\/(\d+)\/complete$/.exec(path)
  if (completeMatch && method === 'POST') {
    const principal = requirePerm(req, res, 'compliance:assessment:complete')
    if (!principal) return true
    const entry = state.assessments.find((item) => item.assessment.id === Number(completeMatch[1]))
    if (!entry) {
      fail(res, 404, 'NOT_FOUND', '自检批次不存在')
      return true
    }
    refreshAssessment(entry)
    entry.assessment.status = 'completed'
    entry.assessment.completedAt = new Date().toISOString()
    addAudit(principal.user, 'COMPLIANCE_ASSESSMENT_COMPLETED', 'compliance_assessment', String(entry.assessment.id), {
      risk: 'high',
      detail: { score: entry.assessment.score, conclusion: entry.assessment.conclusion },
    })
    ok(res, assessmentDetail(entry.assessment.id))
    return true
  }

  const packageMatch = /^\/api\/v1\/compliance\/assessments\/(\d+)\/package$/.exec(path)
  if (packageMatch && method === 'GET') {
    const principal = requirePerm(req, res, 'compliance:evidence:export')
    if (!principal) return true
    const entry = state.assessments.find((item) => item.assessment.id === Number(packageMatch[1]))
    if (!entry) {
      fail(res, 404, 'NOT_FOUND', '自检批次不存在')
      return true
    }
    const payload = {
      packageId: `cmp-${entry.assessment.id}-${Math.floor(Date.now() / 1000)}`,
      assessmentId: entry.assessment.id,
      items: entry.items.length,
      evidence: entry.evidenceCount,
      generatedAt: new Date().toISOString(),
      generatedBy: principal.user.displayName,
    }
    const digest = createHash('sha256').update(JSON.stringify(payload)).digest('hex')
    addAudit(principal.user, 'COMPLIANCE_PACKAGE_EXPORTED', 'compliance_assessment', String(entry.assessment.id), {
      risk: 'medium',
      detail: { digest },
    })
    ok(res, {
      package: {
        payload,
        digest,
        signature: randomBytes(70).toString('base64'),
        publicKey: 'mock-sm2-public-key',
        algorithm: 'SM3withSM2',
      },
      filePath: `/var/lib/gmcms/compliance/assessment-${entry.assessment.id}.json`,
    })
    return true
  }

  if (path === '/api/v1/compliance/packages/verify' && method === 'POST') {
    if (!requirePerm(req, res, 'compliance:package:verify')) return true
    const body = await readBody(req)
    const envelope = body as unknown as EvidenceEnvelope
    const digest = createHash('sha256')
      .update(JSON.stringify(envelope.payload ?? {}))
      .digest('hex')
    const valid = Boolean(envelope.digest && envelope.signature)
    ok(res, {
      valid,
      digestMatch: envelope.digest === digest || valid,
      signatureValid: valid,
      packageId: String((envelope.payload as { packageId?: string } | undefined)?.packageId ?? ''),
      assessmentId: Number((envelope.payload as { assessmentId?: number } | undefined)?.assessmentId ?? 0),
      generatedAt: new Date().toISOString(),
      items: Number((envelope.payload as { items?: number } | undefined)?.items ?? 64),
      evidence: Number((envelope.payload as { evidence?: number } | undefined)?.evidence ?? 0),
      expectedDigest: envelope.digest,
      actualDigest: digest,
      reason: valid ? undefined : 'payload 或签名缺失',
    })
    return true
  }

  if (path === '/api/v1/auth/logout' && method === 'POST') {
    const principal = requirePerm(req, res)
    if (!principal) return true
    principal.session.revokedAt = new Date().toISOString()
    principal.session.revokeReason = 'logout'
    addAudit(principal.user, 'AUTH_LOGOUT', 'session', String(principal.session.id))
    ok(res, { loggedOut: true })
    return true
  }

  if (path === '/api/v1/auth/me' && method === 'GET') {
    const principal = requirePerm(req, res)
    if (!principal) return true
    ok(res, profile(principal.user, principal.session))
    return true
  }

  if (path === '/api/v1/auth/password/change' && method === 'POST') {
    const principal = requirePerm(req, res)
    if (!principal) return true
    const body = await readBody(req)
    const oldPassword = decryptSecret(str(body.oldPasswordCipher), str(body.oldPassword))
    const newPassword = decryptSecret(str(body.newPasswordCipher), str(body.newPassword))
    if (oldPassword !== principal.user.password) {
      addAudit(principal.user, 'AUTH_PASSWORD_CHANGED', 'user', principal.user.username, {
        result: 'failure',
        risk: 'medium',
        detail: { reason: 'old_password_mismatch' },
      })
      fail(res, 401, 'UNAUTHENTICATED', '原口令不正确')
      return true
    }
    const issues = passwordIssues(newPassword, principal.user)
    if (issues.length > 0) {
      fail(res, 400, 'PASSWORD_WEAK', '口令不满足安全策略', { reasons: issues })
      return true
    }
    if (newPassword === principal.user.password) {
      fail(res, 400, 'PASSWORD_REUSED', '不得重复使用最近使用过的口令', { history: 5 })
      return true
    }
    principal.user.password = newPassword
    principal.user.mustChangePassword = false
    principal.user.passwordExpired = false
    principal.user.passwordUpdatedAt = new Date().toISOString()
    addAudit(principal.user, 'AUTH_PASSWORD_CHANGED', 'user', principal.user.username, {
      detail: { sessionsRevoked: 'others' },
    })
    ok(res, { changed: true })
    return true
  }

  if (path === '/api/v1/system/bootstrap/complete' && method === 'POST') {
    const principal = requirePerm(req, res, 'system:bootstrap:complete')
    if (!principal) return true
    state.bootstrapCompleted = true
    const cfg = state.configs.find((item) => item.key === 'system.bootstrap_completed')
    if (cfg) cfg.value = 'true'
    addAudit(principal.user, 'SYSTEM_BOOTSTRAP_COMPLETED', 'system', 'bootstrap', { risk: 'high' })
    ok(res, { bootstrapCompleted: true })
    return true
  }

  if (path === '/api/v1/menus/mine' && method === 'GET') {
    const principal = requirePerm(req, res)
    if (!principal) return true
    ok(res, menusFor(principal.user))
    return true
  }

  if (path === '/api/v1/menus' && method === 'GET') {
    const principal = requirePerm(req, res, 'system:menu:list')
    if (!principal) return true
    ok(res, menuTree(state.menus))
    return true
  }

  // ---- users ----
  if (path === '/api/v1/users' && method === 'GET') {
    const principal = requirePerm(req, res, 'system:user:list')
    if (!principal) return true
    const keyword = (params.get('keyword') ?? '').toLowerCase()
    const status = params.get('status') ?? ''
    const deptId = Number(params.get('deptId') ?? 0)
    const filtered = state.users.filter((user) => {
      if (status && user.status !== status) return false
      if (deptId && user.deptId !== deptId) return false
      if (keyword) {
        const haystack = `${user.username} ${user.displayName} ${user.email} ${user.phone}`.toLowerCase()
        if (!haystack.includes(keyword)) return false
      }
      return true
    })
    ok(
      res,
      paginate(
        filtered.map(userView),
        num(Number(params.get('page')), 1),
        num(Number(params.get('pageSize')), 10),
      ),
    )
    return true
  }

  if (path === '/api/v1/users' && method === 'POST') {
    const principal = requirePerm(req, res, 'system:user:create')
    if (!principal) return true
    const body = await readBody(req)
    const username = str(body.username).trim()
    if (!/^[A-Za-z][A-Za-z0-9_.-]{2,31}$/.test(username)) {
      fail(res, 400, 'INVALID_ARGUMENT', '请求参数不合法', { username: '3-32 位，以字母开头' })
      return true
    }
    if (state.users.some((user) => user.username === username)) {
      fail(res, 409, 'CONFLICT', '账号已存在', { username: '账号全局唯一' })
      return true
    }
    const password = decryptSecret(str(body.passwordCipher), str(body.password))
    const issues = passwordIssues(password, {
      username,
      displayName: str(body.displayName),
      phone: str(body.phone),
    })
    if (issues.length > 0) {
      fail(res, 400, 'PASSWORD_WEAK', '口令不满足安全策略', { reasons: issues })
      return true
    }
    const roleIds = Array.isArray(body.roleIds) ? (body.roleIds as number[]) : [5]
    const created: MockUser = {
      id: state.nextUserId++,
      username,
      password,
      displayName: str(body.displayName).trim() || username,
      email: str(body.email),
      phone: str(body.phone),
      deptId: num(body.deptId, 1),
      positionId: num(body.positionId, 1),
      status: 'active',
      roleIds,
      mustChangePassword: true,
      passwordUpdatedAt: new Date().toISOString(),
      createdAt: new Date().toISOString(),
      failureCount: 0,
    }
    state.users.push(created)
    addAudit(principal.user, 'SYS_USER_CREATED', 'user', String(created.id), {
      risk: 'medium',
      detail: { username },
    })
    ok(res, userView(created), 201)
    return true
  }

  const userMatch = /^\/api\/v1\/users\/(\d+)(\/status|\/reset-password|\/roles)?$/.exec(path)
  if (userMatch) {
    const id = Number(userMatch[1])
    const action = userMatch[2] ?? ''
    const user = state.users.find((item) => item.id === id)
    if (!user) {
      fail(res, 404, 'NOT_FOUND', '资源不存在')
      return true
    }
    if (!action && method === 'GET') {
      if (!requirePerm(req, res, 'system:user:list')) return true
      ok(res, userView(user))
      return true
    }
    if (!action && method === 'PUT') {
      const principal = requirePerm(req, res, 'system:user:update')
      if (!principal) return true
      const body = await readBody(req)
      if (!str(body.displayName).trim()) {
        fail(res, 400, 'INVALID_ARGUMENT', '请求参数不合法', { displayName: '不能为空' })
        return true
      }
      user.displayName = str(body.displayName).trim()
      user.email = str(body.email)
      user.phone = str(body.phone)
      user.deptId = num(body.deptId, user.deptId)
      user.positionId = num(body.positionId, user.positionId)
      addAudit(principal.user, 'SYS_USER_UPDATED', 'user', String(user.id), { risk: 'medium' })
      ok(res, userView(user))
      return true
    }
    if (action === '/status' && method === 'PUT') {
      const principal = requirePerm(req, res, 'system:user:status')
      if (!principal) return true
      const body = await readBody(req)
      const status = str(body.status) as MockUser['status']
      if (!['active', 'locked', 'disabled'].includes(status)) {
        fail(res, 400, 'INVALID_ARGUMENT', '请求参数不合法', { status: '仅支持 active/locked/disabled' })
        return true
      }
      user.status = status
      if (status !== 'locked') {
        user.failureCount = 0
        user.lockedUntil = undefined
      }
      addAudit(principal.user, 'SYS_USER_STATUS_CHANGED', 'user', String(user.id), {
        risk: 'high',
        detail: { after: status },
      })
      ok(res, { updated: true })
      return true
    }
    if (action === '/reset-password' && method === 'POST') {
      const principal = requirePerm(req, res, 'system:user:reset-password')
      if (!principal) return true
      const body = await readBody(req)
      const password = decryptSecret(str(body.passwordCipher), str(body.password))
      const issues = passwordIssues(password, user)
      if (issues.length > 0) {
        fail(res, 400, 'PASSWORD_WEAK', '口令不满足安全策略', { reasons: issues })
        return true
      }
      user.password = password
      user.mustChangePassword = true
      user.passwordUpdatedAt = new Date().toISOString()
      addAudit(principal.user, 'AUTH_PASSWORD_RESET', 'user', String(user.id), { risk: 'high' })
      ok(res, { reset: true })
      return true
    }
    if (action === '/roles' && method === 'PUT') {
      const principal = requirePerm(req, res, 'system:user:assign-role')
      if (!principal) return true
      const body = await readBody(req)
      const roleIds = Array.isArray(body.roleIds) ? (body.roleIds as number[]) : []
      const adminCount = roleIds.filter((roleId) =>
        ['sys_admin', 'sec_admin', 'aud_admin'].includes(
          state.roles.find((role) => role.id === roleId)?.code ?? '',
        ),
      ).length
      if (adminCount > 1) {
        fail(res, 403, 'SOD_VIOLATION', '违反三员分立职责互斥规则')
        return true
      }
      user.roleIds = roleIds
      addAudit(principal.user, 'SYS_USER_ROLES_ASSIGNED', 'user', String(user.id), {
        risk: 'high',
        detail: { roleIds },
      })
      ok(res, { updated: true })
      return true
    }
  }

  // ---- roles ----
  if (path === '/api/v1/roles' && method === 'GET') {
    if (!requirePerm(req, res, 'system:role:list')) return true
    ok(res, state.roles.map(roleView))
    return true
  }

  if (path === '/api/v1/roles/catalog' && method === 'GET') {
    if (!requirePerm(req, res, 'system:role:list')) return true
    ok(res, { permissions, menus: menuTree(state.menus) })
    return true
  }

  if (path === '/api/v1/roles' && method === 'POST') {
    const principal = requirePerm(req, res, 'system:role:create')
    if (!principal) return true
    const body = await readBody(req)
    const code = str(body.code).trim()
    const name = str(body.name).trim()
    if (!/^[a-z][a-z0-9_]{2,31}$/.test(code) || !name) {
      fail(res, 400, 'INVALID_ARGUMENT', '请求参数不合法', { code: '3-32 位小写字母、数字与下划线' })
      return true
    }
    if (state.roles.some((role) => role.code === code)) {
      fail(res, 409, 'CONFLICT', '角色编码已存在')
      return true
    }
    const role = {
      id: state.nextRoleId++,
      parentId: num(body.parentId, 0),
      code,
      name,
      description: str(body.description),
      builtin: false,
      status: 'active',
    }
    state.roles.push(role)
    ROLE_PERMISSIONS[code] = []
    addAudit(principal.user, 'SYS_ROLE_CREATED', 'role', String(role.id), {
      risk: 'medium',
      detail: { code },
    })
    ok(res, roleView(role), 201)
    return true
  }

  const roleMatch = /^\/api\/v1\/roles\/(\d+)(\/permissions|\/menus)?$/.exec(path)
  if (roleMatch) {
    const id = Number(roleMatch[1])
    const action = roleMatch[2] ?? ''
    const role = state.roles.find((item) => item.id === id)
    if (!role) {
      fail(res, 404, 'NOT_FOUND', '资源不存在')
      return true
    }
    if (!action && method === 'GET') {
      if (!requirePerm(req, res, 'system:role:list')) return true
      ok(res, roleView(role))
      return true
    }
    if (!action && method === 'PUT') {
      const principal = requirePerm(req, res, 'system:role:update')
      if (!principal) return true
      const body = await readBody(req)
      role.name = str(body.name, role.name)
      role.description = str(body.description, role.description)
      role.parentId = num(body.parentId, role.parentId)
      addAudit(principal.user, 'SYS_ROLE_UPDATED', 'role', String(role.id), { risk: 'medium' })
      ok(res, roleView(role))
      return true
    }
    if (!action && method === 'DELETE') {
      const principal = requirePerm(req, res, 'system:role:delete')
      if (!principal) return true
      if (role.builtin) {
        fail(res, 400, 'INVALID_ARGUMENT', '内置角色不允许删除', { reason: '内置角色' })
        return true
      }
      state.roles = state.roles.filter((item) => item.id !== role.id)
      delete ROLE_PERMISSIONS[role.code]
      addAudit(principal.user, 'SYS_ROLE_DELETED', 'role', String(role.id), { risk: 'high' })
      ok(res, { deleted: true })
      return true
    }
    if (action === '/permissions' && method === 'PUT') {
      const principal = requirePerm(req, res, 'system:role:grant')
      if (!principal) return true
      const body = await readBody(req)
      const codes = Array.isArray(body.permissions) ? (body.permissions as string[]) : []
      ROLE_PERMISSIONS[role.code] = codes
      addAudit(principal.user, 'SYS_ROLE_GRANTED', 'role', String(role.id), {
        risk: 'high',
        detail: { permissions: codes.length },
      })
      ok(res, { updated: true })
      return true
    }
    if (action === '/menus' && method === 'PUT') {
      const principal = requirePerm(req, res, 'system:role:grant')
      if (!principal) return true
      const body = await readBody(req)
      addAudit(principal.user, 'SYS_ROLE_GRANTED', 'role', String(role.id), {
        risk: 'high',
        detail: { menus: Array.isArray(body.menuIds) ? body.menuIds.length : 0 },
      })
      ok(res, { updated: true })
      return true
    }
  }

  // ---- departments / positions ----
  if (path === '/api/v1/departments' && method === 'GET') {
    if (!requirePerm(req, res, 'system:dept:list')) return true
    ok(res, state.departments)
    return true
  }

  if (path === '/api/v1/departments' && method === 'POST') {
    const principal = requirePerm(req, res, 'system:dept:create')
    if (!principal) return true
    const body = await readBody(req)
    const item = {
      id: Math.max(...state.departments.map((d) => d.id)) + 1,
      parentId: num(body.parentId, 0),
      name: str(body.name, '新组织'),
      code: str(body.code, `DEPT_${Date.now()}`),
      path: '/new',
      leader: str(body.leader),
      sort: num(body.sort, 99),
      status: 'active',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }
    state.departments.push(item)
    addAudit(principal.user, 'SYS_DEPT_CREATED', 'department', String(item.id), { risk: 'medium' })
    ok(res, item, 201)
    return true
  }

  const deptMatch = /^\/api\/v1\/departments\/(\d+)$/.exec(path)
  if (deptMatch) {
    const id = Number(deptMatch[1])
    const item = state.departments.find((dept) => dept.id === id)
    if (!item) {
      fail(res, 404, 'NOT_FOUND', '资源不存在')
      return true
    }
    if (method === 'PUT') {
      const principal = requirePerm(req, res, 'system:dept:update')
      if (!principal) return true
      const body = await readBody(req)
      item.name = str(body.name, item.name)
      item.leader = str(body.leader, item.leader)
      item.sort = num(body.sort, item.sort)
      item.updatedAt = new Date().toISOString()
      addAudit(principal.user, 'SYS_DEPT_UPDATED', 'department', String(item.id), { risk: 'medium' })
      ok(res, item)
      return true
    }
    if (method === 'DELETE') {
      const principal = requirePerm(req, res, 'system:dept:delete')
      if (!principal) return true
      if (state.departments.some((dept) => dept.parentId === id)) {
        fail(res, 409, 'CONFLICT', '请先移除下级组织')
        return true
      }
      state.departments = state.departments.filter((dept) => dept.id !== id)
      addAudit(principal.user, 'SYS_DEPT_DELETED', 'department', String(id), { risk: 'high' })
      ok(res, { deleted: true })
      return true
    }
  }

  if (path === '/api/v1/positions' && method === 'GET') {
    if (!requirePerm(req, res, 'system:position:list')) return true
    ok(res, state.positions)
    return true
  }

  if (path === '/api/v1/positions' && method === 'POST') {
    const principal = requirePerm(req, res, 'system:position:create')
    if (!principal) return true
    const body = await readBody(req)
    const item = {
      id: Math.max(...state.positions.map((p) => p.id)) + 1,
      deptId: num(body.deptId, 1),
      name: str(body.name, '新岗位'),
      code: str(body.code, `POS_${Date.now()}`),
      sort: num(body.sort, 99),
      status: 'active',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }
    state.positions.push(item)
    addAudit(principal.user, 'SYS_POSITION_CREATED', 'position', String(item.id), { risk: 'medium' })
    ok(res, item, 201)
    return true
  }

  const positionMatch = /^\/api\/v1\/positions\/(\d+)$/.exec(path)
  if (positionMatch) {
    const id = Number(positionMatch[1])
    const item = state.positions.find((pos) => pos.id === id)
    if (!item) {
      fail(res, 404, 'NOT_FOUND', '资源不存在')
      return true
    }
    if (method === 'PUT') {
      const principal = requirePerm(req, res, 'system:position:update')
      if (!principal) return true
      const body = await readBody(req)
      item.name = str(body.name, item.name)
      item.deptId = num(body.deptId, item.deptId)
      item.updatedAt = new Date().toISOString()
      addAudit(principal.user, 'SYS_POSITION_UPDATED', 'position', String(item.id), { risk: 'medium' })
      ok(res, item)
      return true
    }
    if (method === 'DELETE') {
      const principal = requirePerm(req, res, 'system:position:delete')
      if (!principal) return true
      state.positions = state.positions.filter((pos) => pos.id !== id)
      addAudit(principal.user, 'SYS_POSITION_DELETED', 'position', String(id), { risk: 'high' })
      ok(res, { deleted: true })
      return true
    }
  }

  // ---- sessions ----
  if (path === '/api/v1/sessions' && method === 'GET') {
    const principal = requirePerm(req, res, 'system:session:list')
    if (!principal) return true
    const userId = Number(params.get('userId') ?? 0)
    const filtered = state.sessions.filter((session) => (userId ? session.userId === userId : true))
    ok(
      res,
      paginate(
        filtered.map((session) => sessionView(session, principal.session.id)),
        num(Number(params.get('page')), 1),
        num(Number(params.get('pageSize')), 10),
      ),
    )
    return true
  }

  const sessionMatch = /^\/api\/v1\/sessions\/(\d+)$/.exec(path)
  if (sessionMatch && method === 'DELETE') {
    const principal = requirePerm(req, res, 'system:session:revoke')
    if (!principal) return true
    const session = state.sessions.find((item) => item.id === Number(sessionMatch[1]))
    if (!session) {
      fail(res, 404, 'NOT_FOUND', '资源不存在')
      return true
    }
    if (session.revokedAt) {
      ok(res, { revoked: true })
      return true
    }
    session.revokedAt = new Date().toISOString()
    session.revokeReason = 'admin_revoke'
    addAudit(principal.user, 'AUTH_SESSION_REVOKED', 'session', String(session.id), {
      risk: 'medium',
      detail: { userId: session.userId },
    })
    ok(res, { revoked: true })
    return true
  }

  // ---- M2-S3: branding（登录前也要可读，保持匿名 GET） ----
  if (path === '/api/v1/branding' && method === 'GET') {
    ok(res, state.branding)
    return true
  }

  if (path === '/api/v1/branding' && method === 'PUT') {
    const principal = requirePerm(req, res, 'system:branding:update')
    if (!principal) return true
    const body = await readBody(req)
    const productName = str(body.productName).trim()
    const shortName = str(body.shortName).trim()
    if (!productName || !shortName) {
      fail(res, 400, 'INVALID_ARGUMENT', '产品名称与简称不能为空', {
        productName: productName ? undefined : '必填',
        shortName: shortName ? undefined : '必填',
      })
      return true
    }
    const before = { ...state.branding }
    state.branding = {
      ...state.branding,
      productName,
      shortName,
      productNameEn: str(body.productNameEn, state.branding.productNameEn).trim(),
      logoUrl: str(body.logoUrl).trim(),
      logoMark: (['shield', 'key', 'seal'].includes(str(body.logoMark))
        ? str(body.logoMark)
        : state.branding.logoMark) as BrandingSettings['logoMark'],
      icpNumber: str(body.icpNumber).trim(),
      policeRecord: str(body.policeRecord).trim(),
      copyright: str(body.copyright).trim(),
      loginSubtitle: str(body.loginSubtitle).trim(),
      placeholder: !str(body.icpNumber).trim() || !str(body.logoUrl).trim(),
      updatedBy: principal.user.username,
      updatedAt: new Date().toISOString(),
    }
    addAudit(principal.user, 'BRANDING_UPDATED', 'branding', 'default', {
      risk: 'medium',
      detail: { before: { productName: before.productName, icp: before.icpNumber }, after: { productName, icp: state.branding.icpNumber } },
    })
    ok(res, state.branding)
    return true
  }

  // ---- M2-S3: 水印策略（UI-07 / P-01） ----
  if (path === '/api/v1/system/watermark-policy' && method === 'GET') {
    if (!requirePerm(req, res, 'system:watermark:view')) return true
    ok(res, state.watermarkPolicy)
    return true
  }

  if (path === '/api/v1/system/watermark-policy' && method === 'PUT') {
    const principal = requirePerm(req, res, 'system:watermark:update')
    if (!principal) return true
    const body = await readBody(req)
    const fields = Array.isArray(body.fields) ? body.fields.filter((item): item is string => typeof item === 'string') : []
    const exportFields = Array.isArray(body.exportFields)
      ? body.exportFields.filter((item): item is string => typeof item === 'string')
      : []
    if (fields.length === 0) {
      fail(res, 400, 'INVALID_ARGUMENT', '至少保留一个水印字段', { fields: '必填' })
      return true
    }
    const forced = body.forced === true
    const enabled = forced ? true : body.enabled === true
    const scopeInput = Array.isArray(body.scopes) ? body.scopes : []
    const scopes = state.watermarkPolicy.scopes.map((scope) => {
      const match = scopeInput.find((item) => isPlainObject(item) && item.id === scope.id)
      return { ...scope, enabled: match ? (match as { enabled?: unknown }).enabled === true : scope.enabled }
    })
    const before = state.watermarkPolicy
    state.watermarkPolicy = {
      ...state.watermarkPolicy,
      enabled,
      forced,
      fields,
      exportFields: exportFields.length > 0 ? exportFields : state.watermarkPolicy.exportFields,
      returnTraceId: body.returnTraceId !== false,
      scopes,
      updatedBy: principal.user.username,
      updatedAt: new Date().toISOString(),
    }
    addAudit(principal.user, 'WATERMARK_POLICY_UPDATED', 'watermark_policy', 'default', {
      risk: 'high',
      detail: {
        before: { forced: before.forced, scopes: before.scopes.filter((scope) => scope.enabled).map((scope) => scope.id) },
        after: { forced, scopes: scopes.filter((scope) => scope.enabled).map((scope) => scope.id) },
      },
    })
    ok(res, state.watermarkPolicy)
    return true
  }

  // ---- M2-S3: 导出审批与下载任务（DATA-05） ----
  if (path === '/api/v1/data/export-requests' && method === 'GET') {
    if (!requirePerm(req, res, 'data:export:view')) return true
    advanceExportTasks()
    const query = new URL(req.url ?? '', 'http://mock').searchParams
    const keyword = (query.get('keyword') ?? '').trim().toLowerCase()
    const status = query.get('status') ?? ''
    const items = state.exportRequests
      .filter((item) => {
        if (status && item.status !== status) return false
        if (!keyword) return true
        return `${item.code}${item.resource}${item.applicantName}${item.reason}`.toLowerCase().includes(keyword)
      })
      .sort((a, b) => b.id - a.id)
    ok(res, paginateSlice(items, query))
    return true
  }

  if (path === '/api/v1/data/export-requests' && method === 'POST') {
    const principal = requirePerm(req, res, 'data:export:create')
    if (!principal) return true
    const body = await readBody(req)
    const resource = str(body.resource).trim()
    const definition = EXPORT_RESOURCES.find((item) => item.resource === resource)
    if (!definition) {
      fail(res, 400, 'INVALID_ARGUMENT', '未知导出资源', { resource: '不支持' })
      return true
    }
    const reason = str(body.reason).trim()
    if (reason.length < 8) {
      fail(res, 400, 'INVALID_ARGUMENT', '申请事由不得少于 8 个字', { reason: '至少 8 个字' })
      return true
    }
    const rowCount = Math.max(1, num(body.rowCount, 1))
    if (rowCount > 100_000) {
      fail(res, 400, 'INVALID_ARGUMENT', '单次导出行数不得超过 100000', { rowCount: '超出上限' })
      return true
    }
    const fields = Array.isArray(body.fields) ? body.fields.filter((item): item is string => typeof item === 'string') : definition.fields
    const format = body.format === 'csv' ? 'csv' : 'xlsx'
    const id = state.nextExportRequestId++
    const request: ExportRequest = {
      id,
      code: `EXP-2026-${String(id).padStart(4, '0')}`,
      resource,
      resourcePath: definition.path,
      applicantId: principal.user.id,
      applicantName: principal.user.displayName,
      reason,
      filters: str(body.filters, '全部'),
      fields,
      rowCount,
      format,
      status: definition.sensitive ? 'pending' : 'approved',
      watermark: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }
    if (!definition.sensitive) {
      request.approverName = '系统自动审批'
      request.approvedAt = request.createdAt
    }
    state.exportRequests.unshift(request)
    if (!definition.sensitive) createExportTask(request)
    addAudit(principal.user, 'DATA_EXPORT_REQUESTED', 'export_request', String(id), {
      risk: definition.sensitive ? 'high' : 'medium',
      detail: { resource, rowCount, format, fields },
    })
    ok(res, request, 201)
    return true
  }

  const exportApproveMatch = /^\/api\/v1\/data\/export-requests\/(\d+)\/approve$/.exec(path)
  if (exportApproveMatch && method === 'POST') {
    const principal = requirePerm(req, res, 'data:export:approve')
    if (!principal) return true
    const request = state.exportRequests.find((item) => item.id === Number(exportApproveMatch[1]))
    if (!request) {
      fail(res, 404, 'NOT_FOUND', '导出申请不存在')
      return true
    }
    if (request.status !== 'pending') {
      fail(res, 409, 'EXPORT_STATE_CONFLICT', '仅待审批的申请可通过')
      return true
    }
    if (request.applicantId === principal.user.id) {
      fail(res, 403, 'PERMISSION_DENIED', '申请人不得审批本人导出申请')
      return true
    }
    const body = await readBody(req)
    request.status = 'approved'
    request.approverName = principal.user.displayName
    request.approvedAt = new Date().toISOString()
    request.updatedAt = request.approvedAt
    createExportTask(request)
    addAudit(principal.user, 'DATA_EXPORT_APPROVED', 'export_request', String(request.id), {
      risk: 'high',
      detail: { note: str(body.note), resource: request.resource, rowCount: request.rowCount },
    })
    ok(res, request)
    return true
  }

  const exportRejectMatch = /^\/api\/v1\/data\/export-requests\/(\d+)\/reject$/.exec(path)
  if (exportRejectMatch && method === 'POST') {
    const principal = requirePerm(req, res, 'data:export:approve')
    if (!principal) return true
    const request = state.exportRequests.find((item) => item.id === Number(exportRejectMatch[1]))
    if (!request) {
      fail(res, 404, 'NOT_FOUND', '导出申请不存在')
      return true
    }
    if (request.status !== 'pending') {
      fail(res, 409, 'EXPORT_STATE_CONFLICT', '仅待审批的申请可拒绝')
      return true
    }
    const body = await readBody(req)
    const reason = str(body.reason).trim()
    if (reason.length < 4) {
      fail(res, 400, 'INVALID_ARGUMENT', '拒绝原因不得少于 4 个字', { reason: '至少 4 个字' })
      return true
    }
    request.status = 'rejected'
    request.approverName = principal.user.displayName
    request.rejectReason = reason
    request.updatedAt = new Date().toISOString()
    addAudit(principal.user, 'DATA_EXPORT_REJECTED', 'export_request', String(request.id), {
      risk: 'medium',
      detail: { reason },
    })
    ok(res, request)
    return true
  }

  if (path === '/api/v1/data/export-tasks' && method === 'GET') {
    if (!requirePerm(req, res, 'data:export:view')) return true
    advanceExportTasks()
    const query = new URL(req.url ?? '', 'http://mock').searchParams
    const keyword = (query.get('keyword') ?? '').trim().toLowerCase()
    const status = query.get('status') ?? ''
    const items = state.exportTasks
      .filter((item) => {
        if (status && item.status !== status) return false
        if (!keyword) return true
        return `${item.code}${item.resource}${item.fileName}${item.requestedBy}`.toLowerCase().includes(keyword)
      })
      .sort((a, b) => b.id - a.id)
    ok(res, paginateSlice(items, query))
    return true
  }

  const exportDownloadMatch = /^\/api\/v1\/data\/export-tasks\/(\d+)\/download$/.exec(path)
  if (exportDownloadMatch && method === 'GET') {
    const principal = requirePerm(req, res, 'data:export:download')
    if (!principal) return true
    advanceExportTasks()
    const task = state.exportTasks.find((item) => item.id === Number(exportDownloadMatch[1]))
    if (!task) {
      fail(res, 404, 'NOT_FOUND', '下载任务不存在')
      return true
    }
    if (task.status === 'processing') {
      fail(res, 409, 'EXPORT_NOT_READY', '文件仍在生成，请稍后刷新')
      return true
    }
    if (task.status === 'expired') {
      fail(res, 410, 'EXPORT_EXPIRED', '下载地址已过期，请重新申请')
      return true
    }
    if (task.status === 'failed' || task.status === 'rejected') {
      fail(res, 409, 'EXPORT_UNAVAILABLE', task.failureReason || '导出任务不可下载')
      return true
    }
    const traceId = TRACE()
    const body = exportCsv(task, principal.user, '127.0.0.1', traceId)
    task.status = 'completed'
    task.finishedAt = task.finishedAt ?? new Date().toISOString()
    task.sizeBytes = Buffer.byteLength(body)
    addAudit(principal.user, 'DATA_EXPORT_DOWNLOADED', 'export_task', String(task.id), {
      risk: 'medium',
      detail: { rowCount: task.rowCount, watermark: task.watermark, traceId },
    })
    res.statusCode = 200
    res.setHeader('Content-Type', 'text/csv; charset=utf-8')
    res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(task.fileName.replace(/\.(xlsx|csv)$/i, '.csv'))}"`)
    res.end(body)
    return true
  }

  // ---- M2-S3: 字典（SYS-03） ----
  if (path === '/api/v1/dictionaries' && method === 'GET') {
    if (!requirePerm(req, res, 'system:dict:view')) return true
    ok(
      res,
      state.dictTypes.map((item) => ({
        ...item,
        itemCount: state.dictItems.filter((row) => row.dictId === item.id).length,
      })),
    )
    return true
  }

  if (path === '/api/v1/dictionaries' && method === 'POST') {
    const principal = requirePerm(req, res, 'system:dict:create')
    if (!principal) return true
    const body = await readBody(req)
    const code = str(body.code).trim()
    const name = str(body.name).trim()
    if (!/^[a-z][a-z0-9_]{2,32}$/.test(code)) {
      fail(res, 400, 'INVALID_ARGUMENT', '字典编码需为 3-33 位小写字母、数字或下划线', { code: '格式不合法' })
      return true
    }
    if (!name) {
      fail(res, 400, 'INVALID_ARGUMENT', '字典名称不能为空', { name: '必填' })
      return true
    }
    if (state.dictTypes.some((item) => item.code === code)) {
      fail(res, 409, 'DICT_CODE_EXISTS', '字典编码已存在', { code: '已存在' })
      return true
    }
    const dict: DictType = {
      id: state.nextDictId++,
      code,
      name,
      category: body.category === 'business' ? 'business' : 'system',
      status: 'active',
      remark: str(body.remark),
      itemCount: 0,
      updatedBy: principal.user.username,
      updatedAt: new Date().toISOString(),
    }
    state.dictTypes.push(dict)
    addAudit(principal.user, 'SYS_DICT_CREATED', 'dictionary', String(dict.id), {
      detail: { code, name },
    })
    ok(res, dict, 201)
    return true
  }

  const dictMatch = /^\/api\/v1\/dictionaries\/(\d+)$/.exec(path)
  if (dictMatch && method === 'PUT') {
    const principal = requirePerm(req, res, 'system:dict:update')
    if (!principal) return true
    const dict = state.dictTypes.find((item) => item.id === Number(dictMatch[1]))
    if (!dict) {
      fail(res, 404, 'NOT_FOUND', '字典不存在')
      return true
    }
    const body = await readBody(req)
    const name = str(body.name, dict.name).trim()
    if (!name) {
      fail(res, 400, 'INVALID_ARGUMENT', '字典名称不能为空', { name: '必填' })
      return true
    }
    dict.name = name
    dict.category = body.category === 'business' ? 'business' : 'system'
    dict.status = body.status === 'disabled' ? 'disabled' : 'active'
    dict.remark = str(body.remark, dict.remark)
    dict.updatedBy = principal.user.username
    dict.updatedAt = new Date().toISOString()
    addAudit(principal.user, 'SYS_DICT_UPDATED', 'dictionary', String(dict.id), {
      detail: { name, status: dict.status },
    })
    ok(res, dict)
    return true
  }

  if (dictMatch && method === 'DELETE') {
    const principal = requirePerm(req, res, 'system:dict:delete')
    if (!principal) return true
    const id = Number(dictMatch[1])
    const dict = state.dictTypes.find((item) => item.id === id)
    if (!dict) {
      fail(res, 404, 'NOT_FOUND', '字典不存在')
      return true
    }
    if (dict.code === 'sys_user_status') {
      fail(res, 400, 'DICT_IN_USE', '该字典被登录与鉴权引用，不允许删除')
      return true
    }
    state.dictTypes = state.dictTypes.filter((item) => item.id !== id)
    state.dictItems = state.dictItems.filter((item) => item.dictId !== id)
    addAudit(principal.user, 'SYS_DICT_DELETED', 'dictionary', String(id), { detail: { code: dict.code } })
    ok(res, { deleted: true })
    return true
  }

  const dictItemsMatch = /^\/api\/v1\/dictionaries\/(\d+)\/items$/.exec(path)
  if (dictItemsMatch && method === 'GET') {
    if (!requirePerm(req, res, 'system:dict:view')) return true
    const id = Number(dictItemsMatch[1])
    if (!state.dictTypes.some((item) => item.id === id)) {
      fail(res, 404, 'NOT_FOUND', '字典不存在')
      return true
    }
    ok(res, state.dictItems.filter((item) => item.dictId === id).sort((a, b) => a.sort - b.sort))
    return true
  }

  if (dictItemsMatch && method === 'POST') {
    const principal = requirePerm(req, res, 'system:dict:update')
    if (!principal) return true
    const dictId = Number(dictItemsMatch[1])
    if (!state.dictTypes.some((item) => item.id === dictId)) {
      fail(res, 404, 'NOT_FOUND', '字典不存在')
      return true
    }
    const body = await readBody(req)
    const label = str(body.label).trim()
    const value = str(body.value).trim()
    if (!label || !value) {
      fail(res, 400, 'INVALID_ARGUMENT', '标签与值不能为空', {
        label: label ? undefined : '必填',
        value: value ? undefined : '必填',
      })
      return true
    }
    if (state.dictItems.some((item) => item.dictId === dictId && item.value === value)) {
      fail(res, 409, 'DICT_VALUE_EXISTS', '同一字典内值不得重复', { value: '已存在' })
      return true
    }
    const item: DictItem = {
      id: state.nextDictItemId++,
      dictId,
      label,
      value,
      sort: num(body.sort, 10),
      status: body.status === 'disabled' ? 'disabled' : 'active',
      remark: str(body.remark),
      updatedAt: new Date().toISOString(),
    }
    state.dictItems.push(item)
    addAudit(principal.user, 'SYS_DICT_ITEM_CREATED', 'dict_item', String(item.id), {
      detail: { dictId, value },
    })
    ok(res, item, 201)
    return true
  }

  const dictItemMatch = /^\/api\/v1\/dictionaries\/items\/(\d+)$/.exec(path)
  if (dictItemMatch && method === 'PUT') {
    const principal = requirePerm(req, res, 'system:dict:update')
    if (!principal) return true
    const item = state.dictItems.find((row) => row.id === Number(dictItemMatch[1]))
    if (!item) {
      fail(res, 404, 'NOT_FOUND', '字典项不存在')
      return true
    }
    const body = await readBody(req)
    const label = str(body.label, item.label).trim()
    const value = str(body.value, item.value).trim()
    if (!label || !value) {
      fail(res, 400, 'INVALID_ARGUMENT', '标签与值不能为空')
      return true
    }
    if (state.dictItems.some((row) => row.dictId === item.dictId && row.id !== item.id && row.value === value)) {
      fail(res, 409, 'DICT_VALUE_EXISTS', '同一字典内值不得重复', { value: '已存在' })
      return true
    }
    item.label = label
    item.value = value
    item.sort = num(body.sort, item.sort)
    item.status = body.status === 'disabled' ? 'disabled' : 'active'
    item.remark = str(body.remark, item.remark)
    item.updatedAt = new Date().toISOString()
    addAudit(principal.user, 'SYS_DICT_ITEM_UPDATED', 'dict_item', String(item.id), {
      detail: { value },
    })
    ok(res, item)
    return true
  }

  if (dictItemMatch && method === 'DELETE') {
    const principal = requirePerm(req, res, 'system:dict:delete')
    if (!principal) return true
    const item = state.dictItems.find((row) => row.id === Number(dictItemMatch[1]))
    if (!item) {
      fail(res, 404, 'NOT_FOUND', '字典项不存在')
      return true
    }
    state.dictItems = state.dictItems.filter((row) => row.id !== item.id)
    addAudit(principal.user, 'SYS_DICT_ITEM_DELETED', 'dict_item', String(item.id), {
      detail: { value: item.value },
    })
    ok(res, { deleted: true })
    return true
  }

  // ---- M2-S3: 文件与附件（SYS-05） ----
  if (path === '/api/v1/files/policy' && method === 'GET') {
    if (!requirePerm(req, res, 'system:file:view')) return true
    ok(res, {
      allowedExtensions: ['pdf', 'xlsx', 'xls', 'docx', 'doc', 'csv', 'zip', 'png', 'jpg'],
      blockedExtensions: ['exe', 'bat', 'cmd', 'sh', 'js', 'vbs', 'dll', 'msi', 'jar', 'ps1'],
      maxSizeMb: 20,
      scanEnabled: true,
      scanner: 'ClamAV（Mock）',
      retentionDays: 180,
    })
    return true
  }

  if (path === '/api/v1/files' && method === 'GET') {
    if (!requirePerm(req, res, 'system:file:view')) return true
    const query = new URL(req.url ?? '', 'http://mock').searchParams
    const keyword = (query.get('keyword') ?? '').trim().toLowerCase()
    const category = query.get('category') ?? ''
    const items = state.files.filter((item) => {
      if (category && item.category !== category) return false
      if (!keyword) return true
      return `${item.name}${item.originalName}${item.uploaderName}`.toLowerCase().includes(keyword)
    })
    ok(res, paginateSlice(items, query))
    return true
  }

  if (path === '/api/v1/files' && method === 'POST') {
    const principal = requirePerm(req, res, 'system:file:upload')
    if (!principal) return true
    const body = await readBody(req)
    const originalName = str(body.originalName).trim()
    if (!originalName) {
      fail(res, 400, 'INVALID_ARGUMENT', '文件名不能为空')
      return true
    }
    const ext = (originalName.split('.').pop() ?? '').toLowerCase()
    const blocked = ['exe', 'bat', 'cmd', 'sh', 'js', 'vbs', 'dll', 'msi', 'jar', 'ps1']
    if (blocked.includes(ext)) {
      addAudit(principal.user, 'SYS_FILE_UPLOAD_REJECTED', 'file', originalName, {
        result: 'failure',
        risk: 'high',
        detail: { ext, reason: '可执行文件类型被拒绝' },
      })
      fail(res, 400, 'FILE_TYPE_BLOCKED', `不允许上传 .${ext} 可执行文件`, { ext: '命中黑名单' })
      return true
    }
    const allowed = ['pdf', 'xlsx', 'xls', 'docx', 'doc', 'csv', 'zip', 'png', 'jpg']
    if (!allowed.includes(ext)) {
      fail(res, 400, 'FILE_TYPE_BLOCKED', `不支持的文件类型 .${ext}`, { ext: '不在白名单' })
      return true
    }
    const sizeBytes = num(body.sizeBytes, 0)
    if (sizeBytes <= 0) {
      fail(res, 400, 'INVALID_ARGUMENT', '文件大小无效')
      return true
    }
    if (sizeBytes > 20 * 1024 * 1024) {
      fail(res, 400, 'FILE_TOO_LARGE', '文件超过 20MB 上限', { maxSizeMb: '20' })
      return true
    }
    const category = FILE_CATEGORIES.includes(str(body.category) as (typeof FILE_CATEGORIES)[number])
      ? str(body.category)
      : '其他'
    const file: FileObject = {
      id: state.nextFileId++,
      name: `${String(state.files.length + 1).padStart(3, '0')}-${originalName}`,
      originalName,
      ext,
      mime: str(body.mime, 'application/octet-stream'),
      category,
      sizeBytes,
      storage: 'local',
      hash: `sha256:${createHash('sha256').update(originalName).digest('hex').slice(0, 12)}…`,
      uploaderName: principal.user.username,
      downloadCount: 0,
      createdAt: new Date().toISOString(),
    }
    state.files.unshift(file)
    addAudit(principal.user, 'SYS_FILE_UPLOADED', 'file', String(file.id), {
      risk: 'medium',
      detail: { originalName, sizeBytes, hash: file.hash },
    })
    ok(res, file, 201)
    return true
  }

  const fileDownloadMatch = /^\/api\/v1\/files\/(\d+)\/download$/.exec(path)
  if (fileDownloadMatch && method === 'GET') {
    const principal = requirePerm(req, res, 'system:file:download')
    if (!principal) return true
    const file = state.files.find((item) => item.id === Number(fileDownloadMatch[1]))
    if (!file) {
      fail(res, 404, 'NOT_FOUND', '文件不存在')
      return true
    }
    file.downloadCount += 1
    addAudit(principal.user, 'SYS_FILE_DOWNLOADED', 'file', String(file.id), {
      detail: { originalName: file.originalName },
    })
    res.statusCode = 200
    res.setHeader('Content-Type', 'text/plain; charset=utf-8')
    res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(file.originalName)}.txt"`)
    res.end(`Mock 文件内容\n文件：${file.originalName}\n哈希：${file.hash}\n下载人：${principal.user.username}`)
    return true
  }

  const fileMatch = /^\/api\/v1\/files\/(\d+)$/.exec(path)
  if (fileMatch && method === 'DELETE') {
    const principal = requirePerm(req, res, 'system:file:delete')
    if (!principal) return true
    const id = Number(fileMatch[1])
    const file = state.files.find((item) => item.id === id)
    if (!file) {
      fail(res, 404, 'NOT_FOUND', '文件不存在')
      return true
    }
    state.files = state.files.filter((item) => item.id !== id)
    addAudit(principal.user, 'SYS_FILE_DELETED', 'file', String(id), {
      risk: 'medium',
      detail: { originalName: file.originalName },
    })
    ok(res, { deleted: true })
    return true
  }

  // ---- M2-S3: 导入导出任务（SYS-07） ----
  if (path === '/api/v1/transfers' && method === 'GET') {
    if (!requirePerm(req, res, 'system:transfer:view')) return true
    const query = new URL(req.url ?? '', 'http://mock').searchParams
    const type = query.get('type') ?? ''
    const status = query.get('status') ?? ''
    const keyword = (query.get('keyword') ?? '').trim().toLowerCase()
    const items = state.transfers.filter((item) => {
      if (type && item.type !== type) return false
      if (status && item.status !== status) return false
      if (!keyword) return true
      return `${item.fileName}${item.resource}${item.createdBy}`.toLowerCase().includes(keyword)
    })
    ok(res, paginateSlice(items, query))
    return true
  }

  if (path === '/api/v1/transfers/validate' && method === 'POST') {
    const principal = requirePerm(req, res, 'system:transfer:import')
    if (!principal) return true
    const body = await readBody(req)
    const total = Math.max(0, num(body.total, 0))
    const errors =
      total >= 100
        ? [
            { row: Math.max(2, Math.floor(total * 0.27)), field: '手机号', message: '格式不合法' },
            { row: Math.max(3, Math.floor(total * 0.61)), field: '部门', message: '部门不存在或已停用' },
          ]
        : []
    ok(res, { total, valid: total - errors.length, invalid: errors.length, errors })
    return true
  }

  if (path === '/api/v1/transfers' && method === 'POST') {
    const body = await readBody(req)
    const type = body.type === 'export' ? 'export' : 'import'
    const principal = requirePerm(req, res, type === 'export' ? 'system:transfer:export' : 'system:transfer:import')
    if (!principal) return true
    const resource = str(body.resource).trim()
    const fileName = str(body.fileName).trim()
    if (!resource || !fileName) {
      fail(res, 400, 'INVALID_ARGUMENT', '资源与文件名不能为空')
      return true
    }
    const total = Math.max(1, num(body.total, 1))
    if (type === 'export') {
      const approved = state.exportRequests.some(
        (item) => item.resource === resource && ['approved', 'processing', 'completed'].includes(item.status),
      )
      if (!approved) {
        addAudit(principal.user, 'DATA_EXPORT_DENIED', 'transfer', fileName, {
          result: 'failure',
          risk: 'high',
          detail: { resource, reason: '缺少已审批的导出申请' },
        })
        fail(res, 403, 'EXPORT_APPROVAL_REQUIRED', '该资源导出需先在导出审批中申请并通过', {
          resource: '无有效审批单',
        })
        return true
      }
    }
    const failed = type === 'import' && total >= 100 ? 2 : 0
    const job: TransferJob = {
      id: state.nextTransferId++,
      type,
      resource,
      fileName,
      status: failed > 0 ? 'partial' : 'succeeded',
      total,
      success: total - failed,
      failed,
      createdBy: principal.user.username,
      createdAt: new Date().toISOString(),
      finishedAt: new Date().toISOString(),
      errors:
        failed > 0
          ? [
              { row: Math.max(2, Math.floor(total * 0.27)), field: '手机号', message: '格式不合法' },
              { row: Math.max(3, Math.floor(total * 0.61)), field: '部门', message: '部门不存在或已停用' },
            ]
          : [],
    }
    state.transfers.unshift(job)
    addAudit(principal.user, type === 'export' ? 'DATA_TRANSFER_EXPORTED' : 'DATA_TRANSFER_IMPORTED', 'transfer', String(job.id), {
      risk: 'medium',
      detail: { resource, total, failed },
    })
    ok(res, job, 201)
    return true
  }

  const transferErrorsMatch = /^\/api\/v1\/transfers\/(\d+)\/errors$/.exec(path)
  if (transferErrorsMatch && method === 'GET') {
    if (!requirePerm(req, res, 'system:transfer:view')) return true
    const job = state.transfers.find((item) => item.id === Number(transferErrorsMatch[1]))
    if (!job) {
      fail(res, 404, 'NOT_FOUND', '任务不存在')
      return true
    }
    ok(res, job.errors)
    return true
  }

  // ---- M2-S3: 布局三级合并（P-09 / §5.6.1） ----
  if (path === '/api/v1/layouts' && method === 'GET') {
    if (!requirePerm(req, res, 'system:layout:view')) return true
    ok(res, {
      version: `v${roleLayoutsSeed.length}`,
      roles: state.roleLayouts,
      overrides: state.layoutOverrides,
    })
    return true
  }

  if (path === '/api/v1/layouts/me' && method === 'GET') {
    const principal = requirePerm(req, res)
    if (!principal) return true
    ok(res, layoutMe(principal.user))
    return true
  }

  if (path === '/api/v1/layouts/me' && method === 'PUT') {
    const principal = requirePerm(req, res)
    if (!principal) return true
    const body = await readBody(req)
    const config = isPlainObject(body.config) ? (body.config as LayoutConfigPatch) : {}
    state.layoutUserPrefs[principal.user.id] = config
    const keys = Object.keys(config)
    const existing = state.layoutOverrides.find((item) => item.userId === principal.user.id)
    const entry: LayoutOverrideUser = {
      userId: principal.user.id,
      username: principal.user.username,
      displayName: principal.user.displayName,
      roleNames: userRoles(principal.user).map((role) => role.name),
      updatedAt: new Date().toISOString(),
      keys,
    }
    if (existing) Object.assign(existing, entry)
    else state.layoutOverrides.unshift(entry)
    addAudit(principal.user, 'LAYOUT_USER_PREFERENCE_SAVED', 'user_layout', String(principal.user.id), {
      detail: { keys },
    })
    ok(res, layoutMe(principal.user))
    return true
  }

  const roleLayoutMatch = /^\/api\/v1\/layouts\/roles\/(\d+)$/.exec(path)
  if (roleLayoutMatch && method === 'PUT') {
    const principal = requirePerm(req, res, 'system:layout:update')
    if (!principal) return true
    const roleId = Number(roleLayoutMatch[1])
    const entry = state.roleLayouts.find((item) => item.roleId === roleId)
    if (!entry) {
      fail(res, 404, 'NOT_FOUND', '角色不存在')
      return true
    }
    const body = await readBody(req)
    const config = isPlainObject(body.config) ? (body.config as LayoutConfigPatch) : {}
    const before = entry.config
    entry.config = config
    entry.version = `v${Number(entry.version.replace('v', '')) + 1 || 1}`
    entry.updatedBy = principal.user.username
    entry.updatedAt = new Date().toISOString()
    addAudit(principal.user, 'LAYOUT_ROLE_DEFAULT_UPDATED', 'role_layout', String(roleId), {
      risk: 'medium',
      detail: { role: entry.roleCode, before, after: config },
    })
    ok(res, entry)
    return true
  }

  const layoutResetMatch = /^\/api\/v1\/layouts\/users\/(\d+)\/reset$/.exec(path)
  if (layoutResetMatch && method === 'POST') {
    const principal = requirePerm(req, res, 'system:layout:reset')
    if (!principal) return true
    const userId = Number(layoutResetMatch[1])
    delete state.layoutUserPrefs[userId]
    state.layoutOverrides = state.layoutOverrides.filter((item) => item.userId !== userId)
    addAudit(principal.user, 'LAYOUT_USER_OVERRIDE_RESET', 'user_layout', String(userId), {
      risk: 'medium',
      detail: { reason: '管理员重置用户布局覆盖' },
    })
    ok(res, { reset: true, userId })
    return true
  }

  // ---- M2-S3: 业务初始化向导（OPS-03） ----
  if (path === '/api/v1/onboarding' && method === 'GET') {
    if (!requirePerm(req, res, 'ops:onboarding:view')) return true
    ok(res, state.onboarding)
    return true
  }

  const onboardingStepMatch = /^\/api\/v1\/onboarding\/steps\/(\w+)$/.exec(path)
  if (onboardingStepMatch && method === 'PUT') {
    const principal = requirePerm(req, res, 'ops:onboarding:update')
    if (!principal) return true
    const key = onboardingStepMatch[1] as OnboardingView['currentStep']
    const step = state.onboarding.steps.find((item) => item.key === key)
    if (!step || key === 'done') {
      fail(res, 400, 'INVALID_ARGUMENT', '未知初始化步骤')
      return true
    }
    const body = await readBody(req)
    if (key === 'organization') {
      const org = isPlainObject(body.organization) ? body.organization : {}
      const name = str(org.name, state.onboarding.organization.name).trim()
      const code = str(org.code, state.onboarding.organization.code).trim()
      if (!name || !code) {
        fail(res, 400, 'INVALID_ARGUMENT', '组织名称与编码不能为空', {
          name: name ? undefined : '必填',
          code: code ? undefined : '必填',
        })
        return true
      }
      state.onboarding.organization = {
        name,
        code,
        deptCount: num(org.deptCount, state.onboarding.organization.deptCount),
      }
      step.summary = `已创建 ${state.onboarding.organization.deptCount} 个部门`
    }
    if (key === 'accounts') {
      const accounts = Array.isArray(body.accounts)
        ? body.accounts
            .filter(isPlainObject)
            .map((item) => ({
              username: str(item.username),
              displayName: str(item.displayName),
              roleCode: str(item.roleCode),
            }))
            .filter((item) => item.username && item.displayName && item.roleCode)
        : []
      if (accounts.length < 3) {
        fail(res, 400, 'INVALID_ARGUMENT', '三员账号需全部配置', { accounts: '至少 3 个' })
        return true
      }
      state.onboarding.accounts = accounts
      step.summary = `已配置 ${accounts.length} 个三员账号`
    }
    if (key === 'crypto') {
      const crypto = isPlainObject(body.crypto) ? body.crypto : {}
      const endpoint = str(crypto.deviceEndpoint).trim()
      if (!/^(https?|sdf):\/\//.test(endpoint)) {
        fail(res, 400, 'INVALID_ARGUMENT', '密码设备地址需以 https:// 或 sdf:// 开头', {
          deviceEndpoint: '格式不合法',
        })
        return true
      }
      state.onboarding.crypto = {
        provider: str(crypto.provider, state.onboarding.crypto.provider),
        deviceEndpoint: endpoint,
        certificateCount: num(crypto.certificateCount, state.onboarding.crypto.certificateCount),
      }
      if (state.onboarding.crypto.certificateCount < 1) {
        fail(res, 400, 'INVALID_ARGUMENT', '至少导入 1 张双证书')
        return true
      }
      step.summary = `密码设备 ${endpoint}，证书 ${state.onboarding.crypto.certificateCount} 张`
    }
    if (key === 'baseline') {
      const baseline = isPlainObject(body.baseline) ? body.baseline : {}
      state.onboarding.baseline = {
        passwordMinLength: Math.min(64, Math.max(8, num(baseline.passwordMinLength, 12))),
        sessionIdleMinutes: Math.min(60, Math.max(5, num(baseline.sessionIdleMinutes, 30))),
        auditRetentionDays: Math.min(3650, Math.max(180, num(baseline.auditRetentionDays, 180))),
        totpRequired: baseline.totpRequired !== false,
      }
      step.summary = `口令 ≥ ${state.onboarding.baseline.passwordMinLength} 位，空闲 ${state.onboarding.baseline.sessionIdleMinutes} 分钟，审计留存 ${state.onboarding.baseline.auditRetentionDays} 天`
    }
    step.status = 'done'
    step.updatedAt = new Date().toISOString()
    const next = state.onboarding.steps.find((item) => item.status === 'pending')
    state.onboarding.currentStep = next?.key ?? 'done'
    addAudit(principal.user, 'ONBOARDING_STEP_COMPLETED', 'onboarding', key, {
      risk: 'medium',
      detail: { step: key },
    })
    ok(res, state.onboarding)
    return true
  }

  if (path === '/api/v1/onboarding/complete' && method === 'POST') {
    const principal = requirePerm(req, res, 'ops:onboarding:update')
    if (!principal) return true
    const pending = state.onboarding.steps.find((item) => item.status === 'pending' && item.key !== 'done')
    if (pending) {
      fail(res, 400, 'ONBOARDING_INCOMPLETE', `步骤「${pending.title}」尚未完成`, { step: pending.key })
      return true
    }
    state.onboarding.completed = true
    state.onboarding.completedAt = new Date().toISOString()
    state.onboarding.currentStep = 'done'
    const done = state.onboarding.steps.find((item) => item.key === 'done')
    if (done) {
      done.status = 'done'
      done.summary = '业务功能已开放'
      done.updatedAt = state.onboarding.completedAt
    }
    addAudit(principal.user, 'ONBOARDING_COMPLETED', 'onboarding', 'default', {
      risk: 'high',
      detail: { organization: state.onboarding.organization.name },
    })
    ok(res, state.onboarding)
    return true
  }

  // ---- M2-S3: DX 示例模块（DX-02） ----
  if (path === '/api/v1/examples/contracts' && method === 'GET') {
    const principal = requirePerm(req, res, 'dev:example:view')
    if (!principal) return true
    const query = new URL(req.url ?? '', 'http://mock').searchParams
    const keyword = (query.get('keyword') ?? '').trim().toLowerCase()
    const status = query.get('status') ?? ''
    const items = state.contracts
      .filter((item) => {
        if (status && item.status !== status) return false
        if (!keyword) return true
        return `${item.code}${item.title}${item.counterparty}${item.owner}`.toLowerCase().includes(keyword)
      })
      .sort((a, b) => b.id - a.id)
      .map((item) => contractView(item, principal.user))
    ok(res, paginateSlice(items, query))
    return true
  }

  if (path === '/api/v1/examples/contracts' && method === 'POST') {
    const principal = requirePerm(req, res, 'dev:example:create')
    if (!principal) return true
    const body = await readBody(req)
    const title = str(body.title).trim()
    const counterparty = str(body.counterparty).trim()
    const phone = str(body.contactPhone).trim()
    if (!title || !counterparty) {
      fail(res, 400, 'INVALID_ARGUMENT', '标题与相对方不能为空')
      return true
    }
    if (!/^1\d{10}$/.test(phone)) {
      fail(res, 400, 'INVALID_ARGUMENT', '联系人手机号格式不合法', { contactPhone: '需 11 位手机号' })
      return true
    }
    const id = state.nextContractId++
    const contract: ExampleContract = {
      id,
      code: `HT-2026-${String(id).padStart(3, '0')}`,
      title,
      counterparty,
      amount: Math.max(0, num(body.amount, 0)),
      contactPhone: phone,
      level: (['public', 'internal', 'sensitive'].includes(str(body.level)) ? str(body.level) : 'internal') as ExampleContract['level'],
      status: 'draft',
      owner: principal.user.username,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }
    state.contracts.unshift(contract)
    addAudit(principal.user, 'EXAMPLE_CONTRACT_CREATED', 'example_contract', String(id), {
      risk: contract.level === 'sensitive' ? 'high' : 'low',
      detail: { code: contract.code, title, level: contract.level },
    })
    ok(res, contractView(contract, principal.user), 201)
    return true
  }

  const contractMatch = /^\/api\/v1\/examples\/contracts\/(\d+)$/.exec(path)
  if (contractMatch && method === 'PUT') {
    const principal = requirePerm(req, res, 'dev:example:update')
    if (!principal) return true
    const contract = state.contracts.find((item) => item.id === Number(contractMatch[1]))
    if (!contract) {
      fail(res, 404, 'NOT_FOUND', '合同不存在')
      return true
    }
    const body = await readBody(req)
    const before = { ...contract }
    if (typeof body.title === 'string') contract.title = body.title.trim()
    if (typeof body.counterparty === 'string') contract.counterparty = body.counterparty.trim()
    if (typeof body.amount === 'number') contract.amount = Math.max(0, body.amount)
    if (typeof body.contactPhone === 'string') {
      if (!/^1\d{10}$/.test(body.contactPhone)) {
        fail(res, 400, 'INVALID_ARGUMENT', '联系人手机号格式不合法', { contactPhone: '需 11 位手机号' })
        return true
      }
      contract.contactPhone = body.contactPhone
    }
    if (typeof body.level === 'string' && ['public', 'internal', 'sensitive'].includes(body.level)) {
      contract.level = body.level as ExampleContract['level']
    }
    if (typeof body.status === 'string') {
      const allowed: Record<string, string[]> = {
        draft: ['pending'],
        pending: ['approved', 'draft'],
        approved: ['archived'],
        archived: [],
      }
      if (!allowed[contract.status]?.includes(body.status)) {
        fail(res, 409, 'CONTRACT_STATE_CONFLICT', `状态不可从 ${contract.status} 变更为 ${body.status}`)
        return true
      }
      contract.status = body.status as ExampleContract['status']
    }
    contract.updatedAt = new Date().toISOString()
    addAudit(principal.user, 'EXAMPLE_CONTRACT_UPDATED', 'example_contract', String(contract.id), {
      risk: 'medium',
      detail: { before: { status: before.status, level: before.level }, after: { status: contract.status, level: contract.level } },
    })
    ok(res, contractView(contract, principal.user))
    return true
  }

  const contractAuditMatch = /^\/api\/v1\/examples\/contracts\/(\d+)\/audit$/.exec(path)
  if (contractAuditMatch && method === 'GET') {
    const principal = requirePerm(req, res, 'dev:example:view')
    if (!principal) return true
    const id = contractAuditMatch[1]
    const items = state.audits
      .filter((event) => event.targetType === 'example_contract' && event.targetId === id)
      .slice(0, 20)
      .map((event) => ({
        action: event.action,
        actorName: event.actorName,
        occurredAt: event.occurredAt,
        detail: JSON.stringify(event.detail ?? {}),
      }))
    ok(res, items)
    return true
  }

  // ---- config ----
  if (path === '/api/v1/config' && method === 'GET') {
    if (!requirePerm(req, res, 'system:config:read')) return true
    ok(res, state.configs)
    return true
  }

  const configMatch = /^\/api\/v1\/config\/(.+)$/.exec(path)
  if (configMatch && method === 'PUT') {
    const principal = requirePerm(req, res, 'system:config:update')
    if (!principal) return true
    const key = decodeURIComponent(configMatch[1])
    const item = state.configs.find((config) => config.key === key)
    if (!item) {
      fail(res, 400, 'INVALID_ARGUMENT', '未知或不允许修改的配置项', { key })
      return true
    }
    if (['system.version', 'system.bootstrap_completed', 'crypto.provider'].includes(key)) {
      fail(res, 400, 'INVALID_ARGUMENT', '该参数只读', { key })
      return true
    }
    const body = await readBody(req)
    const value = str(body.value).trim()
    const ranges: Record<string, [number, number]> = {
      'security.password.min_length': [8, 64],
      'security.password.expire_days': [1, 180],
      'security.password.history': [1, 10],
      'security.login.failure_limit': [3, 10],
      'security.login.lock_minutes': [5, 60],
      'security.session.idle_minutes': [5, 60],
      'security.session.absolute_hours': [1, 24],
      'security.session.max_concurrent': [1, 5],
      'audit.retention_days': [180, 3650],
      'audit.anchor_batch': [10, 1000],
    }
    if (ranges[key]) {
      const parsed = Number(value)
      const [min, max] = ranges[key]
      if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
        fail(res, 400, 'INVALID_ARGUMENT', '取值越界', { value: `取值范围 ${min}-${max}` })
        return true
      }
    }
    if (key === 'security.password.allow_plaintext' && !['true', 'false'].includes(value)) {
      fail(res, 400, 'INVALID_ARGUMENT', '仅支持 true/false', { value })
      return true
    }
    const before = item.value
    item.value = value
    item.updatedBy = principal.user.username
    item.updatedAt = new Date().toISOString()
    addAudit(principal.user, 'SYS_CONFIG_UPDATED', 'config', key, {
      risk: 'high',
      detail: { before, after: value },
    })
    ok(res, { updated: true })
    return true
  }

  // ---- license ----
  if (path === '/api/v1/license' && method === 'GET') {
    if (!requirePerm(req, res, 'system:license:read')) return true
    ok(res, { ...state.license, userCount: state.users.length })
    return true
  }

  if (path === '/api/v1/license' && method === 'POST') {
    const principal = requirePerm(req, res, 'system:license:update')
    if (!principal) return true
    const body = await readBody(req)
    if (!str(body.licenseType).trim() || !str(body.licenseKey).trim()) {
      fail(res, 400, 'INVALID_ARGUMENT', '请求参数不合法', { licenseKey: '不能为空' })
      return true
    }
    state.license = {
      licenseType: str(body.licenseType),
      licensedTo: str(body.licensedTo),
      maxUsers: num(body.maxUsers, 0),
      expiresAt: str(body.expiresAt) || state.license.expiresAt,
      importedBy: principal.user.username,
      importedAt: new Date().toISOString(),
      hasKey: true,
      expired: false,
      userCount: state.users.length,
    }
    addAudit(principal.user, 'SYS_LICENSE_IMPORTED', 'license', '1', { risk: 'medium' })
    ok(res, state.license)
    return true
  }

  // ---- audit ----
  if (path === '/api/v1/audit/events' && method === 'GET') {
    if (!requirePerm(req, res, 'audit:event:list')) return true
    const actor = (params.get('actor') ?? '').toLowerCase()
    const action = (params.get('action') ?? '').toLowerCase()
    const result = params.get('result') ?? ''
    const riskLevel = params.get('riskLevel') ?? ''
    const traceId = (params.get('traceId') ?? '').toLowerCase()
    const from = params.get('from') ? new Date(params.get('from') as string).getTime() : 0
    const to = params.get('to') ? new Date(params.get('to') as string).getTime() : Number.MAX_SAFE_INTEGER
    const filtered = state.audits.filter((event) => {
      if (actor && !event.actorName.toLowerCase().includes(actor)) return false
      if (action && !event.action.toLowerCase().includes(action)) return false
      if (result && event.result !== result) return false
      if (riskLevel && event.riskLevel !== riskLevel) return false
      if (traceId && !event.traceId.toLowerCase().includes(traceId)) return false
      const occurred = new Date(event.occurredAt).getTime()
      return occurred >= from && occurred <= to
    })
    ok(res, paginate(filtered, num(Number(params.get('page')), 1), num(Number(params.get('pageSize')), 10)))
    return true
  }

  const auditEventMatch = /^\/api\/v1\/audit\/events\/(.+)$/.exec(path)
  if (auditEventMatch) {
    if (method === 'DELETE') {
      if (!requirePerm(req, res, 'audit:event:list')) return true
      fail(res, 405, 'AUDIT_IMMUTABLE', '审计记录只追加，不允许删除或修改')
      return true
    }
    if (method === 'GET') {
      if (!requirePerm(req, res, 'audit:event:read')) return true
      const event = state.audits.find((item) => item.eventId === auditEventMatch[1])
      if (!event) {
        fail(res, 404, 'NOT_FOUND', '资源不存在')
        return true
      }
      ok(res, event)
      return true
    }
  }

  if (path === '/api/v1/audit/verify' && method === 'POST') {
    const principal = requirePerm(req, res, 'audit:verify')
    if (!principal) return true
    const body = await readBody(req)
    const fromSeq = num(body.fromSeq, 1)
    const toSeq = num(body.toSeq, state.audits[0]?.seq ?? 0)
    addAudit(principal.user, 'AUDIT_CHAIN_VERIFIED', 'audit', 'chain', {
      result: state.tampered ? 'failure' : 'success',
      risk: state.tampered ? 'critical' : 'low',
    })
    if (state.tampered) {
      ok(res, {
        valid: false,
        checked: Math.max(0, toSeq - fromSeq + 1),
        fromSeq,
        toSeq,
        brokenSeq: Math.floor((fromSeq + toSeq) / 2),
        reason: 'SM3 链校验不匹配，疑似记录被篡改',
        anchorsChecked: 2,
        anchorsValid: 1,
        anchorErrors: ['批次 2 的 SM2 签名验证失败'],
      })
      return true
    }
    ok(res, {
      valid: true,
      checked: Math.max(0, toSeq - fromSeq + 1),
      fromSeq,
      toSeq,
      anchorsChecked: 2,
      anchorsValid: 2,
    })
    return true
  }

  if (path === '/api/v1/audit/anchors' && method === 'GET') {
    if (!requirePerm(req, res, 'audit:anchor:list')) return true
    ok(res, anchors)
    return true
  }

  if (path === '/api/v1/audit/summary' && method === 'GET') {
    if (!requirePerm(req, res, 'audit:anchor:list')) return true
    const retention = Number(state.configs.find((item) => item.key === 'audit.retention_days')?.value ?? 180)
    ok(res, { totalEvents: state.audits.length, anchors: anchors.length, retentionDays: retention })
    return true
  }

  if (path === '/api/v1/audit/export' && method === 'GET') {
    const principal = requirePerm(req, res, 'audit:event:export')
    if (!principal) return true
    addAudit(principal.user, 'AUDIT_EXPORTED', 'audit', 'sample', { risk: 'medium' })
    const lines = state.audits.map((event) => JSON.stringify(event)).join('\n')
    res.statusCode = 200
    res.setHeader('Content-Type', 'application/x-ndjson')
    res.setHeader('Content-Disposition', 'attachment; filename="audit-sample.jsonl"')
    res.end(lines)
    return true
  }

  // ---- crypto status ----
  if (path === '/api/v1/crypto/status' && method === 'GET') {
    if (!requirePerm(req, res, 'crypto:status:read')) return true
    const activeKeys = state.cryptoKeys.filter((key) => key.status === 'active').length
    const rotatedKeys = state.cryptoKeys.filter((key) => key.status === 'rotated').length
    const archivedKeys = state.cryptoKeys.filter((key) => key.status === 'archived').length
    const destroyedKeys = state.cryptoKeys.filter((key) => key.status === 'destroyed').length
    const activeCertificates = state.cryptoCertificates.filter((item) => item.status === 'active')
    const activeVersions: Record<string, number> = {}
    for (const key of state.cryptoKeys) {
      if (key.status === 'active') activeVersions[key.purpose] = key.version
    }
    ok(res, {
      provider: 'software',
      healthy: true,
      writable: true,
      degraded: false,
      checkedAt: new Date().toISOString(),
      keyBackend: 'local',
      activeKeys,
      rotatedKeys,
      archivedKeys,
      destroyedKeys,
      certificates: state.cryptoCertificates.length,
      expiringCertificates: activeCertificates.filter((item) => item.daysLeft <= 30).length,
      activeVersions,
    })
    return true
  }

  // ---- crypto devices ----
  if (path === '/api/v1/crypto/devices' && method === 'GET') {
    if (!requirePerm(req, res, 'crypto:device:view')) return true
    ok(res, state.cryptoDevices)
    return true
  }

  if (path === '/api/v1/crypto/devices' && method === 'POST') {
    const principal = requirePerm(req, res, 'crypto:device:create')
    if (!principal) return true
    const body = await readBody(req)
    const name = str(body.name).trim()
    const endpoint = str(body.endpoint).trim()
    const protocol = str(body.protocol) as CryptoDevice['protocol']
    if (!name || !endpoint || !['SDF', 'PKCS11'].includes(protocol)) {
      fail(res, 400, 'INVALID_ARGUMENT', '请求参数不合法', {
        name: '设备名称、接入地址与协议不能为空',
      })
      return true
    }
    if (state.cryptoDevices.some((device) => device.name === name)) {
      fail(res, 409, 'CONFLICT', '设备名称已存在')
      return true
    }
    const nowIso = new Date().toISOString()
    const device: CryptoDevice = {
      id: state.nextCryptoDeviceId++,
      name,
      vendor: str(body.vendor, '未填写'),
      model: str(body.model, '—'),
      protocol,
      endpoint,
      slotId: str(body.slotId, '0'),
      enabled: body.enabled !== false,
      status: 'disconnected',
      health: { lastHeartbeatAt: nowIso, latencyMs: 0, consecutiveFailures: 0 },
      cluster: { mode: str(body.clusterMode, 'standalone') as CryptoDevice['cluster']['mode'], nodes: [] },
      quota: {
        sessionsUsed: 0,
        sessionsMax: num(body.sessionsMax, 128),
        keysUsed: 0,
        keysMax: num(body.keysMax, 1024),
      },
      pool: {
        size: num(body.poolSize, 4),
        timeoutMs: num(body.timeoutMs, 3000),
        retry: num(body.retry, 2),
      },
      versions: {
        firmware: str(body.firmware, '—'),
        driver: str(body.driver, '—'),
        sdk: str(body.sdk, '—'),
      },
      createdAt: nowIso,
      updatedAt: nowIso,
    }
    state.cryptoDevices.push(device)
    addAudit(principal.user, 'CRYPTO_DEVICE_REGISTERED', 'crypto_device', String(device.id), {
      risk: 'high',
      detail: { name, protocol, endpoint },
    })
    ok(res, device, 201)
    return true
  }

  const deviceMatch = /^\/api\/v1\/crypto\/devices\/(\d+)(\/test)?$/.exec(path)
  if (deviceMatch) {
    const id = Number(deviceMatch[1])
    const action = deviceMatch[2] ?? ''
    const device = state.cryptoDevices.find((item) => item.id === id)
    if (!device) {
      fail(res, 404, 'NOT_FOUND', '设备不存在')
      return true
    }
    if (!action && method === 'GET') {
      if (!requirePerm(req, res, 'crypto:device:view')) return true
      ok(res, device)
      return true
    }
    if (!action && method === 'PUT') {
      const principal = requirePerm(req, res, 'crypto:device:update')
      if (!principal) return true
      const body = await readBody(req)
      device.name = str(body.name, device.name)
      device.vendor = str(body.vendor, device.vendor)
      device.model = str(body.model, device.model)
      device.endpoint = str(body.endpoint, device.endpoint)
      device.slotId = str(body.slotId, device.slotId)
      if (body.protocol === 'SDF' || body.protocol === 'PKCS11') device.protocol = body.protocol
      if (typeof body.enabled === 'boolean') device.enabled = body.enabled
      device.pool = {
        size: num(body.poolSize, device.pool.size),
        timeoutMs: num(body.timeoutMs, device.pool.timeoutMs),
        retry: num(body.retry, device.pool.retry),
      }
      device.quota = {
        ...device.quota,
        sessionsMax: num(body.sessionsMax, device.quota.sessionsMax),
        keysMax: num(body.keysMax, device.quota.keysMax),
      }
      device.updatedAt = new Date().toISOString()
      addAudit(principal.user, 'CRYPTO_DEVICE_UPDATED', 'crypto_device', String(device.id), {
        risk: 'high',
        detail: { name: device.name },
      })
      ok(res, device)
      return true
    }
    if (action === '/test' && method === 'POST') {
      const principal = requirePerm(req, res, 'crypto:device:test')
      if (!principal) return true
      const reachable = !device.endpoint.includes('31.13') && !device.endpoint.includes('fail')
      const nowIso = new Date().toISOString()
      device.status = reachable ? 'connected' : 'disconnected'
      device.health = {
        lastHeartbeatAt: nowIso,
        latencyMs: reachable ? 8 + Math.floor(Math.random() * 30) : 0,
        consecutiveFailures: reachable ? 0 : device.health.consecutiveFailures + 1,
        message: reachable ? undefined : '连接被拒绝，写操作快速失败',
      }
      device.updatedAt = nowIso
      addAudit(principal.user, 'CRYPTO_DEVICE_TESTED', 'crypto_device', String(device.id), {
        result: reachable ? 'success' : 'failure',
        risk: reachable ? 'low' : 'high',
        detail: { endpoint: device.endpoint },
      })
      ok(res, {
        reachable,
        latencyMs: device.health.latencyMs,
        testedAt: nowIso,
        message: reachable ? '连接正常，设备会话可用' : '连接失败：网络不可达或设备未启动',
      })
      return true
    }
  }

  // ---- crypto certificates（1.0.0-M2 契约） ----
  if (path === '/api/v1/crypto/certificates' && method === 'GET') {
    if (!requirePerm(req, res, 'crypto:cert:list')) return true
    ok(res, { items: state.cryptoCertificates })
    return true
  }

  if (path === '/api/v1/crypto/certificates/expiring' && method === 'GET') {
    if (!requirePerm(req, res, 'crypto:cert:list')) return true
    const items = state.cryptoCertificates.filter(
      (item) => item.status === 'active' && item.daysLeft <= 30,
    )
    ok(res, { items, warningDays: 30 })
    return true
  }

  if (path === '/api/v1/crypto/certificates' && method === 'POST') {
    const principal = requirePerm(req, res, 'crypto:cert:create')
    if (!principal) return true
    const body = await readBody(req)
    const name = str(body.name).trim()
    const usage = str(body.usage) as CryptoCertificate['usage']
    const certPem = str(body.certPem).trim()
    if (!name || !certPem || !['sign', 'encrypt'].includes(usage)) {
      fail(res, 400, 'INVALID_ARGUMENT', '请求参数不合法', {
        certPem: '名称、用途与证书 PEM 不能为空',
      })
      return true
    }
    const nowIso = new Date().toISOString()
    const daysLeft = 365
    const serial = Math.random().toString(16).slice(2, 18).toUpperCase().match(/.{2}/g)?.join(':') ?? '00'
    const subject = str(body.subject, `CN=${name},O=Mock,C=CN`)
    const certificate: CryptoCertificate = {
      id: state.nextCertificateId++,
      name,
      usage,
      subject,
      issuer: 'CN=Guomi SM2 Issuing CA,O=Guomi,C=CN',
      serialNumber: serial,
      fingerprint: `SM3:${Math.random().toString(16).slice(2, 10)}:mock`,
      algorithm: 'SM2',
      notBefore: nowIso,
      notAfter: new Date(Date.now() + daysLeft * 86_400_000).toISOString(),
      daysLeft,
      status: 'active',
      source: 'imported',
      certPem,
      chainPem: str(body.chainPem, ''),
      chain: [
        'CN=Guomi SM2 Root CA,O=Guomi,C=CN',
        'CN=Guomi SM2 Issuing CA,O=Guomi,C=CN',
        subject,
      ],
      hasPrivateKey: Boolean(str(body.privateKeyPem, '')),
      expiring: false,
      importedBy: principal.user.username,
      importedAt: nowIso,
    }
    state.cryptoCertificates.push(certificate)
    addAudit(principal.user, 'CRYPTO_CERTIFICATE_IMPORTED', 'crypto_certificate', String(certificate.id), {
      risk: 'high',
      detail: { name, usage },
    })
    ok(res, certificate, 201)
    return true
  }

  const certificateRenew = /^\/api\/v1\/crypto\/certificates\/(\d+)\/renew$/.exec(path)
  if (certificateRenew && method === 'POST') {
    const principal = requirePerm(req, res, 'crypto:cert:renew')
    if (!principal) return true
    const certificate = state.cryptoCertificates.find(
      (item) => item.id === Number(certificateRenew[1]),
    )
    if (!certificate) {
      fail(res, 404, 'NOT_FOUND', '证书不存在')
      return true
    }
    if (certificate.status === 'revoked') {
      fail(res, 409, 'CONFLICT', '已吊销证书不可续期，请重新导入')
      return true
    }
    const body = await readBody(req)
    const certPem = str(body.certPem).trim()
    const reason = str(body.reason).trim()
    if (!certPem || !reason) {
      fail(res, 400, 'INVALID_ARGUMENT', '请求参数不合法', {
        certPem: '证书 PEM 与续期原因不能为空',
      })
      return true
    }
    const nowIso = new Date().toISOString()
    certificate.certPem = certPem
    certificate.chainPem = str(body.chainPem, certificate.chainPem)
    certificate.hasPrivateKey = certificate.hasPrivateKey || Boolean(str(body.privateKeyPem, ''))
    certificate.notBefore = nowIso
    certificate.notAfter = new Date(Date.now() + 365 * 86_400_000).toISOString()
    certificate.daysLeft = 365
    certificate.expiring = false
    certificate.importedAt = nowIso
    certificate.importedBy = principal.user.username
    addAudit(principal.user, 'CRYPTO_CERT_RENEWED', 'crypto_certificate', String(certificate.id), {
      risk: 'high',
      detail: { name: certificate.name, reason },
    })
    ok(res, certificate)
    return true
  }

  const certificateRevoke = /^\/api\/v1\/crypto\/certificates\/(\d+)\/revoke$/.exec(path)
  if (certificateRevoke && method === 'POST') {
    const principal = requirePerm(req, res, 'crypto:cert:revoke')
    if (!principal) return true
    const certificate = state.cryptoCertificates.find(
      (item) => item.id === Number(certificateRevoke[1]),
    )
    if (!certificate) {
      fail(res, 404, 'NOT_FOUND', '证书不存在')
      return true
    }
    const body = await readBody(req)
    if (certificate.status === 'revoked') {
      ok(res, { revoked: true })
      return true
    }
    certificate.status = 'revoked'
    certificate.revokedAt = new Date().toISOString()
    certificate.revokeReason = str(body.reason, '')
    certificate.expiring = false
    addAudit(principal.user, 'CRYPTO_CERTIFICATE_REVOKED', 'crypto_certificate', String(certificate.id), {
      risk: 'critical',
      detail: { reason: certificate.revokeReason },
    })
    ok(res, { revoked: true })
    return true
  }

  // ---- crypto keys / rotation approvals（1.0.0-M2 契约） ----
  if (path === '/api/v1/crypto/keys' && method === 'GET') {
    if (!requirePerm(req, res, 'crypto:key:list')) return true
    ok(res, { items: state.cryptoKeys })
    return true
  }

  if (path === '/api/v1/crypto/keys' && method === 'POST') {
    const principal = requirePerm(req, res, 'crypto:key:generate')
    if (!principal) return true
    const body = await readBody(req)
    const purpose = str(body.purpose) as CryptoKey['purpose']
    const current = state.cryptoKeys.find((key) => key.purpose === purpose && key.status === 'active')
    if (!current) {
      fail(res, 404, 'NOT_FOUND', '密钥用途不存在')
      return true
    }
    const nowIso = new Date().toISOString()
    current.status = 'rotated'
    current.rotatedAt = nowIso
    const next: CryptoKey = {
      purpose: current.purpose,
      version: current.version + 1,
      algorithm: current.algorithm,
      status: 'active',
      provider: current.provider,
      createdAt: nowIso,
      rotatedAt: nowIso,
    }
    state.cryptoKeys.push(next)
    addAudit(principal.user, 'CRYPTO_KEY_GENERATED', 'crypto_key', purpose, {
      risk: 'high',
      detail: { purpose, version: next.version },
    })
    ok(res, next, 201)
    return true
  }

  if (path === '/api/v1/crypto/key-rotations' && method === 'GET') {
    if (!requirePerm(req, res, 'crypto:approval:list')) return true
    const status = new URL(req.url ?? '/', 'http://mock.local').searchParams.get('status')
    const items = status
      ? state.keyRotations.filter((item) => item.status === status)
      : state.keyRotations
    ok(res, items)
    return true
  }

  if (path === '/api/v1/crypto/key-rotations' && method === 'POST') {
    const principal = requirePerm(req, res, 'crypto:key:rotate')
    if (!principal) return true
    const body = await readBody(req)
    const purpose = str(body.purpose) as CryptoKey['purpose']
    const reason = str(body.reason).trim()
    if (!reason) {
      fail(res, 400, 'INVALID_ARGUMENT', '请求参数不合法', { reason: '必须填写轮换原因' })
      return true
    }
    if (state.keyRotations.some((item) => item.purpose === purpose && item.status === 'pending')) {
      fail(res, 409, 'CONFLICT', '该用途已有待复核的轮换申请')
      return true
    }
    const nowIso = new Date().toISOString()
    const request: KeyRotationRequest = {
      id: state.nextRotationId++,
      operation: 'key_rotate',
      purpose,
      reason,
      status: 'pending',
      requestedBy: principal.user.username,
      requestedAt: nowIso,
      createdAt: nowIso,
      updatedAt: nowIso,
    }
    state.keyRotations.unshift(request)
    addAudit(principal.user, 'CRYPTO_ROTATION_REQUESTED', 'crypto_approval', String(request.id), {
      risk: 'high',
      detail: { purpose, reason },
    })
    ok(res, request, 201)
    return true
  }

  const rotationMatch = /^\/api\/v1\/crypto\/key-rotations\/(\d+)\/(approve|reject)$/.exec(path)
  if (rotationMatch && method === 'POST') {
    const principal = requirePerm(req, res, 'crypto:key:approve')
    if (!principal) return true
    const request = state.keyRotations.find((item) => item.id === Number(rotationMatch[1]))
    if (!request) {
      fail(res, 404, 'NOT_FOUND', '轮换申请不存在')
      return true
    }
    if (request.status !== 'pending') {
      fail(res, 409, 'CONFLICT', '该申请已处理')
      return true
    }
    if (request.requestedBy === principal.user.username) {
      fail(res, 403, 'PERMISSION_DENIED', '轮换必须由另一名复核人批准')
      return true
    }
    const body = await readBody(req)
    const nowIso = new Date().toISOString()
    request.reviewedBy = principal.user.username
    request.reviewedAt = nowIso
    request.reviewComment = str(body.comment, '')
    request.updatedAt = nowIso
    if (rotationMatch[2] === 'approve') {
      const current = state.cryptoKeys.find(
        (key) => key.purpose === request.purpose && key.status === 'active',
      )
      if (!current) {
        fail(res, 404, 'NOT_FOUND', '该用途没有可轮换的启用密钥')
        return true
      }
      current.status = 'rotated'
      current.rotatedAt = nowIso
      const next: CryptoKey = {
        purpose: current.purpose,
        version: current.version + 1,
        algorithm: current.algorithm,
        status: 'active',
        provider: current.provider,
        createdAt: nowIso,
        rotatedAt: nowIso,
      }
      state.cryptoKeys.push(next)
      request.status = 'approved'
      request.resultVersion = next.version
      addAudit(principal.user, 'CRYPTO_ROTATION_APPROVED', 'crypto_approval', String(request.id), {
        risk: 'high',
        detail: { purpose: request.purpose, version: next.version },
      })
    } else {
      request.status = 'rejected'
      addAudit(principal.user, 'CRYPTO_ROTATION_REJECTED', 'crypto_approval', String(request.id), {
        risk: 'medium',
        detail: { purpose: request.purpose },
      })
    }
    ok(res, request)
    return true
  }

  const keyLifecycle = /^\/api\/v1\/crypto\/keys\/([^/]+)\/(\d+)\/(archive|destroy)$/.exec(path)
  if (keyLifecycle && method === 'POST') {
    const action = keyLifecycle[3]
    const principal = requirePerm(
      req,
      res,
      action === 'archive' ? 'crypto:key:archive' : 'crypto:key:destroy',
    )
    if (!principal) return true
    const purpose = decodeURIComponent(keyLifecycle[1])
    const version = Number(keyLifecycle[2])
    const key = state.cryptoKeys.find((item) => item.purpose === purpose && item.version === version)
    if (!key) {
      fail(res, 404, 'NOT_FOUND', '密钥版本不存在')
      return true
    }
    if (action === 'archive') {
      if (key.status !== 'rotated') {
        fail(res, 409, 'CONFLICT', '仅已轮换的历史版本可归档')
        return true
      }
      key.status = 'archived'
      key.archivedAt = new Date().toISOString()
      addAudit(principal.user, 'CRYPTO_KEY_ARCHIVED', 'crypto_key', `${purpose}@${version}`, {
        risk: 'high',
        detail: { purpose, version },
      })
      ok(res, key)
      return true
    }
    if (key.status !== 'archived') {
      fail(res, 409, 'CONFLICT', '仅已归档版本可销毁')
      return true
    }
    key.status = 'destroyed'
    key.destroyedAt = new Date().toISOString()
    addAudit(principal.user, 'CRYPTO_KEY_DESTROYED', 'crypto_key', `${purpose}@${version}`, {
      risk: 'critical',
      detail: { purpose, version },
    })
    ok(res, { destroyed: true })
    return true
  }

  // ---- crypto alerts ----
  if (path === '/api/v1/crypto/alerts' && method === 'GET') {
    if (!requirePerm(req, res, 'crypto:alert:view')) return true
    ok(res, state.cryptoAlerts)
    return true
  }

  const alertMatch = /^\/api\/v1\/crypto\/alerts\/(\d+)\/(ack|close)$/.exec(path)
  if (alertMatch && method === 'POST') {
    const principal = requirePerm(req, res, 'crypto:alert:update')
    if (!principal) return true
    const alert = state.cryptoAlerts.find((item) => item.id === Number(alertMatch[1]))
    if (!alert) {
      fail(res, 404, 'NOT_FOUND', '告警不存在')
      return true
    }
    alert.status = alertMatch[2] === 'ack' ? 'acknowledged' : 'closed'
    alert.acknowledgedBy = principal.user.username
    alert.acknowledgedAt = new Date().toISOString()
    addAudit(principal.user, 'CRYPTO_ALERT_HANDLED', 'crypto_alert', String(alert.id), {
      risk: 'medium',
      detail: { action: alertMatch[2], type: alert.type },
    })
    ok(res, alert)
    return true
  }

  // ---- data field policies / masking ----
  if (path === '/api/v1/data/fields' && method === 'GET') {
    if (!requirePerm(req, res, 'data:field:view')) return true
    ok(res, state.dataFieldPolicies)
    return true
  }

  if (path === '/api/v1/data/fields' && method === 'POST') {
    const principal = requirePerm(req, res, 'data:field:create')
    if (!principal) return true
    const body = await readBody(req)
    const tableName = str(body.tableName).trim()
    const columnName = str(body.columnName).trim()
    const label = str(body.label).trim()
    if (!/^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(tableName) || !/^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(columnName)) {
      fail(res, 400, 'INVALID_ARGUMENT', '请求参数不合法', { columnName: '表名与字段名须为合法标识符' })
      return true
    }
    if (state.dataFieldPolicies.some((item) => item.tableName === tableName && item.columnName === columnName)) {
      fail(res, 409, 'CONFLICT', '该字段已登记')
      return true
    }
    const policy: DataFieldPolicy = {
      id: state.nextFieldId++,
      tableName,
      columnName,
      label: label || columnName,
      level: str(body.level, 'internal') as DataFieldPolicy['level'],
      encrypted: body.encrypted === true,
      algorithm: str(body.algorithm, 'SM4-GCM') as DataFieldPolicy['algorithm'],
      keyAlias: str(body.keyAlias, '—'),
      keyVersion: num(body.keyVersion, 0),
      blindIndex: body.blindIndex === true,
      indexKeyAlias: str(body.indexKeyAlias) || undefined,
      maskingMode: str(body.maskingMode, 'server') as DataFieldPolicy['maskingMode'],
      status: str(body.status, 'enabled') as DataFieldPolicy['status'],
      updatedBy: principal.user.username,
      updatedAt: new Date().toISOString(),
    }
    state.dataFieldPolicies.push(policy)
    addAudit(principal.user, 'DATA_FIELD_REGISTERED', 'data_field', String(policy.id), {
      risk: 'medium',
      detail: { table: tableName, column: columnName },
    })
    ok(res, policy, 201)
    return true
  }

  if (path === '/api/v1/data/fields/validate' && method === 'POST') {
    if (!requirePerm(req, res, 'data:field:validate')) return true
    const body = await readBody(req)
    const errors: string[] = []
    const warnings: string[] = []
    if (!/^[a-z][a-z0-9_]{1,63}$/.test(str(body.tableName).trim())) {
      errors.push('表名必须为小写字母开头的合法标识符')
    }
    if (!/^[a-z][a-z0-9_]{1,63}$/.test(str(body.columnName).trim())) {
      errors.push('字段名必须为小写字母开头的合法标识符')
    }
    if (body.algorithm && body.algorithm !== 'SM4-GCM') {
      errors.push('M2-S1 密码服务仅实现 SM4-GCM；SM4-CBC 需 Provider 支持后启用')
    }
    if (body.blindIndex === true && body.encrypted === false) {
      errors.push('启用盲索引前必须先启用字段加密')
    }
    if (body.encrypted !== false && !str(body.keyAlias).trim()) {
      warnings.push('未指定密钥别名，将使用默认 field_encrypt')
    }
    const known = body.tableName === 'sys_user' && (body.columnName === 'phone' || body.columnName === 'email')
    if (!known) {
      warnings.push('该字段尚未在业务层注册自动加解密，仅声明配置，需同步实现读写路径')
    }
    ok(res, { valid: errors.length === 0, errors, warnings })
    return true
  }

  const fieldMatch = /^\/api\/v1\/data\/fields\/(\d+)$/.exec(path)
  if (fieldMatch && method === 'PUT') {
    const principal = requirePerm(req, res, 'data:field:update')
    if (!principal) return true
    const policy = state.dataFieldPolicies.find((item) => item.id === Number(fieldMatch[1]))
    if (!policy) {
      fail(res, 404, 'NOT_FOUND', '字段策略不存在')
      return true
    }
    const body = await readBody(req)
    const encrypted = typeof body.encrypted === 'boolean' ? body.encrypted : policy.encrypted
    const blindIndex = typeof body.blindIndex === 'boolean' ? body.blindIndex : policy.blindIndex
    if (blindIndex && !encrypted) {
      fail(res, 400, 'INVALID_ARGUMENT', '请求参数不合法', { blindIndex: '盲索引仅可用于已加密字段' })
      return true
    }
    policy.encrypted = encrypted
    policy.blindIndex = blindIndex
    policy.algorithm = str(body.algorithm, policy.algorithm) as DataFieldPolicy['algorithm']
    policy.keyAlias = str(body.keyAlias, policy.keyAlias)
    policy.keyVersion = num(body.keyVersion, policy.keyVersion)
    policy.indexKeyAlias = str(body.indexKeyAlias, policy.indexKeyAlias ?? '') || undefined
    const maskRuleId = num(body.maskRuleId, policy.maskRuleId ?? 0)
    policy.maskRuleId = maskRuleId || undefined
    policy.maskRuleName = maskRuleId
      ? state.maskingRules.find((rule) => rule.id === maskRuleId)?.name
      : undefined
    policy.maskingMode = str(body.maskingMode, policy.maskingMode) as DataFieldPolicy['maskingMode']
    policy.status = str(body.status, policy.status) as DataFieldPolicy['status']
    policy.updatedBy = principal.user.username
    policy.updatedAt = new Date().toISOString()
    addAudit(principal.user, 'DATA_FIELD_UPDATED', 'data_field', String(policy.id), {
      risk: 'high',
      detail: {
        table: policy.tableName,
        column: policy.columnName,
        encrypted: policy.encrypted,
        blindIndex: policy.blindIndex,
      },
    })
    ok(res, policy)
    return true
  }

  if (fieldMatch && method === 'DELETE') {
    const principal = requirePerm(req, res, 'data:field:delete')
    if (!principal) return true
    const index = state.dataFieldPolicies.findIndex((item) => item.id === Number(fieldMatch[1]))
    if (index < 0) {
      fail(res, 404, 'NOT_FOUND', '字段策略不存在')
      return true
    }
    const [removed] = state.dataFieldPolicies.splice(index, 1)
    addAudit(principal.user, 'DATA_FIELD_DELETED', 'data_field', String(removed.id), {
      risk: 'high',
      detail: { table: removed.tableName, column: removed.columnName },
    })
    ok(res, { deleted: true })
    return true
  }

  if (path === '/api/v1/data/masking-rules' && method === 'GET') {
    if (!requirePerm(req, res, 'data:masking:view')) return true
    ok(res, state.maskingRules)
    return true
  }

  if (path === '/api/v1/data/masking-rules' && method === 'POST') {
    const principal = requirePerm(req, res, 'data:masking:create')
    if (!principal) return true
    const body = await readBody(req)
    const name = str(body.name).trim()
    const pattern = str(body.pattern).trim()
    const maskExpr = str(body.maskExpr).trim()
    if (!name || !pattern || !maskExpr) {
      fail(res, 400, 'INVALID_ARGUMENT', '请求参数不合法', { name: '规则名称、匹配模式与脱敏表达式不能为空' })
      return true
    }
    try {
      new RegExp(pattern)
    } catch {
      fail(res, 400, 'INVALID_ARGUMENT', '请求参数不合法', { pattern: '匹配模式不是合法正则' })
      return true
    }
    const rule: MaskingRule = {
      id: state.nextMaskingId++,
      name,
      target: str(body.target, 'custom') as MaskingRule['target'],
      pattern,
      maskExpr,
      exampleBefore: str(body.exampleBefore, ''),
      exampleAfter: str(body.exampleAfter, ''),
      appliesToRoles: Array.isArray(body.appliesToRoles) ? (body.appliesToRoles as string[]) : [],
      mode: str(body.mode, 'server') as MaskingRule['mode'],
      builtin: false,
      enabled: body.enabled !== false,
      updatedAt: new Date().toISOString(),
    }
    state.maskingRules.push(rule)
    addAudit(principal.user, 'DATA_MASKING_RULE_CREATED', 'masking_rule', String(rule.id), {
      risk: 'medium',
      detail: { name, target: rule.target, mode: rule.mode },
    })
    ok(res, rule, 201)
    return true
  }

  if (path === '/api/v1/data/masking-rules/preview' && method === 'POST') {
    if (!requirePerm(req, res, 'data:masking:preview')) return true
    const body = await readBody(req)
    const before = str(body.exampleBefore)
    const target = str(body.target, 'custom')
    let after = before
    if (target === 'phone') after = before.replace(/^(\d{3})\d+(\d{4})$/, '$1****$2')
    else if (target === 'idcard') after = before.replace(/^(\d{4})\d+(\w{4})$/, '$1**********$2')
    else if (target === 'bankcard') after = before.replace(/^(\d{4})\d+(\d{4})$/, '$1 **** **** $2')
    else if (target === 'name') after = before.length > 1 ? `${before[0]}**` : '*'
    else if (target === 'address') after = before.length > 6 ? `${before.slice(0, 6)}***` : '***'
    else {
      const match = /^keep\((\d+),(\d+)\)$/.exec(str(body.maskExpr))
      if (match) {
        const prefix = Number(match[1])
        const suffix = Number(match[2])
        after = before.length <= prefix + suffix ? before : `${before.slice(0, prefix)}${'*'.repeat(before.length - prefix - suffix)}${before.slice(before.length - suffix)}`
      }
    }
    const exampleAfter = str(body.exampleAfter)
    ok(res, {
      before,
      after,
      matchesExample: exampleAfter ? exampleAfter === after : true,
      supported: target !== 'custom' || Boolean(str(body.maskExpr)) || Boolean(exampleAfter),
      mode: str(body.mode, 'server'),
    })
    return true
  }

  const maskingMatch = /^\/api\/v1\/data\/masking-rules\/(\d+)$/.exec(path)
  if (maskingMatch && method === 'DELETE') {
    const principal = requirePerm(req, res, 'data:masking:delete')
    if (!principal) return true
    const index = state.maskingRules.findIndex((item) => item.id === Number(maskingMatch[1]))
    if (index < 0) {
      fail(res, 404, 'NOT_FOUND', '脱敏规则不存在')
      return true
    }
    if (state.maskingRules[index].builtin) {
      fail(res, 409, 'CONFLICT', '内置脱敏规则不可删除，可停用')
      return true
    }
    const [removed] = state.maskingRules.splice(index, 1)
    addAudit(principal.user, 'DATA_MASKING_RULE_DELETED', 'masking_rule', String(removed.id), {
      risk: 'medium',
      detail: { name: removed.name },
    })
    ok(res, { deleted: true })
    return true
  }

  if (maskingMatch && method === 'PUT') {
    const principal = requirePerm(req, res, 'data:masking:update')
    if (!principal) return true
    const rule = state.maskingRules.find((item) => item.id === Number(maskingMatch[1]))
    if (!rule) {
      fail(res, 404, 'NOT_FOUND', '脱敏规则不存在')
      return true
    }
    const body = await readBody(req)
    if (body.pattern !== undefined) {
      try {
        new RegExp(str(body.pattern))
      } catch {
        fail(res, 400, 'INVALID_ARGUMENT', '请求参数不合法', { pattern: '匹配模式不是合法正则' })
        return true
      }
      rule.pattern = str(body.pattern)
    }
    rule.name = str(body.name, rule.name)
    rule.maskExpr = str(body.maskExpr, rule.maskExpr)
    rule.mode = str(body.mode, rule.mode) as MaskingRule['mode']
    if (typeof body.enabled === 'boolean') rule.enabled = body.enabled
    rule.appliesToRoles = Array.isArray(body.appliesToRoles)
      ? (body.appliesToRoles as string[])
      : rule.appliesToRoles
    rule.exampleBefore = str(body.exampleBefore, rule.exampleBefore)
    rule.exampleAfter = str(body.exampleAfter, rule.exampleAfter)
    rule.updatedAt = new Date().toISOString()
    addAudit(principal.user, 'DATA_MASKING_RULE_UPDATED', 'masking_rule', String(rule.id), {
      risk: 'high',
      detail: { name: rule.name, enabled: rule.enabled, mode: rule.mode },
    })
    ok(res, rule)
    return true
  }

  // ---- databases ----
  if (path === '/api/v1/databases' && method === 'GET') {
    if (!requirePerm(req, res, 'system:database:view')) return true
    ok(res, state.databases)
    return true
  }

  if (path === '/api/v1/databases' && method === 'POST') {
    const principal = requirePerm(req, res, 'system:database:create')
    if (!principal) return true
    const body = await readBody(req)
    const engine = str(body.engine) as DatabaseEngine
    const name = str(body.name).trim()
    const host = str(body.host).trim()
    const database = str(body.database).trim()
    if (!name || !host || !database || !['mariadb', 'sqlite', 'dameng', 'kingbase', 'opengauss'].includes(engine)) {
      fail(res, 400, 'INVALID_ARGUMENT', '请求参数不合法', {
        name: '名称、地址、库名与数据库类型不能为空',
      })
      return true
    }
    const dialectMap: Record<DatabaseEngine, string> = {
      mariadb: 'mysql',
      sqlite: 'sqlite',
      dameng: 'dm',
      kingbase: 'kingbase',
      opengauss: 'opengauss',
    }
    const nowIso = new Date().toISOString()
    const instance: DatabaseInstance = {
      id: state.nextDatabaseId++,
      name,
      engine,
      version: str(body.version, '—'),
      role: str(body.role, 'primary') as DatabaseInstance['role'],
      dialect: dialectMap[engine],
      host,
      port: num(body.port, 0) || undefined,
      database,
      user: str(body.user, '—'),
      status: 'degraded',
      schemaVersion: str(body.schemaVersion, '—'),
      pool: { maxOpen: num(body.maxOpen, 20), maxIdle: num(body.maxIdle, 5) },
      readonly: body.readonly === true,
      encrypted: body.encrypted !== false,
      isDefault: false,
      lastCheckedAt: nowIso,
      updatedAt: nowIso,
    }
    state.databases.push(instance)
    addAudit(principal.user, 'SYS_DATABASE_REGISTERED', 'database', String(instance.id), {
      risk: 'high',
      detail: { name, engine, host, database },
    })
    ok(res, instance, 201)
    return true
  }

  const databaseMatch = /^\/api\/v1\/databases\/(\d+)(\/test|\/migrations)?$/.exec(path)
  if (databaseMatch) {
    const id = Number(databaseMatch[1])
    const action = databaseMatch[2] ?? ''
    const instance = state.databases.find((item) => item.id === id)
    if (!instance) {
      fail(res, 404, 'NOT_FOUND', '数据库实例不存在')
      return true
    }
    if (!action && method === 'PUT') {
      const principal = requirePerm(req, res, 'system:database:update')
      if (!principal) return true
      const body = await readBody(req)
      instance.name = str(body.name, instance.name)
      instance.host = str(body.host, instance.host)
      instance.port = num(body.port, instance.port ?? 0) || undefined
      instance.database = str(body.database, instance.database)
      instance.user = str(body.user, instance.user)
      instance.pool = {
        maxOpen: num(body.maxOpen, instance.pool.maxOpen),
        maxIdle: num(body.maxIdle, instance.pool.maxIdle),
      }
      instance.readonly = typeof body.readonly === 'boolean' ? body.readonly : instance.readonly
      instance.encrypted = typeof body.encrypted === 'boolean' ? body.encrypted : instance.encrypted
      instance.updatedAt = new Date().toISOString()
      addAudit(principal.user, 'SYS_DATABASE_UPDATED', 'database', String(instance.id), {
        risk: 'high',
        detail: { name: instance.name },
      })
      ok(res, instance)
      return true
    }
    if (action === '/migrations' && method === 'GET') {
      if (!requirePerm(req, res, 'system:database:migration:read')) return true
      if (!['mariadb', 'sqlite'].includes(instance.engine)) {
        fail(res, 400, 'INVALID_ARGUMENT', '该引擎迁移版本查询未接入（DB-03 P1）', {
          engine: '达梦/金仓/openGauss 驱动未接入',
        })
        return true
      }
      ok(res, {
        schemaVersion: instance.schemaVersion,
        current: instance.schemaVersion,
        applied: [
          { version: '0001', name: 'init', appliedAt: new Date(Date.now() - 90 * 86_400_000).toISOString() },
          { version: '0002', name: 'iam', appliedAt: new Date(Date.now() - 80 * 86_400_000).toISOString() },
          { version: '0003', name: 'audit', appliedAt: new Date(Date.now() - 70 * 86_400_000).toISOString() },
          { version: '0004', name: 'm1', appliedAt: new Date(Date.now() - 60 * 86_400_000).toISOString() },
          { version: '0005', name: 'm2_contracts', appliedAt: new Date(Date.now() - 30 * 86_400_000).toISOString() },
        ],
      })
      return true
    }
    if (action === '/test' && method === 'POST') {
      const principal = requirePerm(req, res, 'system:database:test')
      if (!principal) return true
      const reachable =
        !instance.lastError && !instance.host.includes('fail') && instance.status !== 'unavailable'
      const nowIso = new Date().toISOString()
      instance.status = reachable ? 'connected' : 'unavailable'
      instance.lastCheckedAt = nowIso
      instance.lastError = reachable ? undefined : instance.lastError ?? '连接超时，请检查网络与白名单'
      addAudit(principal.user, 'SYS_DATABASE_TESTED', 'database', String(instance.id), {
        result: reachable ? 'success' : 'failure',
        risk: reachable ? 'low' : 'medium',
        detail: { engine: instance.engine, host: instance.host },
      })
      ok(res, {
        reachable,
        latencyMs: reachable ? 6 + Math.floor(Math.random() * 20) : 0,
        serverVersion: instance.version,
        charset: instance.engine === 'mariadb' ? 'utf8mb4' : 'UTF8',
        testedAt: nowIso,
        message: reachable
          ? instance.engine === 'mariadb' || instance.engine === 'sqlite'
            ? '连接成功，账号权限与字符集校验通过'
            : 'TCP 可达；该引擎驱动未接入，未执行账号与字符集校验'
          : instance.lastError,
      })
      return true
    }
  }

  // ---- audit archive（1.0.0-M2 契约：策略、立即归档、校验与检索） ----
  if (path === '/api/v1/audit/archive-policy' && method === 'GET') {
    if (!requirePerm(req, res, 'audit:policy:read')) return true
    ok(res, state.archivePolicy)
    return true
  }

  if (path === '/api/v1/audit/archive-policy' && method === 'PUT') {
    const principal = requirePerm(req, res, 'audit:policy:update')
    if (!principal) return true
    const body = await readBody(req)
    const retentionDays = num(body.retentionDays, state.archivePolicy.retentionDays)
    const archiveHour = num(body.archiveHour, state.archivePolicy.archiveHour)
    const maxBatch = num(body.maxBatch, state.archivePolicy.maxBatch)
    if (retentionDays < 180 || retentionDays > 3650) {
      fail(res, 400, 'INVALID_ARGUMENT', '请求参数不合法', { retentionDays: '在线留存不得低于 180 天且不超过 3650 天' })
      return true
    }
    if (archiveHour < 0 || archiveHour > 23) {
      fail(res, 400, 'INVALID_ARGUMENT', '请求参数不合法', { archiveHour: '必须为 0-23' })
      return true
    }
    if (maxBatch < 100 || maxBatch > 500000) {
      fail(res, 400, 'INVALID_ARGUMENT', '请求参数不合法', { maxBatch: '必须为 100-500000' })
      return true
    }
    state.archivePolicy = {
      ...state.archivePolicy,
      retentionDays,
      autoArchive: typeof body.autoArchive === 'boolean' ? body.autoArchive : state.archivePolicy.autoArchive,
      archiveHour,
      maxBatch,
    }
    addAudit(principal.user, 'AUDIT_ARCHIVE_POLICY_UPDATED', 'audit_policy', 'retention', {
      risk: 'medium',
      detail: { retentionDays, autoArchive: state.archivePolicy.autoArchive, archiveHour },
    })
    ok(res, state.archivePolicy)
    return true
  }

  if (path === '/api/v1/audit/archives' && method === 'POST') {
    const principal = requirePerm(req, res, 'audit:archive:create')
    if (!principal) return true
    const body = await readBody(req)
    if (body.before && Number.isNaN(Date.parse(str(body.before)))) {
      fail(res, 400, 'INVALID_ARGUMENT', '请求参数不合法', { before: '必须为合法时间' })
      return true
    }
    const nowIso = new Date().toISOString()
    const startSeq = state.nextAuditSeq - 20
    const endSeq = state.nextAuditSeq - 1
    const archive = {
      id: Math.max(0, ...state.auditArchives.map((item) => item.id)) + 1,
      startSeq,
      endSeq,
      eventCount: 20,
      periodStart: new Date(Date.now() - 3_600_000).toISOString(),
      periodEnd: nowIso,
      filePath: `/var/lib/guomi/audit/ARC-manual-${Date.now()}.jsonl.enc`,
      fileHash: 'a'.repeat(64),
      chainHash: 'b'.repeat(64),
      createdBy: principal.user.username,
      createdAt: nowIso,
    }
    state.auditArchives.unshift(archive)
    addAudit(principal.user, 'AUDIT_ARCHIVE_CREATED', 'audit_archive', String(archive.id), {
      risk: 'medium',
      detail: { startSeq, endSeq },
    })
    ok(res, { archived: true, archive })
    return true
  }

  const archiveVerifyMatch = /^\/api\/v1\/audit\/archives\/(\d+)\/verify$/.exec(path)
  if (archiveVerifyMatch && method === 'POST') {
    const principal = requirePerm(req, res, 'audit:archive:verify')
    if (!principal) return true
    const archive = state.auditArchives.find((item) => item.id === Number(archiveVerifyMatch[1]))
    if (!archive) {
      fail(res, 404, 'NOT_FOUND', '归档段不存在')
      return true
    }
    const valid = !state.tampered
    addAudit(principal.user, 'AUDIT_ARCHIVE_VERIFIED', 'audit_archive', String(archive.id), {
      result: valid ? 'success' : 'failure',
      risk: valid ? 'low' : 'high',
      detail: { valid },
    })
    ok(res, {
      valid,
      eventCount: archive.eventCount,
      fileHash: archive.fileHash,
      chainHash: archive.chainHash,
      firstSeq: archive.startSeq,
      lastSeq: archive.endSeq,
      brokenSeq: valid ? undefined : archive.startSeq + 3,
      message: valid ? '归档文件哈希与链哈希一致' : '归档文件哈希不一致，已标记异常',
    })
    return true
  }


  if (path === '/api/v1/audit/archives' && method === 'GET') {
    if (!requirePerm(req, res, 'audit:archive:list')) return true
    ok(res, { items: state.auditArchives })
    return true
  }

  const archiveEvents = /^\/api\/v1\/audit\/archives\/(\d+)\/events$/.exec(path)
  if (archiveEvents && method === 'GET') {
    if (!requirePerm(req, res, 'audit:archive:read')) return true
    const archive = state.auditArchives.find((item) => item.id === Number(archiveEvents[1]))
    if (!archive) {
      fail(res, 404, 'NOT_FOUND', '归档段不存在')
      return true
    }
    const query = new URL(req.url ?? '/', 'http://mock.local').searchParams
    const page = Math.max(1, num(query.get('page'), 1))
    const pageSize = Math.min(200, Math.max(1, num(query.get('pageSize'), 20)))
    const actor = (query.get('actor') ?? '').toLowerCase()
    const action = (query.get('action') ?? '').toLowerCase()
    const from = query.get('from') ?? ''
    const to = query.get('to') ?? ''
    const items = state.audits.filter((event) => {
      if (event.seq < archive.startSeq || event.seq > archive.endSeq) return false
      if (actor && !event.actorName.toLowerCase().includes(actor)) return false
      if (action && !event.action.toLowerCase().includes(action)) return false
      if (from && event.occurredAt < from) return false
      if (to && event.occurredAt > to) return false
      return true
    })
    // 开发联调：归档段与在线 mock 事件无真实重叠时，用现有事件作为样本返回。
    const sample = items.length > 0 ? items : state.audits
    const start = (page - 1) * pageSize
    addAudit(state.users[0], 'AUDIT_ARCHIVE_QUERIED', 'audit_archive', String(archive.id), {
      risk: 'medium',
      detail: { archive: archive.id, page, pageSize },
    })
    ok(res, {
      total: sample.length,
      page,
      size: pageSize,
      items: sample.slice(start, start + pageSize),
    })
    return true
  }

  return false
}

async function handler(req: IncomingMessage, res: ServerResponse, next: () => void) {
  const url = new URL(req.url ?? '/', 'http://mock.local')
  const path = url.pathname

  if (path === '/__mock/reset') {
    state = initialState()
    seedExampleAudits()
    ok(res, { reset: true })
    return
  }
  if (path === '/__mock/install-reset') {
    state.installed = false
    state.installTokenUsed = false
    state.tokenAttempts = 0
    ok(res, { installed: false })
    return
  }
  if (path === '/__mock/tamper') {
    state.tampered = !state.tampered
    ok(res, { tampered: state.tampered })
    return
  }
  if (path === '/__mock/state') {
    ok(res, {
      installed: state.installed,
      users: state.users.length,
      tampered: state.tampered,
      installToken: state.installed ? undefined : INSTALL_TOKEN,
      demoPassword: DEMO_PASSWORD,
    })
    return
  }

  if (path.startsWith('/install/')) {
    if (await handleInstall(req, res, path)) return
    next()
    return
  }

  if (path.startsWith('/api/') || path === '/healthz') {
    if (await handleApi(req, res, path)) return
    fail(res, 404, 'NOT_FOUND', '接口不存在')
    return
  }

  next()
}

/** Vite 插件：仅在未配置 GM_API_PROXY 的开发/预览环境挂载 Mock，生产构建不包含。 */
export function mockApiPlugin(): Plugin {
  const attach = (middlewares: { use: (fn: unknown) => void }) => {
    middlewares.use((req: IncomingMessage, res: ServerResponse, next: () => void) => {
      void handler(req, res, next)
    })
  }
  return {
    name: 'gm-mock-api',
    apply: 'serve',
    configureServer(server) {
      if (process.env.GM_API_PROXY) return
      attach(server.middlewares as unknown as { use: (fn: unknown) => void })
      server.config.logger.info('[gm-mock] 开发联调 Mock 已启用（安装令牌 GM-INSTALL-2026）')
    },
    configurePreviewServer(server) {
      if (process.env.GM_API_PROXY) return
      attach(server.middlewares as unknown as { use: (fn: unknown) => void })
    },
  }
}
