import { useMemo, useState, type ReactNode } from 'react'
import { motion } from 'motion/react'
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  FileCheck2,
  Filter,
  KeyRound,
  Lock,
  Search,
  ShieldCheck,
  XCircle,
} from 'lucide-react'
import { PageHeader, Note } from '../components/PageHeader'
import {
  Badge,
  Button,
  Card,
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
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
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '../components/ui'
import { ExportRequestDialog } from '../components/ExportRequestDialog'
import { useToast } from '../components/toast'
import { cn } from '../lib/utils'
import { getCurrentUser } from '../lib/mock'
import { recordAudit, useAuditEvents, useRoles } from '../lib/adminStore'
import type { AuditEvent, AuditResult, AuditType, Risk } from '../lib/adminStore'

const PAGE_SIZE = 9
const TYPES: AuditType[] = ['认证', '授权', '账号', '配置', '导出', '密钥', '审计自身']
const RESULTS: AuditResult[] = ['成功', '失败', '拒绝', '待审批']
const RISKS: Risk[] = ['低', '中', '高']

export function AuditPage({ go, tab }: { go: (p: string) => void; tab: 'op' | 'auth' }) {
  const events = useAuditEvents()
  const roles = useRoles()
  const toast = useToast()
  const me = getCurrentUser()

  const [keyword, setKeyword] = useState('')
  const [type, setType] = useState('all')
  const [result, setResult] = useState('all')
  const [risk, setRisk] = useState('all')
  const [page, setPage] = useState(1)
  const [detail, setDetail] = useState<AuditEvent | null>(null)
  const [revealed, setRevealed] = useState(false)
  const [unmaskOpen, setUnmaskOpen] = useState(false)
  const [password, setPassword] = useState('')
  const [reason, setReason] = useState('')
  const [ack, setAck] = useState(false)
  const [exportOpen, setExportOpen] = useState(false)

  const canUnmask = !!roles.find((r) => r.id === me.roleId)?.perms.includes('audit:op:unmask')

  const filtered = useMemo(() => {
    const kw = keyword.trim()
    return events.filter((e) => {
      if (tab === 'auth' ? e.type !== '认证' : e.type === '认证') return false
      if (type !== 'all' && e.type !== type) return false
      if (result !== 'all' && e.result !== result) return false
      if (risk !== 'all' && e.risk !== risk) return false
      if (!kw) return true
      return (
        e.actor.includes(kw) ||
        e.target.includes(kw) ||
        e.action.includes(kw) ||
        e.traceId.includes(kw) ||
        e.id.includes(kw)
      )
    })
  }, [events, tab, type, result, risk, keyword])

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const current = Math.min(page, totalPages)
  const rows = filtered.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE)

  const openDetail = (e: AuditEvent) => {
    setDetail(e)
    setRevealed(false)
  }

  const doUnmask = () => {
    if (!detail) return
    setRevealed(true)
    recordAudit({
      action: '查看审计明文（二次授权）',
      type: '审计自身',
      target: `事件 ${detail.id}`,
      risk: '高',
      detail: {
        summary: `授权事由：${reason}；授权方式：口令复核 + 审计权限。`,
        before: { 敏感字段: '脱敏' },
        after: { 敏感字段: '明文' },
        sensitive: detail.detail?.sensitive,
        approval: '二次授权通过 · 有效期 5 分钟',
      },
    })
    toast('已临时展示明文，本次查看已记入审计')
    setUnmaskOpen(false)
    setPassword('')
    setReason('')
    setAck(false)
  }

  return (
    <>
      <PageHeader
        title={tab === 'auth' ? '认证日志' : '操作审计'}
        desc="AUDIT-01 / AUDIT-02 · PN-AUDIT-01 / PN-AUDIT-02。列表固定 11 个字段；类型覆盖认证、授权、配置、导出、密钥与审计自身；详情含 TraceId 链路与变更前后值，敏感字段默认脱敏。"
        badge={
          <div className="flex items-center gap-1.5">
            <Badge variant="outline">PN-AUDIT-01/02</Badge>
            <Badge variant="brand">R2</Badge>
            <Badge variant="secondary">只追加</Badge>
          </div>
        }
        actions={
          <>
            <Button size="sm" variant="outline" onClick={() => go('/audit/export')}>
              <FileCheck2 size={13} /> 导出审批
            </Button>
            <Button size="sm" onClick={() => setExportOpen(true)}>
              <Download size={13} /> 导出审计
            </Button>
          </>
        }
      />

      <Note label="11 字段" tone="brand">
        事件 ID、时间、主体、角色、客体、类型、结果、IP、UA、TraceId、风险等级。审计库只追加，任何界面不出现「删除审计」入口；
        查看明文需二次授权，导出需审批（双人复核）。
      </Note>

      <Card>
        <CardHeader className="flex-wrap gap-2">
          <div className="flex items-center gap-2">
            <CardTitle>{tab === 'auth' ? '认证日志' : '审计事件'}</CardTitle>
            <Badge variant="outline">{filtered.length} 条</Badge>
          </div>
          <Tabs
            value={tab === 'auth' ? 'auth' : 'op'}
            onValueChange={(v) => go(v === 'auth' ? '/audit/auth' : '/audit')}
          >
            <TabsList>
              <TabsTrigger value="op">操作审计</TabsTrigger>
              <TabsTrigger value="auth">认证日志（AUTH-08）</TabsTrigger>
            </TabsList>
          </Tabs>
        </CardHeader>

        <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2">
          <div className="relative">
            <Search size={13} className="absolute left-2 top-1/2 -translate-y-1/2 text-muted2" />
            <Input
              value={keyword}
              onChange={(e) => {
                setKeyword(e.target.value)
                setPage(1)
              }}
              placeholder="主体 / 客体 / 事件 ID / TraceId"
              className="h-7 w-[230px] pl-7 text-[12px]"
            />
          </div>
          <Select value={type} onValueChange={(v) => { setType(v); setPage(1) }}>
            <SelectTrigger size="sm" className="w-[110px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">全部类型</SelectItem>
              {TYPES.map((t) => (
                <SelectItem key={t} value={t}>
                  {t}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={result} onValueChange={(v) => { setResult(v); setPage(1) }}>
            <SelectTrigger size="sm" className="w-[104px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">全部结果</SelectItem>
              {RESULTS.map((t) => (
                <SelectItem key={t} value={t}>
                  {t}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={risk} onValueChange={(v) => { setRisk(v); setPage(1) }}>
            <SelectTrigger size="sm" className="w-[104px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">全部风险</SelectItem>
              {RISKS.map((t) => (
                <SelectItem key={t} value={t}>
                  {t}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            size="xs"
            variant="secondary"
            onClick={() => {
              setKeyword('')
              setType('all')
              setResult('all')
              setRisk('all')
              setPage(1)
            }}
          >
            <Filter size={12} /> 重置
          </Button>
          <div className="flex-1" />
          <span className="flex items-center gap-1 text-[11px] text-muted">
            <Lock size={11} /> 详情默认脱敏 · 点击行查看详情
          </span>
        </div>

        <Table className="[&_td]:px-2 [&_th]:px-2">
          <TableHeader>
            <TableRow>
              <TableHead>事件 ID</TableHead>
              <TableHead>时间</TableHead>
              <TableHead>主体</TableHead>
              <TableHead>角色</TableHead>
              <TableHead>客体</TableHead>
              <TableHead>类型</TableHead>
              <TableHead>结果</TableHead>
              <TableHead>IP</TableHead>
              <TableHead>UA</TableHead>
              <TableHead>TraceId</TableHead>
              <TableHead>风险</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((e) => (
              <TableRow key={e.id} className="cursor-pointer" onClick={() => openDetail(e)}>
                <TableCell className="font-mono text-[11px] text-ink2">{e.id}</TableCell>
                <TableCell className="text-muted">{e.time}</TableCell>
                <TableCell className="text-ink2">{e.actor}</TableCell>
                <TableCell className="text-muted">{e.actorRole}</TableCell>
                <TableCell className="max-w-[180px] truncate text-muted">{e.target}</TableCell>
                <TableCell>
                  <Badge variant="outline">{e.type}</Badge>
                </TableCell>
                <TableCell>
                  <span className="flex items-center gap-1.5 text-[12px]">
                    <StatusDot
                      tone={e.result === '成功' ? 'ok' : e.result === '拒绝' ? 'danger' : e.result === '失败' ? 'danger' : 'warn'}
                    />
                    {e.result}
                  </span>
                </TableCell>
                <TableCell className="font-mono text-[11px] text-muted">{e.ip}</TableCell>
                <TableCell>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <span className="text-[11px] text-muted">{uaShort(e.ua)}</span>
                    </TooltipTrigger>
                    <TooltipContent className="max-w-[420px] break-all">{e.ua}</TooltipContent>
                  </Tooltip>
                </TableCell>
                <TableCell className="font-mono text-[10.5px] text-muted2">{e.traceId}</TableCell>
                <TableCell>
                  <Badge variant={e.risk === '高' ? 'danger' : e.risk === '中' ? 'warn' : 'secondary'}>{e.risk}</Badge>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>

        <div className="flex items-center justify-between px-3 py-2">
          <span className="text-[11.5px] text-muted">
            第 {current} / {totalPages} 页 · 每页 {PAGE_SIZE} 条 · 共 {filtered.length} 条
          </span>
          <div className="flex items-center gap-1">
            <Button size="xs" variant="outline" disabled={current <= 1} onClick={() => setPage(current - 1)}>
              <ChevronLeft size={12} /> 上一页
            </Button>
            <Button size="xs" variant="outline" disabled={current >= totalPages} onClick={() => setPage(current + 1)}>
              下一页 <ChevronRight size={12} />
            </Button>
          </div>
        </div>
      </Card>

      {/* 详情 */}
      <Sheet
        open={!!detail}
        onOpenChange={(v) => {
          if (!v) {
            setDetail(null)
            setRevealed(false)
          }
        }}
      >
        <SheetContent className="w-[600px] max-w-[96vw]">
          <SheetHeader>
            <div className="flex items-center gap-2">
              <SheetTitle>审计详情</SheetTitle>
              {detail && (
                <>
                  <Badge variant={detail.risk === '高' ? 'danger' : detail.risk === '中' ? 'warn' : 'secondary'}>
                    风险 {detail.risk}
                  </Badge>
                  <Badge variant={detail.result === '成功' ? 'ok' : detail.result === '拒绝' ? 'danger' : 'warn'}>
                    {detail.result}
                  </Badge>
                </>
              )}
            </div>
            <SheetDescription>PN-AUDIT-02 · TraceId 链路 + 变更前后值；敏感字段默认脱敏，查看明文需二次授权。</SheetDescription>
          </SheetHeader>

          {detail && (
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-3 scroll-thin">
              <div className="rounded-[8px] border border-line bg-surface2/50 p-3">
                <div className="text-[12.5px] font-medium text-ink">{detail.action}</div>
                <div className="mt-1 text-[11.5px] leading-5 text-muted">{detail.detail?.summary ?? '—'}</div>
              </div>

              {/* 11 字段 */}
              <section>
                <SectionLabel>AUDIT-01 · 11 字段</SectionLabel>
                <div className="mt-1.5 grid grid-cols-2 gap-x-4 gap-y-1.5 rounded-[8px] border border-line p-2.5 text-[11.5px]">
                  {[
                    ['事件 ID', detail.id],
                    ['时间', detail.time],
                    ['主体', detail.actor],
                    ['角色', detail.actorRole],
                    ['客体', detail.target],
                    ['类型', detail.type],
                    ['结果', detail.result],
                    ['IP', detail.ip],
                    ['UA', uaShort(detail.ua)],
                    ['TraceId', detail.traceId],
                    ['风险等级', detail.risk],
                  ].map(([k, v]) => (
                    <div key={k} className="flex items-start gap-1.5">
                      <span className="w-[62px] shrink-0 text-muted2">{k}</span>
                      <span className={cn('min-w-0 break-all', k === 'TraceId' || k === '事件 ID' ? 'font-mono text-[10.5px] text-ink2' : 'text-ink2')}>
                        {v}
                      </span>
                    </div>
                  ))}
                </div>
              </section>

              {/* TraceId 链路 */}
              {detail.detail?.steps && detail.detail.steps.length > 0 && (
                <section>
                  <SectionLabel>TraceId 链路</SectionLabel>
                  <ol className="mt-1.5 space-y-0">
                    {detail.detail.steps.map((s, i) => (
                      <motion.li
                        key={i}
                        initial={{ opacity: 0, x: -4 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ delay: i * 0.04, duration: 0.16 }}
                        className="flex items-start gap-2"
                      >
                        <span className="mt-[3px] flex flex-col items-center">
                          <span
                            className={cn(
                              'size-2 rounded-full',
                              s.ok ? 'bg-[color:var(--ok)]' : 'bg-[color:var(--danger)]',
                            )}
                          />
                          {i < detail.detail!.steps!.length - 1 && <span className="h-5 w-px bg-line" />}
                        </span>
                        <div className="min-w-0 pb-1.5">
                          <div className="text-[11.5px] text-ink2">{s.text}</div>
                          <div className="font-mono text-[10px] text-muted2">{s.at}</div>
                        </div>
                      </motion.li>
                    ))}
                  </ol>
                </section>
              )}

              {/* 前后值 */}
              <section>
                <div className="flex items-center justify-between">
                  <SectionLabel>变更前后值</SectionLabel>
                  {detail.detail?.sensitive?.length ? (
                    revealed ? (
                      <Badge variant="warn">已明文展示 · 已记审计</Badge>
                    ) : (
                      <Button size="xs" variant="outline" onClick={() => setUnmaskOpen(true)}>
                        <Eye size={12} /> 查看明文（二次授权）
                      </Button>
                    )
                  ) : null}
                </div>
                {detail.detail?.before || detail.detail?.after ? (
                  <div className="mt-1.5 overflow-hidden rounded-[8px] border border-line">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>字段</TableHead>
                          <TableHead>变更前</TableHead>
                          <TableHead>变更后</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {diffRows(detail).map((r) => {
                          const sensitive = !!detail.detail?.sensitive?.some((s) => s.includes(r.key) || r.key.includes(s))
                          return (
                            <TableRow key={r.key}>
                              <TableCell className="text-ink2">
                                <span className="flex items-center gap-1">
                                  {r.key}
                                  {sensitive && !revealed && <Lock size={10} className="text-muted2" />}
                                </span>
                              </TableCell>
                              <TableCell className="text-muted">
                                {sensitive && !revealed ? maskValue(r.key, r.before) : r.before}
                              </TableCell>
                              <TableCell className="text-ink2">
                                {sensitive && !revealed ? maskValue(r.key, r.after) : r.after}
                              </TableCell>
                            </TableRow>
                          )
                        })}
                      </TableBody>
                    </Table>
                  </div>
                ) : (
                  <div className="mt-1.5 rounded-[8px] border border-dashed border-line2 px-3 py-2 text-[11.5px] text-muted">
                    本条事件无字段级变更（仅记录动作）。
                  </div>
                )}
                {detail.detail?.approval && (
                  <div className="mt-1.5 flex items-start gap-1.5 text-[11px] leading-5 text-muted">
                    <ShieldCheck size={12} className="mt-0.5 shrink-0 text-[color:var(--ok)]" />
                    {detail.detail.approval}
                  </div>
                )}
              </section>

              <section>
                <SectionLabel>链信息（AUDIT-03 · R4 校验）</SectionLabel>
                <div className="mt-1.5 grid grid-cols-3 gap-2 rounded-[8px] border border-line p-2.5 font-mono text-[10px] text-muted">
                  <div>
                    <div className="text-muted2">seq</div>
                    <div className="text-ink2">{detail.detail?.chain.seq}</div>
                  </div>
                  <div className="min-w-0">
                    <div className="text-muted2">hash</div>
                    <div className="truncate text-ink2">{detail.detail?.chain.hash}</div>
                  </div>
                  <div className="min-w-0">
                    <div className="text-muted2">prev</div>
                    <div className="truncate text-ink2">{detail.detail?.chain.prev}</div>
                  </div>
                </div>
              </section>

              <div className="flex items-start gap-1.5 rounded-[8px] border border-dashed border-line2 bg-surface2/50 p-2.5 text-[11px] leading-5 text-muted">
                <KeyRound size={12} className="mt-0.5 shrink-0" />
                审计库只追加：界面不提供删除入口；归档按「在线留存 + 归档 3 年可配」执行（R4 PN-AUDIT-04）。
              </div>
            </div>
          )}

          <SheetFooter>
            <Button size="sm" variant="outline" onClick={() => setDetail(null)}>
              关闭
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                if (!detail) return
                setExportOpen(true)
              }}
            >
              <Download size={12} /> 导出本条
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      {/* 二次授权 */}
      <Dialog open={unmaskOpen} onOpenChange={setUnmaskOpen}>
        <DialogContent className="sm:max-w-[460px]">
          <DialogHeader>
            <DialogTitle>二次授权 · 查看明文</DialogTitle>
            <DialogDescription>
              权限随审计权限走（T-05）：需要 <span className="font-mono text-ink2">audit:op:unmask</span>；每次查看都会写一条「审计自身」事件。
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 px-4 py-3">
            {!canUnmask && (
              <div className="flex items-start gap-1.5 rounded-[8px] border border-[color:var(--danger)] bg-dangerweak/60 p-2.5 text-[11.5px] leading-5 text-danger">
                <XCircle size={13} className="mt-0.5 shrink-0" />
                当前角色「{me.roleName}」不具备 audit:op:unmask，无法查看明文。请使用审计员账号或由审计员操作。
              </div>
            )}
            <div className="space-y-1">
              <Label className="text-[12px] text-muted">二次授权口令</Label>
              <Input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="输入当前账号口令"
                disabled={!canUnmask}
              />
            </div>
            <div className="space-y-1">
              <Label className="text-[12px] text-muted">授权事由（写入审计）</Label>
              <Textarea
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="如：等保测评取证 / 事件调查"
                disabled={!canUnmask}
              />
            </div>
            <label className="flex items-start gap-2 text-[11.5px] leading-5 text-ink2">
              <Checkbox checked={ack} onCheckedChange={(v) => setAck(!!v)} className="mt-[2px]" disabled={!canUnmask} />
              我知悉本次查看将记录主体、时间、IP 与事由，且不可删除。
            </label>
            <div className="rounded-[7px] border border-dashed border-line2 bg-surface2/50 p-2 text-[10.5px] leading-4 text-muted">
              原型校验：口令长度 ≥ 6 位即视为通过；真实环境由服务端复核口令并签发 5 分钟临时授权。
            </div>
          </div>
          <DialogFooter>
            <Button size="sm" variant="outline" onClick={() => setUnmaskOpen(false)}>
              取消
            </Button>
            <Button
              size="sm"
              disabled={!canUnmask || password.length < 6 || !reason.trim() || !ack}
              onClick={doUnmask}
            >
              授权并查看
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ExportRequestDialog
        open={exportOpen}
        onOpenChange={setExportOpen}
        preset={{
          target: detail ? '审计详情' : '审计日志',
          scope: detail ? `事件 ${detail.id}` : '2026-12-01 ~ 2026-12-15',
          rows: detail ? 1 : filtered.length,
          fields: ['事件 ID', '时间', '主体', '类型', '结果', 'IP', '手机号'],
          risk: '高',
        }}
      />
    </>
  )
}

function SectionLabel({ children }: { children: ReactNode }) {
  return <div className="text-[10.5px] font-medium tracking-wide text-muted2">{children}</div>
}

function uaShort(ua: string) {
  const chrome = ua.match(/Chrome\/(\d+)/)?.[1]
  const os = ua.includes('Mac') ? 'macOS' : ua.includes('Windows') ? 'Windows' : ua.includes('Linux') ? 'Linux' : '—'
  return `Chrome/${chrome ?? '?'} · ${os}`
}

function diffRows(e: AuditEvent) {
  const keys = new Set([...Object.keys(e.detail?.before ?? {}), ...Object.keys(e.detail?.after ?? {})])
  return [...keys].map((key) => ({
    key,
    before: e.detail?.before?.[key] ?? '—',
    after: e.detail?.after?.[key] ?? '—',
  }))
}

function maskValue(key: string, value: string) {
  if (value.includes('*')) return value
  if (/手机/.test(key)) return value.replace(/^(\d{3})\d+(\d{4})$/, '$1****$2')
  if (/身份证/.test(key)) return value.replace(/^(.{4}).+(.{4})$/, '$1**********$2')
  if (/邮箱/.test(key)) return value.replace(/^(.).*(@.*)$/, '$1***$2')
  if (/口令|密钥/.test(key)) return '••••••••'
  if (/^\d{7,}$/.test(value)) return `${value.slice(0, 3)}****${value.slice(-4)}`
  return '***'
}
