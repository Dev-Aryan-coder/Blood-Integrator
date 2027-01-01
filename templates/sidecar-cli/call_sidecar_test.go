// Status: UNTESTED. Written without a Go compiler at hand.

package sidecar

import (
	"context"
	"os"
	"strings"
	"testing"
)

// Runs the Blood sample: go test -v ./blood/sidecar
// It is skipped until you have built the program, so it cannot break your own test run.
func TestBloodSample(t *testing.T) {
	const program = "./bin/blood-wordcount"
	if _, err := os.Stat(program); err != nil {
		t.Skip("build the Blood program first; see README.md")
	}
	out, err := Run(context.Background(), program, nil, Options{Input: "hello world\nsecond line\n"})
	if err != nil {
		t.Fatal(err)
	}
	if got, want := strings.TrimSpace(out), `{"bytes":24,"lines":2,"words":4}`; got != want {
		t.Fatalf("got %s, want %s", got, want)
	}
	t.Log(strings.TrimSpace(out))
}
