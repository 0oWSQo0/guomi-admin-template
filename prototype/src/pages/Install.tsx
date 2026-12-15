import { useMemo, useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  Cpu,
  Database,
  FileWarning,
  Info,
  KeyRound,
  Loader2,
  Lock,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Upload,
  UserCog,
  XCircle,
} from 'lucide-react'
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
  Segmented,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '../components/ui'
import { useToast } from '../components/toast'
import { cn } from '../lib/utils'
import {
  BASELINE_DEFAULT,
  DEMO_TOKEN,
  ENV_ITEMS,
  INSTALL_VERSION,
  clearInstall,
  loadInstall,
  saveInstall,
  validateBaseline,
  type Baseline,
  type EnvItem,
  type InstallState,
} from '../lib/install'

type DbConfig = {
  type: string
  host: string
  port: string
  name: string
  user: string
  password: string
  charset: string
  timezone: string
  ssl: boolean
  pool: string
}

const STEPS = [
  { key: 'token', label: '令牌校验', icon: KeyRound },
  { key: 'env', label: '环境检测', icon: Cpu },
  { key: 'db', label: '数据库配置', icon: Database },
  { key: 'admin', label: '管理员创建', icon: UserCog },
  { key: 'baseline', label: '安全基线', icon: SlidersHorizontal },
  { key: 'license', label: '许可与完成', icon: BadgeCheck },
]

