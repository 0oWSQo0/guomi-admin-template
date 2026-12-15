import { useState } from 'react'
import { AlertTriangle, BadgeCheck, FileKey2, RefreshCw, Upload } from 'lucide-react'
import { PageHeader, Note } from '../components/PageHeader'
import { KV, Metric, Section } from '../components/settings'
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
  StatusDot,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '../components/ui'

const CERTS = [
  { cn: '管理基座签名证书', type: '签名', alg: 'SM2', issuer: 'CA-国密根 · 政务云', serial: '4A:1C:9F:02', from: '2025-06-01', to: '2027-06-01', days: 168, ocsp: '有效', owner: '本系统' },
  { cn: '管理基座加密证书', type: '加密', alg: 'SM2', issuer: 'CA-国密根 · 政务云', serial: '4A:1C:9F:03', from: '2025-06-01', to: '2027-06-01', days: 168, ocsp: '有效', owner: '本系统' },
  { cn: '审计批次验签证书', type: '签名', alg: 'SM2', issuer: 'CA-内部 · 审计', serial: '7B:22:0E:81', from: '2026-01-01', to: '2026-12-29', days: 14, ocsp: '即将到期', owner: '审计服务' },
  { cn: '旧版传输证书', type: '传输', alg: 'SM2', issuer: 'CA-国密根 · 政务云', serial: '2D:90:11:4C', from: '2024-12-01', to: '2026-12-08', days: -7, ocsp: '已吊销', owner: '历史' },
  { cn: 'HSM 设备管理证书', type: '设备', alg: 'SM2', issuer: 'CA-厂商 · 江南天安', serial: '9F:31:AA:07', from: '2026-03-01', to: '2028-03-01', days: 441, ocsp: '有效', owner: 'HSM-01/02' },
]

