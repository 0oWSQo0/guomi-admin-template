import { useState } from 'react'
import { AlertTriangle, CheckCircle2, FileSearch, Loader2, Play, ShieldCheck } from 'lucide-react'
import { PageHeader, Note } from '../components/PageHeader'
import { CodeTag, KV, Metric, Section } from '../components/settings'
import { useToast } from '../components/toast'
import {
  Badge,
  Button,
  Input,
  Segmented,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '../components/ui'

const BATCHES = [
  { id: 'B-20261215-06', range: 'seq 5,901 – 6,000', count: 100, signedAt: '12-15 14:30', signer: '密钥 MK-AUDIT-01', ok: true },
  { id: 'B-20261215-05', range: 'seq 5,801 – 5,900', count: 100, signedAt: '12-15 13:30', signer: '密钥 MK-AUDIT-01', ok: true },
  { id: 'B-20261215-04', range: 'seq 5,701 – 5,800', count: 100, signedAt: '12-15 12:30', signer: '密钥 MK-AUDIT-01', ok: true },
  { id: 'B-20261215-03', range: 'seq 5,601 – 5,700', count: 100, signedAt: '12-15 11:30', signer: '密钥 MK-AUDIT-01', ok: true },
]

export function AuditChainPage() {
  const toast = useToast()
  const [range, setRange] = useState<'全量' | '区间'>('区间')
  const [from, setFrom] = useState('5901')
  const [to, setTo] = useState('6000')
  const [state, setState] = useState<'idle' | 'running' | 'ok' | 'broken'>('idle')

  const run = (kind: 'ok' | 'broken' = 'ok') => {
    setState('running')
    window.setTimeout(() => setState(kind), 1000)
  }

  return (
    <>
      <PageHeader
        title="审计链校验"
        desc="AUDIT-03 · 每条记录与前序记录做 SM3 链式哈希，按批 SM2 签名；提供全量/区间校验并输出断链位置。"
        badge={<Badge variant="outline">PN-AUDIT-03</Badge>}
        actions={
          <Button size="sm" variant="outline" onClick={() => toast('校验报告已导出（含断链位置与影响范围）')}>
            <FileSearch size={13} /> 导出校验报告
          </Button>
        }
      />

      <Note label="只追加">
        审计库独立、只追加；审计员与系统管理员均无删除权限，任何界面不出现「删除审计」入口（AUDIT-04）。
        校验过程本身也写入审计。
      </Note>

      <div className="mb-3 grid gap-2 md:grid-cols-4">
        <Metric label="最新序号" value="6,000" sub="seq 6000" tone="brand" />
        <Metric label="链头哈希" value={<span className="font-mono text-[12px]">8f3a…c721</span>} sub="SM3" />
        <Metric label="最近批次签名" value={<span className="font-mono text-[12px]">B-…-06</span>} sub="SM2 · 14:30" tone="ok" />
        <Metric label="待校验" value="0" sub="全部批次已签名" />
      </div>

      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_360px]">
        <Section title="校验范围" desc="全量校验耗时较长；区间校验用于测评抽样">
          <div className="flex flex-wrap items-end gap-3">
            <Segmented
              size="sm"
              value={range}
              onChange={(v) => setRange(v)}
              options={[
                { value: '全量', label: '全量' },
                { value: '区间', label: '区间' },
              ]}
            />
            {range === '区间' && (
              <>
                <label className="block">
                  <span className="mb-1 block text-[11px] text-muted">起始 seq</span>
                  <Input value={from} onChange={(e) => setFrom(e.target.value)} className="h-8 w-[110px]" />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[11px] text-muted">结束 seq</span>
                  <Input value={to} onChange={(e) => setTo(e.target.value)} className="h-8 w-[110px]" />
                </label>
              </>
            )}
            <Button size="sm" onClick={() => run('ok')} disabled={state === 'running'}>
              {state === 'running' ? <Loader2 size={13} className="animate-spin" /> : <Play size={13} />}
              开始校验
            </Button>
            <Button size="sm" variant="ghost" onClick={() => run('broken')} disabled={state === 'running'}>
              原型：模拟断链
            </Button>
          </div>

          {state === 'running' && (
            <div className="rounded-[8px] border border-line bg-surface2/60 p-3">
              <div className="mb-1 text-[11.5px] text-muted">正在计算 SM3 链式哈希并校验 SM2 批次签名…</div>
              <div className="h-1.5 overflow-hidden rounded-full bg-surface2">
                <div className="h-full w-1/2 animate-pulse rounded-full bg-brand" />
              </div>
            </div>
          )}

          {state === 'ok' && (
            <div className="flex items-start gap-2 rounded-[8px] border border-[color:var(--ok)]/30 bg-okweak px-3 py-2.5 text-[12px] text-[color:var(--ok)]">
              <CheckCircle2 size={14} className="mt-0.5" />
              <div>
                <div className="font-medium">校验通过：1,000 条记录，链完整、签名有效</div>
                <div className="mt-0.5 opacity-90">范围 seq 5901–6000；批次 B-…-04 ~ B-…-06；耗时 1.2s。</div>
              </div>
            </div>
          )}

          {state === 'broken' && (
            <div className="flex items-start gap-2 rounded-[8px] border border-[color:var(--danger)]/30 bg-dangerweak px-3 py-2.5 text-[12px] text-[color:var(--danger)]">
              <AlertTriangle size={14} className="mt-0.5" />
              <div>
                <div className="font-medium">校验失败：seq 5,942 断链</div>
                <div className="mt-0.5 opacity-90">
                  该条记录前序哈希不匹配，影响 seq 5942–6000（59 条）；批次签名仍有效，疑似库内单条篡改。
                  建议立即隔离审计库、导出报告并通知审计员。
                </div>
              </div>
            </div>
          )}

          <div className="rounded-[8px] border border-line p-3">
            <div className="mb-2 flex items-center gap-1.5 text-[12.5px] font-medium text-ink">
              <ShieldCheck size={13} className="text-brand" /> 链结构
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[11.5px] text-muted">
              <CodeTag>hash(n) = SM3(hash(n-1) + content)</CodeTag>
              <span>→</span>
              <CodeTag>batch sign = SM2(链头)</CodeTag>
              <span>→</span>
              <CodeTag>可选时间戳</CodeTag>
            </div>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              <KV k="哈希算法" v="SM3（GB/T 32905）" />
              <KV k="签名算法" v="SM2（GB/T 32918）" />
              <KV k="签名密钥" v="MK-AUDIT-01 · 仅签名，不可导出" />
              <KV k="时间戳" v={<Badge variant="outline">未启用（可选）</Badge>} />
            </div>
          </div>
        </Section>

        <Section title="最近批次" desc="每 100 条签名一次">
          <div className="space-y-2">
            {BATCHES.map((b) => (
              <div key={b.id} className="rounded-[8px] border border-line px-2.5 py-2">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[11px] text-ink2">{b.id}</span>
                  <Badge variant={b.ok ? 'ok' : 'danger'}>{b.ok ? '有效' : '异常'}</Badge>
                </div>
                <div className="mt-0.5 text-[10.5px] text-muted2">{b.range} · {b.count} 条</div>
                <div className="text-[10.5px] text-muted2">{b.signedAt} · {b.signer}</div>
              </div>
            ))}
          </div>
        </Section>
      </div>

      <Section title="校验记录" desc="每次校验写入审计（审计自身操作）" className="mt-3">
        <div className="overflow-hidden rounded-[8px] border border-line">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-[130px]">时间</TableHead>
                <TableHead>范围</TableHead>
                <TableHead className="w-[100px]">耗时</TableHead>
                <TableHead className="w-[100px]">结果</TableHead>
                <TableHead className="w-[120px]">操作人</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {[
                ['12-15 14:35', 'seq 5901–6000', '1.2s', '通过', '赵一鸣'],
                ['12-14 09:00', '全量（5,401 条）', '4.8s', '通过', '赵一鸣'],
                ['12-13 09:00', '全量（5,201 条）', '4.6s', '通过', '赵一鸣'],
              ].map((r) => (
                <TableRow key={r[0]}>
                  <TableCell className="text-[11.5px] text-ink2">{r[0]}</TableCell>
                  <TableCell className="text-[11.5px] text-muted">{r[1]}</TableCell>
                  <TableCell className="text-[11.5px] text-muted">{r[2]}</TableCell>
                  <TableCell><Badge variant="ok">{r[3]}</Badge></TableCell>
                  <TableCell className="text-[11.5px] text-muted">{r[4]}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </Section>
    </>
  )
}
