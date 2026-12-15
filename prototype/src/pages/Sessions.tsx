import { useMemo, useState } from 'react'
import { AlertTriangle, Monitor, RefreshCw, Search, ShieldOff, Wifi } from 'lucide-react'
import { PageHeader, Note } from '../components/PageHeader'
import { Metric, Section } from '../components/settings'
import { useToast } from '../components/toast'
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Segmented,
  StatusDot,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '../components/ui'
import { recordAudit } from '../lib/adminStore'

type Online = {
  id: string
  user: string
  account: string
  role: string
  sessions: number
  ip: string
  place: string
  client: string
  loginAt: string
  lastAt: string
  state: '正常' | '即将超时' | '已锁定'
}

const SEED: Online[] = [
  { id: 'S-9012', user: '张明远', account: 'admin', role: '系统管理员', sessions: 2, ip: '10.20.3.21', place: '内网 · 办公区', client: 'Chrome 131 / 麒麟 V10', loginAt: '08:31', lastAt: '刚刚', state: '正常' },
  { id: 'S-9018', user: '王斯羽', account: 'secadmin', role: '安全管理员', sessions: 1, ip: '10.20.3.22', place: '内网 · 办公区', client: 'Chrome 131 / 麒麟 V10', loginAt: '09:02', lastAt: '2 分钟前', state: '正常' },
  { id: 'S-9021', user: '赵一鸣', account: 'auditor', role: '审计员', sessions: 3, ip: '10.20.2.14', place: '内网 · 审计室', client: 'Chrome 130 / Windows 11', loginAt: '08:58', lastAt: '1 分钟前', state: '即将超时' },
  { id: 'S-9024', user: '孙可欣', account: 'sun.kx', role: '部门主管', sessions: 1, ip: '10.20.5.12', place: '内网 · 分支', client: 'Edge 131 / Windows 11', loginAt: '09:20', lastAt: '6 分钟前', state: '正常' },
  { id: 'S-9027', user: '李汶静', account: 'li.wj', role: '密码研发工程师', sessions: 1, ip: '10.20.4.33', place: '内网 · 研发区', client: 'Chrome 131 / 麒麟 V10', loginAt: '09:31', lastAt: '刚刚', state: '正常' },
  { id: 'S-9031', user: 'unknown', account: 'user127', role: '未认证', sessions: 0, ip: '10.20.3.8', place: '内网 · 未知终端', client: 'Chrome 130 / Windows 10', loginAt: '—', lastAt: '13:41', state: '已锁定' },
]

