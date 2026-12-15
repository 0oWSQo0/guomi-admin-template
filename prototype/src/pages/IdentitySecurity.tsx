import { useMemo, useState } from 'react'
import { Boxes, CircleDashed, Layers, ShieldCheck } from 'lucide-react'
import { PageHeader, Note } from '../components/PageHeader'
import { Metric, Section } from '../components/settings'
import {
  Badge,
  Input,
  Segmented,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '../components/ui'

type IsItem = {
  id: string
  group: 'M · 账号与权限治理' | 'N · 身份认证' | 'O · 授权与策略'
  name: string
  owner: '基座' | '身份安全产品线'
  version: 'V1.0' | 'V1.1' | 'V2.0'
  state: '已交付' | '界面占位' | '未开始'
  desc: string
}

const ITEMS: IsItem[] = [
  { id: 'M01', group: 'M · 账号与权限治理', name: '账号全生命周期', owner: '基座', version: 'V1.0', state: '已交付', desc: '邀请、启用、停用、注销；离职回收（SYS-02 / AUTH-01）' },
  { id: 'M02', group: 'M · 账号与权限治理', name: '账号治理与合规检查', owner: '身份安全产品线', version: 'V1.1', state: '未开始', desc: '长期未登录、共享账号、默认账号治理' },
  { id: 'M03', group: 'M · 账号与权限治理', name: '特权账号管理', owner: '身份安全产品线', version: 'V2.0', state: '未开始', desc: '特权账号托管、会话审计' },
  { id: 'M04', group: 'M · 账号与权限治理', name: '账号同步（AD / LDAP / HR）', owner: '身份安全产品线', version: 'V2.0', state: '未开始', desc: 'N02 身份源同步，不在 V1.0' },
  { id: 'M05', group: 'M · 账号与权限治理', name: '账号风险评分', owner: '身份安全产品线', version: 'V2.0', state: '未开始', desc: '异常行为与风险画像' },
  { id: 'M06', group: 'M · 账号与权限治理', name: '自助服务与找回', owner: '身份安全产品线', version: 'V2.0', state: '未开始', desc: 'N06 P2，V1.0 不交付' },
  { id: 'M07', group: 'M · 账号与权限治理', name: '权限复核与认证', owner: '身份安全产品线', version: 'V1.1', state: '未开始', desc: '定期复核、审批流（AUTHZ-05）' },
  { id: 'M08', group: 'M · 账号与权限治理', name: '权限分析与最小化', owner: '身份安全产品线', version: 'V1.1', state: '未开始', desc: '权限膨胀分析、建议回收' },
  { id: 'M09', group: 'M · 账号与权限治理', name: '职责分离 SoD 规则引擎', owner: '身份安全产品线', version: 'V2.0', state: '未开始', desc: 'V1.0 只做三员分立固定规则' },
  { id: 'N01', group: 'N · 身份认证', name: '统一认证', owner: '基座', version: 'V1.0', state: '已交付', desc: '账号、口令、会话、认证审计' },
  { id: 'N02', group: 'N · 身份认证', name: '身份源同步', owner: '身份安全产品线', version: 'V2.0', state: '未开始', desc: 'AD / LDAP / HR' },
  { id: 'N03', group: 'N · 身份认证', name: 'MFA 编排', owner: '身份安全产品线', version: 'V1.1', state: '界面占位', desc: 'V1.0 只做策略开关与因子优先级（AUTH-03）' },
  { id: 'N04', group: 'N · 身份认证', name: '无密码 / Passkey', owner: '身份安全产品线', version: 'V2.0', state: '未开始', desc: '不在 V1.0' },
  { id: 'N05', group: 'N · 身份认证', name: 'SSO 联邦', owner: '身份安全产品线', version: 'V1.1', state: '界面占位', desc: 'OIDC / CAS（AUTH-07）' },
  { id: 'N06', group: 'N · 身份认证', name: '自助服务', owner: '身份安全产品线', version: 'V1.1', state: '未开始', desc: '找回口令、绑定因子' },
  { id: 'N07', group: 'N · 身份认证', name: '设备信任', owner: '身份安全产品线', version: 'V2.0', state: '未开始', desc: '设备指纹与信任等级' },
  { id: 'N08', group: 'N · 身份认证', name: '认证策略编排', owner: '身份安全产品线', version: 'V1.1', state: '界面占位', desc: '按角色/场景/风险编排' },
  { id: 'O01', group: 'O · 授权与策略', name: '统一授权', owner: '基座', version: 'V1.0', state: '已交付', desc: '三级 RBAC + 5 种数据范围' },
  { id: 'O02', group: 'O · 授权与策略', name: '临时授权', owner: '身份安全产品线', version: 'V1.1', state: '未开始', desc: '申请—审批—到期回收（AUTHZ-05）' },
  { id: 'O03', group: 'O · 授权与策略', name: '策略即代码', owner: '身份安全产品线', version: 'V1.1', state: '未开始', desc: '策略版本与对比' },
  { id: 'O04', group: 'O · 授权与策略', name: '风险自适应授权', owner: '身份安全产品线', version: 'V2.0', state: '未开始', desc: '按风险动态收紧' },
  { id: 'O05', group: 'O · 授权与策略', name: '授权凭证与审计', owner: '身份安全产品线', version: 'V1.1', state: '未开始', desc: '授权凭证含审批人与有效期' },
]

export function IdentitySecurityPage() {
  const [group, setGroup] = useState<'全部' | IsItem['group']>('全部')
  const [owner, setOwner] = useState<'全部' | IsItem['owner']>('全部')
  const [q, setQ] = useState('')

  const list = useMemo(
    () =>
      ITEMS.filter(
        (i) =>
          (group === '全部' || i.group === group) &&
          (owner === '全部' || i.owner === owner) &&
          (!q || i.name.includes(q) || i.id.includes(q)),
      ),
    [group, owner, q],
  )

  return (
    <>
      <PageHeader
        title="身份安全（22 项功能项）"
        desc="IS · M01–M09 / N01–N08 / O01–O05 是功能项编号，不是模块编码；本页区分基座已交付与产品线实现项。"
        badge={<Badge variant="outline">PN-IS-01</Badge>}
      />

      <Note label="基座边界">
        基座只提供「接入」，不内置业务：V1.0 交付 N01、O01 与 M01 的基座能力；N03/N05/N08 只出策略占位；
        其余产品实现项标版本，不做假页面。
      </Note>

      <div className="mb-3 grid gap-2 md:grid-cols-4">
        <Metric label="功能项" value="22" sub="M9 · N8 · O5" tone="brand" />
        <Metric label="基座已交付" value="3" sub="M01 / N01 / O01" tone="ok" />
        <Metric label="界面占位" value="3" sub="N03 / N05 / N08" tone="warn" />
        <Metric label="产品线实现" value="16" sub="V1.1 / V2.0" />
      </div>

      <Section
        title="功能项清单"
        desc="按分组与归属过滤；占位项只保留入口与说明"
        extra={
          <div className="flex flex-wrap items-center gap-2">
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="搜索编号 / 名称" className="h-7 w-[150px] text-[12px]" />
            <Segmented
              size="sm"
              value={owner}
              onChange={(v) => setOwner(v)}
              options={[
                { value: '全部', label: '全部' },
                { value: '基座', label: '基座' },
                { value: '身份安全产品线', label: '产品线' },
              ]}
            />
          </div>
        }
      >
        <div className="flex flex-wrap gap-1.5">
          {(['全部', 'M · 账号与权限治理', 'N · 身份认证', 'O · 授权与策略'] as const).map((g) => (
            <button
              key={g}
              onClick={() => setGroup(g)}
              className={
                group === g
                  ? 'rounded-full bg-brandweak px-2.5 py-1 text-[11.5px] text-brand'
                  : 'rounded-full border border-line px-2.5 py-1 text-[11.5px] text-muted hover:bg-surface2'
              }
            >
              {g}
            </button>
          ))}
        </div>

        <div className="overflow-hidden rounded-[8px] border border-line">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-[64px]">编号</TableHead>
                <TableHead>功能项</TableHead>
                <TableHead className="w-[130px]">归属</TableHead>
                <TableHead className="w-[70px]">版本</TableHead>
                <TableHead className="w-[88px]">状态</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {list.map((i) => (
                <TableRow key={i.id}>
                  <TableCell className="font-mono text-[11px] text-muted">{i.id}</TableCell>
                  <TableCell>
                    <div className="flex items-center gap-1.5 text-[12px] text-ink">
                      {i.owner === '基座' ? <Layers size={11} className="text-muted2" /> : <Boxes size={11} className="text-muted2" />}
                      {i.name}
                    </div>
                    <div className="text-[10.5px] text-muted2">{i.desc}</div>
                  </TableCell>
                  <TableCell>
                    <Badge variant={i.owner === '基座' ? 'brand' : 'outline'}>{i.owner}</Badge>
                  </TableCell>
                  <TableCell className="text-[11.5px] text-muted">{i.version}</TableCell>
                  <TableCell>
                    {i.state === '已交付' ? (
                      <span className="inline-flex items-center gap-1 text-[11.5px] text-[color:var(--ok)]"><ShieldCheck size={12} /> 已交付</span>
                    ) : i.state === '界面占位' ? (
                      <span className="inline-flex items-center gap-1 text-[11.5px] text-[color:var(--warn)]"><CircleDashed size={12} /> 占位</span>
                    ) : (
                      <span className="text-[11.5px] text-muted2">未开始</span>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
        <div className="text-[11px] text-muted2">共 {list.length} 项 · 版本口径按 PRD 6.1 产品线版本矩阵</div>
      </Section>
    </>
  )
}
