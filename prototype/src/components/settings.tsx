import type { ReactNode } from 'react'
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Label, Switch } from './ui'
import { cn } from '../lib/utils'

/** 设置域的通用版式：卡片 + 表单行 + 保存条。只做低保真统一，不承担业务。 */
export function Section({
  title,
  desc,
  extra,
  children,
  className,
  bodyClassName,
}: {
  title: ReactNode
  desc?: ReactNode
  extra?: ReactNode
  children: ReactNode
  className?: string
  bodyClassName?: string
}) {
  return (
    <Card className={className}>
      <CardHeader>
        <div className="min-w-0">
          <CardTitle>{title}</CardTitle>
          {desc && <div className="mt-0.5 text-[11.5px] leading-4 text-muted">{desc}</div>}
        </div>
        {extra}
      </CardHeader>
      <CardContent className={cn('space-y-3', bodyClassName)}>{children}</CardContent>
    </Card>
  )
}

export function FormRow({
  label,
  hint,
  required,
  error,
  children,
  className,
}: {
  label: string
  hint?: ReactNode
  required?: boolean
  error?: string
  children: ReactNode
  className?: string
}) {
  return (
    <div className={className}>
      <Label className="mb-1.5 block text-[12px]">
        {label}
        {required && <span className="ml-0.5 text-[color:var(--danger)]">*</span>}
      </Label>
      {children}
      {error ? (
        <div className="mt-1 text-[10.5px] text-[color:var(--danger)]">{error}</div>
      ) : (
        hint && <div className="mt-1 text-[10.5px] leading-4 text-muted2">{hint}</div>
      )}
    </div>
  )
}

export function ToggleRow({
  label,
  hint,
  checked,
  onChange,
  locked,
  badge,
}: {
  label: string
  hint?: ReactNode
  checked: boolean
  onChange?: (v: boolean) => void
  locked?: boolean
  badge?: ReactNode
}) {
  return (
    <div className="flex items-start justify-between gap-4 rounded-[8px] border border-line px-3 py-2.5">
      <div className="min-w-0">
        <div className="flex items-center gap-1.5 text-[12.5px] text-ink">
          {label}
          {badge}
          {locked && <Badge variant="outline">不可关闭</Badge>}
        </div>
        {hint && <div className="mt-0.5 text-[11px] leading-4 text-muted">{hint}</div>}
      </div>
      <Switch checked={checked} onCheckedChange={onChange} disabled={locked} />
    </div>
  )
}

export function KV({ k, v, mono }: { k: ReactNode; v: ReactNode; mono?: boolean }) {
  return (
    <div className="flex gap-3 text-[12px]">
      <span className="w-[104px] shrink-0 text-muted2">{k}</span>
      <span className={cn('min-w-0 flex-1 text-ink2', mono && 'font-mono text-[11.5px]')}>{v}</span>
    </div>
  )
}

export function Metric({
  label,
  value,
  sub,
  tone = 'neutral',
}: {
  label: string
  value: ReactNode
  sub?: ReactNode
  tone?: 'neutral' | 'ok' | 'warn' | 'danger' | 'brand'
}) {
  const color =
    tone === 'ok'
      ? 'var(--ok)'
      : tone === 'warn'
        ? 'var(--warn)'
        : tone === 'danger'
          ? 'var(--danger)'
          : tone === 'brand'
            ? 'var(--brand)'
            : 'var(--ink)'
  return (
    <div className="rounded-[8px] border border-line bg-surface px-3 py-2.5">
      <div className="text-[11px] text-muted">{label}</div>
      <div className="mt-0.5 text-[18px] font-semibold leading-6" style={{ color }}>
        {value}
      </div>
      {sub && <div className="text-[10.5px] text-muted2">{sub}</div>}
    </div>
  )
}

export function CodeTag({ children }: { children: ReactNode }) {
  return <code className="rounded bg-surface2 px-1.5 py-0.5 font-mono text-[11px] text-ink2">{children}</code>
}

/** 保存条：只做脏值与二次确认的占位，不真正持久化业务配置 */
export function SaveBar({
  dirty,
  note,
  onSave,
  onReset,
}: {
  dirty: boolean
  note?: ReactNode
  onSave?: () => void
  onReset?: () => void
}) {
  return (
    <div className="sticky bottom-0 z-10 -mx-5 mt-4 flex items-center gap-2 border-t border-line bg-surface/95 px-5 py-2.5 backdrop-blur">
      <span className={cn('text-[11.5px]', dirty ? 'text-[color:var(--warn)]' : 'text-muted2')}>
        {dirty ? '有未保存的修改' : '无未保存修改'}
      </span>
      {note && <span className="text-[11px] text-muted2">{note}</span>}
      <div className="flex-1" />
      <Button size="sm" variant="ghost" onClick={onReset} disabled={!dirty}>
        重置
      </Button>
      <Button size="sm" onClick={onSave} disabled={!dirty}>
        保存（记审计）
      </Button>
    </div>
  )
}
