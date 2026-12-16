/**
 * 与 backend/contracts/openapi.yaml（1.0.0-M2）及后端 DTO 对齐的类型。
 * 密码告警仍由开发 mock 提供，其余 M2-S1 类型均以后端当前路由与 DTO 为准。
 */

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

export type InstallStatus = {
  installed: boolean
  version: string
  installId?: string
  tokenRequired: boolean
  sourceAllowed: boolean
  plaintextPasswordAllowed: boolean
  sm2PublicKey: string
  requiredDatabase: string
  requiredOs: string
  minimumSchema: string
}

export type VersionInfo = {
  version?: string
  schema?: string
  builtAt?: string
  [key: string]: unknown
}

export type DBInput = {
  host: string
  port: number
  name: string
  user: string
  passwordCipher?: string
  password?: string
  charset?: 'utf8mb4'
}

export type DBTestResult = {
  serverVersion: string
  charset: string
  database: string
  privilegesOk: boolean
}

export type InstallRunInput = {
  token: string
  db: DBInput
  admin: {
    username: string
    displayName: string
    email?: string
    phone?: string
    passwordCipher?: string
    password?: string
  }
  organization?: {
    name?: string
    code?: string
  }
}

export type InstallRunResult = {
  installed: boolean
  installId: string
  version: string
  installedAt: string
  adminUser: string
  bootstrapRequired: boolean
}

