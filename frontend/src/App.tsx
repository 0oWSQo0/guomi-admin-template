import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Suspense, lazy, useEffect, useMemo } from 'react'
import { BrowserRouter, Navigate, Outlet, Route, Routes, useNavigate } from 'react-router-dom'
import { Toaster } from '@/components/ui/sonner'

import { AppLayout } from '@/components/layout/AppLayout'
import { BrandMark } from '@/components/common/brand'
import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { TooltipProvider } from '@/components/ui/tooltip'
import { buildModuleRoutes } from '@/app/modules'
import { BUSINESS_INIT_REQUIRED_EVENT, SESSION_EXPIRED_EVENT } from '@/lib/api/client'
import { api } from '@/lib/api/endpoints'
import type { InstallStatus } from '@/lib/api/types'
import { useAuthStore } from '@/stores/auth'
import { useBranding, useBrandingStore } from '@/stores/branding'
import { applyLayoutTokens, useLayoutConfig, useLayoutStore } from '@/stores/layout'
import { useQuery } from '@tanstack/react-query'

const InstallPage = lazy(() => import('@/pages/Install').then((module) => ({ default: module.InstallPage })))
const LoginPage = lazy(() => import('@/pages/Login').then((module) => ({ default: module.LoginPage })))
const ChangePasswordPage = lazy(() =>
  import('@/pages/ChangePassword').then((module) => ({ default: module.ChangePasswordPage })),
)
const MfaChallengePage = lazy(() =>
  import('@/pages/MfaChallenge').then((module) => ({ default: module.MfaChallengePage })),
)
const MfaPoliciesPage = lazy(() =>
  import('@/pages/MfaPolicies').then((module) => ({ default: module.MfaPoliciesPage })),
)
const DataScopePage = lazy(() =>
  import('@/pages/DataScope').then((module) => ({ default: module.DataScopePage })),
)
const AccountGovernancePage = lazy(() =>
  import('@/pages/AccountGovernance').then((module) => ({ default: module.AccountGovernancePage })),
)
const ImportExportPage = lazy(() =>
  import('@/pages/ImportExport').then((module) => ({ default: module.ImportExportPage })),
)
const WatermarkSettingsPage = lazy(() =>
  import('@/pages/WatermarkSettings').then((module) => ({ default: module.WatermarkSettingsPage })),
)
const DictionaryPage = lazy(() =>
  import('@/pages/Dictionary').then((module) => ({ default: module.DictionaryPage })),
)
const FilesPage = lazy(() => import('@/pages/Files').then((module) => ({ default: module.FilesPage })))
const LayoutSettingsPage = lazy(() =>
  import('@/pages/LayoutSettings').then((module) => ({ default: module.LayoutSettingsPage })),
)
const BrandingPage = lazy(() => import('@/pages/Branding').then((module) => ({ default: module.BrandingPage })))
const BusinessInitPage = lazy(() =>
  import('@/pages/BusinessInit').then((module) => ({ default: module.BusinessInitPage })),
)
const ComplianceBaselinePage = lazy(() =>
  import('@/pages/ComplianceBaseline').then((module) => ({ default: module.ComplianceBaselinePage })),
)
const ComplianceAssessmentPage = lazy(() =>
  import('@/pages/ComplianceAssessment').then((module) => ({ default: module.ComplianceAssessmentPage })),
)
const DashboardPage = lazy(() =>
  import('@/pages/Dashboard').then((module) => ({ default: module.DashboardPage })),
)
const UsersPage = lazy(() => import('@/pages/Users').then((module) => ({ default: module.UsersPage })))
const RolesPage = lazy(() => import('@/pages/Roles').then((module) => ({ default: module.RolesPage })))
const RoleDetailPage = lazy(() =>
  import('@/pages/RoleDetail').then((module) => ({ default: module.RoleDetailPage })),
)
const MenusPage = lazy(() => import('@/pages/Menus').then((module) => ({ default: module.MenusPage })))
const DepartmentsPage = lazy(() =>
  import('@/pages/Departments').then((module) => ({ default: module.DepartmentsPage })),
)
const PositionsPage = lazy(() =>
  import('@/pages/Positions').then((module) => ({ default: module.PositionsPage })),
)
const SessionsPage = lazy(() =>
  import('@/pages/Sessions').then((module) => ({ default: module.SessionsPage })),
)
const ConfigPage = lazy(() => import('@/pages/Config').then((module) => ({ default: module.ConfigPage })))
const LicensePage = lazy(() => import('@/pages/License').then((module) => ({ default: module.LicensePage })))
const AuditPage = lazy(() => import('@/pages/Audit').then((module) => ({ default: module.AuditPage })))
const AuditVerifyPage = lazy(() =>
  import('@/pages/AuditVerify').then((module) => ({ default: module.AuditVerifyPage })),
)
const AuditArchivePage = lazy(() =>
  import('@/pages/AuditArchive').then((module) => ({ default: module.AuditArchivePage })),
)
const CryptoDevicesPage = lazy(() =>
  import('@/pages/CryptoDevices').then((module) => ({ default: module.CryptoDevicesPage })),
)
const CryptoCertificatesPage = lazy(() =>
  import('@/pages/CryptoCertificates').then((module) => ({ default: module.CryptoCertificatesPage })),
)
const CryptoKeysPage = lazy(() =>
  import('@/pages/CryptoKeys').then((module) => ({ default: module.CryptoKeysPage })),
)
const CryptoAlertsPage = lazy(() =>
  import('@/pages/CryptoAlerts').then((module) => ({ default: module.CryptoAlertsPage })),
)
const DataFieldsPage = lazy(() =>
  import('@/pages/DataFields').then((module) => ({ default: module.DataFieldsPage })),
)
const DataMaskingPage = lazy(() =>
  import('@/pages/DataMasking').then((module) => ({ default: module.DataMaskingPage })),
)
const DatabaseSettingsPage = lazy(() =>
  import('@/pages/DatabaseSettings').then((module) => ({ default: module.DatabaseSettingsPage })),
)
const ProfilePage = lazy(() => import('@/pages/Profile').then((module) => ({ default: module.ProfilePage })))
const WorkspacePage = lazy(() =>
  import('@/pages/Workspace').then((module) => ({ default: module.WorkspacePage })),
)
const NotFoundPage = lazy(() =>
  import('@/pages/NotFound').then((module) => ({ default: module.NotFoundPage })),
)

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
      staleTime: 20_000,
    },
    mutations: { retry: 0 },
  },
})

