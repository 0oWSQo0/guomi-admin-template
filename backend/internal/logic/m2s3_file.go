package logic

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"mime"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"time"

	"gmcms.local/server/internal/dao"
	"gmcms.local/server/internal/model/entity"
	"gmcms.local/server/internal/pkg/authctx"
	"gmcms.local/server/internal/pkg/consts"
	"gmcms.local/server/internal/pkg/errcode"
)

// allowedFileExt is the SYS-05 whitelist. Executables and web-active formats
// are rejected even when a client lies about the MIME type.
var allowedFileExt = map[string]bool{
	".pdf": true, ".txt": true, ".csv": true, ".md": true,
	".doc": true, ".docx": true, ".xls": true, ".xlsx": true, ".ppt": true, ".pptx": true,
	".png": true, ".jpg": true, ".jpeg": true, ".gif": true, ".webp": true, ".bmp": true,
	".zip": true, ".7z": true, ".rar": true,
}

var deniedFileExt = map[string]bool{
	".exe": true, ".dll": true, ".so": true, ".sh": true, ".bat": true, ".cmd": true,
	".ps1": true, ".vbs": true, ".js": true, ".jar": true, ".php": true, ".jsp": true,
	".html": true, ".htm": true, ".svg": true, ".com": true, ".msi": true, ".scr": true,
}

// FileUploadInput is the decoded multipart payload.
type FileUploadInput struct {
	OriginalName string
	Mime         string
	Category     string
	Data         []byte
}

// FileView is the safe API representation (no storage path).
type FileView struct {
	ID           int64      `json:"id"`
	OriginalName string     `json:"originalName"`
	SizeBytes    int64      `json:"sizeBytes"`
	Mime         string     `json:"mime"`
	Ext          string     `json:"ext"`
	SHA256       string     `json:"sha256"`
	Category     string     `json:"category"`
	Visibility   string     `json:"visibility"`
	ScanStatus   string     `json:"scanStatus"`
	ScanMessage  string     `json:"scanMessage"`
	UploadedBy   string     `json:"uploadedBy"`
	CreatedAt    time.Time  `json:"createdAt"`
	DeletedAt    *time.Time `json:"deletedAt,omitempty"`
}

type fileList struct {
	Total int        `json:"total"`
	Page  int        `json:"page"`
	Size  int        `json:"size"`
	Items []FileView `json:"items"`
}

func fileView(f entity.FileObject) FileView {
	return FileView{
		ID: f.ID, OriginalName: f.OriginalName, SizeBytes: f.SizeBytes, Mime: f.Mime, Ext: f.Ext,
		SHA256: f.SHA256, Category: f.Category, Visibility: f.Visibility,
		ScanStatus: f.ScanStatus, ScanMessage: f.ScanMessage, UploadedBy: f.UploadedBy,
		CreatedAt: f.CreatedAt, DeletedAt: f.DeletedAt,
	}
}

// UploadFile validates and stores one attachment.
func (l *Logic) UploadFile(ctx context.Context, p *authctx.Principal, in FileUploadInput) (*FileView, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	name := filepath.Base(strings.TrimSpace(in.OriginalName))
	if name == "" || name == "." || name == ".." {
		return nil, errcode.InvalidArgument.WithDetails(map[string]string{"file": "文件名不合法"})
	}
	if len(name) > 255 {
		return nil, errcode.InvalidArgument.WithDetails(map[string]string{"file": "文件名不超过 255 字符"})
	}
	ext := strings.ToLower(filepath.Ext(name))
	if deniedFileExt[ext] {
		return nil, errcode.FileTypeRejected.WithDetails(map[string]string{"ext": "禁止上传可执行或可主动执行的文件"})
	}
	if !allowedFileExt[ext] {
		return nil, errcode.FileTypeRejected.WithDetails(map[string]string{"ext": "扩展名不在白名单"})
	}
	if len(in.Data) == 0 {
		return nil, errcode.InvalidArgument.WithDetails(map[string]string{"file": "文件为空"})
	}
	maxBytes := int64(l.Cfg.Storage.MaxFileMB) * 1024 * 1024
	if int64(len(in.Data)) > maxBytes {
		return nil, errcode.FileTooLarge.WithDetails(map[string]any{"maxFileMB": l.Cfg.Storage.MaxFileMB})
	}
	sumRaw := sha256.Sum256(in.Data)
	sum := hex.EncodeToString(sumRaw[:])
	now := Now()
	stored := fmt.Sprintf("%d-%s%s", now.UnixNano(), sum[:12], ext)
	rel := filepath.Join(now.Format("2006"), now.Format("01"))
	dir := filepath.Join(l.Cfg.Storage.UploadDir, rel)
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	path := filepath.Join(dir, stored)
	if err := os.WriteFile(path, in.Data, 0o600); err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	scanStatus, scanMsg := l.scanAttachment(ctx, path)
	mimeType := strings.TrimSpace(in.Mime)
	if mimeType == "" || mimeType == "application/octet-stream" {
		if detected := mime.TypeByExtension(ext); detected != "" {
			mimeType = detected
		}
	}
	category := defaultString(in.Category, "attachment")
	switch category {
	case "attachment", "import", "evidence", "avatar":
	default:
		return nil, errcode.InvalidArgument.WithDetails(map[string]string{"category": "仅支持 attachment/import/evidence/avatar"})
	}
	file := &entity.FileObject{
		OriginalName: name, StoredName: stored, Path: path, SizeBytes: int64(len(in.Data)),
		Mime: mimeType, Ext: ext, SHA256: sum, Category: category, Visibility: "private",
		ScanStatus: scanStatus, ScanMessage: scanMsg, UploadedBy: p.Username, CreatedAt: now,
	}
	id, err := store.InsertFile(ctx, store.DB, file)
	if err != nil {
		_ = os.Remove(path)
		return nil, errcode.Internal.Wrap(err)
	}
	file.ID = id
	ev := event(consts.ActionFileUploaded, "file", idStr(id))
	ev.Detail = map[string]any{"name": name, "bytes": len(in.Data), "sha256": sum, "scan": scanStatus}
	l.record(ctx, ev)
	view := fileView(*file)
	return &view, nil
}

