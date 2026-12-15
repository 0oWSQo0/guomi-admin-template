import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { BadgeCheck, FileBadge2, RefreshCw, RefreshCcw, ShieldAlert, Upload, XCircle } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'

import { ForbiddenState } from '@/components/common/states'
import { DataTable, type ColumnDef, type FilterDef, type RowAction } from '@/components/data-table'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { ApiError } from '@/lib/api/client'
import { api } from '@/lib/api/endpoints'
import type { CryptoCertificate, CryptoCertificateUsage } from '@/lib/api/types'
import { cn, formatDate } from '@/lib/utils'
import { usePermission } from '@/stores/auth'
import { usePersistentFilters } from '@/stores/filters'

type BadgeVariant = 'success' | 'warning' | 'destructive' | 'secondary' | 'outline'

const STATUS_META: Record<CryptoCertificate['status'], { label: string; variant: BadgeVariant }> = {
  valid: { label: '有效', variant: 'success' },
  expiring: { label: '即将到期', variant: 'warning' },
  expired: { label: '已过期', variant: 'destructive' },
  revoked: { label: '已吊销', variant: 'secondary' },
}

const USAGE_LABEL: Record<CryptoCertificateUsage, string> = {
  sign: '签名',
  encrypt: '加密',
}

const CHAIN_LABEL: Record<CryptoCertificate['chain'][number]['type'], string> = {
  root: '根 CA',
  intermediate: '中间 CA',
  leaf: '终端证书',
}

const FILTERS: FilterDef[] = [
  { kind: 'text', id: 'keyword', label: '关键字', placeholder: '名称 / 主体 / 序列号', width: '12rem' },
  {
    kind: 'select',
    id: 'usage',
    label: '用途',
    allLabel: '全部用途',
    options: [
      { value: 'sign', label: '签名证书' },
      { value: 'encrypt', label: '加密证书' },
    ],
  },
  {
    kind: 'select',
    id: 'status',
    label: '状态',
    allLabel: '全部状态',
    options: [
      { value: 'valid', label: '有效' },
      { value: 'expiring', label: '即将到期' },
      { value: 'expired', label: '已过期' },
      { value: 'revoked', label: '已吊销' },
    ],
  },
]

type ImportForm = {
  name: string
  usage: CryptoCertificateUsage
  subjectCN: string
  issuerCN: string
  keyAlias: string
  validFrom: string
  validTo: string
}

const EMPTY_IMPORT: ImportForm = {
  name: '',
  usage: 'sign',
  subjectCN: '',
  issuerCN: '',
  keyAlias: '',
  validFrom: new Date().toISOString().slice(0, 10),
  validTo: '',
}

/** 模块级日期基准，避免渲染期调用非纯函数。 */
const TODAY = new Date().toISOString().slice(0, 10)

function toIsoDate(value: string) {
  return value ? new Date(`${value}T00:00:00`).toISOString() : ''
}

function describeError(error: unknown) {
  if (!(error instanceof ApiError)) return null
  const fields = Object.entries(error.fieldErrors)
  if (fields.length > 0) return fields.map(([key, value]) => `${key}：${value}`).join('；')
  return error.reason ?? error.message
}

function daysText(daysLeft: number) {
  if (daysLeft < 0) return `已过期 ${Math.abs(daysLeft)} 天`
  if (daysLeft === 0) return '今日到期'
  return `剩余 ${daysLeft} 天`
}

