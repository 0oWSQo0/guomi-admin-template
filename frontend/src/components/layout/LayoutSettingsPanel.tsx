import { RotateCcw, X } from 'lucide-react'
import type { ReactNode } from 'react'

import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { useLayoutStore, MODE_META, SYSTEM_DEFAULT, type LayoutMode } from '@/stores/layout'
import { useAuthStore } from '@/stores/auth'
import { cn } from '@/lib/utils'

function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 py-2.5">
      <div className="min-w-0">
        <div className="text-[13px] font-medium">{label}</div>
        {hint && <div className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">{hint}</div>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  )
}

function Segmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T
  options: Array<{ value: T; label: string }>
  onChange: (value: T) => void
}) {
  return (
    <div className="inline-flex rounded-md bg-muted p-0.5">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          onClick={() => onChange(option.value)}
          className={cn(
            'rounded px-2.5 py-1 text-[12px] transition-colors duration-150',
            value === option.value
              ? 'bg-background font-medium text-foreground shadow-xs'
              : 'text-muted-foreground hover:text-foreground',
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}

const MODES: LayoutMode[] = ['side', 'top', 'dual', 'mix']

function ModePreview({ mode }: { mode: LayoutMode }) {
  const cell = 'rounded-[2px] bg-primary/25'
  return (
    <div className="flex h-11 w-16 gap-[3px] rounded-md border border-border bg-background p-1">
      {mode === 'side' && (
        <>
          <div className="h-full w-1/4 rounded-[2px] bg-primary/45" />
          <div className="flex-1 space-y-[3px]">
            <div className={cn('h-1/4', cell)} />
            <div className={cn('h-[calc(75%-3px)]', cell)} />
          </div>
        </>
      )}
      {mode === 'top' && (
        <div className="flex-1 space-y-[3px]">
          <div className="h-1/4 rounded-[2px] bg-primary/45" />
          <div className={cn('h-1/4', cell)} />
          <div className={cn('h-[calc(50%-3px)]', cell)} />
        </div>
      )}
      {mode === 'dual' && (
        <>
          <div className="h-full w-1/6 rounded-[2px] bg-primary/45" />
          <div className="h-full w-1/4 rounded-[2px] bg-primary/25" />
          <div className={cn('h-full flex-1', cell)} />
        </>
      )}
      {mode === 'mix' && (
        <div className="flex-1 space-y-[3px]">
          <div className="h-1/4 rounded-[2px] bg-primary/45" />
          <div className="flex h-[calc(75%-3px)] gap-[3px]">
            <div className="h-full w-1/4 rounded-[2px] bg-primary/30" />
            <div className={cn('h-full flex-1', cell)} />
          </div>
        </div>
      )}
    </div>
  )
}

export function LayoutSettingsPanel() {
  const { config, userLayer, panelOpen, setPanelOpen, setUserLayer, resetUserLayer } = useLayoutStore()
  const roleLayer = useLayoutStore((state) => state.roleLayer)
  const roles = useAuthStore((state) => state.profile?.roles ?? [])
  const overrides = Object.keys(userLayer).length
  const roleOverrides = Object.keys(roleLayer).length

  return (
    <Dialog open={panelOpen} onOpenChange={setPanelOpen}>
      <DialogContent className="max-h-[86vh] overflow-y-auto sm:max-w-xl" showCloseButton={false}>
        <DialogHeader className="flex-row items-start justify-between">
          <div>
            <DialogTitle>布局与主题</DialogTitle>
            <DialogDescription>
              切换即时生效，不改变地址、不卸载页面、不重新请求数据；偏好保存在本地缓存。
            </DialogDescription>
          </div>
          <Button variant="ghost" size="icon-sm" onClick={() => setPanelOpen(false)} aria-label="关闭">
            <X className="size-4" />
          </Button>
        </DialogHeader>

        <div className="space-y-5">
          <section className="space-y-2">
            <Label>布局模式</Label>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {MODES.map((mode) => {
                const active = config.layout === mode
                return (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setUserLayer({ layout: mode })}
                    className={cn(
                      'flex flex-col items-start gap-2 rounded-lg border p-2.5 text-left transition-all duration-150',
                      active
                        ? 'border-primary/60 bg-primary/[0.06] shadow-xs'
                        : 'border-border hover:border-primary/30 hover:bg-accent/40',
                    )}
                  >
                    <ModePreview mode={mode} />
                    <div>
                      <div className="text-[12px] font-medium">{MODE_META[mode].label}</div>
                      <div className="mt-0.5 line-clamp-2 text-[10px] leading-snug text-muted-foreground">
                        {MODE_META[mode].description}
                      </div>
                    </div>
                  </button>
                )
              })}
            </div>
          </section>

          <section className="divide-y divide-border rounded-lg border border-border px-3">
            <Row label="主题" hint="令牌驱动，浅色与深色均可用">
              <Segmented
                value={config.theme}
                onChange={(theme) => setUserLayer({ theme })}
                options={[
                  { value: 'light', label: '浅色' },
                  { value: 'dark', label: '深色' },
                  { value: 'system', label: '系统' },
                ]}
              />
            </Row>
            <Row label="动效" hint="尊重 prefers-reduced-motion；关闭后仍保留状态反馈">
              <Segmented
                value={config.motion}
                onChange={(motion) => setUserLayer({ motion })}
                options={[
                  { value: 'full', label: '完整' },
                  { value: 'standard', label: '标准' },
                  { value: 'off', label: '关闭' },
                ]}
              />
            </Row>
            <Row label="内容密度">
              <Segmented
                value={config.density}
                onChange={(density) => setUserLayer({ density })}
                options={[
                  { value: 'comfortable', label: '舒适' },
                  { value: 'compact', label: '紧凑' },
                ]}
              />
            </Row>
            <Row label="内容宽度">
              <Segmented
                value={config.contentWidth}
                onChange={(contentWidth) => setUserLayer({ contentWidth })}
                options={[
                  { value: 'fluid', label: '流式' },
                  { value: 'boxed', label: '定宽' },
                ]}
              />
            </Row>
          </section>

          <section className="divide-y divide-border rounded-lg border border-border px-3">
            <Row label="页签栏" hint="默认开启，上限 12；切换布局不丢失页签">
              <Switch
                checked={config.tabs.enabled}
                onCheckedChange={(enabled) => setUserLayer({ tabs: { ...config.tabs, enabled } })}
              />
            </Row>
            {config.tabs.enabled && (
              <>
                <Row label="页签上限">
                  <Select
                    value={String(config.tabs.max)}
                    onValueChange={(value) => setUserLayer({ tabs: { ...config.tabs, max: Number(value) } })}
                  >
                    <SelectTrigger size="sm" className="w-24">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {[8, 12, 16, 20].map((max) => (
                        <SelectItem key={max} value={String(max)}>
                          {max} 个
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Row>
                <Row label="页签持久化" hint="刷新后恢复已打开页签">
                  <Switch
                    checked={config.tabs.persist}
                    onCheckedChange={(persist) => setUserLayer({ tabs: { ...config.tabs, persist } })}
                  />
                </Row>
              </>
            )}
            <Row label="面包屑">
              <Switch
                checked={config.breadcrumb}
                onCheckedChange={(breadcrumb) => setUserLayer({ breadcrumb })}
              />
            </Row>
            <Row label="固定顶栏">
              <Switch
                checked={config.fixedHeader}
                onCheckedChange={(fixedHeader) => setUserLayer({ fixedHeader })}
              />
            </Row>
            <Row label="页脚">
              <Switch checked={config.footer} onCheckedChange={(footer) => setUserLayer({ footer })} />
            </Row>
          </section>

          <section className="divide-y divide-border rounded-lg border border-border px-3">
            <Row label="侧栏宽度" hint="仅侧边、双栏、混合布局生效">
              <Segmented
                value={String(config.sidebarWidth)}
                onChange={(value) => setUserLayer({ sidebarWidth: Number(value) })}
                options={[
                  { value: '220', label: '窄' },
                  { value: '240', label: '标准' },
                  { value: '280', label: '宽' },
                ]}
              />
            </Row>
            <Row label="侧栏配色">
              <Segmented
                value={config.sidebarTheme}
                onChange={(sidebarTheme) => setUserLayer({ sidebarTheme })}
                options={[
                  { value: 'light', label: '随主题' },
                  { value: 'dark', label: '深色' },
                ]}
              />
            </Row>
            <Row label="默认收起侧栏">
              <Switch
                checked={config.sidebarCollapsed}
                onCheckedChange={(sidebarCollapsed) => setUserLayer({ sidebarCollapsed })}
              />
            </Row>
            <Row label="圆角" hint={`${config.radius}px · 令牌 --radius`}>
              <input
                type="range"
                min={0}
                max={16}
                step={2}
                value={config.radius}
                onChange={(event) => setUserLayer({ radius: Number(event.target.value) })}
                className="h-1.5 w-32 cursor-pointer appearance-none rounded-full bg-muted accent-[var(--primary)]"
                aria-label="圆角"
              />
            </Row>
            <Row label="明水印" hint={`字段：${config.watermark.fields.join(' / ')}（PRD 默认开启）`}>
              <Switch
                checked={config.watermark.enabled}
                onCheckedChange={(enabled) => setUserLayer({ watermark: { ...config.watermark, enabled } })}
              />
            </Row>
          </section>

          <section className="rounded-lg bg-muted/50 p-3 text-[11px] leading-relaxed text-muted-foreground">
            <div className="mb-1 font-medium text-foreground">配置合并顺序（逐字段）</div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="rounded bg-background px-1.5 py-0.5">系统默认</span>
              <span>→</span>
              <span className="rounded bg-background px-1.5 py-0.5">
                角色默认（{roles.map((role) => role.name).join(' / ') || '无角色'} · {roleOverrides} 项）
              </span>
              <span>→</span>
              <span className="rounded bg-background px-1.5 py-0.5">用户偏好（{overrides} 项）</span>
            </div>
            <div className="mt-2">
              契约缺口：/auth/me
              未下发布局配置，角色默认层暂为空；取值确认前不臆造差异，接口补齐后可直接注入。
            </div>
          </section>

          <div className="flex items-center justify-between">
            <div className="text-[11px] text-muted-foreground">
              系统默认布局：{MODE_META[SYSTEM_DEFAULT.layout].label}
            </div>
            <Button variant="outline" size="sm" onClick={resetUserLayer}>
              <RotateCcw className="size-3.5" />
              恢复默认
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
