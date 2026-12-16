import { FileText } from 'lucide-react'
import { lazy } from 'react'

import type { FrontendModule } from '@/app/modules'

const ExampleContractsPage = lazy(() => import('./ContractsPage').then((m) => ({ default: m.ExampleContractsPage })))

/**
 * 示例业务模块（BL-023 / DX-02）。
 * 复制 src/modules/example/ 即得到新模块：页面路径与后端 menus[].path 对齐，
 * 路由、菜单、权限全部由 GET /api/v1/modules 驱动，无需改 App.tsx / navigation.ts。
 */const exampleModule: FrontendModule = {
  id: 'example',
  pages: [{ path: '/examples/contracts', component: ExampleContractsPage, icon: FileText }],
}

export default exampleModule
