import { BadgeCheck, Fingerprint, KeyRound, LockKeyhole, ShieldCheck, UserRound } from 'lucide-react'
import { Link } from 'react-router-dom'

import { KeyValue } from '@/components/common/brand'
import { Reveal } from '@/components/motion'
import { MfaPanel } from '@/components/security/MfaPanel'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Separator } from '@/components/ui/separator'
import { formatDateTime } from '@/lib/utils'
import { useAuthStore } from '@/stores/auth'

export function ProfilePage() {
  const profile = useAuthStore((state) => state.profile)!
  const idleMinutes = useAuthStore((state) => state.idleMinutes)
  const expiresAt = useAuthStore((state) => state.expiresAt)

  return (
    <div className="space-y-5">
      <div className="flex justify-end">
        <Button variant="outline" size="sm" asChild>
          <Link to="/change-password">
            <KeyRound className="size-3.5" />
            修改口令
          </Link>
        </Button>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Reveal className="lg:col-span-2">
          <Card className="h-full">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-sm">
                <UserRound className="size-4 text-primary" />
                账号信息
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-1">
              <KeyValue label="账号">{profile.username}</KeyValue>
              <Separator />
              <KeyValue label="姓名">{profile.displayName}</KeyValue>
              <Separator />
              <KeyValue label="角色">
                <span className="flex flex-wrap justify-end gap-1">
                  {profile.roles.length === 0 && <span className="text-muted-foreground">未分配</span>}
                  {profile.roles.map((role) => (
                    <Badge key={role.id} variant="secondary" className="font-normal">
                      {role.name}
                    </Badge>
                  ))}
                </span>
              </KeyValue>
              <Separator />
              <KeyValue label="邮箱">{profile.email || '—'}</KeyValue>
              <Separator />
              <KeyValue label="手机号">{profile.phone || '—'}</KeyValue>
              <Separator />
              <KeyValue label="最近登录">{formatDateTime(profile.lastLoginAt)}</KeyValue>
              <Separator />
              <KeyValue label="账号状态">
                <Badge variant={profile.status === 'active' ? 'success' : 'warning'}>
                  {profile.status === 'active' ? '正常' : profile.status}
                </Badge>
              </KeyValue>
            </CardContent>
          </Card>
        </Reveal>

        <Reveal delay={0.06}>
          <Card className="h-full">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-sm">
                <ShieldCheck className="size-4 text-primary" />
                安全状态
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              <div className="flex items-start gap-2 rounded-lg bg-muted/50 p-2.5">
                <LockKeyhole className="mt-0.5 size-4 text-success" />
                <div className="text-[11px]">
                  <div className="font-medium">口令有效期</div>
                  <div className="text-muted-foreground">
                    到期时间 {formatDateTime(profile.passwordExpiresAt)}
                  </div>
                </div>
              </div>
              <div className="flex items-start gap-2 rounded-lg bg-muted/50 p-2.5">
                <Fingerprint className="mt-0.5 size-4 text-success" />
                <div className="text-[11px]">
                  <div className="font-medium">传输加密</div>
                  <div className="text-muted-foreground">SM2 加密提交，请求体与日志无明文</div>
                </div>
              </div>
              <div className="flex items-start gap-2 rounded-lg bg-muted/50 p-2.5">
                <BadgeCheck className="mt-0.5 size-4 text-info" />
                <div className="text-[11px]">
                  <div className="font-medium">会话</div>
                  <div className="text-muted-foreground">
                    空闲 {idleMinutes} 分钟锁定 · 当前会话到期 {formatDateTime(expiresAt)}
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </Reveal>
      </div>

      <Reveal delay={0.08}>
        <MfaPanel />
      </Reveal>

      <Reveal delay={0.1}>
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">当前权限码（只读）</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-1.5">
            {profile.permissions.length === 0 && (
              <span className="text-[12px] text-muted-foreground">未授予任何管理权限。</span>
            )}
            {profile.permissions.map((permission) => (
              <code
                key={permission}
                className="rounded border border-border bg-muted/60 px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground"
              >
                {permission}
              </code>
            ))}
          </CardContent>
        </Card>
      </Reveal>
    </div>
  )
}
