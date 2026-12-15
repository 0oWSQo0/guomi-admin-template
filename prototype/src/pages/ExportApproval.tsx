import { useState } from 'react'
import { ArrowLeft, Check, Droplets, FileCheck2, ShieldCheck, X } from 'lucide-react'
import { PageHeader, Note } from '../components/PageHeader'
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Checkbox,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  StatusDot,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tabs,
  TabsList,
  TabsTrigger,
  Textarea,
} from '../components/ui'
import { useToast } from '../components/toast'
import { ToggleRow } from '../components/settings'
import { getCurrentUser } from '../lib/mock'
import { approvalsStore, nowStamp, recordAudit, useApprovals } from '../lib/adminStore'
import type { ExportApproval } from '../lib/adminStore'

export function ExportApprovalPage({ go }: { go: (p: string) => void }) {
  const approvals = useApprovals()
  const toast = useToast()
  const me = getCurrentUser()
  const [tab, setTab] = useState<'待审批' | '已通过' | '已拒绝'>('待审批')
  const [target, setTarget] = useState<{ item: ExportApproval; approve: boolean } | null>(null)
  const [opinion, setOpinion] = useState('')
  const [password, setPassword] = useState('')
  const [ack, setAck] = useState(false)

  const rows = approvals.filter((a) => a.status === tab)
  const counts = {
    待审批: approvals.filter((a) => a.status === '待审批').length,
    已通过: approvals.filter((a) => a.status === '已通过').length,
    已拒绝: approvals.filter((a) => a.status === '已拒绝').length,
  }

  const decide = () => {
    if (!target) return
    const { item, approve } = target
    const status = approve ? '已通过' : '已拒绝'
    approvalsStore.set((prev) =>
      prev.map((a) =>
        a.id === item.id
          ? { ...a, status, approver: `${me.name}（${me.roleName}）`, decidedAt: nowStamp().slice(0, 16), reason: approve ? opinion : opinion || '未填写理由' }
          : a,
      ),
    )
    recordAudit({
      action: approve ? '审批通过敏感导出' : '拒绝敏感导出',
      type: '导出',
      target: `${item.id} · ${item.target}`,
      result: approve ? '成功' : '拒绝',
      risk: '高',
      detail: {
        summary: `审批意见：${opinion || '无'}；导出 ${item.rows} 条，字段 ${item.fields.join('、')}。`,
        before: { 审批状态: '待审批' },
        after: { 审批状态: status, 审批人: `${me.name}（${me.roleName}）` },
        sensitive: item.fields.filter((f) => /手机号|身份证|薪资|IP/.test(f)),
        approval: '双人复核：申请人不得审批本人导出；审批通过后文件带水印生成',
      },
    })
    toast(approve ? '已通过，文件将带水印生成（已记审计）' : '已拒绝，申请单已关闭（已记审计）')
    setTarget(null)
    setOpinion('')
    setPassword('')
    setAck(false)
  }

  const selfApply = target?.item.applicant === me.name

  return (
    <>
      <PageHeader
        title="导出审批"
        desc="DATA-05 / AUDIT-02 · R2 交付审批门槛与留痕。敏感导出需审批 + 水印（账号 / 时间 / IP），条数与查询条件留痕；完整导出中心在 R4 的 PN-DATA-03。"
        badge={
          <div className="flex items-center gap-1.5">
            <Badge variant="outline">PN-DATA-03（R2 切片）</Badge>
            <Badge variant="danger">敏感</Badge>
          </div>
        }
        actions={
          <Button size="sm" variant="ghost" onClick={() => go('/audit')}>
            <ArrowLeft size={13} /> 返回审计
          </Button>
        }
      />

      <Note label="双人复核" tone="warn">
        申请人不得审批本人导出；通过后生成的文件平铺水印，下载行为同样记审计。拒绝理由会进入审计与申请单。
      </Note>

      <Card>
        <CardHeader className="flex-wrap gap-2">
          <div className="flex items-center gap-2">
            <CardTitle>申请单</CardTitle>
            <Badge variant="outline">待审批 {counts['待审批']}</Badge>
          </div>
          <Tabs value={tab} onValueChange={(v) => setTab(v as typeof tab)}>
            <TabsList>
              <TabsTrigger value="待审批">待审批 {counts['待审批']}</TabsTrigger>
              <TabsTrigger value="已通过">已通过 {counts['已通过']}</TabsTrigger>
              <TabsTrigger value="已拒绝">已拒绝 {counts['已拒绝']}</TabsTrigger>
            </TabsList>
          </Tabs>
        </CardHeader>

        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>申请单号</TableHead>
              <TableHead>申请人</TableHead>
              <TableHead>对象 / 范围</TableHead>
              <TableHead>条数</TableHead>
              <TableHead>敏感字段</TableHead>
              <TableHead>风险</TableHead>
              <TableHead>水印</TableHead>
              <TableHead>状态</TableHead>
              <TableHead>审批人 / 时间</TableHead>
              <TableHead className="text-right">操作</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={10} className="py-10 text-center text-[12px] text-muted">
                  当前页签没有申请单
                </TableCell>
              </TableRow>
            )}
            {rows.map((a) => (
              <TableRow key={a.id}>
                <TableCell className="font-mono text-[11px] text-ink2">{a.id}</TableCell>
                <TableCell className="text-ink2">
                  {a.applicant}
                  <div className="text-[10.5px] text-muted2">{a.applicantRole}</div>
                </TableCell>
                <TableCell className="text-muted">
                  {a.target}
                  <div className="text-[10.5px] text-muted2">{a.scope}</div>
                </TableCell>
                <TableCell className="text-muted">{a.rows}</TableCell>
                <TableCell>
                  <div className="flex max-w-[220px] flex-wrap gap-1">
                    {a.fields.slice(0, 3).map((f) => (
                      <Badge key={f} variant="outline">
                        {f}
                      </Badge>
                    ))}
                    {a.fields.length > 3 && <Badge variant="secondary">+{a.fields.length - 3}</Badge>}
                  </div>
                </TableCell>
                <TableCell>
                  <Badge variant={a.risk === '高' ? 'danger' : 'warn'}>{a.risk}</Badge>
                </TableCell>
                <TableCell>
                  <span className="flex items-center gap-1 text-[11.5px] text-muted">
                    <Droplets size={11} /> 平铺
                  </span>
                </TableCell>
                <TableCell>
                  <span className="flex items-center gap-1.5 text-[12px]">
                    <StatusDot tone={a.status === '已通过' ? 'ok' : a.status === '已拒绝' ? 'danger' : 'warn'} />
                    {a.status}
                  </span>
                </TableCell>
                <TableCell className="text-muted">
                  {a.approver ?? '—'}
                  <div className="text-[10.5px] text-muted2">{a.decidedAt ?? ''}</div>
                </TableCell>
                <TableCell className="text-right">
                  {a.status === '待审批' ? (
                    <div className="flex items-center justify-end gap-1">
                      <Button
                        size="xs"
                        variant="outline"
                        disabled={a.applicant === me.name}
                        onClick={() => setTarget({ item: a, approve: true })}
                      >
                        <Check size={12} /> 通过
                      </Button>
                      <Button
                        size="xs"
                        variant="ghost"
                        className="text-danger"
                        disabled={a.applicant === me.name}
                        onClick={() => setTarget({ item: a, approve: false })}
                      >
                        <X size={12} /> 拒绝
                      </Button>
                    </div>
                  ) : (
                    <span className="text-[11px] text-muted2">{a.reason ?? '—'}</span>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>

        <div className="flex items-center justify-between border-t border-line px-3 py-2 text-[11px] text-muted">
          <span className="flex items-center gap-1">
            <FileCheck2 size={12} /> 审批记录与审计事件一一对应（auditId）
          </span>
          <span>水印：账号 · 时间 · IP</span>
        </div>
      </Card>

      <WatermarkRules />

      <Dialog
        open={!!target}
        onOpenChange={(v) => {
          if (!v) {
            setTarget(null)
            setOpinion('')
            setPassword('')
            setAck(false)
          }
        }}
      >
        <DialogContent className="sm:max-w-[500px]">
          <DialogHeader>
            <DialogTitle>{target?.approve ? '通过导出申请' : '拒绝导出申请'}</DialogTitle>
            <DialogDescription>
              {target?.item.id} · 申请人 {target?.item.applicant}（{target?.item.applicantRole}）。审批动作会写审计并保留前后状态。
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 px-4 py-3">
            <div className="grid grid-cols-2 gap-2 rounded-[8px] border border-line bg-surface2/50 p-2.5 text-[11.5px]">
              <div>
                <div className="text-[10.5px] text-muted2">导出对象</div>
                <div className="text-ink">{target?.item.target}</div>
              </div>
              <div>
                <div className="text-[10.5px] text-muted2">条数</div>
                <div className="text-ink">{target?.item.rows} 条</div>
              </div>
              <div>
                <div className="text-[10.5px] text-muted2">用途</div>
                <div className="text-ink">{target?.item.purpose}</div>
              </div>
              <div>
                <div className="text-[10.5px] text-muted2">水印</div>
                <div className="text-ink">账号 · 时间 · IP</div>
              </div>
            </div>

            {selfApply && (
              <div className="rounded-[8px] border border-[color:var(--danger)] bg-dangerweak/50 p-2.5 text-[11.5px] text-danger">
                申请人不得审批本人导出（双人复核），该按钮已禁用。
              </div>
            )}

            <div className="space-y-1">
              <Label className="text-[12px] text-muted">审批意见</Label>
              <Textarea
                value={opinion}
                onChange={(e) => setOpinion(e.target.value)}
                placeholder={target?.approve ? '如：用途合规，同意导出并加水印' : '如：超出最小必要范围，请缩小字段'}
              />
            </div>
            <div className="space-y-1">
              <Label className="text-[12px] text-muted">审批口令复核</Label>
              <Input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="输入当前账号口令"
              />
            </div>
            <label className="flex items-start gap-2 text-[11.5px] leading-5 text-ink2">
              <Checkbox checked={ack} onCheckedChange={(v) => setAck(!!v)} className="mt-[2px]" />
              我确认已核对申请用途与字段范围；本次审批不可撤销。
            </label>
          </div>

          <DialogFooter>
            <Button size="sm" variant="outline" onClick={() => setTarget(null)}>
              取消
            </Button>
            <Button
              size="sm"
              variant={target?.approve ? 'default' : 'destructive'}
              disabled={!!selfApply || password.length < 6 || !ack}
              onClick={decide}
            >
              <ShieldCheck size={13} /> 确认{target?.approve ? '通过' : '拒绝'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}

/** R4 补全：PN-DATA-03 的水印与导出规则（只做配置与预览，不改 R2 审批逻辑） */
function WatermarkRules() {
  const toast = useToast()
  const [fields, setFields] = useState({ account: true, time: true, ip: true })
  const [flat, setFlat] = useState(true)
  const [approval, setApproval] = useState(true)
  const stamp = [
    fields.account ? 'secadmin' : '',
    fields.time ? '2026-12-15 14:20' : '',
    fields.ip ? '10.20.3.21' : '',
  ]
    .filter(Boolean)
    .join(' · ')

  return (
    <div className="mt-3">
      <Card>
        <CardHeader>
          <div>
            <CardTitle>水印与导出规则</CardTitle>
            <div className="mt-0.5 text-[11.5px] text-muted">DATA-05 · 通过审批后生成带水印文件，水印不可去除</div>
          </div>
          <Badge variant="outline">PN-DATA-03</Badge>
        </CardHeader>
        <CardContent className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
          <div className="space-y-2">
            <ToggleRow
              label="平铺水印"
              hint="按页平铺，倾斜 30°，透明度 8%"
              checked={flat}
              onChange={setFlat}
            />
            <div className="grid gap-2 sm:grid-cols-3">
              {(
                [
                  ['account', '账号'],
                  ['time', '时间'],
                  ['ip', 'IP'],
                ] as const
              ).map(([k, label]) => (
                <label key={k} className="flex items-center gap-1.5 rounded-[7px] border border-line px-2.5 py-2 text-[11.5px]">
                  <input
                    type="checkbox"
                    checked={fields[k]}
                    onChange={(e) => setFields({ ...fields, [k]: e.target.checked })}
                  />
                  水印含{label}
                </label>
              ))}
            </div>
            <ToggleRow
              label="敏感导出必须审批"
              hint="DATA-05：默认禁止批量导出个人信息；安装基线中不可关闭"
              checked={approval}
              onChange={setApproval}
              locked
            />
            <div className="flex items-center gap-2">
              <Button size="xs" variant="outline" onClick={() => toast('水印规则已保存（已记审计）')}>
                保存规则
              </Button>
              <span className="text-[11px] text-muted2">水印字段与导出条数、查询条件一并写入审计。</span>
            </div>
          </div>

          <div className="relative h-[180px] overflow-hidden rounded-[8px] border border-line bg-surface2/40 p-3">
            <div className="absolute inset-0 grid grid-cols-3 gap-6 p-3 opacity-[0.18]">
              {Array.from({ length: 12 }).map((_, i) => (
                <div key={i} className="rotate-[-24deg] whitespace-nowrap text-[10px] text-ink">
                  {stamp || '（未选择水印字段）'}
                </div>
              ))}
            </div>
            <div className="relative">
              <div className="text-[11.5px] font-medium text-ink">用户列表（脱敏）</div>
              <div className="mt-1 space-y-1 text-[10.5px] text-muted">
                <div>张** · 138****2210 · 正常</div>
                <div>孙** · 139****8871 · 正常</div>
                <div>李** · 137****0322 · 停用</div>
              </div>
              <div className="mt-2 text-[10px] text-muted2">水印预览（实际导出为 PDF / Excel 平铺）</div>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