export function SessionsPage({ go }: { go: (p: string) => void }) {
  const toast = useToast()
  const [rows, setRows] = useState(SEED)
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState<'全部' | '正常' | '即将超时' | '已锁定'>('全部')
  const [target, setTarget] = useState<Online | null>(null)
  const [scope, setScope] = useState<'单会话' | '该用户全部会话'>('该用户全部会话')

  const list = useMemo(
    () =>
      rows.filter(
        (r) =>
          (filter === '全部' || r.state === filter) &&
          (!q || r.user.includes(q) || r.account.includes(q) || r.ip.includes(q)),
      ),
    [rows, q, filter],
  )

  const stats = {
    users: new Set(rows.filter((r) => r.state !== '已锁定').map((r) => r.account)).size,
    sessions: rows.reduce((n, r) => n + r.sessions, 0),
    warn: rows.filter((r) => r.state === '即将超时').length,
    locked: rows.filter((r) => r.state === '已锁定').length,
  }

  const kick = () => {
    if (!target) return
    setRows((prev) => prev.filter((r) => (scope === '单会话' ? r.id !== target.id : r.account !== target.account)))
    recordAudit({
      action: '强制下线',
      type: '认证',
      target: `${target.user}（${target.account}）`,
      result: '成功',
      risk: '中',
      detail: {
        summary: `管理员强制下线；范围：${scope}；立即生效，用户下次请求需重新认证。`,
        before: { 在线状态: '在线', 会话数: String(target.sessions) },
        after: { 在线状态: '已下线', 会话数: '0' },
        approval: '强制下线为危险操作，需二次确认并说明影响面',
      },
    })
    toast(`已强制下线：${target.account}（${scope}）`)
    setTarget(null)
  }

  return (
    <>
      <PageHeader
        title="会话与在线用户"
        desc="AUTH-04 / SYS-10 · 空闲 30 分钟、并发 3、绝对上限 8 小时（v0.2.1 定值）；管理员可强制下线，立即生效并记审计。"
        badge={
          <div className="flex gap-1.5">
            <Badge variant="outline">PN-AUTH-04</Badge>
            <Badge variant="ok">P1</Badge>
          </div>
        }
        actions={
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" onClick={() => { setRows(SEED); toast('已刷新在线会话') }}>
              <RefreshCw size={13} /> 刷新
            </Button>
            <Button size="sm" variant="ghost" onClick={() => go('/authn')}>
              会话策略
            </Button>
          </div>
        }
      />

      <Note label="会话口径">
        并发上限 3：第 4 个会话建立时踢最早会话；绝对上限 8 小时与空闲 30 分钟同时生效，先到先算；
        锁屏后需重新认证（UI-07）。本页数字为原型模拟。
      </Note>

      <div className="mb-3 grid gap-2 md:grid-cols-4">
        <Metric label="在线用户" value={stats.users} sub="去重账号" tone="brand" />
        <Metric label="活跃会话" value={stats.sessions} sub="含多端登录" />
        <Metric label="即将超时" value={stats.warn} sub="空闲 > 28 分钟" tone="warn" />
        <Metric label="锁定会话" value={stats.locked} sub="失败锁定 / 管理员锁定" tone="danger" />
      </div>

      <Section
        title="在线会话"
        desc="按账号、IP、状态筛选；锁定会话不可恢复，只能重新认证"
        extra={
          <div className="flex items-center gap-2">
            <div className="relative">
              <Search size={12} className="absolute left-2 top-1/2 -translate-y-1/2 text-muted2" />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="账号 / 姓名 / IP" className="h-7 w-[180px] pl-7 text-[12px]" />
            </div>
            <Segmented
              size="sm"
              value={filter}
              onChange={(v) => setFilter(v)}
              options={[
                { value: '全部', label: '全部' },
                { value: '正常', label: '正常' },
                { value: '即将超时', label: '即将超时' },
                { value: '已锁定', label: '已锁定' },
              ]}
            />
          </div>
        }
      >
        <div className="overflow-hidden rounded-[8px] border border-line">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>用户 / 账号</TableHead>
                <TableHead className="w-[130px]">角色</TableHead>
                <TableHead className="w-[86px]">会话数</TableHead>
                <TableHead className="w-[150px]">来源</TableHead>
                <TableHead className="w-[170px]">终端</TableHead>
                <TableHead className="w-[128px]">登录 / 最近</TableHead>
                <TableHead className="w-[92px]">状态</TableHead>
                <TableHead className="w-[92px]">操作</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {list.map((r) => (
                <TableRow key={r.id}>
                  <TableCell>
                    <div className="text-[12.5px] text-ink">{r.user}</div>
                    <div className="text-[10.5px] text-muted2">{r.account} · {r.id}</div>
                  </TableCell>
                  <TableCell className="text-[11.5px] text-muted">{r.role}</TableCell>
                  <TableCell>
                    <span className={r.sessions >= 3 ? 'text-[12px] font-medium text-[color:var(--warn)]' : 'text-[12px]'}>
                      {r.sessions} / 3
                    </span>
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-1 text-[11.5px] text-ink2">
                      <Wifi size={11} className="text-muted2" /> {r.ip}
                    </div>
                    <div className="text-[10.5px] text-muted2">{r.place}</div>
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-1 text-[11px] text-muted">
                      <Monitor size={11} /> {r.client}
                    </div>
                  </TableCell>
                  <TableCell className="text-[11px] text-muted">
                    {r.loginAt} / {r.lastAt}
                  </TableCell>
                  <TableCell>
                    <span className="inline-flex items-center gap-1 text-[11.5px]">
                      <StatusDot tone={r.state === '正常' ? 'ok' : r.state === '即将超时' ? 'warn' : 'danger'} />
                      <span className={r.state === '已锁定' ? 'text-[color:var(--danger)]' : 'text-ink2'}>{r.state}</span>
                    </span>
                  </TableCell>
                  <TableCell>
                    <Button
                      size="xs"
                      variant="ghost"
                      onClick={() => setTarget(r)}
                      disabled={r.state === '已锁定'}
                    >
                      <ShieldOff size={11} /> 下线
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
        <div className="flex items-center justify-between text-[11px] text-muted2">
          <span>共 {list.length} 条 · 锁定会话不可恢复</span>
          <span>数据为原型模拟，不连接真实会话服务</span>
        </div>
      </Section>

      <Dialog open={!!target} onOpenChange={(o) => !o && setTarget(null)}>
        <DialogContent className="sm:max-w-[460px]">
          <DialogHeader>
            <DialogTitle>强制下线</DialogTitle>
            <DialogDescription>
              将对 <b className="text-ink">{target?.user}（{target?.account}）</b> 立即生效；用户下次请求需重新认证。
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="rounded-[8px] border border-line bg-surface2/60 p-3 text-[11.5px] leading-5 text-muted">
              影响面：该用户当前 {target?.sessions ?? 0} 个会话；未保存的表单与筛选状态将丢失；操作写入认证审计。
            </div>
            <div className="flex items-center gap-2">
              <span className="text-[11.5px] text-muted">范围</span>
              <Segmented
                size="sm"
                value={scope}
                onChange={(v) => setScope(v)}
                options={[
                  { value: '单会话', label: '仅该会话' },
                  { value: '该用户全部会话', label: '该用户全部会话' },
                ]}
              />
            </div>
            <div className="flex items-start gap-1.5 text-[11.5px] text-[color:var(--warn)]">
              <AlertTriangle size={13} className="mt-0.5" /> 危险操作：请确认不是误踢审计员或正在取证的用户。
            </div>
          </div>
          <DialogFooter>
            <Button size="sm" variant="outline" onClick={() => setTarget(null)}>
              取消
            </Button>
            <Button size="sm" variant="destructive" onClick={kick}>
              确认下线
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
