import type { FieldScope } from './rbac'
import { getSession } from './session'

export type UserStatus = '正常' | '锁定' | '停用' | '待激活'

export type MockUser = {
  id: string
  account: string
  name: string
  org: string
  roleIds: string[]
  status: UserStatus
  phone: string
  email: string
  idcard: string
  salary: string
  lastIp: string
  lastLogin: string
  createdAt: string
  position: string
}

export type Org = {
  id: string
  name: string
  parent: string | null
  code: string
  leader: string
  headcount: number
  depth: number
}

export const ORGS: Org[] = [
  { id: 'hq', name: '总部', parent: null, code: 'HQ', leader: '陈立群', headcount: 128, depth: 0 },
  { id: 'tech', name: '技术中心', parent: 'hq', code: 'HQ-TECH', leader: '张明远', headcount: 64, depth: 1 },
  { id: 'crypto', name: '密码研发部', parent: 'tech', code: 'HQ-TECH-CRYPTO', leader: '李汶静', headcount: 26, depth: 2 },
  { id: 'platform', name: '平台架构部', parent: 'tech', code: 'HQ-TECH-PLAT', leader: '王斯羽', headcount: 22, depth: 2 },
  { id: 'secops', name: '安全运营部', parent: 'hq', code: 'HQ-SECOPS', leader: '赵一鸣', headcount: 18, depth: 1 },
  { id: 'admin', name: '综合管理部', parent: 'hq', code: 'HQ-ADMIN', leader: '孙可欣', headcount: 14, depth: 1 },
]

export const ORG_KEYS = ORGS.filter((o) => o.depth > 0).map((o) => o.id)

export const ORG_DESCENDANTS: Record<string, string[]> = {
  hq: ['tech', 'crypto', 'platform', 'secops', 'admin'],
  tech: ['tech', 'crypto', 'platform'],
  crypto: ['crypto'],
  platform: ['platform'],
  secops: ['secops'],
  admin: ['admin'],
}

export function orgPath(id: string): string {
  const names: string[] = []
  let cur = ORGS.find((o) => o.id === id)
  while (cur) {
    names.unshift(cur.name)
    cur = cur.parent ? ORGS.find((o) => o.id === cur!.parent) : undefined
  }
  return names.join(' / ')
}

const NAMES = [
  '张明远', '李汶静', '王斯羽', '陈立群', '刘思远', '赵一鸣', '孙可欣', '周佐成',
  '吴敏哲', '郑雨桐', '冯启帆', '陈嘉禾', '褚天成', '卫欣然', '蒋文博', '沈白露',
  '韩致远', '杨宜宁', '朱启月', '秦朗', '许亦辰', '何书宁', '吕止渊', '施雨眠',
  '张未晞', '孔令仪', '曹景行', '严秋冬',
]

const ORG_CYCLE = ['crypto', 'platform', 'secops', 'admin', 'tech', 'crypto', 'platform', 'secops']

const ROLE_CYCLE: string[][] = [
  ['R-00'],
  ['R-03'],
  ['R-04'],
  ['R-05'],
  ['R-06'],
  ['R-07'],
  ['R-01', 'R-03'],
  ['R-02', 'R-03'],
  ['R-04', 'R-05'],
  ['R-06', 'R-07'],
]

const STATUS_CYCLE: UserStatus[] = ['正常', '正常', '正常', '锁定', '正常', '停用', '待激活', '正常']

const POSITIONS = ['部门负责人', '高级工程师', '工程师', '安全运营', '行政专员', '审计专员']

export const USERS_SEED: MockUser[] = NAMES.map((name, i) => {
  const org = ORG_CYCLE[i % ORG_CYCLE.length]
  const roleIds = ROLE_CYCLE[i % ROLE_CYCLE.length]
  const status = STATUS_CYCLE[i % STATUS_CYCLE.length]
  const phone = `138${String(10000000 + i * 137).slice(0, 8)}`
  return {
    id: `U-10${String(201 + i)}`,
    account: i === 0 ? 'admin' : i === 2 ? 'auditor' : i === 4 ? 'secadmin' : `user${String(101 + i)}`,
    name,
    org,
    roleIds,
    status,
    phone,
    email: `user${String(101 + i)}@corp.example.cn`,
    idcard: `3301${String(19900101 + i * 37)}${String(1000 + i)}`.slice(0, 18),
    salary: `${15 + (i % 6)} 级`,
    lastIp: `10.20.${3 + (i % 5)}.${20 + i}`,
    lastLogin:
      i % 5 === 0
        ? '—'
        : `2026-12-${String(15 - (i % 12)).padStart(2, '0')} ${String(8 + (i % 9)).padStart(2, '0')}:2${i % 9}`,
    createdAt: `2026-0${(i % 8) + 1}-1${i % 9}`,
    position: POSITIONS[i % POSITIONS.length],
  }
})

export const TOTAL_USERS = USERS_SEED.length

/** 当前登录用户：按登录账号映射到三员之一，用于数据范围、字段级权限与审计主体 */
export function getCurrentUser() {
  const isAuditor = getSession()?.role === '审计员'
  if (isAuditor)
    return {
      account: 'auditor',
      name: '赵一鸣',
      roleId: 'R-03',
      roleName: '审计员',
      org: 'secops',
      fields: {
        name: 'visible',
        phone: 'masked',
        email: 'masked',
        idcard: 'hidden',
        salary: 'hidden',
        lastIp: 'masked',
      } as Record<string, FieldScope>,
    }
  return {
    account: 'secadmin',
    name: '王斯羽',
    roleId: 'R-02',
    roleName: '安全管理员',
    org: 'tech',
    fields: {
      name: 'visible',
      phone: 'masked',
      email: 'masked',
      idcard: 'masked',
      salary: 'masked',
      lastIp: 'masked',
    } as Record<string, FieldScope>,
  }
}

export function roleNameOf(roleIds: string[], roles: { id: string; name: string }[]): string[] {
  return roleIds.map((id) => roles.find((r) => r.id === id)?.name ?? id)
}
