/**
 * 开发联调 Mock 数据（仅 dev / preview 生效，生产构建不加载）。
 * 结构与 backend/contracts/openapi.yaml 及后端 DTO 对齐；不参与生产打包。
 */

export type MockUser = {
  id: number
  username: string
  password: string
  displayName: string
  email: string
  phone: string
  deptId: number
  positionId: number
  status: 'active' | 'locked' | 'disabled'
  roleIds: number[]
  mustChangePassword: boolean
  passwordExpired?: boolean
  lockedUntil?: string
  lastLoginAt?: string
  passwordUpdatedAt: string
  createdAt: string
  failureCount: number
}

export type MockRole = {
  id: number
  parentId: number
  code: string
  name: string
  description: string
  builtin: boolean
  status: string
}

export type MockPermission = {
  id: number
  code: string
  name: string
  module: string
  type: string
  description: string
}

export type MockMenu = {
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
}

export type MockSession = {
  id: number
  userId: number
  token: string
  ip: string
  userAgent: string
  createdAt: string
  lastSeenAt: string
  expiresAt: string
  revokedAt?: string
  revokeReason?: string
}

export type MockAudit = {
  seq: number
  eventId: string
  occurredAt: string
  actorId: number
  actorName: string
  actorRoles: string[]
  action: string
  targetType: string
  targetId: string
  result: 'success' | 'failure'
  ip: string
  userAgent: string
  traceId: string
  riskLevel: 'low' | 'medium' | 'high' | 'critical'
  detail: Record<string, unknown>
  prevHash: string
  hash: string
}

export type MockConfig = {
  key: string
  value: string
  description: string
  updatedBy: string
  updatedAt: string
}

const now = Date.now()
const iso = (offsetMs = 0) => new Date(now + offsetMs).toISOString()
const days = (n: number) => n * 24 * 60 * 60 * 1000

export const DEMO_PASSWORD = 'Gm@2026Sec!'

export const ROLE_PERMISSIONS: Record<string, string[]> = {
  super_admin: [
    'system:user:list',
    'system:user:create',
    'system:user:update',
    'system:user:status',
    'system:user:reset-password',
    'system:user:assign-role',
    'system:role:list',
    'system:role:create',
    'system:role:update',
    'system:role:delete',
    'system:role:grant',
    'system:menu:list',
    'system:dept:list',
    'system:dept:create',
    'system:dept:update',
    'system:dept:delete',
    'system:position:list',
    'system:position:create',
    'system:position:update',
    'system:position:delete',
    'system:session:list',
    'system:session:revoke',
    'system:config:read',
    'system:config:update',
    'system:license:read',
    'system:license:update',
    'system:bootstrap:complete',
    'audit:event:list',
    'audit:event:read',
    'audit:event:export',
    'audit:verify',
    'audit:anchor:list',
  ],
  sys_admin: [
    'system:user:list',
    'system:user:create',
    'system:user:update',
    'system:user:status',
    'system:user:reset-password',
    'system:user:assign-role',
    'system:role:list',
    'system:menu:list',
    'system:dept:list',
    'system:dept:create',
    'system:dept:update',
    'system:dept:delete',
    'system:position:list',
    'system:position:create',
    'system:position:update',
    'system:position:delete',
    'system:session:list',
    'system:session:revoke',
    'system:config:read',
    'system:license:read',
    'audit:event:list',
    'audit:verify',
  ],
  sec_admin: [
    'system:user:list',
    'system:menu:list',
    'system:role:list',
    'system:role:grant',
    'system:session:list',
    'system:session:revoke',
    'system:config:read',
    'system:config:update',
    'system:license:read',
    'audit:event:list',
  ],
  aud_admin: [
    'audit:event:list',
    'audit:event:read',
    'audit:event:export',
    'audit:verify',
    'audit:anchor:list',
  ],
  biz_user: [],
}

