import { Toaster as Sonner, type ToasterProps } from 'sonner'

/**
 * shadcn 约定的 Toaster 封装：主题与通知位置统一在此处配置。
 * 页面内只调用 `toast()`，不各自挂载容器。
 */
function Toaster(props: ToasterProps) {
  return (
    <Sonner
      position="top-right"
      closeButton
      richColors
      toastOptions={{ style: { fontSize: '13px' } }}
      {...props}
    />
  )
}

export { Toaster }
