# Bloody Code

**Stop AI coding agents from forcing [Blood](https://github.com/anomalyco/blood) into React, Spring Boot, or MySQL tests.**

Bloody Code is a zero-dependency Node.js CLI scanner and non-destructive multi-agent rule pack (`AGENTS.md`, `CLAUDE.md`, `.agents/`, `.cursor/rules/`, OpenCode). It inspects any project read-only, tells you **honestly** where Blood fits (isolated hot-path sidecar CLIs, tiny Wasm kernels, design-time race specs), and refuses bad fits (app/UI/DB tests, auth, payments, unaudited crypto/TLS).

> **Pre-alpha notice:** Blood (`v0.0.30` tested baseline, `2027-01-01`) has no backward compatibility before 1.0, experimental Windows support, and unaudited crypto/TLS bindings. Bloody Code links to Blood's live official [`skills/blood/SKILL.md`](https://github.com/anomalyco/blood/blob/dev/skills/blood/SKILL.md) instead of copying stale syntax.

---

## See it in 5 seconds

Real `--check` output (shortened) on a React + Spring Boot + MySQL + PostgreSQL mock repo:

```text
Bloody Code v0.1.0 — Blood Fit Report (read-only)
VERDICT [MAYBE]: Do NOT use Blood for main app or DB tests. Worth evaluating Blood only on isolated candidate(s): 0 hot-path file(s), 1 state/concurrency spec candidate(s). Benchmark baseline first. Keep Blood strictly out of 1 sensitive file(s)/folder(s).

Stacks: Java, Spring Boot, Node.js / JS, TypeScript, React
Databases: MySQL, PostgreSQL

Skip Blood here (keep native tests):
  - Spring Boot API/bean tests (stay in JUnit / Mockito / Testcontainers; Blood cannot run JVM/Spring)
  - React UI tests (stay in Vitest / Jest / Playwright; Blood cannot execute JS/DOM components)
  - MySQL / PostgreSQL query tests (Blood SQLite is not MySQL/Postgres; keep DB tests against the real engine)

Do NOT use Blood here (security / auth / payments):
  - backend/src/main/java/com/app/auth/AuthController.java

Maybe — design-time model-check candidates (check races/states before coding in native stack):
  - backend/src/main/java/com/app/booking/BookingService.java
```

---

## Use Blood / Maybe / Never

| Verdict | Examples | Rule |
| --- | --- | --- |
| **Skip Blood** | React UI tests, Spring Boot/JUnit API tests, MySQL/PostgreSQL tests, Express/FastAPI CRUD | Optimize tests inside your native stack first ([Playbook 4](playbooks/04-native-test-speed.md)). Never duplicate business logic just to test it in Blood. |
| **Never in prod** | Auth, login, JWT/OAuth, TLS, crypto, payments/billing, webhooks | Blood's crypto/TLS bindings are unaudited and pre-alpha has breaking changes. |
| **Maybe (benchmark first)** | CPU-heavy CSV/log/regex parsing, compression, tiny Wasm kernels, tricky booking/retry state races | Keep **one** source of truth via sidecar CLI or Wasm, or model-check a throwaway spec before writing native code. |

---

## Real measured benchmarks (one win, one tie, one loss)

Measured `2027-01-01` with `blood 0.0.30` (WSL2 `Ubuntu-24.04`), `Python 3.12.3`, and `Node.js v26.8.1` on an Intel i5-10210U. Exact checksums verified on every run. Checksums and file sizes repeat exactly; **timings do not** (one busy laptop), so treat the ratios as rough. Reruns, details & commands: [bench/README.md](bench/README.md).

| Benchmark | Blood | Baseline | Verdict |
| --- | ---: | ---: | --- |
| **10 MB log wordcount** (sidecar CLI, incl. spawn) | **`74.67 ms`** | Python builtins `106.94 ms` / byte loop `2,181.49 ms` | **Win:** `1.43×` faster vs builtins (`2.79×` on a rerun), `25–29×` vs loop |
| **4 MB FNV-1a 32-bit** (`4.2 KB` Wasm, `1.8 KB` gzip) | **`10.75 ms`** (incl. copy) | Node.js pure JS `12.45 ms` | **Tie:** short runs favoured Blood (`1.16–1.53×`), but a longer alternating check gave JS `9.5 ms` vs Blood `10.0 ms` |
| **26-byte tiny payload** (100 calls, honest **loss**) | `217.38 ms` (100 spawns) | Python in-process **`0.1564 ms`** | **Loss:** over `1,000×` slower (`1,390×`, rerun `1,149×`) — never spawn per tiny call |

Artifact sizes: `blood-wordcount` `121,432 B` (`62,055 B` gzip) · `blood-checksum.wasm` `4,252 B` (`1,818 B` gzip, zero host imports).

---

## Quick start

Requires Node.js `>= 18`. Zero runtime dependencies, zero network calls, zero telemetry.

```bash
git clone https://github.com/Dev-Aryan-coder/Blood-Integrator.git
cd Blood-Integrator

# 1. Run tests (56 built-in node:test checks)
npm test

# 2. Scan any project read-only
node bin/bloody-code.cjs --check /path/to/your-project
node bin/bloody-code.cjs --check /path/to/your-project --json

# 3. Preview, then install thin rules non-destructively
node bin/bloody-code.cjs --install /path/to/your-project --dry-run
node bin/bloody-code.cjs --install /path/to/your-project
# Target specific agents: --agent auto|all|agents,claude,antigravity,cursor,opencode

# 4. Update or remove only Bloody Code-managed blocks/files
node bin/bloody-code.cjs --update /path/to/your-project
node bin/bloody-code.cjs --remove /path/to/your-project
```

**Non-destructive by design:**
- Shared files (`AGENTS.md`, `CLAUDE.md`) only edit inside `<!-- bloody-code:start -->` ... `<!-- bloody-code:end -->`. Malformed markers are refused.
- Dedicated rule files (`.agents/rules/bloody-code.md`, `.cursor/rules/bloody-code.mdc`, `.opencode/skills/bloody-code/SKILL.md`) are only updated/removed when they contain our `bloody-code:managed` marker. `--update` saves a `.bak` backup and refuses symlink/non-file `.bak` paths.
- Your own text and line endings (CRLF or LF) stay as they are. Files that are not UTF-8 are left untouched, with the reason shown.

---

## What is inside

| Path | Contents |
| --- | --- |
| `bin/bloody-code.cjs`, `lib/` | Read-only scanner, honest report formatter, non-destructive multi-agent installer |
| `rules/bloody-code-core.md` | Short decision gate linking to upstream `anomalyco/blood` `skills/blood/SKILL.md` |
| `playbooks/` | Design-time race spec, sidecar CLI, Wasm kernel, native-stack test-speed guide |
| `templates/sidecar-cli/` | Verified `blood-wordcount` Blood CLI + tested Node.js, Python, and Java 17 callers (no shell, timeouts, bounded reads) |
| `templates/wasm-kernel/` | Verified `blood-checksum` (`4.2 KB`, zero host imports) + tested Node.js loader |
| `templates/design-time-spec/` | Verified `blood-booking-spec` (proves check-then-book race vs atomic fix) |
| `bench/` | Reproducible WSL2 + Node.js benchmark scripts and real measured results |
| `evals/` | 10 agent evaluation prompts (5 held out), strict pass/fail rubric, and [results](evals/RESULTS.md) |
| `tests/` | 56 unit/integration tests across Node, Python, Java, and WebAssembly |

---

## Honest limits (what is NOT done yet)
- **Agent evals are small:** Only Codex was tested cleanly (2 tries per prompt): on five new prompts, 7 of 10 strict passes with the rules and 5 of 10 without. Answers that broke a hard safety rule: 0 of 20 with the rules, 4 of 20 without. With the rules, the agent also read the project's own code less often. A less clean run with Claude helpers gave 6 of 10 with the rules and 4 of 10 without; Claude refused the bad ideas even without the rules. See [evals/RESULTS.md](evals/RESULTS.md). OpenCode, Claude Code, Cursor, and Antigravity are untested.
- **Names only:** The scanner judges source files by file and folder name, not by reading the code. Login code in a file called `helpers.js` will not be flagged, so review candidates yourself.
- **Demo GIF:** Not recorded yet.
- **Missing benchmarks:** Java was not run (it is installed on the Windows host, not inside WSL2), and the 10 MB wordcount has no fair Node.js comparison yet.
- **Windows native Blood:** Experimental in `0.x`; all Blood verification above ran in WSL2 `Ubuntu-24.04`.
- **Naming:** Product name is **Bloody Code**; repository URL is currently `Blood-Integrator`.
- **Out of scope:** Auto-rewriting full apps into Blood, C ABI wrapper generation, custom crypto/TLS wrappers.

## License
[MIT](LICENSE). Not affiliated with Anomaly or Google.
