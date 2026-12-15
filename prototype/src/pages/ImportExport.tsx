import { useMemo, useState } from 'react'
import { ArrowUpRight, Download, FileSpreadsheet, RefreshCw, Upload } from 'lucide-react'
import { PageHeader, Note } from '../components/PageHeader'
import { Section } from '../components/settings'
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

type Job = {
  id: string
  kind: '导入' | '导出'
  target: string
  file: string
  rows: number
  ok: number
  fail: number
  status: '进行中' | '成功' | '部分失败' | '失败' | '待审批'
  by: string
  at: string
  approval?: string
}

const JOBS: Job[] = [
  { id: 'IM-20261215-0042', kind: '导入', target: '用户', file: 'users_batch_12.xlsx', rows: 326, ok: 318, fail: 8, status: '部分失败', by: '孙可欣', at: '12-15 14:02' },
  { id: 'EX-20261215-0041', kind: '导出', target: '操作审计（含敏感字段）', file: 'audit_20261201_15.zip', rows: 4218, ok: 0, fail: 0, status: '待审批', by: '赵一鸣', at: '12-15 14:20', approval: '等待安全管理员复核（申请人不得审批本人导出）' },
  { id: 'EX-20261215-0040', kind: '导出', target: '用户列表（脱敏）', file: 'users_masked_20261215.xlsx', rows: 512, ok: 512, fail: 0, status: '成功', by: '张明远', at: '12-15 13:10' },
  { id: 'IM-20261214-0039', kind: '导入', target: '组织架构', file: 'orgs_20261214.csv', rows: 64, ok: 64, fail: 0, status: '成功', by: '张明远', at: '12-14 17:22' },
  { id: 'EX-20261214-0038', kind: '导出', target: '密钥清单（脱敏）', file: 'keys_meta_20261214.csv', rows: 38, ok: 38, fail: 0, status: '成功', by: '李汶静', at: '12-14 16:40' },
  { id: 'IM-20261214-0037', kind: '导入', target: '用户', file: 'users_batch_11.xlsx', rows: 500, ok: 0, fail: 500, status: '失败', by: '孙可欣', at: '12-14 11:03' },
]

const FAIL_ROWS = [
  { row: 12, field: '手机号', value: '138****', reason: '格式不合法（11 位）' },
  { row: 27, field: '账号', value: 'sun.kx', reason: '账号已存在（SYS-02 全局唯一）' },
  { row: 31, field: '组织', value: '研发中心/密码组', reason: '组织不存在或已停用' },
  { row: 44, field: '角色', value: '安全管理员', reason: '三员分立冲突：不可同时授予系统管理员' },
]