export const roles: MockRole[] = [
  {
    id: 1,
    parentId: 0,
    code: 'super_admin',
    name: '超级管理员',
    description: '初始化专用，完成三员配置后降权',
    builtin: true,
    status: 'active',
  },
  {
    id: 2,
    parentId: 0,
    code: 'sys_admin',
    name: '系统管理员',
    description: '组织、用户、菜单维护与运行维护',
    builtin: true,
    status: 'active',
  },
  {
    id: 3,
    parentId: 0,
    code: 'sec_admin',
    name: '安全管理员',
    description: '角色授权、安全策略与密钥证书',
    builtin: true,
    status: 'active',
  },
  {
    id: 4,
    parentId: 0,
    code: 'aud_admin',
    name: '审计员',
    description: '审计查询、导出与链校验',
    builtin: true,
    status: 'active',
  },
  {
    id: 5,
    parentId: 0,
    code: 'biz_user',
    name: '业务用户',
    description: '按权限访问业务数据',
    builtin: true,
    status: 'active',
  },
  {
    id: 6,
    parentId: 2,
    code: 'ops_viewer',
    name: '运维只读',
    description: '自定义角色：只读运维视图',
    builtin: false,
    status: 'active',
  },
]

export const permissions: MockPermission[] = [
  ['system:user:list', '用户查看', 'SYS', 'api'],
  ['system:user:create', '用户创建', 'SYS', 'button'],
  ['system:user:update', '用户编辑', 'SYS', 'button'],
  ['system:user:status', '用户启用/停用', 'SYS', 'button'],
  ['system:user:reset-password', '重置用户口令', 'SYS', 'button'],
  ['system:user:assign-role', '分配用户角色', 'SYS', 'button'],
  ['system:role:list', '角色查看', 'AUTHZ', 'api'],
  ['system:role:create', '角色创建', 'AUTHZ', 'button'],
  ['system:role:update', '角色编辑', 'AUTHZ', 'button'],
  ['system:role:delete', '角色删除', 'AUTHZ', 'button'],
  ['system:role:grant', '角色授权', 'AUTHZ', 'button'],
  ['system:menu:list', '菜单查看', 'SYS', 'api'],
  ['system:dept:list', '组织查看', 'SYS', 'api'],
  ['system:dept:create', '组织创建', 'SYS', 'button'],
  ['system:dept:update', '组织编辑', 'SYS', 'button'],
  ['system:dept:delete', '组织删除', 'SYS', 'button'],
  ['system:position:list', '岗位查看', 'SYS', 'api'],
  ['system:position:create', '岗位创建', 'SYS', 'button'],
  ['system:position:update', '岗位编辑', 'SYS', 'button'],
  ['system:position:delete', '岗位删除', 'SYS', 'button'],
  ['system:session:list', '会话查看', 'AUTH', 'api'],
  ['system:session:revoke', '强制下线', 'AUTH', 'button'],
  ['system:config:read', '安全基线查看', 'SYS', 'api'],
  ['system:config:update', '安全基线修改', 'SYS', 'button'],
  ['system:license:read', '许可查看', 'OPS', 'api'],
  ['system:license:update', '许可导入', 'OPS', 'button'],
  ['system:bootstrap:complete', '初始化降权', 'SYS', 'button'],
  ['audit:event:list', '审计查看', 'AUDIT', 'api'],
  ['audit:event:read', '审计详情', 'AUDIT', 'api'],
  ['audit:event:export', '审计导出', 'AUDIT', 'button'],
  ['audit:verify', '链校验', 'AUDIT', 'button'],
  ['audit:anchor:list', '锚定查看', 'AUDIT', 'api'],
].map(([code, name, module, type], index) => ({
  id: index + 1,
  code,
  name,
  module,
  type,
  description: name,
}))

