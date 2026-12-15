import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Activity,
  ArrowUpRight,
  BadgeCheck,
  CheckCircle2,
  Clock3,
  LayoutTemplate,
  MonitorSmartphone,
  ScrollText,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'

import { PageHeader } from '@/components/common/states'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { Skeleton } from '@/components/ui/skeleton'
import { api } from '@/lib/api/endpoints'
import { formatDate, formatDateTime, formatRelative, percent } from '@/lib/utils'
import { useAuthStore } from '@/stores/auth'
import { MODE_META, useLayoutConfig, useLayoutStore, type LayoutMode } from '@/stores/layout'
import { cn } from '@/lib/utils'

function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  index,
}: {
  label: string
  value: React.ReactNode
  hint?: string
  icon: React.ComponentType<{ className?: string }>
  index: number
}) {
  return (
    <Card
      className="animate-rise gap-3 py-4 stagger transition-shadow hover:shadow-md"
      style={{ '--stagger-index': index } as React.CSSProperties}
    >
      <CardContent className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[11px] tracking-wide text-muted-foreground">{label}</span>
          <span className="flex size-7 items-center justify-center rounded-md bg-primary/10 text-primary">
            <Icon className="size-3.5" />
          </span>
        </div>
        <div className="text-2xl font-semibold tracking-tight tabular">{value}</div>
        {hint && <div className="text-[11px] text-muted-foreground">{hint}</div>}
      </CardContent>
    </Card>
  )
}

const LAYOUT_MODES: LayoutMode[] = ['side', 'top', 'dual', 'mix']

