package logic

import (
	"context"
	"fmt"
	"regexp"
	"strings"

	"gmcms.local/server/internal/model/entity"
	"gmcms.local/server/internal/pkg/consts"
	"gmcms.local/server/internal/pkg/errcode"
)

var orgCodePattern = regexp.MustCompile(`^[A-Z][A-Z0-9_]{1,31}$`)

// DeptNode is an organization tree node.
type DeptNode struct {
	ID       int64      `json:"id"`
	ParentID int64      `json:"parentId"`
	Name     string     `json:"name"`
	Code     string     `json:"code"`
	Path     string     `json:"path"`
	Leader   string     `json:"leader"`
	Sort     int        `json:"sort"`
	Status   string     `json:"status"`
	Children []DeptNode `json:"children"`
}

// DepartmentTree returns the organization hierarchy.
func (l *Logic) DepartmentTree(ctx context.Context) ([]DeptNode, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	depts, err := store.ListDepartments(ctx)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	nodes := map[int64]*DeptNode{}
	for _, d := range depts {
		nodes[d.ID] = &DeptNode{ID: d.ID, ParentID: d.ParentID, Name: d.Name, Code: d.Code, Path: d.Path,
			Leader: d.Leader, Sort: d.Sort, Status: d.Status, Children: []DeptNode{}}
	}
	roots := []*DeptNode{}
	for _, d := range depts {
		node := nodes[d.ID]
		if d.ParentID != 0 {
			if p, ok := nodes[d.ParentID]; ok {
				p.Children = append(p.Children, *node)
				continue
			}
		}
		roots = append(roots, node)
	}
	out := make([]DeptNode, 0, len(roots))
	for _, n := range roots {
		out = append(out, *n)
	}
	return out, nil
}

// DepartmentInput creates or updates an organization.
type DepartmentInput struct {
	Name     string `json:"name"`
	Code     string `json:"code"`
	ParentID int64  `json:"parentId"`
	Leader   string `json:"leader"`
	Sort     int    `json:"sort"`
	Status   string `json:"status"`
}

// CreateDepartment adds an organization node.
func (l *Logic) CreateDepartment(ctx context.Context, in DepartmentInput) (*DeptNode, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	name := strings.TrimSpace(in.Name)
	if name == "" || len([]rune(name)) > 64 {
		return nil, errcode.InvalidArgument.WithDetails(map[string]string{"name": "不能为空且不超过 64 字"})
	}
	code := strings.TrimSpace(in.Code)
	if !orgCodePattern.MatchString(code) {
		return nil, errcode.InvalidArgument.WithDetails(map[string]string{"code": "2-32 位大写字母开头，仅允许大写字母、数字与下划线"})
	}
	parentPath := ""
	if in.ParentID > 0 {
		parent, err := store.DepartmentByID(ctx, in.ParentID)
		if err != nil {
			return nil, errcode.Internal.Wrap(err)
		}
		if parent == nil {
			return nil, errcode.InvalidArgument.WithDetails(map[string]string{"parentId": "上级组织不存在"})
		}
		parentPath = parent.Path
	}
	now := Now()
	dept := &entity.Department{
		ParentID: in.ParentID, Name: name, Code: code, Leader: strings.TrimSpace(in.Leader),
		Sort: in.Sort, Status: consts.StatusActive, CreatedAt: now, UpdatedAt: now,
	}
	id, err := store.InsertDepartment(ctx, store.DB, dept)
	if err != nil {
		if isDup(err) {
			return nil, errcode.Conflict.WithDetails(map[string]string{"code": "组织编码已存在"})
		}
		return nil, errcode.Internal.Wrap(err)
	}
	dept.ID = id
	dept.Path = fmt.Sprintf("%s/%d", strings.TrimRight(parentPath, "/"), id)
	if err := store.UpdateDepartment(ctx, store.DB, dept); err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	ev := event(consts.ActionDeptCreated, "department", code)
	ev.Detail = map[string]any{"deptId": id, "name": name}
	l.record(ctx, ev)
	return &DeptNode{ID: id, ParentID: in.ParentID, Name: name, Code: code, Path: dept.Path, Leader: dept.Leader, Sort: in.Sort, Status: consts.StatusActive, Children: []DeptNode{}}, nil
}

