export type Priority = 'P0' | 'P1' | 'P2'

export type MenuItem = {
  id: string
  label: string
  /** PRD V4.3 §3.2 功能域 / 条目 */
  domain: string
  priority: Priority
  page?: string
  /** R1 是否已交付 */
  enabled: boolean
  /** 未交付时的轮次 */
  round?: string
  /** R1 验证样例页（正式交互在 R2） */
  sample?: boolean
}

export type MenuGroup = {
  id: string
  label: string
  items: MenuItem[]
}

/**
 * 菜单树 v1.0（计划 2.2），5 个 L1 + 功能域编码。
 * R1 只交付 UI 域框架页与 AUTH-01 登录；其余按轮次占位。
 */
export const MENU: MenuGroup[] = [
  {
    id: 'home',
    label: '工作台',
    items: [
      { id: 'workbench', label: '概览', domain: 'UI-04', priority: 'P0', page: '/workbench', enabled: true },
      { id: 'todo', label: '我的待办', domain: 'SYS-04', priority: 'P2', enabled: false, round: 'R4' },
    ],
  },
  {
    id: 'identity',
    label: '身份与权限',
    items: [
      { id: 'org', label: '组织架构', domain: 'SYS-01', priority: 'P0', page: '/org', enabled: true, round: 'R2' },
      { id: 'users', label: '用户管理', domain: 'SYS-02', priority: 'P0', page: '/users', enabled: true, round: 'R2', sample: true },
      { id: 'roles', label: '角色管理', domain: 'AUTHZ-01', priority: 'P0', page: '/roles', enabled: true, round: 'R2' },
      { id: 'menus', label: '菜单与权限点', domain: 'AUTHZ-01', priority: 'P0', page: '/menus', enabled: true, round: 'R2' },
      { id: 'sod', label: '三员分立', domain: 'AUTHZ-04', priority: 'P0', page: '/sod', enabled: true, round: 'R2' },
      { id: 'authn', label: '认证策略', domain: 'AUTH-02/03', priority: 'P1', page: '/authn', enabled: true, round: 'R4' },
      { id: 'session', label: '会话与在线用户', domain: 'AUTH-04', priority: 'P1', page: '/session', enabled: true, round: 'R4' },
      { id: 'is', label: '身份安全（22 项）', domain: 'IS', priority: 'P1', page: '/is', enabled: true, round: 'R4' },
    ],
  },
  {
    id: 'crypto',
    label: '密码与数据安全',
    items: [
      { id: 'hsm', label: '密码服务与设备', domain: 'CRYPTO-02/03', priority: 'P0', page: '/hsm', enabled: true, round: 'R4' },
      { id: 'keys', label: '密钥管理', domain: 'CRYPTO-06/07', priority: 'P1', page: '/keys', enabled: true, round: 'R4' },
      { id: 'certs', label: '证书管理', domain: 'CRYPTO-05', priority: 'P1', page: '/certs', enabled: true, round: 'R4' },
      { id: 'net', label: '传输与接入', domain: 'NET-01/02/04', priority: 'P1', page: '/net', enabled: true, round: 'R4' },
      { id: 'enc', label: '字段加密与盲索引', domain: 'DATA-01/02', priority: 'P1', page: '/enc', enabled: true, round: 'R4' },
      { id: 'mask', label: '脱敏规则', domain: 'DATA-04', priority: 'P1', page: '/mask', enabled: true, round: 'R4' },
      { id: 'export', label: '导出审批', domain: 'DATA-05', priority: 'P0', page: '/export', enabled: true, round: 'R4' },
    ],
  },
  {
    id: 'audit',
    label: '审计与合规',
    items: [
      { id: 'oplog', label: '操作审计', domain: 'AUDIT-01/02', priority: 'P0', page: '/audit', enabled: true, round: 'R2' },
      { id: 'authlog', label: '认证日志', domain: 'AUTH-08', priority: 'P0', page: '/audit/auth', enabled: true, round: 'R2' },
      { id: 'chain', label: '审计链校验', domain: 'AUDIT-03', priority: 'P1', page: '/chain', enabled: true, round: 'R4' },
      { id: 'retain', label: '留存与归档', domain: 'AUDIT-05', priority: 'P1', page: '/retain', enabled: true, round: 'R4' },
      { id: 'comp', label: '合规基线自检', domain: 'COMP-01', priority: 'P1', page: '/comp', enabled: true, round: 'R4' },
      { id: 'evidence', label: '证据与指标映射', domain: 'COMP-02/03/04', priority: 'P2', enabled: false, round: 'R4' },
    ],
  },
  {
    id: 'settings',
    label: '系统设置',
    items: [
      { id: 'params', label: '参数与字典', domain: 'SYS-03', priority: 'P1', page: '/params', enabled: true, round: 'R4' },
      { id: 'io', label: '导入导出中心', domain: 'SYS-07', priority: 'P1', page: '/io', enabled: true, round: 'R4' },
      { id: 'notice', label: '通知与公告', domain: 'SYS-04', priority: 'P2', page: '/notice', enabled: true, round: 'R4' },
      { id: 'files', label: '文件与附件', domain: 'SYS-05', priority: 'P2', page: '/files', enabled: true, round: 'R4' },
      { id: 'jobs', label: '定时任务', domain: 'SYS-06', priority: 'P2', page: '/jobs', enabled: true, round: 'R4' },
      { id: 'license', label: '许可与版本', domain: 'OPS-08', priority: 'P1', page: '/license', enabled: true, round: 'R4' },
      { id: 'about', label: '关于系统', domain: 'DB / PLUG', priority: 'P2', page: '/about', enabled: true, round: 'R4' },
    ],
  },
]

export const ALL_ITEMS: MenuItem[] = MENU.flatMap((g) => g.items)

export function findItemByPage(page: string): { group: MenuGroup; item: MenuItem } | undefined {
  for (const group of MENU) {
    const item = group.items.find((it) => it.page === page)
    if (item) return { group, item }
  }
  return undefined
}

export function findItemById(id: string): { group: MenuGroup; item: MenuItem } | undefined {
  for (const group of MENU) {
    const item = group.items.find((it) => it.id === id)
    if (item) return { group, item }
  }
  return undefined
}

/** 框架页（UI 域，不在业务导航里） */
export const FRAME_PAGES = [
  { id: 'framework', label: '框架与组件', page: '/ui/framework', domain: 'UI-01/UI-04' },
  { id: 'compare', label: '四布局对照', page: '/compare', domain: 'UI-02' },
]
