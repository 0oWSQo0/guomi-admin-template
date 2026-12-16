import type { WatermarkPolicy, WatermarkScope } from '@/lib/api/types'

/** 当前路径命中的敏感页面水印范围（UI-07 / P-01）。 */
export function matchedWatermarkScope(
  policy: WatermarkPolicy | null | undefined,
  pathname: string,
): WatermarkScope | undefined {
  if (!policy?.enabled) return undefined
  return policy.scopes.find(
    (scope) =>
      scope.enabled &&
      (pathname === scope.pathPrefix || pathname.startsWith(`${scope.pathPrefix}/`)),
  )
}

/** 敏感页面强制水印：用户设置无法关闭。 */
export function isWatermarkForced(
  policy: WatermarkPolicy | null | undefined,
  pathname: string,
): boolean {
  if (!policy?.forced) return false
  return Boolean(matchedWatermarkScope(policy, pathname))
}

export function watermarkFields(
  fields: string[],
  profile: { displayName: string; username: string } | null,
  at: Date,
  extra?: { ip?: string; traceId?: string },
): string {
  const time = at.toISOString().slice(0, 19).replace('T', ' ')
  const map: Record<string, string> = {
    name: profile?.displayName ?? '',
    account: profile?.username ?? '',
    time,
    ip: extra?.ip ?? '',
    traceId: extra?.traceId ?? '',
  }
  return fields
    .map((field) => map[field])
    .filter(Boolean)
    .join(' · ')
}
