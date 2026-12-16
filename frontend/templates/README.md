# 页面模板（UI-04 / BL-020）

复制模板即可新增页面，不需要改基座代码。模板文件与业务页面使用同一套
shadcn/Radix 组件、DataTable、schema 表单与个人视图能力，并自动继承
`AppLayout` 提供的权限、明水印、锁屏与审计外壳。

## 可用模板

| 模板 | 文件 | 覆盖能力 |
| --- | --- | --- |
| 列表页 | `list-page/ListPage.tsx` | DataTable、筛选、排序、分页、行操作、权限、个人视图 |
| 表单页 | `form-page/FormPage.tsx` | schema 驱动字段、校验、错误提示、无障碍 |

## 新增一个列表页

1. 复制 `list-page/ListPage.tsx` 到 `src/pages/<YourPage>.tsx`，重命名导出组件。
2. 替换 `Row` 类型、`SAMPLE_ROWS` 与 `usePersistentFilters` 的路径为真实资源；
   数据查询换成 `api.<resource>.list({ status, page, pageSize })`。
3. 替换权限码 `your:resource:view` / `your:resource:update`。
4. 在 `src/App.tsx` 注册路由，在 `src/app/navigation.ts` 注册菜单项。

## 新增一个表单页

1. 复制 `form-page/FormPage.tsx` 到 `src/pages/<YourFormPage>.tsx`。
2. 只修改 `schema`（字段、类型、校验）与提交接口。
3. `SchemaForm` 已支持 `input` / `textarea` / `select` / `switch` / `number`，
   校验覆盖必填、长度、正则、数值范围与 `visible` 联动。

## 说明

- 个人视图按「用户 + 页面」保存在本地（`src/lib/saved-views.ts`），
  列表页加入 `<SavedViewBar />` 即获得保存/应用/删除视图。
- 敏感页面水印由 `GET /watermark/effective` 决定，页面模板无需自行处理。
- 模板不新增依赖；删除模板目录不影响构建。
