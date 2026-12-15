/* ---------------------------------------------------------------
 * RBAC 模型（计划 §3.3 AUTHZ-01/02/03/04）
 * 用户 —N:N— 角色 —N:N— 菜单 / 按钮 / 接口 三级权限点；角色可继承。
 * 数据范围 5 种；字段级权限以「字段」节点体现（P1，只做树内节点与状态）。
 * ------------------------------------------------------------- */

export type PermType = 'dir' | 'menu' | 'button' | 'api' | 'field'

export type PermNode = {
  id: string
  name: string
  code: string
  type: PermType
  domain?: string
  children?: PermNode[]
}

export type DataScope = 'all' | 'dept' | 'dept_sub' | 'self' | 'custom'

export type FieldScope = 'visible' | 'masked' | 'hidden'

export type Role = {
  id: string
  name: string
  code: string
  description: string
  builtin?: boolean
  trio?: 'sysadmin' | 'secadmin' | 'auditor'
  scope: DataScope
  customOrgs?: string[]
  inherits?: string | null
  members: number
  perms: string[]
  fields: Record<string, FieldScope>
  updatedAt: string
}

export const DATA_SCOPES: { value: DataScope; label: string; desc: string }[] = [
  { value: 'all', label: '全部数据', desc: '不做组织过滤，跨部门可见' },
  { value: 'dept', label: '本部门', desc: '仅本部门，不含下级' },
  { value: 'dept_sub', label: '本部门及下级', desc: '本部门 + 全部子部门（默认）' },
  { value: 'self', label: '本人', desc: '仅本人创建或归属本人的数据' },
  { value: 'custom', label: '自定义', desc: '勾选指定部门，取并集' },
]

export type FieldDef = {
  key: string
  code: string
  label: string
  sensitivity: '低' | '中' | '高'
  mask: (v: string) => string
}

const maskPhone = (v: string) => (v.length >= 7 ? `${v.slice(0, 3)}****${v.slice(-4)}` : '***')
const maskId = (v: string) => (v.length >= 8 ? `${v.slice(0, 4)}**********${v.slice(-4)}` : '***')
const maskEmail = (v: string) => {
  const [name, domain] = v.split('@')
  return name && domain ? `${name[0]}***@${domain}` : '***'
}

export const FIELD_DEFS: FieldDef[] = [
  { key: 'name', code: 'f:user:name', label: '姓名', sensitivity: '低', mask: (v) => `${v[0] ?? ''}**` },
  { key: 'phone', code: 'f:user:phone', label: '手机号', sensitivity: '中', mask: maskPhone },
  { key: 'email', code: 'f:user:email', label: '邮箱', sensitivity: '中', mask: maskEmail },
  { key: 'idcard', code: 'f:user:idcard', label: '身份证号', sensitivity: '高', mask: maskId },
  { key: 'salary', code: 'f:user:salary', label: '薪资等级', sensitivity: '高', mask: () => '***' },
  { key: 'lastIp', code: 'f:user:lastip', label: '登录 IP', sensitivity: '中', mask: (v) => v.replace(/(\d+)$/, '**.x') },
]

export const FIELD_LABEL: Record<string, string> = Object.fromEntries(
  FIELD_DEFS.map((f) => [f.key, f.label]),
)

