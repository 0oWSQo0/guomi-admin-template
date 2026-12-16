import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Database,
  KeyRound,
  Loader2,
  LockKeyhole,
  RefreshCw,
  Server,
  ShieldCheck,
  UserRound,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'

import { BrandMark } from '@/components/common/brand'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Progress } from '@/components/ui/progress'
import { Separator } from '@/components/ui/separator'
import { ApiError, errorHint } from '@/lib/api/client'
import { api } from '@/lib/api/endpoints'
import type { DBTestResult, InstallRunResult, InstallStatus } from '@/lib/api/types'
import { passwordPayload, primeTransportKey } from '@/lib/sm2'
import { cn, formatDateTime } from '@/lib/utils'

type StepId = 'env' | 'database' | 'admin' | 'run' | 'lock'

/** PRD V4.5 §5.4.4 六步状态机在前端合并为五步：许可与环境检测合并为「环境与许可」 */
const STEPS: Array<{
  id: StepId
  title: string
  hint: string
  icon: React.ComponentType<{ className?: string }>
}> = [
  { id: 'env', title: '环境与许可', hint: '安装令牌、来源校验与许可信息', icon: ShieldCheck },
  { id: 'database', title: '数据库', hint: '连接测试与版本化迁移', icon: Database },
  { id: 'admin', title: '管理员与基线', hint: '初始账号、口令强度与安全基线', icon: UserRound },
  { id: 'run', title: '执行初始化', hint: '迁移、种子、管理员与安装锁', icon: Server },
  { id: 'lock', title: '完成锁定', hint: '安装锁写入与登录入口', icon: LockKeyhole },
]

const BASELINE_ROWS = [
  ['口令最小长度', '8 位（不得低于 8）'],
  ['口令有效期', '90 天（不大于 180 天）'],
  ['口令历史', '最近 5 次不得重复'],
  ['登录失败锁定', '5 次 / 30 分钟（账号 + IP 双维度）'],
  ['会话空闲超时', '30 分钟（不大于 60 分钟）'],
  ['会话绝对有效期', '8 小时 · 单账号并发 3'],
  ['审计在线留存', '180 天（不低于 180 天）'],
  ['密码服务模式', '硬件优先；生产环境拒绝软件实现'],
]

function StepRail({ current, maxReached }: { current: number; maxReached: number }) {
  return (
    <ol className="space-y-1">
      {STEPS.map((step, index) => {
        const done = index < current
        const active = index === current
        const Icon = step.icon
        return (
          <li
            key={step.id}
            className={cn(
              'flex items-start gap-3 rounded-lg px-2.5 py-2 transition-colors',
              active && 'bg-primary/[0.06]',
            )}
          >
            <span
              className={cn(
                'mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full border text-[11px] transition-colors',
                done && 'border-success bg-success text-success-foreground',
                active && 'border-primary bg-primary text-primary-foreground',
                !done && !active && 'border-border text-muted-foreground',
              )}
            >
              {done ? <Check className="size-3.5" /> : <Icon className="size-3" />}
            </span>
            <div className="min-w-0">
              <div className={cn('text-[12px]', active ? 'font-medium' : 'text-muted-foreground')}>
                {step.title}
              </div>
              <div className="truncate text-[10px] text-muted-foreground">{step.hint}</div>
            </div>
            {index > maxReached && (
              <LockKeyhole className="mt-1 ml-auto size-3 shrink-0 text-muted-foreground/50" />
            )}
          </li>
        )
      })}
    </ol>
  )
}