export function InstallPage({ go }: { go: (p: string) => void }) {
  const toast = useToast()
  const [state, setState] = useState<InstallState>(() => loadInstall())
  const [step, setStep] = useState(0)
  const [maxStep, setMaxStep] = useState(0)

  /* 令牌 */
  const [token, setToken] = useState('')
  const [tokenCase, setTokenCase] = useState<'normal' | 'expired' | 'used'>('normal')
  const [tokenError, setTokenError] = useState<{ title: string; desc: string } | null>(null)
  const [attempts, setAttempts] = useState(0)
  const [tokenLocked, setTokenLocked] = useState(false)

  /* 环境 */
  const [env, setEnv] = useState<EnvItem[]>(ENV_ITEMS)
  const [checking, setChecking] = useState(false)
  const [blockSim, setBlockSim] = useState(false)
  const [warnAck, setWarnAck] = useState(false)
  const [checkedAt, setCheckedAt] = useState('14:02:11')

  /* 数据库 */
  const [db, setDb] = useState<DbConfig>({
    type: 'mariadb',
    host: '10.20.8.31',
    port: '3306',
    name: 'admin_base',
    user: 'atm_app',
    password: 'Str0ng#Pass',
    charset: 'utf8mb4',
    timezone: 'Asia/Shanghai',
    ssl: true,
    pool: '20',
  })
  const [showAdvanced, setShowAdvanced] = useState(false)
  const [dbTest, setDbTest] = useState<'idle' | 'testing' | 'ok' | 'error'>('idle')
  const [dbError, setDbError] = useState('网络不可达')
  const [migrate, setMigrate] = useState<'idle' | 'running' | 'ok' | 'fail'>('idle')
  const [migrateFailSim, setMigrateFailSim] = useState(false)

  /* 管理员 */
  const [admin, setAdmin] = useState({
    account: 'secadmin',
    password: '',
    confirm: '',
    name: '王斯羽',
    email: 'secadmin@example.gov.cn',
    phone: '13800001234',
  })

  /* 基线 */
  const [baseline, setBaseline] = useState<Baseline>(BASELINE_DEFAULT)
  const [baselineTouched, setBaselineTouched] = useState(false)

  /* 许可 */
  const [license, setLicense] = useState({ type: '正式', seats: '500', expiry: '2027-12-31', file: '' })
  const [installPhase, setInstallPhase] = useState<0 | 1 | 2 | 3 | 4 | 5>(0)

  const baselineIssues = useMemo(() => validateBaseline(baseline), [baseline])
  const blockFails = env.filter((e) => e.level === 'BLOCK' && e.status === 'fail')
  const warns = env.filter((e) => e.level === 'WARN')

  const pwdChecks = passwordChecks(admin.password, admin.account)
  const pwdOk = pwdChecks.every((c) => c.ok)
  const adminOk = pwdOk && admin.confirm === admin.password && admin.account.length >= 4 && !!admin.name

  /* ----------------------------- 动作 ----------------------------- */

  const verifyToken = () => {
    if (tokenLocked) return
    setTokenError(null)
    if (!token.trim()) {
      setTokenError({ title: '令牌必填', desc: '请输入 data/install.token 中的一次性安装令牌。' })
      return
    }
    if (tokenCase === 'expired') {
      setTokenError({ title: '令牌已过期', desc: '令牌默认 30 分钟有效，请到服务器重新生成（运维路径，不在界面提供）。' })
      return
    }
    if (tokenCase === 'used') {
      setTokenError({ title: '令牌已使用', desc: '一次性令牌使用后立即失效，不能重复使用。' })
      return
    }
    if (token.replace(/\s/g, '').toUpperCase() !== DEMO_TOKEN) {
      const next = attempts + 1
      setAttempts(next)
      setTokenError({
        title: '令牌无效',
        desc: next >= 5 ? '连续错误 5 次，安装接口已限流 60 秒。' : `校验失败（第 ${next}/5 次），请检查本机 data/install.token。`,
      })
      if (next >= 5) {
        setTokenLocked(true)
        window.setTimeout(() => {
          setTokenLocked(false)
          setAttempts(0)
        }, 2000)
      }
      return
    }
    toast('令牌校验通过（使用后立即失效）')
    setMaxStep((m) => Math.max(m, 1))
    setStep(1)
  }

  const runEnvCheck = () => {
    setChecking(true)
    setWarnAck(false)
    window.setTimeout(() => {
      setEnv(
        ENV_ITEMS.map((e) =>
          blockSim && e.id === 'disk'
            ? { ...e, status: 'fail', detail: '/data 剩余 8.4 GB，低于 20 GB 下限', fix: '清理磁盘或挂载新数据盘后重新检测' }
            : { ...e },
        ),
      )
      setCheckedAt(new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit' }))
      setChecking(false)
    }, 900)
  }

  const testDb = () => {
    setDbTest('testing')
    window.setTimeout(() => {
      if (dbError === '无') setDbTest('ok')
      else setDbTest('error')
    }, 800)
  }

  const next = () => {
    if (step === 1) {
      if (blockFails.length || !warnAck) return
      setStep(2)
    } else if (step === 2) {
      if (dbTest !== 'ok') return
      if (migrate !== 'ok') {
        setMigrate('running')
        window.setTimeout(() => setMigrate(migrateFailSim ? 'fail' : 'ok'), 1100)
        return
      }
      setStep(3)
    } else if (step === 3) {
      if (!adminOk) return
      setStep(4)
    } else if (step === 4) {
      if (baselineIssues.length) return
      setStep(5)
    }
    setMaxStep((m) => Math.max(m, step + 1))
  }

  const prev = () => setStep((s) => Math.max(0, s - 1))

  const runInstall = () => {
    setInstallPhase(1)
    const seq: [number, number][] = [
      [2, 550],
      [3, 1100],
      [4, 1650],
      [5, 2200],
    ]
    seq.forEach(([phase, delay]) => window.setTimeout(() => setInstallPhase(phase as 1 | 2 | 3 | 4 | 5), delay))
    window.setTimeout(() => {
      const nextState: InstallState = {
        installed: true,
        completedAt: new Date().toLocaleString('zh-CN'),
        tokenUsedAt: new Date().toLocaleString('zh-CN'),
        version: INSTALL_VERSION,
        license: { type: license.type, seats: Number(license.seats), expiry: license.expiry },
        baseline,
        admin: { account: admin.account, name: admin.name, email: admin.email },
      }
      saveInstall(nextState)
      setState(nextState)
    }, 2600)
  }

  const resetDemo = () => {
    clearInstall()
    setState({ installed: false })
    setStep(0)
    setMaxStep(0)
    setToken('')
    setTokenError(null)
    setDbTest('idle')
    setMigrate('idle')
    setInstallPhase(0)
    setWarnAck(false)
  }

  if (state.installed) {
    return <InstalledLock state={state} go={go} onReset={resetDemo} />
  }

  const canNext =
    step === 0 ||
    (step === 1 && blockFails.length === 0 && warnAck) ||
    (step === 2 && dbTest === 'ok' && migrate !== 'running') ||
    (step === 3 && adminOk) ||
    (step === 4 && baselineIssues.length === 0) ||
    step === 5

  return (
    <div className="min-h-screen bg-canvas">
      <div className="flex h-13 items-center gap-3 border-b border-line bg-surface px-5">
        <div className="grid size-7 place-items-center rounded-[7px] bg-brand text-[13px] font-bold text-onbrand">密</div>
        <div className="leading-tight">
          <div className="text-[13px] font-semibold text-ink">管理基座 · Web 安装初始化</div>
          <div className="text-[10.5px] text-muted2">PN-OPS-01~06 / OPS-08 · 未初始化环境唯一入口</div>
        </div>
        <div className="flex-1" />
        <Badge variant="warn">原型演示：安装状态仅本机模拟</Badge>
        <Button size="xs" variant="ghost" onClick={resetDemo}>
          <RotateCcw size={12} /> 重置演示
        </Button>
      </div>

      <div className="mx-auto grid max-w-[1120px] gap-4 px-5 py-5 lg:grid-cols-[208px_minmax(0,1fr)]">
        <StepRail step={step} maxStep={maxStep} onJump={(i) => i <= maxStep && setStep(i)} />

        <div className="min-w-0">
          <div className="mb-3 flex items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-[17px] font-semibold text-ink">
                  第 {step} 步 · {STEPS[step].label}
                </h1>
                <Badge variant="outline">{step === 0 ? '一次性令牌' : 'P0'}</Badge>
              </div>
              <p className="mt-1 max-w-[720px] text-[12px] leading-5 text-muted">
                {step === 0
                  ? '安装入口只对持有一次性令牌的本地/私网运维人员开放；令牌默认 30 分钟、使用即失效，文件不可通过 HTTP 读取。'
                  : step === 1
                    ? 'BLOCK 项失败禁止下一步；WARN 项可继续但需勾选已知悉；INFO 仅展示。'
                    : step === 2
                      ? '连接测试通过后才能执行版本化迁移与最小种子数据；失败回滚并保持未初始化。'
                      : step === 3
                        ? '初始超级管理员仅用于初始化，首次登录后须强制降权（AUTHZ-04）。'
                        : step === 4
                          ? '与认证策略、会话、审计留存、密码服务、导出审批共用同一份字段与校验（§3.5）。'
                          : '许可信息只做展示与导入；完成后写入 install.lock 与数据库标记，安装路由关闭。'}
              </p>
            </div>
            <Badge variant="outline">步骤 {step + 1}/6</Badge>
          </div>

          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={step}
              initial={{ opacity: 0, x: 8 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -8 }}
              transition={{ duration: 0.16, ease: 'easeOut' }}
            >
              {step === 0 && (
                <TokenGate
                  token={token}
                  setToken={setToken}
                  tokenCase={tokenCase}
                  setTokenCase={setTokenCase}
                  error={tokenError}
                  attempts={attempts}
                  locked={tokenLocked}
                  onVerify={verifyToken}
                />
              )}
              {step === 1 && (
                <EnvStep
                  env={env}
                  checking={checking}
                  blockSim={blockSim}
                  setBlockSim={setBlockSim}
                  warnAck={warnAck}
                  setWarnAck={setWarnAck}
                  checkedAt={checkedAt}
                  onRecheck={runEnvCheck}
                  onCopy={() => toast('诊断信息已复制（已脱敏，不含口令）')}
                />
              )}
              {step === 2 && (
                <DbStep
                  db={db}
                  setDb={setDb}
                  advanced={showAdvanced}
                  setAdvanced={setShowAdvanced}
                  test={dbTest}
                  error={dbError}
                  setError={(v) => {
                    setDbError(v)
                    setDbTest('idle')
                  }}
                  onTest={testDb}
                  migrate={migrate}
                  failSim={migrateFailSim}
                  setFailSim={setMigrateFailSim}
                />
              )}
              {step === 3 && (
                <AdminStep admin={admin} setAdmin={setAdmin} checks={pwdChecks} ok={adminOk} />
              )}
              {step === 4 && (
                <BaselineStep
                  baseline={baseline}
                  setBaseline={(patch) => {
                    setBaselineTouched(true)
                    setBaseline((b) => ({ ...b, ...patch }))
                  }}
                  issues={baselineIssues}
                  touched={baselineTouched}
                  onRestore={() => {
                    setBaseline(BASELINE_DEFAULT)
                    setBaselineTouched(false)
                  }}
                />
              )}
              {step === 5 && (
                <LicenseStep
                  license={license}
                  setLicense={setLicense}
                  baseline={baseline}
                  admin={admin}
                  db={db}
                  phase={installPhase}
                  onInstall={runInstall}
                  onPickFile={() => setLicense((l) => ({ ...l, file: 'license_2027_v1.lic' }))}
                />
              )}
            </motion.div>
          </AnimatePresence>

          {step > 0 && installPhase === 0 && (
            <div className="mt-4 flex items-center gap-2">
              <Button size="sm" variant="outline" onClick={prev}>
                <ArrowLeft size={13} /> 上一步
              </Button>
              <div className="flex-1" />
              {step === 2 && dbTest !== 'ok' && (
                <span className="text-[11.5px] text-muted">需先通过连接测试</span>
              )}
              {step === 2 && migrate === 'running' && (
                <span className="flex items-center gap-1.5 text-[11.5px] text-muted">
                  <Loader2 size={12} className="animate-spin" /> 迁移执行中…
                </span>
              )}
              {step === 4 && baselineIssues.length > 0 && (
                <span className="text-[11.5px] text-[color:var(--danger)]">基线有 {baselineIssues.length} 项越界</span>
              )}
              {step < 5 ? (
                <Button size="sm" onClick={next} disabled={!canNext}>
                  下一步 <ArrowRight size={13} />
                </Button>
              ) : (
                <span className="text-[11.5px] text-muted">第 5 步内完成安装与锁定</span>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

/* ------------------------------- 步骤条 ------------------------------- */
function StepRail({ step, maxStep, onJump }: { step: number; maxStep: number; onJump: (i: number) => void }) {
  return (
    <Card className="h-fit p-2">
      {STEPS.map((s, i) => {
        const Icon = s.icon
        const done = i < step || (i < maxStep && i !== step)
        const active = i === step
        const locked = i > maxStep
        return (
          <button
            key={s.key}
            onClick={() => onJump(i)}
            disabled={locked}
            className={cn(
              'flex w-full items-center gap-2 rounded-[7px] px-2 py-2 text-left transition-colors',
              active ? 'bg-brandweak text-brand' : locked ? 'text-muted2' : 'text-ink2 hover:bg-surface2',
            )}
          >
            <span
              className={cn(
                'grid size-6 shrink-0 place-items-center rounded-full border text-[11px]',
                active
                  ? 'border-brand bg-brand text-onbrand'
                  : done
                    ? 'border-[color:var(--ok)] bg-okweak text-[color:var(--ok)]'
                    : 'border-line2 text-muted2',
              )}
            >
              {done ? <Check size={12} /> : <Icon size={12} />}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[12.5px]">{s.label}</span>
              <span className="block text-[10.5px] text-muted2">
                {i === 0 ? '入口守卫' : `第 ${i} 步`}
                {locked ? ' · 禁止跳步' : ''}
              </span>
            </span>
          </button>
        )
      })}
      <div className="mx-2 mt-2 rounded-[7px] border border-dashed border-line2 px-2 py-2 text-[10.5px] leading-4 text-muted">
        未初始化时除 /install、健康检查与静态资源外全部拒绝（OPS-08）。
      </div>
    </Card>
  )
}

/* ------------------------------- 令牌 ------------------------------- */
function TokenGate({
  token,
  setToken,
  tokenCase,
  setTokenCase,
  error,
  attempts,
  locked,
  onVerify,
}: {
  token: string
  setToken: (v: string) => void
  tokenCase: 'normal' | 'expired' | 'used'
  setTokenCase: (v: 'normal' | 'expired' | 'used') => void
  error: { title: string; desc: string } | null
  attempts: number
  locked: boolean
  onVerify: () => void
}) {
  const toast = useToast()
  return (
    <Card>
      <CardHeader>
        <CardTitle>一次性安装令牌</CardTitle>
        <Badge variant="outline">OPS-08</Badge>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="rounded-[8px] border border-line bg-surface2/60 p-3 text-[11.5px] leading-5 text-muted">
          令牌写入 <code className="rounded bg-surface px-1">data/install.token</code>（0600），仅在服务器本地控制台提示；
          默认 <b className="text-ink2">30 分钟</b>有效，使用即失效；默认只允许回环/私网访问，安装接口限流。
        </div>

        <div className="flex items-end gap-2">
          <div className="flex-1">
            <Label htmlFor="token" className="mb-1.5 block text-[12px]">
              安装令牌
            </Label>
            <Input
              id="token"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder="GMP-INSTALL-XXXX-XXXX"
              disabled={locked}
              aria-invalid={!!error}
              className="font-mono"
            />
          </div>
          <Button onClick={onVerify} disabled={locked}>
            {locked ? <Loader2 size={13} className="animate-spin" /> : <Lock size={13} />}
            校验并继续
          </Button>
        </div>

        <div className="flex items-center gap-2 text-[11.5px] text-muted">
          <span>原型演示令牌：</span>
          <code className="rounded bg-surface2 px-1.5 py-0.5 font-mono text-ink2">{DEMO_TOKEN}</code>
          <Button
            size="xs"
            variant="ghost"
            onClick={() => {
              navigator.clipboard?.writeText(DEMO_TOKEN)
              toast('已复制演示令牌')
            }}
          >
            <Copy size={11} /> 复制
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-2 rounded-[8px] border border-dashed border-line2 p-2.5">
          <span className="text-[11.5px] text-muted">原型：演示失败态</span>
          <Segmented
            size="sm"
            value={tokenCase}
            onChange={(v) => setTokenCase(v)}
            options={[
              { value: 'normal', label: '正常' },
              { value: 'expired', label: '已过期' },
              { value: 'used', label: '已使用' },
            ]}
          />
          <span className="text-[11px] text-muted2">仅切换校验结果，不改变输入</span>
        </div>

        {error && (
          <div className="flex items-start gap-2 rounded-[8px] border border-[color:var(--danger)]/30 bg-dangerweak px-3 py-2.5 text-[12px] text-[color:var(--danger)]">
            <XCircle size={14} className="mt-0.5 shrink-0" />
            <div>
              <div className="font-medium">{error.title}</div>
              <div className="mt-0.5 opacity-90">{error.desc}</div>
            </div>
          </div>
        )}

        {attempts > 0 && attempts < 5 && (
          <div className="text-[11px] text-muted2">连续错误 {attempts}/5 次后触发安装接口限流。</div>
        )}

        <div className="grid gap-2 text-[11px] text-muted sm:grid-cols-3">
          <MiniFact icon={<Lock size={12} />} title="仅本地文件" desc="令牌文件不可通过 HTTP 读取" />
          <MiniFact icon={<ShieldCheck size={12} />} title="默认私网" desc="非允许网段直接拒绝" />
          <MiniFact icon={<RefreshCw size={12} />} title="使用即失效" desc="重复使用返回「已使用」" />
        </div>
      </CardContent>
    </Card>
  )
}

/* ------------------------------- 环境 ------------------------------- */
function EnvStep({
  env,
  checking,
  blockSim,
  setBlockSim,
  warnAck,
  setWarnAck,
  checkedAt,
  onRecheck,
  onCopy,
}: {
  env: EnvItem[]
  checking: boolean
  blockSim: boolean
  setBlockSim: (v: boolean) => void
  warnAck: boolean
  setWarnAck: (v: boolean) => void
  checkedAt: string
  onRecheck: () => void
  onCopy: () => void
}) {
  const groups: { level: EnvItem['level']; title: string; tone: 'danger' | 'warn' | 'outline' }[] = [
    { level: 'BLOCK', title: 'BLOCK · 阻断项', tone: 'danger' },
    { level: 'WARN', title: 'WARN · 告警项', tone: 'warn' },
    { level: 'INFO', title: 'INFO · 信息项', tone: 'outline' },
  ]
  const blockFails = env.filter((e) => e.level === 'BLOCK' && e.status === 'fail')
  const warnCount = env.filter((e) => e.level === 'WARN' && e.status === 'warn').length

  return (
    <div className="space-y-3">
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <CardTitle>环境检测</CardTitle>
            <Badge variant={blockFails.length ? 'danger' : warnCount ? 'warn' : 'ok'}>
              {blockFails.length ? `${blockFails.length} 项阻断` : warnCount ? `${warnCount} 项告警` : '全部通过'}
            </Badge>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[11px] text-muted2">上次检测 {checkedAt}</span>
            <Button size="xs" variant="outline" onClick={onRecheck} disabled={checking}>
              <RefreshCw size={11} className={checking ? 'animate-spin' : undefined} /> 重新检测
            </Button>
            <Button size="xs" variant="ghost" onClick={onCopy}>
              <Copy size={11} /> 复制诊断
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex items-center gap-2 rounded-[8px] border border-dashed border-line2 px-3 py-2">
            <span className="text-[11.5px] text-muted">原型：模拟 BLOCK 失败（磁盘不足）</span>
            <Switch checked={blockSim} onCheckedChange={setBlockSim} />
            <div className="flex-1" />
            <span className="text-[11px] text-muted2">开启后点「重新检测」生效</span>
          </div>

          {checking ? (
            <div className="space-y-2">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="h-9 animate-pulse rounded-[7px] bg-surface2" />
              ))}
            </div>
          ) : (
            groups.map((g) => {
              const items = env.filter((e) => e.level === g.level)
              const fails = items.filter((e) => e.status === 'fail').length
              return (
                <div key={g.level}>
                  <div className="mb-1.5 flex items-center gap-2">
                    <Badge variant={g.tone}>{g.title}</Badge>
                    <span className="text-[11px] text-muted2">
                      {items.length} 项
                      {fails ? ` · ${fails} 项失败` : ''}
                    </span>
                  </div>
                  <div className="overflow-hidden rounded-[8px] border border-line">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="w-[180px]">检测项</TableHead>
                          <TableHead>结果</TableHead>
                          <TableHead className="w-[92px]">状态</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {items.map((e) => (
                          <TableRow key={e.id}>
                            <TableCell className="text-[12px] text-ink">{e.name}</TableCell>
                            <TableCell className="text-[11.5px] text-muted">
                              {e.detail}
                              {e.status === 'fail' && e.fix && (
                                <div className="mt-0.5 text-[11px] text-[color:var(--danger)]">处理建议：{e.fix}</div>
                              )}
                            </TableCell>
                            <TableCell>
                              <StatusLine status={e.status} />
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </div>
              )
            })
          )}

          {blockFails.length > 0 && (
            <div className="flex items-start gap-2 rounded-[8px] border border-[color:var(--danger)]/30 bg-dangerweak px-3 py-2.5 text-[12px] text-[color:var(--danger)]">
              <AlertTriangle size={14} className="mt-0.5 shrink-0" />
              <div>
                <div className="font-medium">存在 BLOCK 项失败，禁止进入下一步</div>
                <div className="mt-0.5">按「处理建议」修复后重新检测；诊断信息已脱敏，可复制给运维。</div>
              </div>
            </div>
          )}

          <label className="flex items-start gap-2 rounded-[8px] border border-line px-3 py-2.5">
            <Checkbox checked={warnAck} onCheckedChange={(v) => setWarnAck(v === true)} className="mt-0.5" />
            <span className="text-[11.5px] leading-5 text-ink2">
              我已阅读并知悉 WARN 项的影响（OCSP 暂不可用、未启用 Redis），继续安装。
              <span className="block text-[11px] text-muted2">未勾选不允许下一步；WARN 不阻断安装。</span>
            </span>
          </label>
        </CardContent>
      </Card>
    </div>
  )
}

function StatusLine({ status }: { status: EnvItem['status'] }) {
  if (status === 'pass')
    return (
      <span className="inline-flex items-center gap-1 text-[11.5px] text-[color:var(--ok)]">
        <CheckCircle2 size={12} /> 通过
      </span>
    )
  if (status === 'warn')
    return (
      <span className="inline-flex items-center gap-1 text-[11.5px] text-[color:var(--warn)]">
        <AlertTriangle size={12} /> 告警
      </span>
    )
  if (status === 'fail')
    return (
      <span className="inline-flex items-center gap-1 text-[11.5px] text-[color:var(--danger)]">
        <XCircle size={12} /> 失败
      </span>
    )
  return (
    <span className="inline-flex items-center gap-1 text-[11.5px] text-muted">
      <Info size={12} /> 信息
    </span>
  )
}

/* ------------------------------- 数据库 ------------------------------- */
function DbStep({
  db,
  setDb,
  advanced,
  setAdvanced,
  test,
  error,
  setError,
  onTest,
  migrate,
  failSim,
  setFailSim,
}: {
  db: DbConfig
  setDb: (v: DbConfig) => void
  advanced: boolean
  setAdvanced: (v: boolean) => void
  test: 'idle' | 'testing' | 'ok' | 'error'
  error: string
  setError: (v: string) => void
  onTest: () => void
  migrate: 'idle' | 'running' | 'ok' | 'fail'
  failSim: boolean
  setFailSim: (v: boolean) => void
}) {
  const set = (k: keyof DbConfig, v: string | boolean) => setDb({ ...db, [k]: v })
  const isSqlite = db.type === 'sqlite'
  const errors = [
    '网络不可达',
    '认证失败',
    '账号权限不足',
    '数据库不存在',
    '字符集不兼容',
    '版本不支持',
    '无',
  ]

  return (
    <div className="space-y-3">
      <Card>
        <CardHeader>
          <CardTitle>数据库配置</CardTitle>
          <Badge variant="outline">MariaDB 11.4 为默认</Badge>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid gap-3 md:grid-cols-2">
            <Field label="数据库类型">
              <Select value={String(db.type)} onValueChange={(v) => set('type', v)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="mariadb">MariaDB 11.4（默认）</SelectItem>
                  <SelectItem value="sqlite">SQLite（单机/边缘，显式启用）</SelectItem>
                  <SelectItem value="dm">达梦 DM8</SelectItem>
                  <SelectItem value="kingbase">人大金仓 KingbaseES</SelectItem>
                  <SelectItem value="opengauss">openGauss</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <Field label="字符集">
              <Select value={String(db.charset)} onValueChange={(v) => set('charset', v)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="utf8mb4">utf8mb4</SelectItem>
                  <SelectItem value="utf8">utf8</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            {!isSqlite && (
              <>
                <Field label="主机">
                  <Input value={String(db.host)} onChange={(e) => set('host', e.target.value)} />
                </Field>
                <Field label="端口">
                  <Input value={String(db.port)} onChange={(e) => set('port', e.target.value)} />
                </Field>
              </>
            )}
            <Field label="数据库名">
              <Input value={String(db.name)} onChange={(e) => set('name', e.target.value)} />
            </Field>
            {!isSqlite && (
              <>
                <Field label="账号">
                  <Input value={String(db.user)} onChange={(e) => set('user', e.target.value)} />
                </Field>
                <Field label="口令">
                  <Input type="password" value={String(db.password)} onChange={(e) => set('password', e.target.value)} />
                </Field>
              </>
            )}
            <Field label="时区">
              <Select value={String(db.timezone)} onValueChange={(v) => set('timezone', v)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Asia/Shanghai">Asia/Shanghai</SelectItem>
                  <SelectItem value="UTC">UTC</SelectItem>
                </SelectContent>
              </Select>
            </Field>
          </div>

          <button
            onClick={() => setAdvanced(!advanced)}
            className="flex items-center gap-1 text-[11.5px] text-muted hover:text-ink"
          >
            <ChevronDown size={12} className={cn('transition-transform', advanced && 'rotate-180')} />
            高级（SSL / 超时 / 连接池）
          </button>
          {advanced && (
            <div className="grid gap-3 rounded-[8px] border border-line bg-surface2/50 p-3 md:grid-cols-3">
              <Field label="SSL">
                <div className="flex items-center gap-2 pt-1.5">
                  <Switch checked={!!db.ssl} onCheckedChange={(v) => set('ssl', v)} />
                  <span className="text-[11.5px] text-muted">强制 TLS</span>
                </div>
              </Field>
              <Field label="连接池上限">
                <Input value={String(db.pool)} onChange={(e) => set('pool', e.target.value)} />
              </Field>
              <Field label="连接超时">
                <Input defaultValue="5s" />
              </Field>
            </div>
          )}

          <div className="flex flex-wrap items-end gap-2 rounded-[8px] border border-dashed border-line2 p-2.5">
            <div className="min-w-[190px] flex-1">
              <Field label="原型：模拟失败原因">
                <Select value={error} onValueChange={setError}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {errors.map((e) => (
                      <SelectItem key={e} value={e}>
                        {e === '无' ? '连接成功' : e}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            </div>
            <Button size="sm" variant="outline" onClick={onTest} disabled={test === 'testing'}>
              {test === 'testing' ? <Loader2 size={13} className="animate-spin" /> : <Database size={13} />}
              测试连接
            </Button>
          </div>

          {test === 'error' && (
            <div className="flex items-start gap-2 rounded-[8px] border border-[color:var(--danger)]/30 bg-dangerweak px-3 py-2.5 text-[12px] text-[color:var(--danger)]">
              <XCircle size={14} className="mt-0.5 shrink-0" />
              <div>
                <div className="font-medium">连接失败：{error}</div>
                <div className="mt-0.5 opacity-90">
                  {error === '版本不支持'
                    ? '要求 MariaDB 11.4；当前 10.6 不在支持范围。'
                    : error === '字符集不兼容'
                      ? '库字符集不是 utf8mb4，请先创建兼容库。'
                      : error === '账号权限不足'
                        ? '账号缺少 DDL 与迁移权限，请按部署手册授权。'
                        : '错误已脱敏，不落盘口令；修正后可重试或返回上一步。'}
                </div>
              </div>
            </div>
          )}
          {test === 'ok' && (
            <div className="flex items-center gap-2 rounded-[8px] border border-[color:var(--ok)]/30 bg-okweak px-3 py-2 text-[12px] text-[color:var(--ok)]">
              <CheckCircle2 size={14} /> 连接成功：网络、账号权限、字符集与时区均通过
            </div>
          )}

          <div className="rounded-[8px] border border-line p-3">
            <div className="mb-2 flex items-center justify-between">
              <div className="text-[12.5px] font-medium text-ink">版本化迁移与最小种子数据</div>
              <Badge variant={migrate === 'ok' ? 'ok' : migrate === 'fail' ? 'danger' : 'outline'}>
                {migrate === 'ok' ? '已完成' : migrate === 'fail' ? '已回滚' : migrate === 'running' ? '执行中' : '未执行'}
              </Badge>
            </div>
            <div className="grid gap-2 text-[11.5px] text-muted sm:grid-cols-3">
              <div>迁移：18 个版本（V1.0.0）</div>
              <div>种子：角色 / 菜单 / 权限点 / 字典 / 基线</div>
              <div>失败策略：回滚并保持未初始化</div>
            </div>
            {migrate === 'running' && (
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface2">
                <div className="h-full w-2/3 animate-pulse rounded-full bg-brand" />
              </div>
            )}
            {migrate === 'fail' && (
              <div className="mt-2 flex items-start gap-2 rounded-[6px] bg-dangerweak px-2.5 py-2 text-[11.5px] text-[color:var(--danger)]">
                <FileWarning size={13} className="mt-0.5" />
                迁移在 0007 失败，事务已回滚；install.lock 与数据库标记均未写入，可修正后重试。
              </div>
            )}
            <div className="mt-2 flex items-center justify-between border-t border-line pt-2">
              <span className="text-[11px] text-muted">原型：模拟迁移失败（回滚）</span>
              <Switch checked={failSim} onCheckedChange={setFailSim} />
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}

/* ------------------------------- 管理员 ------------------------------- */
function passwordChecks(pwd: string, account: string) {
  const classes = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(pwd)).length
  const weak = ['12345678', 'Admin@123', 'Password1', 'admin123'].includes(pwd)
  return [
    { label: '长度 ≥ 8', ok: pwd.length >= 8 },
    { label: '至少 3 类字符', ok: classes >= 3 },
    { label: '不含账号', ok: !!pwd && !pwd.toLowerCase().includes(account.toLowerCase()) },
    { label: '非常见弱口令', ok: !!pwd && !weak },
    { label: '最近 5 次未使用', ok: !!pwd && pwd !== 'Pass@1234' },
  ]
}

function AdminStep({
  admin,
  setAdmin,
  checks,
  ok,
}: {
  admin: { account: string; password: string; confirm: string; name: string; email: string; phone: string }
  setAdmin: (v: typeof admin) => void
  checks: { label: string; ok: boolean }[]
  ok: boolean
}) {
  const set = (k: keyof typeof admin, v: string) => setAdmin({ ...admin, [k]: v })
  const passed = checks.filter((c) => c.ok).length
  return (
    <div className="space-y-3">
      <Card>
        <CardHeader>
          <CardTitle>初始超级管理员</CardTitle>
          <Badge variant="warn">仅用于初始化</Badge>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid gap-3 md:grid-cols-2">
            <Field label="账号" required>
              <Input value={admin.account} onChange={(e) => set('account', e.target.value)} />
            </Field>
            <Field label="姓名" required>
              <Input value={admin.name} onChange={(e) => set('name', e.target.value)} />
            </Field>
            <Field label="邮箱">
              <Input value={admin.email} onChange={(e) => set('email', e.target.value)} />
            </Field>
            <Field label="手机号">
              <Input value={admin.phone} onChange={(e) => set('phone', e.target.value)} />
            </Field>
            <Field label="初始口令" required>
              <Input type="password" value={admin.password} onChange={(e) => set('password', e.target.value)} />
            </Field>
            <Field label="确认口令" required>
              <Input
                type="password"
                value={admin.confirm}
                onChange={(e) => set('confirm', e.target.value)}
                aria-invalid={!!admin.confirm && admin.confirm !== admin.password}
              />
            </Field>
          </div>

          <div className="rounded-[8px] border border-line p-3">
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-[12px] font-medium text-ink">口令强度</span>
              <div className="flex items-center gap-1">
                {[0, 1, 2, 3, 4].map((i) => (
                  <span
                    key={i}
                    className={cn(
                      'h-1.5 w-8 rounded-full',
                      i < passed
                        ? passed <= 2
                          ? 'bg-[color:var(--danger)]'
                          : passed <= 3
                            ? 'bg-[color:var(--warn)]'
                            : 'bg-[color:var(--ok)]'
                        : 'bg-surface2',
                    )}
                  />
                ))}
                <span className="ml-1 text-[11px] text-muted">{passed}/5</span>
              </div>
            </div>
            <div className="grid gap-1 sm:grid-cols-2">
              {checks.map((c) => (
                <div key={c.label} className="flex items-center gap-1.5 text-[11.5px]">
                  {c.ok ? (
                    <CheckCircle2 size={12} className="text-[color:var(--ok)]" />
                  ) : (
                    <XCircle size={12} className="text-muted2" />
                  )}
                  <span className={c.ok ? 'text-ink2' : 'text-muted'}>{c.label}</span>
                </div>
              ))}
            </div>
          </div>

          {admin.confirm && admin.confirm !== admin.password && (
            <div className="text-[11.5px] text-[color:var(--danger)]">两次输入的口令不一致。</div>
          )}

          <div className="flex items-start gap-2 rounded-[8px] border border-line bg-surface2/60 px-3 py-2.5 text-[11.5px] leading-5 text-muted">
            <Info size={13} className="mt-0.5 shrink-0" />
            <div>
              AUTHZ-04：初始超级管理员仅用于初始化，首次登录后须强制降权并创建系统管理员 / 安全管理员 / 审计员三员账号。
              降权时机与目标角色待产品经理确认（计划 6.4 P-06），原型不自动执行。
            </div>
          </div>
          {!ok && <div className="text-[11px] text-muted2">口令规则未全部通过前不能进入下一步。</div>}
        </CardContent>
      </Card>
    </div>
  )
}

/* ------------------------------- 基线 ------------------------------- */
function BaselineStep({
  baseline,
  setBaseline,
  issues,
  touched,
  onRestore,
}: {
  baseline: Baseline
  setBaseline: (patch: Partial<Baseline>) => void
  issues: { field: keyof Baseline; text: string }[]
  touched: boolean
  onRestore: () => void
}) {
  const issueOf = (f: keyof Baseline) => issues.find((i) => i.field === f)?.text

  return (
    <div className="space-y-3">
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <CardTitle>安全基线</CardTitle>
            <Badge variant={issues.length ? 'danger' : 'ok'}>{issues.length ? `${issues.length} 项越界` : '符合区间'}</Badge>
          </div>
          <Button size="xs" variant="ghost" onClick={onRestore}>
            <RotateCcw size={11} /> 恢复推荐值
          </Button>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="rounded-[8px] border border-line bg-surface2/60 px-3 py-2 text-[11.5px] leading-5 text-muted">
            与认证策略（PN-AUTH-03）、会话（PN-AUTH-04）、审计留存（PN-AUDIT-04）、密码服务（PN-CRYPTO-01）、
            导出审批（PN-DATA-03）共用同一份字段与校验；安装后可在设置中调整，但不得低于下限。
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <NumField
              label="口令最小长度"
              value={baseline.pwdMin}
              onChange={(v) => setBaseline({ pwdMin: v })}
              hint="≥ 8，不得低于 8"
              error={issueOf('pwdMin')}
            />
            <Field label="口令字符类别" error={issueOf('pwdClasses')}>
              <Select value={String(baseline.pwdClasses)} onValueChange={(v) => setBaseline({ pwdClasses: Number(v) })}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="3">≥ 3 类（推荐）</SelectItem>
                  <SelectItem value="4">≥ 4 类</SelectItem>
                  <SelectItem value="2">≥ 2 类（不合规）</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <NumField
              label="口令有效期（天）"
              value={baseline.pwdDays}
              onChange={(v) => setBaseline({ pwdDays: v })}
              hint="≤ 180，推荐 90"
              error={issueOf('pwdDays')}
            />
            <NumField
              label="历史口令次数"
              value={baseline.pwdHistory}
              onChange={(v) => setBaseline({ pwdHistory: v })}
              hint="≥ 5"
              error={issueOf('pwdHistory')}
            />
            <NumField
              label="失败锁定次数"
              value={baseline.lockCount}
              onChange={(v) => setBaseline({ lockCount: v })}
              hint="账号 + IP 双维度计数"
              error={issueOf('lockCount')}
            />
            <NumField
              label="锁定时长（分钟）"
              value={baseline.lockMinutes}
              onChange={(v) => setBaseline({ lockMinutes: v })}
              hint="默认 30"
              error={issueOf('lockMinutes')}
            />
            <NumField
              label="会话空闲超时（分钟）"
              value={baseline.idleMinutes}
              onChange={(v) => setBaseline({ idleMinutes: v })}
              hint="≤ 60，默认 30"
              error={issueOf('idleMinutes')}
            />
            <NumField
              label="单账号并发会话数"
              value={baseline.concurrent}
              onChange={(v) => setBaseline({ concurrent: v })}
              hint="v0.2.1 定值：3"
              error={issueOf('concurrent')}
            />
            <NumField
              label="会话绝对上限（小时）"
              value={baseline.absoluteHours}
              onChange={(v) => setBaseline({ absoluteHours: v })}
              hint="v0.2.1 定值：8"
              error={issueOf('absoluteHours')}
            />
            <NumField
              label="审计在线留存（天）"
              value={baseline.auditOnlineDays}
              onChange={(v) => setBaseline({ auditOnlineDays: v })}
              hint="≥ 180"
              error={issueOf('auditOnlineDays')}
            />
            <NumField
              label="审计归档年限（年）"
              value={baseline.auditArchiveYears}
              onChange={(v) => setBaseline({ auditArchiveYears: v })}
              hint="v0.2.1 定值：3 年可配"
              error={issueOf('auditArchiveYears')}
            />
            <Field label="传输模式">
              <Select
                value={baseline.transport}
                onValueChange={(v) => setBaseline({ transport: v as Baseline['transport'] })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="https">标准 HTTPS（默认）</SelectItem>
                  <SelectItem value="tlcp">客户网关 TLCP 共存</SelectItem>
                </SelectContent>
              </Select>
            </Field>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <div className="rounded-[8px] border border-line p-3">
              <div className="mb-1 text-[12.5px] text-ink">密码服务模式</div>
              <Segmented
                size="sm"
                value={baseline.cryptoMode}
                onChange={(v) => setBaseline({ cryptoMode: v })}
                options={[
                  { value: 'hardware', label: '硬件优先' },
                  { value: 'software', label: '软件实现' },
                ]}
              />
              <div className="mt-1.5 text-[11px] leading-4 text-muted">
                生产环境默认禁用软件实现；选择软件实现将被拒绝（需二次确认并告警）。
              </div>
              {issueOf('cryptoMode') && (
                <div className="mt-1 text-[11px] text-[color:var(--danger)]">{issueOf('cryptoMode')}</div>
              )}
            </div>
            <div className="space-y-2 rounded-[8px] border border-line p-3">
              <SwitchLine
                label="敏感导出需审批"
                checked={baseline.exportApproval}
                onChange={() => {}}
                locked
                hint="DATA-05：默认禁止批量导出个人信息，安装时不可关闭"
              />
              <SwitchLine
                label="页面水印"
                checked={baseline.watermark}
                onChange={(v) => setBaseline({ watermark: v })}
                hint="PRD §5.6.1 默认开启；锁定策略待 P-01"
              />
              <SwitchLine
                label="生产模式"
                checked={baseline.production}
                onChange={(v) => setBaseline({ production: v })}
                hint="原型开关：用于验证「生产拒绝软实现」"
              />
            </div>
          </div>

          {touched && issues.length > 0 && (
            <div className="flex items-start gap-2 rounded-[8px] border border-[color:var(--danger)]/30 bg-dangerweak px-3 py-2 text-[11.5px] text-[color:var(--danger)]">
              <AlertTriangle size={13} className="mt-0.5" />
              <div>低于安全下限的取值禁止保存；请按提示调整或恢复推荐值。</div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

/* ------------------------------- 许可 ------------------------------- */
function LicenseStep({
  license,
  setLicense,
  baseline,
  admin,
  db,
  phase,
  onInstall,
  onPickFile,
}: {
  license: { type: string; seats: string; expiry: string; file: string }
  setLicense: (v: { type: string; seats: string; expiry: string; file: string }) => void
  baseline: Baseline
  admin: { account: string; name: string; email: string }
  db: DbConfig
  phase: number
  onInstall: () => void
  onPickFile: () => void
}) {
  const steps = [
    '写入 install.lock（0600）',
    '写入数据库安装标记',
    '关闭 /install 安装路由',
    '写入初始化审计事件',
  ]
  return (
    <div className="space-y-3">
      <Card>
        <CardHeader>
          <CardTitle>许可信息</CardTitle>
          <Badge variant="outline">OPS-08 / OPS-08</Badge>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid gap-3 md:grid-cols-3">
            <Field label="版本">
              <Input value={INSTALL_VERSION} readOnly />
            </Field>
            <Field label="许可类型">
              <Select value={license.type} onValueChange={(v) => setLicense({ ...license, type: v })}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="试用">试用</SelectItem>
                  <SelectItem value="正式">正式</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <Field label="授权数">
              <Input value={license.seats} onChange={(e) => setLicense({ ...license, seats: e.target.value })} />
            </Field>
            <Field label="到期时间">
              <Input value={license.expiry} onChange={(e) => setLicense({ ...license, expiry: e.target.value })} />
            </Field>
            <Field label="许可文件">
              <div className="flex items-center gap-2">
                <Input value={license.file} placeholder="未导入" readOnly />
                <Button size="sm" variant="outline" onClick={onPickFile}>
                  <Upload size={12} /> 导入
                </Button>
              </div>
            </Field>
            <div className="rounded-[8px] border border-line bg-surface2/60 px-2.5 py-1.5 text-[11px] leading-4 text-muted">
              许可类型枚举与授权数计量单位 PRD 未给（计划 6.4 P-05），此处为示例值。
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>摘要确认</CardTitle>
          <Badge variant="outline">口令脱敏</Badge>
        </CardHeader>
        <CardContent className="grid gap-x-6 gap-y-2 text-[12px] sm:grid-cols-2">
          <KV k="数据库" v={`${db.type} · ${db.host}:${db.port}/${db.name} · ${db.charset}`} />
          <KV k="管理员" v={`${admin.account}（${admin.name}） · ${admin.email}`} />
          <KV k="管理员口令" v="********（已脱敏，不回显）" />
          <KV k="失败锁定" v={`${baseline.lockCount} 次 / ${baseline.lockMinutes} 分钟（账号 + IP）`} />
          <KV k="会话" v={`空闲 ${baseline.idleMinutes} 分钟 · 并发 ${baseline.concurrent} · 绝对 ${baseline.absoluteHours} 小时`} />
          <KV k="审计留存" v={`在线 ${baseline.auditOnlineDays} 天 · 归档 ${baseline.auditArchiveYears} 年`} />
          <KV k="密码服务" v={baseline.cryptoMode === 'hardware' ? '硬件优先' : '软件实现'} />
          <KV k="传输模式" v={baseline.transport === 'https' ? '标准 HTTPS' : 'TLCP 共存'} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>执行安装与锁定</CardTitle>
          {phase > 0 && <Badge variant={phase >= 5 ? 'ok' : 'warn'}>{phase >= 5 ? '完成' : '进行中'}</Badge>}
        </CardHeader>
        <CardContent className="space-y-3">
          {phase === 0 ? (
            <div className="flex items-center justify-between gap-3">
              <div className="text-[11.5px] leading-5 text-muted">
                安装中禁止离开或刷新；完成后写入 install.lock 与数据库标记并关闭安装路由，重启后仍保持锁定。
              </div>
              <Button size="sm" onClick={onInstall}>
                <ShieldCheck size={13} /> 开始安装
              </Button>
            </div>
          ) : (
            <div className="space-y-2">
              {steps.map((s, i) => {
                const done = phase > i + 1
                const active = phase === i + 1
                return (
                  <div key={s} className="flex items-center gap-2 text-[12px]">
                    {done ? (
                      <CheckCircle2 size={14} className="text-[color:var(--ok)]" />
                    ) : active ? (
                      <Loader2 size={14} className="animate-spin text-brand" />
                    ) : (
                      <span className="size-3.5 rounded-full border border-line2" />
                    )}
                    <span className={done ? 'text-ink2' : active ? 'text-ink' : 'text-muted2'}>{s}</span>
                  </div>
                )
              })}
              {phase >= 5 && (
                <div className="mt-2 flex items-center gap-2 rounded-[8px] border border-[color:var(--ok)]/30 bg-okweak px-3 py-2 text-[12px] text-[color:var(--ok)]">
                  <CheckCircle2 size={14} /> 初始化完成，安装路由已关闭；即将进入「已安装」状态页。
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

/* ------------------------------ 已安装态 ------------------------------ */
function InstalledLock({ state, go, onReset }: { state: InstallState; go: (p: string) => void; onReset: () => void }) {
  const [opsOpen, setOpsOpen] = useState(false)
  return (
    <div className="grid min-h-screen place-items-center bg-canvas px-5">
      <Card className="w-[520px] max-w-full">
        <CardContent className="p-8 text-center">
          <div className="mx-auto grid size-12 place-items-center rounded-full bg-okweak text-[color:var(--ok)]">
            <Lock size={22} />
          </div>
          <h1 className="mt-3 text-[17px] font-semibold text-ink">系统已完成初始化</h1>
          <p className="mt-1.5 text-[12px] leading-5 text-muted">
            已写入 <code className="rounded bg-surface2 px-1">install.lock</code> 与数据库安装标记，
            <b className="text-ink2">/install 已关闭</b>；重启后仍保持锁定。重复安装与并发安装被拒绝。
          </p>
          <div className="mt-4 space-y-1.5 rounded-[8px] border border-line bg-surface2/60 p-3 text-left text-[11.5px] text-muted">
            <KV k="完成时间" v={state.completedAt ?? '—'} />
            <KV k="版本" v={state.version ?? INSTALL_VERSION} />
            <KV k="许可" v={state.license ? `${state.license.type} · ${state.license.seats} 用户 · 至 ${state.license.expiry}` : '—'} />
            <KV k="管理员" v={state.admin ? `${state.admin.account}（${state.admin.name}）` : '—'} />
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
            <Button size="sm" onClick={() => go('/workbench')}>
              前往登录 / 工作台
            </Button>
            <Button size="sm" variant="outline" onClick={() => go('/force-password')}>
              查看首次登录改密
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setOpsOpen(true)}>
              运维重装路径
            </Button>
          </div>
          <div className="mt-4 border-t border-line pt-3">
            <Button size="xs" variant="ghost" onClick={onReset}>
              <RotateCcw size={11} /> 原型：重新演示安装流程（生产包不提供）
            </Button>
          </div>
        </CardContent>
      </Card>

      <Dialog open={opsOpen} onOpenChange={setOpsOpen}>
        <DialogContent className="sm:max-w-[520px]">
          <DialogHeader>
            <DialogTitle>重装路径（仅运维手段，界面不提供入口）</DialogTitle>
            <DialogDescription>T-08 / C-02：界面不提供重装入口，避免误操作。</DialogDescription>
          </DialogHeader>
          <ol className="space-y-2 text-[12px] text-ink2">
            {['停机并做数据库与 data 目录备份', '清除 install.lock 与数据库安装标记', '重启服务并重新生成一次性令牌', '访问 /install 重新初始化'].map((s, i) => (
              <li key={s} className="flex gap-2">
                <span className="grid size-5 shrink-0 place-items-center rounded-full bg-surface2 text-[10.5px] text-muted">
                  {i + 1}
                </span>
                {s}
              </li>
            ))}
          </ol>
          <DialogFooter>
            <Button size="sm" variant="outline" onClick={() => setOpsOpen(false)}>
              关闭
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

/* ------------------------------ 小组件 ------------------------------ */
function Field({
  label,
  required,
  hint,
  error,
  children,
}: {
  label: string
  required?: boolean
  hint?: string
  error?: string
  children: ReactNode
}) {
  return (
    <div>
      <Label className="mb-1.5 block text-[12px]">
        {label}
        {required && <span className="ml-0.5 text-[color:var(--danger)]">*</span>}
      </Label>
      {children}
      {hint && !error && <div className="mt-1 text-[10.5px] text-muted2">{hint}</div>}
      {error && <div className="mt-1 text-[10.5px] text-[color:var(--danger)]">{error}</div>}
    </div>
  )
}

function NumField({
  label,
  value,
  onChange,
  hint,
  error,
}: {
  label: string
  value: number
  onChange: (v: number) => void
  hint?: string
  error?: string
}) {
  return (
    <Field label={label} hint={hint} error={error}>
      <Input
        type="number"
        value={value}
        onChange={(e) => onChange(Number(e.target.value) || 0)}
        aria-invalid={!!error}
      />
    </Field>
  )
}

function SwitchLine({
  label,
  hint,
  checked,
  onChange,
  locked,
}: {
  label: string
  hint?: string
  checked: boolean
  onChange: (v: boolean) => void
  locked?: boolean
}) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div>
        <div className="flex items-center gap-1.5 text-[12px] text-ink">
          {label}
          {locked && <Badge variant="outline">不可关闭</Badge>}
        </div>
        {hint && <div className="text-[10.5px] leading-4 text-muted2">{hint}</div>}
      </div>
      <Switch checked={checked} onCheckedChange={onChange} disabled={locked} />
    </div>
  )
}

function MiniFact({ icon, title, desc }: { icon: ReactNode; title: string; desc: string }) {
  return (
    <div className="flex items-start gap-1.5 rounded-[7px] border border-line bg-surface2/50 px-2 py-1.5">
      <span className="mt-0.5 text-muted">{icon}</span>
      <div>
        <div className="text-[11px] text-ink2">{title}</div>
        <div className="text-[10.5px] text-muted2">{desc}</div>
      </div>
    </div>
  )
}

function KV({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex gap-2">
      <span className="w-[96px] shrink-0 text-muted2">{k}</span>
      <span className="min-w-0 text-ink2">{v}</span>
    </div>
  )
}