function Splash({ error, onRetry }: { error?: string; onRetry?: () => void }) {
  const branding = useBranding()
  return (
    <div className="surface-grid flex min-h-screen flex-col items-center justify-center gap-5 bg-background">
      <div className="flex items-center gap-3">
        <BrandMark size="lg" />
        <div>
          <div className="text-sm font-semibold">{branding.shortName || ' '}</div>
          <div className="text-[11px] text-muted-foreground">
            {branding.productName || '正在读取品牌清单…'}
          </div>
        </div>
      </div>
      {error ? (
        <div className="flex flex-col items-center gap-3">
          <div className="max-w-sm text-center text-xs text-destructive">{error}</div>
          {onRetry && (
            <Button variant="outline" size="sm" onClick={onRetry}>
              重新检测
            </Button>
          )}
        </div>
      ) : (
        <div className="w-56 space-y-2">
          <Progress value={66} className="h-1" />
          <div className="text-center text-[11px] text-muted-foreground">正在校验会话与安装状态…</div>
        </div>
      )}
    </div>
  )
}

function SessionExpiryWatcher() {
  const navigate = useNavigate()
  const refreshProfile = useAuthStore((state) => state.refreshProfile)
  const signOut = useAuthStore((state) => state.signOut)

  useEffect(() => {
    const handler = (event: Event) => {
      const reason = (event as CustomEvent<{ reason?: string }>).detail?.reason
      if (reason === 'PASSWORD_CHANGE_REQUIRED' || reason === 'PASSWORD_EXPIRED') {
        void refreshProfile()
        navigate('/change-password', { replace: true })
        return
      }
      void signOut({ silent: true }).then(() => navigate('/login?reason=expired', { replace: true }))
    }
    // OPS-03：业务接口返回 BUSINESS_INIT_REQUIRED 时统一跳转初始化向导
    const initHandler = () => {
      if (window.location.pathname !== '/system/business-init') {
        navigate('/system/business-init', { replace: true })
      }
    }
    window.addEventListener(SESSION_EXPIRED_EVENT, handler)
    window.addEventListener(BUSINESS_INIT_REQUIRED_EVENT, initHandler)
    return () => {
      window.removeEventListener(SESSION_EXPIRED_EVENT, handler)
      window.removeEventListener(BUSINESS_INIT_REQUIRED_EVENT, initHandler)
    }
  }, [navigate, refreshProfile, signOut])

  return null
}

function InstallGate({ status }: { status?: InstallStatus }) {
  if (status && !status.installed) return <Navigate to="/install" replace />
  return <Outlet />
}

function LayoutTokenSync() {
  const config = useLayoutConfig()
  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)')
    const apply = () => applyLayoutTokens(config, { reducedMotion: media.matches })
    apply()
    media.addEventListener('change', apply)
    return () => media.removeEventListener('change', apply)
  }, [config])
  return null
}