export function InstallPage({ status, onRefresh }: { status?: InstallStatus; onRefresh: () => void }) {
  const [step, setStep] = useState(0)
  const [maxReached, setMaxReached] = useState(0)
  const [token, setToken] = useState('')
  const [tokenVerified, setTokenVerified] = useState(false)
  const [tokenBusy, setTokenBusy] = useState(false)
  const [tokenError, setTokenError] = useState<string | null>(null)
  const [tokenDetails, setTokenDetails] = useState<string | null>(null)

  const [db, setDb] = useState({
    host: '127.0.0.1',
    port: '3306',
    name: 'gm_cms',
    user: 'gm_app',
    password: '',
  })
  const [dbTest, setDbTest] = useState<DBTestResult | null>(null)
  const [dbBusy, setDbBusy] = useState(false)
  const [dbError, setDbError] = useState<string | null>(null)
  const [warnAck, setWarnAck] = useState(false)

  const [admin, setAdmin] = useState({
    username: 'gmadmin',
    displayName: '安全管理员',
    email: 'admin@gm.example.cn',
    phone: '',
    password: '',
    confirm: '',
  })
  const [adminError, setAdminError] = useState<string | null>(null)

  const [running, setRunning] = useState(false)
  const [runStage, setRunStage] = useState(-1)
  const [result, setResult] = useState<InstallRunResult | null>(null)
  const [runError, setRunError] = useState<string | null>(null)

  useEffect(() => {
    if (status?.sm2PublicKey) primeTransportKey(status.sm2PublicKey)
  }, [status?.sm2PublicKey])

  const envChecks = useMemo(() => {
    if (!status) return []
    return [
      {
        level: status.sourceAllowed ? ('info' as const) : ('block' as const),
        title: status.sourceAllowed ? '来源地址允许安装' : '来源地址不允许安装',
        desc: status.sourceAllowed
          ? '当前来源位于回环 / 私网范围，符合 OPS-08 默认限制。'
          : '仅允许回环或私网访问安装入口，请通过堡垒机或本机访问。',
      },
      {
        level: status.sm2PublicKey ? ('info' as const) : ('warn' as const),
        title: status.sm2PublicKey ? 'SM2 传输公钥可用' : '未获取到 SM2 传输公钥',
        desc: status.sm2PublicKey
          ? '口令与数据库密码将以 SM2 加密后传输，请求体不出现明文。'
          : '将退回明文传输，仅开发/测试环境允许；生产环境应修复密码服务。',
      },
      {
        level: status.plaintextPasswordAllowed ? ('warn' as const) : ('info' as const),
        title: status.plaintextPasswordAllowed ? '服务端允许明文口令（开发/测试）' : '服务端禁止明文口令',
        desc: status.plaintextPasswordAllowed
          ? 'allow_plaintext 已开启，仅限开发/测试环境；生产模式必须关闭。'
          : '口令必须使用 SM2 密文提交，符合 NET-05。',
      },
      {
        level: 'info' as const,
        title: `数据库要求：${status.requiredDatabase}`,
        desc: `最低库结构版本 ${status.minimumSchema}；迁移失败将回滚并保持未安装状态。`,
      },
      {
        level: 'info' as const,
        title: `操作系统要求：${status.requiredOs}`,
        desc: '当前仅做接口验收，架构适配由部署任务验证。',
      },
    ]
  }, [status])

  const hasBlock = envChecks.some((check) => check.level === 'block')
  const hasWarn = envChecks.some((check) => check.level === 'warn')

  if (!status) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Loader2 className="size-5 animate-spin text-muted-foreground" />
      </div>
    )
  }

  if (status.installed && !result) {
    return (
      <div className="surface-grid flex min-h-screen items-center justify-center bg-background px-4">
        <Card className="w-full max-w-xl animate-rise">
          <CardHeader>
            <div className="flex items-center gap-3">
              <BrandMark size="lg" />
              <div>
                <CardTitle className="flex items-center gap-2">
                  <LockKeyhole className="size-4 text-success" />
                  系统已完成安装
                </CardTitle>
                <p className="mt-1 text-[12px] text-muted-foreground">
                  安装入口已关闭，install.lock 与数据库标记均已写入；重启后仍保持锁定。
                </p>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid gap-2 rounded-lg border border-border bg-muted/35 p-3 text-[11px] sm:grid-cols-2">
              <div>
                <div className="text-muted-foreground">版本</div>
                <div className="font-mono">{status.version}</div>
              </div>
              <div>
                <div className="text-muted-foreground">库结构版本</div>
                <div className="font-mono">{status.minimumSchema}</div>
              </div>
              <div>
                <div className="text-muted-foreground">数据库</div>
                <div className="font-mono">{status.requiredDatabase}</div>
              </div>
            </div>
            <div className="rounded-lg border border-border px-3 py-2 text-[11px] leading-relaxed text-muted-foreground">
              重装须停机、备份、清除 <code className="font-mono">data/install.lock</code>{' '}
              并重新生成一次性令牌； 运行态不提供重装入口。
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button asChild>
                <Link to="/login">
                  前往登录 <ArrowRight className="size-4" />
                </Link>
              </Button>
              <Button variant="outline" onClick={onRefresh}>
                <RefreshCw className="size-3.5" /> 重新检测
              </Button>
              {import.meta.env.DEV && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="ml-auto text-muted-foreground"
                  onClick={async () => {
                    await fetch('/__mock/install-reset', { method: 'POST' })
                    onRefresh()
                    setResult(null)
                    setStep(0)
                    setTokenVerified(false)
                  }}
                >
                  演示：重置为未安装
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    )
  }

  const verifyToken = async () => {
    if (!token.trim()) {
      setTokenError('请输入安装令牌')
      return
    }
    setTokenBusy(true)
    setTokenError(null)
    setTokenDetails(null)
    try {
      await api.install.verifyToken(token.trim())
      setTokenVerified(true)
      toast.success('安装令牌已通过校验', { description: '令牌使用后立即失效；请继续确认环境与许可' })
    } catch (error) {
      setTokenVerified(false)
      if (error instanceof ApiError) {
        setTokenError(error.message)
        const details = error.details as { remainingAttempts?: number; reason?: string } | undefined
        setTokenDetails(
          details?.remainingAttempts !== undefined
            ? `剩余尝试次数：${details.remainingAttempts}`
            : details?.reason === 'token_used'
              ? '令牌已被使用，需运维重新生成'
              : (errorHint(error) ?? null),
        )
      } else {
        setTokenError('令牌校验失败')
      }
    } finally {
      setTokenBusy(false)
    }
  }

  const testDb = async () => {
    setDbBusy(true)
    setDbError(null)
    setDbTest(null)
    try {
      const payload = await passwordPayload(db.password, status.plaintextPasswordAllowed)
      const result = await api.install.testDb(token, {
        host: db.host.trim(),
        port: Number(db.port) || 3306,
        name: db.name.trim(),
        user: db.user.trim(),
        ...('passwordCipher' in payload
          ? { passwordCipher: payload.passwordCipher }
          : { password: payload.password }),
        charset: 'utf8mb4',
      })
      setDbTest(result)
      toast.success('数据库连接成功', { description: `${result.serverVersion} · ${result.charset}` })
    } catch (error) {
      if (error instanceof ApiError) {
        setDbError([error.message, error.reason ?? errorHint(error)].filter(Boolean).join(' · '))
      } else {
        setDbError('连接测试失败')
      }
    } finally {
      setDbBusy(false)
    }
  }

  const passwordChecks = (() => {
    const value = admin.password
    return {
      length: [...value].length >= 8,
      classes: [/[a-z]/, /[A-Z]/, /\d/, /[^\w\s]/].filter((re) => re.test(value)).length >= 3,
      noSpace: value.length > 0 && !/\s/.test(value),
      notIdentity:
        value.length > 0 &&
        ![admin.username, admin.displayName, admin.phone]
          .map((item) => item.toLowerCase().trim())
          .some((item) => item.length >= 4 && value.toLowerCase().includes(item)),
      match: value.length > 0 && value === admin.confirm,
    }
  })()

  const adminValid =
    /^[A-Za-z][A-Za-z0-9_.-]{2,31}$/.test(admin.username.trim()) &&
    admin.displayName.trim().length > 0 &&
    Object.values(passwordChecks).every(Boolean)

  const runInstall = async () => {
    setRunning(true)
    setRunError(null)
    setRunStage(0)
    const stageTimer = window.setInterval(() => {
      setRunStage((stage) => (stage < 2 ? stage + 1 : stage))
    }, 520)
    try {
      const adminPayload = await passwordPayload(admin.password, status.plaintextPasswordAllowed)
      const dbPayload = await passwordPayload(db.password, status.plaintextPasswordAllowed)
      const response = await api.install.run({
        token,
        db: {
          host: db.host.trim(),
          port: Number(db.port) || 3306,
          name: db.name.trim(),
          user: db.user.trim(),
          ...('passwordCipher' in dbPayload
            ? { passwordCipher: dbPayload.passwordCipher }
            : { password: dbPayload.password }),
          charset: 'utf8mb4',
        },
        admin: {
          username: admin.username.trim(),
          displayName: admin.displayName.trim(),
          email: admin.email.trim(),
          phone: admin.phone.trim(),
          ...('passwordCipher' in adminPayload
            ? { passwordCipher: adminPayload.passwordCipher }
            : { password: adminPayload.password }),
        },
        organization: { name: '默认组织', code: 'ROOT' },
      })
      setRunStage(3)
      setResult(response)
      setStep(4)
      setMaxReached((value) => Math.max(value, 4))
      onRefresh()
      toast.success('安装完成', { description: `installId ${response.installId}` })
    } catch (error) {
      if (error instanceof ApiError) {
        const reasons = (error.details as { reasons?: string[] } | undefined)?.reasons
        setRunError([error.message, ...(reasons ?? [])].join('；'))
      } else {
        setRunError('安装失败，系统保持未安装状态')
      }
    } finally {
      window.clearInterval(stageTimer)
      setRunning(false)
    }
  }

  const nextFromEnvironment = () => {
    setStep(1)
    setMaxReached((value) => Math.max(value, 1))
  }

  return (
    <div className="surface-grid min-h-screen bg-background">
      <header className="flex h-14 items-center justify-between border-b border-border bg-card/85 px-4 backdrop-blur">
        <div className="flex items-center gap-2.5">
          <BrandMark />
          <div className="text-[13px] font-semibold">安装向导</div>
        </div>
        <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
          <Badge variant="warning">未安装</Badge>
        </div>
      </header>

      <div className="mx-auto grid max-w-6xl gap-5 px-4 py-6 lg:grid-cols-[260px_1fr]">
        <aside className="space-y-4">
          <Card className="gap-2 py-4">
            <CardHeader>
              <CardTitle className="text-[12px] tracking-wide text-muted-foreground uppercase">
                安装步骤
              </CardTitle>
            </CardHeader>
            <CardContent>
              <StepRail current={step} maxReached={Math.max(maxReached, step)} />
            </CardContent>
          </Card>
          <div className="rounded-lg border border-border bg-muted/30 p-3 text-[10px] leading-relaxed text-muted-foreground">
            安全约束：一次性令牌默认 30
            分钟、使用即失效、仅本地文件与控制台输出；安装接口限流、并发锁与防重复安装； 全过程写入审计。
          </div>
          {import.meta.env.DEV && (
            <div className="rounded-lg border border-dashed border-border p-3 text-[10px] text-muted-foreground">
              Mock 安装令牌：<span className="font-mono text-foreground">GM-INSTALL-2026</span>
              <br />
              数据库任意账号可测；host 含 fail、端口非 3306、库名 unknown、账号 readonly 可触发失败分支。
            </div>
          )}
        </aside>

        <main className="min-w-0 space-y-4">
          <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
            <span className="font-mono">STEP {step + 1} / 5</span>
            <Separator orientation="vertical" className="h-3" />
            <span>{STEPS[step].title}</span>
          </div>

          {result ? (
            <Card className="animate-rise">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-sm">
                  <CheckCircle2 className="size-4 text-success" />
                  5 · 完成锁定：安装完成，安装入口已关闭
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid gap-2 rounded-lg border border-border bg-muted/35 p-3 text-[11px] sm:grid-cols-2">
                  <div>
                    <div className="text-muted-foreground">安装 ID</div>
                    <div className="font-mono">{result.installId}</div>
                  </div>
                  <div>
                    <div className="text-muted-foreground">安装时间</div>
                    <div className="font-mono">{formatDateTime(result.installedAt)}</div>
                  </div>
                  <div>
                    <div className="text-muted-foreground">初始管理员</div>
                    <div className="font-mono">{result.adminUser}</div>
                  </div>
                  <div>
                    <div className="text-muted-foreground">版本</div>
                    <div className="font-mono">{result.version}</div>
                  </div>
                </div>
                {result.bootstrapRequired && (
                  <div className="flex items-start gap-2 rounded-lg border border-warning/35 bg-warning/10 px-3 py-2 text-[11px]">
                    <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-warning" />
                    <div>
                      初始超级管理员仅用于初始化。请登录后创建系统管理员、安全管理员与审计员账号，再执行降权
                      （三员分立 AUTHZ-04）。
                    </div>
                  </div>
                )}
                <div className="flex flex-wrap gap-2">
                  <Button asChild>
                    <Link to="/login">
                      前往登录 <ArrowRight className="size-4" />
                    </Link>
                  </Button>
                  <Button variant="outline" onClick={onRefresh}>
                    <RefreshCw className="size-3.5" /> 校验安装锁
                  </Button>
                </div>
              </CardContent>
            </Card>
          ) : (
            <>
              {step === 0 && (
                <Card className="animate-rise">
                  <CardHeader>
                    <CardTitle className="text-sm">1 · 安装令牌与访问许可</CardTitle>
                    <p className="text-[12px] leading-relaxed text-muted-foreground">
                      令牌写入 <code className="font-mono">data/install.token</code>（0600），默认 30
                      分钟有效、使用即失效；缺失、错误或过期令牌均被拒绝。
                    </p>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="install-token">安装令牌</Label>
                      <Input
                        id="install-token"
                        value={token}
                        autoFocus
                        autoComplete="off"
                        placeholder="粘贴控制台输出的一次性令牌"
                        className="font-mono"
                        onChange={(event) => setToken(event.target.value)}
                        onKeyDown={(event) => event.key === 'Enter' && void verifyToken()}
                      />
                      {tokenError && (
                        <div className="rounded-md border border-destructive/30 bg-destructive/[0.06] px-2.5 py-1.5 text-[11px] text-destructive">
                          {tokenError}
                          {tokenDetails && <div className="mt-0.5 opacity-80">{tokenDetails}</div>}
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <Button onClick={() => void verifyToken()} disabled={tokenBusy}>
                        {tokenBusy ? (
                          <Loader2 className="size-4 animate-spin" />
                        ) : (
                          <KeyRound className="size-4" />
                        )}
                        校验令牌
                      </Button>
                      {tokenVerified && (
                        <span className="flex items-center gap-1 text-[11px] text-success">
                          <Check className="size-3.5" /> 已通过，令牌已失效
                        </span>
                      )}
                    </div>
                  </CardContent>
                </Card>
              )}

              {step === 0 && (
                <div className="space-y-4">
                  <Card className="animate-rise">
                    <CardHeader className="flex-row items-center justify-between">
                      <div>
                        <CardTitle className="text-sm">1 · 环境检测</CardTitle>
                        <p className="mt-1 text-[11px] text-muted-foreground">
                          BLOCK 阻断下一步；WARN 需勾选知悉；INFO 仅提示。
                        </p>
                      </div>
                      <Button variant="outline" size="sm" onClick={onRefresh}>
                        <RefreshCw className="size-3.5" /> 重新检测
                      </Button>
                    </CardHeader>
                    <CardContent className="space-y-2">
                      {envChecks.map((check) => (
                        <div
                          key={check.title}
                          className={cn(
                            'flex items-start gap-2.5 rounded-lg border px-3 py-2',
                            check.level === 'block' && 'border-destructive/35 bg-destructive/[0.05]',
                            check.level === 'warn' && 'border-warning/35 bg-warning/[0.07]',
                            check.level === 'info' && 'border-border bg-muted/30',
                          )}
                        >
                          <Badge
                            variant={
                              check.level === 'block'
                                ? 'destructive'
                                : check.level === 'warn'
                                  ? 'warning'
                                  : 'secondary'
                            }
                            className="mt-0.5 shrink-0"
                          >
                            {check.level.toUpperCase()}
                          </Badge>
                          <div className="min-w-0 text-[11px]">
                            <div className="font-medium">{check.title}</div>
                            <div className="text-muted-foreground">{check.desc}</div>
                          </div>
                        </div>
                      ))}
                      {hasWarn && (
                        <div className="flex items-start gap-2 rounded-lg border border-border px-3 py-2">
                          <Checkbox
                            id="warn-ack"
                            checked={warnAck}
                            onCheckedChange={(checked) => setWarnAck(checked === true)}
                            className="mt-0.5"
                          />
                          <Label htmlFor="warn-ack" className="text-[11px] leading-relaxed font-normal">
                            我已阅读 WARN 项并知悉风险，确认继续（生产环境需先关闭明文口令）。
                          </Label>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                </div>
              )}

              {step === 1 && (
                <div className="space-y-4">
                  <Card className="animate-rise">
                    <CardHeader>
                      <CardTitle className="flex items-center gap-2 text-sm">
                        <Database className="size-4 text-primary" />
                        2 · 数据库配置与连接测试
                      </CardTitle>
                      <p className="text-[11px] text-muted-foreground">
                        MariaDB 11.4（最低 10.11）；测试通过后执行版本化迁移。
                      </p>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      <div className="grid gap-3 sm:grid-cols-2">
                        <div className="space-y-1.5">
                          <Label htmlFor="db-host">主机</Label>
                          <Input
                            id="db-host"
                            value={db.host}
                            onChange={(event) => setDb({ ...db, host: event.target.value })}
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label htmlFor="db-port">端口</Label>
                          <Input
                            id="db-port"
                            inputMode="numeric"
                            value={db.port}
                            onChange={(event) => setDb({ ...db, port: event.target.value })}
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label htmlFor="db-name">数据库名</Label>
                          <Input
                            id="db-name"
                            value={db.name}
                            onChange={(event) => setDb({ ...db, name: event.target.value })}
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label htmlFor="db-user">账号</Label>
                          <Input
                            id="db-user"
                            value={db.user}
                            onChange={(event) => setDb({ ...db, user: event.target.value })}
                          />
                        </div>
                        <div className="space-y-1.5 sm:col-span-2">
                          <Label htmlFor="db-password">口令</Label>
                          <Input
                            id="db-password"
                            type="password"
                            autoComplete="new-password"
                            value={db.password}
                            onChange={(event) => setDb({ ...db, password: event.target.value })}
                          />
                          <div className="text-[10px] text-muted-foreground">
                            SM2 加密后提交，不落盘明文。
                          </div>
                        </div>
                      </div>

                      {dbError && (
                        <div className="rounded-md border border-destructive/30 bg-destructive/[0.06] px-2.5 py-2 text-[11px] text-destructive">
                          {dbError}
                        </div>
                      )}
                      {dbTest && (
                        <div className="grid gap-2 rounded-lg border border-success/30 bg-success/[0.06] p-2.5 text-[11px] sm:grid-cols-3">
                          <div>
                            <div className="text-muted-foreground">服务端版本</div>
                            <div className="font-mono">{dbTest.serverVersion}</div>
                          </div>
                          <div>
                            <div className="text-muted-foreground">字符集</div>
                            <div className="font-mono">{dbTest.charset}</div>
                          </div>
                          <div>
                            <div className="text-muted-foreground">建表权限</div>
                            <div className="font-mono">{dbTest.privilegesOk ? '通过' : '不足'}</div>
                          </div>
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-2">
                        <Button variant="outline" onClick={() => void testDb()} disabled={dbBusy || hasBlock}>
                          {dbBusy ? (
                            <Loader2 className="size-4 animate-spin" />
                          ) : (
                            <Database className="size-4" />
                          )}
                          测试连接
                        </Button>
                        <Button variant="outline" onClick={() => setStep(0)}>
                          <ArrowLeft className="size-4" /> 上一步
                        </Button>
                        <Button
                          onClick={() => {
                            setStep(2)
                            setMaxReached((value) => Math.max(value, 2))
                          }}
                          disabled={!dbTest || hasBlock}
                        >
                          下一步 <ArrowRight className="size-4" />
                        </Button>
                        {!dbTest && (
                          <span className="text-[11px] text-muted-foreground">请先完成连接测试</span>
                        )}
                        {hasBlock && (
                          <span className="text-[11px] text-destructive">存在 BLOCK 项，禁止继续</span>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                </div>
              )}

              {step === 2 && (
                <Card className="animate-rise">
                  <CardHeader>
                    <CardTitle className="text-sm">3 · 初始管理员</CardTitle>
                    <p className="text-[12px] leading-relaxed text-muted-foreground">
                      初始超级管理员仅用于初始化，完成后需创建三员账号并降权；禁止默认口令。
                    </p>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="space-y-1.5">
                        <Label htmlFor="admin-username">管理员账号</Label>
                        <Input
                          id="admin-username"
                          value={admin.username}
                          onChange={(event) => setAdmin({ ...admin, username: event.target.value })}
                        />
                        <div className="text-[10px] text-muted-foreground">
                          3-32 位，字母开头，允许字母数字 _ . -
                        </div>
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="admin-name">显示姓名</Label>
                        <Input
                          id="admin-name"
                          value={admin.displayName}
                          onChange={(event) => setAdmin({ ...admin, displayName: event.target.value })}
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="admin-email">邮箱</Label>
                        <Input
                          id="admin-email"
                          value={admin.email}
                          onChange={(event) => setAdmin({ ...admin, email: event.target.value })}
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="admin-phone">手机号</Label>
                        <Input
                          id="admin-phone"
                          value={admin.phone}
                          onChange={(event) => setAdmin({ ...admin, phone: event.target.value })}
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="admin-password">初始口令</Label>
                        <Input
                          id="admin-password"
                          type="password"
                          autoComplete="new-password"
                          value={admin.password}
                          onChange={(event) => setAdmin({ ...admin, password: event.target.value })}
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="admin-confirm">确认口令</Label>
                        <Input
                          id="admin-confirm"
                          type="password"
                          autoComplete="new-password"
                          value={admin.confirm}
                          onChange={(event) => setAdmin({ ...admin, confirm: event.target.value })}
                        />
                      </div>
                    </div>
                    <div className="grid gap-1.5 rounded-lg bg-muted/40 p-2.5 sm:grid-cols-2">
                      {[
                        ['长度不少于 8 位', passwordChecks.length],
                        ['至少 3 类字符', passwordChecks.classes],
                        ['不含空白字符', passwordChecks.noSpace],
                        ['不含账号/姓名/手机号', passwordChecks.notIdentity],
                        ['两次输入一致', passwordChecks.match],
                      ].map(([label, passed]) => (
                        <div
                          key={String(label)}
                          className={cn(
                            'flex items-center gap-1.5 text-[11px]',
                            passed ? 'text-success' : 'text-muted-foreground',
                          )}
                        >
                          <Check className={cn('size-3', passed ? 'opacity-100' : 'opacity-30')} />
                          {label}
                        </div>
                      ))}
                    </div>
                    {adminError && <div className="text-[11px] text-destructive">{adminError}</div>}
                    <div className="flex items-center gap-2">
                      <Button variant="outline" onClick={() => setStep(1)}>
                        <ArrowLeft className="size-4" /> 上一步
                      </Button>
                      <span className="text-[11px] text-muted-foreground">
                        确认下方安全基线后进入下一步
                      </span>
                    </div>
                  </CardContent>
                </Card>
              )}

              {step === 2 && (
                <Card className="animate-rise">
                  <CardHeader>
                    <CardTitle className="text-sm">3 · 安全基线（推荐值）</CardTitle>
                    <p className="text-[12px] leading-relaxed text-muted-foreground">
                      越界值禁止保存；安装接口不接收基线参数，以下为推荐值，安装完成后在「安全基线」页调整。
                    </p>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <div className="divide-y divide-border rounded-lg border border-border">
                      {BASELINE_ROWS.map(([label, value]) => (
                        <div
                          key={label}
                          className="flex items-center justify-between gap-4 px-3 py-2 text-[12px]"
                        >
                          <span className="text-muted-foreground">{label}</span>
                          <span className="text-right font-medium">{value}</span>
                        </div>
                      ))}
                    </div>
                    <div className="flex items-start gap-2 rounded-lg border border-info/30 bg-info/[0.06] px-3 py-2 text-[11px]">
                      <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-info" />
                      <div>
                        契约缺口：<code className="font-mono">/install/run</code>{' '}
                        仅接收令牌、数据库、管理员与组织； 基线写入需在登录后调用{' '}
                        <code className="font-mono">PUT /api/v1/config/&#123;key&#125;</code>。
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button variant="outline" onClick={() => setStep(1)}>
                        <ArrowLeft className="size-4" /> 上一步
                      </Button>
                      <Button
                        onClick={() => {
                          if (!adminValid) {
                            setAdminError('请先满足账号格式、口令强度与两次输入一致')
                            return
                          }
                          setAdminError(null)
                          setStep(3)
                          setMaxReached((value) => Math.max(value, 3))
                        }}
                        disabled={!adminValid}
                      >
                        下一步 <ArrowRight className="size-4" />
                      </Button>
                      {!adminValid && (
                        <span className="text-[11px] text-muted-foreground">需先完成初始管理员信息</span>
                      )}
                    </div>
                  </CardContent>
                </Card>
              )}

              {step === 0 && (
                <Card className="animate-rise">
                  <CardHeader>
                    <CardTitle className="text-sm">1 · 许可信息</CardTitle>
                    <p className="text-[12px] leading-relaxed text-muted-foreground">
                      许可在安装完成后导入；本步核对产品版本与库结构要求，确认环境与许可后进入数据库配置。
                    </p>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <div className="grid gap-2 rounded-lg border border-border bg-muted/30 p-3 text-[11px] sm:grid-cols-2">
                      <div>
                        <div className="text-muted-foreground">产品版本</div>
                        <div className="font-mono">{status.version}</div>
                      </div>
                      <div>
                        <div className="text-muted-foreground">库结构版本</div>
                        <div className="font-mono">{status.minimumSchema}</div>
                      </div>
                      <div>
                        <div className="text-muted-foreground">许可类型</div>
                        <div>安装后导入（P-05 枚举待确认）</div>
                      </div>
                      <div>
                        <div className="text-muted-foreground">授权用户</div>
                        <div>安装后按许可校验</div>
                      </div>
                    </div>
                    <div className="rounded-lg border border-border px-3 py-2 text-[11px] leading-relaxed text-muted-foreground">
                      许可导入接口 <code className="font-mono">POST /api/v1/license</code> 需要登录与
                      <code className="mx-1 font-mono">system:license:update</code>
                      权限，向导内不预置许可文件。
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        onClick={nextFromEnvironment}
                        disabled={!tokenVerified || hasBlock || (hasWarn && !warnAck)}
                      >
                        下一步 <ArrowRight className="size-4" />
                      </Button>
                      {!tokenVerified && (
                        <span className="text-[11px] text-muted-foreground">需先通过安装令牌校验</span>
                      )}
                      {hasWarn && !warnAck && (
                        <span className="text-[11px] text-warning">请先勾选知悉 WARN 项</span>
                      )}
                      {hasBlock && (
                        <span className="text-[11px] text-destructive">存在 BLOCK 项，禁止继续</span>
                      )}
                    </div>
                  </CardContent>
                </Card>
              )}

              {step === 3 && (
                <Card className="animate-rise">
                  <CardHeader>
                    <CardTitle className="text-sm">4 · 执行初始化</CardTitle>
                    <p className="text-[12px] leading-relaxed text-muted-foreground">
                      提交后执行迁移与最小种子、创建初始管理员与组织、写入{' '}
                      <code className="font-mono">install.lock</code>{' '}
                      与数据库标记并记录审计；重启后仍保持锁定。
                    </p>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <div className="grid gap-2 rounded-lg border border-border bg-muted/30 p-3 text-[11px] sm:grid-cols-2">
                      <div>
                        <div className="text-muted-foreground">数据库</div>
                        <div className="font-mono break-all">
                          {db.host}:{db.port}/{db.name}
                        </div>
                      </div>
                      <div>
                        <div className="text-muted-foreground">初始管理员</div>
                        <div className="font-mono">{admin.username}</div>
                      </div>
                      <div>
                        <div className="text-muted-foreground">组织</div>
                        <div className="font-mono">ROOT · 默认组织</div>
                      </div>
                      <div>
                        <div className="text-muted-foreground">安装令牌</div>
                        <div className="font-mono">{tokenVerified ? '已校验（使用后失效）' : '未校验'}</div>
                      </div>
                    </div>

                    {running && (
                      <div className="space-y-2 rounded-lg border border-primary/30 bg-primary/[0.04] p-3">
                        {[
                          '校验令牌与来源',
                          '执行迁移与最小种子数据',
                          '创建初始管理员与组织',
                          '写入安装锁与审计',
                        ].map((stage, index) => (
                          <div key={stage} className="flex items-center gap-2 text-[11px]">
                            {index < runStage ? (
                              <CheckCircle2 className="size-3.5 text-success" />
                            ) : index === runStage ? (
                              <Loader2 className="size-3.5 animate-spin text-primary" />
                            ) : (
                              <span className="size-3.5 rounded-full border border-border" />
                            )}
                            <span className={index <= runStage ? '' : 'text-muted-foreground'}>
                              {stage}
                            </span>
                          </div>
                        ))}
                        <Progress value={((runStage + 1) / 4) * 100} className="h-1" />
                      </div>
                    )}

                    {runError && (
                      <div className="rounded-md border border-destructive/30 bg-destructive/[0.06] px-3 py-2 text-[11px] text-destructive">
                        {runError}
                        <div className="mt-1 text-muted-foreground">
                          系统保持未安装状态；修复后可重试，令牌仍有效（未被使用）。
                        </div>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-2">
                      <Button variant="outline" onClick={() => setStep(2)} disabled={running}>
                        <ArrowLeft className="size-4" /> 上一步
                      </Button>
                      <Button onClick={() => void runInstall()} disabled={running || !tokenVerified}>
                        {running ? (
                          <Loader2 className="size-4 animate-spin" />
                        ) : (
                          <ShieldCheck className="size-4" />
                        )}
                        {running ? '正在安装…' : '开始安装'}
                      </Button>
                      <span className="text-[10px] text-muted-foreground">
                        安装过程中请勿关闭页面；接口带并发锁与防重复安装。
                      </span>
                    </div>
                  </CardContent>
                </Card>
              )}
            </>
          )}
        </main>
      </div>
    </div>
  )
}
