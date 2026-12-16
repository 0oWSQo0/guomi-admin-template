import { download, request } from './client'
import type {
  ArchiveNowResult,
  ArchivePolicy,
  ArchiveVerifyResult,
  BrandingSettings,
  CreateExportRequestInput,
  DictItem,
  DictType,
  ExampleAudit,
  ExampleContract,
  ExportRequest,
  ExportTask,
  FileObject,
  FilePolicy,
  LayoutConfigPatch,
  LayoutMe,
  LayoutOverview,
  OnboardingStepInput,
  OnboardingStepKey,
  OnboardingView,
  RoleLayoutView,
  TransferJob,
  TransferValidation,
  WatermarkPolicy,
  WatermarkPolicyInput,
  AuditAnchor,
  AuditArchive,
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
  CryptoKeyPurpose,
  CryptoStatus,
  DBInput,
  DBTestResult,
  DataFieldLevel,
  DataFieldPolicy,
  DataMaskingMode,
  DatabaseEngine,
  DatabaseInstance,
  DatabaseMigrations,
  DatabaseRole,
  DatabaseTestResult,
  Department,
  FieldValidationResult,
  InstallRunInput,
  InstallRunResult,
  InstallStatus,
  KeyRotationRequest,
  LicenseView,
  LoginInput,
  LoginResult,
  MaskingPreviewResult,
  MaskingRule,
  MaskingRuleTarget,
  MenuNode,
  PageResult,
  AssessmentView,
  ComplianceAssessment,
  ComplianceBaseline,
  DataScopeOverview,
  EvidenceExportResult,
  EvidenceVerification,
  GovernanceFinding,
  GovernanceHandleInput,
  GovernanceScanResult,
  RoleDataScope,
  RoleDataScopeInput,
  TotpBindResult,
  TotpLoginInput,
  TotpSetup,
  TotpStatus,
  TotpUnbindInput,
  UpdateAssessmentItemInput,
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
  exportApprovals: {
    requests: (query: { status?: string; keyword?: string; page?: number; pageSize?: number }) =>
      request<PageResult<ExportRequest>>('/api/v1/data/export-requests', { query }),
    create: (input: CreateExportRequestInput) =>
      request<ExportRequest>('/api/v1/data/export-requests', { method: 'POST', body: input }),
    approve: (id: number, note?: string) =>
      request<ExportRequest>(`/api/v1/data/export-requests/${id}/approve`, {
        method: 'POST',
        body: { note },
      }),
    reject: (id: number, reason: string) =>
      request<ExportRequest>(`/api/v1/data/export-requests/${id}/reject`, {
        method: 'POST',
        body: { reason },
      }),
    tasks: (query: { status?: string; keyword?: string; page?: number; pageSize?: number }) =>
      request<PageResult<ExportTask>>('/api/v1/data/export-tasks', { query }),
    downloadTask: (id: number) => download(`/api/v1/data/export-tasks/${id}/download`),
  },
  watermark: {
    policy: () => request<WatermarkPolicy>('/api/v1/system/watermark-policy'),
    update: (input: WatermarkPolicyInput) =>
      request<WatermarkPolicy>('/api/v1/system/watermark-policy', { method: 'PUT', body: input }),
  },
  dictionaries: {
    list: () => request<DictType[]>('/api/v1/dictionaries'),
    create: (input: Pick<DictType, 'code' | 'name' | 'category' | 'remark'>) =>
      request<DictType>('/api/v1/dictionaries', { method: 'POST', body: input }),
    update: (id: number, input: Pick<DictType, 'name' | 'category' | 'status' | 'remark'>) =>
      request<DictType>(`/api/v1/dictionaries/${id}`, { method: 'PUT', body: input }),
    remove: (id: number) => request<{ deleted: boolean }>(`/api/v1/dictionaries/${id}`, { method: 'DELETE' }),
    items: (id: number) => request<DictItem[]>(`/api/v1/dictionaries/${id}/items`),
    createItem: (id: number, input: Pick<DictItem, 'label' | 'value' | 'sort' | 'status' | 'remark'>) =>
      request<DictItem>(`/api/v1/dictionaries/${id}/items`, { method: 'POST', body: input }),
    updateItem: (id: number, input: Pick<DictItem, 'label' | 'value' | 'sort' | 'status' | 'remark'>) =>
      request<DictItem>(`/api/v1/dictionaries/items/${id}`, { method: 'PUT', body: input }),
    removeItem: (id: number) =>
      request<{ deleted: boolean }>(`/api/v1/dictionaries/items/${id}`, { method: 'DELETE' }),
  },
  files: {
    list: (query: { keyword?: string; category?: string; page?: number; pageSize?: number }) =>
      request<PageResult<FileObject>>('/api/v1/files', { query }),
    policy: () => request<FilePolicy>('/api/v1/files/policy'),
    upload: (input: { originalName: string; sizeBytes: number; category: string; mime?: string }) =>
      request<FileObject>('/api/v1/files', { method: 'POST', body: input }),
    remove: (id: number) => request<{ deleted: boolean }>(`/api/v1/files/${id}`, { method: 'DELETE' }),
    download: (id: number) => download(`/api/v1/files/${id}/download`),
  },
  transfers: {
    list: (query: { type?: string; status?: string; keyword?: string; page?: number; pageSize?: number }) =>
      request<PageResult<TransferJob>>('/api/v1/transfers', { query }),
    validate: (input: { type: 'import' | 'export'; resource: string; fileName: string; total: number }) =>
      request<TransferValidation>('/api/v1/transfers/validate', { method: 'POST', body: input }),
    create: (input: { type: 'import' | 'export'; resource: string; fileName: string; total: number }) =>
      request<TransferJob>('/api/v1/transfers', { method: 'POST', body: input }),
    errors: (id: number) => request<TransferJob['errors']>(`/api/v1/transfers/${id}/errors`),
  },
  branding: {
    get: () => request<BrandingSettings>('/api/v1/branding', { silentAuth: true }),
    update: (input: Omit<BrandingSettings, 'updatedBy' | 'updatedAt' | 'placeholder'>) =>
      request<BrandingSettings>('/api/v1/branding', { method: 'PUT', body: input }),
  },
  layouts: {
    overview: () => request<LayoutOverview>('/api/v1/layouts'),
    me: () => request<LayoutMe>('/api/v1/layouts/me'),
    setRole: (roleId: number, config: LayoutConfigPatch) =>
      request<RoleLayoutView>(`/api/v1/layouts/roles/${roleId}`, { method: 'PUT', body: { config } }),
    saveMine: (config: LayoutConfigPatch) =>
      request<LayoutMe>('/api/v1/layouts/me', { method: 'PUT', body: { config } }),
    resetUser: (userId: number) =>
      request<{ reset: boolean; userId: number }>(`/api/v1/layouts/users/${userId}/reset`, {
        method: 'POST',
        body: {},
      }),
  },
  onboarding: {
    get: () => request<OnboardingView>('/api/v1/onboarding'),
    saveStep: (key: OnboardingStepKey, input: OnboardingStepInput) =>
      request<OnboardingView>(`/api/v1/onboarding/steps/${key}`, { method: 'PUT', body: input }),
    complete: () =>
      request<OnboardingView>('/api/v1/onboarding/complete', { method: 'POST' }),
  },
  examples: {
    contracts: (query: { keyword?: string; status?: string; page?: number; pageSize?: number }) =>
      request<PageResult<ExampleContract>>('/api/v1/examples/contracts', { query }),
    create: (input: Pick<ExampleContract, 'title' | 'counterparty' | 'amount' | 'contactPhone' | 'level' | 'status'>) =>
      request<ExampleContract>('/api/v1/examples/contracts', { method: 'POST', body: input }),
    update: (id: number, input: Partial<Pick<ExampleContract, 'title' | 'counterparty' | 'amount' | 'contactPhone' | 'level' | 'status'>>) =>
      request<ExampleContract>(`/api/v1/examples/contracts/${id}`, { method: 'PUT', body: input }),
    audit: (id: number) => request<ExampleAudit[]>(`/api/v1/examples/contracts/${id}/audit`),
  },
}
