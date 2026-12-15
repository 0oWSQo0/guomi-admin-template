import {
  Activity,
  ArrowUpRight,
  FileWarning,
  ShieldCheck,
  Users2,
} from 'lucide-react'
import { PageHeader, Note } from '../components/PageHeader'
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  StatusDot,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '../components/ui'

const KPIS = [
  { label: '在线用户', value: '128', unit: '人', icon: Users2, trend: '较昨日 +6' },
  { label: '今日认证次数', value: '3,412', unit: '次', icon: Activity, trend: '失败 12 次已锁定 3 个账号' },
  { label: '待处理合规告警', value: '3', unit: '条', icon: FileWarning, trend: '证书 1 · 基线偏离 2' },
  { label: '基线自检通过率', value: '92', unit: '%', icon: ShieldCheck, trend: '60+ 项中 5 项待整改' },
]

const EVENTS = [
  { t: '14:32:08', who: '张明远', act: '更新角色权限', obj: '角色：安全管理员', res: '成功', risk: '高' },
  { t: '14:20:51', who: '赵一鸣', act: '导出审计日志', obj: '2026-12-01 ~ 12-15', res: '待审批', risk: '高' },
  { t: '13:58:02', who: '赵一鸣', act: '查看用户明文手机号', obj: 'U-10231', res: '成功', risk: '高' },
  { t: '13:41:19', who: 'unknown', act: '登录', obj: 'IP 10.20.3.8', res: '失败', risk: '中' },
  { t: '12:07:44', who: '张明远', act: '修改安全基线', obj: '会话空闲超时', res: '成功', risk: '高' },
]

export function DashboardPage({ go }: { go: (p: string) => void }) {
  return (
    <>
      <PageHeader
        title="概览"
        desc="登录后默认落地页。R1 交付框架与布局，R2 交付权限与审计；卡片里的统计仍为占位数据，正式口径在后续轮次接入。"
        badge={<Badge variant="outline">UI-04</Badge>}
        actions={
          <>
            <Button size="sm" variant="outline" onClick={() => go('/users')}>
              用户管理
            </Button>
            <Button size="sm" variant="outline" onClick={() => go('/audit')}>
              审计日志
            </Button>
            <Button size="sm" onClick={() => go('/compare')}>
              四布局对照 <ArrowUpRight size={13} />
            </Button>
          </>
        }
      />

      <Note label="R2" tone="brand">
        本轮到权限与审计：三级 RBAC、5 种数据范围、三员分立、字段级权限、菜单排序（上移/下移）与审计 11 字段 + 前后值。
        入口在「身份与权限」和「审计与合规」两组。
      </Note>

      <div className="grid grid-cols-4 gap-3 max-[1280px]:grid-cols-2">
        {KPIS.map((k) => (
          <Card key={k.label} className="p-3.5">
            <div className="flex items-center justify-between">
              <span className="text-[12px] text-muted">{k.label}</span>
              <k.icon size={14} className="text-muted2" />
            </div>
            <div className="mt-1.5 flex items-baseline gap-1">
              <span className="text-[22px] font-semibold tracking-tight text-ink">{k.value}</span>
              <span className="text-[11.5px] text-muted">{k.unit}</span>
            </div>
            <div className="mt-1 text-[11px] text-muted2">{k.trend}</div>
          </Card>
        ))}
      </div>

      <div className="mt-3 grid grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] gap-3">
        <Card>
          <CardHeader>
            <CardTitle>最近审计事件</CardTitle>
            <Badge variant="outline">AUDIT-01 · 11 字段</Badge>
          </CardHeader>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>时间</TableHead>
                <TableHead>主体</TableHead>
                <TableHead>类型</TableHead>
                <TableHead>客体</TableHead>
                <TableHead>结果</TableHead>
                <TableHead>风险</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {EVENTS.map((e, i) => (
                <TableRow key={i}>
                  <TableCell className="text-muted">{e.t}</TableCell>
                  <TableCell className="text-ink2">{e.who}</TableCell>
                  <TableCell>{e.act}</TableCell>
                  <TableCell className="text-muted">{e.obj}</TableCell>
                  <TableCell>
                    <span className="flex items-center gap-1.5">
                      <StatusDot tone={e.res === '成功' ? 'ok' : e.res === '待审批' ? 'warn' : 'danger'} />
                      {e.res}
                    </span>
                  </TableCell>
                  <TableCell>
                    <Badge variant={e.risk === '高' ? 'danger' : 'warn'}>{e.risk}</Badge>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <div className="flex items-center justify-between px-4 py-2 text-[11px] text-muted2">
            完整列表、检索与详情（含变更前后值）在 PN-AUDIT-01/02
            <Button size="xs" variant="link" className="px-0" onClick={() => go('/audit')}>
              去审计日志 →
            </Button>
          </div>
        </Card>

        <div className="space-y-3">
          <Card>
            <CardHeader>
              <CardTitle>安全基线自检</CardTitle>
              <Badge variant="ok">92%</Badge>
            </CardHeader>
            <CardContent className="space-y-2.5 p-4">
              {[
                { l: '口令策略（8 位 / 90 天 / 近 5 次）', v: 100 },
                { l: '登录失败锁定（5 次 / 30 分钟）', v: 100 },
                { l: '会话空闲超时（30 分钟）', v: 100 },
                { l: '审计在线留存（≥180 天）', v: 80 },
                { l: '证书到期预警（30 天）', v: 60 },
              ].map((r) => (
                <div key={r.l}>
                  <div className="flex items-center justify-between text-[11.5px]">
                    <span className="text-ink2">{r.l}</span>
                    <span className="text-muted">{r.v}%</span>
                  </div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface2">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${r.v}%`,
                        background: r.v >= 100 ? 'var(--ok)' : r.v >= 80 ? 'var(--brand)' : 'var(--warn)',
                      }}
                    />
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>快捷入口</CardTitle>
              <Badge variant="brand">R2</Badge>
            </CardHeader>
            <CardContent className="grid grid-cols-2 gap-2 p-3">
              {[
                { l: '角色管理', p: '/roles' },
                { l: '菜单与权限点', p: '/menus' },
                { l: '三员分立', p: '/sod' },
                { l: '用户管理', p: '/users' },
                { l: '操作审计', p: '/audit' },
                { l: '导出审批', p: '/audit/export' },
                { l: '四布局对照', p: '/compare' },
                { l: '框架与组件', p: '/ui/framework' },
              ].map((b) => (
                <button
                  key={b.p}
                  onClick={() => go(b.p)}
                  className="flex h-9 items-center justify-between rounded-[7px] border border-line bg-surface px-2.5 text-[12px] text-ink2 hover:bg-surface2"
                >
                  {b.l}
                  <ArrowUpRight size={12} className="text-muted2" />
                </button>
              ))}
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  )
}
