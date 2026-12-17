/**
 * 与 backend/contracts/openapi.yaml（1.0.2）及后端 DTO 对齐的类型。
 * 契约内 DTO 一律从 contract.generated 重导出（BL-005/BL-068/D-11），不要手写。
 */
// 由 openapi.yaml 生成，禁止手写重复定义（防漂移测试会失败）。
import type { CryptoHealth, ExportWatermark, PermissionItem, RoleBrief } from './contract.generated'

export type {
  AuditSummary,
  AuditVerifyResult,
  BusinessInitStep,
  BusinessInitView,
  ChangePasswordInput,
  ComplianceBaseline,
  ConfigItem,
  CryptoAlert,
  CryptoAlertDetectResult,
  CryptoAlertList,
  CryptoAlertSeverity,
  CryptoAlertSourceType,
  CryptoAlertStatus,
  CryptoAlertType,
  CryptoHealth,
  DBInput,
  DBTestResult,
  DataFieldPolicy,
  DatabaseTestResult,
  DictionaryInput,
  DictionaryItemInput,
  ExportRequestList,
  ExportWatermark,
  FileList,
  GovernanceHandleInput,
  GovernanceScanResult,
  ImportJobList,
  InstallRunInput,
  InstallStatus,
  LoginInput,
  MaskingPreviewResult,
  ModuleInfo,
  ModuleList,
  ModuleMenuInfo,
  ModuleRouteInfo,
  ModuleRouteList,
  PermissionItem,
  RoleBrief,
  RoleDataScopeInput,
  RoleInput,
  RoleView,
  SessionView,
  UserView,
  VersionInfo,
  WatermarkEffective,
  WatermarkPolicyInput,
} from './contract.generated'

export type Envelope<T> = {
  code: string
  message: string
  traceId?: string
  data: T
}

export type ApiErrorBody = {
  code: string
  message: string
  traceId?: string
  details?: unknown
}

export type PageResult<T> = {
  total: number
  page: number
  size: number
  items: T[]
}




export type InstallRunResult = {
  installed: boolean
  installId: string
  version: string
  installedAt: string
  adminUser: string
  bootstrapRequired: boolean
}


export type MenuNode = {
  id: number
  parentId: number
  code: string
  name: string
  path: string
  component: string
  icon: string
  type: string
  sort: number
  visible: boolean
  module: string
  children: MenuNode[]
}

export type Profile = {
  id: number
  username: string
  displayName: string
  email: string
  phone: string
  deptId: number
  positionId: number
  status: string
  roles: RoleBrief[]
  permissions: string[]
  menus: MenuNode[]
  mustChangePassword: boolean
  passwordExpired: boolean
  passwordExpiresAt: string
  bootstrapRequired: boolean
  lastLoginAt?: string
}

export type LoginResult = {
  token: string
  expiresAt: string
  mustChangePassword: boolean
  passwordExpired: boolean
  bootstrapRequired: boolean
  user?: Profile | null
  /** AUTH-03：口令通过后进入二次校验，challengeId 5 分钟内有效。 */
  mfaRequired?: boolean
  challengeId?: string
  mfaMethods?: MfaMethod[]
  mfaMethod?: MfaMethod
  /** 角色要求 TOTP 但本人尚未绑定，登录后须先完成绑定。 */
  totpEnrollmentRequired?: boolean
  /** P-09：登录响应直接下发合并后的布局与 ETag */
  layout?: LayoutBootstrap
}


export type CreateUserInput = {
  username: string
  displayName: string
  email?: string
  phone?: string
  deptId?: number
  positionId?: number
  passwordCipher?: string
  password?: string
  roleIds?: number[]
}

export type UpdateUserInput = {
  displayName: string
  email?: string
  phone?: string
  deptId?: number
  positionId?: number
}

export type UserStatus = 'active' | 'locked' | 'disabled'



export type RoleCatalog = {
  permissions: PermissionItem[]
  menus: MenuNode[]
}

export type Department = {
  id: number
  parentId: number
  name: string
  code: string
  path: string
  leader: string
  sort: number
  status: string
  createdAt: string
  updatedAt: string
}

