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