function AppRoutes() {
  const boot = useAuthStore((state) => state.boot)
  const booted = useAuthStore((state) => state.booted)
  const profile = useAuthStore((state) => state.profile)
  const loadBranding = useBrandingStore((state) => state.load)
  const canReadModules = profile?.permissions.includes('system:module:view') ?? false
  const registeredModules = useQuery({
    queryKey: ['modules'],
    queryFn: api.modules.list,
    enabled: Boolean(profile) && canReadModules,
    staleTime: 5 * 60_000,
  })
  // BL-023：业务模块路由由 GET /api/v1/modules 下发，新增模块无需改本文件
  const moduleRoutes = useMemo(
    () => buildModuleRoutes(registeredModules.data?.modules ?? [], profile?.permissions ?? []),
    [registeredModules.data, profile?.permissions],
  )
  const install = useQuery({
    queryKey: ['install', 'status'],
    queryFn: api.install.status,
    staleTime: 30_000,
    retry: 1,
  })

  useEffect(() => {
    void boot()
  }, [boot])

  useEffect(() => {
    void loadBranding()
  }, [loadBranding])

  const brandingLoaded = useBrandingStore((state) => state.loaded)

  if (install.isPending || !booted) {
    return <Splash />
  }

  if (install.isError) {
    return (
      <Splash
        error="无法获取安装状态，请确认服务端已启动（dev 环境由 Mock 提供）。"
        onRetry={() => void install.refetch()}
      />
    )
  }

  if (!brandingLoaded) {
    return <Splash />
  }

  return (
    <>
      <SessionExpiryWatcher />
      <Suspense fallback={<Splash />}>
        <Routes>
          <Route
            path="/install"
            element={<InstallPage status={install.data} onRefresh={() => void install.refetch()} />}
          />
          <Route
            path="/login"
            element={
              install.data && !install.data.installed ? (
                <Navigate to="/install" replace />
              ) : (
                <LoginPage allowPlaintext={install.data?.plaintextPasswordAllowed ?? false} />
              )
            }
          />
          <Route path="/change-password" element={<ChangePasswordPage />} />
          <Route path="/login/totp" element={<MfaChallengePage />} />
          <Route element={<InstallGate status={install.data} />}>
            <Route element={<AppLayout />}>
              <Route index element={<Navigate to="/dashboard" replace />} />
              <Route path="/dashboard" element={<DashboardPage />} />
              <Route path="/system/users" element={<UsersPage />} />
              <Route path="/system/roles" element={<RolesPage />} />
              <Route path="/system/roles/:id" element={<RoleDetailPage />} />
              <Route path="/system/menus" element={<MenusPage />} />
              <Route path="/system/departments" element={<DepartmentsPage />} />
              <Route path="/system/positions" element={<PositionsPage />} />
              <Route path="/system/sessions" element={<SessionsPage />} />
              <Route path="/system/mfa-policies" element={<MfaPoliciesPage />} />
              <Route path="/system/data-scope" element={<DataScopePage />} />
              <Route path="/system/account-governance" element={<AccountGovernancePage />} />
              <Route path="/compliance/baseline" element={<ComplianceBaselinePage />} />
              <Route path="/compliance/baseline/:id" element={<ComplianceAssessmentPage />} />
              <Route path="/system/config" element={<ConfigPage />} />
              <Route path="/system/database" element={<DatabaseSettingsPage />} />
              <Route path="/system/license" element={<LicensePage />} />
              <Route path="/audit/events" element={<AuditPage />} />
              <Route path="/audit/verify" element={<AuditVerifyPage />} />
              <Route path="/audit/archives" element={<AuditArchivePage />} />
              <Route path="/crypto/devices" element={<CryptoDevicesPage />} />
              <Route path="/crypto/certificates" element={<CryptoCertificatesPage />} />
              <Route path="/crypto/keys" element={<CryptoKeysPage />} />
              <Route path="/crypto/alerts" element={<CryptoAlertsPage />} />
              <Route path="/data/fields" element={<DataFieldsPage />} />
              <Route path="/data/masking" element={<DataMaskingPage />} />
              <Route path="/security/watermark" element={<WatermarkSettingsPage />} />
              <Route path="/system/dictionary" element={<DictionaryPage />} />
              <Route path="/system/files" element={<FilesPage />} />
              <Route path="/system/import-export" element={<ImportExportPage />} />
              <Route path="/system/layout" element={<LayoutSettingsPage />} />
              <Route path="/system/branding" element={<BrandingPage />} />
              <Route path="/system/business-init" element={<BusinessInitPage />} />
              <Route path="/profile" element={<ProfilePage />} />
              <Route path="/profile/workspace" element={<WorkspacePage />} />
              {moduleRoutes.map(({ path, component: ModulePageComponent }) => (
                <Route key={path} path={path} element={<ModulePageComponent />} />
              ))}
            </Route>
          </Route>
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </Suspense>
    </>
  )
}

function ThemedToaster() {
  const theme = useLayoutStore((state) => state.config.theme)
  return (
    <Toaster
      position="top-right"
      theme={theme}
      richColors
      closeButton
      toastOptions={{ style: { fontSize: '13px' } }}
    />
  )
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <BrowserRouter>
          <LayoutTokenSync />
          <AppRoutes />
        </BrowserRouter>
        <ThemedToaster />
      </TooltipProvider>
    </QueryClientProvider>
  )
}
