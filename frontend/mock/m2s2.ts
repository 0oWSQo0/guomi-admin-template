import type {
  AssessmentItem,
  ComplianceAssessment,
  ComplianceItem,
  ComplianceResultCode,
  GovernanceFinding,
  GovernanceIssueType,
  RoleDataScope,
} from '../src/lib/api/types.ts'

const now = Date.now()
const iso = (offsetMs = 0) => new Date(now + offsetMs).toISOString()
const days = (n: number) => n * 24 * 60 * 60 * 1000

type BaselineTuple = [
  category: string,
  title: string,
  requirement: string,
  evidenceMethod: string,
  mandatory: boolean,
]

/** PRD V4.5 附录 C 的 64 项应用侧基线，与后端 compliancepkg 基线一致。 */
const BASELINE: BaselineTuple[] = [
  ['身份', '账号唯一，无共享账号、无长期未用账号', 'AUTH-01 / AUTHZ-06', '账号清单导出核对', true],
  ['身份', '默认账户已改名或禁用，默认口令已修改', 'AUTHZ-06', '现场登录验证 + 配置截图', true],
  ['身份', '口令长度、复杂度、有效期、历史策略已启用', 'AUTH-02', '策略页 + 弱口令测试', true],
  ['身份', '登录失败锁定、会话超时、并发会话限制已启用', 'AUTH-04', '现场触发锁定与超时', true],
  ['身份', '双因子覆盖管理用户，且至少一种为密码技术', 'AUTH-03 / AUTH-05 / N01', '登录演示 + 认证日志', true],
  ['身份', '认证方式、TOTP、UKey 策略可按角色配置', 'AUTH-03 / N03', '策略配置页 + 登录验证', true],
  ['身份', '首次登录、管理员重置、口令过期强制改密', 'AUTH-06', '改密流程演示', true],
  ['身份', '登录成功/失败、锁定、登出、认证方式完整审计', 'AUTH-08 / AUDIT-01', '日志样本导出', true],
  ['身份', 'UKey/证书登录、挑战签名与吊销校验（V1.1）', 'AUTH-05', '签名验签记录 + 吊销测试', false],
  ['身份', '统一认证中心会话可全局吊销', 'N01', '吊销演示', false],
  ['访问', '三员职责分离，关键操作双人复核', 'AUTHZ-04', '角色矩阵 + 操作演示', true],
  ['访问', '权限授予最小化，无越权访问', 'AUTHZ-01 / AUTHZ-02', '越权测试用例', true],
  ['访问', '数据范围按部门/本人/自定义过滤', 'AUTHZ-02', '多角色对比 + 分页总数', true],
  ['访问', '权限码唯一，菜单/按钮/接口服务端强制校验', 'AUTHZ-01 / PLUG-01', '权限码清单 + 403 验证', true],
  ['访问', '临时授权到期自动回收并留痕', 'AUTHZ-05', '到期测试', false],
  ['访问', '默认账号、演示账号、共享账号治理', 'AUTHZ-06', '账号清单 + 登录测试', false],
  ['访问', '权限复核与职责分离（SoD）', 'M08 / M09', '复核任务记录', false],
  ['访问', '授权变更全程审计', 'O05', '审计检索', false],
  ['审计', '审计覆盖每个用户及重要行为', 'AUDIT-02', '抽查 10 条业务操作', true],
  ['审计', '审计字段完整（时间、主体、客体、类型、结果等）', 'AUDIT-01', '日志样本导出', true],
  ['审计', '审计记录不可删除、不可修改', 'AUDIT-03 / AUDIT-04', '篡改验证 + 权限验证', true],
  ['审计', '审计链完整性可校验', 'AUDIT-03', '链校验报告', true],
  ['审计', '审计在线留存不少于 6 个月', 'AUDIT-05', '留存策略 + 归档记录', true],
  ['审计', '审计员与系统管理员权限分离', 'AUTHZ-04 / AUDIT-04', '角色矩阵', false],
  ['审计', '审计查询、导出自身被审计', 'AUDIT-02', '操作日志', false],
  ['审计', '登录分析与异常告警可用', 'N08 / AUDIT-06', '告警记录', false],
  ['密码', 'SM2 加解密、签名验签正确性', 'CRYPTO-01 / CRYPTO-02', '算法测试向量', true],
  ['密码', 'SM3 摘要与完整性正确性', 'CRYPTO-01 / CRYPTO-02', '算法测试向量', true],
  ['密码', 'SM4 加解密正确性', 'CRYPTO-01 / CRYPTO-02', '算法测试向量', true],
  ['密码', '随机数来源与质量符合要求', 'CRYPTO-02', '随机数检测报告', true],
  ['密码', '算法标识、协议与配置一致', 'CRYPTO-01', '抓包 + 配置核对', true],
  ['密码', '密钥生成、存储、分发、轮换、销毁有记录', 'CRYPTO-06 / CRYPTO-07', '生命周期台账', true],
  ['密码', '密钥不出现在代码、配置与日志', 'CRYPTO-07 / DATA-01', '代码扫描 + 配置检查', true],
  ['密码', '密码机接入、连接池与健康检查有效', 'CRYPTO-03', '设备日志 + 健康检查', true],
  ['密码', '密码设备故障时读降级、写快速失败', 'CRYPTO-08', '故障注入演练', false],
  ['密码', '双证书生命周期与吊销状态校验', 'CRYPTO-05', '证书链 + OCSP/CRL', false],
  ['密码', '登录传输加密且防重放', 'NET-05 / AUTH-01', '抓包 + 重放测试', true],
  ['密码', '重要数据完整性有密码保护', 'DATA-01 / NET-05', '校验点清单 + 抽样', true],
  ['密码', '签名、验签、时间戳可离线验真（V1.1）', 'CRYPTO-04', '验签报告', false],
  ['密码', '密码服务权限与职责分离', 'CRYPTO-07 / AUTHZ-04', '权限矩阵', false],
  ['数据', '敏感字段存储加密，密钥不在代码/配置', 'DATA-01', '数据库直查 + 配置检查', true],
  ['数据', '加密字段支持盲索引查询', 'DATA-02', '查询测试', false],
  ['数据', '展示与导出脱敏覆盖', 'DATA-04 / DATA-05', '不同角色对比截图', true],
  ['数据', '敏感数据导出有审批与水印', 'DATA-05', '导出演示 + 审批记录', true],
  ['数据', '个人信息最小必要，字段台账可追溯', 'DATA-06', '字段台账', false],
  ['数据', '备份加密且恢复需授权', 'DATA-08', '恢复演练记录', false],
  ['数据', '删除/注销后剩余信息被清除', 'DATA-09', '残留检查', false],
  ['数据', '数据分类分级与访问控制一致', 'DATA-03', '分类清单 + 权限矩阵', false],
  ['运维', '输入校验、输出编码、注入防护有效', 'SYS-12', '漏扫 + 手工验证', true],
  ['运维', '上传文件类型、大小、病毒检测有效', 'SYS-05', '上传测试', false],
  ['运维', '接口限流与防暴力破解有效', 'NET-06', '压测 + 锁定测试', true],
  ['运维', '管理终端/网段访问范围受限', 'NET-04', '白名单 + 非授权终端测试', true],
  ['运维', '依赖漏洞与 SBOM 可追踪', 'DX-05 / OPS-06', 'SCA 报告 + SBOM', true],
  ['运维', '发布包签名与完整性可校验', 'OPS-02', '校验报告', true],
  ['运维', '配置基线与漂移检测有效', 'COMP-05', '配置比对记录', false],
  ['运维', '安全事件可告警、可追溯、可处置', 'AUDIT-06 / OPS-04', '告警 + 工单', false],
  ['管理', '64 项合规基线自检可执行', 'COMP-01', '自检报告', true],
  ['管理', '指标—功能—配置—证据四方映射', 'COMP-02', '映射视图', true],
  ['管理', '证据自动采集且采集过程被审计', 'COMP-03', '采集日志', true],
  ['管理', '证据包签名、完整性与离线验真', 'COMP-04', '验签报告', true],
  ['管理', '配置、密钥、证书变更留痕', 'AUDIT-02 / CRYPTO-06', '变更记录', false],
  ['管理', '安全管理制度与责任矩阵明确', 'AUTHZ-04', '制度文件', false],
  ['管理', '应急响应与演练记录完整', 'OPS-04', '演练记录', false],
  ['管理', '供应链与开源许可证合规', 'DX-05', '许可证清单 + SBOM', false],
]