export type Position = {
  id: number
  parentId?: number
  deptId: number
  name: string
  code: string
  sort: number
  status: string
  createdAt: string
  updatedAt: string
}



export type LicenseView = {
  licenseType: string
  licensedTo: string
  maxUsers: number
  expiresAt?: string
  importedBy: string
  importedAt: string
  hasKey: boolean
  expired: boolean
  userCount: number
}

export type AuditItem = {
  seq: number
  eventId: string
  occurredAt: string
  actorId: number
  actorName: string
  actorRoles: string[]
  action: string
  targetType: string
  targetId: string
  result: string
  ip: string
  userAgent: string
  traceId: string
  riskLevel: string
  detail: unknown
  prevHash: string
  hash: string
}



export type AuditAnchor = {
  id: number
  fromSeq: number
  toSeq: number
  hash: string
  signature: string
  createdAt: string
  verified?: boolean
}

/* ------------------------------------------------------------------
 * M2-S1：密码服务、密钥证书、数据安全、多库与审计归档
 * backend/contracts/openapi.yaml 仍为 1.0.2，以下类型按 PRD V4.5
 * §3.2 / §5.3 / §5.4 定义，契约补齐后按 TODO(contract) 校对字段。
 * ------------------------------------------------------------------ */

export type CryptoDeviceProtocol = 'SDF' | 'PKCS11'
export type CryptoDeviceStatus = 'connected' | 'disconnected' | 'degraded'
export type CryptoNodeRole = 'active' | 'standby'

export type CryptoDeviceNode = {
  id: string
  name: string
  role: CryptoNodeRole
  status: CryptoDeviceStatus
  endpoint: string
  lastHeartbeatAt?: string
}

export type CryptoDevice = {
  id: number
  name: string
  vendor: string
  model: string
  protocol: CryptoDeviceProtocol
  endpoint: string
  slotId: string
  enabled: boolean
  status: CryptoDeviceStatus
  health: {
    lastHeartbeatAt?: string
    latencyMs: number
    consecutiveFailures: number
    message?: string
  }
  cluster: {
    mode: 'standalone' | 'active_standby' | 'cluster'
    nodes: CryptoDeviceNode[]
  }
  quota: {
    sessionsUsed: number
    sessionsMax: number
    keysUsed: number
    keysMax: number
  }
  pool: {
    size: number
    timeoutMs: number
    retry: number
  }
  /** 设备与驱动版本，不含任何密钥材料。 */
  versions: {
    firmware: string
    driver: string
    sdk: string
  }
  createdAt: string
  updatedAt: string
}

export type CryptoCertificateUsage = 'sign' | 'encrypt'
export type CryptoCertificateStatus = 'active' | 'revoked'

export type CryptoCertificate = {
  id: number
  name: string
  usage: CryptoCertificateUsage
  subject: string
  issuer: string
  serialNumber: string
  fingerprint: string
  algorithm: string
  notBefore: string
  notAfter: string
  /** 后端按当前时间计算，前端不自行推算。 */
  daysLeft: number
  status: CryptoCertificateStatus
  source: string
  certPem: string
  chainPem: string
  chain: string[]
  hasPrivateKey: boolean
  expiring: boolean
  importedBy: string
  importedAt: string
  revokedAt?: string
  revokeReason?: string
}

/** 与 backend/contracts/openapi.yaml 1.0.2 `KeyInfo` 对齐。 */
export type CryptoKeyPurpose =
  | 'field_encrypt'
  | 'config_secret'
  | 'audit_hmac'
  | 'index_hmac'
  | 'audit_sign'
  | 'login_transport'
export type CryptoKeyStatus = 'active' | 'rotated' | 'archived' | 'destroyed'

export type CryptoKey = {
  purpose: CryptoKeyPurpose
  version: number
  algorithm: string
  status: CryptoKeyStatus
  provider: string
  createdAt: string
  rotatedAt?: string
  archivedAt?: string
  destroyedAt?: string
  publicKey?: string
}


