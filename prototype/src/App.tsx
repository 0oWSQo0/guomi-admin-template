import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Clock } from 'lucide-react'
import { AppShell } from './components/shell'
import { LayoutPanel } from './components/LayoutPanel'
import { LockScreen } from './components/LockScreen'
import { DashboardPage } from './pages/Dashboard'
import { UsersPage } from './pages/Users'
import { OrgPage } from './pages/Org'
import { RolesPage } from './pages/Roles'
import { RoleDetailPage } from './pages/RoleDetail'
import { MenusPage } from './pages/Menus'
import { SoDPage } from './pages/SoD'
import { AuditPage } from './pages/Audit'
import { ExportApprovalPage } from './pages/ExportApproval'
import { InstallPage } from './pages/Install'
import { ForcePasswordPage } from './pages/ForcePassword'
import { AuthPolicyPage } from './pages/AuthPolicy'
import { SessionsPage } from './pages/Sessions'
import { ParamsPage } from './pages/Params'
import { ImportExportPage } from './pages/ImportExport'
import { ProfilePage } from './pages/Profile'
import { AuditChainPage } from './pages/AuditChain'
import { RetentionPage } from './pages/Retention'
import { LicensePage } from './pages/License'
import { CryptoServicePage } from './pages/CryptoService'
import { KeysPage } from './pages/Keys'
import { CertsPage } from './pages/Certs'
import { TransportPage } from './pages/Transport'
import { FieldCryptoPage, MaskingPage } from './pages/DataSecurity'
import { CompliancePage } from './pages/Compliance'
import { IdentitySecurityPage } from './pages/IdentitySecurity'
import { AboutPage, FilesPage, JobsPage, NoticePage } from './pages/SettingsMisc'
import { FrameworkPage } from './pages/Framework'
import { ComparePage } from './pages/Compare'
import { PendingPage } from './pages/Pending'
import { NarrowGate, StatusPage, type StatusKind } from './pages/Status'
import { LoginPage } from './pages/Login'
import { findItemByPage, findItemById, type MenuGroup, type MenuItem } from './lib/menu'
import { useMenuGroups } from './lib/adminStore'
import { isEmbed, useLayout } from './lib/layout'
import { formatDuration, getSession, signIn, signOut, useIdle, type Session } from './lib/session'

type Tab = { page: string; label: string }

const FRAME_GROUP: MenuGroup = {
  id: 'ui',
  label: '框架',
  items: [
    { id: 'framework', label: '框架与组件', domain: 'UI-01/UI-04', priority: 'P0', enabled: true, page: '/ui/framework' },
    { id: 'compare', label: '四布局对照', domain: 'UI-02', priority: 'P0', enabled: true, page: '/compare' },
    { id: 'install', label: '安装向导', domain: 'OPS-08', priority: 'P0', enabled: true, page: '/install' },
  ],
}

/** 评审逃生口只在 dev 构建存在；生产构建（含 preview）不渲染该入口 */
const REVIEW_MODE = import.meta.env.DEV