/** 权限树：目录 → 菜单 → 按钮/接口 → 字段（仅用户管理下） */
export const PERM_TREE: PermNode[] = [
  {
    id: 'ui',
    name: '工作台',
    code: 'ui',
    type: 'dir',
    children: [{ id: 'ui:wb:view', name: '概览', code: 'ui:wb:view', type: 'menu', domain: 'UI-04' }],
  },
  {
    id: 'authz',
    name: '身份与权限',
    code: 'authz',
    type: 'dir',
    children: [
      {
        id: 'sys:org',
        name: '组织架构',
        code: 'sys:org',
        type: 'menu',
        domain: 'SYS-01',
        children: [
          { id: 'sys:org:view', name: '查看部门', code: 'sys:org:view', type: 'button' },
          { id: 'sys:org:create', name: '新增部门', code: 'sys:org:create', type: 'button' },
          { id: 'sys:org:edit', name: '编辑部门', code: 'sys:org:edit', type: 'button' },
          { id: 'sys:org:delete', name: '删除部门', code: 'sys:org:delete', type: 'button' },
          { id: 'sys:org:api', name: '/api/org/**', code: 'sys:org:api', type: 'api' },
        ],
      },
      {
        id: 'sys:user',
        name: '用户管理',
        code: 'sys:user',
        type: 'menu',
        domain: 'SYS-02 / AUTH-01',
        children: [
          { id: 'sys:user:view', name: '查看用户', code: 'sys:user:view', type: 'button' },
          { id: 'sys:user:create', name: '新增用户', code: 'sys:user:create', type: 'button' },
          { id: 'sys:user:edit', name: '编辑用户', code: 'sys:user:edit', type: 'button' },
          { id: 'sys:user:disable', name: '停用 / 注销', code: 'sys:user:disable', type: 'button' },
          { id: 'sys:user:reset-pwd', name: '重置口令', code: 'sys:user:reset-pwd', type: 'button' },
          { id: 'sys:user:assign-role', name: '分配角色', code: 'sys:user:assign-role', type: 'button' },
          { id: 'sys:user:import', name: '批量导入', code: 'sys:user:import', type: 'button' },
          { id: 'sys:user:export', name: '导出（需审批）', code: 'sys:user:export', type: 'button' },
          { id: 'sys:user:api', name: '/api/user/**', code: 'sys:user:api', type: 'api' },
          {
            id: 'sys:user:field',
            name: '字段级权限（P1）',
            code: 'sys:user:field',
            type: 'dir',
            children: FIELD_DEFS.map((f) => ({
              id: f.code,
              name: f.label,
              code: f.code,
              type: 'field' as PermType,
              domain: `敏感度 ${f.sensitivity}`,
            })),
          },
        ],
      },
      {
        id: 'authz:role',
        name: '角色管理',
        code: 'authz:role',
        type: 'menu',
        domain: 'AUTHZ-01',
        children: [
          { id: 'authz:role:view', name: '查看角色', code: 'authz:role:view', type: 'button' },
          { id: 'authz:role:create', name: '新增角色', code: 'authz:role:create', type: 'button' },
          { id: 'authz:role:edit', name: '编辑角色', code: 'authz:role:edit', type: 'button' },
          { id: 'authz:role:delete', name: '删除角色', code: 'authz:role:delete', type: 'button' },
          { id: 'authz:role:grant', name: '授权（分配权限）', code: 'authz:role:grant', type: 'button' },
          { id: 'authz:role:scope', name: '设置数据范围', code: 'authz:role:scope', type: 'button' },
        ],
      },
      {
        id: 'authz:menu',
        name: '菜单与权限点',
        code: 'authz:menu',
        type: 'menu',
        domain: 'AUTHZ-01',
        children: [
          { id: 'authz:menu:view', name: '查看菜单', code: 'authz:menu:view', type: 'button' },
          { id: 'authz:menu:create', name: '新增菜单', code: 'authz:menu:create', type: 'button' },
          { id: 'authz:menu:edit', name: '编辑菜单', code: 'authz:menu:edit', type: 'button' },
          { id: 'authz:menu:sort', name: '调整排序', code: 'authz:menu:sort', type: 'button' },
          { id: 'authz:menu:toggle', name: '显隐切换', code: 'authz:menu:toggle', type: 'button' },
        ],
      },
      {
        id: 'authz:sod',
        name: '三员分立',
        code: 'authz:sod',
        type: 'menu',
        domain: 'AUTHZ-04',
        children: [
          { id: 'authz:sod:view', name: '查看三员', code: 'authz:sod:view', type: 'button' },
          { id: 'authz:sod:config', name: '配置三员', code: 'authz:sod:config', type: 'button' },
          { id: 'authz:sod:review', name: '双人复核', code: 'authz:sod:review', type: 'button' },
        ],
      },
      {
        id: 'auth:policy',
        name: '认证策略',
        code: 'auth:policy',
        type: 'menu',
        domain: 'AUTH-02 / AUTH-03',
        children: [
          { id: 'auth:policy:view', name: '查看策略', code: 'auth:policy:view', type: 'button' },
          { id: 'auth:policy:edit', name: '修改口令策略', code: 'auth:policy:edit', type: 'button' },
          { id: 'auth:policy:mfa', name: '双因子编排', code: 'auth:policy:mfa', type: 'button' },
        ],
      },
      {
        id: 'auth:session',
        name: '会话与在线用户',
        code: 'auth:session',
        type: 'menu',
        domain: 'AUTH-04',
        children: [
          { id: 'auth:session:view', name: '查看在线用户', code: 'auth:session:view', type: 'button' },
          { id: 'auth:session:kick', name: '强制下线', code: 'auth:session:kick', type: 'button' },
        ],
      },
    ],
  },
  {
    id: 'crypto',
    name: '密码与数据安全',
    code: 'crypto',
    type: 'dir',
    children: [
      {
        id: 'crypto:hsm',
        name: '密码服务与设备',
        code: 'crypto:hsm',
        type: 'menu',
        domain: 'CRYPTO-02/03',
        children: [
          { id: 'crypto:hsm:view', name: '查看设备', code: 'crypto:hsm:view', type: 'button' },
          { id: 'crypto:hsm:switch', name: '切换服务模式', code: 'crypto:hsm:switch', type: 'button' },
        ],
      },
      {
        id: 'crypto:key',
        name: '密钥管理',
        code: 'crypto:key',
        type: 'menu',
        domain: 'CRYPTO-06/07',
        children: [
          { id: 'crypto:key:view', name: '查看密钥', code: 'crypto:key:view', type: 'button' },
          { id: 'crypto:key:create', name: '生成密钥', code: 'crypto:key:create', type: 'button' },
          { id: 'crypto:key:rotate', name: '轮换密钥', code: 'crypto:key:rotate', type: 'button' },
        ],
      },
      {
        id: 'data:export',
        name: '导出审批',
        code: 'data:export',
        type: 'menu',
        domain: 'DATA-05',
        children: [
          { id: 'data:export:apply', name: '提交导出申请', code: 'data:export:apply', type: 'button' },
          { id: 'data:export:approve', name: '审批导出申请', code: 'data:export:approve', type: 'button' },
        ],
      },
    ],
  },
  {
    id: 'audit',
    name: '审计与合规',
    code: 'audit',
    type: 'dir',
    children: [
      {
        id: 'audit:op',
        name: '操作审计',
        code: 'audit:op',
        type: 'menu',
        domain: 'AUDIT-01/02',
        children: [
          { id: 'audit:op:view', name: '查看审计列表', code: 'audit:op:view', type: 'button' },
          { id: 'audit:op:detail', name: '查看详情', code: 'audit:op:detail', type: 'button' },
          { id: 'audit:op:unmask', name: '查看明文（二次授权）', code: 'audit:op:unmask', type: 'button' },
          { id: 'audit:op:export', name: '导出审计', code: 'audit:op:export', type: 'button' },
          { id: 'audit:op:approve', name: '审批 / 二次授权', code: 'audit:op:approve', type: 'button' },
        ],
      },
      {
        id: 'audit:chain',
        name: '审计链校验',
        code: 'audit:chain',
        type: 'menu',
        domain: 'AUDIT-03',
        children: [
          { id: 'audit:chain:view', name: '查看链信息', code: 'audit:chain:view', type: 'button' },
          { id: 'audit:chain:verify', name: '执行校验', code: 'audit:chain:verify', type: 'button' },
        ],
      },
      {
        id: 'audit:retain',
        name: '留存与归档',
        code: 'audit:retain',
        type: 'menu',
        domain: 'AUDIT-05',
        children: [
          { id: 'audit:retain:view', name: '查看留存策略', code: 'audit:retain:view', type: 'button' },
          { id: 'audit:retain:config', name: '修改归档年限', code: 'audit:retain:config', type: 'button' },
        ],
      },
    ],
  },
  {
    id: 'sys',
    name: '系统设置',
    code: 'sys',
    type: 'dir',
    children: [
      {
        id: 'sys:param',
        name: '参数与字典',
        code: 'sys:param',
        type: 'menu',
        domain: 'SYS-03',
        children: [
          { id: 'sys:param:view', name: '查看参数', code: 'sys:param:view', type: 'button' },
          { id: 'sys:param:edit', name: '修改参数（记前后值）', code: 'sys:param:edit', type: 'button' },
        ],
      },
      {
        id: 'sys:io',
        name: '导入导出中心',
        code: 'sys:io',
        type: 'menu',
        domain: 'SYS-07',
        children: [
          { id: 'sys:io:view', name: '查看任务', code: 'sys:io:view', type: 'button' },
          { id: 'sys:io:download', name: '下载结果文件', code: 'sys:io:download', type: 'button' },
        ],
      },
      {
        id: 'ops:license',
        name: '许可与版本',
        code: 'ops:license',
        type: 'menu',
        domain: 'OPS-08',
        children: [
          { id: 'ops:license:view', name: '查看许可', code: 'ops:license:view', type: 'button' },
          { id: 'ops:license:update', name: '更新授权', code: 'ops:license:update', type: 'button' },
        ],
      },
    ],
  },
]

