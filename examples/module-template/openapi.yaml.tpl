  # 先合并列表与创建，保证契约测试通过；其余 path 按实现逐个补齐。
  /api/v1/__module__/records:
    get:
      summary: __module__ 记录列表（按数据权限过滤）
      parameters:
        - {name: page, in: query, schema: {type: integer}}
        - {name: pageSize, in: query, schema: {type: integer}}
      responses:
        "200": {description: OK}
    post:
      summary: 新建 __module__ 记录（敏感字段加密存储）
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [title]
              properties:
                title: {type: string}
                note: {type: string}
      responses:
        "201": {description: OK}

  # TODO: 详情/编辑/删除/审批/导入/导出 path 与 router 注册同步补齐，
  # internal/router 的契约测试会强制两侧完全一致。
