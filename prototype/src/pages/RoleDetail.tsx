import { useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import {
  AlertTriangle,
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  Expand,
  Save,
  Search,
  ShieldCheck,
  Shrink,
  Terminal,
  Undo2,
} from 'lucide-react'
import { PageHeader, Note } from '../components/PageHeader'
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Checkbox,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Segmented,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '../components/ui'
import { useToast } from '../components/toast'
import { cn } from '../lib/utils'
import {
  DATA_SCOPES,
  FIELD_DEFS,
  PERM_TREE,
  descendantsOf,
  effectivePerms,
  scopeLabel,
  type DataScope,
  type FieldScope,
  type PermNode,
} from '../lib/rbac'
import { ORGS } from '../lib/mock'
import { recordAudit, rolesStore, useRoles } from '../lib/adminStore'

const TYPE_LABEL: Record<PermNode['type'], string> = {
  dir: '目录',
  menu: '菜单',
  button: '按钮',
  api: '接口',
  field: '字段',
}

const TYPE_TONE: Record<PermNode['type'], 'outline' | 'brand' | 'secondary' | 'warn'> = {
  dir: 'outline',
  menu: 'brand',
  button: 'secondary',
  api: 'outline',
  field: 'warn',
}

function filterTree(nodes: PermNode[], q: string): PermNode[] {
  if (!q.trim()) return nodes
  return nodes.flatMap((n) => {
    const kids = n.children ? filterTree(n.children, q) : []
    if (n.name.includes(q) || n.code.includes(q)) return [n]
    if (kids.length) return [{ ...n, children: kids }]
    return []
  })
}

export function RoleDetailPage({ id, go }: { id: string; go: (p: string) => void }) {
  const roles = useRoles()
  const role = roles.find((r) => r.id === id)
  const toast = useToast()

  const [perms, setPerms] = useState<string[]>(role?.perms ?? [])
  const [scope, setScope] = useState<DataScope>(role?.scope ?? 'dept_sub')
  const [customOrgs, setCustomOrgs] = useState<string[]>(role?.customOrgs ?? ['crypto'])
  const [fields, setFields] = useState<Record<string, FieldScope>>(role?.fields ?? {})
  const [query, setQuery] = useState('')
  const [expanded, setExpanded] = useState<string[]>(['authz', 'sys:user', 'sys:user:field'])
  const [breach, setBreach] = useState(false)

  const baseline = useMemo(
    () =>
      JSON.stringify({
        p: role?.perms,
        s: role?.scope,
        c: role?.customOrgs,
        f: role?.fields,
      }),
    [role],
  )
  const current = JSON.stringify({ p: perms, s: scope, c: customOrgs, f: fields })
  const dirty = baseline !== current

  if (!role) {
    return (
      <div className="p-6">
        <Card className="p-6 text-center">
          <div className="text-[14px] text-ink">角色不存在或已删除</div>
          <Button size="sm" variant="outline" className="mx-auto mt-3" onClick={() => go('/roles')}>
            返回角色列表
          </Button>
        </Card>
      </div>
    )
  }

  const inherited = role.inherits ? roles.find((r) => r.id === role.inherits) : undefined
  const effective = effectivePerms({ ...role, perms }, roles)
  const tree = filterTree(PERM_TREE, query)
  const allExpanded = expanded.length > 30

  const togglePerm = (node: PermNode) => {
    if (node.type === 'field') {
      const key = FIELD_DEFS.find((f) => f.code === node.id)?.key
      if (key) setFieldScope(key, (fields[key] ?? 'hidden') === 'hidden' ? 'visible' : 'hidden')
      return
    }
    if (node.id === 'sys:user:field') {
      const allVisible = FIELD_DEFS.every((f) => (fields[f.key] ?? 'hidden') !== 'hidden')
      FIELD_DEFS.forEach((f) => setFieldScope(f.key, allVisible ? 'hidden' : 'visible'))
      return
    }
    const leaves = descendantsOf(node).filter((id) => !id.startsWith('f:user:'))
    const allSelected = leaves.every((l) => perms.includes(l))
    setPerms((prev) =>
      allSelected ? prev.filter((p) => !leaves.includes(p)) : [...new Set([...prev, ...leaves])],
    )
  }

  const setFieldScope = (key: string, next: FieldScope) => {
    setFields((prev) => ({ ...prev, [key]: next }))
  }

  const save = () => {
    const beforeCodes = role.perms
    const added = perms.filter((p) => !beforeCodes.includes(p))
    const removed = beforeCodes.filter((p) => !perms.includes(p))
    rolesStore.set((prev) =>
      prev.map((r) =>
        r.id === role.id
          ? {
              ...r,
              perms,
              scope,
              customOrgs: scope === 'custom' ? customOrgs : undefined,
              fields,
              updatedAt: '刚刚',
            }
          : r,
      ),
    )
    recordAudit({
      action: '更新角色权限',
      type: '授权',
      target: `角色：${role.name}`,
      risk: '高',
      detail: {
        summary: `权限新增 ${added.length} 项、移除 ${removed.length} 项；数据范围 ${scopeLabel(role.scope)} → ${scopeLabel(scope)}。`,
        before: {
          权限数: `${beforeCodes.length} 项`,
          数据范围: scopeLabel(role.scope),
          '新增示例': added.slice(0, 3).join('、') || '—',
        },
        after: {
          权限数: `${perms.length} 项`,
          数据范围: scopeLabel(scope),
          '移除示例': removed.slice(0, 3).join('、') || '—',
        },
        steps: [
          { at: '提交', text: '保存权限与数据范围', ok: true },
          { at: '校验', text: '三员分立 / 职责互斥校验通过', ok: true },
          { at: '落链', text: '权限变更写入审计（C-01）', ok: true },
          { at: '生效', text: '当前会话菜单刷新；其他会话下次请求生效（T-04）', ok: true },
        ],
      },
    })
    toast('权限已保存；当前会话菜单已刷新，其他会话下次请求生效（T-04）')
  }

  return (
    <>
      <PageHeader
        title={`权限配置 · ${role.name}`}
        desc={`AUTHZ-01 / AUTHZ-02 · PN-AUTHZ-02。三级权限点勾选（菜单 / 按钮 / 接口）+ 数据范围 5 种 + 字段级权限（P1）。保存即写审计。`}
        badge={
          <div className="flex items-center gap-1.5">
            <Badge variant="outline">{role.code}</Badge>
            {role.trio && <Badge variant="warn">三员角色</Badge>}
            {role.builtin && <Badge variant="secondary">内置</Badge>}
            <Badge variant="brand">R2</Badge>
          </div>
        }
        actions={
          <>
            <Button size="sm" variant="ghost" onClick={() => go('/roles')}>
              <ArrowLeft size={13} /> 返回列表
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={!dirty}
              onClick={() => {
                setPerms(role.perms)
                setScope(role.scope)
                setCustomOrgs(role.customOrgs ?? ['crypto'])
                setFields(role.fields)
              }}
            >
              <Undo2 size={13} /> 撤销
            </Button>
            <Button size="sm" disabled={!dirty} onClick={save}>
              <Save size={13} /> 保存权限
            </Button>
          </>
        }
      />

      <Note label="评审要点" tone="brand">
        角色可继承（当前{inherited ? `继承「${inherited.name}」` : '不继承'}），生效权限为自身 + 继承的并集，共{' '}
        <b>{effective.length}</b> 项。三员角色不得被授予互斥权限，保存时会拦截并记一条「拒绝」审计。
      </Note>

      <div className="grid grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] gap-3 max-[1180px]:grid-cols-1">
        {/* 权限树 */}
        <Card className="min-w-0">
          <CardHeader className="flex-wrap gap-2">
            <div className="flex items-center gap-2">
              <CardTitle>权限树</CardTitle>
              <Badge variant="outline">已选 {perms.length} 项</Badge>
            </div>
            <div className="flex items-center gap-1.5">
              <div className="relative">
                <Search size={12} className="absolute left-2 top-1/2 -translate-y-1/2 text-muted2" />
                <Input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="搜索名称 / 权限码"
                  className="h-7 w-[170px] pl-7 text-[12px]"
                />
              </div>
              <Button
                size="xs"
                variant="ghost"
                onClick={() => {
                  if (allExpanded) setExpanded(['authz'])
                  else
                    setExpanded(
                      PERM_TREE.flatMap((n) => [n.id, ...(n.children ?? []).map((c) => c.id)]),
                    )
                }}
              >
                {allExpanded ? <Shrink size={12} /> : <Expand size={12} />}
                {allExpanded ? '收起' : '展开'}
              </Button>
            </div>
          </CardHeader>

          <div className="max-h-[560px] overflow-y-auto p-2 scroll-thin">
            {tree.length === 0 && <div className="py-10 text-center text-[12px] text-muted">没有匹配的权限点</div>}
            {tree.map((n) => (
              <TreeRow
                key={n.id}
                node={n}
                depth={0}
                perms={perms}
                fields={fields}
                expanded={expanded}
                forceOpen={!!query}
                onToggle={togglePerm}
                onExpand={(nodeId) =>
                  setExpanded((prev) =>
                    prev.includes(nodeId) ? prev.filter((x) => x !== nodeId) : [...prev, nodeId],
                  )
                }
              />
            ))}
          </div>

          <div className="flex items-center justify-between border-t border-line px-3 py-2 text-[11px] text-muted">
            <span>半选表示子节点部分授权；勾选父节点等于勾选全部子节点。</span>
            <Button
              size="xs"
              variant="ghost"
              onClick={() => setPerms(PERM_TREE.flatMap(descendantsOf))}
            >
              全选当前层
            </Button>
          </div>
        </Card>

        <div className="space-y-3">
          {/* 数据范围 */}
          <Card>
            <CardHeader>
              <CardTitle>数据范围（5 种）</CardTitle>
              <Badge variant="outline">AUTHZ-02</Badge>
            </CardHeader>
            <CardContent className="space-y-1.5 p-3">
              {DATA_SCOPES.map((s) => (
                <button
                  key={s.value}
                  onClick={() => setScope(s.value)}
                  className={cn(
                    'flex w-full items-start gap-2 rounded-[7px] border px-2.5 py-2 text-left transition-colors',
                    scope === s.value ? 'border-brand bg-brandweak/40' : 'border-line hover:bg-surface2/60',
                  )}
                >
                  <span
                    className={cn(
                      'mt-[3px] grid size-3.5 shrink-0 place-items-center rounded-full border',
                      scope === s.value ? 'border-brand' : 'border-line2',
                    )}
                  >
                    {scope === s.value && <span className="size-1.5 rounded-full bg-brand" />}
                  </span>
                  <span className="min-w-0">
                    <span className={cn('text-[12.5px]', scope === s.value ? 'font-medium text-brand' : 'text-ink')}>
                      {s.label}
                    </span>
                    <span className="mt-0.5 block text-[11px] leading-4 text-muted">{s.desc}</span>
                  </span>
                </button>
              ))}
              {scope === 'custom' && (
                <div className="mt-2 rounded-[7px] border border-dashed border-line2 p-2">
                  <div className="mb-1 text-[11px] text-muted">选择部门（并集）</div>
                  <div className="grid grid-cols-2 gap-1">
                    {ORGS.filter((o) => o.depth > 0).map((o) => (
                      <label key={o.id} className="flex items-center gap-1.5 text-[11.5px] text-ink2">
                        <Checkbox
                          checked={customOrgs.includes(o.id)}
                          onCheckedChange={(v) =>
                            setCustomOrgs((prev) => (v ? [...prev, o.id] : prev.filter((x) => x !== o.id)))
                          }
                        />
                        {o.name}
                      </label>
                    ))}
                  </div>
                </div>
              )}
              <div className="pt-1 text-[10.5px] leading-4 text-muted2">
                拼接受后端控制，前端只呈现；越权查询返回空集且分页总数同步过滤。
              </div>
            </CardContent>
          </Card>

          {/* 字段级权限 */}
          <Card>
            <CardHeader>
              <CardTitle>字段级权限（P1）</CardTitle>
              <Badge variant="outline">AUTHZ-03 / DATA-04</Badge>
            </CardHeader>
            <CardContent className="p-3">
              <div className="space-y-2">
                {FIELD_DEFS.map((f) => (
                  <div key={f.key} className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-[12px] text-ink">
                      {f.label}
                      <Badge variant={f.sensitivity === '高' ? 'danger' : f.sensitivity === '中' ? 'warn' : 'outline'}>
                        {f.sensitivity}
                      </Badge>
                    </span>
                    <Segmented
                      size="sm"
                      value={fields[f.key] ?? 'hidden'}
                      onChange={(v) => setFieldScope(f.key, v as FieldScope)}
                      options={[
                        { value: 'visible', label: '可见' },
                        { value: 'masked', label: '脱敏' },
                        { value: 'hidden', label: '隐藏' },
                      ]}
                    />
                  </div>
                ))}
              </div>
              <div className="mt-2 text-[10.5px] leading-4 text-muted2">
                字段策略与用户管理的手机号等列联动；导出含敏感字段时必须走审批。
              </div>
            </CardContent>
          </Card>

          {/* 生效点 */}
          <Card>
            <CardHeader>
              <CardTitle>权限生效点</CardTitle>
              <Badge variant="outline">AUTHZ-01 验收</Badge>
            </CardHeader>
            <div>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>位置</TableHead>
                    <TableHead>前端</TableHead>
                    <TableHead>后端</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {[
                    { p: '菜单可见性', f: '不渲染无权限菜单', b: '接口返回菜单树时过滤' },
                    { p: '路由守卫', f: '无权限 → 403 状态页', b: '每次请求校验权限码' },
                    { p: '按钮', f: '隐藏 / 禁用', b: '动作接口二次鉴权' },
                    { p: '接口', f: '不依赖前端隐藏', b: '强制校验，越权返回 403' },
                  ].map((r) => (
                    <TableRow key={r.p}>
                      <TableCell className="text-ink2">{r.p}</TableCell>
                      <TableCell className="text-muted">{r.f}</TableCell>
                      <TableCell className="text-muted">{r.b}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            <div className="flex items-center justify-between border-t border-line px-3 py-2">
              <span className="flex items-center gap-1 text-[11px] text-muted">
                <ShieldCheck size={12} className="text-[color:var(--ok)]" />
                绕过前端直接调接口必须返回 403
              </span>
              <Button size="xs" variant="outline" onClick={() => setBreach(true)}>
                <Terminal size={12} /> 模拟越权调用
              </Button>
            </div>
          </Card>
        </div>
      </div>

      <Dialog open={breach} onOpenChange={setBreach}>
        <DialogContent className="sm:max-w-[520px]">
          <DialogHeader>
            <DialogTitle>越权调用演练</DialogTitle>
            <DialogDescription>不经过前端按钮隐藏，直接请求接口；服务端强制鉴权。</DialogDescription>
          </DialogHeader>
          <div className="px-4 py-3">
            <pre className="overflow-x-auto rounded-[8px] bg-[color:var(--ink)] p-3 font-mono text-[11.5px] leading-5 text-[color:var(--surface)]">
{`GET /api/user/list?org=all HTTP/1.1
Authorization: Bearer ···
X-Perm-Code: ${perms.includes('sys:user:view') ? 'sys:user:view' : '（未授权）'}

HTTP/1.1 403 Forbidden
{
  "code": "AUTHZ_DENIED",
  "required": "sys:user:view",
  "dataScope": "${scopeLabel(scope)}",
  "traceId": "TRC-7c31e0a9"
}`}
            </pre>
            <div className="mt-2 flex items-start gap-1.5 text-[11.5px] leading-5 text-warn">
              <AlertTriangle size={13} className="mt-0.5 shrink-0" />
              服务端返回 403，前端隐藏按钮只是体验优化，不作为安全边界。
            </div>
          </div>
          <DialogFooter>
            <Button size="sm" variant="outline" onClick={() => setBreach(false)}>
              关闭
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}

function TreeRow({
  node,
  depth,
  perms,
  fields,
  expanded,
  forceOpen,
  onToggle,
  onExpand,
}: {
  node: PermNode
  depth: number
  perms: string[]
  fields: Record<string, FieldScope>
  expanded: string[]
  forceOpen: boolean
  onToggle: (n: PermNode) => void
  onExpand: (id: string) => void
}) {
  const isFieldGroup = node.id === 'sys:user:field'
  const isField = node.type === 'field'
  const fieldKey = isField ? FIELD_DEFS.find((f) => f.code === node.id)?.key : undefined
  const fieldVisible = FIELD_DEFS.filter((f) => (fields[f.key] ?? 'hidden') !== 'hidden').length
  const leaves = descendantsOf(node).filter((id) => !id.startsWith('f:user:'))
  const total = isFieldGroup ? FIELD_DEFS.length : isField ? 1 : leaves.length
  const hit = isField
    ? (fields[fieldKey ?? ''] ?? 'hidden') !== 'hidden'
      ? 1
      : 0
    : isFieldGroup
      ? fieldVisible
      : leaves.filter((l) => perms.includes(l)).length
  const checked: boolean | 'indeterminate' = hit === 0 ? false : hit === total ? true : 'indeterminate'
  const hasChildren = !!node.children?.length
  const open = forceOpen || expanded.includes(node.id)
  const fieldScope = isField ? fields[fieldKey ?? ''] : undefined

  return (
    <div>
      <div
        className={cn(
          'group flex h-[30px] items-center gap-1.5 rounded-[6px] pr-2 hover:bg-surface2/70',
          depth === 0 && 'mt-1 bg-surface2/40',
        )}
        style={{ paddingLeft: 4 + depth * 16 }}
      >
        {hasChildren ? (
          <button
            onClick={() => onExpand(node.id)}
            className="grid size-4 shrink-0 place-items-center text-muted2 hover:text-ink"
            aria-label={open ? '收起' : '展开'}
          >
            {open ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
          </button>
        ) : (
          <span className="w-4 shrink-0" />
        )}
        <Checkbox
          checked={checked}
          onCheckedChange={() => onToggle(node)}
          aria-label={node.name}
        />
        <span className={cn('min-w-0 truncate text-[12px]', depth === 0 ? 'font-medium text-ink' : 'text-ink2')}>
          {node.name}
        </span>
        <Badge variant={TYPE_TONE[node.type]}>{TYPE_LABEL[node.type]}</Badge>
        {fieldScope && (
          <Badge variant={fieldScope === 'visible' ? 'ok' : fieldScope === 'masked' ? 'warn' : 'secondary'}>
            {fieldScope === 'visible' ? '可见' : fieldScope === 'masked' ? '脱敏' : '隐藏'}
          </Badge>
        )}
        <span className="min-w-0 flex-1 truncate text-right font-mono text-[10px] text-muted2">{node.code}</span>
        {hasChildren && (
          <span className="w-8 text-right text-[10px] text-muted2">
            {hit}/{total}
          </span>
        )}
      </div>

      {hasChildren && (
        <AnimatePresence initial={false}>
          {open && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
              style={{ overflow: 'hidden' }}
            >
              {node.children!.map((c) => (
                <TreeRow
                  key={c.id}
                  node={c}
                  depth={depth + 1}
                  perms={perms}
                  fields={fields}
                  expanded={expanded}
                  forceOpen={forceOpen}
                  onToggle={onToggle}
                  onExpand={onExpand}
                />
              ))}
            </motion.div>
          )}
        </AnimatePresence>
      )}
    </div>
  )
}
