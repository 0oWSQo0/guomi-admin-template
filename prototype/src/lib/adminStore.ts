import { useMemo } from 'react'
import { createLocalStore, useStore } from './store'
import { MENU, type MenuGroup } from './menu'
import { ROLES_SEED, type Role } from './rbac'
import { USERS_SEED, getCurrentUser, type MockUser } from './mock'

/* ------------------------------- 审计 ------------------------------- */

export type AuditType = '认证' | '授权' | '配置' | '导出' | '密钥' | '账号' | '审计自身'
export type AuditResult = '成功' | '失败' | '拒绝' | '待审批'
export type Risk = '低' | '中' | '高'

export type AuditDetail = {
  summary?: string
  before?: Record<string, string>
  after?: Record<string, string>
  /** 默认脱敏的字段 key，需二次授权后查看明文 */
  sensitive?: string[]
  steps?: { at: string; text: string; ok: boolean }[]
  approval?: string
  chain: { seq: number; hash: string; prev: string }
}

export type AuditEvent = {
  /** 1 事件 ID */
  id: string
  /** 2 时间 */
  time: string
  /** 3 主体 */
  actor: string
  /** 4 角色 */
  actorRole: string
  /** 5 客体 */
  target: string
  /** 6 类型 */
  type: AuditType
  /** 7 结果 */
  result: AuditResult
  /** 8 IP */
  ip: string
  /** 9 UA */
  ua: string
  /** 10 TraceId */
  traceId: string
  /** 11 风险等级 */
  risk: Risk
  /** 事件摘要（详情页展示，不计入 11 字段） */
  action: string
  detail?: AuditDetail
}

const UA_CHROME = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/131.0.0.0 Safari/537.36'

type RawAudit = Omit<AuditEvent, 'detail'> & { detail?: Omit<AuditDetail, 'chain'> }

