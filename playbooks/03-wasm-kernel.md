# Playbook 3: Single-Source-of-Truth WebAssembly Kernel

**Status:** **Verified** on `blood 0.0.30` + `Ubuntu LLD 18.1.3` (WSL2 Ubuntu 24.04, `2027-01-01`): `templates/wasm-kernel/blood-checksum/` compiles to a `4.2K` pure `.wasm` with zero host imports (`passed=1 failed=0`) and passes end-to-end inside Node.js via `load-wasm.mjs` (`fnv1a_32("foobar") >>> 0 === 3214735720`).

## Use when
- You need one small, pure, CPU-bound kernel (parsing, hashing non-security checksums, text scanning, formatting, math) inside Node.js or a browser without spawning subprocesses or managing OS-specific binaries.
- You want strict sandboxing (no host imports, no filesystem or network access).

## Do NOT use when
- The kernel needs direct network, filesystem, MySQL/PostgreSQL, or OS access.
- The logic is cryptography, TLS, password hashing, or auth (Blood's crypto/TLS is unaudited).
- Transferring huge data back and forth across the JS↔Wasm boundary dominates runtime.

**Quick start:** `node bin/bloody-code.cjs --add wasm <project>` puts a working sample in `blood/wasm/`.

## Workflow
1. **Measure baseline first** in JS/TS on a real input and record output checksums.
2. Read the live official Blood skill (`https://github.com/anomalyco/blood/blob/dev/skills/blood/SKILL.md`, baseline `v0.0.30`) and Blood's `docs/targets.md` for current WebAssembly flags (requires `wasm-ld`).
3. Compile the isolated Blood kernel to `wasm32-unknown-unknown` (no host imports where possible) and strip symbols for size comparison.
4. Load it with `templates/wasm-kernel/load-wasm.mjs`, which:
   - checks the file exists and refuses unexpected host imports by default,
   - validates required exported functions before returning the handle.
5. Verify identical output checksums against the JS baseline and benchmark **including** Wasm memory copy cost and gzipped bundle size.
6. Only keep the Wasm module if measured speed or bundle size justifies maintaining a second build step.

## Failure cases to watch
- **Missing `wasm-ld` / wasm32 Clang** on the developer or CI machine.
- **Unexpected imports:** a module that expects WASI/host functions will fail cleanly if `allowImports` is `false`.
- **Cold instantiation vs hot reuse:** compile and instantiate once at startup, not on every request.
