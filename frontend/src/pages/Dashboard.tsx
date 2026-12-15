import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Activity,
  ArrowUpRight,
  BadgeCheck,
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

import { CountUp, Reveal, SpotlightCard, StaggerGroup, StaggerItem } from '@/components/motion'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { Skeleton } from '@/components/ui/skeleton'
import { api } from '@/lib/api/endpoints'
import { cn, formatDate, formatRelative, percent } from '@/lib/utils'
import { useAuthStore } from '@/stores/auth'
import { MODE_META, useLayoutConfig, useLayoutStore, type LayoutMode } from '@/stores/layout'

function StatCard({
  label,
  value,
  suffix,
  denied,
  icon: Icon,
}: {
  label: string
  value?: number
  suffix?: string
  denied?: boolean
  icon: React.ComponentType<{ className?: string }>
}) {
  return (
    <SpotlightCard className="rounded-xl border border-border bg-card p-4 text-card-foreground shadow-xs">
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[11px] text-muted-foreground">{label}</span>
          <span className="flex size-7 items-center justify-center rounded-md bg-primary/10 text-primary">
            <Icon className="size-3.5" />
          </span>
        </div>
        <div className="text-2xl font-semibold tracking-tight tabular">
          {denied ? (
            '无权限'
          ) : value === undefined ? (
            '—'
          ) : (
            <>
              <CountUp value={value} />
              {suffix}
            </>
          )}
        </div>
      </div>
    </SpotlightCard>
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
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-[12px] text-muted-foreground">
          <span className="font-medium text-foreground">{profile.displayName}</span>
          <span className="tabular">{formatDate(new Date().toISOString())}</span>
          <span>{profile.roles.map((role) => role.name).join(' / ') || '未分配角色'}</span>
        </div>
        <div className="flex items-center gap-2">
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
        </div>
      </div>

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

      <StaggerGroup className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StaggerItem>
          <StatCard
            label="在线会话"
            icon={MonitorSmartphone}
            value={sessions.data?.total}
            denied={!can('system:session:list')}
          />
        </StaggerItem>
        <StaggerItem>
          <StatCard
            label="用户账号"
            icon={Users}
            value={users.data?.total}
            denied={!can('system:user:list')}
          />
        </StaggerItem>
        <StaggerItem>
          <StatCard
            label="审计事件"
            icon={ScrollText}
            value={auditSummary.data?.totalEvents}
            denied={!can('audit:anchor:list')}
          />
        </StaggerItem>
        <StaggerItem>
          <StatCard
            label="许可使用率"
            icon={BadgeCheck}
            value={license.data ? usage : undefined}
            suffix="%"
            denied={!can('system:license:read')}
          />
        </StaggerItem>
      </StaggerGroup>

      <div className="grid gap-4 xl:grid-cols-3">
        <Reveal className="xl:col-span-2">
          <Card>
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
                  需要 audit:event:list
                </div>
              )}
              {can('audit:event:list') && recentAudit.isPending && (
                <div className="space-y-2">
                  {Array.from({ length: 5 }).map((_, index) => (
                    <Skeleton key={index} className="h-10 w-full" />
                  ))}
                </div>
              )}
              <StaggerGroup className="space-y-1">
                {recentAudit.data?.items.map((event) => (
                  <StaggerItem
                    key={event.eventId}
                    className="flex items-center gap-3 rounded-md px-1.5 py-2 transition-colors hover:bg-muted/50"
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
                  </StaggerItem>
                ))}
              </StaggerGroup>
              {recentAudit.data?.items.length === 0 && (
                <div className="py-8 text-center text-[12px] text-muted-foreground">暂无审计事件</div>
              )}
            </CardContent>
          </Card>
        </Reveal>

        <Reveal delay={0.06}>
          <Card className="h-full">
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
              <div className="flex items-center justify-between text-[12px]">
                <span className="text-muted-foreground">并发上限</span>
                <span className="font-medium">
                  {concurrent ? `${concurrent} 个/账号` : '需 system:config:read'}
                </span>
              </div>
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
        </Reveal>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Reveal>
          <Card className="h-full">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-sm">
                <Sparkles className="size-4 text-primary" />
                布局模式
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-2 gap-2">
                {LAYOUT_MODES.map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => switchLayout(mode)}
                    aria-pressed={config.layout === mode}
                    className={cn(
                      'rounded-md border px-2.5 py-2 text-left text-[12px] font-medium transition-all duration-200',
                      config.layout === mode
                        ? 'border-primary/60 bg-primary/[0.06] text-primary'
                        : 'border-border hover:border-primary/30 hover:bg-accent/40',
                      switching === mode && 'scale-[0.98]',
                    )}
                  >
                    {MODE_META[mode].label}
                  </button>
                ))}
              </div>
            </CardContent>
          </Card>
        </Reveal>

        <Reveal delay={0.06}>
          <Card className="h-full">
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
        </Reveal>
      </div>
    </div>
  )
}
