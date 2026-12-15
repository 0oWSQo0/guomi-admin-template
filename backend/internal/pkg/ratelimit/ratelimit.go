// Package ratelimit provides in-process, per-key rate limiting and brute-force
// blocking. In single-node mode this is sufficient; cluster mode should replace
// it with Redis (documented degradation path).
package ratelimit

import (
	"sync"
	"time"

	"golang.org/x/time/rate"
)

type keyedLimiter struct {
	limiter *rate.Limiter
	seen    time.Time
}

type Limiter struct {
	mu       sync.Mutex
	buckets  map[string]*keyedLimiter
	blocked  map[string]time.Time
	failures map[string][]time.Time
	lastGC   time.Time
}

func New() *Limiter {
	return &Limiter{
		buckets:  map[string]*keyedLimiter{},
		blocked:  map[string]time.Time{},
		failures: map[string][]time.Time{},
		lastGC:   time.Now(),
	}
}

// Allow consumes one token for key. perMinute and burst define the bucket.
func (l *Limiter) Allow(key string, perMinute, burst int) (bool, time.Duration) {
	if perMinute <= 0 {
		return true, 0
	}
	if burst <= 0 {
		burst = perMinute
	}
	l.mu.Lock()
	defer l.mu.Unlock()
	l.gcLocked()
	if until, ok := l.blocked[key]; ok {
		if time.Now().Before(until) {
			return false, time.Until(until)
		}
		delete(l.blocked, key)
	}
	b, ok := l.buckets[key]
	if !ok {
		b = &keyedLimiter{limiter: rate.NewLimiter(rate.Limit(float64(perMinute)/60.0), burst)}
		l.buckets[key] = b
	}
	b.seen = time.Now()
	if b.limiter.Allow() {
		return true, 0
	}
	return false, time.Second
}

// Block blocks a key for the given duration.
func (l *Limiter) Block(key string, d time.Duration) {
	l.mu.Lock()
	defer l.mu.Unlock()
	l.blocked[key] = time.Now().Add(d)
}

// IsBlocked reports whether the key is currently blocked.
func (l *Limiter) IsBlocked(key string) (bool, time.Duration) {
	l.mu.Lock()
	defer l.mu.Unlock()
	until, ok := l.blocked[key]
	if !ok {
		return false, 0
	}
	if time.Now().After(until) {
		delete(l.blocked, key)
		return false, 0
	}
	return true, time.Until(until)
}

// RecordAuthFailure tracks authentication failures for an IP and blocks the
// source after threshold failures inside the window.
func (l *Limiter) RecordAuthFailure(ip string, threshold int, window, blockFor time.Duration) (bool, time.Duration) {
	l.mu.Lock()
	defer l.mu.Unlock()
	now := time.Now()
	cutoff := now.Add(-window)
	list := l.failures[ip]
	keep := list[:0]
	for _, t := range list {
		if t.After(cutoff) {
			keep = append(keep, t)
		}
	}
	keep = append(keep, now)
	l.failures[ip] = keep
	if threshold > 0 && len(keep) >= threshold {
		l.blocked[ip] = now.Add(blockFor)
		l.failures[ip] = nil
		return true, blockFor
	}
	return false, 0
}

func (l *Limiter) gcLocked() {
	now := time.Now()
	if now.Sub(l.lastGC) < 10*time.Minute {
		return
	}
	l.lastGC = now
	for k, b := range l.buckets {
		if now.Sub(b.seen) > 30*time.Minute {
			delete(l.buckets, k)
		}
	}
	for k, until := range l.blocked {
		if now.After(until) {
			delete(l.blocked, k)
		}
	}
	for k, list := range l.failures {
		if len(list) == 0 || now.Sub(list[len(list)-1]) > time.Hour {
			delete(l.failures, k)
		}
	}
}
