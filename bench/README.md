# Benchmarks (Real Measured Results)

The tables below come from one run on `2027-01-01T11:08:57Z`–`11:09:18Z`, with exact checksum verification across every implementation. Timings change from run to run: see [Reruns](#reruns-how-stable-are-these-numbers) before quoting a ratio.

## Machine & versions
- **CPU:** `Intel(R) Core(TM) i5-10210U CPU @ 1.60GHz` (8 logical cores)
- **Blood:** `blood 0.0.30 (#b47e811c, store vintage #0a10e4f8)` in WSL2 `Ubuntu-24.04` (`3.7 GiB` RAM)
- **Python:** `Python 3.12.3` in WSL2 `Ubuntu-24.04`
- **Node.js:** `v26.8.1` (`win32 x64`) for the in-process Wasm comparison

## Release artifact sizes
| Artifact | Raw bytes | `gzip -9 -n` bytes |
| --- | ---: | ---: |
| `blood-wordcount` (Linux x86-64 CLI) | `121,432` | `62,055` |
| `blood-checksum.wasm` (`wasm32-unknown-unknown`, 0 host imports) | `4,252` | `1,818` |

## Benchmark A — 10 MB log wordcount (Sidecar CLI, WSL2)
Payload: `10,485,720` bytes. Verified output on every run: `{"bytes":10485720,"lines":137970,"words":827820}`.

| Implementation | Median | Min–Max | Runs | vs Blood |
| --- | ---: | ---: | ---: | --- |
| **Blood sidecar** (`--release`, incl. subprocess spawn) | **`74.67 ms`** | `55.04–99.34 ms` | 7 | `1.00×` |
| Python 3.12 builtins (`count(b"\n")` + `split()`) | `106.94 ms` | `103.27–109.05 ms` | 7 | Blood **`1.43×` faster** |
| Python 3.12 byte loop (same algorithm as Blood) | `2,181.49 ms` | `1,601.37–3,356.32 ms` | 5 | Blood **`29.22×` faster** |

## Benchmark B — 4 MB FNV-1a 32-bit checksum (Node.js vs Blood Wasm)
Payload: `4,194,304` deterministic bytes generated in memory. Verified checksum: `3810981570`. Cold Wasm load: `6.74 ms`.

| Implementation | Median | Min–Max | Runs | vs JS |
| --- | ---: | ---: | ---: | --- |
| Node.js pure JS loop (`v26.8.1`) | `12.45 ms` | `10.57–146.33 ms` | 15 | `1.00×` |
| Blood Wasm (`alloc + copy + free`) | `10.75 ms` | `10.45–11.47 ms` | 15 | `1.16×` in this run |
| Blood Wasm (kernel only, pre-copied) | `10.22 ms` | `9.67–12.75 ms` | 15 | `1.22×` in this run |

**Honest takeaway: this is a tie, not a win.** The small lead above did not hold up. A longer check (2 alternating rounds of 60 runs each, first 10 dropped) gave JS a `9.5 ms` median and Blood Wasm `10.0 ms` including the copy. The `146.33 ms` JS maximum is not evidence of a worse tail either: similar spikes appeared in one round of the longer check and were gone in the next. Do not add a second compiler toolchain for a loop like this.

That longer check was a one-off and is not in this repo yet. `run-wasm.mjs` always times JS first and does not alternate, so on its own it tends to show Blood ahead.

## Benchmark C — Honest LOSS: tiny 26-byte payload (100 calls, WSL2)
Payload: `hello  world\r\nsecond\tline\n` (`26` bytes). Verified output: `{"bytes":26,"lines":2,"words":4}`.

| Implementation | Total (100 calls) | Per call | Result |
| --- | ---: | ---: | --- |
| Python 3.12 in-process (`count` + `split`) | **`0.1564 ms`** | `0.00156 ms` | Winner |
| Blood sidecar (100 subprocess spawns) | `217.38 ms` | `2.174 ms` | **`1,390×` slower** |

**Honest takeaway:** Never spawn a sidecar binary per tiny input. Subprocess startup dominates completely.

## Reruns: how stable are these numbers?
Same laptop and same scripts, a few minutes later (`2027-01-01T11:11:50Z`–`11:12:16Z`). Checksums and artifact sizes matched exactly. Timings did not:

| Comparison | First run | Rerun |
| --- | ---: | ---: |
| A: Blood vs Python builtins | `1.43×` faster | `2.79×` faster |
| A: Blood vs Python byte loop | `29.22×` faster | `25.33×` faster |
| B: Blood Wasm (incl. copy) vs JS | `1.16×` faster | `1.31×` and `1.53×` faster (two reruns); a tie in the longer check |
| C: Blood sidecar vs in-process Python | `1,390×` slower | `1,149×` slower |

Safe to say: Blood clearly beats a hand-written Python loop, beats Python's builtins by a margin that varies, ties with JS on this checksum, and loses badly on tiny inputs.

## Reproduce
```bash
# Benchmarks A, C, and artifact sizes (inside WSL2/Linux with blood + python3 + gzip)
SAVE_WASM_TO=/tmp/blood-checksum.wasm bash bench/run-wsl.sh

# Benchmark B (with Node.js >= 18)
node bench/run-wasm.mjs /tmp/blood-checksum.wasm
```

*Limitations: single laptop, WSL2 VM overhead on Linux benchmarks, Node.js was run on Windows host (`win32 x64`) because `node` is not installed inside WSL2 (Benchmark B compares JS vs Blood Wasm inside the exact same Node.js process). Java was not benchmarked in this pass. Benchmark A has no Node.js row: a quick one-off check of a plain Node.js loop on the Windows host took about `41 ms`, against about `75 ms` for the Blood sidecar in WSL2. The two ran on different systems, so that is a hint and not a result, but do not claim Blood beats Node.js here.*
