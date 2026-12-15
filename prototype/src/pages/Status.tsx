import type { ComponentType, ReactNode } from 'react'
import { AlertTriangle, Inbox, MonitorX, ShieldAlert, Wrench } from 'lucide-react'
import { Button, Card } from '../components/ui'

export type StatusKind = 'empty' | 'error' | 'no-permission' | '404' | 'maintenance' | 'narrow'

const CONFIG: Record<
  StatusKind,
  { icon: ComponentType<{ size?: number; className?: string }>; code: string; title: string; desc: string; tone: string }
> = {
  empty: {
    icon: Inbox,
    code: 'UI-04 · 空态',
    title: '暂无数据',
    desc: '当前筛选条件下没有记录。空态要给出下一步动作，而不是只写「暂无数据」。',
    tone: 'var(--muted-2)',
  },
  error: {
    icon: AlertTriangle,
    code: 'UI-04 · 错误态',
    title: '数据加载失败',
    desc: '网络或服务异常。保留重试入口与错误码，不展示堆栈与内部地址。',
    tone: 'var(--danger)',
  },
  'no-permission': {
    icon: ShieldAlert,
    code: 'AUTHZ-01 · 无权限',
    title: '无权访问该页面',
    desc: '当前角色缺少页面级权限码。前端不渲染骨架表格，避免误导为「无数据」。',
    tone: 'var(--warn)',
  },
  '404': {
    icon: MonitorX,
    code: 'UI-04 · 404',
    title: '页面不存在',
    desc: '路由未匹配。菜单被删除或链接过期时进入此页。',
    tone: 'var(--muted-2)',
  },
  maintenance: {
    icon: Wrench,
    code: 'OPS · 维护中',
    title: '系统维护中',
    desc: '服务不可用。给出维护窗口与联系方式，登录页同样进入此页。',
    tone: 'var(--brand)',
  },
  narrow: {
    icon: MonitorX,
    code: 'T-07 · 断点 1280',
    title: '窗口宽度不足',
    desc: '本系统仅做桌面端（Chrome 最近三个稳定版本），最小支持宽度 1280px。请放大窗口或改用桌面浏览器，不做挤压变形。',
    tone: 'var(--warn)',
  },
}

export function Result({ kind, actions }: { kind: StatusKind; actions?: ReactNode }) {
  const c = CONFIG[kind]
  return (
    <div className="flex flex-col items-center justify-center gap-2 py-16 text-center">
      <div
        className="grid size-12 place-items-center rounded-full border border-line"
        style={{ background: 'var(--surface-2)', color: c.tone }}
      >
        <c.icon size={20} />
      </div>
      <div className="mt-1 text-[15px] font-medium text-ink">{c.title}</div>
      <div className="max-w-[420px] text-[12px] leading-5 text-muted">{c.desc}</div>
      <div className="mt-0.5 text-[10.5px] tracking-wide text-muted2">{c.code}</div>
      {actions && <div className="mt-3 flex items-center gap-2">{actions}</div>}
    </div>
  )
}

export function StatusPage({ kind, go }: { kind: StatusKind; go: (p: string) => void }) {
  return (
    <Card>
      <Result
        kind={kind}
        actions={
          <>
            <Button size="sm" variant="outline" onClick={() => go('/ui/framework')}>
              返回框架页
            </Button>
            <Button size="sm" onClick={() => go('/workbench')}>
              回到工作台
            </Button>
          </>
        }
      />
    </Card>
  )
}

/**
 * 窄屏闸门（T-07）。「继续预览」只是评审逃生口：
 * 仅 dev 构建或 ?review=1 时出现，生产构建不渲染该入口。
 */
export function NarrowGate({ onBypass }: { onBypass?: () => void }) {
  return (
    <div className="grid h-screen place-items-center bg-canvas p-8">
      <Card className="w-[560px]">
        <Result kind="narrow" />
        <div className="flex items-center justify-center gap-2 border-t border-line px-4 py-3">
          <span className="text-[11px] text-muted2">当前窗口宽度 {window.innerWidth}px</span>
          {onBypass ? (
            <>
              <span className="text-[10.5px] text-muted2">· 评审逃生口</span>
              <Button size="xs" variant="outline" onClick={onBypass}>
                继续预览（演示用）
              </Button>
            </>
          ) : (
            <span className="text-[10.5px] text-muted2">· 生产构建不提供继续预览入口</span>
          )}
        </div>
      </Card>
    </div>
  )
}
