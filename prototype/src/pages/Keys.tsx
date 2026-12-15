import { useState } from 'react'
import { AlertTriangle, KeyRound, Lock, RefreshCw, ShieldAlert } from 'lucide-react'
import { PageHeader, Note } from '../components/PageHeader'
import { CodeTag, KV, Metric, Section } from '../components/settings'
import { useToast } from '../components/toast'
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '../components/ui'
import { recordAudit } from '../lib/adminStore'

type KeyRow = {
  alias: string
  layer: '根密钥' | '主密钥' | '数据密钥'
  usage: string
  version: string
  created: string
  rotateDue: string
  state: '启用' | '轮换中' | '已归档' | '待销毁'
  days: number
}

const KEYS: KeyRow[] = [
  { alias: 'MK-ROOT-01', layer: '根密钥', usage: '密钥加密', version: 'v1', created: '2025-01-01', rotateDue: '2028-01-01', state: '启用', days: 747 },
  { alias: 'MK-AUDIT-01', layer: '主密钥', usage: '审计链签名', version: 'v2', created: '2026-03-01', rotateDue: '2027-03-01', state: '启用', days: 76 },
  { alias: 'MK-CRYPTO-02', layer: '主密钥', usage: '字段加密', version: 'v3', created: '2025-12-01', rotateDue: '2026-12-01', state: '轮换中', days: -14 },
  { alias: 'MK-CERT-01', layer: '主密钥', usage: '证书私钥保护', version: 'v1', created: '2026-06-01', rotateDue: '2027-06-01', state: '启用', days: 168 },
  { alias: 'DK-USER-PHONE', layer: '数据密钥', usage: '手机号字段', version: 'v4', created: '2026-11-01', rotateDue: '2027-11-01', state: '启用', days: 321 },
  { alias: 'DK-AUDIT-BATCH', layer: '数据密钥', usage: '审计批次', version: 'v2', created: '2026-02-01', rotateDue: '2027-02-01', state: '启用', days: 48 },
  { alias: 'MK-OLD-01', layer: '主密钥', usage: '历史数据解密', version: 'v1', created: '2024-01-01', rotateDue: '2025-01-01', state: '已归档', days: -350 },
]