export const menus: MockMenu[] = [
  {
    id: 1,
    parentId: 0,
    code: 'dashboard',
    name: '工作台',
    path: '/dashboard',
    component: 'dashboard/index',
    icon: 'layout-dashboard',
    type: 'menu',
    sort: 10,
    visible: true,
    module: 'system',
  },
  {
    id: 2,
    parentId: 0,
    code: 'system',
    name: '系统管理',
    path: '',
    component: '',
    icon: 'settings',
    type: 'dir',
    sort: 20,
    visible: true,
    module: 'system',
  },
  {
    id: 3,
    parentId: 2,
    code: 'system:user',
    name: '用户管理',
    path: '/system/users',
    component: 'system/users',
    icon: 'users',
    type: 'menu',
    sort: 21,
    visible: true,
    module: 'system',
  },
  {
    id: 4,
    parentId: 2,
    code: 'system:role',
    name: '角色管理',
    path: '/system/roles',
    component: 'system/roles',
    icon: 'shield',
    type: 'menu',
    sort: 22,
    visible: true,
    module: 'system',
  },
  {
    id: 5,
    parentId: 2,
    code: 'system:menu',
    name: '菜单查看',
    path: '/system/menus',
    component: 'system/menus',
    icon: 'list-tree',
    type: 'menu',
    sort: 23,
    visible: true,
    module: 'system',
  },
  {
    id: 6,
    parentId: 2,
    code: 'system:dept',
    name: '组织架构',
    path: '/system/departments',
    component: 'system/departments',
    icon: 'building',
    type: 'menu',
    sort: 24,
    visible: true,
    module: 'system',
  },
  {
    id: 7,
    parentId: 2,
    code: 'system:position',
    name: '岗位管理',
    path: '/system/positions',
    component: 'system/positions',
    icon: 'briefcase',
    type: 'menu',
    sort: 25,
    visible: true,
    module: 'system',
  },
  {
    id: 8,
    parentId: 2,
    code: 'system:session',
    name: '在线会话',
    path: '/system/sessions',
    component: 'system/sessions',
    icon: 'monitor',
    type: 'menu',
    sort: 26,
    visible: true,
    module: 'system',
  },
  {
    id: 9,
    parentId: 2,
    code: 'system:config',
    name: '安全基线',
    path: '/system/config',
    component: 'system/config',
    icon: 'sliders',
    type: 'menu',
    sort: 27,
    visible: true,
    module: 'system',
  },
  {
    id: 10,
    parentId: 2,
    code: 'system:license',
    name: '许可信息',
    path: '/system/license',
    component: 'system/license',
    icon: 'file-badge',
    type: 'menu',
    sort: 28,
    visible: true,
    module: 'system',
  },
  {
    id: 11,
    parentId: 0,
    code: 'audit',
    name: '审计与合规',
    path: '',
    component: '',
    icon: 'scroll',
    type: 'dir',
    sort: 30,
    visible: true,
    module: 'audit',
  },
  {
    id: 12,
    parentId: 11,
    code: 'audit:event',
    name: '审计检索',
    path: '/audit/events',
    component: 'audit/events',
    icon: 'search',
    type: 'menu',
    sort: 31,
    visible: true,
    module: 'audit',
  },
  {
    id: 13,
    parentId: 11,
    code: 'audit:verify',
    name: '链完整性校验',
    path: '/audit/verify',
    component: 'audit/verify',
    icon: 'shield-check',
    type: 'menu',
    sort: 32,
    visible: true,
    module: 'audit',
  },
  {
    id: 14,
    parentId: 0,
    code: 'profile',
    name: '个人中心',
    path: '/profile',
    component: 'profile/index',
    icon: 'user',
    type: 'menu',
    sort: 90,
    visible: true,
    module: 'system',
  },
]

