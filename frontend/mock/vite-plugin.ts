import { createRequire } from 'node:module'
import type { IncomingMessage, ServerResponse } from 'node:http'

import type { Plugin } from 'vite'

import {
  DEMO_PASSWORD,
  ROLE_PERMISSIONS,
  anchors,
  audits,
  configs,
  departments,
  license,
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
  nextUserId: number
  nextSessionId: number
  nextRoleId: number
  nextAuditSeq: number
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
    nextUserId: 100,
    nextSessionId: 100,
    nextRoleId: 100,
    nextAuditSeq: 1000,
  }
}

let state = initialState()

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

  return false
}

async function handler(req: IncomingMessage, res: ServerResponse, next: () => void) {
  const url = new URL(req.url ?? '/', 'http://mock.local')
  const path = url.pathname

  if (path === '/__mock/reset') {
    state = initialState()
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
