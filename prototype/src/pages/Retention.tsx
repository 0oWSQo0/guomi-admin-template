import { useState } from 'react'
import { Archive, AlertTriangle, Database, Download, HardDrive, RotateCcw } from 'lucide-react'
import { PageHeader, Note } from '../components/PageHeader'
import { FormRow, KV, Metric, Section } from '../components/settings'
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
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '../components/ui'

const ARCHIVES = [
  { id: 'AR-2026-12', range: '2025-01-01 ~ 2025-06-30', count: '1,284,392', size: '18.4 GB', at: '2026-07-01 02:00', status: '已完成', hash: 'SM3 4c1a…9f' },
  { id: 'AR-2026-06', range: '2024-07-01 ~ 2024-12-31', count: '1,105,220', size: '15.8 GB', at: '2026-01-01 02:00', status: '已完成', hash: 'SM3 7be2…31' },
  { id: 'AR-2025-12', range: '2024-01-01 ~ 2024-06-30', count: '982,144', size: '13.2 GB', at: '2025-07-01 02:00', status: '已完成', hash: 'SM3 91cd…7a' },
]

export function RetentionPage() {
  const toast = useToast()
  const [online, setOnline] = useState(180)
  const [years, setYears] = useState(3)
  const [media, setMedia] = useState('worm')
  const [restore, setRestore] = useState<(typeof ARCHIVES)[number] | null>(null)
  const [dirty, setDirty] = useState(false)
  const issue = online < 180 ? '在线留存不得低于 180 天' : years < 1 ? '归档年限至少 1 年' : ''

  return (
    <>
      <PageHeader
        title="留存与归档"
        desc="AUDIT-05 · 在线留存不低于 180 天；到期归档到不可变存储并可检索。归档年限 3 年可配（v0.2.1，最终以合同与测评口径为准）。"
        badge={<Badge variant="outline">PN-AUDIT-04</Badge>}
        actions={
          <Button
            size="sm"
            disabled={!dirty || !!issue}
            onClick={() => {
              setDirty(false)
              toast('留存策略已保存（已记审计）')
            }}
          >
            保存策略
          </Button>
        }
      />

      <Note label="归档介质" tone="warn">
        PRD 只要求「不可变存储、可检索」，未给介质枚举（WORM / 对象存储 / 离线磁带）。此处按 WORM 示例展示，
        正式口径待产品经理与测评机构确认。
      </Note>

      <div className="mb-3 grid gap-2 md:grid-cols-4">
        <Metric label="在线日志" value="180 天" sub="约 2,416,882 条" tone="brand" />
        <Metric label="归档总量" value="47.4 GB" sub="3 个归档批次" />
        <Metric label="归档年限" value={`${years} 年`} sub="可配置" tone="ok" />
        <Metric label="存储余量" value="62%" sub="不可变存储 200 GB" />
      </div>

      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_360px]">
        <Section title="留存策略" desc="低于下限禁止保存；修改需二次确认并记录前后值">
          <div className="grid gap-3 md:grid-cols-2">
            <FormRow label="在线留存（天）" hint="≥ 180，满足不少于 6 个月" error={online < 180 ? issue : undefined}>
              <Input type="number" value={online} onChange={(e) => { setOnline(Number(e.target.value) || 0); setDirty(true) }} />
            </FormRow>
            <FormRow label="归档年限（年）" hint="v0.2.1 定值：3 年可配" error={years < 1 ? issue : undefined}>
              <Input type="number" value={years} onChange={(e) => { setYears(Number(e.target.value) || 0); setDirty(true) }} />
            </FormRow>
            <FormRow label="归档介质" hint="PRD 未给枚举，示例值">
              <Select value={media} onValueChange={(v) => { setMedia(v); setDirty(true) }}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="worm">WORM 不可变存储</SelectItem>
                  <SelectItem value="object">对象存储（合规桶）</SelectItem>
                  <SelectItem value="tape">离线磁带</SelectItem>
                </SelectContent>
              </Select>
            </FormRow>
            <FormRow label="归档周期" hint="默认每半年一次，到期自动触发">
              <Select defaultValue="half" onValueChange={() => setDirty(true)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="half">每半年</SelectItem>
                  <SelectItem value="quarter">每季度</SelectItem>
                  <SelectItem value="year">每年</SelectItem>
                </SelectContent>
              </Select>
            </FormRow>
          </div>
          <div className="rounded-[8px] border border-line bg-surface2/60 p-3">
            <KV k="归档内容" v="操作审计、认证日志、链哈希与批次签名；不含密钥明文" />
            <KV k="检索方式" v="归档索引 + 按人 / 时间 / 类型 / 结果；恢复需审批" />
            <KV k="合规口径" v="在线 ≥ 180 天；归档 3 年（合同与测评口径优先）" />
          </div>
        </Section>

        <Section title="存储占用" desc="按批次与冷热分层">
          <div className="space-y-2.5">
            {[
              ['在线（热）', 38, '184 万条'],
              ['归档（不可变）', 47, '3 个批次'],
              ['备份', 15, '每日增量'],
            ].map(([label, pct, sub]) => (
              <div key={String(label)}>
                <div className="flex items-center justify-between text-[11.5px]">
                  <span className="text-ink2">{label}</span>
                  <span className="text-muted2">{sub}</span>
                </div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface2">
                  <div className="h-full rounded-full bg-brand" style={{ width: `${pct}%` }} />
                </div>
              </div>
            ))}
          </div>
          <div className="mt-2 flex items-start gap-1.5 text-[11px] leading-4 text-muted">
            <HardDrive size={12} className="mt-0.5" />
            审计库独立部署；在线库只追加，任何界面不提供删除入口。
          </div>
        </Section>
      </div>

      <Section title="归档批次" desc="归档可检索；恢复查询需审批并留痕" className="mt-3">
        <div className="overflow-hidden rounded-[8px] border border-line">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-[130px]">批次</TableHead>
                <TableHead>覆盖区间</TableHead>
                <TableHead className="w-[110px]">条数</TableHead>
                <TableHead className="w-[90px]">大小</TableHead>
                <TableHead className="w-[150px]">归档时间</TableHead>
                <TableHead className="w-[110px]">校验值</TableHead>
                <TableHead className="w-[80px]">状态</TableHead>
                <TableHead className="w-[90px]">操作</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {ARCHIVES.map((a) => (
                <TableRow key={a.id}>
                  <TableCell className="font-mono text-[11px] text-ink2">{a.id}</TableCell>
                  <TableCell className="text-[11.5px] text-muted">{a.range}</TableCell>
                  <TableCell className="text-[11.5px] text-muted">{a.count}</TableCell>
                  <TableCell className="text-[11.5px] text-muted">{a.size}</TableCell>
                  <TableCell className="text-[11.5px] text-muted">{a.at}</TableCell>
                  <TableCell className="font-mono text-[10.5px] text-muted">{a.hash}</TableCell>
                  <TableCell><Badge variant="ok">{a.status}</Badge></TableCell>
                  <TableCell>
                    <Button size="xs" variant="ghost" onClick={() => setRestore(a)}>
                      <RotateCcw size={11} /> 恢复查询
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </Section>

      <Dialog open={!!restore} onOpenChange={(o) => !o && setRestore(null)}>
        <DialogContent className="sm:max-w-[480px]">
          <DialogHeader>
            <DialogTitle>申请恢复归档查询</DialogTitle>
            <DialogDescription>{restore?.id} · {restore?.range}</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="rounded-[8px] border border-line bg-surface2/60 p-3 text-[11.5px] leading-5 text-muted">
              恢复只读查询，不还原到在线库；需审计员发起、安全管理员复核，全程留痕。预计就绪 10 分钟。
            </div>
            <div className="flex items-start gap-1.5 text-[11.5px] text-[color:var(--warn)]">
              <AlertTriangle size={13} className="mt-0.5" /> 归档数据不可修改；查询结果导出仍需走敏感导出审批。
            </div>
          </div>
          <DialogFooter>
            <Button size="sm" variant="outline" onClick={() => setRestore(null)}>取消</Button>
            <Button size="sm" onClick={() => { toast('恢复查询申请已提交（待安全管理员复核）'); setRestore(null) }}>
              提交申请
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