export function CertsPage() {
  const toast = useToast()
  const [detail, setDetail] = useState<(typeof CERTS)[number] | null>(null)
  const [importOpen, setImportOpen] = useState(false)
  const [cn, setCn] = useState('')

  return (
    <>
      <PageHeader
        title="证书管理"
        desc="CRYPTO-05 · 双证书分离（签名 / 加密）；到期前 30 / 7 / 1 天三级预警；校验证书链与 OCSP/CRL 状态。"
        badge={<Badge variant="outline">PN-CRYPTO-03</Badge>}
        actions={
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={() => toast('已刷新证书与 OCSP 状态')}>
              <RefreshCw size={13} /> 刷新状态
            </Button>
            <Button size="sm" onClick={() => setImportOpen(true)}>
              <Upload size={13} /> 导入证书
            </Button>
          </div>
        }
      />

      <Note label="证书分离">
        签名证书与加密证书必须分离，私钥不可导出；证书仅展示主题、序列号、有效期与状态。
        到期预警 30 / 7 / 1 天三级，吊销证书无法用于登录（AUTH-05 V1.1）。
      </Note>

      <div className="mb-3 grid gap-2 md:grid-cols-4">
        <Metric label="证书总数" value="12" sub="签名 5 · 加密 4 · 传输 2 · 设备 1" tone="brand" />
        <Metric label="30 天内到期" value="1" sub="审计批次验签证书" tone="warn" />
        <Metric label="已过期 / 吊销" value="1" sub="旧版传输证书" tone="danger" />
        <Metric label="OCSP 可用" value="4 / 5" sub="1 个超时" tone="ok" />
      </div>

      <Section title="证书列表" desc="到期与吊销状态影响登录与签名；替换证书需二次确认">
        <div className="overflow-hidden rounded-[8px] border border-line">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>主题（CN）</TableHead>
                <TableHead className="w-[80px]">类型</TableHead>
                <TableHead className="w-[70px]">算法</TableHead>
                <TableHead className="w-[180px]">颁发者</TableHead>
                <TableHead className="w-[120px]">有效期至</TableHead>
                <TableHead className="w-[110px]">剩余</TableHead>
                <TableHead className="w-[92px]">状态</TableHead>
                <TableHead className="w-[78px]">操作</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {CERTS.map((c) => (
                <TableRow key={c.serial}>
                  <TableCell>
                    <div className="flex items-center gap-1.5 text-[12px] text-ink">
                      <FileKey2 size={12} className="text-muted2" /> {c.cn}
                    </div>
                    <div className="font-mono text-[10.5px] text-muted2">{c.serial} · {c.owner}</div>
                  </TableCell>
                  <TableCell>
                    <Badge variant={c.type === '签名' ? 'brand' : c.type === '加密' ? 'ok' : 'outline'}>{c.type}</Badge>
                  </TableCell>
                  <TableCell className="text-[11.5px] text-muted">{c.alg}</TableCell>
                  <TableCell className="text-[11.5px] text-muted">{c.issuer}</TableCell>
                  <TableCell className="text-[11.5px] text-muted">{c.to}</TableCell>
                  <TableCell>
                    <span className={c.days < 0 ? 'text-[11.5px] text-[color:var(--danger)]' : c.days <= 30 ? 'text-[11.5px] text-[color:var(--warn)]' : 'text-[11.5px] text-muted'}>
                      {c.days < 0 ? `已过期 ${-c.days} 天` : `${c.days} 天`}
                    </span>
                  </TableCell>
                  <TableCell>
                    <span className="inline-flex items-center gap-1 text-[11.5px]">
                      <StatusDot tone={c.ocsp === '有效' ? 'ok' : c.ocsp === '即将到期' ? 'warn' : 'danger'} />
                      <span className={c.ocsp === '有效' ? 'text-ink2' : 'text-[color:var(--warn)]'}>{c.ocsp}</span>
                    </span>
                  </TableCell>
                  <TableCell>
                    <Button size="xs" variant="ghost" onClick={() => setDetail(c)}>详情</Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </Section>

      <Dialog open={!!detail} onOpenChange={(o) => !o && setDetail(null)}>
        <DialogContent className="sm:max-w-[500px]">
          <DialogHeader>
            <DialogTitle>证书详情</DialogTitle>
            <DialogDescription>{detail?.cn}</DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <KV k="类型 / 算法" v={`${detail?.type} · ${detail?.alg}`} />
            <KV k="序列号" v={detail?.serial ?? '—'} mono />
            <KV k="颁发者" v={detail?.issuer ?? '—'} />
            <KV k="有效期" v={`${detail?.from} ~ ${detail?.to}`} />
            <KV k="OCSP" v={detail?.ocsp ?? '—'} />
            <KV k="证书链" v={<span className="flex items-center gap-1 text-[color:var(--ok)]"><BadgeCheck size={12} /> 完整（终端 → 中间 → 根）</span>} />
            <KV k="私钥" v="不可导出；由 HSM 保护" />
          </div>
          {detail && detail.days <= 30 && (
            <div className="flex items-start gap-2 rounded-[8px] border border-[color:var(--warn)]/40 bg-warnweak px-3 py-2 text-[11.5px] text-[color:var(--warn)]">
              <AlertTriangle size={13} className="mt-0.5" />
              距到期 {Math.max(0, detail.days)} 天，已触发 30 / 7 / 1 天预警；请提前续期并替换。
            </div>
          )}
          <DialogFooter>
            <Button size="sm" variant="outline" onClick={() => setDetail(null)}>关闭</Button>
            <Button size="sm" onClick={() => toast('续期申请已提交（需安全管理员复核）')}>申请续期</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={importOpen} onOpenChange={setImportOpen}>
        <DialogContent className="sm:max-w-[440px]">
          <DialogHeader>
            <DialogTitle>导入证书</DialogTitle>
            <DialogDescription>仅支持 SM2 证书；私钥必须由 HSM 生成或导入，不落盘。</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <Input placeholder="证书主题（CN）" value={cn} onChange={(e) => setCn(e.target.value)} />
            <div className="rounded-[8px] border border-dashed border-line2 px-3 py-6 text-center text-[11.5px] text-muted2">
              拖入 .cer / .pem 文件，或点击选择（原型占位）
            </div>
          </div>
          <DialogFooter>
            <Button size="sm" variant="outline" onClick={() => setImportOpen(false)}>取消</Button>
            <Button size="sm" onClick={() => { toast('证书已导入并校验证书链（原型）'); setImportOpen(false) }}>导入并校验</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