// UpdateDepartment edits an organization node.
func (l *Logic) UpdateDepartment(ctx context.Context, id int64, in DepartmentInput) (*DeptNode, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	dept, err := store.DepartmentByID(ctx, id)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	if dept == nil {
		return nil, errcode.NotFound
	}
	name := strings.TrimSpace(in.Name)
	if name == "" || len([]rune(name)) > 64 {
		return nil, errcode.InvalidArgument.WithDetails(map[string]string{"name": "不能为空且不超过 64 字"})
	}
	if in.ParentID == id {
		return nil, errcode.InvalidArgument.WithDetails(map[string]string{"parentId": "组织不能以自身为上级"})
	}
	if in.ParentID > 0 {
		parent, err := store.DepartmentByID(ctx, in.ParentID)
		if err != nil {
			return nil, errcode.Internal.Wrap(err)
		}
		if parent == nil {
			return nil, errcode.InvalidArgument.WithDetails(map[string]string{"parentId": "上级组织不存在"})
		}
		if strings.HasPrefix(parent.Path, dept.Path+"/") {
			return nil, errcode.InvalidArgument.WithDetails(map[string]string{"parentId": "不能移动到自身下级组织"})
		}
	}
	status := in.Status
	if status == "" {
		status = dept.Status
	}
	if status != consts.StatusActive && status != consts.StatusDisabled {
		return nil, errcode.InvalidArgument.WithDetails(map[string]string{"status": "仅支持 active/disabled"})
	}
	updated := &entity.Department{
		ID: id, ParentID: in.ParentID, Name: name, Code: dept.Code, Path: dept.Path,
		Leader: strings.TrimSpace(in.Leader), Sort: in.Sort, Status: status, UpdatedAt: Now(),
	}
	if err := store.UpdateDepartment(ctx, store.DB, updated); err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	ev := event(consts.ActionDeptUpdated, "department", dept.Code)
	ev.Detail = map[string]any{"deptId": id, "status": status}
	l.record(ctx, ev)
	return &DeptNode{ID: id, ParentID: in.ParentID, Name: name, Code: dept.Code, Path: dept.Path, Leader: updated.Leader, Sort: in.Sort, Status: status, Children: []DeptNode{}}, nil
}

// DeleteDepartment removes an empty organization node.
func (l *Logic) DeleteDepartment(ctx context.Context, id int64) error {
	store, err := l.MustStore()
	if err != nil {
		return errcode.InstallRequired
	}
	dept, err := store.DepartmentByID(ctx, id)
	if err != nil {
		return errcode.Internal.Wrap(err)
	}
	if dept == nil {
		return errcode.NotFound
	}
	children, err := store.CountChildDepartments(ctx, id)
	if err != nil {
		return errcode.Internal.Wrap(err)
	}
	if children > 0 {
		return errcode.Conflict.WithDetails(map[string]string{"reason": "存在下级组织，不可删除"})
	}
	users, err := store.CountUsersInDepartment(ctx, id)
	if err != nil {
		return errcode.Internal.Wrap(err)
	}
	if users > 0 {
		return errcode.Conflict.WithDetails(map[string]string{"reason": "组织下仍有用户，不可删除"})
	}
	if err := store.DeleteDepartment(ctx, store.DB, id); err != nil {
		return errcode.Internal.Wrap(err)
	}
	ev := event(consts.ActionDeptDeleted, "department", dept.Code)
	ev.Detail = map[string]any{"deptId": id}
	l.record(ctx, ev)
	return nil
}

// PositionView is the API representation of a position.
type PositionView struct {
	ID     int64  `json:"id"`
	DeptID int64  `json:"deptId"`
	Name   string `json:"name"`
	Code   string `json:"code"`
	Sort   int    `json:"sort"`
	Status string `json:"status"`
}

// ListPositions returns all positions.
func (l *Logic) ListPositions(ctx context.Context) ([]PositionView, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	items, err := store.ListPositions(ctx)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	out := make([]PositionView, 0, len(items))
	for _, p := range items {
		out = append(out, PositionView{ID: p.ID, DeptID: p.DeptID, Name: p.Name, Code: p.Code, Sort: p.Sort, Status: p.Status})
	}
	return out, nil
}