export function DashboardPage() {
  const profile = useAuthStore((state) => state.profile)!
  const setProfile = useAuthStore((state) => state.replaceProfile)
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const config = useLayoutConfig()
  const setUserLayer = useLayoutStore((state) => state.setUserLayer)
  const setPanelOpen = useLayoutStore((state) => state.setPanelOpen)
  const [switching, setSwitching] = useState<LayoutMode | null>(null)

  const can = (permission: string) => profile.permissions.includes(permission)

  const sessions = useQuery({
    queryKey: ['sessions', 'summary'],
    queryFn: () => api.sessions.list({ page: 1, pageSize: 1 }),
    enabled: can('system:session:list'),
  })
  const users = useQuery({
    queryKey: ['users', 'summary'],
    queryFn: () => api.users.list({ page: 1, pageSize: 1 }),
    enabled: can('system:user:list'),
  })
  const auditSummary = useQuery({
    queryKey: ['audit', 'summary'],
    queryFn: api.audit.summary,
    enabled: can('audit:anchor:list'),
  })
  const recentAudit = useQuery({
    queryKey: ['audit', 'recent'],
    queryFn: () => api.audit.list({ page: 1, pageSize: 6 }),
    enabled: can('audit:event:list'),
  })
  const license = useQuery({
    queryKey: ['license'],
    queryFn: api.license.get,
    enabled: can('system:license:read'),
  })
  const configs = useQuery({
    queryKey: ['config', 'list'],
    queryFn: api.config.list,
    enabled: can('system:config:read'),
  })

  const bootstrap = useMutation({
    mutationFn: api.auth.completeBootstrap,
    onSuccess: () => {
      setProfile({ ...profile, bootstrapRequired: false })
      toast.success('初始化降权已完成', { description: '已写入审计，初始超管不再保留全量权限' })
      void queryClient.invalidateQueries({ queryKey: ['audit'] })
    },
    onError: (error: Error) => toast.error('操作失败', { description: error.message }),
  })

  const baseline = configs.data ?? []
  const passwordMin = baseline.find((item) => item.key === 'security.password.min_length')?.value
  const idle = baseline.find((item) => item.key === 'security.session.idle_minutes')?.value
  const retention = baseline.find((item) => item.key === 'audit.retention_days')?.value
  const lock = baseline.find((item) => item.key === 'security.login.failure_limit')?.value
  const concurrent = baseline.find((item) => item.key === 'security.session.max_concurrent')?.value
  const usage = license.data ? percent(license.data.userCount, license.data.maxUsers) : 0

  const switchLayout = (mode: LayoutMode) => {
    setSwitching(mode)
    setUserLayer({ layout: mode })
    window.setTimeout(() => setSwitching(null), 320)
  }

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow={`${formatDate(new Date().toISOString())} · ${profile.roles.map((role) => role.name).join(' / ') || '未分配角色'}`}
        title={`欢迎回来，${profile.displayName}`}
        description="工作台汇总账号、会话、审计与安全基线状态；所有数字来自后端接口，切换布局不会重新请求。"
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => setPanelOpen(true)}>
              <LayoutTemplate className="size-3.5" />
              布局与主题
            </Button>
            {can('audit:event:list') && (
              <Button size="sm" onClick={() => navigate('/audit/events')}>
                <ScrollText className="size-3.5" />
                审计检索
              </Button>
            )}
          </>
        }
      />

      {profile.bootstrapRequired && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-warning/35 bg-warning/10 px-3.5 py-2.5">
          <div className="flex items-start gap-2 text-[12px]">
            <ShieldCheck className="mt-0.5 size-4 text-warning" />
            <div>
              <div className="font-medium text-warning">初始超级管理员尚未降权</div>
              <div className="text-muted-foreground">
                请先完成系统管理员、安全管理员与审计员的账号配置，再执行降权（AUTHZ-04 / OPS-03）。
              </div>
            </div>
          </div>
          <Button
            size="sm"
            variant="outline"
            disabled={bootstrap.isPending}
            onClick={() => bootstrap.mutate()}
          >
            {bootstrap.isPending ? '正在提交…' : '完成初始化降权'}
          </Button>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          index={0}
          label="在线会话"
          icon={MonitorSmartphone}
          value={sessions.data ? sessions.data.total : can('system:session:list') ? '—' : '无权限'}
          hint={
            sessions.data
              ? `并发上限 ${concurrent ?? 3} · 会话超时 ${idle ?? 30} 分钟`
              : '需要 system:session:list'
          }
        />
        <StatCard
          index={1}
          label="用户账号"
          icon={Users}
          value={users.data ? users.data.total : can('system:user:list') ? '—' : '无权限'}
          hint={users.data ? '含启用、锁定与停用账号' : '需要 system:user:list'}
        />
        <StatCard
          index={2}
          label="审计事件"
          icon={ScrollText}
          value={
            auditSummary.data ? auditSummary.data.totalEvents : can('audit:anchor:list') ? '—' : '无权限'
          }
          hint={
            auditSummary.data
              ? `${auditSummary.data.anchors} 个批次锚定 · 在线留存 ${auditSummary.data.retentionDays} 天`
              : '需要 audit:anchor:list'
          }
        />
        <StatCard
          index={3}
          label="许可使用率"
          icon={BadgeCheck}
          value={license.data ? `${usage}%` : can('system:license:read') ? '—' : '无权限'}
          hint={
            license.data
              ? `${license.data.userCount} / ${license.data.maxUsers} 授权用户 · ${license.data.licenseType}`
              : '需要 system:license:read'
          }
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Card className="animate-rise xl:col-span-2">
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle className="flex items-center gap-2 text-sm">
              <Activity className="size-4 text-primary" />
              最近认证与高风险操作
            </CardTitle>
            {can('audit:event:list') && (
              <Link
                to="/audit/events"
                className="flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground"
              >
                全部事件 <ArrowUpRight className="size-3" />
              </Link>
            )}
          </CardHeader>
          <CardContent className="space-y-1">
            {!can('audit:event:list') && (
              <div className="rounded-md border border-dashed border-border px-3 py-6 text-center text-[12px] text-muted-foreground">
                当前角色无审计查询权限（三员分立：审计日志仅审计员可读）
              </div>
            )}
            {can('audit:event:list') && recentAudit.isPending && (
              <div className="space-y-2">
                {Array.from({ length: 5 }).map((_, index) => (
                  <Skeleton key={index} className="h-10 w-full" />
                ))}
              </div>
            )}
            {recentAudit.data?.items.map((event, index) => (
              <div
                key={event.eventId}
                className="flex animate-rise items-center gap-3 rounded-md px-1.5 py-2 transition-colors hover:bg-muted/50 stagger"
                style={{ '--stagger-index': index } as React.CSSProperties}
              >
                <span
                  className={cn(
                    'size-1.5 shrink-0 rounded-full',
                    event.result === 'success' ? 'bg-success' : 'bg-destructive',
                  )}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate font-mono text-[11px]">{event.action}</span>
                    <span className="shrink-0 text-[10px] text-muted-foreground">{event.actorName}</span>
                  </div>
                  <div className="truncate text-[10px] text-muted-foreground">
                    {event.targetType} / {event.targetId} · {event.ip}
                  </div>
                </div>
                <span className="shrink-0 text-[10px] text-muted-foreground">
                  {formatRelative(event.occurredAt)}
                </span>
              </div>
            ))}
            {recentAudit.data?.items.length === 0 && (
              <div className="py-8 text-center text-[12px] text-muted-foreground">暂无审计事件</div>
            )}
          </CardContent>
        </Card>

        <div className="space-y-4">
          <Card className="animate-rise">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-sm">
                <ShieldCheck className="size-4 text-primary" />
                安全基线摘要
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {[
                { label: '口令最小长度', value: passwordMin ? `${passwordMin} 位` : '需 system:config:read' },
                { label: '连续失败锁定', value: lock ? `${lock} 次 / 30 分钟` : '需 system:config:read' },
                { label: '会话空闲超时', value: idle ? `${idle} 分钟` : '需 system:config:read' },
                { label: '审计在线留存', value: retention ? `${retention} 天` : '需 system:config:read' },
              ].map((item) => (
                <div key={item.label} className="flex items-center justify-between text-[12px]">
                  <span className="text-muted-foreground">{item.label}</span>
                  <span className="font-medium">{item.value}</span>
                </div>
              ))}
              {can('system:config:read') && (
                <Button
                  variant="outline"
                  size="sm"
                  className="mt-1 w-full"
                  onClick={() => navigate('/system/config')}
                >
                  查看安全基线
                </Button>
              )}
            </CardContent>
          </Card>

          <Card className="animate-rise">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-sm">
                <Sparkles className="size-4 text-primary" />
                布局模式快速切换
              </CardTitle>
              <p className="text-[11px] text-muted-foreground">
                当前：{MODE_META[config.layout].label} · 切换不改变 URL、不重载数据
              </p>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-2 gap-2">
                {LAYOUT_MODES.map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => switchLayout(mode)}
                    className={cn(
                      'rounded-md border px-2.5 py-2 text-left transition-all duration-200',
                      config.layout === mode
                        ? 'border-primary/60 bg-primary/[0.06] text-primary'
                        : 'border-border hover:border-primary/30 hover:bg-accent/40',
                      switching === mode && 'scale-[0.98]',
                    )}
                  >
                    <div className="text-[12px] font-medium">{MODE_META[mode].label}</div>
                    <div className="mt-0.5 line-clamp-1 text-[10px] text-muted-foreground">
                      {MODE_META[mode].description}
                    </div>
                  </button>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="animate-rise">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm">
              <CheckCircle2 className="size-4 text-primary" />
              M1 已落地能力
            </CardTitle>
          </CardHeader>
          <CardContent className="grid gap-2 sm:grid-cols-2">
            {[
              ['UI-01', 'shadcn 令牌体系与深浅色'],
              ['UI-02', '四布局配置引擎（三级合并）'],
              ['UI-03', 'Motion + CSS 动效与开关'],
              ['AUTH-06', '首次/过期/重置强制改密'],
              ['OPS-08', 'Web 安装向导与一次性令牌'],
              ['AUDIT-03', '审计链与批次签名校验'],
            ].map(([code, label], index) => (
              <div
                key={code}
                className="flex animate-rise items-center gap-2 rounded-md border border-border/70 px-2.5 py-2 stagger"
                style={{ '--stagger-index': index } as React.CSSProperties}
              >
                <span className="rounded bg-primary/10 px-1.5 py-0.5 font-mono text-[10px] text-primary">
                  {code}
                </span>
                <span className="text-[11px]">{label}</span>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card className="animate-rise">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm">
              <Clock3 className="size-4 text-primary" />
              许可与版本
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {license.data ? (
              <>
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-muted-foreground">授权用户</span>
                    <span className="tabular">
                      {license.data.userCount} / {license.data.maxUsers}
                    </span>
                  </div>
                  <Progress value={usage} className="h-1.5" />
                </div>
                <div className="grid grid-cols-2 gap-2 text-[11px]">
                  <div>
                    <div className="text-muted-foreground">许可类型</div>
                    <div className="font-medium">{license.data.licenseType}</div>
                  </div>
                  <div>
                    <div className="text-muted-foreground">到期时间</div>
                    <div className="font-medium">{formatDate(license.data.expiresAt)}</div>
                  </div>
                  <div className="col-span-2">
                    <div className="text-muted-foreground">授权主体</div>
                    <div className="font-medium">{license.data.licensedTo || '—'}</div>
                  </div>
                </div>
                {can('system:license:read') && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="w-full"
                    onClick={() => navigate('/system/license')}
                  >
                    查看许可详情
                  </Button>
                )}
              </>
            ) : (
              <div className="py-6 text-center text-[12px] text-muted-foreground">
                {can('system:license:read') ? '加载中…' : '需要 system:license:read'}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="text-[10px] text-muted-foreground">
        最近刷新：{formatDateTime(new Date().toISOString())} · 数据缓存 20 秒，切换布局不会触发重新请求
      </div>
    </div>
  )
}