const RAW: RawAudit[] = [
  {
    id: 'EV-20261215-0031',
    time: '2026-12-15 14:32:08',
    actor: '张明远',
    actorRole: '系统管理员',
    target: '角色：安全管理员',
    type: '授权',
    result: '成功',
    ip: '10.20.3.21',
    ua: UA_CHROME,
    traceId: 'TRC-9f3a1c7e2b',
    risk: '高',
    action: '更新角色权限',
    detail: {
      summary: '为「安全管理员」新增菜单排序与导出审批申请权限，撤销用户停用权限。',
      before: { 权限数: '26 项', '含 authz:menu:sort': '否', '含 sys:user:disable': '是' },
      after: { 权限数: '27 项', '含 authz:menu:sort': '是', '含 sys:user:disable': '否' },
      steps: [
        { at: '14:32:08.120', text: '提交变更（角色 R-02）', ok: true },
        { at: '14:32:08.204', text: '三员分立校验通过（授权 + 审计未同体）', ok: true },
        { at: '14:32:08.311', text: '写入审计并落链（seq 31）', ok: true },
        { at: '14:32:08.402', text: '当前会话菜单刷新；其他会话下次请求生效（T-04）', ok: true },
      ],
    },
  },
  {
    id: 'EV-20261215-0030',
    time: '2026-12-15 14:20:51',
    actor: '赵一鸣',
    actorRole: '审计员',
    target: '审计日志 2026-12-01 ~ 12-15',
    type: '导出',
    result: '待审批',
    ip: '10.20.2.14',
    ua: UA_CHROME,
    traceId: 'TRC-1c88de40aa',
    risk: '高',
    action: '申请导出审计日志（含敏感字段）',
    detail: {
      summary: '导出范围为 4,218 条，含主体 IP 与用户手机号；需安全管理员复核后生成带水印文件。',
      before: { 审批状态: '无', 导出文件: '未生成' },
      after: { 审批状态: '待审批', 导出文件: '待审批后生成' },
      sensitive: ['导出清单中的手机号', '登录 IP'],
      approval: '等待安全管理员复核（双人复核：申请人不得审批本人导出）',
      steps: [
        { at: '14:20:51.030', text: '提交导出申请 EX-20261215-0031', ok: true },
        { at: '14:20:51.096', text: '敏感字段识别：手机号、登录 IP', ok: true },
        { at: '14:20:51.140', text: '审计落链并通知审批人', ok: true },
      ],
    },
  },
  {
    id: 'EV-20261215-0029',
    time: '2026-12-15 13:58:02',
    actor: '赵一鸣',
    actorRole: '审计员',
    target: '用户 U-10231',
    type: '审计自身',
    result: '成功',
    ip: '10.20.2.14',
    ua: UA_CHROME,
    traceId: 'TRC-77b2f0c915',
    risk: '高',
    action: '查看明文手机号（二次授权）',
    detail: {
      summary: '审计详情默认脱敏；本次通过二次授权查看明文，授权事由「测评取证」。',
      before: { 手机号: '138****2210' },
      after: { 手机号: '13810442210' },
      sensitive: ['手机号'],
      approval: '二次授权：口令复核通过 · 有效期 5 分钟',
      steps: [
        { at: '13:57:41.221', text: '点击「查看明文」', ok: true },
        { at: '13:57:52.008', text: '二次授权校验（审计权限 + 口令 + 事由）', ok: true },
        { at: '13:58:02.004', text: '明文展示并记录审计（本条）', ok: true },
      ],
    },
  },
  {
    id: 'EV-20261215-0028',
    time: '2026-12-15 13:41:19',
    actor: 'unknown',
    actorRole: '未认证',
    target: 'IP 10.20.3.8',
    type: '认证',
    result: '失败',
    ip: '10.20.3.8',
    ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0.0.0',
    traceId: 'TRC-4a0d9e1f32',
    risk: '中',
    action: '登录失败（口令错误，第 2 次）',
    detail: {
      summary: '账号 user127 口令错误；未达连续 3 次阈值，暂不触发验证码。',
      steps: [
        { at: '13:41:19.010', text: '口令校验失败', ok: false },
        { at: '13:41:19.052', text: '失败计数 2 / 3（§6.1.1 已定值）', ok: true },
      ],
    },
  },
  {
    id: 'EV-20261215-0027',
    time: '2026-12-15 12:07:44',
    actor: '张明远',
    actorRole: '系统管理员',
    target: '参数：会话空闲超时',
    type: '配置',
    result: '成功',
    ip: '10.20.3.21',
    ua: UA_CHROME,
    traceId: 'TRC-2f6b8c0d41',
    risk: '高',
    action: '修改安全基线参数',
    detail: {
      summary: '会话空闲超时由 30 分钟收紧为 15 分钟；需二次确认并记录前后值。',
      before: { 空闲超时: '30 分钟', 绝对上限: '8 小时' },
      after: { 空闲超时: '15 分钟', 绝对上限: '8 小时' },
      steps: [
        { at: '12:07:12.200', text: '二次确认弹层（影响全部在线会话）', ok: true },
        { at: '12:07:44.018', text: '保存并下发策略', ok: true },
        { at: '12:07:44.061', text: '审计落链', ok: true },
      ],
    },
  },
  {
    id: 'EV-20261215-0026',
    time: '2026-12-15 11:52:10',
    actor: '李汶静',
    actorRole: '密码研发工程师',
    target: '密钥 MK-CRYPTO-02',
    type: '密钥',
    result: '成功',
    ip: '10.20.4.33',
    ua: UA_CHROME,
    traceId: 'TRC-88ce10a4b7',
    risk: '中',
    action: '申请密钥轮换（待安全管理员复核）',
    detail: {
      summary: '任何界面不可见密钥明文；本次仅提交轮换申请。',
      before: { 密钥版本: 'v3', 状态: '启用' },
      after: { 密钥版本: 'v3（待轮换）', 状态: '轮换审批中' },
      sensitive: ['密钥材料（不可见）'],
    },
  },
  {
    id: 'EV-20261215-0025',
    time: '2026-12-15 11:20:33',
    actor: '孙可欣',
    actorRole: '部门主管',
    target: '用户 U-10225',
    type: '账号',
    result: '成功',
    ip: '10.20.5.12',
    ua: UA_CHROME,
    traceId: 'TRC-5d0a72f1c8',
    risk: '中',
    action: '停用用户',
    detail: {
      summary: '离职停用；该用户当前无在线会话。',
      before: { 状态: '正常', 角色: '只读访客' },
      after: { 状态: '停用', 角色: '只读访客' },
    },
  },
  {
    id: 'EV-20261215-0024',
    time: '2026-12-15 10:48:02',
    actor: '张明远',
    actorRole: '系统管理员',
    target: '菜单：角色管理',
    type: '授权',
    result: '成功',
    ip: '10.20.3.21',
    ua: UA_CHROME,
    traceId: 'TRC-a1f3b99d20',
    risk: '中',
    action: '菜单排序调整（上移）',
    detail: {
      summary: '「角色管理」由第 4 位调整为第 3 位（排序字段 + 上移，不做拖拽）。',
      before: { 排序: '4' },
      after: { 排序: '3' },
    },
  },
  {
    id: 'EV-20261215-0023',
    time: '2026-12-15 10:12:55',
    actor: '王斯羽',
    actorRole: '安全管理员',
    target: '角色：审计员',
    type: '授权',
    result: '拒绝',
    ip: '10.20.3.22',
    ua: UA_CHROME,
    traceId: 'TRC-31aa0f7c56',
    risk: '高',
    action: '尝试为审计员授予 authz:role:grant（被三员分立拦截）',
    detail: {
      summary: '系统拒绝：审计员不得持有授权权限，避免「授权 + 审计」同体。',
      before: { 'authz:role:grant': '否' },
      after: { 'authz:role:grant': '否（拒绝变更）' },
      steps: [
        { at: '10:12:55.010', text: '提交变更', ok: true },
        { at: '10:12:55.042', text: '三员分立校验失败：审计员 + 授权', ok: false },
        { at: '10:12:55.050', text: '变更回滚并记录拒绝事件', ok: true },
      ],
    },
  },
  {
    id: 'EV-20261215-0022',
    time: '2026-12-15 09:30:41',
    actor: '赵一鸣',
    actorRole: '审计员',
    target: '审计链（近 24 小时）',
    type: '审计自身',
    result: '成功',
    ip: '10.20.2.14',
    ua: UA_CHROME,
    traceId: 'TRC-0be4d1a9f3',
    risk: '低',
    action: '执行审计链校验',
    detail: {
      summary: 'SM3 链式哈希逐条比对 + SM2 批次签名验签，全部通过。',
      steps: [
        { at: '09:30:41.020', text: '抽检 1,024 条，哈希连续', ok: true },
        { at: '09:30:41.180', text: '批次签名验签通过', ok: true },
      ],
    },
  },
  {
    id: 'EV-20261214-0021',
    time: '2026-12-14 18:22:09',
    actor: '张明远',
    actorRole: '系统管理员',
    target: '用户 U-10204',
    type: '账号',
    result: '成功',
    ip: '10.20.3.21',
    ua: UA_CHROME,
    traceId: 'TRC-c7e2a4018d',
    risk: '中',
    action: '重置口令（临时口令 + 强制改密）',
    detail: {
      summary: '生成一次性临时口令，首次登录强制改密。',
      before: { 口令状态: '已设置', 强制改密: '否' },
      after: { 口令状态: '临时口令', 强制改密: '是' },
      sensitive: ['临时口令'],
    },
  },
  {
    id: 'EV-20261214-0017',
    time: '2026-12-14 17:40:12',
    actor: '张明远',
    actorRole: '系统管理员',
    target: '角色：系统管理员',
    type: '授权',
    result: '成功',
    ip: '10.20.3.21',
    ua: UA_CHROME,
    traceId: 'TRC-6f0b2e88a1',
    risk: '高',
    action: '更新角色权限',
    detail: {
      summary: '新增「调整排序」权限；不涉及审计权限。',
      before: { 权限数: '31 项' },
      after: { 权限数: '32 项' },
    },
  },
  {
    id: 'EV-20261214-0016',
    time: '2026-12-14 16:05:38',
    actor: '王斯羽',
    actorRole: '安全管理员',
    target: '参数：口令最小长度',
    type: '配置',
    result: '成功',
    ip: '10.20.3.22',
    ua: UA_CHROME,
    traceId: 'TRC-9d31c4f702',
    risk: '中',
    action: '修改口令策略',
    detail: {
      before: { 最小长度: '8' },
      after: { 最小长度: '10' },
    },
  },
  {
    id: 'EV-20261214-0015',
    time: '2026-12-14 15:31:20',
    actor: '陈立群',
    actorRole: '系统管理员',
    target: '组织：技术中心',
    type: '配置',
    result: '成功',
    ip: '10.20.3.18',
    ua: UA_CHROME,
    traceId: 'TRC-22ab6c1904',
    risk: '低',
    action: '新增子部门「平台架构部」',
    detail: {
      before: { 子部门数: '1' },
      after: { 子部门数: '2' },
    },
  },
  {
    id: 'EV-20261214-0014',
    time: '2026-12-14 14:02:44',
    actor: '李汶静',
    actorRole: '密码研发工程师',
    target: '用户清单（研发中心）',
    type: '导出',
    result: '待审批',
    ip: '10.20.4.33',
    ua: UA_CHROME,
    traceId: 'TRC-70d5e2b8c3',
    risk: '高',
    action: '申请导出用户清单（含手机号）',
    detail: {
      summary: '28 条记录，含手机号；需安全管理员审批。',
      before: { 审批状态: '无' },
      after: { 审批状态: '待审批' },
      sensitive: ['手机号'],
      approval: '等待安全管理员审批',
    },
  },
  {
    id: 'EV-20261214-0013',
    time: '2026-12-14 11:47:03',
    actor: '赵一鸣',
    actorRole: '审计员',
    target: '用户 U-10211',
    type: '审计自身',
    result: '成功',
    ip: '10.20.2.14',
    ua: UA_CHROME,
    traceId: 'TRC-1e8f30ac77',
    risk: '中',
    action: '查看明文身份证号（二次授权）',
    detail: {
      before: { 身份证号: '3301**********1234' },
      after: { 身份证号: '3301199001011234' },
      sensitive: ['身份证号'],
      approval: '二次授权：审计权限 + 口令复核',
    },
  },
  {
    id: 'EV-20261213-0012',
    time: '2026-12-13 19:18:51',
    actor: 'unknown',
    actorRole: '未认证',
    target: '账号：admin',
    type: '认证',
    result: '失败',
    ip: '103.44.12.9',
    ua: 'Mozilla/5.0 (X11; Linux x86_64) Chrome/129.0.0.0',
    traceId: 'TRC-3b1d90ce62',
    risk: '高',
    action: '登录失败（连续 3 次，触发验证码）',
    detail: {
      steps: [
        { at: '19:18:51.010', text: '口令错误，失败计数 3 / 3', ok: false },
        { at: '19:18:51.044', text: '按 §6.1.1 触发图形验证码', ok: true },
      ],
    },
  },
  {
    id: 'EV-20261213-0011',
    time: '2026-12-13 17:03:12',
    actor: '张明远',
    actorRole: '系统管理员',
    target: '许可：授权用户数',
    type: '配置',
    result: '成功',
    ip: '10.20.3.21',
    ua: UA_CHROME,
    traceId: 'TRC-5ac0f18b29',
    risk: '低',
    action: '更新授权数',
    detail: { before: { 授权数: '200' }, after: { 授权数: '260' } },
  },
  {
    id: 'EV-20261213-0010',
    time: '2026-12-13 16:22:38',
    actor: '孙可欣',
    actorRole: '部门主管',
    target: '用户 U-10218',
    type: '账号',
    result: '成功',
    ip: '10.20.5.12',
    ua: UA_CHROME,
    traceId: 'TRC-8e14b3d0a6',
    risk: '中',
    action: '分配角色',
    detail: {
      before: { 角色: '只读访客' },
      after: { 角色: '部门主管' },
    },
  },
  {
    id: 'EV-20261213-0009',
    time: '2026-12-13 10:05:19',
    actor: '王斯羽',
    actorRole: '安全管理员',
    target: '角色：安全管理员',
    type: '授权',
    result: '成功',
    ip: '10.20.3.22',
    ua: UA_CHROME,
    traceId: 'TRC-6b22d5e8f1',
    risk: '高',
    action: '更新角色权限（撤销用户停用权限）',
    detail: {
      before: { '含 sys:user:disable': '是', 权限数: '27 项' },
      after: { '含 sys:user:disable': '否', 权限数: '26 项' },
    },
  },
  {
    id: 'EV-20261212-0008',
    time: '2026-12-12 15:44:02',
    actor: '赵一鸣',
    actorRole: '审计员',
    target: '审计日志 2026-12-01 ~ 12-12',
    type: '导出',
    result: '成功',
    ip: '10.20.2.14',
    ua: UA_CHROME,
    traceId: 'TRC-0f7a9c2d13',
    risk: '高',
    action: '导出审计日志（水印：账号 / 时间 / IP）',
    detail: {
      before: { 审批状态: '已通过' },
      after: { 导出文件: 'audit-20261212.zip', 水印: '账号 · 时间 · IP' },
      approval: '安全管理员 王斯羽 已复核',
    },
  },
  {
    id: 'EV-20261212-0007',
    time: '2026-12-12 09:12:40',
    actor: '张明远',
    actorRole: '系统管理员',
    target: '参数：审计在线留存',
    type: '配置',
    result: '成功',
    ip: '10.20.3.21',
    ua: UA_CHROME,
    traceId: 'TRC-bd3108f7a2',
    risk: '中',
    action: '修改留存与归档策略',
    detail: {
      summary: '在线留存 180 → 365 天；归档 3 年可配（以合同与测评口径为准）。',
      before: { 在线留存: '180 天', 归档年限: '3 年' },
      after: { 在线留存: '365 天', 归档年限: '3 年' },
    },
  },
  {
    id: 'EV-20261211-0006',
    time: '2026-12-11 14:37:26',
    actor: '李汶静',
    actorRole: '密码研发工程师',
    target: '密钥 MK-DATA-01',
    type: '密钥',
    result: '拒绝',
    ip: '10.20.4.33',
    ua: UA_CHROME,
    traceId: 'TRC-4c9b0e1a85',
    risk: '高',
    action: '尝试查看密钥明文（界面不提供明文）',
    detail: {
      summary: '密钥材料任何界面不可见；请求被拒绝。',
      before: { 密钥材料: '不可见' },
      after: { 密钥材料: '不可见（拒绝）' },
      sensitive: ['密钥材料'],
    },
  },
  {
    id: 'EV-20261211-0005',
    time: '2026-12-11 08:59:14',
    actor: 'auditor',
    actorRole: '审计员',
    target: '账号：auditor',
    type: '认证',
    result: '成功',
    ip: '10.20.2.14',
    ua: UA_CHROME,
    traceId: 'TRC-77e0b3c912',
    risk: '低',
    action: '登录（口令 + 动态口令）',
  },
]

