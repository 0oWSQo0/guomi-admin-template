import { useState } from 'react'
import { AlertTriangle, Globe, Plus, ShieldCheck, Trash2 } from 'lucide-react'
import { PageHeader, Note } from '../components/PageHeader'
import { FormRow, KV, Metric, Section, ToggleRow } from '../components/settings'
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
  Segmented,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '../components/ui'

type Rule = { id: string; cidr: string; note: string; kind: '允许' | '拒绝' }

const INITIAL: Rule[] = [
  { id: 'r1', cidr: '10.20.0.0/16', note: '办公网', kind: '允许' },
  { id: 'r2', cidr: '10.21.8.0/24', note: '运维跳板', kind: '允许' },
  { id: 'r3', cidr: '192.168.10.0/24', note: '分支 VPN', kind: '允许' },
  { id: 'r4', cidr: '0.0.0.0/0', note: '默认拒绝（末条）', kind: '拒绝' },
]

export function TransportPage() {
  const toast = useToast()
  const [mode, setMode] = useState<'https' | 'tlcp'>('https')
  const [rules, setRules] = useState(INITIAL)
  const [addOpen, setAddOpen] = useState(false)
  const [form, setForm] = useState({ cidr: '', note: '', kind: '允许' as '允许' | '拒绝' })
  const [hsts, setHsts] = useState(true)
  const [limit, setLimit] = useState(true)

  return (
    <>
      <PageHeader
        title="传输与接入"
        desc="NET-01 / NET-02 / NET-04 / NET-06 · 标准 HTTPS 与客户网关 TLCP 共存；不提供「仅国密」强制模式；白名单与限流。"
        badge={<Badge variant="outline">PN-NET-01</Badge>}
        actions={
          <Button size="sm" variant="outline" onClick={() => toast('已执行传输配置自检：HTTPS 可用，TLCP 未启用')}>
            <ShieldCheck size={13} /> 传输自检
          </Button>
        }
      />

      <Note label="无「仅国密」">
        PRD 明确不设「仅国密」模式：无国密网关时不得以国密为由拒绝 Chrome 访问；应用层国密能力独立于传输层。
      </Note>

      <div className="mb-3 grid gap-2 md:grid-cols-4">
        <Metric label="当前模式" value={mode === 'https' ? '标准 HTTPS' : 'TLCP 共存'} sub={mode === 'https' ? 'TLS 1.3 / 1.2' : '客户网关前置'} tone={mode === 'https' ? 'ok' : 'brand'} />
        <Metric label="证书" value="传输证书" sub="2027-06-01 到期" />
        <Metric label="白名单" value={`${rules.filter((r) => r.kind === '允许').length} 条允许`} sub="末条默认拒绝" />
        <Metric label="今日拦截" value="42" sub="限流 / 非白名单" tone="warn" />
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <Section title="传输模式" desc="切换 TLCP 需客户网关配合，不纳入 V1.0 验收">
          <Segmented
            size="sm"
            value={mode}
            onChange={(v) => { setMode(v); toast(v === 'tlcp' ? '已切换为 TLCP 共存（需网关配合）' : '已切换为标准 HTTPS') }}
            options={[
              { value: 'https', label: '标准 HTTPS（默认）' },
              { value: 'tlcp', label: '客户网关 TLCP 共存' },
            ]}
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <KV k="TLS 版本" v="1.3 / 1.2（禁用 1.0 / 1.1）" />
            <KV k="加密套件" v="ECDHE-SM4-SM3（TLCP） / TLS_AES_128_GCM_SHA256" />
            <KV k="HSTS" v={hsts ? '已启用（max-age 31536000）' : '未启用'} />
            <KV k="国密位置" v="应用层（字段加密 / 签名 / 审计链）" />
          </div>
          <ToggleRow label="HSTS" hint="仅 HTTPS 生效；预加载需域名备案" checked={hsts} onChange={setHsts} />
          <div className="flex items-start gap-1.5 rounded-[7px] border border-dashed border-line2 px-2.5 py-2 text-[11px] leading-4 text-muted">
            <AlertTriangle size={12} className="mt-0.5" />
            无网关场景不得启用「仅国密」；TLCP 由客户网关终止，应用侧仍按标准 HTTPS 提供服务。
          </div>
        </Section>

        <Section title="限流与验证码" desc="按 IP / 账号 / 接口三维度">
          <ToggleRow label="接口限流" hint="登录 10 次/分钟；导出 5 次/分钟；安装 5 次/分钟" checked={limit} onChange={setLimit} />
          <div className="grid gap-3 sm:grid-cols-2">
            <FormRow label="登录限流（次/分钟）">
              <Input defaultValue="10" />
            </FormRow>
            <FormRow label="验证码触发" hint="连续失败 3 次（v0.2.1）">
              <Input defaultValue="3" />
            </FormRow>
            <FormRow label="异常速率封禁">
              <Input defaultValue="60 分钟" />
            </FormRow>
            <FormRow label="并发连接上限">
              <Input defaultValue="500" />
            </FormRow>
          </div>
          <div className="rounded-[7px] border border-line bg-surface2/60 px-2.5 py-2 text-[11px] leading-4 text-muted">
            触发限流与封禁写入认证审计；封禁状态在「会话与在线用户」可查。
          </div>
        </Section>
      </div>

      <Section
        title="IP 白名单"
        desc="末条为默认拒绝；新增需说明用途，变更记审计"
        extra={
          <Button size="xs" variant="outline" onClick={() => setAddOpen(true)}>
            <Plus size={11} /> 新增规则
          </Button>
        }
        className="mt-3"
      >
        <div className="overflow-hidden rounded-[8px] border border-line">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-[180px]">网段</TableHead>
                <TableHead>说明</TableHead>
                <TableHead className="w-[90px]">动作</TableHead>
                <TableHead className="w-[70px]">操作</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rules.map((r) => (
                <TableRow key={r.id}>
                  <TableCell className="font-mono text-[11.5px] text-ink2">{r.cidr}</TableCell>
                  <TableCell className="text-[11.5px] text-muted">{r.note}</TableCell>
                  <TableCell>
                    <Badge variant={r.kind === '允许' ? 'ok' : 'danger'}>{r.kind}</Badge>
                  </TableCell>
                  <TableCell>
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      disabled={r.cidr === '0.0.0.0/0'}
                      onClick={() => { setRules((prev) => prev.filter((x) => x.id !== r.id)); toast('规则已删除（末条默认拒绝保留）') }}
                    >
                      <Trash2 size={12} />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
        <div className="flex items-center gap-1.5 text-[11px] text-muted2">
          <Globe size={12} /> 默认仅回环/私网访问；0.0.0.0/0 拒绝规则不可删除。
        </div>
      </Section>

      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent className="sm:max-w-[440px]">
          <DialogHeader>
            <DialogTitle>新增 IP 规则</DialogTitle>
            <DialogDescription>支持 CIDR；新增允许规则会影响访问面，请填写用途。</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <Input placeholder="10.22.0.0/16" value={form.cidr} onChange={(e) => setForm({ ...form, cidr: e.target.value })} />
            <Input placeholder="用途，如 新办公区" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
            <Segmented
              size="sm"
              value={form.kind}
              onChange={(v) => setForm({ ...form, kind: v })}
              options={[
                { value: '允许', label: '允许' },
                { value: '拒绝', label: '拒绝' },
              ]}
            />
          </div>
          <DialogFooter>
            <Button size="sm" variant="outline" onClick={() => setAddOpen(false)}>取消</Button>
            <Button
              size="sm"
              disabled={!form.cidr || !form.note}
              onClick={() => {
                setRules((prev) => {
                  const last = prev[prev.length - 1]
                  return [...prev.slice(0, -1), { id: `r${Date.now()}`, ...form }, last]
                })
                setAddOpen(false)
                setForm({ cidr: '', note: '', kind: '允许' })
                toast('规则已新增（已记审计）')
              }}
            >
              新增
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
