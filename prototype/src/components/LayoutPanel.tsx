import { useEffect, useRef, type ReactNode } from 'react'
import { RotateCcw } from 'lucide-react'
import {
  LOCKED_FIELDS,
  MODE_DESC,
  MODE_LABEL,
  useLayout,
  type LayoutConfig,
  type LayoutMode,
} from '../lib/layout'
import {
  Badge,
  Button,
  Label,
  Segmented,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  Switch,
} from './ui'
import { useToast } from './toast'
import { cn } from '../lib/utils'

const MODES: LayoutMode[] = ['sidebar', 'top', 'dual', 'hybrid']

export function LayoutPanel() {
  const { cfg, panelOpen, closePanel, setUserLayer, replaceUserLayer, userLayer } = useLayout()
  const toast = useToast()
  const snapshot = useRef<Partial<LayoutConfig>>({})

  const onOpenChange = (open: boolean) => {
    if (!open) closePanel()
  }

  const latestUser = useRef(userLayer)
  latestUser.current = userLayer
  useEffect(() => {
    if (panelOpen) snapshot.current = { ...latestUser.current }
  }, [panelOpen])

  const cancel = () => {
    replaceUserLayer(snapshot.current)
    snapshot.current = {}
    closePanel()
  }

  const save = () => {
    snapshot.current = {}
    toast('布局偏好已保存（用户级 · 服务端存储）')
    closePanel()
  }

  const resetAll = () => {
    replaceUserLayer({})
    toast('已恢复系统默认布局')
  }

  return (
    <Sheet open={panelOpen} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-[392px] max-w-[92vw]">
        <SheetHeader>
          <SheetTitle>外观与布局</SheetTitle>
          <SheetDescription>UI-02 · 配置存服务端、用户级、逐字段合并</SheetDescription>
        </SheetHeader>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3 scroll-thin">
          <GroupTitle>布局模式</GroupTitle>
          <div className="mt-2 grid grid-cols-2 gap-2">
            {MODES.map((m) => (
              <button
                key={m}
                onClick={() => setUserLayer({ mode: m })}
                className={cn(
                  'rounded-[9px] border p-2 text-left transition-colors duration-150',
                  cfg.mode === m ? 'border-brand bg-brandweak/50' : 'border-line hover:border-line2 hover:bg-surface2',
                )}
              >
                <ModeThumb mode={m} />
                <div className="mt-1.5 flex items-center gap-1.5">
                  <span className={cn('text-[12.5px]', cfg.mode === m ? 'font-medium text-brand' : 'text-ink')}>
                    {MODE_LABEL[m]}
                  </span>
                  {cfg.mode === m && <Badge variant="brand">当前</Badge>}
                </div>
                <div className="mt-0.5 text-[10.5px] leading-4 text-muted">{MODE_DESC[m]}</div>
              </button>
            ))}
          </div>

          <GroupTitle className="mt-5">侧边与内容</GroupTitle>
          <Row label="侧边宽度">
            <Segmented
              size="sm"
              value={cfg.sidebarWidth}
              onChange={(v) => setUserLayer({ sidebarWidth: v as 200 | 240 | 280 })}
              options={[
                { value: 200, label: '200' },
                { value: 240, label: '240' },
                { value: 280, label: '280' },
              ]}
            />
          </Row>
          <Row label="内容宽度">
            <Segmented
              size="sm"
              value={String(cfg.contentWidth)}
              onChange={(v) => setUserLayer({ contentWidth: v === 'fluid' ? 'fluid' : (Number(v) as 1440 | 1200) })}
              options={[
                { value: 'fluid', label: '流式' },
                { value: '1440', label: '1440' },
                { value: '1200', label: '1200' },
              ]}
            />
          </Row>
          <Row label="内容密度">
            <Segmented
              size="sm"
              value={cfg.density}
              onChange={(v) => setUserLayer({ density: v as 'comfortable' | 'compact' })}
              options={[
                { value: 'comfortable', label: '舒适' },
                { value: 'compact', label: '紧凑' },
              ]}
            />
          </Row>
          <SwitchRow
            label="侧边收起"
            hint="收起后仅显示图标，悬停出名称"
            checked={cfg.sidebarCollapsed}
            onChange={(v) => setUserLayer({ sidebarCollapsed: v })}
          />

          <GroupTitle className="mt-4">导航显示</GroupTitle>
          <SwitchRow
            label="多页签"
            hint="§3.5 默认开启；切换布局保留页签与筛选状态"
            checked={cfg.showTabs}
            onChange={(v) => setUserLayer({ showTabs: v })}
          />
          <SwitchRow
            label="面包屑"
            checked={cfg.showBreadcrumb}
            onChange={(v) => setUserLayer({ showBreadcrumb: v })}
          />
          <SwitchRow label="固定顶栏" checked={cfg.fixedHeader} onChange={(v) => setUserLayer({ fixedHeader: v })} />
          <SwitchRow label="页脚" checked={cfg.showFooter} onChange={(v) => setUserLayer({ showFooter: v })} />

          <GroupTitle className="mt-4">主题</GroupTitle>
          <Row label="明暗">
            <Segmented
              size="sm"
              value={cfg.theme}
              onChange={(v) => setUserLayer({ theme: v as LayoutConfig['theme'] })}
              options={[
                { value: 'light', label: '亮' },
                { value: 'dark', label: '暗' },
                { value: 'system', label: '跟随系统' },
              ]}
            />
          </Row>
          <Row label="主色">
            <div className="flex items-center gap-1.5">
              {['#1d4ed8', '#0f766e', '#7c3aed', '#b45309'].map((c) => (
                <button
                  key={c}
                  onClick={() => setUserLayer({ accent: c })}
                  aria-label={c}
                  className={cn('size-5 rounded-full border', cfg.accent === c ? 'border-ink' : 'border-transparent')}
                  style={{ background: c }}
                />
              ))}
            </div>
          </Row>

          <GroupTitle className="mt-4">合规项</GroupTitle>
          <SwitchRow
            label="页面水印"
            hint="PRD §5.6.1 默认开启；字段=姓名 / 账号 / 时间。是否锁定为不可关闭见计划 6.4 P-01"
            locked={!!LOCKED_FIELDS.watermark}
            lockedHint={LOCKED_FIELDS.watermark}
            checked={cfg.watermark}
            onChange={(v) => setUserLayer({ watermark: v })}
          />

          <div className="mt-4 rounded-[8px] border border-dashed border-line2 bg-surface2/60 p-2.5 text-[11px] leading-4 text-muted">
            优先级：系统默认 &lt; 角色默认（安全管理员）&lt; 用户偏好；逐字段合并，不是整包覆盖。
            被锁定的字段，用户与角色层都不生效。
          </div>
        </div>

        <SheetFooter>
          <Button size="sm" variant="ghost" onClick={resetAll}>
            <RotateCcw size={13} /> 恢复系统默认
          </Button>
          <div className="flex-1" />
          <Button size="sm" variant="outline" onClick={cancel}>
            取消
          </Button>
          <Button size="sm" onClick={save}>
            保存
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}

function GroupTitle({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('text-[10.5px] font-medium tracking-wide text-muted2', className)}>{children}</div>
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 py-2">
      <span className="text-[13px] text-ink">{label}</span>
      {children}
    </div>
  )
}