function fakeHash(input: string): string {
  let h1 = 0x811c9dc5
  let h2 = 0x9e3779b9
  for (let i = 0; i < input.length; i++) {
    h1 = Math.imul(h1 ^ input.charCodeAt(i), 16777619)
    h2 = Math.imul(h2 + input.charCodeAt(i) * (i + 7), 2246822519)
  }
  const hex = (n: number) => (n >>> 0).toString(16).padStart(8, '0')
  return `${hex(h1)}${hex(h2)}`
}

export const AUDIT_SEED: AuditEvent[] = (() => {
  const chrono = [...RAW].reverse()
  let prev = '0000000000000000'
  const chains = new Map<string, AuditDetail['chain']>()
  chrono.forEach((e, i) => {
    const hash = fakeHash(`${e.id}|${e.time}|${prev}`)
    chains.set(e.id, { seq: i + 1, hash, prev })
    prev = hash
  })
  return RAW.map((e) => ({
    ...e,
    detail: { ...(e.detail ?? {}), chain: chains.get(e.id)! },
  }))
})()

/* ------------------------------ 导出审批 ----------------------------- */

export type ApprovalStatus = '待审批' | '已通过' | '已拒绝'

export type ExportApproval = {
  id: string
  applicant: string
  applicantRole: string
  requestedAt: string
  target: string
  scope: string
  rows: number
  fields: string[]
  purpose: string
  risk: '中' | '高'
  status: ApprovalStatus
  approver?: string
  decidedAt?: string
  reason?: string
  watermark: boolean
  auditId: string
}

