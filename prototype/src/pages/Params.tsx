import { useMemo, useState } from 'react'
import { AlertTriangle, BookMarked, Plus, Search, ShieldAlert } from 'lucide-react'
import { PageHeader, Note } from '../components/PageHeader'
import { CodeTag, Section } from '../components/settings'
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
import { recordAudit } from '../lib/adminStore'
import { cn } from '../lib/utils'

type Param = {
  key: string
  name: string
  value: string
  def: string
  scope: '系统' | '组织' | '角色'
  security: boolean
  updatedAt: string
  by: string
}

const PARAMS: Param[] = [
  { key: 'auth.session.idle_minutes', name: '会话空闲超时（分钟）', value: '30', def: '30', scope: '系统', security: true, updatedAt: '12-15 12:07', by: '张明远' },
  { key: 'auth.session.concurrent', name: '并发会话数', value: '3', def: '3', scope: '系统', security: true, updatedAt: '12-15 09:10', by: '王斯羽' },
  { key: 'auth.session.absolute_hours', name: '会话绝对上限（小时）', value: '8', def: '8', scope: '系统', security: true, updatedAt: '12-15 09:10', by: '王斯羽' },
  { key: 'auth.captcha.threshold', name: '验证码触发（连续失败）', value: '3', def: '3', scope: '系统', security: true, updatedAt: '12-14 16:22', by: '王斯羽' },
  { key: 'audit.online_retention_days', name: '审计在线留存（天）', value: '180', def: '180', scope: '系统', security: true, updatedAt: '12-14 16:02', by: '赵一鸣' },
  { key: 'audit.archive_years', name: '审计归档年限（年）', value: '3', def: '3', scope: '系统', security: true, updatedAt: '12-14 16:02', by: '赵一鸣' },
  { key: 'crypto.rotate_days', name: '数据密钥轮换（天）', value: '365', def: '365', scope: '系统', security: true, updatedAt: '12-12 10:31', by: '李汶静' },
  { key: 'crypto.cert.warn_days', name: '证书到期预警（天）', value: '30', def: '30', scope: '系统', security: false, updatedAt: '12-12 10:31', by: '李汶静' },
  { key: 'sys.user.import_max', name: '单次导入上限（行）', value: '5000', def: '5000', scope: '系统', security: false, updatedAt: '12-11 15:44', by: '张明远' },
  { key: 'ui.tabs.max', name: '多页签上限', value: '12', def: '12', scope: '系统', security: false, updatedAt: '12-10 11:20', by: '张明远' },
]

type DictItem = { code: string; label: string; sort: number; enabled: boolean; builtin?: boolean }

const DICTS: { code: string; name: string; items: DictItem[] }[] = [
  {
    code: 'user_status',
    name: '用户状态',
    items: [
      { code: 'normal', label: '正常', sort: 1, enabled: true, builtin: true },
      { code: 'locked', label: '锁定', sort: 2, enabled: true, builtin: true },
      { code: 'disabled', label: '停用', sort: 3, enabled: true, builtin: true },
      { code: 'pending', label: '待激活', sort: 4, enabled: true, builtin: true },
    ],
  },
  {
    code: 'risk_level',
    name: '风险等级',
    items: [
      { code: 'low', label: '低', sort: 1, enabled: true, builtin: true },
      { code: 'mid', label: '中', sort: 2, enabled: true, builtin: true },
      { code: 'high', label: '高', sort: 3, enabled: true, builtin: true },
    ],
  },
  {
    code: 'data_scope',
    name: '数据范围',
    items: [
      { code: 'all', label: '全部数据', sort: 1, enabled: true, builtin: true },
      { code: 'dept', label: '本部门', sort: 2, enabled: true, builtin: true },
      { code: 'dept_sub', label: '本部门及下级', sort: 3, enabled: true, builtin: true },
      { code: 'self', label: '本人', sort: 4, enabled: true, builtin: true },
      { code: 'custom', label: '自定义', sort: 5, enabled: true, builtin: true },
    ],
  },
  {
    code: 'cert_type',
    name: '证书类型',
    items: [
      { code: 'sign', label: '签名证书', sort: 1, enabled: true, builtin: true },
      { code: 'enc', label: '加密证书', sort: 2, enabled: true, builtin: true },
      { code: 'tls', label: '传输证书', sort: 3, enabled: true },
    ],
  },
]

