#!/usr/bin/env bash
set -euo pipefail

export PATH="$HOME/.blood/bin:$PATH"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
WORK_DIR="$(mktemp -d /tmp/bloody-code-bench.XXXXXX)"
trap 'rm -rf "$WORK_DIR"' EXIT

BIN_PATH="$WORK_DIR/blood-wordcount"
WASM_PATH="$WORK_DIR/blood-checksum.wasm"

echo "=== ENVIRONMENT ==="
echo "Date (UTC): $(date -u +%Y-%m-%dT%H:%M:%SZ)"
echo "Blood: $(blood --version)"
echo "Python: $(python3 --version)"
echo "CPU: $(grep -m1 'model name' /proc/cpuinfo | cut -d: -f2 | xargs)"
echo "Cores: $(nproc)"
echo "RAM: $(free -h | awk '/Mem:/ {print $2}')"

echo "=== BUILD RELEASE ARTIFACTS ==="
(cd "$REPO_ROOT/templates/sidecar-cli/blood-wordcount" && blood build --release -o "$BIN_PATH")
(cd "$REPO_ROOT/templates/wasm-kernel/blood-checksum" && blood build --target wasm32-unknown-unknown --emit cdylib --release -o "$WASM_PATH")

echo "=== ARTIFACT SIZES ==="
echo "blood-wordcount raw bytes: $(wc -c < "$BIN_PATH")"
echo "blood-wordcount gzip-9 bytes: $(gzip -9 -n -c "$BIN_PATH" | wc -c)"
echo "blood-checksum.wasm raw bytes: $(wc -c < "$WASM_PATH")"
echo "blood-checksum.wasm gzip-9 bytes: $(gzip -9 -n -c "$WASM_PATH" | wc -c)"

python3 - "$BIN_PATH" "$WORK_DIR" <<'PY'
import json
import os
import statistics
import subprocess
import sys
import time

bin_path = sys.argv[1]
work_dir = sys.argv[2]

line = b"INFO 2027-01-01 request_id=abc123 path=/api/orders status=200 latency_ms=14\n"
target_bytes = 10 * 1024 * 1024
repeats = target_bytes // len(line)
big_path = os.path.join(work_dir, "sample-10mb.log")
with open(big_path, "wb") as f:
    chunk = line * 1024
    written = 0
    while written + len(chunk) <= target_bytes:
        f.write(chunk)
        written += len(chunk)
    rem = (target_bytes - written) // len(line)
    if rem:
        f.write(line * rem)

with open(big_path, "rb") as f:
    payload = f.read()

expected = {
    "bytes": len(payload),
    "lines": payload.count(b"\n"),
    "words": len(payload.split()),
}
print(f"\n=== BENCHMARK A: 10 MB LOG WORDCOUNT (payload={len(payload)} bytes) ===")
print("Expected:", json.dumps(expected, sort_keys=True))

def run_blood_once(data: bytes) -> dict:
    proc = subprocess.run([bin_path], input=data, capture_output=True, check=True)
    return json.loads(proc.stdout.decode("utf-8"))

def run_py_byte_loop(data: bytes) -> dict:
    lines = 0
    words = 0
    in_word = False
    for b in data:
        if b == 10:
            lines += 1
        if b == 32 or b == 9 or b == 10 or b == 13 or b == 11 or b == 12:
            in_word = False
        elif not in_word:
            words += 1
            in_word = True
    return {"bytes": len(data), "lines": lines, "words": words}

def run_py_builtins(data: bytes) -> dict:
    return {"bytes": len(data), "lines": data.count(b"\n"), "words": len(data.split())}

def bench(name, fn, runs):
    # Warmup
    got = fn()
    if got != expected:
        raise RuntimeError(f"{name} checksum mismatch: got {got}, expected {expected}")
    times_ms = []
    for _ in range(runs):
        t0 = time.perf_counter()
        got = fn()
        t1 = time.perf_counter()
        if got != expected:
            raise RuntimeError(f"{name} checksum mismatch during timed run")
        times_ms.append((t1 - t0) * 1000.0)
    med = statistics.median(times_ms)
    print(f"  {name:<34} median={med:7.2f} ms  min={min(times_ms):7.2f} ms  max={max(times_ms):7.2f} ms  (n={runs})")
    return med

t_blood = bench("Blood sidecar (incl. spawn)", lambda: run_blood_once(payload), 7)
t_py_builtin = bench("Python 3.12 builtins (count/split)", lambda: run_py_builtins(payload), 7)
t_py_loop = bench("Python 3.12 byte loop (same algo)", lambda: run_py_byte_loop(payload), 5)

print(f"  Ratio vs Python byte loop: {t_py_loop / t_blood:.2f}x faster")
print(f"  Ratio vs Python builtins:  {t_py_builtin / t_blood:.2f}x ({'Blood faster' if t_blood < t_py_builtin else 'Python faster'})")

tiny = b"hello  world\r\nsecond\tline\n"
tiny_expected = {"bytes": 26, "lines": 2, "words": 4}
print(f"\n=== BENCHMARK C (HONEST LOSS): TINY 26-BYTE PAYLOAD (100 calls) ===")

t0 = time.perf_counter()
for _ in range(100):
    got = run_blood_once(tiny)
    assert got == tiny_expected
t_blood_tiny = (time.perf_counter() - t0) * 1000.0

t0 = time.perf_counter()
for _ in range(100):
    got = run_py_builtins(tiny)
    assert got == tiny_expected
t_py_tiny = (time.perf_counter() - t0) * 1000.0

print(f"  Blood sidecar (100 spawns):        {t_blood_tiny:8.2f} ms ({t_blood_tiny/100:.3f} ms/call)")
print(f"  Python 3.12 in-process (100 calls):{t_py_tiny:8.4f} ms ({t_py_tiny/100:.5f} ms/call)")
print(f"  Slowdown from spawn overhead:      {t_blood_tiny / t_py_tiny:.0f}x slower to spawn Blood")
PY

if [ -n "${SAVE_WASM_TO:-}" ]; then
  cp "$WASM_PATH" "$SAVE_WASM_TO"
fi
