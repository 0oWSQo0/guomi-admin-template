import { useState } from 'react'
import { AlertTriangle, Cpu, KeyRound, Server, ShieldCheck, Zap } from 'lucide-react'
import { PageHeader, Note } from '../components/PageHeader'
import { KV, Metric, Section, ToggleRow } from '../components/settings'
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
  Segmented,
  StatusDot,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '../components/ui'
import { recordAudit } from '../lib/adminStore'

const DEVICES = [
  { name: 'HSM-01（主）', vendor: '江南天安', model: 'SJJ1601', addr: '10.20.9.11:9000', state: '在线', latency: '3 ms', slots: '64 / 128', fw: 'V3.2.1' },
  { name: 'HSM-02（备）', vendor: '江南天安', model: 'SJJ1601', addr: '10.20.9.12:9000', state: '在线', latency: '4 ms', slots: '64 / 128', fw: 'V3.2.1' },
  { name: '软密码库', vendor: '—', model: 'Software Provider', addr: 'local', state: '仅开发/测试', latency: '—', slots: '—', fw: '1.4.0' },
]

export function CryptoServicePage() {
  const toast = useToast()
  const [mode, setMode] = useState<'hardware' | 'software'>('hardware')
  const [production, setProduction] = useState(true)
  const [confirm, setConfirm] = useState(false)
  const [testing, setTesting] = useState(false)

  const trySoftware = (v: 'hardware' | 'software') => {
    if (v === 'software') {
      if (production) {
        toast('生产模式拒绝软件密码实现（OPS-08）')
        return
      }
      setConfirm(true)
      return
    }
    setMode('hardware')
  }

  const switchSoftware = () => {
    setMode('software')
    setConfirm(false)
    recordAudit({
      action: '切换密码服务模式为软件实现',
      type: '密钥',
      target: '密码服务模式',
      result: '成功',
      risk: '高',
      detail: {
        summary: '非生产环境显式开启软件实现，需二次确认并触发审计告警。',
        before: { 模式: '硬件优先' },
        after: { 模式: '软件实现（仅开发/测试）' },
        approval: '二次确认：已勾选知悉风险',
      },
    })
    toast('已切换为软件实现（非生产），已触发审计告警')
  }

  return (
    <>
      <PageHeader
        title="密码服务与设备"
        desc="CRYPTO-02 / CRYPTO-03 · 硬件优先；软实现须显式开关且生产禁用；展示设备健康与算法能力。"
        badge={
          <div className="flex gap-1.5">
            <Badge variant="outline">PN-CRYPTO-01</Badge>
            <Badge variant="danger">高风险</Badge>
          </div>
        }
        actions={
          <Button size="sm" variant="outline" onClick={() => { setTesting(true); window.setTimeout(() => { setTesting(false); toast('设备连通与密钥槽检测通过') }, 800) }}>
            <Zap size={13} className={testing ? 'animate-pulse' : undefined} /> 连接测试
          </Button>
        }
      />

      <Note label="国密拆分">
        不设统一「国密开关」：密码服务模式（本页）、传输模式（PN-NET-01）、UKey 策略（PN-AUTH-03）是三个独立控件。
        生产环境默认禁用软件实现。
      </Note>

      <div className="mb-3 grid gap-2 md:grid-cols-4">
        <Metric label="当前模式" value={mode === 'hardware' ? '硬件优先' : '软件实现'} sub={production ? '生产模式' : '开发/测试'} tone={mode === 'hardware' ? 'ok' : 'danger'} />
        <Metric label="在线设备" value="2 / 2" sub="主备均可达" tone="brand" />
        <Metric label="密钥槽" value="64 / 128" sub="主设备" />
        <Metric label="平均时延" value="3.5 ms" sub="SM2 签名" />
      </div>

      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_360px]">
        <Section title="密码服务模式" desc="切换需二次确认；生产环境选择软实现直接拒绝">
          <div className="flex flex-wrap items-center gap-3">
            <Segmented
              size="sm"
              value={mode}
              onChange={trySoftware}
              options={[
                { value: 'hardware', label: '硬件优先（推荐）' },
                { value: 'software', label: '软件实现（仅开发/测试）' },
              ]}
            />
            <label className="flex items-center gap-2 text-[11.5px] text-muted">
              <input type="checkbox" checked={production} onChange={(e) => setProduction(e.target.checked)} />
              生产模式（原型开关）
            </label>
          </div>
          <div className="rounded-[8px] border border-line bg-surface2/60 p-3 text-[11.5px] leading-5 text-muted">
            标准生产形态：Go 应用 ×2 + Redis + 密码机 ×2 + MariaDB 11.4 主备 + 独立审计库。
            密码机厂商待定（PRD 5.5），原型用示例设备占位。
          </div>
          <div className="grid gap-2 sm:grid-cols-3">
            {[
              ['SM2', '签名 / 验签 / 加密', true],
              ['SM3', '摘要 / HMAC', true],
              ['SM4', '对称加解密', true],
              ['SM9', '标识密码', false],
              ['ZUC', '序列密码', false],
              ['RSA/SHA', '兼容算法', true],
            ].map(([alg, use, ok]) => (
              <div key={String(alg)} className="rounded-[8px] border border-line px-2.5 py-2">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[12px] text-ink">{alg}</span>
                  <Badge variant={ok ? 'ok' : 'outline'}>{ok ? '支持' : '未启用'}</Badge>
                </div>
                <div className="text-[10.5px] text-muted2">{use}</div>
              </div>
            ))}
          </div>
        </Section>

        <Section title="接口与合规" desc="标准接口对接，不生产密码硬件">
          <div className="space-y-2">
            <KV k="接口标准" v="SDF / PKCS#11" />
            <KV k="密钥隔离" v="密钥不出设备，界面不可见明文" />
            <KV k="双活" v="主备自动切换，会话密钥重新协商" />
            <KV k="算法合规" v="SM2 / SM3 / SM4（GB/T 32918 / 32905 / 32907）" />
            <KV k="告警" v="设备离线、密钥槽不足、时延超阈值" />
          </div>
          <div className="flex items-start gap-1.5 rounded-[7px] border border-dashed border-line2 px-2.5 py-2 text-[11px] leading-4 text-muted">
            <ShieldCheck size={12} className="mt-0.5" />
            密码服务与契约变更需安全与架构双评审（PRD 版本纪律）。
          </div>
        </Section>
      </div>

      <Section title="设备列表" desc="健康状态、时延与密钥槽" className="mt-3">
        <div className="overflow-hidden rounded-[8px] border border-line">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>设备</TableHead>
                <TableHead className="w-[130px]">厂商 / 型号</TableHead>
                <TableHead className="w-[150px]">地址</TableHead>
                <TableHead className="w-[100px]">状态</TableHead>
                <TableHead className="w-[90px]">时延</TableHead>
                <TableHead className="w-[110px]">密钥槽</TableHead>
                <TableHead className="w-[90px]">固件</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {DEVICES.map((d) => (
                <TableRow key={d.name}>
                  <TableCell>
                    <div className="flex items-center gap-1.5 text-[12px] text-ink">
                      {d.name.includes('软') ? <Cpu size={12} /> : <Server size={12} />}
                      {d.name}
                    </div>
                  </TableCell>
                  <TableCell className="text-[11.5px] text-muted">{d.vendor}<div className="text-[10.5px] text-muted2">{d.model}</div></TableCell>
                  <TableCell className="font-mono text-[11px] text-muted">{d.addr}</TableCell>
                  <TableCell>
                    <span className="inline-flex items-center gap-1 text-[11.5px]">
                      <StatusDot tone={d.state === '在线' ? 'ok' : 'warn'} />
                      <span className={d.state === '在线' ? 'text-ink2' : 'text-[color:var(--warn)]'}>{d.state}</span>
                    </span>
                  </TableCell>
                  <TableCell className="text-[11.5px] text-muted">{d.latency}</TableCell>
                  <TableCell className="text-[11.5px] text-muted">{d.slots}</TableCell>
                  <TableCell className="text-[11.5px] text-muted">{d.fw}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
        <ToggleRow
          label="设备离线自动告警"
          hint="连续 3 次心跳失败触发告警并切换备机"
          checked
          onChange={() => {}}
        />
      </Section>

      <Dialog open={confirm} onOpenChange={setConfirm}>
        <DialogContent className="sm:max-w-[460px]">
          <DialogHeader>
            <DialogTitle>切换为软件密码实现？</DialogTitle>
            <DialogDescription>高风险操作，仅允许在开发/测试环境使用。</DialogDescription>
          </DialogHeader>
          <div className="flex items-start gap-2 rounded-[8px] border border-[color:var(--danger)]/30 bg-dangerweak px-3 py-2.5 text-[11.5px] text-[color:var(--danger)]">
            <AlertTriangle size={14} className="mt-0.5 shrink-0" />
            <div>
              软件实现不满足生产密码合规要求；切换后立即触发审计告警，并在首页显示风险提示。
              确认前请再次核对当前环境标识。
            </div>
          </div>
          <DialogFooter>
            <Button size="sm" variant="outline" onClick={() => setConfirm(false)}>取消</Button>
            <Button size="sm" variant="destructive" onClick={switchSoftware}>
              <KeyRound size={13} /> 确认切换
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
