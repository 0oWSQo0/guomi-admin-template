import { download, request, requestConditional, upload } from './client'
import type {
  ArchiveNowResult,
  ArchivePolicy,
  ArchiveVerifyResult,
  AssessmentView,
  AuditAnchor,
  AuditArchive,
  AuditItem,
  AuditSummary,
  AuditVerifyResult,
  BrandManifest,
  BusinessInitStep,
  BusinessInitStepKey,
  BusinessInitView,
  ChangePasswordInput,
  ComplianceAssessment,
  ComplianceBaseline,
  ConfigItem,
  CreateExportRequestInput,
  CreateUserInput,
  CryptoAlert,
  CryptoAlertDetectResult,
  CryptoCertificate,
  CryptoCertificateUsage,
  CryptoDevice,
  CryptoDeviceProtocol,
  CryptoKey,
  CryptoKeyPurpose,
  CryptoStatus,
  DBInput,
  DBTestResult,
  DataFieldLevel,
  DataFieldPolicy,
  DataMaskingMode,
  DataScopeOverview,
  DatabaseEngine,
  DatabaseInstance,
  DatabaseMigrations,
  DatabaseRole,
  DatabaseTestResult,
  Department,
  Dictionary,
  DictionaryInput,
  DictionaryItem,
  DictionaryItemInput,
  EvidenceExportResult,
  EvidenceVerification,
  ExportRequest,
  ExportRequestList,
  ExportTemplate,
  FieldValidationResult,
  FileList,
  FileObject,
  GovernanceFinding,
  GovernanceHandleInput,
  GovernanceScanResult,
  ImportError,
  ImportJob,
  ImportJobList,
  InstallRunInput,
  InstallRunResult,
  InstallStatus,
  KeyRotationRequest,
  LayoutBootstrap,
  LayoutBootstrapLayout,
  LicenseView,
  LoginInput,
  LoginResult,
  MaskingPreviewResult,
  MaskingRule,
  MaskingRuleTarget,
  MenuNode,
  ModuleList,
  ModuleRouteList,
  PageResult,
  Position,
  Profile,
  RoleCatalog,
  RoleDataScope,
  RoleDataScopeInput,
  RoleInput,
  RoleLayoutView,
  RoleView,
  SessionView,
  TotpBindResult,
  TotpLoginInput,
  TotpSetup,
  TotpStatus,
  TotpUnbindInput,
  UpdateAssessmentItemInput,
  UpdateUserInput,
  UserStatus,
  UserView,
  VersionInfo,
  WatermarkEffective,
  WatermarkPolicy,
  WatermarkPolicyInput,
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
    totp: {
      status: () => request<TotpStatus>('/api/v1/auth/totp'),
      setup: () => request<TotpSetup>('/api/v1/auth/totp/setup', { method: 'POST' }),
      bind: (code: string) =>
        request<TotpBindResult>('/api/v1/auth/totp/bind', { method: 'POST', body: { code } }),
      unbind: (input: TotpUnbindInput) =>
        request<{ enabled: boolean }>('/api/v1/auth/totp', { method: 'DELETE', body: input }),
      login: (input: TotpLoginInput) =>
        request<LoginResult>('/api/v1/auth/login/totp', {
          method: 'POST',
          body: input,
          silentAuth: true,
        }),
    },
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
    setTotp: (id: number, required: boolean) =>
      request<RoleView>(`/api/v1/roles/${id}/totp`, { method: 'PUT', body: { required } }),
    getDataScope: (id: number) => request<RoleDataScope>(`/api/v1/roles/${id}/data-scope`),
    setDataScope: (id: number, input: RoleDataScopeInput) =>
      request<RoleDataScope>(`/api/v1/roles/${id}/data-scope`, { method: 'PUT', body: input }),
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
  authz: {
    scopes: () => request<DataScopeOverview>('/api/v1/authz/scopes'),
    relations: (roleId: number) =>
      request<Record<string, unknown>>('/api/v1/authz/relations', { query: { roleId } }),
    resources: () => request<{ items: Array<Record<string, unknown>>; total: number }>('/api/v1/authz/resources'),
    check: (permission: string) =>
      request<{ permission: string; allowed: boolean; roles: string[] }>('/api/v1/authz/check', {
        query: { permission },
      }),
  },
  governance: {
    scan: () => request<GovernanceScanResult>('/api/v1/accounts/governance/scan', { method: 'POST' }),
    findings: (query: { status?: string; page?: number; size?: number }) =>
      request<PageResult<GovernanceFinding>>('/api/v1/accounts/governance/findings', { query }),
    handle: (id: number, input: GovernanceHandleInput) =>
      request<GovernanceFinding>(`/api/v1/accounts/governance/${id}/handle`, {
        method: 'POST',
        body: input,
      }),
  },
  compliance: {
    baseline: () => request<ComplianceBaseline>('/api/v1/compliance/baseline'),
    assessments: {
      list: (query: { page?: number; size?: number }) =>
        request<PageResult<ComplianceAssessment>>('/api/v1/compliance/assessments', { query }),
      create: () =>
        request<AssessmentView>('/api/v1/compliance/assessments', { method: 'POST' }),
      get: (id: number) => request<AssessmentView>(`/api/v1/compliance/assessments/${id}`),
      updateItem: (id: number, itemId: number, input: UpdateAssessmentItemInput) =>
        request<AssessmentView['items'][number]>(
          `/api/v1/compliance/assessments/${id}/items/${itemId}`,
          { method: 'PUT', body: input },
        ),
      approveNa: (id: number, itemId: number, reason: string) =>
        request<AssessmentView['items'][number]>(
          `/api/v1/compliance/assessments/${id}/items/${itemId}/na-approve`,
          { method: 'POST', body: { reason } },
        ),
      collect: (id: number) =>
        request<Record<string, unknown>>(`/api/v1/compliance/assessments/${id}/collect`, {
          method: 'POST',
        }),
      complete: (id: number) =>
        request<AssessmentView>(`/api/v1/compliance/assessments/${id}/complete`, {
          method: 'POST',
        }),
      exportPackage: (id: number) =>
        request<EvidenceExportResult>(`/api/v1/compliance/assessments/${id}/package`),
    },
    verifyPackage: (input: EvidenceExportResult['package']) =>
      request<EvidenceVerification>('/api/v1/compliance/packages/verify', {
        method: 'POST',
        body: input,
      }),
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
    status: () => request<CryptoStatus>('/api/v1/crypto/status'),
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
          firmware?: string
          driver?: string
          sdk?: string
          clusterMode?: CryptoDevice['cluster']['mode']
        },
      ) => request<CryptoDevice>(`/api/v1/crypto/devices/${id}`, { method: 'PUT', body: input }),
      remove: (id: number) =>
        request<{ deleted: boolean }>(`/api/v1/crypto/devices/${id}`, { method: 'DELETE' }),
      test: (id: number) =>
        request<{ reachable: boolean; latencyMs: number; testedAt: string; message: string }>(
          `/api/v1/crypto/devices/${id}/test`,
          { method: 'POST' },
        ),
    },
    certificates: {
      list: (query?: { usage?: CryptoCertificateUsage; status?: string }) =>
        request<{ items: CryptoCertificate[] }>('/api/v1/crypto/certificates', { query }),
      expiring: () =>
        request<{ items: CryptoCertificate[]; warningDays: number }>(
          '/api/v1/crypto/certificates/expiring',
        ),
      import: (input: {
        name: string
        usage: CryptoCertificateUsage
        certPem: string
        chainPem?: string
        privateKeyPem?: string
      }) => request<CryptoCertificate>('/api/v1/crypto/certificates', { method: 'POST', body: input }),
      renew: (
        id: number,
        input: { certPem: string; chainPem?: string; privateKeyPem?: string; reason: string },
      ) => request<CryptoCertificate>(`/api/v1/crypto/certificates/${id}/renew`, {
        method: 'POST',
        body: input,
      }),
      revoke: (id: number, reason: string) =>
        request<{ revoked: boolean }>(`/api/v1/crypto/certificates/${id}/revoke`, {
          method: 'POST',
          body: { reason },
        }),
    },
    keys: {
      list: () => request<{ items: CryptoKey[] }>('/api/v1/crypto/keys'),
      generate: (purpose: CryptoKeyPurpose) =>
        request<CryptoKey>('/api/v1/crypto/keys', { method: 'POST', body: { purpose } }),
      rotate: (purpose: CryptoKeyPurpose) =>
        request<CryptoKey>(`/api/v1/crypto/keys/${encodeURIComponent(purpose)}/rotate`, {
          method: 'POST',
        }),
      archive: (purpose: CryptoKeyPurpose, version: number) =>
        request<CryptoKey>(
          `/api/v1/crypto/keys/${encodeURIComponent(purpose)}/${version}/archive`,
          { method: 'POST' },
        ),
      destroy: (purpose: CryptoKeyPurpose, version: number) =>
        request<{ destroyed: boolean }>(
          `/api/v1/crypto/keys/${encodeURIComponent(purpose)}/${version}/destroy`,
          { method: 'POST' },
        ),
      rotations: {
        list: (status?: string) =>
          request<KeyRotationRequest[]>('/api/v1/crypto/key-rotations', { query: { status } }),
        request: (purpose: CryptoKeyPurpose, reason: string) =>
          request<KeyRotationRequest>('/api/v1/crypto/key-rotations', {
            method: 'POST',
            body: { purpose, reason },
          }),
        approve: (id: number, comment: string) =>
          request<KeyRotationRequest>(`/api/v1/crypto/key-rotations/${id}/approve`, {
            method: 'POST',
            body: { comment },
          }),
        reject: (id: number, comment: string) =>
          request<KeyRotationRequest>(`/api/v1/crypto/key-rotations/${id}/reject`, {
            method: 'POST',
            body: { comment },
          }),
      },
    },
    alerts: {
      list: (query?: { status?: string; severity?: string; type?: string }) =>
        request<CryptoAlert[]>('/api/v1/crypto/alerts', { query }),
      detect: () =>
        request<CryptoAlertDetectResult>('/api/v1/crypto/alerts/detect', { method: 'POST' }),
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
        encrypted?: boolean
        algorithm?: DataFieldPolicy['algorithm']
        keyAlias?: string
        keyVersion?: number
        blindIndex?: boolean
        indexKeyAlias?: string
        maskRuleId?: number
        maskingMode?: DataMaskingMode
        status?: DataFieldPolicy['status']
      }) => request<DataFieldPolicy>('/api/v1/data/fields', { method: 'POST', body: input }),
      update: (
        id: number,
        input: {
          tableName?: string
          columnName?: string
          label?: string
          level?: DataFieldLevel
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
      remove: (id: number) =>
        request<{ deleted: boolean }>(`/api/v1/data/fields/${id}`, { method: 'DELETE' }),
      validate: (input: {
        tableName: string
        columnName: string
        label?: string
        level?: DataFieldLevel
        encrypted?: boolean
        algorithm?: DataFieldPolicy['algorithm']
        keyAlias?: string
        keyVersion?: number
        blindIndex?: boolean
        indexKeyAlias?: string
        maskRuleId?: number
        maskingMode?: DataMaskingMode
        status?: DataFieldPolicy['status']
      }) =>
        request<FieldValidationResult>('/api/v1/data/fields/validate', {
          method: 'POST',
          body: input,
        }),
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
          target?: MaskingRuleTarget
          pattern?: string
          maskExpr?: string
          mode?: DataMaskingMode
          enabled?: boolean
          appliesToRoles?: string[]
          exampleBefore?: string
          exampleAfter?: string
        },
      ) => request<MaskingRule>(`/api/v1/data/masking-rules/${id}`, { method: 'PUT', body: input }),
      remove: (id: number) =>
        request<{ deleted: boolean }>(`/api/v1/data/masking-rules/${id}`, { method: 'DELETE' }),
      preview: (input: {
        target: MaskingRuleTarget
        maskExpr?: string
        exampleBefore: string
        exampleAfter?: string
        mode?: DataMaskingMode
      }) =>
        request<MaskingPreviewResult>('/api/v1/data/masking-rules/preview', {
          method: 'POST',
          body: input,
        }),
    },
  },
  databases: {
    list: () => request<DatabaseInstance[]>('/api/v1/databases'),
    get: (id: number) => request<DatabaseInstance>(`/api/v1/databases/${id}`),
    create: (input: {
      name: string
      engine: DatabaseEngine
      role: DatabaseRole
      host: string
      port?: number
      database: string
      user: string
      password?: string
      maxOpen?: number
      maxIdle?: number
      readonly?: boolean
      encrypted?: boolean
      isDefault?: boolean
    }) => request<DatabaseInstance>('/api/v1/databases', { method: 'POST', body: input }),
    update: (
      id: number,
      input: {
        name?: string
        engine?: DatabaseEngine
        role?: DatabaseRole
        host?: string
        port?: number
        database?: string
        user?: string
        password?: string
        maxOpen?: number
        maxIdle?: number
        readonly?: boolean
        encrypted?: boolean
        isDefault?: boolean
      },
    ) => request<DatabaseInstance>(`/api/v1/databases/${id}`, { method: 'PUT', body: input }),
    remove: (id: number) =>
      request<{ deleted: boolean }>(`/api/v1/databases/${id}`, { method: 'DELETE' }),
    test: (id: number) =>
      request<DatabaseTestResult>(`/api/v1/databases/${id}/test`, { method: 'POST' }),
    migrations: (id: number) =>
      request<DatabaseMigrations>(`/api/v1/databases/${id}/migrations`),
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
    archives: {
      list: () => request<{ items: AuditArchive[] }>('/api/v1/audit/archives'),
      events: (
        id: number,
        query: { actor?: string; action?: string; from?: string; to?: string; page?: number; pageSize?: number },
      ) => request<PageResult<AuditItem>>(`/api/v1/audit/archives/${id}/events`, { query }),
      create: (before?: string) =>
        request<ArchiveNowResult>('/api/v1/audit/archives', {
          method: 'POST',
          body: before ? { before } : {},
        }),
      verify: (id: number) =>
        request<ArchiveVerifyResult>(`/api/v1/audit/archives/${id}/verify`, { method: 'POST' }),
      policy: {
        get: () => request<ArchivePolicy>('/api/v1/audit/archive-policy'),
        update: (input: {
          retentionDays: number
          autoArchive: boolean
          archiveHour: number
          maxBatch: number
        }) => request<ArchivePolicy>('/api/v1/audit/archive-policy', { method: 'PUT', body: input }),
      },
    },
  },
  exports: {
    templates: () => request<ExportTemplate[]>('/api/v1/exports/templates'),
    list: (query: { status?: string; mine?: boolean; owner?: string; page?: number; pageSize?: number }) =>
      request<ExportRequestList>('/api/v1/export-requests', {
        query: {
          status: query.status,
          mine: query.mine ? '1' : undefined,
          owner: query.owner,
          page: query.page,
          pageSize: query.pageSize,
        },
      }),
    get: (id: number) => request<ExportRequest>(`/api/v1/export-requests/${id}`),
    create: (input: CreateExportRequestInput) =>
      request<ExportRequest>('/api/v1/export-requests', { method: 'POST', body: input }),
    approve: (id: number, comment?: string) =>
      request<ExportRequest>(`/api/v1/export-requests/${id}/approve`, {
        method: 'POST',
        body: { comment },
      }),
    reject: (id: number, comment: string) =>
      request<ExportRequest>(`/api/v1/export-requests/${id}/reject`, {
        method: 'POST',
        body: { comment },
      }),
    download: (id: number) => download(`/api/v1/export-requests/${id}/download`),
  },
  watermark: {
    policies: () => request<WatermarkPolicy[]>('/api/v1/watermark-policy'),
    updatePolicy: (code: string, input: WatermarkPolicyInput) =>
      request<WatermarkPolicy>(`/api/v1/watermark-policy/${encodeURIComponent(code)}`, {
        method: 'PUT',
        body: input,
      }),
    effective: () => request<WatermarkEffective>('/api/v1/watermark/effective'),
  },
  dictionaries: {
    list: (query?: { keyword?: string; status?: string }) =>
      request<Dictionary[]>('/api/v1/dictionaries', { query }),
    get: (id: number) =>
      request<{ dictionary: Dictionary; items: DictionaryItem[] }>(`/api/v1/dictionaries/${id}`),
    create: (input: DictionaryInput) =>
      request<Dictionary>('/api/v1/dictionaries', { method: 'POST', body: input }),
    update: (id: number, input: DictionaryInput) =>
      request<Dictionary>(`/api/v1/dictionaries/${id}`, { method: 'PUT', body: input }),
    remove: (id: number) => request<{ deleted: boolean }>(`/api/v1/dictionaries/${id}`, { method: 'DELETE' }),
    items: (id: number) => request<DictionaryItem[]>(`/api/v1/dictionaries/${id}/items`),
    createItem: (id: number, input: DictionaryItemInput) =>
      request<DictionaryItem>(`/api/v1/dictionaries/${id}/items`, { method: 'POST', body: input }),
    updateItem: (id: number, itemId: number, input: DictionaryItemInput) =>
      request<DictionaryItem>(`/api/v1/dictionaries/${id}/items/${itemId}`, {
        method: 'PUT',
        body: input,
      }),
    removeItem: (id: number, itemId: number) =>
      request<{ deleted: boolean }>(`/api/v1/dictionaries/${id}/items/${itemId}`, { method: 'DELETE' }),
  },
  files: {
    list: (query: { keyword?: string; category?: string; page?: number; pageSize?: number }) =>
      request<FileList>('/api/v1/files', { query }),
    get: (id: number) => request<FileObject>(`/api/v1/files/${id}`),
    upload: (file: File, category: string) => {
      const form = new FormData()
      form.append('file', file)
      form.append('category', category)
      return upload<FileObject>('/api/v1/files', form)
    },
    remove: (id: number) => request<{ deleted: boolean }>(`/api/v1/files/${id}`, { method: 'DELETE' }),
    download: (id: number) => download(`/api/v1/files/${id}/download`),
  },
  imports: {
    list: (query: { page?: number; pageSize?: number }) =>
      request<ImportJobList>('/api/v1/imports', { query }),
    get: (id: number) => request<ImportJob>(`/api/v1/imports/${id}`),
    errors: (id: number, query: { page?: number; pageSize?: number }) =>
      request<{ total: number; page: number; size: number; items: ImportError[] }>(
        `/api/v1/imports/${id}/errors`,
        { query },
      ),
    create: (file: File, resource: string, dictionaryId?: number) => {
      const form = new FormData()
      form.append('file', file)
      form.append('resource', resource)
      if (dictionaryId) form.append('dictionaryId', String(dictionaryId))
      return upload<ImportJob>('/api/v1/imports', form)
    },
  },
  layouts: {
    /** 带 If-None-Match 的布局引导；304 时 notModified=true，不重绘 */
    bootstrap: (etag: string | null) =>
      requestConditional<LayoutBootstrap>('/api/v1/layout/bootstrap', etag),
    saveMine: (layout: LayoutBootstrapLayout) =>
      request<LayoutBootstrap>('/api/v1/layout/me', { method: 'PUT', body: { layout } }),
    resetMine: () => request<LayoutBootstrap>('/api/v1/layout/me', { method: 'DELETE' }),
    role: (id: number) => request<RoleLayoutView>(`/api/v1/roles/${id}/layout`),
    setRole: (id: number, layout: LayoutBootstrapLayout) =>
      request<RoleLayoutView>(`/api/v1/roles/${id}/layout`, { method: 'PUT', body: { layout } }),
    resetRole: (id: number) =>
      request<RoleLayoutView>(`/api/v1/roles/${id}/layout/reset`, { method: 'POST' }),
    resetUser: (userId: number) =>
      request<{ reset: boolean }>(`/api/v1/users/${userId}/layout`, { method: 'DELETE' }),
  },
  brand: {
    get: () => request<BrandManifest>('/api/v1/brand', { silentAuth: true }),
  },
  businessInit: {
    get: () => request<BusinessInitView>('/api/v1/business-init'),
    updateStep: (key: BusinessInitStepKey, input: { status: BusinessInitStep['status']; note?: string }) =>
      request<BusinessInitView>(`/api/v1/business-init/steps/${key}`, { method: 'PUT', body: input }),
    complete: () => request<BusinessInitView>('/api/v1/business-init/complete', { method: 'POST' }),
  },
  /** BL-023：已注册业务模块清单，前端菜单与路由据此自动挂载 */
  modules: {
    list: () => request<ModuleList>('/api/v1/modules'),
    routes: () => request<ModuleRouteList>('/api/v1/modules/routes'),
  },
}