export function KeysPage() {
  const toast = useToast()
  const [target, setTarget] = useState<KeyRow | null>(null)
  const [detail, setDetail] = useState<KeyRow | null>(null)
  const [ack, setAck] = useState(false)

  const rotate = () => {
    if (!target) return
    recordAudit({
      action: '提交密钥轮换申请',
      type: '密钥',
      target: `${target.alias}（${target.layer}）`,
      result: '待审批',
      risk: '高',
      detail: {
        summary: '轮换需安全管理员复核；任何界面不可见密钥明文，仅展示版本与状态。',
        before: { 版本: target.version, 状态: target.state },
        after: { 版本: `${target.version} → 待生成`, 状态: '轮换审批中' },
        sensitive: ['密钥材料（不可见）'],
        approval: '双人复核：申请人不得审批本人发起的轮换',
      },
    })
    toast('密钥轮换申请已提交（待安全管理员复核）')
    setTarget(null)
    setAck(false)
  }

  return (
    <>
      <PageHeader
        title="密钥管理"
        desc="CRYPTO-06 / CRYPTO-07 · 分层与用途隔离、365 天轮换、任何界面不可见明文；轮换与销毁需双人复核。"
        badge={<Badge variant="outline">PN-CRYPTO-02</Badge>}
        actions={
          <Button size="sm" variant="outline" onClick={() => toast('已刷新密钥状态')}>
            <RefreshCw size={13} /> 刷新
          </Button>
        }
      />

      <Note label="不可见明文" tone="warn">
        密钥值不可导出、不可界面查看；本页只展示别名、层级、用途、版本、状态与轮换时间。
        密钥操作全部审计并签名（AUDIT-02 / AUDIT-03）。
      </Note>

      <div className="mb-3 grid gap-2 md:grid-cols-4">
        <Metric label="密钥总数" value="38" sub="根 / 主 / 数据三层" tone="brand" />
        <Metric label="即将到期" value="2" sub="30 天内需轮换" tone="warn" />
        <Metric label="轮换中" value="1" sub="MK-CRYPTO-02" tone="warn" />
        <Metric label="已归档" value="6" sub="仅解密，不再加密" />
      </div>

      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_340px]">
        <Section title="密钥列表" desc="按层级与用途隔离；数据密钥不直接保护根密钥">
          <div className="overflow-hidden rounded-[8px] border border-line">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>别名 / 层级</TableHead>
                  <TableHead className="w-[120px]">用途</TableHead>
                  <TableHead className="w-[70px]">版本</TableHead>
                  <TableHead className="w-[130px]">轮换到期</TableHead>
                  <TableHead className="w-[90px]">状态</TableHead>
                  <TableHead className="w-[112px]">操作</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {KEYS.map((k) => (
                  <TableRow key={k.alias}>
                    <TableCell>
                      <div className="flex items-center gap-1.5 font-mono text-[11.5px] text-ink">
                        <KeyRound size={11} className="text-muted2" /> {k.alias}
                      </div>
                      <div className="text-[10.5px] text-muted2">{k.layer} · 创建 {k.created}</div>
                    </TableCell>
                    <TableCell className="text-[11.5px] text-muted">{k.usage}</TableCell>
                    <TableCell className="font-mono text-[11.5px] text-muted">{k.version}</TableCell>
                    <TableCell>
                      <div className={k.days < 0 ? 'text-[11.5px] text-[color:var(--danger)]' : k.days < 60 ? 'text-[11.5px] text-[color:var(--warn)]' : 'text-[11.5px] text-muted'}>
                        {k.rotateDue}
                        <div className="text-[10.5px] opacity-80">{k.days < 0 ? `已逾期 ${-k.days} 天` : `剩余 ${k.days} 天`}</div>
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant={k.state === '启用' ? 'ok' : k.state === '轮换中' ? 'warn' : 'outline'}>{k.state}</Badge>
                    </TableCell>
                    <TableCell className="space-x-1">
                      <Button size="xs" variant="ghost" onClick={() => setDetail(k)}>详情</Button>
                      <Button size="xs" variant="ghost" disabled={k.state !== '启用'} onClick={() => setTarget(k)}>
                        轮换
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <div className="text-[11px] text-muted2">销毁入口不在列表提供；需在密钥详情发起双人复核，且归档密钥不可销毁。</div>
        </Section>

        <Section title="密钥层级" desc="根 → 主 → 数据，逐层派生">
          <div className="space-y-2">
            {[
              ['根密钥（MK-ROOT）', 'HSM 内生成，不可导出；仅用于保护主密钥', 'ok'],
              ['主密钥（MK-*）', '按用途隔离：审计签名、字段加密、证书保护', 'brand'],
              ['数据密钥（DK-*）', '按字段/批次生成，密文含版本号与密钥标识', 'outline'],
            ].map(([t, d, tone]) => (
              <div key={String(t)} className="rounded-[8px] border border-line px-2.5 py-2">
                <div className="flex items-center gap-1.5 text-[12px] text-ink">
                  <Lock size={11} className="text-muted2" /> {t}
                  <Badge variant={tone as 'ok' | 'brand' | 'outline'}>{tone === 'ok' ? 'HSM' : tone === 'brand' ? '主' : '数据'}</Badge>
                </div>
                <div className="mt-0.5 text-[10.5px] leading-4 text-muted2">{d}</div>
              </div>
            ))}
          </div>
          <div className="rounded-[7px] border border-dashed border-line2 px-2.5 py-2 text-[11px] leading-4 text-muted">
            明文永不落盘、不进日志、不出接口；密文格式 <CodeTag>v{`{版本}`}:{`{密钥ID}`}:{`{密文}`}</CodeTag>。
          </div>
        </Section>
      </div>

      <Dialog open={!!detail} onOpenChange={(o) => !o && setDetail(null)}>
        <DialogContent className="sm:max-w-[480px]">
          <DialogHeader>
            <DialogTitle>密钥详情</DialogTitle>
            <DialogDescription>{detail?.alias} · {detail?.layer}</DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <KV k="别名" v={detail?.alias ?? '—'} mono />
            <KV k="用途" v={detail?.usage ?? '—'} />
            <KV k="版本" v={detail?.version ?? '—'} />
            <KV k="创建时间" v={detail?.created ?? '—'} />
            <KV k="轮换到期" v={detail?.rotateDue ?? '—'} />
            <KV k="状态" v={detail?.state ?? '—'} />
            <KV k="密钥材料" v={<span className="text-[color:var(--danger)]">不可见（HSM 内保护）</span>} />
          </div>
          <div className="flex items-start gap-1.5 text-[11px] text-muted">
            <ShieldAlert size={12} className="mt-0.5" /> 查看详情不记录明文，仅记录一次「查看密钥元数据」审计。
          </div>
          <DialogFooter>
            <Button size="sm" variant="outline" onClick={() => setDetail(null)}>关闭</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!target} onOpenChange={(o) => { !o && setTarget(null); setAck(false) }}>
        <DialogContent className="sm:max-w-[480px]">
          <DialogHeader>
            <DialogTitle>提交密钥轮换</DialogTitle>
            <DialogDescription>{target?.alias} · 当前 {target?.version}</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="rounded-[8px] border border-line bg-surface2/60 p-3 text-[11.5px] leading-5 text-muted">
              轮换采用「新版本加密、旧版本解密」并行策略；完成后旧版本进入归档，仅用于历史数据解密。
              需安全管理员复核，申请人不得审批本人发起的轮换。
            </div>
            <div className="flex items-start gap-1.5 text-[11.5px] text-[color:var(--warn)]">
              <AlertTriangle size={13} className="mt-0.5" /> 影响面：使用该密钥的字段 {target?.layer === '数据密钥' ? '1 个' : '多个'}；轮换期间写入不受影响。
            </div>
            <label className="flex items-center gap-1.5 text-[11.5px]">
              <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} />
              我已知悉轮换影响面
            </label>
          </div>
          <DialogFooter>
            <Button size="sm" variant="outline" onClick={() => setTarget(null)}>取消</Button>
            <Button size="sm" disabled={!ack} onClick={rotate}>提交申请</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
