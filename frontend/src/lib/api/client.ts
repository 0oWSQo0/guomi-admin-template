import { API_ROUTES } from './contract.generated'
import type { ApiErrorBody, Envelope } from './types'

export const TOKEN_KEY = 'gm.auth.token.v1'

export const SESSION_EXPIRED_EVENT = 'gm:session-expired'
/** OPS-03：业务初始化未完成，业务接口被服务端拒绝 */
export const BUSINESS_INIT_REQUIRED_EVENT = 'gm:business-init-required'

/**
 * BL-005：路径以 contract.generated.ts（后端 OpenAPI 生成）为准。
 * 开发期发现手写路径漂移时告警；契约变更后执行 `npm run sync:api` 重新生成。
 */
const CONTRACT_PATHS = new Set<string>(API_ROUTES.map((route) => route.slice(route.indexOf(' ') + 1)))
const warnedPaths = new Set<string>()

function assertContractPath(path: string) {
  if (!import.meta.env.DEV || CONTRACT_PATHS.has(path) || warnedPaths.has(path)) return
  warnedPaths.add(path)
  console.warn(
    `[contract] 路径未包含在 contract.generated.ts：${path}；更新后端 OpenAPI 后执行 npm run sync:api`,
  )
}

export type RequestOptions = {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE'
  body?: unknown
  query?: Record<string, string | number | undefined | null>
  signal?: AbortSignal
  /** 不做 401 全局广播（登录、探活等） */
  silentAuth?: boolean
}

/**
 * 稳定错误对象。message 优先展示服务端文案，避免前端臆造业务含义。
 * 代码与 HTTP 语义来自 backend/internal/pkg/errcode。
 */
export class ApiError extends Error {
  readonly code: string
  readonly status: number
  readonly traceId?: string
  readonly details?: unknown

  constructor(body: ApiErrorBody, status: number) {
    super(body.message || defaultMessage(body.code))
    this.name = 'ApiError'
    this.code = body.code
    this.status = status
    this.traceId = body.traceId
    this.details = body.details
  }

  get isPermissionDenied() {
    return this.code === 'PERMISSION_DENIED' || this.status === 403
  }

  get isUnauthenticated() {
    return this.code === 'UNAUTHENTICATED' || this.code === 'SESSION_EXPIRED' || this.status === 401
  }

  get isPasswordGate() {
    return this.code === 'PASSWORD_CHANGE_REQUIRED' || this.code === 'PASSWORD_EXPIRED'
  }

  /** details 中的字段级错误（后端以 {field: reason} 或 {reason: string} 返回） */
  get fieldErrors(): Record<string, string> {
    if (!this.details || typeof this.details !== 'object') return {}
    const out: Record<string, string> = {}
    for (const [key, value] of Object.entries(this.details as Record<string, unknown>)) {
      if (typeof value === 'string') out[key] = value
    }
    return out
  }

  get reason() {
    const details = this.details
    if (details && typeof details === 'object' && 'reason' in details) {
      const reason = (details as { reason?: unknown }).reason
      if (typeof reason === 'string') return reason
    }
    return undefined
  }
}

const CODE_HINTS: Record<string, string> = {
  INVALID_ARGUMENT: '请检查填写内容后重试',
  UNAUTHENTICATED: '账号或口令不正确',
  ACCOUNT_LOCKED: '连续失败次数过多，账号已被临时锁定',
  ACCOUNT_DISABLED: '账号已停用，请联系系统管理员',
  ACCOUNT_ORG_INACTIVE: '所属组织已停用，账号权限已收敛',
  PASSWORD_CHANGE_REQUIRED: '首次登录或口令重置后必须修改口令',
  PASSWORD_EXPIRED: '口令已过期，请修改后继续',
  PASSWORD_WEAK: '口令不满足安全策略',
  PASSWORD_REUSED: '不得重复使用最近使用过的口令',
  PERMISSION_DENIED: '当前角色无此操作权限（服务端已强制校验）',
  TOO_MANY_REQUESTS: '操作过于频繁，请稍后重试',
  INSTALL_REQUIRED: '系统尚未安装',
  INSTALL_CLOSED: '系统已完成安装，安装入口已关闭',
  INSTALL_TOKEN_INVALID: '安装令牌缺失、错误或已过期',
  INSTALL_NETWORK_FORBIDDEN: '当前来源地址不允许执行安装',
  INSTALL_IN_PROGRESS: '已有安装任务正在执行',
  INSTALL_DB_FAILED: '数据库连接或权限校验失败',
  INSTALL_MIGRATION_FAILED: '数据库迁移失败，已回滚到未安装状态',
  SM2_DECRYPT_FAILED: '口令密文解析失败，请刷新页面后重试',
  CRYPTO_UNAVAILABLE: '密码服务不可用',
  AUDIT_IMMUTABLE: '审计记录只追加，不允许删除或修改',
  SOD_VIOLATION: '违反三员分立职责互斥规则',
  BOOTSTRAP_ONLY: '该操作仅允许初始化超级管理员完成',
}