export const ALL_NODES: PermNode[] = (() => {
  const out: PermNode[] = []
  const walk = (nodes: PermNode[]) =>
    nodes.forEach((n) => {
      out.push(n)
      if (n.children) walk(n.children)
    })
  walk(PERM_TREE)
  return out
})()

export const LEAF_IDS: string[] = ALL_NODES.filter((n) => !n.children?.length).map((n) => n.id)

const byPrefix = (prefixes: string[], excludes: string[] = []) =>
  LEAF_IDS.filter((id) => prefixes.some((p) => id.startsWith(p)) && !excludes.some((p) => id.startsWith(p)))

const FIELDS_ALL_VISIBLE: Record<string, FieldScope> = Object.fromEntries(
  FIELD_DEFS.map((f) => [f.key, 'visible' as FieldScope]),
)
const FIELDS_MASKED: Record<string, FieldScope> = {
  name: 'visible',
  phone: 'masked',
  email: 'masked',
  idcard: 'hidden',
  salary: 'hidden',
  lastIp: 'masked',
}

export const ROLES_SEED: Role[] = [
  {
    id: 'R-00',
    name: '超级管理员',
    code: 'super_admin',
    description: '仅用于初始化与应急；初始化完成后强制降权，不参与日常授权与审计。',
    builtin: true,
    scope: 'all',
    members: 1,
    perms: LEAF_IDS,
    fields: FIELDS_ALL_VISIBLE,
    updatedAt: '2026-11-02 09:12',
  },
  {
    id: 'R-01',
    name: '系统管理员',
    code: 'sys_admin',
    description: '负责账号、组织、菜单与系统参数；不可查看审计明文、不可审批导出。',
    trio: 'sysadmin',
    scope: 'all',
    members: 3,
    perms: byPrefix(['ui:', 'sys:', 'authz:', 'auth:', 'ops:'], ['audit:']),
    fields: FIELDS_ALL_VISIBLE,
    updatedAt: '2026-12-14 17:40',
  },
  {
    id: 'R-02',
    name: '安全管理员',
    code: 'sec_admin',
    description: '负责安全策略、密码与数据安全；不承担审计审批职责。',
    trio: 'secadmin',
    scope: 'dept_sub',
    members: 2,
    perms: [
      ...byPrefix(['ui:', 'authz:', 'auth:', 'crypto:', 'data:', 'net:'], ['sys:user:disable', 'authz:role:grant']),
      'audit:op:view',
      'audit:op:detail',
      'audit:op:unmask',
      'audit:op:export',
      'audit:op:approve',
      'audit:chain:view',
    ],
    fields: { ...FIELDS_ALL_VISIBLE, phone: 'masked', email: 'masked', idcard: 'masked', salary: 'masked' },
    updatedAt: '2026-12-13 10:05',
  },
  {
    id: 'R-03',
    name: '审计员',
    code: 'auditor',
    description: '只读审计与合规证据；唯一可申请查看明文与审批敏感导出的角色，且不得拥有授权权限。',
    trio: 'auditor',
    scope: 'all',
    members: 2,
    perms: byPrefix(['ui:', 'audit:', 'comp:'], ['authz:role:grant', 'sys:user:disable']).concat([
      'sys:user:view',
      'authz:role:view',
      'sys:org:view',
      'data:export:approve',
    ]),
    fields: { ...FIELDS_MASKED, phone: 'masked' },
    updatedAt: '2026-12-15 09:30',
  },
  {
    id: 'R-04',
    name: '运维操作员',
    code: 'ops_operator',
    description: '负责部署、许可、导入导出任务；无权限配置能力。',
    scope: 'dept',
    members: 6,
    inherits: 'R-07',
    perms: byPrefix(['ui:', 'sys:io:', 'ops:', 'crypto:hsm:view', 'audit:op:view']),
    fields: { ...FIELDS_MASKED },
    updatedAt: '2026-12-10 14:22',
  },
  {
    id: 'R-05',
    name: '密码研发工程师',
    code: 'crypto_dev',
    description: '密码服务与密钥的只读 + 轮换申请人；字段级权限受限。',
    scope: 'dept',
    members: 9,
    inherits: 'R-07',
    perms: byPrefix(['ui:', 'crypto:key:view', 'crypto:hsm:view', 'data:export:apply', 'sys:user:view']),
    fields: { ...FIELDS_MASKED },
    updatedAt: '2026-12-09 11:03',
  },
  {
    id: 'R-06',
    name: '部门主管',
    code: 'dept_manager',
    description: '按部门数据范围查看本部门人员与审计摘要。',
    scope: 'dept_sub',
    members: 7,
    inherits: 'R-07',
    perms: byPrefix(['ui:', 'sys:org:view', 'sys:user:view', 'audit:op:view', 'audit:op:detail']),
    fields: { ...FIELDS_ALL_VISIBLE, idcard: 'masked', salary: 'hidden' },
    updatedAt: '2026-12-08 16:18',
  },
  {
    id: 'R-07',
    name: '只读访客',
    code: 'viewer',
    description: '登录后仅可见工作台与授权范围内的只读页面。',
    scope: 'self',
    members: 12,
    perms: ['ui:wb:view', 'sys:user:view'],
    fields: { ...FIELDS_MASKED },
    updatedAt: '2026-12-06 09:44',
  },
]

