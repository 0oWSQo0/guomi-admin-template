import { Save } from 'lucide-react'
import { toast } from 'sonner'

import { SchemaForm, useSchemaForm, type Schema } from '@/components/schema-form'
import { Button } from '@/components/ui/button'

/**
 * BL-020 表单页模板（SYS-09 schema 驱动）：
 * 复制本文件到 src/pages/<YourFormPage>.tsx，只改 schema 与提交接口，
 * 不新增任何基座代码即可获得校验、错误提示与无障碍支持。
 */
const schema: Schema = {
  columns: 2,
  fields: [
    {
      name: 'name',
      label: '名称',
      type: 'input',
      required: true,
      minLength: 2,
      maxLength: 64,
      placeholder: '请输入名称',
    },
    {
      name: 'code',
      label: '编码',
      type: 'input',
      required: true,
      pattern: { value: '^[a-z][a-z0-9_]*$', message: '小写字母开头，仅含小写字母、数字与下划线' },
    },
    {
      name: 'category',
      label: '分类',
      type: 'select',
      required: true,
      options: [
        { value: 'business', label: '业务' },
        { value: 'system', label: '系统' },
      ],
    },
    { name: 'enabled', label: '启用', type: 'switch', description: '停用后不参与业务选项' },
    {
      name: 'description',
      label: '说明',
      type: 'textarea',
      maxLength: 200,
      span: 2,
      placeholder: '用途与约束',
    },
  ],
}

export function TemplateFormPage() {
  const form = useSchemaForm(schema, {
    name: '',
    code: '',
    category: 'business',
    enabled: true,
    description: '',
  })

  const submit = () => {
    if (!form.validate()) return
    // TODO 替换为真实接口，例如 api.yourResource.create(form.values)
    toast.success('表单校验通过，替换提交接口即可')
  }

  return (
    <form
      className="max-w-3xl space-y-4"
      onSubmit={(event) => {
        event.preventDefault()
        submit()
      }}
    >
      <SchemaForm schema={schema} form={form} idPrefix="template-form" />
      <div className="flex items-center gap-2">
        <Button type="submit" size="sm">
          <Save className="size-3.5" />
          保存
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => form.reset({ category: 'business', enabled: true })}
        >
          重置
        </Button>
      </div>
    </form>
  )
}
