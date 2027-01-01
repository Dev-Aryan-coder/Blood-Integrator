# Playbook 2: Single-Source-of-Truth Sidecar CLI

**Status:** **Verified** on `blood 0.0.30` (WSL2 Ubuntu 24.04, `2027-01-01`): host callers (`call-sidecar.mjs`, `call_sidecar.py`, `SidecarCaller.java`) are tested, and `templates/sidecar-cli/blood-wordcount/` builds a `119K` Linux binary (`passed=3 failed=0`, output `{"bytes":26,"lines":2,"words":4}`).

## Use when
- A benchmark proves an isolated CPU-heavy job is slow in your current language (large CSV/JSON/log parsing, regex scanning, diffing, compression).
- You want **one** source of truth: the host app calls the compiled Blood binary via subprocess instead of duplicating logic in two languages. Any language that can start a program can do this; ready-made callers exist for Node.js, Python, Java, and C# (tested) and for Go, Rust, PHP, and Ruby (`UNTESTED`).
- Subprocess startup cost (typically milliseconds) is tiny compared to the work done per call.

## Do NOT use when
- Work takes microseconds per call (process startup will make it **slower** than staying in your own language).
- The task involves auth, JWT/OAuth, TLS, cryptography, payments, or direct database queries.
- You cannot build/bundle the binary for your deployment OS (remember: Blood on Windows is experimental in `0.x`).

**Quick start:** `node bin/bloody-code.cjs --add sidecar <project>` puts a working sample in `blood/sidecar/`.

## Workflow
1. **Measure baseline first** in the existing stack using a real, pinned input file. Record runtime and checksum.
2. Read the live official Blood skill (`https://github.com/anomalyco/blood/blob/dev/skills/blood/SKILL.md`, baseline `v0.0.30`).
3. Build a small standalone Blood CLI that accepts explicit arguments/stdin, writes deterministic stdout (or JSON), prints errors to stderr, and exits `0` on success / non-zero on failure.
4. Keep the binary **isolated** in a dedicated folder (e.g., `tools/<name>/`) and call it using the safe wrappers in `templates/sidecar-cli/`:
   - Never invoke through a shell (`shell: false` / `ProcessBuilder` arg list) — prevents command injection.
   - Always set a **timeout**, **stdout size limit**, and check the **exit code**.
   - Keep a feature flag or native fallback if deployment targets an unsupported OS.
5. **Verify output checksum matches** the original implementation on normal, empty, malformed, and huge inputs.
6. Re-benchmark **end-to-end including subprocess startup**. Only keep Blood if the measured gain beats the added build/deploy complexity.

## Failure cases to watch
- **Startup overhead** makes small inputs slower than native JS/Python/Java.
- **Hung process** without a timeout blocks request threads.
- **Binary missing in production container** — fail fast on startup with a clear message or fall back to the native implementation.
- **Cross-platform builds** — pin the Blood release version and build in Linux CI if deploying to Linux containers.