export type CryptoStatus = CryptoHealth & {
  activeKeys: number
  rotatedKeys: number
  archivedKeys: number
  destroyedKeys: number
  certificates: number
  expiringCertificates: number
  activeVersions: Record<string, number>
}

export type DataFieldLevel = 'public' | 'internal' | 'sensitive' | 'core'
export type DataMaskingMode = 'server' | 'client'
export type DataFieldAlgorithm = 'SM4-GCM'


export type MaskingRuleTarget = 'name' | 'phone' | 'idcard' | 'bankcard' | 'address' | 'custom'

export type MaskingRule = {
  id: number
  name: string
  target: MaskingRuleTarget
  pattern: string
  maskExpr: string
  exampleBefore: string
  exampleAfter: string
  appliesToRoles: string[]
  mode: DataMaskingMode
  builtin: boolean
  enabled: boolean
  updatedAt: string
}

export type DatabaseEngine = 'mariadb' | 'sqlite' | 'dameng' | 'kingbase' | 'opengauss'
export type DatabaseRole = 'primary' | 'audit' | 'standalone'
export type DatabaseStatus = 'connected' | 'degraded' | 'unavailable'

export type DatabaseInstance = {
  id: number
  name: string
  engine: DatabaseEngine
  version: string
  role: DatabaseRole
  dialect: string
  host: string
  port?: number
  database: string
  user: string
  status: DatabaseStatus
  schemaVersion: string
  pool: { maxOpen: number; maxIdle: number }
  readonly: boolean
  encrypted: boolean
  isDefault: boolean
  lastCheckedAt?: string
  lastError?: string
  updatedAt: string
}

export type DatabaseMigration = { version: string; name: string; appliedAt: string }
export type DatabaseMigrations = {
  schemaVersion: string
  current: string
  applied: DatabaseMigration[]
}

export type FieldValidationResult = { valid: boolean; errors: string[]; warnings: string[] }

export type KeyRotationStatus = 'pending' | 'approved' | 'rejected'
export type KeyRotationRequest = {
  id: number
  operation: string
  purpose: CryptoKeyPurpose
  targetVersion?: number
  reason: string
  status: KeyRotationStatus
  requestedBy: string
  requestedAt: string
  reviewedBy?: string
  reviewedAt?: string
  reviewComment?: string
  resultVersion?: number
  createdAt: string
  updatedAt: string
}

export type ArchivePolicy = {
  retentionDays: number
  autoArchive: boolean
  archiveHour: number
  maxBatch: number
  archiveDir: string
  immutable: boolean
}

export type ArchiveNowResult = {
  archived: boolean
  message?: string
  archive?: AuditArchive
}

export type ArchiveVerifyResult = {
  valid: boolean
  eventCount: number
  fileHash: string
  chainHash: string
  firstSeq: number
  lastSeq: number
  brokenSeq?: number
  message: string
}

/** 与 backend 实体 `AuditArchive` 对齐：不可变归档段。 */
export type AuditArchive = {
  id: number
  startSeq: number
  endSeq: number
  eventCount: number
  periodStart: string
  periodEnd: string
  filePath: string
  fileHash: string
  chainHash: string
  createdBy: string
  createdAt: string
}

/* ------------------------------------------------------------------
 * M2-S2：后端 5c2769f 实际契约（contracts/openapi.yaml 1.0.2）
 * TOTP / 数据权限 / 账户治理 / 合规自检与证据包
 * ------------------------------------------------------------------ */

export type MfaMethod = 'totp' | 'recovery_code'

/** GET /auth/totp */
export type TotpStatus = {
  enabled: boolean
  required: boolean
  confirmedAt?: string
  recoveryCodesLeft: number
  issuer: string
  digits: number
  period: number
  algorithm: string
}

/** POST /auth/totp/setup，密钥只返回一次，二维码由前端渲染。 */
export type TotpSetup = {
  secret: string
  otpauthUrl: string
  issuer: string
  digits: number
  period: number
  algorithm: string
}

/** POST /auth/totp/bind */
export type TotpBindResult = {
  enabled: boolean
  recoveryCodes: string[]
}

export type TotpLoginInput = {
  challengeId: string
  code: string
}