const APPROVALS_SEED: ExportApproval[] = [
  {
    id: 'EX-20261215-0031',
    applicant: '赵一鸣',
    applicantRole: '审计员',
    requestedAt: '2026-12-15 14:20',
    target: '审计日志',
    scope: '2026-12-01 ~ 2026-12-15',
    rows: 4218,
    fields: ['事件 ID', '时间', '主体', '类型', '结果', 'IP', '手机号'],
    purpose: '等保测评证据包',
    risk: '高',
    status: '待审批',
    watermark: true,
    auditId: 'EV-20261215-0030',
  },
  {
    id: 'EX-20261214-0014',
    applicant: '李汶静',
    applicantRole: '密码研发工程师',
    requestedAt: '2026-12-14 14:02',
    target: '用户清单（研发中心）',
    scope: '技术中心 / 密码研发部',
    rows: 28,
    fields: ['账号', '姓名', '手机号', '邮箱'],
    purpose: '部门通讯录核对',
    risk: '高',
    status: '待审批',
    watermark: true,
    auditId: 'EV-20261214-0014',
  },
  {
    id: 'EX-20261214-0009',
    applicant: '陈立群',
    applicantRole: '系统管理员',
    requestedAt: '2026-12-14 09:40',
    target: '组织架构',
    scope: '全部部门',
    rows: 6,
    fields: ['部门名称', '负责人', '编制人数'],
    purpose: '年度组织调整',
    risk: '中',
    status: '已通过',
    watermark: true,
    auditId: 'EV-20261214-0015',
    approver: '王斯羽（安全管理员）',
    decidedAt: '2026-12-14 10:02',
  },
  {
    id: 'EX-20261212-0003',
    applicant: '赵一鸣',
    applicantRole: '审计员',
    requestedAt: '2026-12-12 15:20',
    target: '审计日志',
    scope: '2026-12-01 ~ 2026-12-12',
    rows: 3904,
    fields: ['事件 ID', '时间', '主体', '类型', '结果', 'IP'],
    purpose: '月度审计复盘',
    risk: '高',
    status: '已通过',
    watermark: true,
    auditId: 'EV-20261212-0008',
    approver: '王斯羽（安全管理员）',
    decidedAt: '2026-12-12 15:41',
  },
  {
    id: 'EX-20261210-0002',
    applicant: '冯启帆',
    applicantRole: '运维操作员',
    requestedAt: '2026-12-10 11:08',
    target: '全量用户',
    scope: '全部部门',
    rows: 28,
    fields: ['账号', '姓名', '身份证号', '薪资等级'],
    purpose: '人力盘点',
    risk: '高',
    status: '已拒绝',
    watermark: true,
    auditId: '',
    approver: '王斯羽（安全管理员）',
    decidedAt: '2026-12-10 11:26',
    reason: '超出岗位最小必要：身份证号与薪资等级不属于运维职责范围',
  },
]

