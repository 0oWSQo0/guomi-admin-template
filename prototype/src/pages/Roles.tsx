import { useMemo, useState } from 'react'
import { Copy, Plus, Search, ShieldCheck, Trash2, Users2 } from 'lucide-react'
import { PageHeader, Note } from '../components/PageHeader'
import {
  Badge,
  Button,
  Card,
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
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  StatusDot,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Textarea,
} from '../components/ui'
import { useToast } from '../components/toast'
import { cn } from '../lib/utils'
import { DATA_SCOPES, scopeLabel, type DataScope, type Role } from '../lib/rbac'
import { recordAudit, rolesStore, useRoles } from '../lib/adminStore'

export function RolesPage({ go }: { go: (p: string) => void }) {
  const roles = useRoles()
  const toast = useToast()
  const [keyword, setKeyword] = useState('')
  const [createOpen, setCreateOpen] = useState(false)
  const [deleting, setDeleting] = useState<Role | null>(null)
  const [draft, setDraft] = useState({ name: '', code: '', scope: 'dept_sub' as DataScope, desc: '', inherits: 'none' })

  const filtered = useMemo(
    () =>
      roles.filter(
        (r) => !keyword.trim() || r.name.includes(keyword) || r.code.includes(keyword),
      ),
    [roles, keyword],
  )

  const create = () => {
    const id = `R-${String(roles.length).padStart(2, '0')}`
    const role: Role = {
      id,
      name: draft.name,
      code: draft.code || `role_${roles.length}`,
      description: draft.desc || '自定义角色（R2 新建）',
      scope: draft.scope,
      inherits: draft.inherits === 'none' ? null : draft.inherits,
      members: 0,
      perms: ['ui:wb:view'],
      fields: { name: 'visible', phone: 'masked', email: 'masked', idcard: 'hidden', salary: 'hidden', lastIp: 'masked' },
      updatedAt: '刚刚',
    }
    rolesStore.set((prev) => [...prev, role])
    recordAudit({
      action: '新增角色',
      type: '授权',
      target: `角色：${role.name}`,
      risk: '高',
      detail: {
        before: { 存在: '否' },
        after: { 角色编码: role.code, 数据范围: scopeLabel(role.scope), 继承: role.inherits ?? '无' },
        steps: [
          { at: '提交', text: '创建角色（默认仅工作台权限）', ok: true },
          { at: '落链', text: '写入审计', ok: true },
        ],
      },
    })
    setCreateOpen(false)
    setDraft({ name: '', code: '', scope: 'dept_sub', desc: '', inherits: 'none' })
    toast('角色已创建，请继续配置权限')
    go(`/roles/${id}`)
  }

  const remove = () => {
    if (!deleting) return
    rolesStore.set((prev) => prev.filter((r) => r.id !== deleting.id))
    recordAudit({
      action: '删除角色',
      type: '授权',
      target: `角色：${deleting.name}`,
      risk: '高',
      detail: {
        before: { 角色: deleting.name, 成员数: String(deleting.members), 权限数: String(deleting.perms.length) },
        after: { 角色: '已删除', 成员数: '0' },
        steps: [
          { at: '提交', text: '二次确认（提示影响面）', ok: true },
          { at: '校验', text: '内置角色不可删除 / 三员角色需先解除', ok: true },
          { at: '落链', text: '写入审计', ok: true },
        ],
      },
    })
    toast('角色已删除，影响面已记入审计')
    setDeleting(null)
  }

  return (
    <>
      <PageHeader
        title="角色管理"
        desc="AUTHZ-01 · PN-AUTHZ-01。角色可继承；角色 → 菜单 / 按钮 / 接口三级权限点；数据范围 5 种。三员角色带互斥约束，配置在三员分立页校验。"
        badge={
          <div className="flex items-center gap-1.5">
            <Badge variant="outline">PN-AUTHZ-01</Badge>
            <Badge variant="brand">R2</Badge>
          </div>
        }
        actions={
          <Button size="sm" onClick={() => setCreateOpen(true)}>
            <Plus size={13} /> 新建角色
          </Button>
        }
      />

      <Note label="三级 RBAC" tone="brand">
        权限点分「菜单 / 按钮 / 接口」三级，叶子节点可勾选，父节点半选表示部分授权；字段级权限作为「字段」节点挂在用户管理下（P1）。
        权限保存后写审计，当前会话菜单刷新、其他会话下次请求生效（T-04）。
      </Note>

      <Card>
        <CardHeader className="flex-wrap gap-2">
          <CardTitle>角色列表</CardTitle>
          <div className="flex items-center gap-2">
            <div className="relative">
              <Search size={13} className="absolute left-2 top-1/2 -translate-y-1/2 text-muted2" />
              <Input
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder="角色名 / 编码"
                className="h-7 w-[190px] pl-7 text-[12px]"
              />
            </div>
            <Badge variant="outline">共 {filtered.length} 个</Badge>
          </div>
        </CardHeader>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>角色名称</TableHead>
              <TableHead>编码</TableHead>
              <TableHead>类型</TableHead>
              <TableHead>数据范围</TableHead>
              <TableHead>成员</TableHead>
              <TableHead>继承</TableHead>
              <TableHead>权限数</TableHead>
              <TableHead>更新时间</TableHead>
              <TableHead className="text-right">操作</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.map((r) => (
              <TableRow key={r.id} className="cursor-pointer" onClick={() => go(`/roles/${r.id}`)}>
                <TableCell>
                  <span className="flex items-center gap-1.5 font-medium text-ink">
                    {r.name}
                    {r.trio && <Badge variant="warn">三员</Badge>}
                  </span>
                </TableCell>
                <TableCell className="font-mono text-[11.5px] text-muted">{r.code}</TableCell>
                <TableCell>
                  <Badge variant={r.builtin ? 'secondary' : 'outline'}>{r.builtin ? '内置' : '自定义'}</Badge>
                </TableCell>
                <TableCell>
                  <span className="flex items-center gap-1.5 text-ink2">
                    <StatusDot tone={r.scope === 'all' ? 'warn' : 'neutral'} />
                    {scopeLabel(r.scope)}
                  </span>
                </TableCell>
                <TableCell className="text-muted">
                  <span className="flex items-center gap-1">
                    <Users2 size={12} /> {r.members}
                  </span>
                </TableCell>
                <TableCell className="text-muted">
                  {r.inherits ? roles.find((x) => x.id === r.inherits)?.name ?? r.inherits : '—'}
                </TableCell>
                <TableCell className="text-muted">{r.perms.length} 项</TableCell>
                <TableCell className="text-muted">{r.updatedAt}</TableCell>
                <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                  <div className="flex items-center justify-end gap-1">
                    <Button size="xs" variant="ghost" onClick={() => go(`/roles/${r.id}`)}>
                      <ShieldCheck size={12} /> 配置权限
                    </Button>
                    <Button
                      size="xs"
                      variant="ghost"
                      onClick={() => {
                        const id = `R-${String(roles.length).padStart(2, '0')}-C`
                        const clone: Role = {
                          ...r,
                          id,
                          name: `${r.name}（副本）`,
                          code: `${r.code}_copy`,
                          builtin: false,
                          trio: undefined,
                          members: 0,
                          updatedAt: '刚刚',
                        }
                        rolesStore.set((prev) => [...prev, clone])
                        recordAudit({
                          action: '复制角色',
                          type: '授权',
                          target: `角色：${clone.name}`,
                          risk: '高',
                          detail: {
                            before: { 存在: '否' },
                            after: { 来源: r.name, 权限数: `${r.perms.length} 项` },
                          },
                        })
                        toast('已复制角色（含权限与数据范围）')
                      }}
                    >
                      <Copy size={12} />
                    </Button>
                    <Button
                      size="xs"
                      variant="ghost"
                      className="text-danger hover:bg-dangerweak"
                      disabled={r.builtin}
                      onClick={() => setDeleting(r)}
                    >
                      <Trash2 size={12} />
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>

      {/* 新建角色 */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-[480px]">
          <DialogHeader>
            <DialogTitle>新建角色</DialogTitle>
            <DialogDescription>创建后进入权限配置；三员角色仅允许在「三员分立」中指派。</DialogDescription>
          </DialogHeader>
          <div className="space-y-3 px-4 py-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-[12px] text-muted">角色名称</Label>
                <Input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="如 数据审核员" />
              </div>
              <div className="space-y-1">
                <Label className="text-[12px] text-muted">角色编码</Label>
                <Input
                  value={draft.code}
                  onChange={(e) => setDraft({ ...draft, code: e.target.value })}
                  placeholder="data_reviewer"
                  className="font-mono"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-[12px] text-muted">数据范围</Label>
                <Select value={draft.scope} onValueChange={(v) => setDraft({ ...draft, scope: v as DataScope })}>
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {DATA_SCOPES.map((s) => (
                      <SelectItem key={s.value} value={s.value}>
                        {s.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-[12px] text-muted">继承角色</Label>
                <Select value={draft.inherits} onValueChange={(v) => setDraft({ ...draft, inherits: v })}>
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">不继承</SelectItem>
                    {roles.map((r) => (
                      <SelectItem key={r.id} value={r.id}>
                        {r.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1">
              <Label className="text-[12px] text-muted">描述</Label>
              <Textarea value={draft.desc} onChange={(e) => setDraft({ ...draft, desc: e.target.value })} />
            </div>
          </div>
          <DialogFooter>
            <Button size="sm" variant="outline" onClick={() => setCreateOpen(false)}>
              取消
            </Button>
            <Button size="sm" disabled={!draft.name.trim()} onClick={create}>
              创建并配置
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 删除角色 */}
      <Dialog open={!!deleting} onOpenChange={(v) => !v && setDeleting(null)}>
        <DialogContent className="sm:max-w-[440px]">
          <DialogHeader>
            <DialogTitle>删除角色 · {deleting?.name}</DialogTitle>
            <DialogDescription>删除后该角色的授权立即失效；成员需要重新分配角色。</DialogDescription>
          </DialogHeader>
          <div className={cn('mx-4 my-3 rounded-[8px] border p-2.5 text-[12px]', deleting && deleting.members > 0 ? 'border-[color:var(--warn)] bg-warnweak/60 text-warn' : 'border-line bg-surface2 text-muted')}>
            影响面：该角色下有 <b>{deleting?.members}</b> 个用户；删除后这些用户将失去对应权限。
          </div>
          <div className="mx-4 mb-2 flex items-start gap-1.5 text-[11.5px] leading-5 text-muted">
            <Checkbox defaultChecked disabled className="mt-[2px]" />
            内置角色不可删除；三员角色需先解除三员指派。
          </div>
          <DialogFooter>
            <Button size="sm" variant="outline" onClick={() => setDeleting(null)}>
              取消
            </Button>
            <Button size="sm" variant="destructive" onClick={remove}>
              确认删除
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
