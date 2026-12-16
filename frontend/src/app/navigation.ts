import {
  Activity,
  Archive,
  BadgeCheck,
  Bell,
  BookOpen,
  BriefcaseBusiness,
  Building2,
  ClipboardCheck,
  Cpu,
  Database,
  Droplets,
  EyeOff,
  FileBadge2,
  Files,
  Fingerprint,
  KeyRound,
  LayoutDashboard,
  LayoutPanelLeft,
  ListChecks,
  ListTree,
  Lock,
  MonitorSmartphone,
  Palette,
  Rocket,
  ScrollText,
  Settings2,
  ShieldCheck,
  Table2,
  UserX,
  Users,
  type LucideIcon,
} from 'lucide-react'

export type NavItem = {
  path: string
  label: string
  icon: LucideIcon
  permission?: string | string[]
  /** 与 PRD 需求编号对应，便于评审与权限核对 */
  domain?: string
}

export type NavGroup = {
  id: string
  label: string
  icon: LucideIcon
  items: NavItem[]
}

/**
 * 构建期菜单注册（PLUG-01 / UI-05）：路由、菜单、权限码同源声明。
 * 路径与后端 seed 菜单保持一致，运行期按权限装配，不做远程模块加载。
 */
export const NAV_GROUPS: NavGroup[] = [
  {
    id: 'home',
    label: '工作台',
    icon: LayoutDashboard,
    items: [{ path: '/dashboard', label: '概览', icon: Activity, domain: 'UI-04' }],
  },
  {
    id: 'identity',
    label: '身份与权限',
    icon: ShieldCheck,
    items: [
      {
        path: '/system/users',
        label: '用户管理',
        icon: Users,
        permission: 'system:user:list',
        domain: 'SYS-02',
      },
      {
        path: '/system/roles',
        label: '角色管理',
        icon: ShieldCheck,
        permission: 'system:role:list',
        domain: 'AUTHZ-01',
      },
      {
        path: '/system/menus',
        label: '菜单与权限',
        icon: ListTree,
        permission: 'system:menu:list',
        domain: 'AUTHZ-01',
      },
      {
        path: '/system/departments',
        label: '组织架构',
        icon: Building2,
        permission: 'system:dept:list',
        domain: 'SYS-01',
      },
      {
        path: '/system/positions',
        label: '岗位管理',
        icon: BriefcaseBusiness,
        permission: 'system:position:list',
        domain: 'SYS-01',
      },
      {
        path: '/system/sessions',
        label: '会话与在线用户',
        icon: MonitorSmartphone,
        permission: 'system:session:list',
        domain: 'AUTH-04',
      },
      {
        path: '/system/mfa-policies',
        label: '认证策略',
        icon: Fingerprint,
        permission: 'auth:totp:policy',
        domain: 'AUTH-03',
      },
      {
        path: '/system/data-scope',
        label: '数据权限',
        icon: Table2,
        permission: 'authz:scope:view',
        domain: 'AUTHZ-02',
      },
      {
        path: '/security/watermark',
        label: '水印策略',
        icon: Droplets,
        permission: 'data:watermark:view',
        domain: 'UI-07 / DATA-05',
      },
      {
        path: '/system/account-governance',
        label: '账户治理',
        icon: UserX,
        permission: 'account:governance:view',
        domain: 'AUTHZ-06',
      },
    ],
  },
  {
    id: 'crypto',
    label: '密码服务',
    icon: KeyRound,
    items: [
      {
        path: '/crypto/devices',
        label: '密码设备',
        icon: Cpu,
        permission: 'crypto:device:view',
        domain: 'CRYPTO-03',
      },
      {
        path: '/crypto/certificates',
        label: '证书管理',
        icon: FileBadge2,
        permission: 'crypto:cert:list',
        domain: 'CRYPTO-05',
      },
      {
        path: '/crypto/keys',
        label: '密钥生命周期',
        icon: KeyRound,
        permission: 'crypto:key:list',
        domain: 'CRYPTO-06/07',
      },
      {
        path: '/crypto/alerts',
        label: '密码告警',
        icon: Bell,
        permission: 'crypto:alert:view',
        domain: 'CRYPTO-08',
      },
    ],
  },
  {
    id: 'data',
    label: '数据安全',
    icon: Database,
    items: [
      {
        path: '/data/fields',
        label: '加密字段',
        icon: Lock,
        permission: 'data:field:view',
        domain: 'DATA-01/02',
      },
      {
        path: '/data/masking',
        label: '脱敏规则',
        icon: EyeOff,
        permission: 'data:masking:view',
        domain: 'DATA-04',
      },
    ],
  },
  {
    id: 'audit',
    label: '审计与合规',
    icon: ScrollText,
    items: [
      {
        path: '/audit/events',
        label: '审计检索',
        icon: ScrollText,
        permission: 'audit:event:list',
        domain: 'AUDIT-01',
      },
      {
        path: '/audit/verify',
        label: '链完整性校验',
        icon: BadgeCheck,
        permission: 'audit:verify',
        domain: 'AUDIT-03',
      },
      {
        path: '/audit/archives',
        label: '留存与归档',
        icon: Archive,
        permission: 'audit:archive:list',
        domain: 'AUDIT-05',
      },
    ],
  },
  {
    id: 'compliance',
    label: '合规自检',
    icon: ClipboardCheck,
    items: [
      {
        path: '/compliance/baseline',
        label: '基线自检',
        icon: ClipboardCheck,
        permission: 'compliance:assessment:view',
        domain: 'COMP-01/02/03/04',
      },
    ],
  },
  {
    id: 'settings',
    label: '系统设置',
    icon: Settings2,
    items: [
      {
        path: '/system/config',
        label: '安全基线',
        icon: Settings2,
        permission: 'system:config:read',
        domain: 'AUTH-02/04',
      },
      {
        path: '/system/database',
        label: '数据库与方言',
        icon: Database,
        permission: 'system:database:view',
        domain: 'DB-01/02/03',
      },
      {
        path: '/system/license',
        label: '许可与版本',
        icon: FileBadge2,
        permission: 'system:license:read',
        domain: 'OPS-08',
      },
      {
        path: '/system/dictionary',
        label: '字典管理',
        icon: BookOpen,
        permission: 'system:dict:view',
        domain: 'SYS-03',
      },
      {
        path: '/system/files',
        label: '文件管理',
        icon: Files,
        permission: 'system:file:view',
        domain: 'SYS-05',
      },
      {
        path: '/system/import-export',
        label: '导入导出',
        icon: ListChecks,
        permission: ['system:import:view', 'system:import:create', 'export:request:view'],
        domain: 'SYS-07 / DATA-05',
      },
      {
        path: '/system/layout',
        label: '布局下发',
        icon: LayoutPanelLeft,
        permission: 'system:layout:view',
        domain: 'P-09',
      },
      {
        path: '/system/branding',
        label: '品牌信息',
        icon: Palette,
        domain: 'P-08',
      },
      {
        path: '/system/business-init',
        label: '业务初始化',
        icon: Rocket,
        permission: 'system:business-init:view',
        domain: 'OPS-03',
      },
    ],
  },
]

