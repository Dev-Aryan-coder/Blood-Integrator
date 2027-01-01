// Package sidecar runs a compiled Blood program safely: no shell, a timeout, and an output limit.
//
// Status: UNTESTED. Written without a Go compiler at hand, so try it before you rely on it.
// Needs Go 1.20 or newer.
package sidecar

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"os/exec"
	"strings"
	"time"
)

const stderrLimit = 64 * 1024

// Options for Run. Zero values mean a 5 second timeout and a 1 MiB output limit.
type Options struct {
	Input    string
	Timeout  time.Duration
	MaxBytes int
}

// limitedBuffer keeps the first max bytes. It accepts the rest without storing it, so the program never blocks.
type limitedBuffer struct {
	buf    bytes.Buffer
	max    int
	over   bool
	onOver func()
}

func (b *limitedBuffer) Write(p []byte) (int, error) {
	room := b.max - b.buf.Len()
	if len(p) <= room {
		return b.buf.Write(p)
	}
	b.buf.Write(p[:room])
	if !b.over {
		b.over = true
		if b.onOver != nil {
			b.onOver()
		}
	}
	return len(p), nil
}

// Run returns the program's output when it exits with code 0.
func Run(ctx context.Context, program string, args []string, opts Options) (string, error) {
	if opts.Timeout == 0 {
		opts.Timeout = 5 * time.Second
	}
	if opts.MaxBytes == 0 {
		opts.MaxBytes = 1024 * 1024
	}
	if program == "" {
		return "", errors.New("sidecar program must not be empty")
	}
	if opts.Timeout < 0 || opts.MaxBytes < 0 {
		return "", errors.New("sidecar Timeout and MaxBytes must be positive")
	}

	runCtx, stop := context.WithTimeout(ctx, opts.Timeout)
	defer stop()

	stdout := &limitedBuffer{max: opts.MaxBytes, onOver: stop}
	stderr := &limitedBuffer{max: stderrLimit}
	cmd := exec.CommandContext(runCtx, program, args...)
	cmd.Stdin = strings.NewReader(opts.Input)
	cmd.Stdout = stdout
	cmd.Stderr = stderr
	cmd.WaitDelay = time.Second

	err := cmd.Run()
	if stdout.over {
		return "", fmt.Errorf("sidecar output exceeded %d bytes", opts.MaxBytes)
	}
	if err == nil {
		return stdout.buf.String(), nil
	}
	if ctx.Err() != nil {
		return "", ctx.Err()
	}
	if errors.Is(runCtx.Err(), context.DeadlineExceeded) {
		return "", fmt.Errorf("sidecar timed out after %s", opts.Timeout)
	}
	var exit *exec.ExitError
	if errors.As(err, &exit) {
		if detail := strings.TrimSpace(stderr.buf.String()); detail != "" {
			return "", fmt.Errorf("sidecar exited with code %d: %s", exit.ExitCode(), detail)
		}
		return "", fmt.Errorf("sidecar exited with code %d", exit.ExitCode())
	}
	return "", fmt.Errorf("could not run sidecar %q: %w", program, err)
}
