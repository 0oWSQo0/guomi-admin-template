import { useState } from 'react'
import { ArrowUpRight } from 'lucide-react'
import { PageHeader, Note } from '../components/PageHeader'
import { Badge, Button, Card, CardHeader, CardTitle } from '../components/ui'
import { LOCKED_FIELDS, SYSTEM_DEFAULT, useLayout } from '../lib/layout'
import { Result, type StatusKind } from './Status'

const DELIVERED = [
  { id: 'PN-UI-01', name: '全局框架（顶栏/面包屑/页签/页脚/用户菜单）', state: 'R1' },
  { id: 'PN-UI-02', name: '四种布局对照（同一页 × 4）', state: 'R1' },
  { id: 'PN-UI-03', name: '外观与布局（布局偏好面板）', state: 'R1' },
  { id: 'PN-UI-04', name: '工作台（仪表盘模板）', state: 'R1' },
  { id: 'PN-UI-05', name: '状态页族（空/错误/无权限/404/维护）', state: 'R1' },
  { id: 'PN-UI-06', name: '锁屏与超时倒计时', state: 'R1' },
  { id: 'PN-AUTH-01', name: '登录页（口令 / UKey 入口位 / 验证码位）', state: 'R1' },
  { id: 'PN-AUTHZ-01', name: '角色管理列表', state: 'R2' },
  { id: 'PN-AUTHZ-02', name: '角色权限配置（三级 + 数据范围）', state: 'R2' },
  { id: 'PN-AUTHZ-03', name: '菜单与权限点（排序字段 + 上下移动）', state: 'R2' },
  { id: 'PN-AUTHZ-04', name: '三员分立配置与冲突提示', state: 'R2' },
  { id: 'PN-SYS-01', name: '组织架构（部门树 + 岗位 + 变更历史）', state: 'R2' },
  { id: 'PN-SYS-02', name: '用户管理（左组织树 + 右列表）', state: 'R2' },
  { id: 'PN-AUDIT-01', name: '操作审计列表（11 字段）', state: 'R2' },
  { id: 'PN-AUDIT-02', name: '审计详情（TraceId + 前后值 + 脱敏）', state: 'R2' },
  { id: 'PN-OPS-01~07', name: '安装向导（令牌 / 五步 / 已安装拦截）', state: 'R3' },
  { id: 'PN-AUTH-02', name: '强制改密（首次 / 重置 / 过期）', state: 'R3' },
  { id: 'PN-AUTH-03', name: '认证策略（口令 / 双因子 / 登录防护）', state: 'R4' },
  { id: 'PN-AUTH-04', name: '会话与在线用户（并发 / 绝对上限 / 强制下线）', state: 'R4' },
  { id: 'PN-SYS-03', name: '参数与字典（安全参数前后值）', state: 'R4' },
  { id: 'PN-SYS-04', name: '导入导出中心（异步 / 失败明细 / 审批）', state: 'R4' },
  { id: 'PN-SYS-05', name: '个人中心（资料 / 账号安全）', state: 'R4' },
  { id: 'PN-SYS-06', name: '通知 / 文件 / 定时任务（P2）', state: 'R4' },
  { id: 'PN-AUDIT-03', name: '审计链校验（SM3 链 + SM2 批次签名）', state: 'R4' },
  { id: 'PN-AUDIT-04', name: '留存与归档（180 天 / 3 年可配）', state: 'R4' },
  { id: 'PN-COMP-01', name: '合规基线自检（60+ 项示例）', state: 'R4' },
  { id: 'PN-OPS-08', name: '许可与版本', state: 'R4' },
  { id: 'PN-CRYPTO-01~03', name: '密码服务 / 密钥 / 证书', state: 'R4' },
  { id: 'PN-NET-01', name: '传输与接入（HTTPS / TLCP / 白名单）', state: 'R4' },
  { id: 'PN-DATA-01~03', name: '字段加密 / 脱敏 / 导出审批与水印', state: 'R4' },
  { id: 'PN-IS-01', name: '身份安全 22 项（基座 vs 产品线）', state: 'R4' },
]

const FIELDS: { key: keyof typeof SYSTEM_DEFAULT; label: string; values: string; scope: string; locked?: boolean }[] = [
  { key: 'mode', label: 'mode 布局模式', values: '侧边 / 顶部 / 双栏 / 混合', scope: '系统 / 角色 / 用户' },
  { key: 'sidebarWidth', label: 'sidebarWidth 侧边宽度', values: '200 / 240 / 280', scope: '用户' },
  { key: 'sidebarCollapsed', label: 'sidebarCollapsed 收起', values: '是 / 否', scope: '用户' },
  { key: 'fixedHeader', label: 'fixedHeader 固定顶栏', values: '是 / 否', scope: '用户' },
  { key: 'showBreadcrumb', label: 'showBreadcrumb 面包屑', values: '是 / 否', scope: '系统 / 用户' },
  { key: 'showTabs', label: 'showTabs 多页签', values: '是 / 否（默认开，§3.5；上限 12）', scope: '系统 / 角色 / 用户' },
  { key: 'contentWidth', label: 'contentWidth 内容宽度', values: '流式 / 1440 / 1200', scope: '用户' },
  { key: 'density', label: 'density 密度', values: '舒适 / 紧凑', scope: '用户' },
  { key: 'theme', label: 'theme 主题', values: '亮 / 暗 / 跟随系统', scope: '用户' },
  { key: 'accent', label: 'accentColor 主色', values: '预设色板', scope: '系统 / 用户' },
  { key: 'watermark', label: 'watermark 水印', values: '是 / 否（默认开，§5.6.1）', scope: '系统' },
  { key: 'showFooter', label: 'showFooter 页脚', values: '是 / 否', scope: '系统' },
]