export function ImportExportPage({ go }: { go: (p: string) => void }) {
  const toast = useToast()
  const [tab, setTab] = useState<'导入' | '导出'>('导入')
  const [rows, setRows] = useState(JOBS)
  const [detail, setDetail] = useState<Job | null>(null)
  const [newOpen, setNewOpen] = useState(false)
  const [target, setTarget] = useState('用户')
  const [file, setFile] = useState('')

  const list = useMemo(() => rows.filter((r) => r.kind === tab), [rows, tab])

  const create = () => {
    const id = `${tab === '导入' ? 'IM' : 'EX'}-20261215-00${43 + Math.floor(Math.random() * 5)}`
    setRows((prev) => [
      {
        id,
        kind: tab,
        target,
        file: file || (tab === '导入' ? 'upload.xlsx' : 'export.xlsx'),
        rows: 0,
        ok: 0,
        fail: 0,
        status: '进行中',
        by: '张明远',
        at: '刚刚',
      },
      ...prev,
    ])
    toast(`${tab}任务已创建（异步执行，可在列表查看进度）`)
    setNewOpen(false)
    setFile('')
  }

  return (
    <>
      <PageHeader
        title="导入导出中心"
        desc="SYS-07 · 异步批量、失败明细、导出审批与水印；敏感导出必须先审批，条数与查询条件留痕。"
        badge={<Badge variant="outline">PN-SYS-04</Badge>}
        actions={
          <div className="flex items-center gap-2">
            <Button size="sm" variant="ghost" onClick={() => go('/audit/export')}>
              导出审批 <ArrowUpRight size={12} />
            </Button>
            <Button size="sm" onClick={() => setNewOpen(true)}>
              {tab === '导入' ? <Upload size={13} /> : <Download size={13} />}
              新建{tab}任务
            </Button>
          </div>
        }
      />

      <Note label="与审批联动">
        导出任务若包含手机号、身份证、IP 等敏感字段，状态先进入「待审批」，审批通过后才生成带水印文件；
        水印字段为账号 / 时间 / IP。导入不通过的行不落库，可在失败明细中逐行修正后重试。
      </Note>

      <Section
        title="任务列表"
        desc="导入：失败明细可下载；导出：审批通过后可下载，水印不可去除"
        extra={
          <Segmented
            size="sm"
            value={tab}
            onChange={(v) => setTab(v)}
            options={[
              { value: '导入', label: '导入任务' },
              { value: '导出', label: '导出任务' },
            ]}
          />
        }
      >
        <div className="overflow-hidden rounded-[8px] border border-line">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-[168px]">任务 ID</TableHead>
                <TableHead>对象 / 文件</TableHead>
                <TableHead className="w-[120px]">行数（成功/失败）</TableHead>
                <TableHead className="w-[94px]">状态</TableHead>
                <TableHead className="w-[128px]">发起人</TableHead>
                <TableHead className="w-[86px]">操作</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {list.map((j) => (
                <TableRow key={j.id}>
                  <TableCell>
                    <div className="font-mono text-[11px] text-ink2">{j.id}</div>
                    <div className="text-[10.5px] text-muted2">{j.at}</div>
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-1.5 text-[12px] text-ink">
                      <FileSpreadsheet size={12} className="text-muted2" /> {j.target}
                    </div>
                    <div className="text-[10.5px] text-muted2">{j.file}</div>
                  </TableCell>
                  <TableCell className="text-[11.5px] text-muted">
                    {j.rows ? (
                      <>
                        {j.rows} · <span className="text-[color:var(--ok)]">{j.ok}</span> /{' '}
                        <span className={j.fail ? 'text-[color:var(--danger)]' : ''}>{j.fail}</span>
                      </>
                    ) : (
                      '—'
                    )}
                  </TableCell>
                  <TableCell>
                    <Badge
                      variant={
                        j.status === '成功'
                          ? 'ok'
                          : j.status === '待审批'
                            ? 'warn'
                            : j.status === '进行中'
                              ? 'brand'
                              : 'danger'
                      }
                    >
                      {j.status}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-[11.5px] text-muted">{j.by}</TableCell>
                  <TableCell>
                    <Button size="xs" variant="ghost" onClick={() => setDetail(j)}>
                      详情
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
        <div className="flex items-center justify-between text-[11px] text-muted2">
          <span>共 {list.length} 条 · 异步任务，页面不阻塞</span>
          <Button size="xs" variant="ghost" onClick={() => toast('任务列表已刷新')}>
            <RefreshCw size={11} /> 刷新
          </Button>
        </div>
      </Section>

      <Dialog open={!!detail} onOpenChange={(o) => !o && setDetail(null)}>
        <DialogContent className="sm:max-w-[620px]">
          <DialogHeader>
            <DialogTitle>{detail?.kind}任务详情</DialogTitle>
            <DialogDescription>
              {detail?.id} · {detail?.target} · {detail?.file}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid grid-cols-4 gap-2 text-center">
              {[
                ['总行数', detail?.rows ?? 0],
                ['成功', detail?.ok ?? 0],
                ['失败', detail?.fail ?? 0],
                ['状态', detail?.status ?? '—'],
              ].map(([k, v]) => (
                <div key={String(k)} className="rounded-[7px] border border-line bg-surface2/60 py-2">
                  <div className="text-[10.5px] text-muted2">{k}</div>
                  <div className="text-[13px] font-medium text-ink">{v}</div>
                </div>
              ))}
            </div>

            {detail?.approval && (
              <div className="rounded-[8px] border border-[color:var(--warn)]/40 bg-warnweak px-3 py-2 text-[11.5px] text-[color:var(--warn)]">
                {detail.approval}
              </div>
            )}

            {detail?.fail ? (
              <div>
                <div className="mb-1 text-[11.5px] text-muted">失败明细（前 4 条，支持导出 CSV）</div>
                <div className="overflow-hidden rounded-[8px] border border-line">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-[64px]">行号</TableHead>
                        <TableHead className="w-[100px]">字段</TableHead>
                        <TableHead>原因</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {FAIL_ROWS.slice(0, detail.fail > 4 ? 4 : detail.fail).map((f) => (
                        <TableRow key={f.row}>
                          <TableCell className="text-[11.5px]">{f.row}</TableCell>
                          <TableCell className="text-[11.5px] text-muted">{f.field}</TableCell>
                          <TableCell className="text-[11.5px] text-[color:var(--danger)]">{f.reason}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </div>
            ) : (
              <div className="rounded-[8px] border border-line bg-surface2/60 px-3 py-2 text-[11.5px] text-muted">
                无失败行。导出文件带水印（账号 / 时间 / IP），下载需鉴权。
              </div>
            )}
          </div>
          <DialogFooter>
            <Button size="sm" variant="outline" onClick={() => setDetail(null)}>
              关闭
            </Button>
            <Button size="sm" onClick={() => toast(detail?.fail ? '失败明细已下载' : '文件已开始下载（带水印）')}>
              {detail?.fail ? '下载失败明细' : '下载文件'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={newOpen} onOpenChange={setNewOpen}>
        <DialogContent className="sm:max-w-[460px]">
          <DialogHeader>
            <DialogTitle>新建{tab}任务</DialogTitle>
            <DialogDescription>
              {tab === '导出'
                ? '敏感字段将自动进入审批；审批通过后生成带水印文件。'
                : '按模板上传；失败行不落库，可下载明细后重试。'}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <div className="mb-1 text-[12px] text-ink2">对象</div>
              <Select value={target} onValueChange={setTarget}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="用户">用户</SelectItem>
                  <SelectItem value="组织架构">组织架构</SelectItem>
                  <SelectItem value="操作审计">操作审计</SelectItem>
                  <SelectItem value="密钥清单">密钥清单</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <div className="mb-1 text-[12px] text-ink2">{tab === '导入' ? '上传文件' : '文件名'}</div>
              <Input
                value={file}
                onChange={(e) => setFile(e.target.value)}
                placeholder={tab === '导入' ? 'users_batch_13.xlsx' : 'users_export.xlsx'}
              />
            </div>
            {tab === '导出' && (
              <div className="rounded-[7px] border border-line bg-surface2/60 px-2.5 py-2 text-[11px] text-muted">
                将导出 512 行，含手机号（敏感）；需安全管理员复核，申请人不得审批本人导出。
              </div>
            )}
          </div>
          <DialogFooter>
            <Button size="sm" variant="outline" onClick={() => setNewOpen(false)}>
              取消
            </Button>
            <Button size="sm" onClick={create}>
              创建任务
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