export function ParamsPage() {
  const toast = useToast()
  const [tab, setTab] = useState<'参数' | '字典'>('参数')
  const [q, setQ] = useState('')
  const [rows, setRows] = useState(PARAMS)
  const [editing, setEditing] = useState<Param | null>(null)
  const [value, setValue] = useState('')
  const [ack, setAck] = useState(false)
  const [dict, setDict] = useState('user_status')
  const [items, setItems] = useState<Record<string, DictItem[]>>(
    Object.fromEntries(DICTS.map((d) => [d.code, d.items])),
  )
  const [addOpen, setAddOpen] = useState(false)
  const [newItem, setNewItem] = useState({ code: '', label: '' })

  const list = useMemo(
    () => rows.filter((r) => !q || r.key.includes(q) || r.name.includes(q)),
    [rows, q],
  )
  const current = DICTS.find((d) => d.code === dict)!

  const openEdit = (p: Param) => {
    setEditing(p)
    setValue(p.value)
    setAck(false)
  }

  const save = () => {
    if (!editing) return
    setRows((prev) => prev.map((r) => (r.key === editing.key ? { ...r, value, updatedAt: '刚刚', by: '张明远' } : r)))
    recordAudit({
      action: '修改系统参数',
      type: '配置',
      target: `${editing.key} · ${editing.name}`,
      result: '成功',
      risk: editing.security ? '高' : '低',
      detail: {
        summary: editing.security
          ? '安全参数变更需二次确认并记录前后值；保存后对全部在线会话生效。'
          : '普通参数变更，记录前后值。',
        before: { 取值: editing.value },
        after: { 取值: value },
        approval: editing.security ? '二次确认：已勾选「知悉安全影响」' : undefined,
      },
    })
    toast('参数已保存（已记审计）')
    setEditing(null)
  }

  return (
    <>
      <PageHeader
        title="参数与字典"
        desc="SYS-03 · 系统参数、业务字典与多级字典；安全相关参数变更需二次确认并记录前后值。"
        badge={<Badge variant="outline">PN-SYS-03</Badge>}
        actions={
          <Segmented
            size="sm"
            value={tab}
            onChange={(v) => setTab(v)}
            options={[
              { value: '参数', label: '系统参数' },
              { value: '字典', label: '数据字典' },
            ]}
          />
        }
      />

      <Note label="同源字段">
        会话、验证码、审计留存、密钥轮换等参数与认证策略页、安装向导第 4 步同源；此处修改会同步到对应页面，
        并写入「变更前后值」审计。
      </Note>

      {tab === '参数' ? (
        <Section
          title="系统参数"
          desc="安全参数（红色标记）保存需二次确认；普通参数直接保存"
          extra={
            <div className="relative">
              <Search size={12} className="absolute left-2 top-1/2 -translate-y-1/2 text-muted2" />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="搜索参数键 / 名称" className="h-7 w-[200px] pl-7 text-[12px]" />
            </div>
          }
        >
          <div className="overflow-hidden rounded-[8px] border border-line">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>参数键 / 名称</TableHead>
                  <TableHead className="w-[110px]">当前值</TableHead>
                  <TableHead className="w-[90px]">默认值</TableHead>
                  <TableHead className="w-[90px]">作用域</TableHead>
                  <TableHead className="w-[150px]">最近修改</TableHead>
                  <TableHead className="w-[72px]">操作</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {list.map((r) => (
                  <TableRow key={r.key}>
                    <TableCell>
                      <div className="flex items-center gap-1.5">
                        {r.security && <ShieldAlert size={12} className="text-[color:var(--danger)]" />}
                        <span className="text-[12px] text-ink">{r.name}</span>
                        {r.security && <Badge variant="danger">安全</Badge>}
                      </div>
                      <div className="mt-0.5"><CodeTag>{r.key}</CodeTag></div>
                    </TableCell>
                    <TableCell className="text-[12px] font-medium text-ink2">{r.value}</TableCell>
                    <TableCell className="text-[11.5px] text-muted2">{r.def}</TableCell>
                    <TableCell className="text-[11.5px] text-muted">{r.scope}</TableCell>
                    <TableCell className="text-[11px] text-muted">
                      {r.updatedAt}
                      <div className="text-[10.5px] text-muted2">{r.by}</div>
                    </TableCell>
                    <TableCell>
                      <Button size="xs" variant="ghost" onClick={() => openEdit(r)}>
                        编辑
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </Section>
      ) : (
        <div className="grid gap-3 lg:grid-cols-[236px_minmax(0,1fr)]">
          <Section title="字典" desc="内置 + 自定义" bodyClassName="space-y-1">
            {DICTS.map((d) => (
              <button
                key={d.code}
                onClick={() => setDict(d.code)}
                className={cn(
                  'flex w-full items-center gap-2 rounded-[7px] px-2 py-1.5 text-left text-[12px] transition-colors',
                  dict === d.code ? 'bg-brandweak text-brand' : 'text-ink2 hover:bg-surface2',
                )}
              >
                <BookMarked size={12} className="text-muted2" />
                <span className="flex-1">{d.name}</span>
                <span className="text-[10.5px] text-muted2">{items[d.code].length}</span>
              </button>
            ))}
          </Section>

          <Section
            title={`${current.name} · ${current.code}`}
            desc="字典项支持排序、启停；内置项编码不可修改"
            extra={
              <Button size="xs" variant="outline" onClick={() => setAddOpen(true)}>
                <Plus size={11} /> 新增字典项
              </Button>
            }
          >
            <div className="overflow-hidden rounded-[8px] border border-line">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-[110px]">编码</TableHead>
                    <TableHead>显示名</TableHead>
                    <TableHead className="w-[70px]">排序</TableHead>
                    <TableHead className="w-[86px]">状态</TableHead>
                    <TableHead className="w-[90px]">来源</TableHead>
                    <TableHead className="w-[90px]">操作</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {items[dict].map((it) => (
                    <TableRow key={it.code}>
                      <TableCell className="font-mono text-[11.5px] text-ink2">{it.code}</TableCell>
                      <TableCell className="text-[12px] text-ink">{it.label}</TableCell>
                      <TableCell className="text-[11.5px] text-muted">{it.sort}</TableCell>
                      <TableCell>
                        <Badge variant={it.enabled ? 'ok' : 'outline'}>{it.enabled ? '启用' : '停用'}</Badge>
                      </TableCell>
                      <TableCell className="text-[11px] text-muted">{it.builtin ? '内置' : '自定义'}</TableCell>
                      <TableCell>
                        <Button
                          size="xs"
                          variant="ghost"
                          onClick={() => {
                            setItems((prev) => ({
                              ...prev,
                              [dict]: prev[dict].map((x) => (x.code === it.code ? { ...x, enabled: !x.enabled } : x)),
                            }))
                            toast(`${it.label} 已${it.enabled ? '停用' : '启用'}`)
                          }}
                        >
                          {it.enabled ? '停用' : '启用'}
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </Section>
        </div>
      )}

      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="sm:max-w-[500px]">
          <DialogHeader>
            <DialogTitle>{editing?.security ? '修改安全参数' : '修改参数'}</DialogTitle>
            <DialogDescription>
              {editing?.name} · <code>{editing?.key}</code>
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3 rounded-[8px] border border-line bg-surface2/60 p-3 text-[12px]">
              <div>
                <div className="text-[10.5px] text-muted2">变更前</div>
                <div className="font-medium text-ink2">{editing?.value}</div>
              </div>
              <div>
                <div className="text-[10.5px] text-muted2">变更后</div>
                <div className={cn('font-medium', value !== editing?.value ? 'text-brand' : 'text-ink2')}>{value || '—'}</div>
              </div>
            </div>
            <Input value={value} onChange={(e) => setValue(e.target.value)} placeholder="新取值" />
            {editing?.security && (
              <div className="flex items-start gap-2 rounded-[8px] border border-[color:var(--warn)]/40 bg-warnweak px-3 py-2 text-[11.5px] text-[color:var(--warn)]">
                <AlertTriangle size={13} className="mt-0.5 shrink-0" />
                <div>
                  <div className="font-medium">安全参数，保存后对全部在线会话生效</div>
                  <div className="mt-0.5">请确认取值在 §3.5 允许区间内；低于下限将被拒绝。</div>
                  <label className="mt-1.5 flex items-center gap-1.5">
                    <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} />
                    我已知悉影响面
                  </label>
                </div>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button size="sm" variant="outline" onClick={() => setEditing(null)}>
              取消
            </Button>
            <Button size="sm" onClick={save} disabled={!value || (editing?.security && !ack)}>
              保存并记审计
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent className="sm:max-w-[420px]">
          <DialogHeader>
            <DialogTitle>新增字典项</DialogTitle>
            <DialogDescription>{current.name}</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <Input placeholder="编码，如 branch" value={newItem.code} onChange={(e) => setNewItem({ ...newItem, code: e.target.value })} />
            <Input placeholder="显示名，如 分支" value={newItem.label} onChange={(e) => setNewItem({ ...newItem, label: e.target.value })} />
          </div>
          <DialogFooter>
            <Button size="sm" variant="outline" onClick={() => setAddOpen(false)}>
              取消
            </Button>
            <Button
              size="sm"
              disabled={!newItem.code || !newItem.label}
              onClick={() => {
                setItems((prev) => ({
                  ...prev,
                  [dict]: [...prev[dict], { code: newItem.code, label: newItem.label, sort: prev[dict].length + 1, enabled: true }],
                }))
                setAddOpen(false)
                setNewItem({ code: '', label: '' })
                toast('字典项已新增（原型仅本地生效）')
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