export function defaultMessage(code: string) {
  return CODE_HINTS[code] ?? '请求失败，请稍后重试'
}

export function errorHint(error: unknown): string | undefined {
  if (!(error instanceof ApiError)) return undefined
  if (error.code === 'INVALID_ARGUMENT') return error.reason ?? error.fieldErrors.value
  if (error.code === 'TOO_MANY_REQUESTS') {
    const details = error.details as { retryAfterSeconds?: number } | undefined
    if (details?.retryAfterSeconds) return `请在 ${details.retryAfterSeconds} 秒后重试`
  }
  return CODE_HINTS[error.code]
}

function buildUrl(path: string, query?: RequestOptions['query']) {
  const url = new URL(path, window.location.origin)
  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value === undefined || value === null || value === '') continue
      url.searchParams.set(key, String(value))
    }
  }
  return `${url.pathname}${url.search}`
}

export function getToken() {
  try {
    return localStorage.getItem(TOKEN_KEY)
  } catch {
    return null
  }
}

export function setToken(token: string | null) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token)
    else localStorage.removeItem(TOKEN_KEY)
  } catch {
    /* 隐私模式下忽略 */
  }
}

export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  assertContractPath(path)
  const { method = 'GET', body, query, signal, silentAuth } = options
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  const token = getToken()
  if (token) headers.Authorization = `Bearer ${token}`

  let response: Response
  try {
    response = await fetch(buildUrl(path, query), {
      method,
      headers,
      credentials: 'include',
      body: body === undefined ? undefined : JSON.stringify(body),
      signal,
    })
  } catch (cause) {
    if (cause instanceof DOMException && cause.name === 'AbortError') throw cause
    throw new ApiError({ code: 'NETWORK_ERROR', message: '网络异常，无法连接服务端' }, 0)
  }

  if (response.status === 204) return undefined as T

  const contentType = response.headers.get('content-type') ?? ''
  if (!contentType.includes('application/json')) {
    if (!response.ok) {
      throw new ApiError({ code: 'HTTP_ERROR', message: `服务端返回 ${response.status}` }, response.status)
    }
    return (await response.text()) as T
  }

  const payload = (await response.json()) as Envelope<T> | ApiErrorBody
  if (!response.ok || (payload as ApiErrorBody).code !== 'OK') {
    const errorBody = payload as ApiErrorBody
    const error = new ApiError(
      {
        code: errorBody.code || 'INTERNAL_ERROR',
        message: errorBody.message || defaultMessage(errorBody.code),
        traceId: errorBody.traceId,
        details: (errorBody as ApiErrorBody).details,
      },
      response.status,
    )
    if (!silentAuth && (error.isUnauthenticated || error.isPasswordGate)) {
      window.dispatchEvent(new CustomEvent(SESSION_EXPIRED_EVENT, { detail: { reason: error.code } }))
    }
    if (error.code === 'BUSINESS_INIT_REQUIRED') {
      window.dispatchEvent(new CustomEvent(BUSINESS_INIT_REQUIRED_EVENT))
    }
    throw error
  }
  return (payload as Envelope<T>).data
}

