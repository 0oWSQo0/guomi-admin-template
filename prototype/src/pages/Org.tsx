import { useMemo, useState } from 'react'
import { Building2, ChevronDown, History, Plus, Users2 } from 'lucide-react'
import { PageHeader, Note } from '../components/PageHeader'
import {
  Badge,
  Button,
  Card,
  CardHeader,
  CardTitle,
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
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '../components/ui'
import { useToast } from '../components/toast'
import { cn } from '../lib/utils'
import { ORGS, ORG_DESCENDANTS, USERS_SEED, orgPath } from '../lib/mock'
import { recordAudit, useAuditEvents } from '../lib/adminStore'

type LocalOrg = { id: string; name: string; parent: string; leader: string; depth: number }

const POSITIONS = [
  { name: '部门负责人', code: 'POS-LEAD', count: 6, active: 6, scope: '全部部门' },
  { name: '高级工程师', code: 'POS-SE', count: 24, active: 21, scope: '技术中心' },
  { name: '工程师', code: 'POS-JE', count: 38, active: 35, scope: '技术中心 / 密码研发部' },
  { name: '安全运营', code: 'POS-SECOPS', count: 18, active: 16, scope: '安全运营部' },
  { name: '审计专员', code: 'POS-AUDIT', count: 4, active: 4, scope: '安全运营部' },
  { name: '行政专员', code: 'POS-ADMIN', count: 9, active: 8, scope: '综合管理部' },
]

export function OrgPage() {
  const toast = useToast()
  const events = useAuditEvents()
  const [active, setActive] = useState('hq')
  const [extra, setExtra] = useState<LocalOrg[]>([])
  const [createOpen, setCreateOpen] = useState(false)
  const [draft, setDraft] = useState({ name: '', code: '', parent: 'tech', leader: '' })

  const all = useMemo(
    () => [
      ...ORGS.map((o) => ({ id: o.id, name: o.name, parent: o.parent ?? '', leader: o.leader, depth: o.depth })),
      ...extra,
    ],
    [extra],
  )

  const current = all.find((o) => o.id === active) ?? all[0]
  const orgEvents = events.filter((e) => e.target.includes('组织') || e.target.includes('部门'))

  return (
    <>
      <PageHeader
        title="组织架构"
        desc="SYS-01 · PN-SYS-01。多级部门 + 岗位 + 负责人 + 变更历史（单租户）。组织变更属配置类操作，必须记审计并保留前后值。"
        badge={
          <div className="flex items-center gap-1.5">
            <Badge variant="outline">PN-SYS-01</Badge>
            <Badge variant="brand">R2</Badge>
          </div>
        }
        actions={
          <Button size="sm" onClick={() => setCreateOpen(true)}>
            <Plus size={13} /> 新增部门
          </Button>
        }
      />

      <Note label="变更留痕" tone="brand">
        部门调整会影响用户归属与数据范围（本部门 / 本部门及下级），因此每次新增、移动、改名都要写审计；
        用户归属同步在 R4 的组织完整版提供批量调整。
      </Note>

      <div className="grid grid-cols-[260px_minmax(0,1fr)] gap-3 max-[1080px]:grid-cols-1">
        <Card className="overflow-hidden">
          <CardHeader className="py-2.5">
            <CardTitle className="text-[12.5px]">部门树</CardTitle>
            <Badge variant="outline">{all.length} 个</Badge>
          </CardHeader>
          <div className="p-1.5">
            {all.map((o) => {
              const count = USERS_SEED.filter((u) =>
                o.id === 'hq' ? true : (ORG_DESCENDANTS[o.id] ?? [o.id]).includes(u.org),
              ).length
              const hasChild = all.some((x) => x.parent === o.id)
              return (
                <button
                  key={o.id}
                  onClick={() => setActive(o.id)}
                  className={cn(
                    'flex h-8 w-full items-center gap-1 rounded-[6px] pr-1.5 text-[12px] transition-colors',
                    active === o.id ? 'bg-brandweak font-medium text-brand' : 'text-ink2 hover:bg-surface2',
                  )}
                  style={{ paddingLeft: 4 + o.depth * 14 }}
                >
                  {hasChild ? <ChevronDown size={11} className="text-muted2" /> : <span className="w-[11px]" />}
                  <Building2 size={12} className="text-muted2" />
                  <span className="min-w-0 flex-1 truncate text-left">{o.name}</span>
                  <span className="text-[10.5px] text-muted2">{count}</span>
                </button>
              )
            })}
          </div>
          <div className="border-t border-line px-3 py-2 text-[11px] text-muted">
            单租户：权限树顶层不出现「租户」节点。
          </div>
        </Card>

        <div className="min-w-0 space-y-3">
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <CardTitle>{current?.name}</CardTitle>
                <Badge variant="outline">负责人 {current?.leader}</Badge>
              </div>
              <span className="text-[11.5px] text-muted">{current ? orgPath(current.id) : ''}</span>
            </CardHeader>
            <div className="grid grid-cols-4 gap-3 p-3 max-[900px]:grid-cols-2">
              {[
                { l: '部门编码', v: ORGS.find((o) => o.id === current?.id)?.code ?? `NEW-${current?.id}` },
                {
                  l: '在岗人数',
                  v: String(
                    USERS_SEED.filter((u) =>
                      current?.id === 'hq' ? true : (ORG_DESCENDANTS[current?.id ?? ''] ?? [current?.id ?? '']).includes(u.org),
                    ).length,
                  ),
                },
                { l: '下级部门', v: String(all.filter((o) => o.parent === current?.id).length) },
                { l: '岗位数', v: String(POSITIONS.length) },
              ].map((s) => (
                <div key={s.l} className="rounded-[8px] border border-line bg-surface2/40 px-2.5 py-2">
                  <div className="text-[10.5px] text-muted2">{s.l}</div>
                  <div className="mt-0.5 truncate text-[13px] font-medium text-ink">{s.v}</div>
                </div>
              ))}
            </div>
          </Card>

          <Card className="min-w-0">
            <Tabs defaultValue="positions">
              <CardHeader className="py-0">
                <TabsList>
                  <TabsTrigger value="positions">
                    <Users2 size={12} /> 岗位
                  </TabsTrigger>
                  <TabsTrigger value="history">
                    <History size={12} /> 变更历史
                  </TabsTrigger>
                </TabsList>
                <Badge variant="outline">SYS-01</Badge>
              </CardHeader>
              <TabsContent value="positions" className="mt-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>岗位</TableHead>
                      <TableHead>编码</TableHead>
                      <TableHead>适用部门</TableHead>
                      <TableHead>编制</TableHead>
                      <TableHead>在岗</TableHead>
                      <TableHead>状态</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {POSITIONS.map((p) => (
                      <TableRow key={p.code}>
                        <TableCell className="text-ink2">{p.name}</TableCell>
                        <TableCell className="font-mono text-[11px] text-muted">{p.code}</TableCell>
                        <TableCell className="text-muted">{p.scope}</TableCell>
                        <TableCell className="text-muted">{p.count}</TableCell>
                        <TableCell className="text-muted">{p.active}</TableCell>
                        <TableCell>
                          <span className="flex items-center gap-1.5 text-[12px]">
                            <StatusDot tone={p.active === p.count ? 'ok' : 'warn'} />
                            {p.active === p.count ? '满编' : '缺编'}
                          </span>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TabsContent>
              <TabsContent value="history" className="mt-0">
                {orgEvents.length === 0 ? (
                  <div className="py-10 text-center text-[12px] text-muted">暂无组织变更记录</div>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>时间</TableHead>
                        <TableHead>操作人</TableHead>
                        <TableHead>客体</TableHead>
                        <TableHead>变更</TableHead>
                        <TableHead>结果</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {orgEvents.map((e) => (
                        <TableRow key={e.id}>
                          <TableCell className="text-muted">{e.time}</TableCell>
                          <TableCell className="text-ink2">
                            {e.actor} <span className="text-muted2">{e.actorRole}</span>
                          </TableCell>
                          <TableCell className="text-muted">{e.target}</TableCell>
                          <TableCell>
                            <span className="text-[12px] text-ink2">{e.action}</span>
                            {e.detail?.before && e.detail?.after && (
                              <div className="mt-0.5 font-mono text-[10.5px] text-muted2">
                                {Object.entries(e.detail.before)
                                  .slice(0, 2)
                                  .map(([k, v]) => `${k}:${v}`)
                                  .join(' · ')}
                                {' → '}
                                {Object.entries(e.detail.after)
                                  .slice(0, 2)
                                  .map(([k, v]) => `${k}:${v}`)
                                  .join(' · ')}
                              </div>
                            )}
                          </TableCell>
                          <TableCell>
                            <Badge variant={e.result === '成功' ? 'ok' : e.result === '拒绝' ? 'danger' : 'warn'}>
                              {e.result}
                            </Badge>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
                <div className="border-t border-line px-3 py-2 text-[11px] text-muted">
                  变更历史只读，与审计日志同源（AUDIT-01）；不提供删除入口。
                </div>
              </TabsContent>
            </Tabs>
          </Card>
        </div>
      </div>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-[460px]">
          <DialogHeader>
            <DialogTitle>新增部门</DialogTitle>
            <DialogDescription>部门层级影响数据范围「本部门及下级」，请确认上级部门。</DialogDescription>
          </DialogHeader>
          <div className="space-y-3 px-4 py-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-[12px] text-muted">部门名称</Label>
                <Input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
              </div>
              <div className="space-y-1">
                <Label className="text-[12px] text-muted">部门编码</Label>
                <Input
                  value={draft.code}
                  onChange={(e) => setDraft({ ...draft, code: e.target.value })}
                  className="font-mono"
                  placeholder="HQ-TECH-XXX"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-[12px] text-muted">上级部门</Label>
                <Select value={draft.parent} onValueChange={(v) => setDraft({ ...draft, parent: v })}>
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {ORGS.map((o) => (
                      <SelectItem key={o.id} value={o.id}>
                        {o.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-[12px] text-muted">负责人</Label>
                <Input value={draft.leader} onChange={(e) => setDraft({ ...draft, leader: e.target.value })} />
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button size="sm" variant="outline" onClick={() => setCreateOpen(false)}>
              取消
            </Button>
            <Button
              size="sm"
              disabled={!draft.name.trim()}
              onClick={() => {
                const parent = all.find((o) => o.id === draft.parent)
                const id = `dept-${Date.now().toString().slice(-4)}`
                setExtra((prev) => [
                  ...prev,
                  { id, name: draft.name, parent: draft.parent, leader: draft.leader || '—', depth: (parent?.depth ?? 0) + 1 },
                ])
                recordAudit({
                  action: '新增部门',
                  type: '配置',
                  target: `组织：${parent?.name ?? draft.parent}`,
                  risk: '中',
                  detail: {
                    before: { 子部门数: String(all.filter((o) => o.parent === draft.parent).length) },
                    after: {
                      子部门数: String(all.filter((o) => o.parent === draft.parent).length + 1),
                      新增: `${draft.name}${draft.code ? `（${draft.code}）` : ''}`,
                    },
                  },
                })
                toast('部门已创建，变更已记入审计')
                setDraft({ name: '', code: '', parent: 'tech', leader: '' })
                setCreateOpen(false)
              }}
            >
              创建部门
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
