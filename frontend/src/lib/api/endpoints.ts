import { download, request } from './client'
import type {
  ArchivePolicy,
  AuditAnchor,
  AuditArchiveBatch,
  AuditItem,
  AuditSummary,
  AuditVerifyResult,
  ChangePasswordInput,
  ConfigItem,
  CreateUserInput,
  CryptoAlert,
  CryptoCertificate,
  CryptoCertificateUsage,
  CryptoDevice,
  CryptoDeviceProtocol,
  CryptoKey,
  CryptoKeyLayer,
  CryptoKeyPurpose,
  DBInput,
  DBTestResult,
  DataFieldLevel,
  DataFieldPolicy,
  DataMaskingMode,
  DatabaseEngine,
  DatabaseInstance,
  DatabaseRole,
  Department,
  InstallRunInput,
  InstallRunResult,
  InstallStatus,
  LicenseView,
  LoginInput,
  LoginResult,
  MaskingRule,
  MaskingRuleTarget,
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
  crypto: {
    devices: {
      list: () => request<CryptoDevice[]>('/api/v1/crypto/devices'),
      get: (id: number) => request<CryptoDevice>(`/api/v1/crypto/devices/${id}`),
      create: (input: {
        name: string
        vendor: string
        model: string
        protocol: CryptoDeviceProtocol
        endpoint: string
        slotId: string
        poolSize: number
        timeoutMs: number
        retry: number
        sessionsMax: number
        keysMax: number
        firmware?: string
        driver?: string
        sdk?: string
        clusterMode?: CryptoDevice['cluster']['mode']
      }) => request<CryptoDevice>('/api/v1/crypto/devices', { method: 'POST', body: input }),
      update: (
        id: number,
        input: {
          name?: string
          vendor?: string
          model?: string
          protocol?: CryptoDeviceProtocol
          endpoint?: string
          slotId?: string
          enabled?: boolean
          poolSize?: number
          timeoutMs?: number
          retry?: number
          sessionsMax?: number
          keysMax?: number
        },
      ) => request<CryptoDevice>(`/api/v1/crypto/devices/${id}`, { method: 'PUT', body: input }),
      test: (id: number) =>
        request<{ reachable: boolean; latencyMs: number; testedAt: string; message: string }>(
          `/api/v1/crypto/devices/${id}/test`,
          { method: 'POST' },
        ),
    },
    certificates: {
      list: () => request<CryptoCertificate[]>('/api/v1/crypto/certificates'),
      import: (input: {
        name: string
        usage: CryptoCertificateUsage
        subjectCN: string
        issuerCN?: string
        keyAlias: string
        validFrom: string
        validTo: string
      }) => request<CryptoCertificate>('/api/v1/crypto/certificates', { method: 'POST', body: input }),
      renew: (id: number, validTo: string) =>
        request<CryptoCertificate>(`/api/v1/crypto/certificates/${id}/renew`, {
          method: 'POST',
          body: { validTo },
        }),
      revoke: (id: number, reason: string) =>
        request<CryptoCertificate>(`/api/v1/crypto/certificates/${id}/revoke`, {
          method: 'POST',
          body: { reason },
        }),
    },
    keys: {
      list: () => request<CryptoKey[]>('/api/v1/crypto/keys'),
      generate: (input: {
        alias: string
        layer: CryptoKeyLayer
        purpose: CryptoKeyPurpose
        algorithm: CryptoKey['algorithm']
        deviceId: number
      }) => request<CryptoKey>('/api/v1/crypto/keys', { method: 'POST', body: input }),
      rotate: (id: number, reviewer: string) =>
        request<CryptoKey>(`/api/v1/crypto/keys/${id}/rotate`, { method: 'POST', body: { reviewer } }),
      archive: (id: number) =>
        request<CryptoKey>(`/api/v1/crypto/keys/${id}/archive`, { method: 'POST' }),
      destroy: (id: number) =>
        request<CryptoKey>(`/api/v1/crypto/keys/${id}/destroy`, { method: 'POST' }),
    },
    alerts: {
      list: () => request<CryptoAlert[]>('/api/v1/crypto/alerts'),
      ack: (id: number) => request<CryptoAlert>(`/api/v1/crypto/alerts/${id}/ack`, { method: 'POST' }),
      close: (id: number) =>
        request<CryptoAlert>(`/api/v1/crypto/alerts/${id}/close`, { method: 'POST' }),
    },
  },
  data: {
    fields: {
      list: () => request<DataFieldPolicy[]>('/api/v1/data/fields'),
      create: (input: {
        tableName: string
        columnName: string
        label: string
        level: DataFieldLevel
        encrypted: boolean
        algorithm: DataFieldPolicy['algorithm']
        keyAlias?: string
        keyVersion?: number
        blindIndex: boolean
        indexKeyAlias?: string
        maskingMode: DataMaskingMode
      }) => request<DataFieldPolicy>('/api/v1/data/fields', { method: 'POST', body: input }),
      update: (
        id: number,
        input: {
          encrypted?: boolean
          algorithm?: DataFieldPolicy['algorithm']
          keyAlias?: string
          keyVersion?: number
          blindIndex?: boolean
          indexKeyAlias?: string
          maskRuleId?: number
          maskingMode?: DataMaskingMode
          status?: DataFieldPolicy['status']
        },
      ) => request<DataFieldPolicy>(`/api/v1/data/fields/${id}`, { method: 'PUT', body: input }),
    },
    maskingRules: {
      list: () => request<MaskingRule[]>('/api/v1/data/masking-rules'),
      create: (input: {
        name: string
        target: MaskingRuleTarget
        pattern: string
        maskExpr: string
        exampleBefore?: string
        exampleAfter?: string
        appliesToRoles: string[]
        mode: DataMaskingMode
        enabled: boolean
      }) => request<MaskingRule>('/api/v1/data/masking-rules', { method: 'POST', body: input }),
      update: (
        id: number,
        input: {
          name?: string
          pattern?: string
          maskExpr?: string
          mode?: DataMaskingMode
          enabled?: boolean
          appliesToRoles?: string[]
          exampleBefore?: string
          exampleAfter?: string
        },
      ) => request<MaskingRule>(`/api/v1/data/masking-rules/${id}`, { method: 'PUT', body: input }),
    },
  },
  databases: {
    list: () => request<DatabaseInstance[]>('/api/v1/databases'),
    create: (input: {
      name: string
      engine: DatabaseEngine
      role: DatabaseRole
      host: string
      port?: number
      database: string
      user: string
      maxOpen?: number
      maxIdle?: number
      readonly?: boolean
      encrypted?: boolean
    }) => request<DatabaseInstance>('/api/v1/databases', { method: 'POST', body: input }),
    update: (
      id: number,
      input: {
        name?: string
        host?: string
        port?: number
        database?: string
        user?: string
        maxOpen?: number
        maxIdle?: number
        readonly?: boolean
        encrypted?: boolean
      },
    ) => request<DatabaseInstance>(`/api/v1/databases/${id}`, { method: 'PUT', body: input }),
    test: (id: number) =>
      request<{
        reachable: boolean
        latencyMs: number
        serverVersion: string
        charset: string
        testedAt: string
        message?: string
      }>(`/api/v1/databases/${id}/test`, { method: 'POST' }),
  },
  audit: {
    list: (query: {      actor?: string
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
    archivePolicy: {
      get: () => request<ArchivePolicy>('/api/v1/audit/archive/policy'),
      update: (input: {
        retentionDays: number
        destination: ArchivePolicy['destination']
        schedule: string
        enabled: boolean
        encrypted: boolean
      }) => request<ArchivePolicy>('/api/v1/audit/archive/policy', { method: 'PUT', body: input }),
    },
    archives: {
      list: () => request<AuditArchiveBatch[]>('/api/v1/audit/archives'),
      run: () => request<AuditArchiveBatch>('/api/v1/audit/archives', { method: 'POST' }),
      verify: (id: number) =>
        request<{ valid: boolean; checked: number; verifiedAt: string }>(
          `/api/v1/audit/archives/${id}/verify`,
          { method: 'POST' },
        ),
      restore: (id: number) =>
        request<AuditArchiveBatch>(`/api/v1/audit/archives/${id}/restore`, { method: 'POST' }),
    },
  },
}
