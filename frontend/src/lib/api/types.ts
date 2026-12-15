/**
 * 与 backend/contracts/openapi.yaml（1.0.0-M1）及后端 DTO 对齐的类型。
 * 契约缺口处均有 `TODO(contract)` 标注，不在此处臆造字段。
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
  user: Profile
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
  lastHeartbeatAt: string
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
  /** TODO(contract): 聚合健康信息由后端健康检查任务写入。 */
  health: {
    lastHeartbeatAt: string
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
export type CryptoCertificateStatus = 'valid' | 'expiring' | 'expired' | 'revoked'

export type CryptoCertificateChainNode = {
  subject: string
  issuer: string
  serial: string
  validTo: string
  type: 'root' | 'intermediate' | 'leaf'
}

export type CryptoCertificate = {
  id: number
  name: string
  usage: CryptoCertificateUsage
  subjectCN: string
  issuerCN: string
  serial: string
  algorithm: 'SM2'
  keyAlias: string
  validFrom: string
  validTo: string
  /** TODO(contract): 由后端按 validTo 计算，前端不自行推算预警。 */
  daysLeft: number
  status: CryptoCertificateStatus
  fingerprint: string
  chain: CryptoCertificateChainNode[]
  revokedAt?: string
  revokeReason?: string
  updatedAt: string
}

export type CryptoKeyLayer = 'RK' | 'KEK' | 'DEK' | 'IK' | 'SIGN'
export type CryptoKeyPurpose = 'encrypt' | 'index' | 'sign' | 'hmac' | 'transport'
export type CryptoKeyStatus = 'active' | 'rotating' | 'archived' | 'destroyed'

export type CryptoKey = {
  id: number
  alias: string
  layer: CryptoKeyLayer
  purpose: CryptoKeyPurpose
  algorithm: 'SM4' | 'SM2' | 'SM3-HMAC'
  version: number
  status: CryptoKeyStatus
  deviceId?: number
  deviceName: string
  createdAt: string
  activatedAt?: string
  /** TODO(contract): 轮换到期时间由后端按轮换策略计算。 */
  nextRotateAt?: string
  rotationDue: boolean
  archivedAt?: string
  destroyedAt?: string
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

export type DataFieldPolicy = {
  id: number
  tableName: string
  columnName: string
  label: string
  level: DataFieldLevel
  encrypted: boolean
  algorithm: 'SM4-CBC' | 'SM4-GCM'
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
  lastCheckedAt: string
  lastError?: string
  updatedAt: string
}

export type ArchiveDestination = 'local_worm' | 'object_storage' | 'nas'

export type ArchivePolicy = {
  retentionDays: number
  destination: ArchiveDestination
  /** 归档调度表达式，由后端校验。 */
  schedule: string
  enabled: boolean
  encrypted: boolean
  updatedBy: string
  updatedAt: string
  lastRunAt?: string
}

export type AuditArchiveBatch = {
  id: number
  batchNo: string
  fromSeq: number
  toSeq: number
  fromAt: string
  toAt: string
  eventCount: number
  sizeBytes: number
  destination: ArchiveDestination
  hash: string
  signature: string
  status: 'archived' | 'restoring' | 'restored' | 'failed'
  verified: boolean
  archivedAt: string
  restoredAt?: string
}
