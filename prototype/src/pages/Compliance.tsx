import { Fragment, useMemo, useState } from 'react'
import { AlertTriangle, CheckCircle2, ChevronDown, Download, Loader2, Play, ShieldCheck } from 'lucide-react'
import { PageHeader, Note } from '../components/PageHeader'
import { Metric, Section } from '../components/settings'
import { useToast } from '../components/toast'
import {
  Badge,
  Button,
  Segmented,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '../components/ui'
import { cn } from '../lib/utils'

type Item = {
  id: string
  group: string
  title: string
  risk: '高' | '中' | '低'
  clause: string
  result: '符合' | '部分符合' | '不符合' | '待复测'
  evidence: string
}

const ITEMS: Item[] = [
  { id: 'C-01', group: '认证', title: '口令复杂度不低于 8 位且 ≥3 类字符', risk: '高', clause: 'GB/T 22239-2019 8.1.4.1 a)', result: '符合', evidence: '认证策略截图 / 参数快照' },
  { id: 'C-02', group: '认证', title: '登录失败处理与锁定（账号 + IP）', risk: '高', clause: 'GB/T 22239-2019 8.1.4.1 c)', result: '符合', evidence: '参数 + 审计样本' },
  { id: 'C-03', group: '认证', title: '双因子或至少一种密码技术可配置', risk: '高', clause: 'GB/T 39786-2021 7.2.1', result: '部分符合', evidence: 'AUTH-03 策略 + UKey 占位说明（V1.1）' },
  { id: 'C-04', group: '权限', title: '三级 RBAC 与服务端强制鉴权', risk: '高', clause: 'GB/T 22239-2019 8.1.4.2', result: '符合', evidence: '角色权限配置 + 403 接口用例' },
  { id: 'C-05', group: '权限', title: '三员分立，授权与审计不同体', risk: '高', clause: 'GB/T 22239-2019 8.1.4.3', result: '符合', evidence: '三员配置 + 冲突拦截' },
  { id: 'C-06', group: '审计', title: '审计记录 11 字段与防篡改链', risk: '高', clause: 'GB/T 22239-2019 8.1.4.4', result: '符合', evidence: '审计详情 + 链校验报告' },
  { id: 'C-07', group: '审计', title: '审计在线留存 ≥ 6 个月，归档可检索', risk: '中', clause: 'GB/T 22239-2019 8.1.4.5', result: '符合', evidence: '留存策略 + 归档批次' },
  { id: 'C-08', group: '加密', title: '敏感字段加密存储且密钥不可导出', risk: '高', clause: 'GB/T 39786-2021 7.3.1', result: '符合', evidence: '字段清单（密文格式）+ HSM 状态' },
  { id: 'C-09', group: '加密', title: '传输使用标准 HTTPS / 可选 TLCP', risk: '中', clause: 'GB/T 39786-2021 7.3.2', result: '符合', evidence: '传输配置 + 证书' },
  { id: 'C-10', group: '会话', title: '空闲超时 ≤ 60 分钟并重新认证', risk: '中', clause: 'GB/T 22239-2019 8.1.4.1 d)', result: '符合', evidence: '会话策略 + 锁屏截图' },
  { id: 'C-11', group: '配置', title: '安全参数变更二次确认并留前后值', risk: '中', clause: 'GB/T 22239-2019 8.1.4.6', result: '符合', evidence: '参数变更审计' },
  { id: 'C-12', group: '配置', title: '初始管理员首次登录强制降权', risk: '高', clause: 'AUTHZ-04', result: '待复测', evidence: '待产品经理确认降权流程（P-06）' },
]

const GROUPS = [
  { name: '认证', total: 14, pass: 12, partial: 2 },
  { name: '权限', total: 11, pass: 10, partial: 1 },
  { name: '审计', total: 12, pass: 12, partial: 0 },
  { name: '加密', total: 13, pass: 11, partial: 2 },
  { name: '会话', total: 8, pass: 8, partial: 0 },
  { name: '配置', total: 6, pass: 5, partial: 1 },
]

export function CompliancePage() {
  const toast = useToast()
  const [running, setRunning] = useState(false)
  const [filter, setFilter] = useState<'全部' | '高' | '中' | '低'>('全部')
  const [open, setOpen] = useState<string | null>('C-03')

  const list = useMemo(() => ITEMS.filter((i) => filter === '全部' || i.risk === filter), [filter])
  const total = GROUPS.reduce((n, g) => n + g.total, 0)
  const pass = GROUPS.reduce((n, g) => n + g.pass, 0)

  return (
    <>
      <PageHeader
        title="合规基线自检"
        desc="COMP-01 · 60+ 应用侧检查项，覆盖认证、权限、审计、加密、会话、配置；输出高/中/低风险与修复建议。"
        badge={<Badge variant="outline">PN-COMP-01</Badge>}
        actions={
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={() => toast('证据包已导出（PDF / Excel / JSON，含 SM3 校验）')}>
              <Download size={13} /> 导出证据包
            </Button>
            <Button size="sm" onClick={() => { setRunning(true); window.setTimeout(() => { setRunning(false); toast('自检完成：58 项符合，4 项部分符合，1 项待复测') }, 1200) }} disabled={running}>
              {running ? <Loader2 size={13} className="animate-spin" /> : <Play size={13} />}
              重新自检
            </Button>
          </div>
        }
      />

      <Note label="清单待正式版" tone="warn">
        PRD 只给覆盖范围与风险分级要求，未给 60+ 项逐条清单与判定阈值（计划 6.4 P-07）。
        本页计数与 12 条示例用于评审版式；条款依据待测评机构正式清单替换。
      </Note>

      <div className="mb-3 grid gap-2 md:grid-cols-4">
        <Metric label="检查项" value={total} sub="6 组 · 应用侧" tone="brand" />
        <Metric label="符合" value={pass} sub={`${Math.round((pass / total) * 100)}% 通过率`} tone="ok" />
        <Metric label="部分符合" value="6" sub="需整改或补充证据" tone="warn" />
        <Metric label="高风险未闭环" value="2" sub="双因子 / 初始管理员降权" tone="danger" />
      </div>

      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_360px]">
        <Section
          title="检查项"
          desc="点击行展开条款依据与证据位置"
          extra={
            <Segmented
              size="sm"
              value={filter}
              onChange={(v) => setFilter(v)}
              options={[
                { value: '全部', label: '全部' },
                { value: '高', label: '高' },
                { value: '中', label: '中' },
                { value: '低', label: '低' },
              ]}
            />
          }
        >
          <div className="overflow-hidden rounded-[8px] border border-line">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-[64px]">编号</TableHead>
                  <TableHead>检查项</TableHead>
                  <TableHead className="w-[70px]">风险</TableHead>
                  <TableHead className="w-[92px]">结果</TableHead>
                  <TableHead className="w-[32px]" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {list.map((i) => (
                  <Fragment key={i.id}>
                    <TableRow className="cursor-pointer" onClick={() => setOpen(open === i.id ? null : i.id)}>
                      <TableCell className="font-mono text-[11px] text-muted">{i.id}</TableCell>
                      <TableCell>
                        <div className="text-[12px] text-ink">{i.title}</div>
                        <div className="text-[10.5px] text-muted2">{i.group}</div>
                      </TableCell>
                      <TableCell>
                        <Badge variant={i.risk === '高' ? 'danger' : i.risk === '中' ? 'warn' : 'outline'}>{i.risk}</Badge>
                      </TableCell>
                      <TableCell>
                        <Badge variant={i.result === '符合' ? 'ok' : i.result === '待复测' ? 'outline' : 'warn'}>{i.result}</Badge>
                      </TableCell>
                      <TableCell>
                        <ChevronDown size={13} className={cn('text-muted2 transition-transform', open === i.id && 'rotate-180')} />
                      </TableCell>
                    </TableRow>
                    {open === i.id && (
                      <TableRow>
                        <TableCell colSpan={5} className="bg-surface2/50">
                          <div className="grid gap-2 py-1 text-[11.5px] sm:grid-cols-2">
                            <div><span className="text-muted2">条款依据：</span>{i.clause}</div>
                            <div><span className="text-muted2">证据位置：</span>{i.evidence}</div>
                            <div className="sm:col-span-2">
                              <span className="text-muted2">修复建议：</span>
                              {i.result === '符合' ? '无需整改，保持配置并纳入证据包。' : '按证据位置补齐配置或截图；高风险项需在测评前闭环。'}
                            </div>
                          </div>
                        </TableCell>
                      </TableRow>
                    )}
                  </Fragment>
                ))}
              </TableBody>
            </Table>
          </div>
        </Section>

        <div className="space-y-3">
          <Section title="分组通过率" desc="按 PRD COMP-01 的六类">
            <div className="space-y-2.5">
              {GROUPS.map((g) => (
                <div key={g.name}>
                  <div className="flex items-center justify-between text-[11.5px]">
                    <span className="text-ink2">{g.name}</span>
                    <span className="text-muted2">{g.pass}/{g.total}{g.partial ? ` · ${g.partial} 部分` : ''}</span>
                  </div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface2">
                    <div className="h-full rounded-full bg-brand" style={{ width: `${(g.pass / g.total) * 100}%` }} />
                  </div>
                </div>
              ))}
            </div>
          </Section>

          <Section title="自检说明" desc="检查过程本身被审计">
            <div className="flex items-start gap-1.5 text-[11.5px] leading-5 text-muted">
              <ShieldCheck size={13} className="mt-0.5" />
              <div>
                自检只读配置与证据，不修改系统；每次自检写入审计（审计自身）。
                证据包含采集时间、采集人、范围、SM3 校验值与 SM2 签名（COMP-04）。
              </div>
            </div>
            <div className="flex items-center gap-1.5 text-[11px] text-muted2">
              <CheckCircle2 size={12} className="text-[color:var(--ok)]" /> 最近自检 12-15 14:41 · 1.8s
            </div>
            <div className="flex items-center gap-1.5 text-[11px] text-[color:var(--warn)]">
              <AlertTriangle size={12} /> 1 项高风险待复测：初始管理员降权流程未定（P-06）
            </div>
          </Section>
        </div>
      </div>
    </>
  )
}
