import { Bookmark, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import {
  deleteSavedView,
  listSavedViewsForPage,
  saveSavedView,
  type SavedViewState,
} from '@/lib/saved-views'
import { useAuthStore } from '@/stores/auth'

/**
 * SYS-08：列表页的个人视图入口。保存当前筛选/分页，选择即应用。
 * 状态由页面提供，组件只负责存取与回填。
 */
export function SavedViewBar({
  pageKey,
  pageTitle,
  path,
  state,
  onApply,
}: {
  pageKey: string
  pageTitle: string
  path: string
  state: SavedViewState
  onApply: (state: SavedViewState) => void
}) {
  const username = useAuthStore((profile) => profile.profile?.username) ?? ''
  const [views, setViews] = useState(() => (username ? listSavedViewsForPage(username, pageKey) : []))
  const [selected, setSelected] = useState('')
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')

  if (!username) return null

  const refresh = () => setViews(listSavedViewsForPage(username, pageKey))

  const apply = (id: string) => {
    const view = views.find((item) => item.id === id)
    if (!view) return
    setSelected(id)
    onApply(view.state)
    toast.success(`已应用视图「${view.name}」`)
  }

  const save = () => {
    const trimmed = name.trim()
    if (!trimmed) return
    const view = saveSavedView(username, {
      name: trimmed,
      pageKey,
      pageTitle,
      path,
      state,
    })
    refresh()
    setSelected(view.id)
    setOpen(false)
    setName('')
    toast.success(`已保存个人视图「${view.name}」`, { description: '同名视图会覆盖，仅当前账号可见' })
  }

  const remove = () => {
    if (!selected) return
    deleteSavedView(username, selected)
    setSelected('')
    refresh()
    toast.success('视图已删除')
  }

  return (
    <div className="flex items-center gap-1.5">
      <Select value={selected} onValueChange={apply} disabled={views.length === 0}>
        <SelectTrigger className="h-8 w-40 text-[12px]" aria-label="个人视图">
          <SelectValue placeholder={views.length === 0 ? '暂无视图' : '选择个人视图'} />
        </SelectTrigger>
        <SelectContent>
          {views.map((view) => (
            <SelectItem key={view.id} value={view.id}>
              {view.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
        <Bookmark className="size-3.5" />
        保存视图
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="删除当前视图"
        disabled={!selected}
        onClick={remove}
      >
        <Trash2 className="size-3.5" />
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>保存个人视图</DialogTitle>
            <DialogDescription>保存{pageTitle}当前的筛选与分页，仅当前账号可见。</DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="saved-view-name" className="text-[11px] text-muted-foreground">
              视图名称
            </Label>
            <Input
              id="saved-view-name"
              value={name}
              placeholder="如：待我审批-最近一周"
              onChange={(event) => setName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') save()
              }}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setOpen(false)}>
              取消
            </Button>
            <Button size="sm" disabled={!name.trim()} onClick={save}>
              保存
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
