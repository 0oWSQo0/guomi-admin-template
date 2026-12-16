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
  /api/v1/__module__/records/{id}:
    put:
      summary: 编辑 __module__ 记录（变更审计）
      parameters:
        - {name: id, in: path, required: true, schema: {type: integer, format: int64}}
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              properties:
                title: {type: string}
                note: {type: string}
      responses:
        "200": {description: OK}
    delete:
      summary: 删除 __module__ 记录
      parameters:
        - {name: id, in: path, required: true, schema: {type: integer, format: int64}}
      responses:
        "200": {description: OK}
  /api/v1/__module__/records/{id}/approve:
    post:
      summary: 审批记录（禁止自审）
      parameters:
        - {name: id, in: path, required: true, schema: {type: integer, format: int64}}
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              properties:
                comment: {type: string}
      responses:
        "200": {description: OK}
  /api/v1/__module__/records/imports:
    post:
      summary: CSV 导入校验（失败清单）
      requestBody:
        required: true
        content:
          multipart/form-data:
            schema:
              type: object
              required: [file]
              properties:
                file: {type: string, format: binary}
      responses:
        "201": {description: OK}
  /api/v1/__module__/records/export:
    get:
      summary: 提交导出申请（复用 DATA-05 审批与水印）
      responses:
        "201": {description: OK}
