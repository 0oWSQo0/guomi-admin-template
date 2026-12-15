import { useState } from 'react'
import { AlertTriangle, Eye, EyeOff, Lock, Plus, ShieldCheck } from 'lucide-react'
import { PageHeader, Note } from '../components/PageHeader'
import { CodeTag, KV, Section, ToggleRow } from '../components/settings'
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
import { recordAudit } from '../lib/adminStore'

type Field = {
  key: string
  label: string
  level: '公开' | '内部' | '敏感' | '核心'
  enc: boolean
  index: boolean
  versions: string
  updated: string
}

const FIELDS: Field[] = [
  { key: 'user.phone', label: '手机号', level: '敏感', enc: true, index: true, versions: 'v4', updated: '12-15 10:22' },
  { key: 'user.idcard', label: '身份证号', level: '核心', enc: true, index: true, versions: 'v3', updated: '12-14 16:40' },
  { key: 'user.bank', label: '银行卡号', level: '核心', enc: true, index: false, versions: 'v2', updated: '12-12 09:10' },
  { key: 'user.email', label: '邮箱', level: '敏感', enc: true, index: true, versions: 'v2', updated: '12-10 11:03' },
  { key: 'user.address', label: '联系地址', level: '敏感', enc: false, index: false, versions: '—', updated: '12-08 15:21' },
  { key: 'audit.trace', label: 'TraceId', level: '内部', enc: false, index: true, versions: '—', updated: '12-01 10:00' },
]