function SwitchRow({
  label,
  hint,
  checked,
  onChange,
  locked,
  lockedHint,
}: {
  label: string
  hint?: string
  checked: boolean
  onChange: (v: boolean) => void
  locked?: boolean
  lockedHint?: string
}) {
  const id = `sw-${label}`
  return (
    <div className={cn('flex items-start justify-between gap-4 py-2.5', locked && 'opacity-85')}>
      <div className="min-w-0">
        <Label htmlFor={id} className="flex items-center gap-1.5 text-[13px] font-normal text-ink">
          {label}
          {locked && <Badge variant="outline">已锁定</Badge>}
        </Label>
        {(locked ? lockedHint : hint) && (
          <div className="mt-0.5 text-[11.5px] leading-4 text-muted">{locked ? lockedHint : hint}</div>
        )}
      </div>
      <Switch id={id} checked={checked} onCheckedChange={onChange} disabled={locked} />
    </div>
  )
}

function ModeThumb({ mode }: { mode: LayoutMode }) {
  const base = 'rounded-[3px] bg-[color:var(--line-strong)]'
  const soft = 'rounded-[3px] bg-[color:var(--surface-2)] border border-[color:var(--line)]'
  return (
    <div className="flex h-[52px] w-full flex-col gap-1 rounded-[5px] border border-line bg-surface p-1">
      {(mode === 'top' || mode === 'hybrid') && <div className={cn(base, 'h-1.5 w-full')} />}
      <div className="flex min-h-0 flex-1 gap-1">
        {(mode === 'sidebar' || mode === 'hybrid') && <div className={cn(base, 'w-3.5')} />}
        {mode === 'dual' && (
          <>
            <div className={cn(base, 'w-1.5')} />
            <div className={cn(soft, 'w-4')} />
          </>
        )}
        <div className={cn(soft, 'flex-1')} />
      </div>
      {mode === 'top' && <div className={cn(base, 'h-1 w-2/3')} />}
    </div>
  )
}
