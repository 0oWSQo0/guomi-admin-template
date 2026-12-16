import { useQuery } from '@tanstack/react-query'
import { Boxes, FileText, RefreshCw } from 'lucide-react'

import { EmptyState, ErrorState, ForbiddenState, LoadingBlock } from '@/components/common/states'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ApiError, getToken } from '@/lib/api/client'
import { api } from '@/lib/api/endpoints'

/** 示例模块自有的 DTO：不属于平台契约，由模块自己维护 */
type ExampleContract = {
  title: string
  contactName: string
  phoneMasked: string
  status: string
}

type ExampleContractList = {
  items: ExampleContract[]
  total: number
  readOnly: boolean
  module: string
}

/**
 * 业务模块自有的响应体（不套平台 Envelope），因此模块自带最小请求封装，
 * 只复用鉴权头与错误对象，避免把平台契约强加给模块。
 */
async function fetchModuleJson<T>(path: string): Promise<T> {
  const token = getToken()
  const response = await fetch(path, {
    credentials: 'include',
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
  })
  const body = (await response.json().catch(() => null)) as
    | { code?: string; message?: string; details?: unknown }
    | null
  if (!response.ok) {
    throw new ApiError(
      {
        code: body?.code ?? 'HTTP_ERROR',
        message: body?.message ?? `服务端返回 ${response.status}`,
        details: body?.details,
      },
      response.status,
    )
  }
  return body as T
}

/**
 * 示例业务模块页面（BL-023 / DX-02）。
 * 路由 /examples/contracts 与菜单来自后端 /api/v1/modules，前端无需改 App.tsx。
 */
export function ExampleContractsPage() {
  const contracts = useQuery({
    queryKey: ['module', 'example', 'contracts'],
    queryFn: () => fetchModuleJson<ExampleContractList>('/api/v1/examples/contracts'),
  })

  const registry = useQuery({
    queryKey: ['modules'],
    queryFn: api.modules.list,
    staleTime: 5 * 60_000,
  })

  const routes = useQuery({
    queryKey: ['modules', 'routes'],
    queryFn: api.modules.routes,
    staleTime: 5 * 60_000,
  })

  const forbidden =
    contracts.error instanceof ApiError && contracts.error.isPermissionDenied
      ? (contracts.error.fieldErrors.required ??
        (contracts.error.details as { required?: string } | undefined)?.required ??
        'example:contract:view')
      : null

  const moduleInfo = registry.data?.modules.find((item) => item.id === 'example')
  const moduleRoutes = (routes.data?.routes ?? []).filter((route) => route.module === 'example')

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-border bg-card/60 px-4 py-3">
        <div className="flex items-center gap-2 text-[13px] font-medium">
          <Boxes className="size-4 text-primary" />
          示例业务模块
        </div>
        <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
          该页面未在 App.tsx 或 navigation.ts 中登记：路由与菜单由 GET /api/v1/modules
          下发的 menus 自动挂载，权限码与 API 路由同样来自模块注册。
        </p>
      </div>

      {forbidden ? (
        <ForbiddenState permission={forbidden} />
      ) : contracts.isPending ? (
        <LoadingBlock rows={3} />
      ) : contracts.isError ? (
        <ErrorState error={contracts.error} onRetry={() => void contracts.refetch()} />
      ) : contracts.data.items.length === 0 ? (
        <EmptyState title="暂无示例合同" description="示例模块返回只读模板数据" />
      ) : (
        <div className="rounded-lg border border-border">
          <div className="flex items-center justify-between border-b border-border px-3 py-2">
            <span className="flex items-center gap-1.5 text-[12px] font-medium">
              <FileText className="size-3.5 text-muted-foreground" />
              示例合同
            </span>
            <div className="flex items-center gap-2">
              {contracts.data.readOnly && (
                <Badge variant="outline" className="font-normal">
                  只读
                </Badge>
              )}
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="刷新示例合同"
                disabled={contracts.isFetching}
                onClick={() => void contracts.refetch()}
              >
                <RefreshCw className={contracts.isFetching ? 'size-3.5 animate-spin' : 'size-3.5'} />
              </Button>
            </div>
          </div>
          <table className="w-full text-[12px]">
            <thead className="bg-muted/60 text-[11px] text-muted-foreground">
              <tr>
                <th className="px-3 py-1.5 text-left font-medium">合同名称</th>
                <th className="px-3 py-1.5 text-left font-medium">联系人</th>
                <th className="px-3 py-1.5 text-left font-medium">联系电话</th>
                <th className="px-3 py-1.5 text-left font-medium">状态</th>
              </tr>
            </thead>
            <tbody>
              {contracts.data.items.map((item) => (
                <tr key={item.title} className="border-t border-border">
                  <td className="px-3 py-1.5">{item.title}</td>
                  <td className="px-3 py-1.5">{item.contactName}</td>
                  <td className="px-3 py-1.5 font-mono text-[11px]">{item.phoneMasked}</td>
                  <td className="px-3 py-1.5 text-muted-foreground">{item.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="grid gap-3 lg:grid-cols-2">
        <div className="rounded-lg border border-border p-3">
          <div className="text-[12px] font-medium">模块注册（GET /api/v1/modules）</div>
          {registry.isPending ? (
            <div className="mt-2 text-[11px] text-muted-foreground">加载中…</div>
          ) : registry.isError ? (
            <div className="mt-2 text-[11px] text-destructive">{registry.error.message}</div>
          ) : !moduleInfo ? (
            <div className="mt-2 text-[11px] text-muted-foreground">后端未注册 example 模块</div>
          ) : (
            <div className="mt-2 space-y-2 text-[11px] text-muted-foreground">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-mono text-foreground">{moduleInfo.id}</span>
                <span>·</span>
                <span>{moduleInfo.name}</span>
              </div>
              <div className="flex flex-wrap gap-1">
                {moduleInfo.permissions.map((code) => (
                  <Badge key={code} variant="secondary" className="font-mono text-[10px] font-normal">
                    {code}
                  </Badge>
                ))}
              </div>
              <div className="space-y-0.5">
                {moduleInfo.menus.map((menu) => (
                  <div key={menu.code} className="flex items-center gap-2">
                    <span className="font-mono">{menu.path}</span>
                    <span>{menu.name}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="rounded-lg border border-border p-3">
          <div className="text-[12px] font-medium">模块 API（GET /api/v1/modules/routes）</div>
          {routes.isPending ? (
            <div className="mt-2 text-[11px] text-muted-foreground">加载中…</div>
          ) : routes.isError ? (
            <div className="mt-2 text-[11px] text-destructive">{routes.error.message}</div>
          ) : moduleRoutes.length === 0 ? (
            <div className="mt-2 text-[11px] text-muted-foreground">无模块路由</div>
          ) : (
            <div className="mt-2 space-y-1 font-mono text-[11px] text-muted-foreground">
              {moduleRoutes.map((route) => (
                <div key={`${route.method} ${route.pattern}`} className="flex flex-wrap gap-1.5">
                  <span className="text-foreground">{route.method}</span>
                  <span>{route.pattern}</span>
                  <span className="opacity-70">{route.permission}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
