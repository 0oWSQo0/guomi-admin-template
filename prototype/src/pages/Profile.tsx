import { useState } from 'react'
import { KeyRound, Laptop, ShieldCheck, Smartphone } from 'lucide-react'
import { PageHeader } from '../components/PageHeader'
import { KV, Section, ToggleRow } from '../components/settings'
import { useToast } from '../components/toast'
import {
  Badge,
  Button,
  Input,
  Segmented,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '../components/ui'
import { getCurrentUser } from '../lib/mock'

const LOGINS = [
  { time: '12-15 08:31', ip: '10.20.3.21', client: 'Chrome 131 / 麒麟 V10', result: '成功', factor: '口令' },
  { time: '12-14 19:02', ip: '10.20.3.21', client: 'Chrome 131 / 麒麟 V10', result: '成功', factor: '口令' },
  { time: '12-14 09:11', ip: '10.20.3.21', client: 'Chrome 131 / 麒麟 V10', result: '成功', factor: '口令' },
  { time: '12-13 21:40', ip: '10.20.9.8', client: 'Chrome 130 / Windows 11', result: '失败', factor: '口令（第 2 次）' },
]

export function ProfilePage({ tab, go }: { tab: 'profile' | 'security'; go: (p: string) => void }) {
  const toast = useToast()
  const me = getCurrentUser()
  const [editing, setEditing] = useState(false)
  const [form, setForm] = useState({
    name: me.name,
    email: 'zhang.my@example.gov.cn',
    phone: '13800001111',
    org: '平台研发中心 / 安全组',
    title: '系统管理员',
  })

  return (
    <>
      <PageHeader
        title={tab === 'profile' ? '个人资料' : '账号安全'}
        desc={
          tab === 'profile'
            ? 'SYS-02 / N06 · 个人资料维护；账号、角色、组织由管理员维护，本人不可改。'
            : 'AUTH-02 / AUTH-04 / N06 · 口令、双因子、会话与登录记录。安全项与全局策略同源。'
        }
        badge={<Badge variant="outline">PN-SYS-05</Badge>}
        actions={
          <Segmented
            size="sm"
            value={tab}
            onChange={(v) => go(v === 'profile' ? '/profile' : '/profile/security')}
            options={[
              { value: 'profile', label: '个人资料' },
              { value: 'security', label: '账号安全' },
            ]}
          />
        }
      />

      {tab === 'profile' ? (
        <div className="grid gap-3 lg:grid-cols-[280px_minmax(0,1fr)]">
          <Section title="账号" bodyClassName="space-y-3">
            <div className="flex items-center gap-3">
              <div className="grid size-12 place-items-center rounded-full bg-brandweak text-[18px] font-semibold text-brand">
                {form.name[0]}
              </div>
              <div>
                <div className="text-[14px] font-medium text-ink">{form.name}</div>
                <div className="text-[11.5px] text-muted">{me.account} · {me.roleName}</div>
              </div>
            </div>
            <div className="space-y-2 border-t border-line pt-3">
              <KV k="账号" v={me.account} mono />
              <KV k="角色" v={<Badge variant="brand">{me.roleName}</Badge>} />
              <KV k="数据范围" v="本部门及下级（dept_sub）" />
              <KV k="状态" v={<span className="text-[color:var(--ok)]">正常</span>} />
              <KV k="最后登录" v="12-15 08:31 · 10.20.3.21" />
            </div>
            <Button size="sm" variant="outline" className="w-full" onClick={() => go('/profile/security')}>
              账号安全设置
            </Button>
          </Section>

          <Section
            title="基本信息"
            desc="邮箱与手机号用于安全通知；变更需二次验证"
            extra={
              editing ? (
                <div className="flex gap-2">
                  <Button size="xs" variant="ghost" onClick={() => setEditing(false)}>取消</Button>
                  <Button size="xs" onClick={() => { setEditing(false); toast('个人资料已保存（已记审计）') }}>保存</Button>
                </div>
              ) : (
                <Button size="xs" variant="outline" onClick={() => setEditing(true)}>编辑</Button>
              )
            }
          >
            <div className="grid gap-3 md:grid-cols-2">
              {[
                ['姓名', 'name'],
                ['邮箱', 'email'],
                ['手机号', 'phone'],
                ['岗位', 'title'],
              ].map(([label, key]) => (
                <label key={key} className="block">
                  <span className="mb-1 block text-[12px] text-ink2">{label}</span>
                  <Input
                    value={form[key as keyof typeof form]}
                    readOnly={!editing || key === 'name'}
                    onChange={(e) => setForm({ ...form, [key]: e.target.value })}
                  />
                </label>
              ))}
              <label className="block md:col-span-2">
                <span className="mb-1 block text-[12px] text-ink2">所属组织</span>
                <Input value={form.org} readOnly />
              </label>
            </div>
            <div className="text-[11px] text-muted2">账号、所属组织、角色由管理员在用户管理中维护；本人只可改姓名、邮箱、手机号与岗位。</div>
          </Section>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="grid gap-3 md:grid-cols-3">
            <Section title="登录口令" desc="90 天强制更换；最近 5 次不重复">
              <KV k="上次修改" v="2026-10-02" />
              <KV k="到期时间" v="2026-12-31（16 天后）" />
              <Button size="sm" variant="outline" onClick={() => go('/force-password')}>
                <KeyRound size={12} /> 修改口令
              </Button>
            </Section>
            <Section title="双因子" desc="V1.0 口令为默认；证书/UKey 实机 V1.1">
              <KV k="当前因子" v="口令" />
              <KV k="证书/UKey" v={<Badge variant="warn">接口占位</Badge>} />
              <KV k="TOTP / 推送" v={<Badge variant="outline">待 P-03</Badge>} />
            </Section>
            <Section title="安全状态" desc="风险提示">
              <div className="space-y-1.5 text-[12px]">
                <div className="flex items-center gap-1.5 text-[color:var(--ok)]"><ShieldCheck size={13} /> 口令强度符合策略</div>
                <div className="flex items-center gap-1.5 text-[color:var(--warn)]"><Smartphone size={13} /> 未绑定双因子（V1.0 允许）</div>
                <div className="flex items-center gap-1.5 text-muted"><Laptop size={13} /> 当前 1 个活跃会话（上限 3）</div>
              </div>
              <Button size="sm" variant="ghost" onClick={() => go('/session')}>查看在线会话</Button>
            </Section>
          </div>

          <Section title="安全通知" desc="安全事件与异地登录提醒">
            <ToggleRow label="登录异常提醒" hint="异地登录、连续失败、强制下线时发送站内信" checked onChange={() => {}} />
            <ToggleRow label="口令到期提醒" hint="到期前 7 / 1 天提醒" checked onChange={() => {}} />
          </Section>

          <Section title="最近登录" desc="认证日志（AUTH-08）的个人视图，完整记录在审计中心">
            <div className="overflow-hidden rounded-[8px] border border-line">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-[130px]">时间</TableHead>
                    <TableHead className="w-[130px]">IP</TableHead>
                    <TableHead>终端</TableHead>
                    <TableHead className="w-[130px]">因子</TableHead>
                    <TableHead className="w-[80px]">结果</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {LOGINS.map((l) => (
                    <TableRow key={l.time}>
                      <TableCell className="text-[11.5px] text-ink2">{l.time}</TableCell>
                      <TableCell className="font-mono text-[11px] text-muted">{l.ip}</TableCell>
                      <TableCell className="text-[11.5px] text-muted">{l.client}</TableCell>
                      <TableCell className="text-[11.5px] text-muted">{l.factor}</TableCell>
                      <TableCell>
                        <Badge variant={l.result === '成功' ? 'ok' : 'danger'}>{l.result}</Badge>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </Section>
        </div>
      )}
    </>
  )
}