/* ------------------------------- Stores ------------------------------ */

export const usersStore = createLocalStore<MockUser[]>('atm.users.v1', USERS_SEED)
export const rolesStore = createLocalStore<Role[]>('atm.rbac.roles.v2', ROLES_SEED)
export const auditStore = createLocalStore<AuditEvent[]>('atm.audit.events.v2', AUDIT_SEED)
export const approvalsStore = createLocalStore<ExportApproval[]>('atm.export.approvals.v1', APPROVALS_SEED)

export type MenuState = {
  groups: string[]
  items: Record<string, string[]>
  hidden: string[]
  /** 菜单名称可在菜单管理里改；路由与权限码由研发在代码中配置，这里只引用 */
  labels: Record<string, string>
}

const MENU_SEED: MenuState = {
  groups: MENU.map((g) => g.id),
  items: Object.fromEntries(MENU.map((g) => [g.id, g.items.map((i) => i.id)])),
  hidden: [],
  labels: {},
}

export const menuStore = createLocalStore<MenuState>('atm.menu.state.v1', MENU_SEED)

export function useUsers() {
  return useStore(usersStore)
}
export function useRoles() {
  return useStore(rolesStore)
}
export function useAuditEvents() {
  return useStore(auditStore)
}
export function useApprovals() {
  return useStore(approvalsStore)
}