export function CryptoCertificatesPage() {
  const can = usePermission()
  const queryClient = useQueryClient()
  const { filters, setFilter, resetFilters } = usePersistentFilters('/crypto/certificates', {
    keyword: '',
    usage: '',
    status: '',
  })
  const [importOpen, setImportOpen] = useState(false)
  const [importForm, setImportForm] = useState<ImportForm>(EMPTY_IMPORT)
  const [renewing, setRenewing] = useState<CryptoCertificate | null>(null)
  const [renewTo, setRenewTo] = useState('')
  const [revoking, setRevoking] = useState<CryptoCertificate | null>(null)
  const [revokeReason, setRevokeReason] = useState('')
  const [chainOf, setChainOf] = useState<CryptoCertificate | null>(null)

  const allowed = can('crypto:certificate:view')
  const certificates = useQuery({
    queryKey: ['crypto', 'certificates'],
    queryFn: api.crypto.certificates.list,
    enabled: allowed,
  })

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['crypto', 'certificates'] })
    void queryClient.invalidateQueries({ queryKey: ['crypto', 'alerts'] })
  }

  const importCert = useMutation({
    mutationFn: () =>
      api.crypto.certificates.import({
        name: importForm.name.trim(),
        usage: importForm.usage,
        subjectCN: importForm.subjectCN.trim(),
        issuerCN: importForm.issuerCN.trim() || undefined,
        keyAlias: importForm.keyAlias.trim(),
        validFrom: toIsoDate(importForm.validFrom),
        validTo: toIsoDate(importForm.validTo),
      }),
    onSuccess: (certificate) => {
      toast.success('证书已导入', { description: certificate.name })
      setImportOpen(false)
      setImportForm(EMPTY_IMPORT)
      refresh()
    },
    onError: (error: Error) => toast.error(error instanceof ApiError ? error.message : '导入失败'),
  })

  const renew = useMutation({
    mutationFn: () => api.crypto.certificates.renew(renewing!.id, toIsoDate(renewTo)),
    onSuccess: (certificate) => {
      toast.success('证书已更新', { description: `有效期至 ${formatDate(certificate.validTo)}` })
      setRenewing(null)
      setRenewTo('')
      refresh()
    },
    onError: (error: Error) => toast.error(error instanceof ApiError ? error.message : '更新失败'),
  })

  const revoke = useMutation({
    mutationFn: () => api.crypto.certificates.revoke(revoking!.id, revokeReason.trim()),
    onSuccess: () => {
      toast.success('证书已吊销', { description: '后续握手将拒绝该证书' })
      setRevoking(null)
      setRevokeReason('')
      refresh()
    },
    onError: (error: Error) => toast.error(error instanceof ApiError ? error.message : '吊销失败'),
  })

  if (!allowed) return <ForbiddenState permission="crypto:certificate:view" />

  const keyword = filters.keyword.trim().toLowerCase()
  const rows = (certificates.data ?? []).filter((certificate) => {
    if (filters.usage && certificate.usage !== filters.usage) return false
    if (filters.status && certificate.status !== filters.status) return false
    if (keyword) {
      const haystack =
        `${certificate.name} ${certificate.subjectCN} ${certificate.serial} ${certificate.keyAlias}`.toLowerCase()
      if (!haystack.includes(keyword)) return false
    }
    return true
  })

  const expiring = (certificates.data ?? []).filter((item) => item.status === 'expiring').length
  const expired = (certificates.data ?? []).filter((item) => item.status === 'expired').length

  const importInvalid =
    !importForm.name.trim() ||
    !importForm.subjectCN.trim() ||
    !importForm.keyAlias.trim() ||
    !importForm.validTo ||
    importForm.validTo <= TODAY
  const importError = importCert.error ? describeError(importCert.error) : null

  const columns: ColumnDef<CryptoCertificate>[] = [
    {
      id: 'name',
      header: '证书',
      sortValue: (row) => row.name,
      cell: (row) => (
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 font-medium">
            <FileBadge2 className="size-3.5 shrink-0 text-muted-foreground" />
            <span className="truncate">{row.name}</span>
          </div>
          <div className="mt-0.5 flex items-center gap-1.5">
            <Badge variant="outline" className="font-normal">
              {USAGE_LABEL[row.usage]}
            </Badge>
            <span className="font-mono text-[10px] text-muted-foreground">{row.algorithm}</span>
            <span className="truncate font-mono text-[10px] text-muted-foreground">{row.keyAlias}</span>
          </div>
        </div>
      ),
    },
    {
      id: 'subject',
      header: '主体 / 签发者',
      className: 'max-w-[230px]',
      cell: (row) => (
        <div className="min-w-0 space-y-0.5">
          <div className="truncate font-mono text-[11px]">{row.subjectCN}</div>
          <div className="truncate text-[10px] text-muted-foreground">签发：{row.issuerCN}</div>
        </div>
      ),
    },
    {
      id: 'status',
      header: '状态',
      sortValue: (row) => ['valid', 'expiring', 'expired', 'revoked'].indexOf(row.status),
      cell: (row) => (
        <div className="space-y-1">
          <Badge variant={STATUS_META[row.status].variant} className="font-normal">
            {STATUS_META[row.status].label}
          </Badge>
          <div
            className={cn(
              'text-[10px] tabular',
              row.status === 'expired' || row.status === 'revoked' ? 'text-destructive' : 'text-muted-foreground',
            )}
          >
            {daysText(row.daysLeft)}
          </div>
        </div>
      ),
    },
    {
      id: 'validity',
      header: '有效期',
      sortValue: (row) => row.validTo,
      className: 'whitespace-nowrap',
      cell: (row) => (
        <div className="text-[11px] tabular">
          <div>{formatDate(row.validFrom)}</div>
          <div className="text-muted-foreground">至 {formatDate(row.validTo)}</div>
        </div>
      ),
    },
    {
      id: 'serial',
      header: '序列号 / 指纹',
      className: 'max-w-[150px]',
      cell: (row) => (
        <div className="min-w-0">
          <div className="truncate font-mono text-[10px]">{row.serial}</div>
          <div className="truncate font-mono text-[10px] text-muted-foreground">{row.fingerprint}</div>
        </div>
      ),
    },
  ]

  const actions: RowAction<CryptoCertificate>[] = [
    {
      id: 'chain',
      label: '证书链',
      icon: BadgeCheck,
      inline: true,
      onSelect: (row) => setChainOf(row),
    },
    {
      id: 'renew',
      label: '更新有效期',
      icon: RefreshCcw,
      permission: 'crypto:certificate:update',
      hidden: (row) => row.status === 'revoked',
      onSelect: (row) => {
        renew.reset()
        setRenewing(row)
        setRenewTo('')
      },
    },
    {
      id: 'revoke',
      label: '吊销',
      icon: XCircle,
      variant: 'destructive',
      permission: 'crypto:certificate:delete',
      hidden: (row) => row.status === 'revoked',
      onSelect: (row) => {
        revoke.reset()
        setRevoking(row)
        setRevokeReason('')
      },
    },
  ]

  return (
    <div className="space-y-4">
      {(expiring > 0 || expired > 0) && (
        <div className="flex items-start gap-2 rounded-lg border border-warning/35 bg-warning/10 px-3.5 py-2.5 text-[12px]">
          <ShieldAlert className="mt-0.5 size-4 shrink-0 text-warning" />
          <span className="text-muted-foreground">
            {expired > 0 && `${expired} 张证书已过期；`}
            {expiring > 0 && `${expiring} 张证书将在 30 天内到期。`}
            过期或吊销证书将被拒绝握手。
          </span>
        </div>
      )}

      <DataTable
        columns={columns}
        rows={certificates.data ? rows : undefined}
        rowKey={(row) => row.id}
        loading={certificates.isPending}
        error={certificates.isError ? certificates.error : undefined}
        onRetry={() => void certificates.refetch()}
        empty={{ title: '暂无证书' }}
        filters={FILTERS}
        filterValues={{ keyword: filters.keyword, usage: filters.usage, status: filters.status }}
        onFilterChange={(id, value) => setFilter({ [id]: value })}
        onFilterReset={resetFilters}
        actions={actions}
        actionsWidth="w-32"
        toolbarLeading={
          <Button
            variant="outline"
            size="sm"
            disabled={certificates.isFetching}
            onClick={() => void certificates.refetch()}
          >
            <RefreshCw className={cn('size-3.5', certificates.isFetching && 'animate-spin')} />
            刷新
          </Button>
        }
        toolbar={
          <Button size="sm" onClick={() => setImportOpen(true)}>
            <Upload className="size-3.5" />
            导入证书
          </Button>
        }
      />

      <Dialog
        open={importOpen}
        onOpenChange={(open) => {
          setImportOpen(open)
          if (open) importCert.reset()
        }}
      >
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>导入证书</DialogTitle>
            <DialogDescription>签名与加密证书分开管理，导入后按到期时间自动预警。</DialogDescription>
          </DialogHeader>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="cert-name" className="text-[11px] text-muted-foreground">
                名称
              </Label>
              <Input
                id="cert-name"
                value={importForm.name}
                onChange={(event) => setImportForm({ ...importForm, name: event.target.value })}
                placeholder="如 服务签名证书"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cert-usage" className="text-[11px] text-muted-foreground">
                用途
              </Label>
              <Select
                value={importForm.usage}
                onValueChange={(value) =>
                  setImportForm({ ...importForm, usage: value as CryptoCertificateUsage })
                }
              >
                <SelectTrigger id="cert-usage" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="sign">签名证书</SelectItem>
                  <SelectItem value="encrypt">加密证书</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="cert-subject" className="text-[11px] text-muted-foreground">
                主体 DN
              </Label>
              <Input
                id="cert-subject"
                className="font-mono"
                value={importForm.subjectCN}
                onChange={(event) => setImportForm({ ...importForm, subjectCN: event.target.value })}
                placeholder="CN=guomi-admin.example.cn,O=Guomi,C=CN"
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="cert-issuer" className="text-[11px] text-muted-foreground">
                签发者 DN（选填）
              </Label>
              <Input
                id="cert-issuer"
                className="font-mono"
                value={importForm.issuerCN}
                onChange={(event) => setImportForm({ ...importForm, issuerCN: event.target.value })}
                placeholder="CN=Guomi SM2 Issuing CA,O=Guomi,C=CN"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cert-key" className="text-[11px] text-muted-foreground">
                绑定密钥别名
              </Label>
              <Input
                id="cert-key"
                className="font-mono"
                value={importForm.keyAlias}
                onChange={(event) => setImportForm({ ...importForm, keyAlias: event.target.value })}
                placeholder="SIGN-AUDIT"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cert-from" className="text-[11px] text-muted-foreground">
                生效日期
              </Label>
              <Input
                id="cert-from"
                type="date"
                value={importForm.validFrom}
                onChange={(event) => setImportForm({ ...importForm, validFrom: event.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cert-to" className="text-[11px] text-muted-foreground">
                到期日期
              </Label>
              <Input
                id="cert-to"
                type="date"
                value={importForm.validTo}
                onChange={(event) => setImportForm({ ...importForm, validTo: event.target.value })}
              />
            </div>
          </div>

          {importError && (
            <div className="rounded-lg border border-destructive/30 bg-destructive/[0.06] px-3 py-2 text-[11px] text-destructive">
              {importError}
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setImportOpen(false)}>
              取消
            </Button>
            <Button size="sm" disabled={importInvalid || importCert.isPending} onClick={() => importCert.mutate()}>
              {importCert.isPending ? '正在导入…' : '导入'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(renewing)} onOpenChange={(open) => !open && setRenewing(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>更新证书有效期</DialogTitle>
            <DialogDescription>{renewing?.name}</DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="renew-to" className="text-[11px] text-muted-foreground">
              新到期日期
            </Label>
            <Input id="renew-to" type="date" value={renewTo} onChange={(event) => setRenewTo(event.target.value)} />
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setRenewing(null)}>
              取消
            </Button>
            <Button
              size="sm"
              disabled={!renewTo || renewTo <= TODAY || renew.isPending}
              onClick={() => renew.mutate()}
            >
              {renew.isPending ? '正在更新…' : '更新'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(revoking)} onOpenChange={(open) => !open && setRevoking(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>吊销证书</DialogTitle>
            <DialogDescription>{revoking?.name} · 吊销后不可恢复</DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="revoke-reason" className="text-[11px] text-muted-foreground">
              吊销原因
            </Label>
            <Textarea
              id="revoke-reason"
              rows={3}
              value={revokeReason}
              onChange={(event) => setRevokeReason(event.target.value)}
              placeholder="记录吊销依据，写入审计"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setRevoking(null)}>
              取消
            </Button>
            <Button
              variant="destructive"
              size="sm"
              disabled={!revokeReason.trim() || revoke.isPending}
              onClick={() => revoke.mutate()}
            >
              {revoke.isPending ? '正在吊销…' : '确认吊销'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(chainOf)} onOpenChange={(open) => !open && setChainOf(null)}>
        <DialogContent className="max-h-[86vh] overflow-y-auto sm:max-w-xl scrollbar-thin">
          <DialogHeader>
            <DialogTitle>证书链</DialogTitle>
            <DialogDescription>{chainOf?.subjectCN}</DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            {(chainOf?.chain ?? []).map((node) => (
              <div key={`${node.type}-${node.serial}`} className="rounded-lg border border-border px-3 py-2">
                <div className="flex items-center justify-between gap-2">
                  <Badge variant="outline" className="font-normal">
                    {CHAIN_LABEL[node.type]}
                  </Badge>
                  <span className="text-[10px] text-muted-foreground tabular">至 {formatDate(node.validTo)}</span>
                </div>
                <div className="mt-1.5 font-mono text-[11px] break-all">{node.subject}</div>
                <div className="mt-1 font-mono text-[10px] text-muted-foreground break-all">
                  签发：{node.issuer}
                </div>
              </div>
            ))}
          </div>
          {chainOf?.revokeReason && (
            <div className="rounded-lg border border-destructive/30 bg-destructive/[0.06] px-3 py-2 text-[11px]">
              吊销原因：{chainOf.revokeReason}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