export const BASELINE_VERSION = 'baseline-v1.0'
export const COMPLIANCE_THRESHOLD = 90

export function baselineItems(): ComplianceItem[] {
  return BASELINE.map(([category, title, requirement, evidenceMethod, mandatory], index) => ({
    id: index + 1,
    category,
    title,
    requirement,
    evidenceMethod,
    mandatory,
    weight: mandatory ? 2 : 1,
    baselineVersion: BASELINE_VERSION,
    sort: index + 1,
  }))
}

const RESULT_SEED_COMPLETED: Record<number, ComplianceResultCode> = {
  9: 'NA',
  10: 'NA',
  15: 'NA',
  16: 'F',
  24: 'NA',
  26: 'NA',
  39: 'NA',
  40: 'NA',
  42: 'A',
  45: 'A',
}

function buildItems(overrides: Record<number, ComplianceResultCode>, limit?: number): AssessmentItem[] {
  return baselineItems().map((item) => {
    const result = limit && item.id > limit ? '' : (overrides[item.id] ?? 'P')
    return {
      ...item,
      result,
      note: '',
      evidenceRef: '',
      naReason:
        result === 'NA'
          ? 'V1.0 不适用或并入其他检查项取证，详见自检记录'
          : '',
      naApprovedBy: result === 'NA' ? '孙倩' : '',
      naApprovedAt: result === 'NA' ? iso(-days(5)) : undefined,
    }
  })
}

