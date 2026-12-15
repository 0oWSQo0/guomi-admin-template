import { download, request } from './client'
import type {
  AuditAnchor,
  AuditItem,
  AuditSummary,
  AuditVerifyResult,
  ChangePasswordInput,
  ConfigItem,
  CreateUserInput,
  DBInput,
  DBTestResult,
  Department,
  InstallRunInput,
  InstallRunResult,
  InstallStatus,
  LicenseView,
  LoginInput,
  LoginResult,
  MenuNode,
  PageResult,
  Position,
  Profile,
  RoleCatalog,
  RoleInput,
  RoleView,
  SessionView,
  UpdateUserInput,
  UserStatus,
  UserView,
  VersionInfo,
} from './types'

type ListQuery = {
  page?: number
  pageSize?: number
  keyword?: string
  status?: string
  deptId?: number
  userId?: number
}

export const api = {
  install: {
    status: () => request<InstallStatus>('/install/status', { silentAuth: true }),
    verifyToken: (token: string) =>
      request<{ valid: boolean }>('/install/token/verify', {
        method: 'POST',
        body: { token },
        silentAuth: true,
      }),
    testDb: (token: string, db: DBInput) =>
      request<DBTestResult>('/install/test-db', {
        method: 'POST',
        body: { token, db },
        silentAuth: true,
      }),
    run: (input: InstallRunInput) =>
      request<InstallRunResult>('/install/run', {
        method: 'POST',
        body: input,
        silentAuth: true,
      }),
  },
  version: () => request<VersionInfo>('/api/v1/version', { silentAuth: true }),
  auth: {
    sm2PublicKey: () =>
      request<{ algorithm: string; publicKey: string }>('/api/v1/auth/sm2-public-key', {
        silentAuth: true,
      }),
    login: (input: LoginInput) =>
      request<LoginResult>('/api/v1/auth/login', { method: 'POST', body: input, silentAuth: true }),
    logout: () => request<{ loggedOut: boolean }>('/api/v1/auth/logout', { method: 'POST' }),
    me: (silentAuth = false) => request<Profile>('/api/v1/auth/me', { silentAuth }),
    changePassword: (input: ChangePasswordInput) =>
      request<{ changed: boolean }>('/api/v1/auth/password/change', {
        method: 'POST',
        body: input,
      }),
    completeBootstrap: () =>
      request<{ bootstrapCompleted: boolean }>('/api/v1/system/bootstrap/complete', {
        method: 'POST',
      }),
  },
  menus: {
    mine: () => request<MenuNode[]>('/api/v1/menus/mine'),
    all: () => request<MenuNode[]>('/api/v1/menus'),
  },
  users: {
    list: (query: ListQuery) =>
      request<PageResult<UserView>>('/api/v1/users', {
        query: {
          keyword: query.keyword,
          status: query.status,
          deptId: query.deptId,
          page: query.page,
          pageSize: query.pageSize,
        },
      }),
    get: (id: number) => request<UserView>(`/api/v1/users/${id}`),
    create: (input: CreateUserInput) => request<UserView>('/api/v1/users', { method: 'POST', body: input }),
    update: (id: number, input: UpdateUserInput) =>
      request<UserView>(`/api/v1/users/${id}`, { method: 'PUT', body: input }),
    setStatus: (id: number, status: UserStatus) =>
      request<{ updated: boolean }>(`/api/v1/users/${id}/status`, {
        method: 'PUT',
        body: { status },
      }),
    resetPassword: (id: number, passwordCipher: string) =>
      request<{ reset: boolean }>(`/api/v1/users/${id}/reset-password`, {
        method: 'POST',
        body: { passwordCipher },
      }),
    assignRoles: (id: number, roleIds: number[]) =>
      request<{ updated: boolean }>(`/api/v1/users/${id}/roles`, {
        method: 'PUT',
        body: { roleIds },
      }),
  },
  roles: {
    list: () => request<RoleView[]>('/api/v1/roles'),
    catalog: () => request<RoleCatalog>('/api/v1/roles/catalog'),
    get: (id: number) => request<RoleView>(`/api/v1/roles/${id}`),
    create: (input: RoleInput) => request<RoleView>('/api/v1/roles', { method: 'POST', body: input }),
    update: (id: number, input: RoleInput) =>
      request<RoleView>(`/api/v1/roles/${id}`, { method: 'PUT', body: input }),
    remove: (id: number) => request<{ deleted: boolean }>(`/api/v1/roles/${id}`, { method: 'DELETE' }),
    setPermissions: (id: number, permissions: string[]) =>
      request<{ updated: boolean }>(`/api/v1/roles/${id}/permissions`, {
        method: 'PUT',
        body: { permissions },
      }),
    setMenus: (id: number, menuIds: number[]) =>
      request<{ updated: boolean }>(`/api/v1/roles/${id}/menus`, {
        method: 'PUT',
        body: { menuIds },
      }),
  },
  departments: {
    list: () => request<Department[]>('/api/v1/departments'),
    create: (input: { parentId: number; name: string; code?: string; leader: string; sort: number }) =>
      request<Department>('/api/v1/departments', { method: 'POST', body: input }),
    update: (id: number, input: { name: string; leader: string; sort: number; parentId?: number }) =>
      request<Department>(`/api/v1/departments/${id}`, { method: 'PUT', body: input }),
    remove: (id: number) => request<{ deleted: boolean }>(`/api/v1/departments/${id}`, { method: 'DELETE' }),
  },
  positions: {
    list: () => request<Position[]>('/api/v1/positions'),
    create: (input: { deptId: number; name: string; code: string; sort: number }) =>
      request<Position>('/api/v1/positions', { method: 'POST', body: input }),
    update: (id: number, input: { deptId: number; name: string; sort: number }) =>
      request<Position>(`/api/v1/positions/${id}`, { method: 'PUT', body: input }),
    remove: (id: number) => request<{ deleted: boolean }>(`/api/v1/positions/${id}`, { method: 'DELETE' }),
  },
  sessions: {
    list: (query: { userId?: number; page?: number; pageSize?: number }) =>
      request<PageResult<SessionView>>('/api/v1/sessions', { query }),
    revoke: (id: number) => request<{ revoked: boolean }>(`/api/v1/sessions/${id}`, { method: 'DELETE' }),
  },
  config: {
    list: () => request<ConfigItem[]>('/api/v1/config'),
    update: (key: string, value: string) =>
      request<{ updated: boolean }>(`/api/v1/config/${encodeURIComponent(key)}`, {
        method: 'PUT',
        body: { value },
      }),
  },
  license: {
    get: () => request<LicenseView>('/api/v1/license'),
    import: (input: {
      licenseType: string
      licensedTo: string
      maxUsers: number
      expiresAt?: string
      licenseKey: string
    }) => request<LicenseView>('/api/v1/license', { method: 'POST', body: input }),
  },
  audit: {
    list: (query: {
      actor?: string
      action?: string
      result?: string
      riskLevel?: string
      traceId?: string
      from?: string
      to?: string
      page?: number
      pageSize?: number
    }) => request<PageResult<AuditItem>>('/api/v1/audit/events', { query }),
    get: (eventId: string) => request<AuditItem>(`/api/v1/audit/events/${eventId}`),
    verify: (fromSeq?: number, toSeq?: number) =>
      request<AuditVerifyResult>('/api/v1/audit/verify', {
        method: 'POST',
        body: { fromSeq, toSeq },
      }),
    anchors: () => request<AuditAnchor[]>('/api/v1/audit/anchors'),
    summary: () => request<AuditSummary>('/api/v1/audit/summary'),
    exportSample: (from?: string, to?: string) => download('/api/v1/audit/export', { from, to }),
  },
}
