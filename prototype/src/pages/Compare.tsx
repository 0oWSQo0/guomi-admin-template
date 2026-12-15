import { useEffect, useState } from 'react'
import { ArrowLeft, ExternalLink, LayoutTemplate } from 'lucide-react'
import { MODE_DESC, MODE_LABEL, type LayoutMode } from '../lib/layout'
import { Badge, Button } from '../components/ui'

const MODES: LayoutMode[] = ['sidebar', 'top', 'dual', 'hybrid']
const INNER_W = 1440
const INNER_H = 900

export function ComparePage({ go }: { go: (p: string) => void }) {
  const [scale, setScale] = useState(0.46)

  useEffect(() => {
    const calc = () => {
      const padding = 48
      const gap = 16
      const cardW = (Math.min(window.innerWidth, 2000) - padding - gap) / 2
      setScale(Math.max(0.3, cardW / INNER_W))
    }
    calc()
    window.addEventListener('resize', calc)
    return () => window.removeEventListener('resize', calc)
  }, [])

  return (
    <div className="min-h-screen bg-canvas">
      <header className="sticky top-0 z-30 border-b border-line bg-surface/95 px-6 py-3 backdrop-blur">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <Button size="sm" variant="ghost" onClick={() => go('/workbench')}>
                <ArrowLeft size={13} /> 返回工作台
              </Button>
              <h1 className="text-[15px] font-semibold text-ink">四布局并列对照</h1>
              <Badge variant="brand">R1 评审门</Badge>
              <Badge variant="outline">PN-UI-02</Badge>
            </div>
            <p className="mt-1 max-w-[900px] text-[12px] leading-5 text-muted">
              同一张「用户管理」页（同一路由、同一数据、同一组件）分别在侧边 / 顶部 / 双栏 / 混合下渲染。
              评审标准：四种布局下页面实现只有一份；布局只换外壳，不改变 URL、不重载数据、不丢筛选与页签。
              若看到四套不同的页面结构，说明页面耦合了布局，需回改。            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Button size="sm" variant="outline" onClick={() => window.open(`?embed=1&layout=sidebar#/users`, '_blank')}>
              <ExternalLink size={12} /> 新窗口打开侧边
            </Button>
            <Button size="sm" onClick={() => go('/ui/framework')}>
              <LayoutTemplate size={13} /> 框架与组件
            </Button>
          </div>
        </div>
      </header>

      <div className="grid grid-cols-2 gap-4 p-6" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}>
        {MODES.map((m) => (
          <div key={m} className="overflow-hidden rounded-[var(--radius)] border border-line bg-surface shadow-[var(--shadow-1)]">
            <div className="flex items-center justify-between gap-2 border-b border-line px-3 py-2">
              <div className="flex min-w-0 items-center gap-2">
                <span className="text-[12.5px] font-semibold text-ink">{MODE_LABEL[m]}</span>
                <span className="truncate text-[11px] text-muted">{MODE_DESC[m]}</span>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <span className="rounded border border-line bg-surface2 px-1.5 py-[1px] font-mono text-[10px] text-muted">
                  1440 × 900 · {(scale * 100).toFixed(0)}%
                </span>
                <a
                  href={`?embed=1&layout=${m}#/users`}
                  target="_blank"
                  rel="noreferrer"
                  className="grid size-6 place-items-center rounded text-muted hover:bg-surface2 hover:text-ink"
                  aria-label={`新窗口打开 ${MODE_LABEL[m]}`}
                >
                  <ExternalLink size={12} />
                </a>
              </div>
            </div>
            <div
              className="relative overflow-hidden bg-canvas"
              style={{ height: INNER_H * scale }}
            >
              <iframe
                title={`${MODE_LABEL[m]} 布局`}
                src={`?embed=1&layout=${m}#/users`}
                className="frame-inner"
                style={{ transform: `scale(${scale})`, width: INNER_W, height: INNER_H }}
              />
            </div>
          </div>
        ))}
      </div>

      <div className="px-6 pb-8 text-[11.5px] leading-5 text-muted">
        说明：切到「顶部」布局时用户管理页的筛选条仍按容器宽度自适应（容器查询 ≤920px 时组织树收成下拉），
        这由页面自身处理，与布局无关；四种布局都不额外写页面分支。
      </div>
    </div>
  )
}
