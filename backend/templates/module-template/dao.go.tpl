package dao

import (
	"context"
)

// 模块表实体示例：与 migrations 中的列一一对应，敏感列只存密文/盲索引。
type __Module__Record struct {
	ID        int64  `orm:"id"`
	Title     string `orm:"title"`
	Note      string `orm:"note"`
	CreatedBy string `orm:"created_by"`
	CreatedAt string `orm:"created_at"`
}

// List__Module__Records is a paged, scoped query. All SQL stays in dao.
func (s *Store) List__Module__Records(ctx context.Context, offset, limit int) ([]__Module__Record, int, error) {
	var out []__Module__Record
	count, err := s.DB.GetValue(ctx, "SELECT COUNT(*) FROM sys___module___record")
	if err != nil {
		return nil, 0, err
	}
	query, pageArgs := s.D.Paginate(`SELECT id, title, note, created_by, created_at
		FROM sys___module___record ORDER BY id DESC`, offset, limit)
	if err := s.DB.GetScan(ctx, &out, query, pageArgs...); err != nil {
		return nil, 0, err
	}
	return out, count.Int(), nil
}

// Insert__Module__Record uses the transaction-aware Querier.
func (s *Store) Insert__Module__Record(ctx context.Context, q Querier, rec *__Module__Record) (int64, error) {
	res, err := q.Exec(ctx, `INSERT INTO sys___module___record (title, note, created_by, created_at)
		VALUES (?, ?, ?, ?)`, rec.Title, rec.Note, rec.CreatedBy, rec.CreatedAt)
	if err != nil {
		return 0, err
	}
	return res.LastInsertId()
}