// scanAttachment is the SYS-05 virus-scan integration point. An empty
// scanCommand records "skipped" so the platform ships without a hard vendor
// dependency while keeping the column for a future clamav/ICAP adapter.
func (l *Logic) scanAttachment(ctx context.Context, path string) (string, string) {
	command := strings.TrimSpace(l.Cfg.Storage.ScanCommand)
	if command == "" {
		return consts.ScanStatusSkipped, "病毒扫描接口未接入（storage.scanCommand 为空）"
	}
	runCtx, cancel := context.WithTimeout(ctx, 30*time.Second)
	defer cancel()
	args := append(strings.Fields(command), path)
	out, err := exec.CommandContext(runCtx, args[0], args[1:]...).CombinedOutput()
	msg := strings.TrimSpace(string(out))
	if len(msg) > 240 {
		msg = msg[:240]
	}
	if err != nil {
		if exitErr, ok := err.(*exec.ExitError); ok && exitErr.ExitCode() == 1 {
			return "infected", msg
		}
		return "error", msg
	}
	return "clean", msg
}

// ListFiles lists attachments.
func (l *Logic) ListFiles(ctx context.Context, keyword, category string, page, size int) (*fileList, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	offset, limit := normalizePage(page, size)
	rows, total, err := store.ListFiles(ctx, dao.FileFilter{
		Keyword: strings.TrimSpace(keyword), Category: strings.TrimSpace(category), Offset: offset, Limit: limit,
	})
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	items := make([]FileView, 0, len(rows))
	for _, f := range rows {
		items = append(items, fileView(f))
	}
	if page <= 0 {
		page = 1
	}
	return &fileList{Total: total, Page: page, Size: limit, Items: items}, nil
}

// GetFile returns one attachment's metadata.
func (l *Logic) GetFile(ctx context.Context, id int64) (*FileView, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	f, err := store.FileByID(ctx, id)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	if f == nil {
		return nil, errcode.NotFound
	}
	v := fileView(*f)
	return &v, nil
}

// FileDownload is the authenticated attachment payload.
type FileDownload struct {
	Name string
	Mime string
	Data []byte
}

// DownloadFile returns bytes only to a caller allowed to read the attachment.
func (l *Logic) DownloadFile(ctx context.Context, p *authctx.Principal, id int64) (*FileDownload, error) {
	store, err := l.MustStore()
	if err != nil {
		return nil, errcode.InstallRequired
	}
	f, err := store.FileByID(ctx, id)
	if err != nil {
		return nil, errcode.Internal.Wrap(err)
	}
	if f == nil {
		return nil, errcode.NotFound
	}
	// Defence in depth: the download route already requires a permission, and
	// the uploader may always fetch their own private file.
	if f.Visibility == "private" && f.UploadedBy != p.Username && !p.Has(consts.PermFileView) {
		return nil, errcode.PermissionDenied
	}
	data, err := os.ReadFile(f.Path)
	if err != nil {
		if os.IsNotExist(err) {
			return nil, errcode.NotFound.WithDetails(map[string]string{"file": "文件已从存储中移除"})
		}
		return nil, errcode.Internal.Wrap(err)
	}
	ev := event(consts.ActionFileDownloaded, "file", idStr(id))
	ev.Detail = map[string]any{"name": f.OriginalName, "bytes": len(data), "sha256": f.SHA256}
	l.record(ctx, ev)
	return &FileDownload{Name: f.OriginalName, Mime: f.Mime, Data: data}, nil
}

// DeleteFile soft-deletes metadata and keeps bytes for audit reconstruction.
func (l *Logic) DeleteFile(ctx context.Context, p *authctx.Principal, id int64) error {
	store, err := l.MustStore()
	if err != nil {
		return errcode.InstallRequired
	}
	f, err := store.FileByID(ctx, id)
	if err != nil {
		return errcode.Internal.Wrap(err)
	}
	if f == nil {
		return errcode.NotFound
	}
	if err := store.SoftDeleteFile(ctx, store.DB, id, Now()); err != nil {
		return errcode.Internal.Wrap(err)
	}
	ev := event(consts.ActionFileDeleted, "file", idStr(id))
	ev.RiskLevel = consts.RiskMedium
	ev.Detail = map[string]any{"name": f.OriginalName, "sha256": f.SHA256, "actor": p.Username}
	l.record(ctx, ev)
	return nil
}
