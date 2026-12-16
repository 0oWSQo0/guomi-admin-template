/**
 * 水印文案（UI-07 / P-01）：字段集合由 /watermark/effective 下发的
 * WatermarkEffective.fields 决定，前端不自行增减。
 */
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

export const WATERMARK_FIELD_LABELS: Record<string, string> = {
  name: '姓名',
  account: '账号',
  time: '时间',
  dept: '部门',
  ip: 'IP',
  traceId: 'TraceId',
}
