import { ArrowLeft, CalendarClock } from 'lucide-react'
import { Badge, Button, Card } from '../components/ui'
import { findItemById } from '../lib/menu'

export function PendingPage({ id, go }: { id: string; go: (p: string) => void }) {
  const hit = findItemById(id)
  const item = hit?.item
  return (
    <Card className="p-8">
      <div className="mx-auto max-w-[460px] text-center">
        <div className="mx-auto grid size-12 place-items-center rounded-full bg-surface2 text-muted2">
          <CalendarClock size={20} />
        </div>
        <h2 className="mt-3 text-[15px] font-medium text-ink">
          {item?.label ?? '该页面'} 尚未交付
        </h2>
        <p className="mt-1.5 text-[12px] leading-5 text-muted">
          计划中该页归属 <b className="text-ink2">{item?.round ?? '后续轮次'}</b>，
          功能域 <b className="text-ink2">{item?.domain ?? '—'}</b>，优先级 <b className="text-ink2">{item?.priority ?? '—'}</b>。
          R1 与 R2 已交付范围外不做占位实现，仅标注轮次，避免误以为已实现。
        </p>
        <div className="mt-3 flex items-center justify-center gap-2">
          <Badge variant="outline">{hit?.group.label}</Badge>
          <Badge variant="outline">{item?.domain}</Badge>
        </div>
        <div className="mt-4 flex items-center justify-center gap-2">
          <Button size="sm" variant="outline" onClick={() => go('/ui/framework')}>
            <ArrowLeft size={13} /> 看交付清单
          </Button>
          <Button size="sm" onClick={() => go('/workbench')}>
            回到工作台
          </Button>
        </div>
      </div>
    </Card>
  )
}