export function FieldCryptoPage() {
  const toast = useToast()
  const [rows, setRows] = useState(FIELDS)
  const [addOpen, setAddOpen] = useState(false)
  const [form, setForm] = useState({ key: '', label: '', level: '敏感' })

  const toggle = (f: Field) => {
    setRows((prev) => prev.map((x) => (x.key === f.key ? { ...x, enc: !x.enc } : x)))
    recordAudit({
      action: f.enc ? '关闭字段加密' : '开启字段加密',
      type: '配置',
      target: `${f.key} · ${f.label}`,
      result: '成功',
      risk: '高',
      detail: {
        summary: '字段加密开关影响写入与查询；关闭后新数据不再加密，历史密文仍按版本解密。',
        before: { 加密: f.enc ? '开启' : '关闭' },
        after: { 加密: f.enc ? '关闭' : '开启' },
      },
    })
    toast(`已${f.enc ? '关闭' : '开启'} ${f.label} 字段加密（已记审计）`)
  }

  return (
    <>
      <PageHeader
        title="字段加密与盲索引"
        desc="DATA-01 / DATA-02 · SM4 加密 + HMAC-SM3 盲索引；密文含版本号与密钥标识；不支持模糊查询需在接口层明确报错。"
        badge={<Badge variant="outline">PN-DATA-01</Badge>}
        actions={
          <Button size="sm" onClick={() => setAddOpen(true)}>
            <Plus size={13} /> 新增加密字段
          </Button>
        }
      />

      <Note label="模糊查询不支持">
        盲索引只支持等值查询；模糊查询不支持的字段必须在接口层明确报错，避免误用（§5.4.2）。
        任何界面不可见明文与密钥材料。
      </Note>

      <div className="mb-3 grid gap-2 md:grid-cols-4">
        <MetricMini label="加密字段" value="4" sub="敏感 + 核心" />
        <MetricMini label="盲索引" value="4" sub="仅等值查询" />
        <MetricMini label="算法" value="SM4" sub="CBC + HMAC-SM3" />
        <MetricMini label="密钥版本" value="v2 ~ v4" sub="按字段隔离" />
      </div>

      <Section title="字段清单" desc="标签驱动加密与脱敏；关闭加密需二次确认">
        <div className="overflow-hidden rounded-[8px] border border-line">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>字段</TableHead>
                <TableHead className="w-[86px]">等级</TableHead>
                <TableHead className="w-[100px]">加密</TableHead>
                <TableHead className="w-[100px]">盲索引</TableHead>
                <TableHead className="w-[120px]">查询能力</TableHead>
                <TableHead className="w-[90px]">密钥版本</TableHead>
                <TableHead className="w-[100px]">最近修改</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((f) => (
                <TableRow key={f.key}>
                  <TableCell>
                    <div className="text-[12px] text-ink">{f.label}</div>
                    <div className="mt-0.5"><CodeTag>{f.key}</CodeTag></div>
                  </TableCell>
                  <TableCell>
                    <Badge variant={f.level === '核心' ? 'danger' : f.level === '敏感' ? 'warn' : 'outline'}>{f.level}</Badge>
                  </TableCell>
                  <TableCell>
                    <button
                      onClick={() => toggle(f)}
                      className={f.enc ? 'inline-flex items-center gap-1 text-[11.5px] text-[color:var(--ok)]' : 'inline-flex items-center gap-1 text-[11.5px] text-muted2'}
                    >
                      {f.enc ? <Eye size={12} /> : <EyeOff size={12} />}
                      {f.enc ? '开启' : '关闭'}
                    </button>
                  </TableCell>
                  <TableCell>
                    {f.index ? <Badge variant="ok">有</Badge> : <Badge variant="outline">无</Badge>}
                  </TableCell>
                  <TableCell className="text-[11px] text-muted">
                    {f.index ? '等值查询；模糊不支持' : '不支持盲查'}
                  </TableCell>
                  <TableCell className="font-mono text-[11.5px] text-muted">{f.versions}</TableCell>
                  <TableCell className="text-[10.5px] text-muted2">{f.updated}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </Section>

      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <Section title="写入与查询链路" desc="§5.4.2">
          <ol className="space-y-2 text-[11.5px] leading-5 text-muted">
            {[
              '业务提交明文 → 策略判定字段等级',
              'SM4 加密得到密文（含密钥版本）→ 同时计算 HMAC-SM3 盲索引',
              '密文与索引分别落库；明文仅在内存中存在',
              '精确查询：条件值计算盲索引 → 命中 → 按版本解密 → 按角色脱敏返回',
              '模糊查询：不支持的字段在接口层明确报错',
            ].map((s, i) => (
              <li key={s} className="flex gap-2">
                <span className="grid size-5 shrink-0 place-items-center rounded-full bg-surface2 text-[10px]">{i + 1}</span>
                {s}
              </li>
            ))}
          </ol>
        </Section>
        <Section title="密文格式" desc="版本化，支持平滑轮换">
          <div className="rounded-[8px] border border-line bg-surface2/60 p-3 font-mono text-[11.5px] text-ink2">
            v4:MK-USER-PHONE:7f3a9c…e21b
          </div>
          <div className="space-y-2">
            <KV k="版本号" v="v4（解密时选择对应密钥）" />
            <KV k="密钥标识" v="MK-USER-PHONE" />
            <KV k="完整性" v="SM4-CBC + HMAC-SM3（先加密后 MAC）" />
            <KV k="轮换" v="新版本加密、旧版本解密；归档后仅解密" />
          </div>
          <ToggleRow label="模糊查询拦截提示" hint="命中不支持字段时返回明确错误码，不返回空集" checked locked onChange={() => {}} />
        </Section>
      </div>

      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent className="sm:max-w-[440px]">
          <DialogHeader>
            <DialogTitle>新增加密字段</DialogTitle>
            <DialogDescription>新增字段默认开启加密与盲索引，可在列表再调整。</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <Input placeholder="字段键，如 user.wechat" value={form.key} onChange={(e) => setForm({ ...form, key: e.target.value })} />
            <Input placeholder="显示名，如 微信号" value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} />
            <Select value={form.level} onValueChange={(v) => setForm({ ...form, level: v })}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="敏感">敏感</SelectItem>
                <SelectItem value="核心">核心</SelectItem>
                <SelectItem value="内部">内部</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <DialogFooter>
            <Button size="sm" variant="outline" onClick={() => setAddOpen(false)}>取消</Button>
            <Button
              size="sm"
              disabled={!form.key || !form.label}
              onClick={() => {
                setRows((prev) => [
                  ...prev,
                  { key: form.key, label: form.label, level: form.level as Field['level'], enc: true, index: true, versions: 'v1', updated: '刚刚' },
                ])
                setAddOpen(false)
                setForm({ key: '', label: '', level: '敏感' })
                toast('字段已加入加密清单（已记审计）')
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

function MetricMini({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="rounded-[8px] border border-line bg-surface px-3 py-2.5">
      <div className="text-[11px] text-muted">{label}</div>
      <div className="text-[17px] font-semibold text-ink">{value}</div>
      <div className="text-[10.5px] text-muted2">{sub}</div>
    </div>
  )
}

/* ------------------------------- 脱敏规则 ------------------------------- */

type MaskRule = {
  field: string
  label: string
  rule: string
  sample: string
  masked: string
  mode: '前端展示' | '服务端返回'
  roles: string
}

const RULES: MaskRule[] = [
  { field: 'user.name', label: '姓名', rule: '保留姓，名替换 *', sample: '张明远', masked: '张**', mode: '前端展示', roles: '全部角色' },
  { field: 'user.phone', label: '手机号', rule: '前 3 后 4', sample: '13810442210', masked: '138****2210', mode: '服务端返回', roles: '体验角色 / 访客' },
  { field: 'user.idcard', label: '身份证号', rule: '前 4 后 4', sample: '110101199001011234', masked: '1101**********1234', mode: '服务端返回', roles: '非审计员' },
  { field: 'user.bank', label: '银行卡号', rule: '后 4 位', sample: '6222020200112345678', masked: '**** **** **** 5678', mode: '服务端返回', roles: '全部角色' },
  { field: 'user.address', label: '联系地址', rule: '保留省市', sample: '北京市海淀区中关村大街 1 号', masked: '北京市海淀区****', mode: '前端展示', roles: '只读访客' },
  { field: 'audit.ip', label: '登录 IP', rule: '保留网段', sample: '10.20.3.21', masked: '10.20.*.*', mode: '前端展示', roles: '非审计员' },
]

export function MaskingPage() {
  const toast = useToast()
  const [rows, setRows] = useState(RULES)
  const [editing, setEditing] = useState<MaskRule | null>(null)
  const [mode, setMode] = useState<MaskRule['mode']>('服务端返回')

  return (
    <>
      <PageHeader
        title="脱敏规则"
        desc="DATA-04 · 姓名、手机号、身份证、银行卡、地址等内置规则；支持前端展示脱敏与服务端返回脱敏两种模式。"
        badge={<Badge variant="outline">PN-DATA-02</Badge>}
        actions={
          <Button size="sm" variant="outline" onClick={() => toast('规则已重新下发（当前会话立即生效）')}>
            <ShieldCheck size={13} /> 下发规则
          </Button>
        }
      />

      <Note label="两种模式">
        <b>服务端返回</b>：响应体中即为脱敏值，适合敏感字段（低权限用户拿不到明文）；
        <b>前端展示</b>：接口返回明文、界面按规则展示，适合内网低敏字段。审计详情默认脱敏（T-05）。
      </Note>

      <Section
        title="内置与自定义规则"
        desc="规则与角色字段级权限（AUTHZ-03）联动；无权限字段不出现在响应体"
        extra={
          <Segmented
            size="sm"
            value={mode}
            onChange={(v) => setMode(v)}
            options={[
              { value: '服务端返回', label: '服务端返回' },
              { value: '前端展示', label: '前端展示' },
            ]}
          />
        }
      >
        <div className="overflow-hidden rounded-[8px] border border-line">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>字段</TableHead>
                <TableHead className="w-[150px]">规则</TableHead>
                <TableHead className="w-[150px]">示例</TableHead>
                <TableHead className="w-[90px]">模式</TableHead>
                <TableHead className="w-[150px]">适用角色</TableHead>
                <TableHead className="w-[70px]">操作</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.field}>
                  <TableCell>
                    <div className="text-[12px] text-ink">{r.label}</div>
                    <div className="mt-0.5"><CodeTag>{r.field}</CodeTag></div>
                  </TableCell>
                  <TableCell className="text-[11.5px] text-muted">{r.rule}</TableCell>
                  <TableCell>
                    <div className="text-[11px] text-muted2">{r.sample}</div>
                    <div className="font-mono text-[11.5px] text-ink2">{r.masked}</div>
                  </TableCell>
                  <TableCell>
                    <Badge variant={r.mode === '服务端返回' ? 'brand' : 'outline'}>{r.mode}</Badge>
                  </TableCell>
                  <TableCell className="text-[11px] text-muted">{r.roles}</TableCell>
                  <TableCell>
                    <Button size="xs" variant="ghost" onClick={() => setEditing(r)}>编辑</Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
        <div className="flex items-center gap-1.5 text-[11px] text-muted2">
          <Lock size={12} /> 脱敏规则变更写审计；导出仍按 DATA-05 走审批与水印。
        </div>
      </Section>

      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="sm:max-w-[440px]">
          <DialogHeader>
            <DialogTitle>编辑脱敏规则</DialogTitle>
            <DialogDescription>{editing?.label} · {editing?.field}</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <div className="mb-1 text-[12px] text-ink2">脱敏模式</div>
              <Segmented
                size="sm"
                value={editing?.mode ?? '服务端返回'}
                onChange={(v) => setEditing((e) => (e ? { ...e, mode: v } : e))}
                options={[
                  { value: '服务端返回', label: '服务端返回' },
                  { value: '前端展示', label: '前端展示' },
                ]}
              />
            </div>
            <div className="rounded-[8px] border border-line bg-surface2/60 p-3">
              <div className="text-[11px] text-muted2">预览</div>
              <div className="mt-0.5 flex items-center gap-3 text-[12px]">
                <span className="text-muted2">原文 {editing?.sample}</span>
                <span>→</span>
                <span className="font-mono text-ink">{editing?.masked}</span>
              </div>
            </div>
            <div className="flex items-start gap-1.5 text-[11px] text-muted">
              <AlertTriangle size={12} className="mt-0.5" /> 切换到服务端返回后，低权限用户响应体即为脱敏值；审计详情仍可二次授权查看明文。
            </div>
          </div>
          <DialogFooter>
            <Button size="sm" variant="outline" onClick={() => setEditing(null)}>取消</Button>
            <Button
              size="sm"
              onClick={() => {
                if (editing) setRows((prev) => prev.map((x) => (x.field === editing.field ? editing : x)))
                setEditing(null)
                toast('脱敏规则已保存（已记审计）')
              }}
            >
              保存
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