export type TotpUnbindInput = {
  passwordCipher?: string
  password?: string
  code: string
}

export type DataScopeType = 'all' | 'dept' | 'subtree' | 'self' | 'custom'

/** GET /authz/scopes → roles[] */
export type RoleDataScope = {
  roleId: number
  roleCode: string
  roleName: string
  scope: DataScopeType
  customDeptIds: number[]
  updatedBy?: string
  updatedAt?: string
  configured: boolean
}

/** GET /authz/scopes → effective */
export type EffectiveDataScope = {
  scope: string
  all: boolean
  deptIds: number[]
  selfUserId?: number
  sources: string[]
}

export type DataScopeOverview = {
  effective: EffectiveDataScope
  roles: RoleDataScope[]
}


export type GovernanceIssueType =
  | 'default_name'
  | 'default_password'
  | 'shared_account'
  | 'long_unused'
export type GovernanceStatus = 'open' | 'handled' | 'ignored'

/** GET /accounts/governance/findings */
export type GovernanceFinding = {
  id: number
  userId: number
  username: string
  displayName: string
  deptId: number
  issueType: GovernanceIssueType
  severity: 'critical' | 'high' | 'medium' | 'low'
  status: GovernanceStatus
  note: string
  evidence: string
  detectedAt: string
  handledBy?: string
  handledAt?: string
}


export type GovernanceAction =
  | 'disable'
  | 'rename'
  | 'reset_password'
  | 'mark_shared'
  | 'ignore'


export type ComplianceResultCode = 'P' | 'A' | 'F' | 'NA'

export type ComplianceItem = {
  id: number
  category: string
  title: string
  requirement: string
  evidenceMethod: string
  mandatory: boolean
  weight: number
  baselineVersion: string
  sort: number
  /** COMP-02 四方映射：等保条款 / 密评条款 / 配置项 / 实现位置 / 证据接口 */
  dengbaoControls?: string[]
  mipingControls?: string[]
  configItems?: string[]
  implementations?: string[]
  evidenceRefs?: string[]
  mappingComplete?: boolean
}

export type AssessmentItem = ComplianceItem & {
  result: ComplianceResultCode | ''
  note: string
  evidenceRef: string
  naReason: string
  naApprovedBy: string
  naApprovedAt?: string
}

export type ComplianceAssessment = {
  id: number
  baselineVersion: string
  status: 'in_progress' | 'completed'
  startedBy: string
  startedAt: string
  completedAt?: string
  totalItems: number
  passedItems: number
  partialItems: number
  failedItems: number
  naItems: number
  score: number
  mandatoryFailed: number
  conclusion: string
  createdAt: string
  updatedAt: string
}

export type AssessmentView = ComplianceAssessment & {
  items: AssessmentItem[]
  evidenceCount: number
}


export type UpdateAssessmentItemInput = {
  result: ComplianceResultCode
  note?: string
  evidenceRef?: string
  naReason?: string
}

export type EvidenceEnvelope = {
  payload: unknown
  digest: string
  signature: string
  publicKey?: string
  algorithm?: string
}

export type EvidenceExportResult = {
  package: EvidenceEnvelope
  filePath: string
}

export type EvidenceVerification = {
  valid: boolean
  digestMatch: boolean
  signatureValid: boolean
  packageId?: string
  assessmentId?: number
  generatedAt?: string
  items: number
  evidence: number
  expectedDigest: string
  actualDigest: string
  reason?: string
}

/* ------------------------------------------------------------------
 * M2-S3：按 backend commit 7a4fd3f 的 DTO 与 OpenAPI 契约定义。
 * 字段名与 backend/internal/logic/m2s3_*.go 的 json tag 一一对应。
 * ------------------------------------------------------------------ */

export type LayoutBootstrap = {
  /** 系统 < 角色 < 用户 逐字段合并后的布局 */
  layout: LayoutBootstrapLayout
  /** 仅用户自身的增量覆盖字段（watermark 恒为强制开启）；角色默认变化仍会作用于未覆盖字段 */
  userLayer?: LayoutBootstrapLayout
  version: string
  etag: string
  /** 例如 ["system","role:3","user"] */
  sources: string[]
}