export function computeAssessment(
  base: ComplianceAssessment,
  items: AssessmentItem[],
): ComplianceAssessment {
  const na = items.filter((item) => item.result === 'NA' && item.naApprovedBy)
  const naIds = new Set(na.map((item) => item.id))
  const counted = items.filter((item) => !naIds.has(item.id) && item.result)
  const totalWeight = counted.reduce((sum, item) => sum + item.weight, 0)
  const passedWeight = items
    .filter((item) => item.result === 'P')
    .reduce((sum, item) => sum + item.weight, 0)
  const partialWeight = items
    .filter((item) => item.result === 'A')
    .reduce((sum, item) => sum + item.weight, 0)
  const score =
    totalWeight === 0
      ? 0
      : Math.round(((passedWeight + partialWeight * 0.5) / totalWeight) * 1000) / 10
  const mandatoryFailed = items.filter((item) => item.mandatory && item.result === 'F').length
  return {
    ...base,
    passedItems: items.filter((item) => item.result === 'P').length,
    partialItems: items.filter((item) => item.result === 'A').length,
    failedItems: items.filter((item) => item.result === 'F').length,
    naItems: na.length,
    score,
    mandatoryFailed,
    conclusion: mandatoryFailed > 0 ? 'fail' : score >= COMPLIANCE_THRESHOLD ? 'pass' : 'fail',
  }
}

export function seedAssessments() {
  const completedItems = buildItems(RESULT_SEED_COMPLETED)
  const completedBase: ComplianceAssessment = {
    id: 1,
    baselineVersion: BASELINE_VERSION,
    status: 'completed',
    startedBy: '孙倩',
    startedAt: iso(-days(8)),
    completedAt: iso(-days(7)),
    totalItems: 64,
    passedItems: 0,
    partialItems: 0,
    failedItems: 0,
    naItems: 0,
    score: 0,
    mandatoryFailed: 0,
    conclusion: '',
    createdAt: iso(-days(8)),
    updatedAt: iso(-days(7)),
  }
  const inProgressItems = buildItems({ 2: 'A', 13: 'A' })
  const inProgressBase: ComplianceAssessment = {
    id: 2,
    baselineVersion: BASELINE_VERSION,
    status: 'in_progress',
    startedBy: '孙倩',
    startedAt: iso(-days(1)),
    totalItems: 64,
    passedItems: 0,
    partialItems: 0,
    failedItems: 0,
    naItems: 0,
    score: 0,
    mandatoryFailed: 0,
    conclusion: '',
    createdAt: iso(-days(1)),
    updatedAt: iso(-hours(2)),
  }
  return [
    { assessment: computeAssessment(completedBase, completedItems), items: completedItems, evidenceCount: 42 },
    { assessment: inProgressBase, items: inProgressItems, evidenceCount: 0 },
  ]
}

function hours(n: number) {
  return n * 60 * 60 * 1000
}

