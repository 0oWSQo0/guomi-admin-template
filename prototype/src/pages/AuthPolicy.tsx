import { useMemo, useState } from 'react'
import { AlertTriangle, ArrowDown, ArrowUp, Fingerprint, Lock, ShieldCheck, Smartphone } from 'lucide-react'
import { PageHeader, Note } from '../components/PageHeader'
import { FormRow, Section, ToggleRow } from '../components/settings'
import { useToast } from '../components/toast'
import {
  Badge,
  Button,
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
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '../components/ui'
import { recordAudit } from '../lib/adminStore'
import { cn } from '../lib/utils'

type Factor = { id: string; name: string; kind: '口令' | '证书/UKey' | 'TOTP' | '推送'; state: '启用' | '占位' | '待定' }

const INITIAL_FACTORS: Factor[] = [
  { id: 'pwd', name: '口令', kind: '口令', state: '启用' },
  { id: 'ukey', name: '证书 / UKey', kind: '证书/UKey', state: '占位' },
  { id: 'totp', name: 'TOTP 动态口令', kind: 'TOTP', state: '待定' },
  { id: 'push', name: '推送确认', kind: '推送', state: '待定' },
]

const MATRIX = [
  { role: '系统管理员', intranet: '口令 + 证书/UKey（策略可选）', extranet: '口令 + 证书/UKey（策略可选）' },
  { role: '安全管理员', intranet: '口令 + 证书/UKey（策略可选）', extranet: '口令 + 证书/UKey（策略可选）' },
  { role: '审计员', intranet: '口令', extranet: '口令 + 证书/UKey（策略可选）' },
  { role: '部门主管', intranet: '口令', extranet: '口令' },
  { role: '只读访客', intranet: '口令', extranet: '口令' },
]

export function AuthPolicyPage() {
  const toast = useToast()
  const [tab, setTab] = useState('pwd')
  const [pwd, setPwd] = useState({ min: 8, classes: 3, days: 90, history: 5, weak: true, sameAsAccount: true })
  const [factors, setFactors] = useState(INITIAL_FACTORS)
  const [ukeyOn, setUkeyOn] = useState(false)
  const [guard, setGuard] = useState({ captcha: 3, lock: 5, lockMin: 30, idle: 30, concurrent: 3, absolute: 8 })
  const [dirty, setDirty] = useState(false)
  const [savedAt, setSavedAt] = useState('')

  const pwdIssues = useMemo(() => {
    const out: string[] = []
    if (pwd.min < 8) out.push('口令长度不得低于 8 位')
    if (pwd.classes < 3) out.push('至少 3 类字符')
    if (pwd.days > 180) out.push('有效期不得超过 180 天')
    if (pwd.history < 5) out.push('历史口令不得少于 5 次')
    if (guard.idle > 60) out.push('会话空闲超时不得超过 60 分钟')
    if (guard.absolute > 24) out.push('会话绝对上限不得超过 24 小时')
    if (guard.captcha < 1) out.push('验证码触发阈值至少 1 次')
    return out
  }, [pwd, guard])

  // 原型内部状态统一走这里：写入并标记脏值
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const set = (setter: (v: any) => void, v: any) => {
    setter(v)
    setDirty(true)
  }

  const save = () => {
    if (pwdIssues.length) return
    setDirty(false)
    setSavedAt(new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }))
    recordAudit({
      action: '修改认证策略',
      type: '配置',
      target: '认证策略 / 口令 / 双因子 / 登录防护',
      result: '成功',
      risk: '高',
      detail: {
        summary: '口令策略、因子编排与登录防护参数统一保存；与安装向导第 4 步共用字段。',
        before: { 口令长度: '8', 验证码阈值: '连续失败 3 次', 并发会话: '3' },
        after: {
          口令长度: String(pwd.min),
          验证码阈值: `连续失败 ${guard.captcha} 次`,
          并发会话: String(guard.concurrent),
        },
        approval: '安全参数变更需二次确认；本次已记录前后值',
      },
    })
    toast('认证策略已保存（已记审计）')
  }

  const moveFactor = (i: number, dir: -1 | 1) => {
    const j = i + dir
    if (j < 0 || j >= factors.length) return
    const next = [...factors]
    ;[next[i], next[j]] = [next[j], next[i]]
    set(setFactors, next)
  }

  return (
    <>
      <PageHeader
        title="认证策略"
        desc="AUTH-02 / AUTH-03 · 口令策略、双因子编排与登录防护。与安装向导第 4 步、会话页共用同一份基线与校验。"
        badge={
          <div className="flex gap-1.5">
            <Badge variant="outline">PN-AUTH-03</Badge>
            <Badge variant="warn">安全参数</Badge>
          </div>
        }
        actions={
          <div className="flex items-center gap-2">
            {savedAt && <span className="text-[11px] text-muted2">上次保存 {savedAt}</span>}
            <span className={cn('text-[11.5px]', dirty ? 'text-[color:var(--warn)]' : 'text-muted2')}>
              {dirty ? '未保存' : '已同步'}
            </span>
            <Button size="sm" onClick={save} disabled={!dirty || pwdIssues.length > 0}>
              保存并记审计
            </Button>
          </div>
        }
      />

      <Note label="UKey 口径" tone="warn">
        PRD V4.4 §6.1：V1.0 只做 UKey 策略开关、因子优先级与接口占位，<b>不设计实机插卡、证书选择、驱动安装</b>；
        实机交互随 AUTH-05 在 V1.1 补充。默认关闭，避免「看起来可用」。
      </Note>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="pwd">口令策略</TabsTrigger>
          <TabsTrigger value="mfa">双因子与因子优先级</TabsTrigger>
          <TabsTrigger value="guard">登录与会话防护</TabsTrigger>
        </TabsList>

        <TabsContent value="pwd" className="mt-3 space-y-3">
          <Section title="口令强度" desc="AUTH-02 / §3.5：默认值只可收紧，不可低于下限">
            <div className="grid gap-3 md:grid-cols-3">
              <FormRow label="最小长度" hint="不得低于 8">
                <Input type="number" value={pwd.min} onChange={(e) => set(setPwd, { ...pwd, min: Number(e.target.value) || 0 })} />
              </FormRow>
              <FormRow label="字符类别" hint="至少 3 类">
                <Select value={String(pwd.classes)} onValueChange={(v) => set(setPwd, { ...pwd, classes: Number(v) })}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="3">≥ 3 类（推荐）</SelectItem>
                    <SelectItem value="4">≥ 4 类</SelectItem>
                    <SelectItem value="2">≥ 2 类（不合规）</SelectItem>
                  </SelectContent>
                </Select>
              </FormRow>
              <FormRow label="有效期（天）" hint="≤ 180，默认 90">
                <Input type="number" value={pwd.days} onChange={(e) => set(setPwd, { ...pwd, days: Number(e.target.value) || 0 })} />
              </FormRow>
              <FormRow label="历史口令次数" hint="最近 N 次不得重复">
                <Input type="number" value={pwd.history} onChange={(e) => set(setPwd, { ...pwd, history: Number(e.target.value) || 0 })} />
              </FormRow>
              <FormRow label="生效范围" hint="组织 / 角色可覆盖，但不得放宽">
                <Select defaultValue="global">
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="global">全局默认</SelectItem>
                    <SelectItem value="sec">安全管理员（更严）</SelectItem>
                    <SelectItem value="audit">审计员（更严）</SelectItem>
                  </SelectContent>
                </Select>
              </FormRow>
            </div>
            <div className="grid gap-2 md:grid-cols-2">
              <ToggleRow
                label="弱口令库校验"
                hint="内置常见弱口令与撞库样本；命中直接拒绝"
                checked={pwd.weak}
                onChange={(v) => set(setPwd, { ...pwd, weak: v })}
              />
              <ToggleRow
                label="禁止与账号 / 手机号相同"
                hint="AUTH-02 原文要求"
                checked={pwd.sameAsAccount}
                onChange={(v) => set(setPwd, { ...pwd, sameAsAccount: v })}
                locked
              />
            </div>
            {pwdIssues.length > 0 && (
              <div className="flex items-start gap-2 rounded-[8px] border border-[color:var(--danger)]/30 bg-dangerweak px-3 py-2 text-[11.5px] text-[color:var(--danger)]">
                <AlertTriangle size={13} className="mt-0.5" />
                <div>
                  {pwdIssues.map((i) => (
                    <div key={i}>{i}</div>
                  ))}
                </div>
              </div>
            )}
          </Section>

          <Section title="口令示例校验" desc="评审用：输入口令，实时显示规则命中情况">
            <PasswordProbe />
          </Section>
        </TabsContent>

        <TabsContent value="mfa" className="mt-3 space-y-3">
          <Section
            title="认证因子"
            desc="V1.0 仅「口令」可用；「证书/UKey」保留策略与接口占位，TOTP / 推送待 P-03 拍板"
            extra={<Badge variant="warn">V1.1 实机</Badge>}
          >
            <div className="space-y-2">
              {factors.map((f, i) => (
                <div key={f.id} className="flex items-center gap-3 rounded-[8px] border border-line px-3 py-2">
                  <span className="grid size-6 place-items-center rounded-[6px] bg-surface2 text-[10.5px] text-muted">{i + 1}</span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 text-[12.5px] text-ink">
                      {f.kind === '口令' ? <Lock size={12} /> : f.kind === '证书/UKey' ? <Fingerprint size={12} /> : <Smartphone size={12} />}
                      {f.name}
                      <Badge variant={f.state === '启用' ? 'ok' : f.state === '占位' ? 'warn' : 'outline'}>{f.state}</Badge>
                    </div>
                    <div className="text-[10.5px] text-muted2">
                      {f.id === 'ukey'
                        ? '策略开关 + 接口占位；不提供插卡、证书选择、驱动安装流程'
                        : f.id === 'pwd'
                          ? '默认因子，不可关闭'
                          : 'PRD 未给 V1.0 取值，原型不提供配置控件'}
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <Button size="icon-sm" variant="ghost" onClick={() => moveFactor(i, -1)} disabled={i === 0}>
                      <ArrowUp size={13} />
                    </Button>
                    <Button size="icon-sm" variant="ghost" onClick={() => moveFactor(i, 1)} disabled={i === factors.length - 1}>
                      <ArrowDown size={13} />
                    </Button>
                    {f.id === 'ukey' && <SwitchMini checked={ukeyOn} onChange={(v) => { setUkeyOn(v); setDirty(true) }} />}
                  </div>
                </div>
              ))}
            </div>
            <div className="rounded-[8px] border border-dashed border-line2 px-3 py-2 text-[11px] leading-4 text-muted">
              因子优先级用上移/下移（I-12 不做拖拽）；顺序影响挑战顺序与审计记录，不改变实际可用因子。
              UKey 开关：{ukeyOn ? '已开启（接口占位，实机不可用）' : '默认关闭'}。
            </div>
          </Section>

          <Section title="按角色 / 场景编排" desc="AUTH-03：按角色与内网/外网场景配置策略">
            <div className="overflow-hidden rounded-[8px] border border-line">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-[180px]">角色</TableHead>
                    <TableHead>内网</TableHead>
                    <TableHead>外网</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {MATRIX.map((m) => (
                    <TableRow key={m.role}>
                      <TableCell className="text-[12px] text-ink">{m.role}</TableCell>
                      <TableCell className="text-[11.5px] text-muted">{m.intranet}</TableCell>
                      <TableCell className="text-[11.5px] text-muted">{m.extranet}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            <div className="text-[11px] text-muted2">
              说明：策略为「至少一种密码技术可配置」，不强制双因子；证书/UKey 生效需 V1.1 实机接入（P-04 待拍板默认值）。
            </div>
          </Section>
        </TabsContent>

        <TabsContent value="guard" className="mt-3 space-y-3">
          <Section title="登录失败与验证码" desc="AUTH-04 / NET-06 / v0.2.1 定值">
            <div className="grid gap-3 md:grid-cols-3">
              <FormRow label="验证码触发" hint="连续失败 N 次后出现（已定：3）">
                <Input type="number" value={guard.captcha} onChange={(e) => set(setGuard, { ...guard, captcha: Number(e.target.value) || 0 })} />
              </FormRow>
              <FormRow label="失败锁定次数" hint="账号 + IP 双维度">
                <Input type="number" value={guard.lock} onChange={(e) => set(setGuard, { ...guard, lock: Number(e.target.value) || 0 })} />
              </FormRow>
              <FormRow label="锁定时长（分钟）">
                <Input type="number" value={guard.lockMin} onChange={(e) => set(setGuard, { ...guard, lockMin: Number(e.target.value) || 0 })} />
              </FormRow>
            </div>
            <div className="text-[11px] text-muted2">验证码与锁定叠加使用，不互相替代；锁定与超时均产生审计。</div>
          </Section>

          <Section title="会话控制" desc="AUTH-04 / v0.2.1 定值：并发 3、绝对 8 小时、空闲 30 分钟">
            <div className="grid gap-3 md:grid-cols-3">
              <FormRow label="空闲超时（分钟）" hint="≤ 60">
                <Input type="number" value={guard.idle} onChange={(e) => set(setGuard, { ...guard, idle: Number(e.target.value) || 0 })} />
              </FormRow>
              <FormRow label="并发会话数" hint="超限踢最早会话">
                <Input type="number" value={guard.concurrent} onChange={(e) => set(setGuard, { ...guard, concurrent: Number(e.target.value) || 0 })} />
              </FormRow>
              <FormRow label="绝对上限（小时）" hint="与空闲先到先算">
                <Input type="number" value={guard.absolute} onChange={(e) => set(setGuard, { ...guard, absolute: Number(e.target.value) || 0 })} />
              </FormRow>
            </div>
            <div className="flex items-center gap-2 rounded-[8px] border border-line bg-surface2/60 px-3 py-2 text-[11.5px] text-muted">
              <ShieldCheck size={13} className="text-[color:var(--ok)]" />
              保存后对全部在线会话生效；当前会话立即刷新，其他会话下次请求生效（T-04）。
            </div>
          </Section>
        </TabsContent>
      </Tabs>
    </>
  )
}

function SwitchMini({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <Segmented
      size="sm"
      value={checked ? 'on' : 'off'}
      onChange={(v) => onChange(v === 'on')}
      options={[
        { value: 'off', label: '关' },
        { value: 'on', label: '开' },
      ]}
    />
  )
}

function PasswordProbe() {
  const [v, setV] = useState('Gm@2026pass')
  const classes = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(v)).length
  const checks = [
    { label: '长度 ≥ 8', ok: v.length >= 8 },
    { label: '≥ 3 类字符', ok: classes >= 3 },
    { label: '不含账号', ok: !v.toLowerCase().includes('admin') },
    { label: '未命中弱口令库', ok: !['12345678', 'Admin@123', 'Password1'].includes(v) },
  ]
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Input value={v} onChange={(e) => setV(e.target.value)} className="max-w-[280px]" placeholder="输入口令做示例校验" />
      <div className="flex flex-wrap gap-2">
        {checks.map((c) => (
          <Badge key={c.label} variant={c.ok ? 'ok' : 'danger'}>
            {c.label}
          </Badge>
        ))}
      </div>
      <span className="text-[11px] text-muted2">仅演示校验规则，不落库、不回传。</span>
    </div>
  )
}