/** 菜单以「排序字段 + 上下移动」的结果渲染；隐藏项不进入导航 */
export function useMenuGroups(): MenuGroup[] {
  const state = useStore(menuStore)
  return useMemo(() => {
    const orderOf = (list: string[], id: string) => {
      const i = list.indexOf(id)
      return i < 0 ? 999 : i
    }
    return [...MENU]
      .sort((a, b) => orderOf(state.groups, a.id) - orderOf(state.groups, b.id))
      .map((g) => {
        const ids = state.items[g.id] ?? g.items.map((i) => i.id)
        return {
          ...g,
          items: [...g.items]
            .filter((i) => !state.hidden.includes(i.id))
            .sort((a, b) => orderOf(ids, a.id) - orderOf(ids, b.id))
            .map((i) => ({ ...i, label: state.labels[i.id] ?? i.label })),
        }
      })
      .filter((g) => g.items.length > 0)
  }, [state])
}

/* ------------------------------- 审计写入 ---------------------------- */

function pad(n: number, len = 2) {
  return String(n).padStart(len, '0')
}

export function nowStamp() {
  const d = new Date()
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}

export function nextId(prefix: 'EV' | 'EX') {
  const d = new Date()
  const date = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`
  return `${prefix}-${date}-${String(Date.now()).slice(-5)}`
}

export type NewAudit = {
  action: string
  type: AuditType
  target: string
  result?: AuditResult
  risk?: Risk
  detail?: Omit<Partial<AuditDetail>, 'chain'> & { chain?: never }
}

/**
 * 任何权限 / 用户 / 菜单 / 导出相关变更都必须调用它写一条审计（C-01 / AUDIT-02）。
 * 返回写入的事件，便于调用方提示「已记审计」。
 */
export function recordAudit(input: NewAudit): AuditEvent {
  const events = auditStore.get()
  const time = nowStamp()
  const me = getCurrentUser()
  const event: AuditEvent = {
    id: nextId('EV'),
    time,
    actor: me.name,
    actorRole: me.roleName,
    target: input.target,
    type: input.type,
    result: input.result ?? '成功',
    ip: '10.20.3.22',
    ua: UA_CHROME,
    traceId: `TRC-${fakeHash(input.action + time).slice(0, 10)}`,
    risk: input.risk ?? '中',
    action: input.action,
    detail: {
      ...(input.detail ?? {}),
      chain: {
        seq: events.length + 1,
        hash: fakeHash(`${input.action}${time}`),
        prev: events[0]?.detail?.chain.hash ?? '0000000000000000',
      },
    },
  }
  auditStore.set((prev) => [event, ...prev])
  return event
}