/** 条件请求：带 If-None-Match，304 时不解析、不重绘。 */
export async function requestConditional<T>(
  path: string,
  etag: string | null,
): Promise<{ notModified: boolean; etag: string | null; data?: T }> {
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (etag) headers['If-None-Match'] = etag
  const token = getToken()
  if (token) headers.Authorization = `Bearer ${token}`
  let response: Response
  try {
    response = await fetch(buildUrl(path), { headers, credentials: 'include' })
  } catch {
    throw new ApiError({ code: 'NETWORK_ERROR', message: '网络异常，无法连接服务端' }, 0)
  }
  if (response.status === 304) {
    return { notModified: true, etag: response.headers.get('ETag') ?? etag }
  }
  const contentType = response.headers.get('content-type') ?? ''
  if (!contentType.includes('application/json')) {
    throw new ApiError({ code: 'HTTP_ERROR', message: `服务端返回 ${response.status}` }, response.status)
  }
  const payload = (await response.json()) as Envelope<T> | ApiErrorBody
  if (!response.ok || (payload as ApiErrorBody).code !== 'OK') {
    const errorBody = payload as ApiErrorBody
    const error = new ApiError(
      {
        code: errorBody.code || 'INTERNAL_ERROR',
        message: errorBody.message || defaultMessage(errorBody.code),
        traceId: errorBody.traceId,
        details: errorBody.details,
      },
      response.status,
    )
    if (error.isUnauthenticated || error.isPasswordGate) {
      window.dispatchEvent(new CustomEvent(SESSION_EXPIRED_EVENT, { detail: { reason: error.code } }))
    }
    if (error.code === 'BUSINESS_INIT_REQUIRED') {
      window.dispatchEvent(new CustomEvent(BUSINESS_INIT_REQUIRED_EVENT))
    }
    throw error
  }
  return {
    notModified: false,
    etag: response.headers.get('ETag'),
    data: (payload as Envelope<T>).data,
  }
}

/** multipart 上传（文件附件与 CSV 导入） */
export async function upload<T>(path: string, form: FormData): Promise<T> {
  assertContractPath(path)
  const headers: Record<string, string> = { Accept: 'application/json' }
  const token = getToken()
  if (token) headers.Authorization = `Bearer ${token}`
  let response: Response
  try {
    response = await fetch(buildUrl(path), { method: 'POST', headers, credentials: 'include', body: form })
  } catch {
    throw new ApiError({ code: 'NETWORK_ERROR', message: '网络异常，无法连接服务端' }, 0)
  }
  const contentType = response.headers.get('content-type') ?? ''
  if (!contentType.includes('application/json')) {
    throw new ApiError({ code: 'HTTP_ERROR', message: `服务端返回 ${response.status}` }, response.status)
  }
  const payload = (await response.json()) as Envelope<T> | ApiErrorBody
  if (!response.ok || (payload as ApiErrorBody).code !== 'OK') {
    const errorBody = payload as ApiErrorBody
    const error = new ApiError(
      {
        code: errorBody.code || 'INTERNAL_ERROR',
        message: errorBody.message || defaultMessage(errorBody.code),
        traceId: errorBody.traceId,
        details: errorBody.details,
      },
      response.status,
    )
    if (error.code === 'BUSINESS_INIT_REQUIRED') {
      window.dispatchEvent(new CustomEvent(BUSINESS_INIT_REQUIRED_EVENT))
    }
    throw error
  }
  return (payload as Envelope<T>).data
}

export async function download(path: string, query?: RequestOptions['query']) {
  assertContractPath(path)
  const headers: Record<string, string> = {}
  const token = getToken()
  if (token) headers.Authorization = `Bearer ${token}`
  const response = await fetch(buildUrl(path, query), { headers, credentials: 'include' })
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as ApiErrorBody
    throw new ApiError(
      { code: body.code ?? 'HTTP_ERROR', message: body.message ?? '导出失败', details: body.details },
      response.status,
    )
  }
  const blob = await response.blob()
  const disposition = response.headers.get('content-disposition') ?? ''
  const match = /filename\*?=(?:UTF-8''|")?([^";]+)/i.exec(disposition)
  const filename = match ? decodeURIComponent(match[1]) : 'audit-export.jsonl'
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}