// PositionInput creates or updates a position.
type PositionInput struct {
	DeptID int64  `json:"deptId"`
	Name   string `json:"name"`
	Code   string `json:"code"`
	Sort   int    `json:"sort"`
	Status string `json:"status"`
}

// CreatePosition adds a position.
func (l *Logic) CreatePosition(ctx context.Context, in PositionInput) (*PositionView, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	name := strings.TrimSpace(in.Name)
	if name == "" || len([]rune(name)) > 64 {
		return nil, errcode.InvalidArgument.WithDetails(map[string]string{"name": "不能为空且不超过 64 字"})
	}
	code := strings.TrimSpace(in.Code)
	if !orgCodePattern.MatchString(code) {
		return nil, errcode.InvalidArgument.WithDetails(map[string]string{"code": "2-32 位大写字母开头，仅允许大写字母、数字与下划线"})
	}
	if in.DeptID > 0 {
		dept, err := store.DepartmentByID(ctx, in.DeptID)
		if err != nil {
			return nil, errcode.Internal.Wrap(err)
		}
		if dept == nil {
			return nil, errcode.InvalidArgument.WithDetails(map[string]string{"deptId": "所属组织不存在"})
		}
	}
	now := Now()
	pos := &entity.Position{DeptID: in.DeptID, Name: name, Code: code, Sort: in.Sort, Status: consts.StatusActive, CreatedAt: now, UpdatedAt: now}
	id, err := store.InsertPosition(ctx, store.DB, pos)
	if err != nil {
		if isDup(err) {
			return nil, errcode.Conflict.WithDetails(map[string]string{"code": "岗位编码已存在"})
		}
		return nil, errcode.Internal.Wrap(err)
	}
	ev := event(consts.ActionPositionCreated, "position", code)
	ev.Detail = map[string]any{"positionId": id}
	l.record(ctx, ev)
	return &PositionView{ID: id, DeptID: in.DeptID, Name: name, Code: code, Sort: in.Sort, Status: consts.StatusActive}, nil
}

// UpdatePosition edits a position.
func (l *Logic) UpdatePosition(ctx context.Context, id int64, in PositionInput) (*PositionView, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	pos, err := store.PositionByID(ctx, id)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	if pos == nil {
		return nil, errcode.NotFound
	}
	name := strings.TrimSpace(in.Name)
	if name == "" || len([]rune(name)) > 64 {
		return nil, errcode.InvalidArgument.WithDetails(map[string]string{"name": "不能为空且不超过 64 字"})
	}
	status := in.Status
	if status == "" {
		status = pos.Status
	}
	if status != consts.StatusActive && status != consts.StatusDisabled {
		return nil, errcode.InvalidArgument.WithDetails(map[string]string{"status": "仅支持 active/disabled"})
	}
	updated := &entity.Position{ID: id, DeptID: in.DeptID, Name: name, Code: pos.Code, Sort: in.Sort, Status: status}
	if err := store.UpdatePosition(ctx, store.DB, updated); err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	ev := event(consts.ActionPositionUpdated, "position", pos.Code)
	ev.Detail = map[string]any{"positionId": id, "status": status}
	l.record(ctx, ev)
	return &PositionView{ID: id, DeptID: in.DeptID, Name: name, Code: pos.Code, Sort: in.Sort, Status: status}, nil
}

// DeletePosition removes an unused position.
func (l *Logic) DeletePosition(ctx context.Context, id int64) error {
	store, err := l.MustStore()
	if err != nil {
		return errcode.InstallRequired
	}
	pos, err := store.PositionByID(ctx, id)
	if err != nil {
		return errcode.Internal.Wrap(err)
	}
	if pos == nil {
		return errcode.NotFound
	}
	users, err := store.CountUsersInPosition(ctx, id)
	if err != nil {
		return errcode.Internal.Wrap(err)
	}
	if users > 0 {
		return errcode.Conflict.WithDetails(map[string]string{"reason": "岗位下仍有用户，不可删除"})
	}
	if err := store.DeletePosition(ctx, store.DB, id); err != nil {
		return errcode.Internal.Wrap(err)
	}
	ev := event(consts.ActionPositionDeleted, "position", pos.Code)
	ev.Detail = map[string]any{"positionId": id}
	l.record(ctx, ev)
	return nil
}
