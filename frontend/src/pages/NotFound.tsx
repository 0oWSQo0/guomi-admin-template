import { ArrowLeft, Compass } from 'lucide-react'
import { Link } from 'react-router-dom'

import { BrandMark } from '@/components/common/brand'
import { Button } from '@/components/ui/button'

export function NotFoundPage() {
  return (
    <div className="surface-grid flex min-h-screen flex-col items-center justify-center gap-5 bg-background px-6 text-center">
      <BrandMark size="lg" />
      <div className="space-y-2">
        <div className="font-mono text-4xl font-semibold tracking-tight">404</div>
        <div className="text-sm font-medium">页面不存在或已被移动</div>
        <p className="max-w-sm text-[12px] leading-relaxed text-muted-foreground">
          请检查地址是否正确；若从旧链接进入，请通过左侧菜单重新导航。
        </p>
      </div>
      <div className="flex gap-2">
        <Button variant="outline" size="sm" asChild>
          <Link to="/dashboard">
            <ArrowLeft className="size-3.5" />
            返回工作台
          </Link>
        </Button>
        <Button size="sm" asChild>
          <Link to="/login">
            <Compass className="size-3.5" />
            登录页
          </Link>
        </Button>
      </div>
    </div>
  )
}