export function descendantsOf(node: PermNode): string[] {
  if (!node.children?.length) return [node.id]
  return node.children.flatMap(descendantsOf)
}

export function nodeById(id: string): PermNode | undefined {
  return ALL_NODES.find((n) => n.id === id)
}

export function effectivePerms(role: Role, roles: Role[]): string[] {
  const set = new Set(role.perms)
  if (role.inherits) {
    const parent = roles.find((r) => r.id === role.inherits)
    if (parent) parent.perms.forEach((p) => set.add(p))
  }
  return [...set]
}

export function scopeLabel(scope: DataScope): string {
  return DATA_SCOPES.find((s) => s.value === scope)?.label ?? scope
}

/** 三员分立定义（AUTHZ-04） */
export const TRIO_DEFS = [
  {
    roleId: 'R-01',
    key: 'sysadmin',
    name: '系统管理员',
    duty: '账号、组织、菜单、系统参数与许可',
    holds: ['sys:user:*', 'sys:org:*', 'authz:menu:*', 'sys:param:edit'],
    denied: ['audit:op:unmask', 'audit:op:approve', 'audit:chain:verify'],
  },
  {
    roleId: 'R-02',
    key: 'secadmin',
    name: '安全管理员',
    duty: '认证策略、密码与数据安全、三员配置',
    holds: ['auth:policy:*', 'crypto:*', 'data:*', 'authz:sod:config', 'audit:op:approve'],
    denied: ['authz:role:grant', 'audit:retain:config', 'sys:param:edit'],
  },
  {
    roleId: 'R-03',
    key: 'auditor',
    name: '审计员',
    duty: '审计查看、明文二次授权、敏感导出审批',
    holds: ['audit:op:*', 'audit:chain:*', 'data:export:approve'],
    denied: ['authz:role:grant', 'sys:user:disable', 'sys:param:edit'],
  },
] as const

