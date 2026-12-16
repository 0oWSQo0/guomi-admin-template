import { RotateCcw, X } from 'lucide-react'
import type { ReactNode } from 'react'
import { useLocation } from 'react-router-dom'

import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Slider } from '@/components/ui/slider'
import { Switch } from '@/components/ui/switch'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useLayoutStore, MODE_META, type LayoutMode } from '@/stores/layout'
import { isWatermarkForced } from '@/lib/watermark'
import { cn } from '@/lib/utils'

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 py-2.5">
      <div className="text-[13px] font-medium">{label}</div>
      <div className="shrink-0">{children}</div>
    </div>
  )
}

function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: T
  options: Array<{ value: T; label: string }>
  onChange: (value: T) => void
}) {
  return (
    <Tabs value={value} onValueChange={(next) => onChange(next as T)}>
      <TabsList className="h-7" aria-label={label}>
        {options.map((option) => (
          <TabsTrigger key={option.value} value={option.value} className="px-2.5 text-[12px]">
            {option.label}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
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
  const { config, panelOpen, setPanelOpen, setUserLayer, resetUserLayer, watermarkPolicy } = useLayoutStore()
  const { pathname } = useLocation()
  const watermarkForced = isWatermarkForced(watermarkPolicy, pathname)

  return (
    <Dialog open={panelOpen} onOpenChange={setPanelOpen}>
      <DialogContent className="max-h-[86vh] overflow-y-auto sm:max-w-xl" showCloseButton={false}>
        <DialogHeader className="flex-row items-center justify-between">
          <DialogTitle>布局与主题</DialogTitle>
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
                  <Button
                    key={mode}
                    variant="outline"
                    aria-pressed={active}
                    onClick={() => setUserLayer({ layout: mode })}
                    className={cn(
                      'h-auto flex-col items-start gap-2 rounded-lg p-2.5 text-left transition-all duration-300',
                      active
                        ? 'border-primary/60 bg-primary/[0.06] shadow-xs'
                        : 'border-border hover:border-primary/30 hover:bg-accent/40',
                    )}
                  >
                    <ModePreview mode={mode} />
                    <span className="text-[12px] font-medium">{MODE_META[mode].label}</span>
                  </Button>
                )
              })}
            </div>
          </section>

          <section className="divide-y divide-border rounded-lg border border-border px-3">
            <Row label="主题">
              <Segmented
                label="主题"
                value={config.theme}
                onChange={(theme) => setUserLayer({ theme })}
                options={[
                  { value: 'light', label: '浅色' },
                  { value: 'dark', label: '深色' },
                  { value: 'system', label: '系统' },
                ]}
              />
            </Row>
            <Row label="动效">
              <Segmented
                label="动效"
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
                label="内容密度"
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
                label="内容宽度"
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
            <Row label="页签栏">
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
                    <SelectTrigger size="sm" className="w-24" aria-label="页签上限">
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
                <Row label="页签持久化">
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
            <Row label="侧栏宽度">
              <Segmented
                label="侧栏宽度"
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
                label="侧栏配色"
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
            <Row label="圆角">
              <div className="flex items-center gap-2">
                <span className="font-mono text-[11px] text-muted-foreground tabular">{config.radius}px</span>
                <Slider
                  className="w-32"
                  min={0}
                  max={16}
                  step={2}
                  value={[config.radius]}
                  aria-label="圆角"
                  onValueChange={([radius]) => setUserLayer({ radius })}
                />
              </div>
            </Row>
            <Row label="明水印">
              <div className="flex items-center gap-2">
                {watermarkForced && <span className="text-[11px] text-warning">敏感页面强制</span>}
                <Switch
                  checked={watermarkForced || config.watermark.enabled}
                  disabled={watermarkForced}
                  title={watermarkForced ? '当前页面属敏感范围，水印由安全管理员强制开启' : undefined}
                  onCheckedChange={(enabled) => setUserLayer({ watermark: { ...config.watermark, enabled } })}
                />
              </div>
            </Row>
          </section>

          <div className="flex items-center justify-end">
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