const COMPONENTS = [
  'Button', 'Input', 'Badge', 'Card', 'Table', 'Checkbox', 'Switch', 'Select', 'Tabs',
  'Dialog', 'Sheet', 'DropdownMenu', 'Tooltip', 'Separator', 'Skeleton', 'Kbd',
  '权限树（组合）', '脱敏展示（组合）', '危险操作确认（组合）', '锁屏层',
]

export function FrameworkPage({ go }: { go: (p: string) => void }) {
  const { cfg, openPanel } = useLayout()
  const [statusKind, setStatusKind] = useState<StatusKind>('empty')

  return (
    <>
      <PageHeader
        title="框架与组件"
        desc="交付索引：框架能力、四种布局、状态页族、布局配置字段、基座组件与动效边界。R1 框架 + R2 权限与审计 + R3 安装与安全 + R4 配置域收口。"
        badge={<Badge variant="outline">UI-01 / UI-04</Badge>}
        actions={
          <>
            <Button size="sm" variant="outline" onClick={() => go('/compare')}>
              四布局对照 <ArrowUpRight size={12} />
            </Button>
            <Button size="sm" variant="outline" onClick={() => go('/install')}>
              安装向导 <ArrowUpRight size={12} />
            </Button>
            <Button size="sm" onClick={openPanel}>
              调整布局
            </Button>
          </>
        }
      />

      <Note label="组件来源" tone="brand">
        UI 基座全部使用 shadcn/ui 官方源码（Button / Input / Dialog / Sheet / Table / Select / Tabs / Checkbox …），
        语义令牌映射到本项目色板；复杂进出场动效由 Motion 承担，hover 等简单过渡仍用 CSS。
      </Note>

      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-3">
        <Card>
          <CardHeader>
            <CardTitle>已交付清单</CardTitle>
            <Badge variant="ok">{DELIVERED.length} / {DELIVERED.length}</Badge>
          </CardHeader>
          <div className="max-h-[420px] overflow-y-auto scroll-thin">
            {DELIVERED.map((p) => (
              <div key={p.id} className="flex items-center justify-between border-b border-line px-3 py-1.5 last:border-0">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="w-[86px] shrink-0 font-mono text-[10.5px] text-muted">{p.id}</span>
                  <span className="truncate text-[12px] text-ink2">{p.name}</span>
                </div>
                <Badge variant={p.state === 'R4' ? 'warn' : p.state === 'R3' ? 'brand' : p.state === 'R2' ? 'brand' : 'ok'}>{p.state} 已交付</Badge>
              </div>
            ))}
          </div>
          <div className="border-t border-line px-3 py-2 text-[11px] text-muted">
            P2 占位页（证据与指标映射、我的待办）在菜单中标注轮次，进入后显示「未交付」说明页。
          </div>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>布局配置字段</CardTitle>
            <Badge variant="outline">当前：{cfg.mode}</Badge>
          </CardHeader>
          <div className="max-h-[420px] overflow-y-auto scroll-thin">
            <table className="data-table">
              <thead>
                <tr>
                  <th>字段</th>
                  <th>取值</th>
                  <th>作用域</th>
                </tr>
              </thead>
              <tbody>
                {FIELDS.map((f) => (
                  <tr key={f.key}>
                    <td className="font-mono text-[11.5px] text-ink2">{f.label}</td>
                    <td className="text-muted">{f.values}</td>
                    <td className="text-muted">
                      {f.scope}
                      {f.locked && (
                        <Badge variant="warn" className="ml-1.5">
                          锁定
                        </Badge>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="border-t border-line px-3 py-2 text-[11px] leading-4 text-muted">
            优先级：系统默认 &lt; 角色默认 &lt; 用户偏好，逐字段合并。锁定字段：{Object.keys(LOCKED_FIELDS).join('、')}。
          </div>
        </Card>
      </div>

      <div className="mt-3 grid grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] gap-3">
        <Card>
          <CardHeader>
            <CardTitle>状态页族</CardTitle>
            <Badge variant="outline">UI-04 / T-07</Badge>
          </CardHeader>
          <div className="flex flex-wrap gap-1.5 p-3">
            {(['empty', 'error', 'no-permission', '404', 'maintenance', 'narrow'] as StatusKind[]).map((k) => (
              <button
                key={k}
                onClick={() => (k === 'narrow' ? go('/status/narrow') : setStatusKind(k))}
                className={
                  statusKind === k
                    ? 'h-7 rounded-[6px] border border-brand bg-brandweak px-2.5 text-[12px] text-brand'
                    : 'h-7 rounded-[6px] border border-line bg-surface px-2.5 text-[12px] text-ink2 hover:bg-surface2'
                }
              >
                {k === 'empty' ? '空态' : k === 'error' ? '错误' : k === 'no-permission' ? '无权限' : k === '404' ? '404' : k === 'maintenance' ? '维护' : '窄屏'}
              </button>
            ))}
          </div>
          <div className="border-t border-line">
            <Result kind={statusKind} />
          </div>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>基座组件</CardTitle>
            <Badge variant="outline">shadcn/ui 源码</Badge>
          </CardHeader>
          <div className="flex flex-wrap gap-1.5 p-3">
            {COMPONENTS.map((c) => (
              <span
                key={c}
                className="rounded-[6px] border border-line bg-surface2 px-2 py-[3px] text-[11.5px] text-ink2"
              >
                {c}
              </span>
            ))}
          </div>
          <div className="border-t border-line px-3 py-2 text-[11px] leading-4 text-muted">
            动效边界：Dialog / Sheet / Toast / 权限树展开 / 审计链路进场面用 Motion；hover、focus、颜色变化用 CSS 150ms。
            尊重 prefers-reduced-motion。
          </div>
        </Card>
      </div>
    </>
  )
}
