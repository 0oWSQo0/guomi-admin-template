import { useEffect, useState, type ReactNode } from 'react'
import { Droplets, ShieldCheck } from 'lucide-react'
import {
  Badge,
  Button,
  Checkbox,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
} from './ui'
import { useToast } from './toast'
import { approvalsStore, nextId, nowStamp, recordAudit } from '../lib/adminStore'
import { getCurrentUser } from '../lib/mock'

export type ExportPreset = {
  target: string
  scope: string
  rows: number
  fields: string[]
  risk: '中' | '高'
}

/**
 * 敏感导出审批（DATA-05 / AUDIT-02）：
 * 申请 → 审批人复核（双人复核，申请人不得审批本人） → 生成带水印文件。
 * R2 只交付审批门槛与留痕；完整导出中心在 R4 的 PN-DATA-03。
 */
export function ExportRequestDialog({
  open,
  onOpenChange,
  preset,
}: {
  open: boolean
  onOpenChange: (v: boolean) => void
  preset: ExportPreset
}) {
  const toast = useToast()
  const me = getCurrentUser()
  const [purpose, setPurpose] = useState('')
  const [recipient, setRecipient] = useState('')
  const [approver, setApprover] = useState('赵一鸣（审计员）')
  const [ack, setAck] = useState(false)

  useEffect(() => {
    if (!open) {
      setPurpose('')
      setRecipient('')
      setAck(false)
    }
  }, [open])

  const submit = () => {
    const id = nextId('EX')
    const event = recordAudit({
      action: '提交敏感导出申请',
      type: '导出',
      target: `${preset.target}（${preset.scope}）`,
      result: '待审批',
      risk: preset.risk,
      detail: {
        summary: `导出 ${preset.rows} 条，含敏感字段：${preset.fields.join('、')}；用途：${purpose || '未填写'}。`,
        before: { 审批状态: '无', 导出文件: '未生成' },
        after: { 审批状态: '待审批', 审批人: approver },
        sensitive: preset.fields.filter((f) => /手机号|身份证|薪资|口令|IP/.test(f)),
        approval: `双人复核：申请人 ${me.name} 不得审批本人导出`,
      },
    })
    approvalsStore.set((prev) => [
      {
        id,
        applicant: me.name,
        applicantRole: me.roleName,
        requestedAt: nowStamp().slice(0, 16),
        target: preset.target,
        scope: preset.scope,
        rows: preset.rows,
        fields: preset.fields,
        purpose: purpose || '未填写',
        risk: preset.risk,
        status: '待审批',
        watermark: true,
        auditId: event.id,
      },
      ...prev,
    ])
    toast('导出申请已提交，等待审批（已记审计）')
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[560px]">
        <DialogHeader>
          <DialogTitle>导出申请（敏感数据需审批）</DialogTitle>
          <DialogDescription>
            DATA-05 / AUDIT-02：审批通过后才生成文件，文件带「账号 · 时间 · IP」水印；条数与查询条件一并留痕。
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 px-4 py-3">
          <div className="grid grid-cols-2 gap-3 rounded-[8px] border border-line bg-surface2/50 p-2.5 text-[12px]">
            <Info label="导出对象" value={preset.target} />
            <Info label="范围" value={preset.scope} />
            <Info label="条数" value={`${preset.rows} 条`} />
            <Info
              label="敏感级别"
              value={<Badge variant={preset.risk === '高' ? 'danger' : 'warn'}>{preset.risk}</Badge>}
            />
          </div>

          <div>
            <Label className="text-[12px] text-muted">包含字段</Label>
            <div className="mt-1 flex flex-wrap gap-1">
              {preset.fields.map((f) => (
                <Badge key={f} variant="outline">
                  {f}
                </Badge>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-[12px] text-muted">接收人</Label>
              <Input value={recipient} onChange={(e) => setRecipient(e.target.value)} placeholder="姓名 / 工号" />
            </div>
            <div className="space-y-1">
              <Label className="text-[12px] text-muted">审批人（双人复核）</Label>
              <Select value={approver} onValueChange={setApprover}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="赵一鸣（审计员）">赵一鸣（审计员）</SelectItem>
                  <SelectItem value="王斯羽（安全管理员）">王斯羽（安全管理员）</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-1">
            <Label className="text-[12px] text-muted">导出用途（必填，写入审计）</Label>
            <Textarea value={purpose} onChange={(e) => setPurpose(e.target.value)} placeholder="如：等保测评证据包 / 月度审计复盘" />
          </div>

          <div className="flex items-start gap-2 rounded-[8px] border border-dashed border-line2 bg-surface2/50 p-2.5">
            <Droplets size={14} className="mt-0.5 text-brand" />
            <div className="text-[11.5px] leading-5 text-muted">
              水印预览：<span className="text-ink">{me.name}</span> · {nowStamp().slice(0, 10)} · 10.20.3.22
              <div className="text-[11px] text-muted2">水印在导出文件中平铺，不可关闭；截图与二次分发可追溯。</div>
            </div>
          </div>

          <label className="flex items-start gap-2 text-[11.5px] leading-5 text-ink2">
            <Checkbox checked={ack} onCheckedChange={(v) => setAck(!!v)} className="mt-[2px]" />
            我确认导出范围符合最小必要原则，并知悉本次申请与审批过程将写入审计，不可删除。
          </label>
        </div>

        <DialogFooter>
          <Button size="sm" variant="outline" onClick={() => onOpenChange(false)}>
            取消
          </Button>
          <Button size="sm" disabled={!ack || !purpose.trim()} onClick={submit}>
            <ShieldCheck size={13} /> 提交审批
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function Info({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div>
      <div className="text-[10.5px] text-muted2">{label}</div>
      <div className="mt-0.5 text-[12px] text-ink">{value}</div>
    </div>
  )
}