/** 服务端布局片段，字段按需出现 */
export type LayoutBootstrapLayout = {
  layout?: 'side' | 'top' | 'dual' | 'mix'
  sidebar?: { width?: number; collapsed?: boolean; theme?: 'light' | 'dark' }
  tabs?: { enabled?: boolean; max?: number; persist?: boolean }
  density?: 'comfortable' | 'compact'
  radius?: number
  motion?: 'full' | 'standard' | 'off'
  watermark?: { enabled?: boolean; fields?: string[]; userCanDisable?: boolean }
  [key: string]: unknown
}

export type ExportStatus = 'pending' | 'approved' | 'rejected' | 'downloaded' | 'expired'


export type ExportTemplate = {
  resource: string
  name: string
  formats: string[]
  columns: string[]
  requiresApproval: boolean
  sensitive: boolean
}

export type ExportRequest = {
  id: number
  resource: string
  format: 'csv' | 'json'
  querySummary: string
  reason: string
  rowCount: number
  status: ExportStatus
  requestedBy: string
  requestedAt: string
  reviewedBy: string
  reviewedAt?: string
  reviewComment: string
  watermark: ExportWatermark
  fileHash?: string
  fileBytes?: number
  downloadedAt?: string
  downloadCount: number
  expiresAt?: string
  createdAt: string
}


export type CreateExportRequestInput = {
  resource: string
  format?: 'csv' | 'json'
  query?: string
  reason: string
}

/** GET /watermark/effective：当前主体生效的水印决定，用户不可关闭 */

/** 单个权限码的水印策略 */
export type WatermarkPolicy = {
  permissionCode: string
  enabled: boolean
  opacity: number
  rotate: number
  /** 逗号分隔：name,account,time,dept,ip,traceId */
  fields: string
  includeExport: boolean
  updatedBy: string
  updatedAt: string
}


export type Dictionary = {
  id: number
  code: string
  name: string
  category: 'business' | 'system' | 'security'
  description: string
  status: 'active' | 'disabled'
  builtin: boolean
  createdBy: string
  createdAt: string
  updatedAt: string
}

export type DictionaryItem = {
  id: number
  dictId: number
  label: string
  value: string
  sort: number
  status: 'active' | 'disabled'
  extra: string
  createdAt: string
  updatedAt: string
}



export type FileObject = {
  id: number
  originalName: string
  sizeBytes: number
  mime: string
  ext: string
  sha256: string
  category: 'attachment' | 'import' | 'evidence' | 'avatar' | string
  visibility: string
  scanStatus: string
  scanMessage: string
  uploadedBy: string
  createdAt: string
  deletedAt?: string
}


/** D-02：POST /imports 返回 202+jobId，任务依次经历 queued → running → completed/partial/failed */
export type ImportJobStatus = 'queued' | 'running' | 'validating' | 'completed' | 'partial' | 'failed'

export type ImportError = {
  rowNo: number
  column: string
  message: string
  raw: string
}

export type ImportJob = {
  id: number
  resource: string
  fileName: string
  status: ImportJobStatus
  totalRows: number
  successRows: number
  failedRows: number
  applied: boolean
  summary: string
  createdBy: string
  createdAt: string
  completedAt?: string
  errors?: ImportError[]
}


export type RoleLayoutView = {
  roleId: number
  layout: LayoutBootstrapLayout
  version: number
  source: 'system' | 'role'
}

/** brand.json：占位品牌，生产环境必须替换 */
export type BrandTokens = {
  colorPrimary: string
  colorAccent: string
  colorBackground: string
  radius: string
  fontFamily: string
  motion: string
}

export type BrandManifest = {
  productName: string
  productNameEn: string
  shortName: string
  logoText: string
  logoUrl: string
  faviconUrl: string
  icp: string
  policeRecord: string
  copyright: string
  supportEmail: string
  placeholders: boolean
  notice: string
  tokens: BrandTokens
  source: string
}

export type BusinessInitStepKey = 'organization' | 'three_admins' | 'crypto' | 'policy' | 'review'