export function seedDataScopes(roles: Array<{ id: number; code: string; name: string }>): RoleDataScope[] {
  const presets: Record<string, { scope: RoleDataScope['scope']; customDeptIds: number[] }> = {
    super_admin: { scope: 'all', customDeptIds: [] },
    sys_admin: { scope: 'subtree', customDeptIds: [2] },
    sec_admin: { scope: 'all', customDeptIds: [] },
    aud_admin: { scope: 'all', customDeptIds: [] },
    biz_user: { scope: 'self', customDeptIds: [] },
  }
  return roles.map((role) => {
    const preset = presets[role.code] ?? { scope: 'dept' as const, customDeptIds: [] }
    return {
      roleId: role.id,
      roleCode: role.code,
      roleName: role.name,
      scope: preset.scope,
      customDeptIds: preset.customDeptIds,
      updatedBy: '孙倩',
      updatedAt: iso(-days(6)),
      configured: true,
    }
  })
}

/** 演示：审计员角色要求 TOTP，其余角色默认关闭。 */
export const ROLE_TOTP_REQUIRED: Record<string, boolean> = {
  aud_admin: true,
  sec_admin: true,
}

/** 审计员预绑定 TOTP，便于演示二次校验；密钥固定仅为开发数据。 */
export const TOTP_SEEDS: Record<string, { secret: string; confirmedAt: string; recoveryCodes: string[] }> = {
  auditor: {
    secret: 'KRSXG5CTMVRXEZLU',
    confirmedAt: iso(-days(12)),
    recoveryCodes: ['7Q3M-5K9P', '2N8R-4T6Y', '9D1F-7L3C', '4B6H-2W8J'],
  },
}

type FindingSeed = {
  username: string
  issueType: GovernanceIssueType
  severity: GovernanceFinding['severity']
  status: GovernanceFinding['status']
  evidence: string
  note?: string
  handledBy?: string
}

const FINDING_SEEDS: FindingSeed[] = [
  {
    username: 'admin',
    issueType: 'default_name',
    severity: 'high',
    status: 'open',
    evidence: '账号名属于默认/演示账号命名（admin），应改名或禁用',
  },
  {
    username: 'zhangsan',
    issueType: 'default_password',
    severity: 'critical',
    status: 'open',
    evidence: '账号仍处于首次登录/重置后未改密状态，默认口令不得进入系统',
  },
  {
    username: 'lisi',
    issueType: 'shared_account',
    severity: 'high',
    status: 'open',
    evidence: '账号名或显示名包含共享/公用标识，应改为实名账号',
  },
  {
    username: 'hansix',
    issueType: 'shared_account',
    severity: 'high',
    status: 'open',
    evidence: '账号名或显示名包含共享/公用标识，应改为实名账号',
  },
  {
    username: 'wangwu',
    issueType: 'long_unused',
    severity: 'medium',
    status: 'open',
    evidence: '超过 180 天未登录（最近活动 2025-11-02）',
  },
  {
    username: 'zhaoliu',
    issueType: 'long_unused',
    severity: 'medium',
    status: 'ignored',
    evidence: '超过 180 天未登录（最近活动 2025-10-18）',
    note: '长期出差，已确认保留',
    handledBy: '李明',
  },
  {
    username: 'sunqi',
    issueType: 'shared_account',
    severity: 'high',
    status: 'handled',
    evidence: '账号名或显示名包含共享/公用标识，应改为实名账号',
    note: '已改为个人唯一账号',
    handledBy: '李明',
  },
]

export function seedGovernance(
  users: Array<{ id: number; username: string; displayName: string; deptId: number }>,
): GovernanceFinding[] {
  return FINDING_SEEDS.map((seed, index) => {
    const user = users.find((item) => item.username === seed.username)
    return {
      id: index + 1,
      userId: user?.id ?? 0,
      username: seed.username,
      displayName: user?.displayName ?? seed.username,
      deptId: user?.deptId ?? 1,
      issueType: seed.issueType,
      severity: seed.severity,
      status: seed.status,
      note: seed.note ?? '',
      evidence: seed.evidence,
      detectedAt: iso(-days(2)),
      handledBy: seed.handledBy,
      handledAt: seed.handledBy ? iso(-days(1)) : undefined,
    }
  })
}

export const NOW = now