export type RoleBrief = {
  id: number
  code: string
  name: string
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

export type LoginInput = {
  username: string
  passwordCipher?: string
  password?: string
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
}

export type ChangePasswordInput = {
  oldPasswordCipher?: string
  newPasswordCipher?: string
  oldPassword?: string
  newPassword?: string
}

export type UserView = {
  id: number
  username: string
  displayName: string
  email: string
  phone: string
  deptId: number
  positionId: number
  status: string
  roles: RoleBrief[]
  mustChangePassword: boolean
  lockedUntil?: string
  lastLoginAt?: string
  passwordUpdatedAt: string
  createdAt: string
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

export type RoleView = {
  id: number
  parentId: number
  code: string
  name: string
  description: string
  builtin: boolean
  status: string
  userCount: number
  totpRequired?: boolean
  permissions?: string[]
  menuIds?: number[]
}

export type RoleInput = {
  code?: string
  name?: string
  description?: string
  parentId?: number
}

export type PermissionItem = {
  id: number
  code: string
  name: string
  module: string
  type: string
  description: string
}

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

export type SessionView = {
  id: number
  userId: number
  username: string
  ip: string
  userAgent: string
  createdAt: string
  lastSeenAt: string
  expiresAt: string
  revokedAt?: string
  revokeReason?: string
  current: boolean
}

export type ConfigItem = {
  key: string
  value: string
  description: string
  updatedBy: string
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

export type AuditVerifyResult = {
  valid: boolean
  checked: number
  fromSeq: number
  toSeq: number
  brokenSeq?: number
  reason?: string
  anchorsChecked: number
  anchorsValid: number
  anchorErrors?: string[]
}

export type AuditSummary = {
  totalEvents: number
  anchors: number
  retentionDays: number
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
 * backend/contracts/openapi.yaml 仍为 1.0.0-M1，以下类型按 PRD V4.5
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

/** 与 backend/contracts/openapi.yaml 1.0.0-M2 `KeyInfo` 对齐。 */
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

export type CryptoHealth = {
  provider: string
  healthy: boolean
  writable: boolean
  degraded: boolean
  reason?: string
  checkedAt: string
  details?: Record<string, string>
  keyBackend: string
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

export type CryptoAlertSeverity = 'critical' | 'high' | 'medium' | 'low'
export type CryptoAlertType =
  | 'device_disconnect'
  | 'device_degraded'
  | 'cert_expiring'
  | 'quota_exceeded'
  | 'key_rotation_due'
export type CryptoAlertStatus = 'open' | 'acknowledged' | 'closed'

export type CryptoAlert = {
  id: number
  type: CryptoAlertType
  severity: CryptoAlertSeverity
  title: string
  message: string
  sourceType: 'device' | 'certificate' | 'key'
  sourceId: number
  sourceName: string
  occurredAt: string
  status: CryptoAlertStatus
  acknowledgedBy?: string
  acknowledgedAt?: string
}

export type DataFieldLevel = 'public' | 'internal' | 'sensitive' | 'core'
export type DataMaskingMode = 'server' | 'client'
export type DataFieldAlgorithm = 'SM4-GCM'

export type DataFieldPolicy = {
  id: number
  tableName: string
  columnName: string
  label: string
  level: DataFieldLevel
  encrypted: boolean
  algorithm: DataFieldAlgorithm
  keyAlias: string
  keyVersion: number
  /** DATA-02：盲索引只支持等值精确查询。 */
  blindIndex: boolean
  indexKeyAlias?: string
  maskRuleId?: number
  maskRuleName?: string
  maskingMode: DataMaskingMode
  status: 'enabled' | 'disabled'
  updatedBy: string
  updatedAt: string
}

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
export type DatabaseTestResult = {
  reachable: boolean
  latencyMs: number
  serverVersion: string
  charset: string
  testedAt: string
  message?: string
}

export type FieldValidationResult = { valid: boolean; errors: string[]; warnings: string[] }
export type MaskingPreviewResult = {
  before: string
  after: string
  matchesExample: boolean
  supported: boolean
  mode: DataMaskingMode
}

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
 * M2-S2：后端 5c2769f 实际契约（contracts/openapi.yaml 1.0.0-M2）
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

export type RoleDataScopeInput = {
  scope: DataScopeType
  customDeptIds: number[]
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

export type GovernanceScanResult = {
  scannedAt: string
  findings: number
  byType: Record<string, number>
  openTotal: number
}

export type GovernanceAction =
  | 'disable'
  | 'rename'
  | 'reset_password'
  | 'mark_shared'
  | 'ignore'

export type GovernanceHandleInput = {
  action: GovernanceAction
  note?: string
  newUsername?: string
}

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

export type ComplianceBaseline = {
  version: string
  total: number
  mandatory: number
  threshold: number
  items: ComplianceItem[]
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
 * M2-S3：导出审批、水印策略、字典、文件、导入导出、布局、品牌、
 * 业务初始化与 DX 示例。后端 M2-S3 未合入，字段按 PRD V4.5
 * §3.7 / §5.6.1 与 Backlog BL-058~067 定义，接口就绪后按契约校对。
 * ------------------------------------------------------------------ */

export type ExportStatus = 'pending' | 'approved' | 'rejected' | 'processing' | 'completed' | 'failed' | 'expired'

export type ExportRequest = {
  id: number
  code: string
  resource: string
  resourcePath: string
  applicantId: number
  applicantName: string
  reason: string
  filters: string
  fields: string[]
  rowCount: number
  format: 'csv' | 'xlsx'
  status: ExportStatus
  watermark: boolean
  approverName?: string
  approvedAt?: string
  rejectReason?: string
  createdAt: string
  updatedAt: string
}

export type ExportTask = {
  id: number
  requestId: number
  code: string
  resource: string
  fileName: string
  rowCount: number
  status: ExportStatus
  watermark: boolean
  requestedBy: string
  approvedBy: string
  createdAt: string
  finishedAt?: string
  expiresAt?: string
  failureReason?: string
  sizeBytes: number
}

export type CreateExportRequestInput = {
  resource: string
  resourcePath: string
  reason: string
  filters: string
  fields: string[]
  rowCount: number
  format: 'csv' | 'xlsx'
}

export type WatermarkScope = {
  id: string
  label: string
  permission: string
  pathPrefix: string
  enabled: boolean
}

export type WatermarkPolicy = {
  enabled: boolean
  /** 强制开启后用户不可在个人布局设置中关闭敏感页面水印。 */
  forced: boolean
  fields: string[]
  exportFields: string[]
  returnTraceId: boolean
  scopes: WatermarkScope[]
  updatedBy: string
  updatedAt: string
}

export type WatermarkPolicyInput = {
  enabled: boolean
  forced: boolean
  fields: string[]
  exportFields: string[]
  returnTraceId: boolean
  scopes: Array<Pick<WatermarkScope, 'id' | 'enabled'>>
}

export type DictType = {
  id: number
  code: string
  name: string
  category: 'system' | 'business'
  status: 'active' | 'disabled'
  remark: string
  itemCount: number
  updatedBy: string
  updatedAt: string
}

export type DictItem = {
  id: number
  dictId: number
  label: string
  value: string
  sort: number
  status: 'active' | 'disabled'
  remark: string
  updatedAt: string
}

export type FileObject = {
  id: number
  name: string
  originalName: string
  ext: string
  mime: string
  category: string
  sizeBytes: number
  storage: 'local' | 'object'
  hash: string
  uploaderName: string
  downloadCount: number
  createdAt: string
  expiresAt?: string
}

export type FilePolicy = {
  allowedExtensions: string[]
  blockedExtensions: string[]
  maxSizeMb: number
  scanEnabled: boolean
  scanner: string
  retentionDays: number
}

export type TransferJob = {
  id: number
  type: 'import' | 'export'
  resource: string
  fileName: string
  status: 'queued' | 'running' | 'succeeded' | 'partial' | 'failed'
  total: number
  success: number
  failed: number
  createdBy: string
  createdAt: string
  finishedAt?: string
  errors: Array<{ row: number; field: string; message: string }>
}

export type TransferValidation = {
  total: number
  valid: number
  invalid: number
  errors: Array<{ row: number; field: string; message: string }>
}

export type LayoutConfigPatch = {
  layout?: 'side' | 'top' | 'dual' | 'mix'
  sidebarWidth?: number
  sidebarCollapsed?: boolean
  sidebarTheme?: 'light' | 'dark'
  fixedHeader?: boolean
  breadcrumb?: boolean
  footer?: boolean
  contentWidth?: 'fluid' | 'boxed'
  tabs?: { enabled?: boolean; max?: number; persist?: boolean }
  density?: 'comfortable' | 'compact'
  radius?: number
  motion?: 'full' | 'standard' | 'off'
  theme?: 'light' | 'dark' | 'system'
  watermark?: { enabled?: boolean; fields?: string[] }
}

export type LayoutSource = 'system' | 'role' | 'user'

export type LayoutMe = {
  version: string
  etag: string
  system: LayoutConfigPatch
  role: LayoutConfigPatch
  user: LayoutConfigPatch
  merged: LayoutConfigPatch
  sources: Record<string, LayoutSource>
}

export type RoleLayoutView = {
  roleId: number
  roleCode: string
  roleName: string
  version: string
  updatedAt: string
  updatedBy: string
  config: LayoutConfigPatch
}

export type LayoutOverrideUser = {
  userId: number
  username: string
  displayName: string
  roleNames: string[]
  updatedAt: string
  keys: string[]
}

export type LayoutOverview = {
  version: string
  roles: RoleLayoutView[]
  overrides: LayoutOverrideUser[]
}

export type BrandingSettings = {
  productName: string
  productNameEn: string
  shortName: string
  logoUrl: string
  logoMark: 'shield' | 'key' | 'seal'
  icpNumber: string
  policeRecord: string
  copyright: string
  loginSubtitle: string
  updatedBy: string
  updatedAt: string
  placeholder: boolean
}

export type OnboardingStepKey = 'organization' | 'accounts' | 'crypto' | 'baseline' | 'done'

export type OnboardingStep = {
  key: OnboardingStepKey
  title: string
  status: 'pending' | 'done'
  summary: string
  updatedAt?: string
}

export type OnboardingView = {
  required: boolean
  completed: boolean
  currentStep: OnboardingStepKey
  completedAt?: string
  steps: OnboardingStep[]
  organization: { name: string; code: string; deptCount: number }
  accounts: Array<{ username: string; displayName: string; roleCode: string }>
  crypto: { provider: string; deviceEndpoint: string; certificateCount: number }
  baseline: { passwordMinLength: number; sessionIdleMinutes: number; auditRetentionDays: number; totpRequired: boolean }
}

export type OnboardingStepInput = {
  organization?: OnboardingView['organization']
  accounts?: OnboardingView['accounts']
  crypto?: OnboardingView['crypto']
  baseline?: OnboardingView['baseline']
}

export type ExampleContract = {
  id: number
  code: string
  title: string
  counterparty: string
  amount: number
  /** DATA-01：存储加密字段，列表按权限脱敏返回。 */
  contactPhone: string
  level: 'public' | 'internal' | 'sensitive'
  status: 'draft' | 'pending' | 'approved' | 'archived'
  owner: string
  createdAt: string
  updatedAt: string
}

export type ExampleAudit = {
  action: string
  actorName: string
  occurredAt: string
  detail: string
}
