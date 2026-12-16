import { useQuery } from '@tanstack/react-query'
import { Palette, RefreshCw, TriangleAlert } from 'lucide-react'

import { BrandLockup, BrandMark, KeyValue } from '@/components/common/brand'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { api } from '@/lib/api/endpoints'
import { useBrandingStore } from '@/stores/branding'
import { cn } from '@/lib/utils'

/**
 * P-08：品牌只读展示。名称、Logo、备案号与版权主体来自 GET /api/v1/brand
 * （brand.json），前端不提供编辑入口，避免出现第二份品牌事实源。
 */
export function BrandingPage() {
  const branding = useBrandingStore((state) => state.branding)
  const query = useQuery({
    queryKey: ['brand'],
    queryFn: api.brand.get,
    staleTime: 5 * 60_000,
  })

  const manifest = query.data ?? branding

  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_24rem]">
      <div className="space-y-3">
        {manifest.placeholders && (
          <div className="flex items-start gap-2 rounded-lg border border-warning/35 bg-warning/10 px-3 py-2 text-[11px] text-muted-foreground">
            <TriangleAlert className="mt-0.5 size-3.5 shrink-0 text-warning" />
            {manifest.notice || '当前为占位品牌，生产环境必须替换 brand.json 中的名称、Logo 与备案号。'}
          </div>
        )}

        <section className="rounded-lg border border-border">
          <div className="flex items-center justify-between border-b border-border px-3.5 py-2.5">
            <div className="text-[13px] font-medium">品牌清单</div>
            <div className="flex items-center gap-2">
              <Badge variant="outline" className="font-mono font-normal">
                {manifest.source || 'brand.json'}
              </Badge>
              <Button variant="ghost" size="icon-sm" aria-label="刷新品牌" onClick={() => void query.refetch()}>
                <RefreshCw className={cn('size-3.5', query.isFetching && 'animate-spin')} />
              </Button>
            </div>
          </div>
          <div className="divide-y divide-border px-3.5">
            <KeyValue label="产品名称">{manifest.productName || '—'}</KeyValue>
            <KeyValue label="英文名称">{manifest.productNameEn || '—'}</KeyValue>
            <KeyValue label="简称">{manifest.shortName || '—'}</KeyValue>
            <KeyValue label="Logo 标识">{manifest.logoText || '—'}</KeyValue>
            <KeyValue label="Logo 地址" mono>
              {manifest.logoUrl || '未配置'}
            </KeyValue>
            <KeyValue label="ICP 备案号">{manifest.icp || '—'}</KeyValue>
            <KeyValue label="公网安备">{manifest.policeRecord || '—'}</KeyValue>
            <KeyValue label="版权主体">{manifest.copyright || '—'}</KeyValue>
            <KeyValue label="支持邮箱">{manifest.supportEmail || '—'}</KeyValue>
          </div>
        </section>

        <section className="rounded-lg border border-border">
          <div className="flex items-center gap-1.5 border-b border-border px-3.5 py-2.5 text-[13px] font-medium">
            <Palette className="size-3.5" />
            UI 令牌
          </div>
          <div className="divide-y divide-border px-3.5">
            <KeyValue label="主色" mono>
              <span className="inline-flex items-center gap-2">
                <span
                  className="inline-block size-3 rounded-sm border border-border"
                  style={{ background: manifest.tokens.colorPrimary }}
                />
                {manifest.tokens.colorPrimary || '—'}
              </span>
            </KeyValue>
            <KeyValue label="辅助色" mono>
              {manifest.tokens.colorAccent || '—'}
            </KeyValue>
            <KeyValue label="背景色" mono>
              {manifest.tokens.colorBackground || '—'}
            </KeyValue>
            <KeyValue label="圆角" mono>
              {manifest.tokens.radius || '—'}
            </KeyValue>
            <KeyValue label="字体" mono>
              {manifest.tokens.fontFamily || '—'}
            </KeyValue>
            <KeyValue label="动效基线" mono>
              {manifest.tokens.motion || '—'}
            </KeyValue>
          </div>
        </section>
      </div>

      <aside className="space-y-3">
        <div className="space-y-3 rounded-lg border border-border p-3">
          <div className="text-[11px] text-muted-foreground">侧栏品牌</div>
          <div className="flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2.5">
            <BrandMark />
            <BrandLockup className="min-w-0" />
          </div>

          <div className="text-[11px] text-muted-foreground">登录页</div>
          <div className="rounded-lg border border-border bg-card p-4">
            <div className="flex items-center gap-2">
              <BrandMark size="sm" />
              <div className="text-[12px] font-semibold">{manifest.shortName}</div>
            </div>
            <div className="mt-3 text-[11px] text-muted-foreground">{manifest.productName}</div>
            <div className="mt-2 h-7 rounded-md border border-border bg-background" />
            <div className="mt-1.5 h-7 rounded-md border border-border bg-background" />
            <div className="mt-2 h-7 rounded-md bg-primary/80" />
          </div>

          <div className="text-[11px] text-muted-foreground">页脚</div>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-border bg-card px-3 py-2 text-[10px] text-muted-foreground">
            <span>{manifest.copyright || '版权主体'}</span>
            <span className="opacity-40">·</span>
            <span>{manifest.icp || 'ICP 备案号'}</span>
            <span className="opacity-40">·</span>
            <span>{manifest.policeRecord || '公网安备号'}</span>
          </div>
        </div>

        <div className="rounded-lg border border-border p-3 text-[11px] text-muted-foreground">
          <div className="mb-1 font-medium text-foreground">生效范围</div>
          名称、Logo、备案号与 UI 令牌由服务端 brand.json 注入，替换后刷新即生效，不需要改动业务代码。
        </div>
      </aside>
    </div>
  )
}
