import { useMemo, useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  KeyRound,
  Shield,
  ShieldAlert,
  ShieldCheck,
  UserCog,
  XCircle,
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
  StatusDot,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '../components/ui'
import { useToast } from '../components/toast'
import { cn } from '../lib/utils'
import { TRIO_DEFS, detectDutyViolations, detectRoleConflicts } from '../lib/rbac'
import { recordAudit, rolesStore, useRoles, useUsers, usersStore } from '../lib/adminStore'
import { orgPath } from '../lib/mock'

const TRIO_IDS: string[] = TRIO_DEFS.map((t) => t.roleId)

export function SoDPage() {
  const users = useUsers()
  const roles = useRoles()
  const toast = useToast()
  const [resolving, setResolving] = useState<{ userId: string; roleIds: string[] } | null>(null)
  const [removeId, setRemoveId] = useState('')
  const [dualReview, setDualReview] = useState(true)
  const [downgrade, setDowngrade] = useState(false)
  const [dutyOpen, setDutyOpen] = useState(false)

  const trioRoles = TRIO_DEFS.map((t) => ({
    def: t,
    role: roles.find((r) => r.id === t.roleId),
  }))

  const conflicts = useMemo(
    () =>
      users
        .map((u) => ({ user: u, roleIds: u.roleIds.filter((id) => TRIO_IDS.includes(id)) }))
        .filter((x) => x.roleIds.length > 1),
    [users],
  )

  const violations = roles
    .map((r) => ({ role: r, issues: detectDutyViolations(r) }))
    .filter((x) => x.issues.length > 0)

  const superAdmin = users.find((u) => u.roleIds.includes('R-00'))

  const resolve = () => {
    if (!resolving || !removeId) return
    const user = users.find((u) => u.id === resolving.userId)
    if (!user) return
    usersStore.set((prev) =>
      prev.map((u) =>
        u.id === user.id ? { ...u, roleIds: u.roleIds.filter((id) => id !== removeId) } : u,
      ),
    )
    recordAudit({
      action: '解除三员冲突',
      type: '授权',
      target: `用户 ${user.id}`,
      risk: '高',
      detail: {
        before: { 角色: user.roleIds.map((id) => roles.find((r) => r.id === id)?.name ?? id).join('、') },
        after: {
          角色: user.roleIds
            .filter((id) => id !== removeId)
            .map((id) => roles.find((r) => r.id === id)?.name ?? id)
            .join('、'),
        },
        summary: '三员互斥冲突处理：移除冲突角色，保留最小必要职责。',
      },
    })
    toast('冲突已解除，变更已记审计')
    setResolving(null)
    setRemoveId('')
  }

  return (
    <>
      <PageHeader
        title="三员分立"
        desc="AUTHZ-04 · PN-AUTHZ-04。系统管理员 / 安全管理员 / 审计员职责互斥，任一角色无法单独完成「授权 + 审计删除」；关键操作双人复核；初始超级管理员仅用于初始化并强制降权。"
        badge={
          <div className="flex items-center gap-1.5">
            <Badge variant="outline">PN-AUTHZ-04</Badge>
            <Badge variant="danger">P0</Badge>
            <Badge variant="brand">R2</Badge>
          </div>
        }
        actions={
          <Button size="sm" variant="outline" onClick={() => setDutyOpen(true)}>
            <ShieldCheck size={13} /> 职责校验（{conflicts.length + violations.length}）
          </Button>
        }
      />

      <Note label="P0 约束" tone="warn">
        三员角色两两互斥；「授权」与「审计审批」不可同体。下方冲突来自当前用户的实际角色绑定，处理动作会写审计。
      </Note>

      <div className="grid grid-cols-3 gap-3 max-[1180px]:grid-cols-1">
        {trioRoles.map(({ def, role }) => {
          const members = users.filter((u) => u.roleIds.includes(def.roleId))
          return (
            <Card key={def.roleId} className="min-w-0">
              <CardHeader>
                <div className="flex items-center gap-2">
                  <div className="grid size-7 place-items-center rounded-[7px] bg-brandweak text-brand">
                    {def.key === 'sysadmin' ? <UserCog size={14} /> : def.key === 'secadmin' ? <Shield size={14} /> : <KeyRound size={14} />}
                  </div>
                  <div>
                    <CardTitle>{def.name}</CardTitle>
                    <div className="font-mono text-[10.5px] text-muted2">{role?.code}</div>
                  </div>
                </div>
                <Badge variant="warn">{members.length} 人</Badge>
              </CardHeader>
              <CardContent className="space-y-2 p-3">
                <div className="text-[11.5px] leading-5 text-muted">{def.duty}</div>
                <div>
                  <div className="text-[10.5px] text-muted2">允许</div>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {def.holds.map((h) => (
                      <Badge key={h} variant="outline" className="font-mono">
                        {h}
                      </Badge>
                    ))}
                  </div>
                </div>
                <div>
                  <div className="text-[10.5px] text-muted2">禁止（互斥）</div>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {def.denied.map((h) => (
                      <Badge key={h} variant="danger" className="font-mono">
                        {h}
                      </Badge>
                    ))}
                  </div>
                </div>
                <div className="border-t border-line pt-2">
                  <div className="text-[10.5px] text-muted2">当前成员</div>
                  <div className="mt-1 space-y-1">
                    {members.length === 0 && <div className="text-[11.5px] text-muted2">暂无</div>}
                    {members.map((m) => (
                      <div key={m.id} className="flex items-center justify-between text-[11.5px]">
                        <span className="text-ink2">
                          {m.name} <span className="text-muted2">{m.account}</span>
                        </span>
                        <span className="text-muted2">{m.status}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </CardContent>
            </Card>
          )
        })}
      </div>

      <div className="mt-3 grid grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] gap-3 max-[1180px]:grid-cols-1">
        <Card>
          <CardHeader>
            <CardTitle>冲突检测</CardTitle>
            <Badge variant={conflicts.length > 0 ? 'danger' : 'ok'}>{conflicts.length} 个冲突</Badge>
          </CardHeader>
          <div className="p-3">
            {conflicts.length === 0 ? (
              <div className="flex items-center gap-2 rounded-[8px] border border-line bg-okweak/50 px-3 py-2 text-[12px] text-ok">
                <CheckCircle2 size={14} /> 当前无三员互斥冲突
              </div>
            ) : (
              <div className="space-y-2">
                {conflicts.map(({ user, roleIds }) => (
                  <div
                    key={user.id}
                    className="flex items-start justify-between gap-3 rounded-[8px] border border-[color:var(--danger)] bg-dangerweak/40 px-3 py-2"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-[12.5px] text-ink">
                        <ShieldAlert size={13} className="text-danger" />
                        {user.name}
                        <span className="text-muted2">{user.account}</span>
                      </div>
                      <div className="mt-0.5 text-[11.5px] leading-5 text-danger">
                        {detectRoleConflicts(roleIds)[0]}
                      </div>
                      <div className="mt-0.5 text-[11px] text-muted">
                        角色：{roleIds.map((id) => roles.find((r) => r.id === id)?.name).join(' + ')} · {orgPath(user.org)}
                      </div>
                    </div>
                    <Button
                      size="xs"
                      variant="outline"
                      onClick={() => {
                        setResolving({ userId: user.id, roleIds })
                        setRemoveId('')
                      }}
                    >
                      处理
                    </Button>
                  </div>
                ))}
              </div>
            )}

            <div className="mt-3 overflow-hidden rounded-[8px] border border-line">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>互斥矩阵</TableHead>
                    <TableHead>系统管理员</TableHead>
                    <TableHead>安全管理员</TableHead>
                    <TableHead>审计员</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {TRIO_DEFS.map((row) => (
                    <TableRow key={row.roleId}>
                      <TableCell className="text-ink2">{row.name}</TableCell>
                      {TRIO_DEFS.map((col) => (
                        <TableCell key={col.roleId}>
                          {row.roleId === col.roleId ? (
                            <span className="text-muted2">—</span>
                          ) : (
                            <span className="flex items-center gap-1 text-danger">
                              <XCircle size={12} /> 互斥
                            </span>
                          )}
                        </TableCell>
                      ))}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </div>
        </Card>

        <div className="space-y-3">
          <Card>
            <CardHeader>
              <CardTitle>双人复核</CardTitle>
              <Badge variant="outline">关键操作</Badge>
            </CardHeader>
            <CardContent className="space-y-2 p-3">
              <label className="flex items-center justify-between text-[12.5px] text-ink">
                开启关键操作双人复核
                <Switch
                  checked={dualReview}
                  onCheckedChange={(v) => {
                    setDualReview(v)
                    recordAudit({
                      action: v ? '开启双人复核' : '关闭双人复核',
                      type: '配置',
                      target: '三员分立 / 双人复核',
                      risk: '高',
                      detail: {
                        before: { 双人复核: v ? '关闭' : '开启' },
                        after: { 双人复核: v ? '开启' : '关闭' },
                      },
                    })
                    toast(v ? '已开启双人复核' : '已关闭双人复核（需安全管理员确认）')
                  }}
                />
              </label>
              {[
                { l: '权限变更（授权）', r: '申请人 + 安全管理员复核' },
                { l: '敏感导出', r: '申请人 + 审计员 / 安全管理员' },
                { l: '审计明文查看', r: '口令二次授权 + 事由' },
                { l: '审计归档 / 删除策略', r: '审计员 + 安全管理员' },
              ].map((x) => (
                <div key={x.l} className="flex items-center justify-between border-b border-line py-1.5 last:border-0">
                  <span className="text-[12px] text-ink2">{x.l}</span>
                  <span className="text-[11px] text-muted">{x.r}</span>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>初始超级管理员</CardTitle>
              <Badge variant={superAdmin ? 'warn' : 'ok'}>{superAdmin ? '待降权' : '已降权'}</Badge>
            </CardHeader>
            <CardContent className="space-y-2 p-3">
              <div className="text-[11.5px] leading-5 text-muted">
                仅用于初始化；初始化完成后强制降权为「系统管理员」，不再保留全量权限。
              </div>
              {superAdmin ? (
                <div className="flex items-center justify-between rounded-[8px] border border-line bg-surface2/60 px-2.5 py-2">
                  <span className="text-[12px] text-ink">
                    {superAdmin.name} <span className="text-muted2">{superAdmin.account}</span>
                  </span>
                  <Button size="xs" variant="outline" onClick={() => setDowngrade(true)}>
                    执行降权
                  </Button>
                </div>
              ) : (
                <div className="flex items-center gap-1.5 text-[12px] text-ok">
                  <CheckCircle2 size={13} /> 已完成降权
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>职责越权检查</CardTitle>
              <Badge variant={violations.length > 0 ? 'danger' : 'ok'}>{violations.length} 项</Badge>
            </CardHeader>
            <div className="space-y-1.5 p-3">
              {violations.length === 0 ? (
                <div className="flex items-center gap-1.5 text-[12px] text-ok">
                  <CheckCircle2 size={13} /> 三员角色未持有互斥权限
                </div>
              ) : (
                violations.map((v) => (
                  <div key={v.role.id} className="flex items-start gap-1.5 text-[11.5px] text-danger">
                    <AlertTriangle size={12} className="mt-0.5 shrink-0" />
                    {v.role.name}：{v.issues.join('；')}
                  </div>
                ))
              )}
            </div>
          </Card>
        </div>
      </div>

      {/* 冲突处理 */}
      <Dialog open={!!resolving} onOpenChange={(v) => !v && setResolving(null)}>
        <DialogContent className="sm:max-w-[440px]">
          <DialogHeader>
            <DialogTitle>解除三员冲突</DialogTitle>
            <DialogDescription>移除其中一个角色，保留最小必要职责；操作写审计。</DialogDescription>
          </DialogHeader>
          <div className="space-y-2 px-4 py-3">
            {(resolving?.roleIds ?? []).map((id) => (
              <label
                key={id}
                className={cn(
                  'flex items-center gap-2 rounded-[7px] border px-2.5 py-2 text-[12.5px]',
                  removeId === id ? 'border-brand bg-brandweak/40 text-brand' : 'border-line text-ink2',
                )}
              >
                <Checkbox checked={removeId === id} onCheckedChange={() => setRemoveId(id)} />
                移除「{roles.find((r) => r.id === id)?.name}」
              </label>
            ))}
            <div className="text-[11px] text-muted">保留的角色将继续生效；被移除角色的权限立即失效。</div>
          </div>
          <DialogFooter>
            <Button size="sm" variant="outline" onClick={() => setResolving(null)}>
              取消
            </Button>
            <Button size="sm" variant="destructive" disabled={!removeId} onClick={resolve}>
              确认解除
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 降权确认 */}
      <Dialog open={downgrade} onOpenChange={setDowngrade}>
        <DialogContent className="sm:max-w-[430px]">
          <DialogHeader>
            <DialogTitle>初始超级管理员降权</DialogTitle>
            <DialogDescription>降权后 admin 仅保留「系统管理员」角色，全量权限立即失效。</DialogDescription>
          </DialogHeader>
          <div className="mx-4 my-3 flex items-start gap-2 rounded-[8px] border border-[color:var(--warn)] bg-warnweak/60 p-2.5 text-[11.5px] leading-5 text-warn">
            <AlertTriangle size={13} className="mt-0.5 shrink-0" />
            该动作不可由当前会话自行回滚；如需恢复需安全管理员重新指派。操作写审计。
          </div>
          <DialogFooter>
            <Button size="sm" variant="outline" onClick={() => setDowngrade(false)}>
              取消
            </Button>
            <Button
              size="sm"
              onClick={() => {
                if (!superAdmin) return
                usersStore.set((prev) =>
                  prev.map((u) =>
                    u.id === superAdmin.id ? { ...u, roleIds: ['R-01'] } : u,
                  ),
                )
                recordAudit({
                  action: '初始超级管理员降权',
                  type: '授权',
                  target: `用户 ${superAdmin.id}`,
                  risk: '高',
                  detail: {
                    before: { 角色: '超级管理员' },
                    after: { 角色: '系统管理员' },
                    steps: [
                      { at: '提交', text: '二次确认（不可由当前会话回滚）', ok: true },
                      { at: '落链', text: '写入审计', ok: true },
                    ],
                  },
                })
                rolesStore.set((prev) => prev.map((r) => (r.id === 'R-00' ? { ...r, members: 0 } : r)))
                toast('已完成降权，审计已记录')
                setDowngrade(false)
              }}
            >
              确认降权
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 职责校验详情 */}
      <Dialog open={dutyOpen} onOpenChange={setDutyOpen}>
        <DialogContent className="sm:max-w-[520px]">
          <DialogHeader>
            <DialogTitle>职责校验结果</DialogTitle>
            <DialogDescription>AUTHZ-04：三员互斥 + 角色级职责越权，两段独立校验。</DialogDescription>
          </DialogHeader>
          <div className="space-y-2 px-4 py-3 text-[12px]">
            <ResultRow ok={conflicts.length === 0} label="三员互斥（用户维度）" text={`${conflicts.length} 个冲突`} />
            <ResultRow ok={violations.length === 0} label="职责越权（角色维度）" text={`${violations.length} 项`} />
            <ResultRow ok label="双人复核（关键操作）" text={dualReview ? '已开启' : '已关闭'} />
            <ResultRow ok={!superAdmin} label="初始超级管理员" text={superAdmin ? '待降权' : '已降权'} />
          </div>
          <DialogFooter>
            <Button size="sm" variant="outline" onClick={() => setDutyOpen(false)}>
              关闭
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}

function ResultRow({ ok, label, text }: { ok: boolean; label: string; text: string }) {
  return (
    <div className="flex items-center justify-between rounded-[7px] border border-line px-2.5 py-2">
      <span className="flex items-center gap-1.5 text-ink2">
        <StatusDot tone={ok ? 'ok' : 'danger'} />
        {label}
      </span>
      <span className={ok ? 'text-ok' : 'text-danger'}>{text}</span>
    </div>
  )
}
