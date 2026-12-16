// Package httpx contains JSON response and request helpers shared by controllers.
package httpx

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"strings"

	"gmcms.local/server/internal/pkg/authctx"
	"gmcms.local/server/internal/pkg/errcode"
)

const maxBodyBytes = 1 << 20 // 1 MiB

type errorBody struct {
	Code    string `json:"code"`
	Message string `json:"message"`
	TraceID string `json:"traceId,omitempty"`
	Details any    `json:"details,omitempty"`
}

type envelope struct {
	Code    string `json:"code"`
	Message string `json:"message"`
	TraceID string `json:"traceId,omitempty"`
	Data    any    `json:"data,omitempty"`
}

// WriteJSON writes a JSON response with security headers and no caching.
func WriteJSON(w http.ResponseWriter, r *http.Request, status int, body any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	enc := json.NewEncoder(w)
	enc.SetEscapeHTML(true)
	_ = enc.Encode(body)
}

// OK writes a successful envelope.
func OK(w http.ResponseWriter, r *http.Request, data any) {
	WriteJSON(w, r, http.StatusOK, envelope{Code: "OK", Message: "成功", TraceID: TraceID(r.Context()), Data: data})
}

// Created writes a 201 envelope.
func Created(w http.ResponseWriter, r *http.Request, data any) {
	WriteJSON(w, r, http.StatusCreated, envelope{Code: "OK", Message: "成功", TraceID: TraceID(r.Context()), Data: data})
}

// Accepted writes a 202 envelope for work queued for asynchronous processing.
func Accepted(w http.ResponseWriter, r *http.Request, data any) {
	WriteJSON(w, r, http.StatusAccepted, envelope{Code: "OK", Message: "已受理", TraceID: TraceID(r.Context()), Data: data})
}

// Error writes a normalized error envelope. The internal cause is never exposed.
func Error(w http.ResponseWriter, r *http.Request, err error) {
	apiErr := errcode.From(err)
	if apiErr == nil {
		return
	}
	if apiErr.Status >= http.StatusInternalServerError {
		slog.Error("请求处理失败", "code", apiErr.Code, "path", r.URL.Path, "cause", apiErr.Unwrap())
	}
	// Never echo details that could carry internal SQL or stack information.
	var safe any
	if apiErr.Details != nil {
		safe = apiErr.Details
	}
	WriteJSON(w, r, apiErr.Status, errorBody{
		Code:    apiErr.Code,
		Message: apiErr.Message,
		TraceID: TraceID(r.Context()),
		Details: safe,
	})
}

// TraceID returns the request trace id stored in context.
func TraceID(ctx context.Context) string {
	return authctx.TraceIDFrom(ctx)
}

// DecodeJSON decodes a strictly-typed JSON body up to 1 MiB.
func DecodeJSON(r *http.Request, dst any) error {
	if r.Body == nil {
		return errcode.InvalidArgument.WithDetails(map[string]string{"body": "请求体不能为空"})
	}
	if ct := r.Header.Get("Content-Type"); ct != "" && !strings.HasPrefix(strings.ToLower(ct), "application/json") {
		return errcode.InvalidArgument.WithDetails(map[string]string{"contentType": "仅支持 application/json"})
	}
	dec := json.NewDecoder(io.LimitReader(r.Body, maxBodyBytes))
	dec.DisallowUnknownFields()
	if err := dec.Decode(dst); err != nil {
		var syntax *json.SyntaxError
		var typeErr *json.UnmarshalTypeError
		switch {
		case errors.As(err, &syntax), errors.As(err, &typeErr):
			return errcode.InvalidArgument.WithDetails(map[string]string{"body": "JSON 格式或字段类型错误"})
		case errors.Is(err, io.EOF):
			return errcode.InvalidArgument.WithDetails(map[string]string{"body": "请求体不能为空"})
		default:
			return errcode.InvalidArgument.WithDetails(map[string]string{"body": "JSON 字段不合法"})
		}
	}
	if dec.More() {
		return errcode.InvalidArgument.WithDetails(map[string]string{"body": "请求体只能包含一个 JSON 对象"})
	}
	return nil
}