export const SOD_PAIRS = [
  { a: 'R-01', b: 'R-02', reason: '系统管理员与安全管理员互斥：避免同一人既建账号又定策略' },
  { a: 'R-01', b: 'R-03', reason: '系统管理员与审计员互斥：避免授权者同时掌握审计审批' },
  { a: 'R-02', b: 'R-03', reason: '安全管理员与审计员互斥：避免策略制定者审批自身操作' },
]

export function detectRoleConflicts(roleIds: string[]): string[] {
  const out: string[] = []
  for (const p of SOD_PAIRS) {
    if (roleIds.includes(p.a) && roleIds.includes(p.b)) out.push(p.reason)
  }
  return out
}

/** 角色级职责冲突（权限码层面），用于三员页的矩阵 */
export function detectDutyViolations(role: Role): string[] {
  const out: string[] = []
  const has = (code: string) => role.perms.includes(code)
  if (role.trio === 'auditor' && has('authz:role:grant')) out.push('审计员持有授权权限（authz:role:grant）')
  if (role.trio === 'sysadmin' && (has('audit:op:approve') || has('audit:op:unmask')))
    out.push('系统管理员持有审计明文 / 审批权限')
  if (role.trio === 'secadmin' && has('authz:role:grant')) out.push('安全管理员持有授权权限')
  return out
}
