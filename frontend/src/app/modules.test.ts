import { describe, expect, it } from 'vitest'

import {
  buildModuleNavGroups,
  buildModuleRoutes,
  canUseModule,
  FRONTEND_MODULES,
  modulePageIndex,
} from '@/app/modules'
import type { ModuleInfo } from '@/lib/api/types'

const exampleModule: ModuleInfo = {
  id: 'example',
  name: '示例业务模块',
  permissions: ['example:contract:view', 'example:contract:create'],
  routes: [
    {
      module: 'example',
      method: 'GET',
      pattern: '/api/v1/examples/contracts',
      permission: 'example:contract:view',
    },
  ],
  menus: [
    { code: 'example', name: '示例模块', path: '/examples' },
    { code: 'example:contract', parent: 'example', name: '合同示例', path: '/examples/contracts' },
  ],
}

const GRANTED = ['example:contract:view']

describe('app/modules 模块自注册', () => {
  it('通过 import.meta.glob 发现前端模块并建立页面索引', () => {
    expect(FRONTEND_MODULES.map((mod) => mod.id)).toContain('example')
    expect(modulePageIndex().get('/examples/contracts')?.path).toBe('/examples/contracts')
  })

  it('模块权限码任一命中即可使用模块', () => {
    expect(canUseModule(exampleModule, GRANTED)).toBe(true)
    expect(canUseModule(exampleModule, ['system:user:list'])).toBe(false)
    expect(canUseModule({ ...exampleModule, permissions: [] }, [])).toBe(true)
  })

  it('后端菜单生成模块导航：父级成组、子级成条目，未实现页面不下发', () => {
    const groups = buildModuleNavGroups([exampleModule], GRANTED)
    expect(groups).toHaveLength(1)
    expect(groups[0].id).toBe('module:example')
    expect(groups[0].label).toBe('示例模块')
    expect(groups[0].items.map((item) => item.path)).toEqual(['/examples/contracts'])
    expect(buildModuleNavGroups([exampleModule], [])).toHaveLength(0)
  })

  it('模块路由只挂载后端已注册且权限通过的页面', () => {
    const routes = buildModuleRoutes([exampleModule], GRANTED)
    expect(routes.map((route) => route.path)).toEqual(['/examples/contracts'])
    expect(buildModuleRoutes([exampleModule], ['crypto:alert:list'])).toHaveLength(0)
    expect(buildModuleRoutes([], GRANTED)).toHaveLength(0)
  })
})