export const PROFILE_ITEM: NavItem = {
  path: '/profile',
  label: '个人中心',
  icon: KeyRound,
  domain: 'SYS-02',
}

export const ALL_NAV_ITEMS = NAV_GROUPS.flatMap((group) => group.items)

export function findNavItem(path: string) {
  const exact = ALL_NAV_ITEMS.find((item) => item.path === path)
  if (exact) return exact
  if (path.startsWith('/system/roles/')) {
    return ALL_NAV_ITEMS.find((item) => item.path === '/system/roles')
  }
  if (path === '/profile') return PROFILE_ITEM
  return undefined
}

/** 已注册路由（含个人中心与角色详情），用于清理失效的持久化页签 */
export function isKnownPath(path: string) {
  if (path === '/profile' || path === '/dashboard') return true
  if (path.startsWith('/system/roles/')) return true
  return ALL_NAV_ITEMS.some((item) => item.path === path)
}

export function findNavGroup(path: string) {
  for (const group of NAV_GROUPS) {
    for (const item of group.items) {
      if (path === item.path || (item.path !== '/dashboard' && path.startsWith(`${item.path}/`))) {
        return { group, item }
      }
    }
  }
  if (path === '/profile') {
    return {
      group: { id: 'profile', label: '账号', icon: KeyRound, items: [PROFILE_ITEM] },
      item: PROFILE_ITEM,
    }
  }
  return undefined
}

export function visibleNavGroups(permissions: string[]) {
  return NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => {
      if (!item.permission) return true
      const required = Array.isArray(item.permission) ? item.permission : [item.permission]
      return required.some((code) => permissions.includes(code))
    }),
  })).filter((group) => group.items.length > 0)
}