export const departments = [
  {
    id: 1,
    parentId: 0,
    name: '国密合规科技有限公司',
    code: 'ROOT',
    path: '/1',
    leader: '陈立',
    sort: 1,
    status: 'active',
    createdAt: iso(-days(400)),
    updatedAt: iso(-days(30)),
  },
  {
    id: 2,
    parentId: 1,
    name: '平台研发中心',
    code: 'RD',
    path: '/1/2',
    leader: '李明',
    sort: 10,
    status: 'active',
    createdAt: iso(-days(380)),
    updatedAt: iso(-days(20)),
  },
  {
    id: 3,
    parentId: 2,
    name: '前端组',
    code: 'RD-FE',
    path: '/1/2/3',
    leader: '王雨',
    sort: 11,
    status: 'active',
    createdAt: iso(-days(300)),
    updatedAt: iso(-days(10)),
  },
  {
    id: 4,
    parentId: 2,
    name: '后端组',
    code: 'RD-BE',
    path: '/1/2/4',
    leader: '赵启',
    sort: 12,
    status: 'active',
    createdAt: iso(-days(300)),
    updatedAt: iso(-days(9)),
  },
  {
    id: 5,
    parentId: 1,
    name: '安全合规部',
    code: 'SEC',
    path: '/1/5',
    leader: '孙倩',
    sort: 20,
    status: 'active',
    createdAt: iso(-days(360)),
    updatedAt: iso(-days(8)),
  },
  {
    id: 6,
    parentId: 1,
    name: '运维保障部',
    code: 'OPS',
    path: '/1/6',
    leader: '周涛',
    sort: 30,
    status: 'active',
    createdAt: iso(-days(350)),
    updatedAt: iso(-days(7)),
  },
  {
    id: 7,
    parentId: 1,
    name: '市场交付部',
    code: 'DELIVERY',
    path: '/1/7',
    leader: '吴敏',
    sort: 40,
    status: 'disabled',
    createdAt: iso(-days(340)),
    updatedAt: iso(-days(6)),
  },
]

export const positions = [
  {
    id: 1,
    deptId: 3,
    name: '前端工程师',
    code: 'FE_ENG',
    sort: 1,
    status: 'active',
    createdAt: iso(-days(200)),
    updatedAt: iso(-days(5)),
  },
  {
    id: 2,
    deptId: 4,
    name: '后端工程师',
    code: 'BE_ENG',
    sort: 2,
    status: 'active',
    createdAt: iso(-days(200)),
    updatedAt: iso(-days(5)),
  },
  {
    id: 3,
    deptId: 5,
    name: '安全管理员',
    code: 'SEC_ADMIN',
    sort: 3,
    status: 'active',
    createdAt: iso(-days(200)),
    updatedAt: iso(-days(5)),
  },
  {
    id: 4,
    deptId: 6,
    name: '运维工程师',
    code: 'OPS_ENG',
    sort: 4,
    status: 'active',
    createdAt: iso(-days(200)),
    updatedAt: iso(-days(5)),
  },
  {
    id: 5,
    deptId: 2,
    name: '技术负责人',
    code: 'TECH_LEAD',
    sort: 5,
    status: 'active',
    createdAt: iso(-days(200)),
    updatedAt: iso(-days(5)),
  },
]

const seedNames = [
  ['admin', '陈立', 1, 'super_admin'],
  ['sysadmin', '李明', 2, 'sys_admin'],
  ['secadmin', '孙倩', 5, 'sec_admin'],
  ['auditor', '周涛', 6, 'aud_admin'],
  ['zhangsan', '张三', 3, 'biz_user'],
  ['lisi', '李四', 3, 'biz_user'],
  ['wangwu', '王五', 4, 'biz_user'],
  ['zhaoliu', '赵六', 4, 'biz_user'],
  ['sunqi', '孙七', 5, 'biz_user'],
  ['zhouba', '周八', 6, 'biz_user'],
  ['wujiu', '吴九', 3, 'biz_user'],
  ['zhengshi', '郑十', 4, 'biz_user'],
  ['qianyi', '钱一', 5, 'biz_user'],
  ['fengyi', '冯一', 6, 'biz_user'],
  ['chener', '陈二', 3, 'biz_user'],
  ['chuer', '楚二', 4, 'biz_user'],
  ['weisan', '卫三', 5, 'biz_user'],
  ['jiangsi', '蒋四', 6, 'biz_user'],
  ['shenwu', '沈五', 3, 'biz_user'],
  ['hansix', '韩六', 4, 'biz_user'],
  ['yangqi', '杨七', 5, 'biz_user'],
  ['zhubai', '朱八', 3, 'biz_user'],
  ['qinjiu', '秦九', 4, 'biz_user'],
  ['youlearn', '尤十', 6, 'biz_user'],
] as const