function routeFromHash() {
  const raw = window.location.hash.replace(/^#/, '')
  return raw || '/workbench'
}

function labelOf(route: string, groups: MenuGroup[]): string {
  const flat = groups.flatMap((g) => g.items)
  const hit = flat.find((it) => it.page === route)
  if (hit) return hit.label
  if (route === '/ui/framework') return '框架与组件'
  if (route === '/compare') return '四布局对照'
  if (route === '/install' || route.startsWith('/install/')) return '安装向导'
  if (route === '/force-password') return '修改口令'
  if (route === '/export') return '导出审批'
  if (route === '/profile') return '个人资料'
  if (route === '/profile/security') return '账号安全'
  if (/^\/roles\/.+/.test(route)) return '权限配置'
  if (route === '/audit/export') return '导出审批'
  if (route.startsWith('/status/')) return '状态页'
  if (route.startsWith('/pending/')) {
    const id = route.split('/')[2]
    return findItemById(id)?.item.label ?? '未交付页'
  }
  return '页面'
}

function PageContent({ route, go }: { route: string; go: (p: string) => void }) {
  switch (route) {
    case '/workbench':
      return <DashboardPage go={go} />
    case '/org':
      return <OrgPage />
    case '/users':
      return <UsersPage />
    case '/roles':
      return <RolesPage go={go} />
    case '/menus':
      return <MenusPage />
    case '/sod':
      return <SoDPage />
    case '/authn':
      return <AuthPolicyPage />
    case '/session':
      return <SessionsPage go={go} />
    case '/is':
      return <IdentitySecurityPage />
    case '/hsm':
      return <CryptoServicePage />
    case '/keys':
      return <KeysPage />
    case '/certs':
      return <CertsPage />
    case '/net':
      return <TransportPage />
    case '/enc':
      return <FieldCryptoPage />
    case '/mask':
      return <MaskingPage />
    case '/export':
      return <ExportApprovalPage go={go} />
    case '/chain':
      return <AuditChainPage />
    case '/retain':
      return <RetentionPage />
    case '/comp':
      return <CompliancePage />
    case '/params':
      return <ParamsPage />
    case '/io':
      return <ImportExportPage go={go} />
    case '/notice':
      return <NoticePage />
    case '/files':
      return <FilesPage />
    case '/jobs':
      return <JobsPage />
    case '/license':
      return <LicensePage />
    case '/about':
      return <AboutPage />
    case '/profile':
      return <ProfilePage tab="profile" go={go} />
    case '/profile/security':
      return <ProfilePage tab="security" go={go} />
    default:
      return <UsersPage />
  }
}

export default function App() {
  const { openPanel } = useLayout()
  const menu = useMenuGroups()
  const embed = useMemo(() => isEmbed(), [])
  const [route, setRoute] = useState(routeFromHash)
  const [session, setSession] = useState<Session | null>(() => getSession())
  const [locked, setLocked] = useState(false)
  const [narrow, setNarrow] = useState(false)
  const [tabs, setTabs] = useState<Tab[]>([{ page: '/workbench', label: '概览' }])

  // 路由
  useEffect(() => {
    const onHash = () => setRoute(routeFromHash())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  // 窄屏闸门（T-07：<1280 显示提示页，不做挤压）
  useEffect(() => {
    if (embed) return
    const mq = window.matchMedia('(max-width: 1279px)')
    const apply = () => setNarrow(mq.matches)
    apply()
    mq.addEventListener('change', apply)
    return () => mq.removeEventListener('change', apply)
  }, [embed])

  // 空闲锁定（AUTH-04：30 分钟）
  const onTimeout = useCallback(() => setLocked(true), [])
  const { remaining } = useIdle(30, !!session && !locked && !embed, onTimeout)

  const go = useCallback((page: string) => {
    if (window.location.hash.replace(/^#/, '') === page) setRoute(page)
    else window.location.hash = page
  }, [])

  // 页签同步（PRD §5.6.1：上限 12，超出移除最早的非当前页签）
  useEffect(() => {
    if (route === '/compare') return
    const label = labelOf(route, menu)
    setTabs((prev) => {
      if (prev.some((t) => t.page === route)) return prev
      const next = [...prev, { page: route, label }]
      return next.length > 12 ? next.slice(next.length - 12) : next
    })
  }, [route, menu])

  const closeTab = (page: string) => {
    setTabs((prev) => {
      const next = prev.filter((t) => t.page !== page)
      if (next.length === 0) {
        go('/workbench')
        return [{ page: '/workbench', label: '概览' }]
      }
      if (page === route) go(next[next.length - 1].page)
      return next
    })
  }

  // 对照页是评审外壳，不是产品界面，窄屏下仍可查看
  if (narrow && route !== '/compare')
    return <NarrowGate onBypass={REVIEW_MODE ? () => setNarrow(false) : undefined} />

  // 安装向导与强制改密不依赖登录态（生产由 OPS-08 / AUTH-06 守卫）
  if (route === '/install') return <InstallPage go={go} />
  if (route === '/force-password') return <ForcePasswordPage go={go} />

  if (!session) {
    return (
      <LoginPage
        onLogin={(name) => {
          setSession(signIn(name))
          go('/workbench')
        }}
      />
    )
  }

  if (locked) {
    return (
      <LockScreen
        session={session}
        onUnlock={() => setLocked(false)}
        onSwitch={() => {
          signOut()
          setSession(null)
          setLocked(false)
        }}
      />
    )
  }

  if (route === '/compare') return <ComparePage go={go} />

  // 解析当前分组 / 菜单项 / 内容
  let group: MenuGroup | undefined
  let item: MenuItem | undefined
  let content: ReactNode

  const roleMatch = route.match(/^\/roles\/([^/]+)$/)
  const hit = findItemByPage(route)

  if (roleMatch) {
    const id = roleMatch[1]
    group = menu.find((g) => g.id === 'identity')
    item = { id: 'role-detail', label: '权限配置', domain: 'AUTHZ-01/02', priority: 'P0', enabled: true, round: 'R2' }
    content = <RoleDetailPage key={id} id={id} go={go} />
  } else if (route === '/profile' || route === '/profile/security') {
    group = { id: 'settings', label: '个人中心', items: [] }
    item = {
      id: 'profile',
      label: route === '/profile' ? '个人资料' : '账号安全',
      domain: 'SYS-02 / N06',
      priority: 'P1',
      enabled: true,
      round: 'R4',
    }
    content = <ProfilePage tab={route === '/profile' ? 'profile' : 'security'} go={go} />
  } else if (route === '/audit/export' || route === '/export') {
    group = menu.find((g) => g.id === 'audit') ?? menu.find((g) => g.id === 'crypto')
    item = { id: 'export-approval', label: '导出审批', domain: 'DATA-05', priority: 'P0', enabled: true, round: 'R2/R4' }
    content = <ExportApprovalPage go={go} />
  } else if (route === '/audit' || route === '/audit/auth') {
    group = menu.find((g) => g.id === 'audit')
    item = hit?.item ?? menu.flatMap((g) => g.items).find((i) => i.page === '/audit')
    content = <AuditPage go={go} tab={route === '/audit/auth' ? 'auth' : 'op'} />
  } else if (hit) {
    group = hit.group
    item = hit.item
    content = <PageContent route={route} go={go} />
  } else if (route === '/ui/framework') {
    group = FRAME_GROUP
    item = FRAME_GROUP.items[0]
    content = <FrameworkPage go={go} />
  } else if (route.startsWith('/status/')) {
    const kind = route.split('/')[2] as StatusKind
    group = FRAME_GROUP
    item = { id: 'status', label: '状态页族', domain: 'UI-04', priority: 'P1', enabled: true }
    content = <StatusPage kind={kind} go={go} />
  } else if (route.startsWith('/pending/')) {
    const id = route.split('/')[2]
    const found = findItemById(id)
    group = found?.group
    item = found?.item
    content = <PendingPage id={id} go={go} />
  } else {
    content = <StatusPage kind="404" go={go} />
  }

  const pendingCount = menu.flatMap((g) => g.items).filter((i) => !i.enabled).length

  return (
    <>
      <AppShell
        group={group}
        item={item}
        tabs={tabs}
        currentPage={route}
        session={session}
        onNavigate={go}
        onCloseTab={closeTab}
        onOpenPanel={openPanel}
        onLock={() => setLocked(true)}
        onLogout={() => {
          signOut()
          setSession(null)
        }}
      >
        {content}
        {route === '/workbench' && pendingCount > 0 && (
          <div className="mt-3 rounded-[8px] border border-line bg-surface px-3 py-2 text-[11.5px] text-muted">
            菜单中还有 {pendingCount} 个页面标注了交付轮次（R3–R4），点击后进入「未交付」说明页；本轮不实现它们。
          </div>
        )}
      </AppShell>

      <LayoutPanel />

      {remaining < 90_000 && (
        <div className="fixed bottom-6 right-6 z-[110] flex items-center gap-2 rounded-[8px] border border-line bg-surface px-3 py-2 text-[12px] text-ink shadow-[var(--shadow-2)]">
          <Clock size={13} className="text-[color:var(--warn)]" />
          会话将在 {formatDuration(remaining)} 后锁定
          <button onClick={() => setLocked(true)} className="ml-1 text-brand hover:underline">
            立即锁定
          </button>
        </div>
      )}
    </>
  )
}
