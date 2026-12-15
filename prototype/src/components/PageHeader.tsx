import React from 'react'
import { Badge } from './ui'

export function PageHeader({
  title,
  desc,
  badge,
  actions,
  children,
}: {
  title: string
  desc?: string
  badge?: React.ReactNode
  actions?: React.ReactNode
  children?: React.ReactNode
}) {
  return (
    <div className="mb-4">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h1 className="text-[17px] font-semibold tracking-tight text-ink">{title}</h1>
            {badge}
          </div>
          {desc && <p className="mt-1 max-w-[860px] text-[12.5px] leading-5 text-muted">{desc}</p>}
        </div>
        {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
      </div>
      {children}
    </div>
  )
}

/** 页面内的评审说明条：只做标注，不承担业务 */
export function Note({
  label,
  tone = 'brand',
  children,
}: {
  label: string
  tone?: 'brand' | 'warn' | 'ok'
  children: React.ReactNode
}) {
  return (
    <div className="mb-3 flex items-start gap-2 rounded-[8px] border border-line bg-surface2/70 px-3 py-2 text-[11.5px] leading-5 text-muted">
      <Badge variant={tone}>{label}</Badge>
      <span className="min-w-0">{children}</span>
    </div>
  )
}