export const users: MockUser[] = seedNames.map(([username, displayName, deptId, roleCode], index) => {
  const role = roles.find((item) => item.code === roleCode)
  return {
    id: index + 1,
    username,
    password: DEMO_PASSWORD,
    displayName,
    email: `${username}@gm.example.cn`,
    phone: `1380000${String(1000 + index)}`,
    deptId,
    positionId: ((index % positions.length) + 1) as number,
    status: username === 'youlearn' ? 'disabled' : username === 'hansix' ? 'locked' : 'active',
    roleIds: roleCode === 'biz_user' ? [5, 6] : [role?.id ?? 5],
    mustChangePassword: username === 'zhangsan',
    lockedUntil: username === 'hansix' ? iso(20 * 60_000) : undefined,
    lastLoginAt: iso(-(index + 1) * 3_600_000),
    passwordUpdatedAt: iso(-days(index * 7 + 12)),
    createdAt: iso(-days(300 - index * 5)),
    failureCount: username === 'hansix' ? 5 : 0,
  }
})

export const sessions: MockSession[] = users.slice(0, 8).map((user, index) => ({
  id: index + 1,
  userId: user.id,
  token: '',
  ip: index === 0 ? '127.0.0.1' : `10.20.30.${40 + index}`,
  userAgent:
    index === 0
      ? 'Mozilla/5.0 (X11; Linux x86_64) Chrome/142.0 Safari/537.36'
      : `Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/${139 + index}.0 Safari/537.36`,
  createdAt: iso(-(index + 1) * 42 * 60_000),
  lastSeenAt: iso(-(index + 1) * 5 * 60_000),
  expiresAt: iso(8 * 3_600_000 - index * 20 * 60_000),
}))

export const configs: MockConfig[] = [
  {
    key: 'security.password.min_length',
    value: '8',
    description: '口令最小长度（不得低于 8）',
    updatedBy: 'secadmin',
    updatedAt: iso(-days(12)),
  },
  {
    key: 'security.password.expire_days',
    value: '90',
    description: '口令有效期（天，不大于 180）',
    updatedBy: 'secadmin',
    updatedAt: iso(-days(12)),
  },
  {
    key: 'security.password.history',
    value: '5',
    description: '不得重复使用的最近口令数',
    updatedBy: 'secadmin',
    updatedAt: iso(-days(12)),
  },
  {
    key: 'security.login.failure_limit',
    value: '5',
    description: '连续失败锁定阈值',
    updatedBy: 'secadmin',
    updatedAt: iso(-days(12)),
  },
  {
    key: 'security.login.lock_minutes',
    value: '30',
    description: '锁定时长（分钟）',
    updatedBy: 'secadmin',
    updatedAt: iso(-days(12)),
  },
  {
    key: 'security.session.idle_minutes',
    value: '30',
    description: '会话空闲超时（分钟，不大于 60）',
    updatedBy: 'secadmin',
    updatedAt: iso(-days(12)),
  },
  {
    key: 'security.session.absolute_hours',
    value: '8',
    description: '会话绝对有效期（小时）',
    updatedBy: 'secadmin',
    updatedAt: iso(-days(12)),
  },
  {
    key: 'security.session.max_concurrent',
    value: '3',
    description: '单账号并发会话上限',
    updatedBy: 'secadmin',
    updatedAt: iso(-days(12)),
  },
  {
    key: 'audit.retention_days',
    value: '180',
    description: '审计在线留存（天，不低于 180）',
    updatedBy: 'secadmin',
    updatedAt: iso(-days(12)),
  },
  {
    key: 'audit.anchor_batch',
    value: '100',
    description: '审计批次签名条数',
    updatedBy: 'secadmin',
    updatedAt: iso(-days(12)),
  },
  {
    key: 'security.password.allow_plaintext',
    value: 'false',
    description: '允许明文口令传输（仅开发/测试）',
    updatedBy: 'secadmin',
    updatedAt: iso(-days(12)),
  },
  {
    key: 'crypto.provider',
    value: 'soft',
    description: '密码服务模式（生产禁止软实现）',
    updatedBy: 'system',
    updatedAt: iso(-days(40)),
  },
  {
    key: 'system.version',
    value: '1.0.0-M1',
    description: '系统版本',
    updatedBy: 'system',
    updatedAt: iso(-days(40)),
  },
  {
    key: 'system.bootstrap_completed',
    value: 'false',
    description: '初始超管是否已完成降权',
    updatedBy: 'system',
    updatedAt: iso(-days(40)),
  },
]

const auditActions: Array<[string, string, string, MockAudit['riskLevel'], MockAudit['result']]> = [
  ['AUTH_LOGIN_SUCCESS', 'user', 'admin', 'low', 'success'],
  ['AUTH_LOGIN_FAILED', 'user', 'unknown', 'medium', 'failure'],
  ['AUTH_ACCOUNT_LOCKED', 'user', 'hansix', 'medium', 'success'],
  ['AUTH_SESSION_REVOKED', 'session', '18', 'medium', 'success'],
  ['SYS_USER_CREATED', 'user', '24', 'medium', 'success'],
  ['SYS_USER_STATUS_CHANGED', 'user', '23', 'high', 'success'],
  ['SYS_USER_ROLES_ASSIGNED', 'user', '6', 'high', 'success'],
  ['SYS_ROLE_GRANTED', 'role', '5', 'high', 'success'],
  ['SYS_CONFIG_UPDATED', 'config', 'security.session.idle_minutes', 'high', 'success'],
  ['SYS_LICENSE_IMPORTED', 'license', '1', 'medium', 'success'],
  ['AUDIT_CHAIN_VERIFIED', 'audit', 'chain', 'low', 'success'],
  ['AUDIT_CHAIN_VERIFIED', 'audit', 'chain', 'critical', 'failure'],
  ['INSTALL_DB_TESTED', 'install', 'mariadb', 'medium', 'success'],
  ['INSTALL_COMPLETED', 'install', '1', 'high', 'success'],
]

export const audits: MockAudit[] = Array.from({ length: 64 }).map((_, index) => {
  const [action, targetType, targetId, risk, result] = auditActions[index % auditActions.length]
  const actor = users[index % users.length]
  const seq = 64 - index
  const prevHash = (index * 7 + 3).toString(16).padStart(64, 'a')
  const hash = (index * 13 + 11).toString(16).padStart(64, 'b')
  return {
    seq,
    eventId: `evt_${String(seq).padStart(6, '0')}_${(seq * 17).toString(16)}`,
    occurredAt: iso(-index * 37 * 60_000 - 60_000),
    actorId: actor.id,
    actorName: actor.username,
    actorRoles: actor.roleIds.map((id) => roles.find((role) => role.id === id)?.code ?? 'biz_user'),
    action,
    targetType,
    targetId,
    result,
    ip: index % 5 === 0 ? '10.20.30.41' : `10.20.30.${40 + (index % 9)}`,
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/142.0 Safari/537.36',
    traceId: `tr_${(seq * 7919).toString(16)}`,
    riskLevel: risk,
    detail: {
      method: action.startsWith('AUTH') ? 'POST' : 'PUT',
      path:
        action === 'SYS_CONFIG_UPDATED'
          ? '/api/v1/config/security.session.idle_minutes'
          : '/api/v1/auth/login',
      before: action === 'SYS_CONFIG_UPDATED' ? '25' : undefined,
      after: action === 'SYS_CONFIG_UPDATED' ? '30' : undefined,
      reason: result === 'failure' ? 'bad_password' : undefined,
    },
    prevHash,
    hash,
  }
})

export const anchors = [
  {
    id: 2,
    fromSeq: 51,
    toSeq: 64,
    hash: 'b'.repeat(64),
    signature: 'MEUCIQD...mock...',
    createdAt: iso(-3 * 3_600_000),
    verified: true,
  },
  {
    id: 1,
    fromSeq: 1,
    toSeq: 50,
    hash: 'a'.repeat(64),
    signature: 'MEUCIQD...mock...',
    createdAt: iso(-30 * 3_600_000),
    verified: true,
  },
]

export const license = {
  licenseType: '正式版（示例）',
  licensedTo: '示例单位 · 国密合规科技有限公司',
  maxUsers: 500,
  expiresAt: iso(days(365)),
  importedBy: 'secadmin',
  importedAt: iso(-days(40)),
  hasKey: true,
  expired: false,
  userCount: users.length,
}
