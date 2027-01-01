# Bloody Code

[![Tests](https://github.com/Dev-Aryan-coder/Blood-Integrator/actions/workflows/test.yml/badge.svg)](https://github.com/Dev-Aryan-coder/Blood-Integrator/actions/workflows/test.yml)

**Add [Blood](https://github.com/anomalyco/blood) to any project, in any tech stack, where it really helps.**

Bloody Code is a zero-dependency Node.js CLI that looks at a working project (web, mobile, desktop, backend, data, or scripts) and answers three questions:

1. **Where could Blood help?** Slow parsers, scanners, and codecs, or tricky booking/stock/retry logic.
2. **How would this project call it?** As a small command-line program, or as Wasm.
3. **Where must it stay out?** Logins, payments, crypto, the main app, and its UI and database tests.

Then it **adds a working Blood starter to your project** with one command, without overwriting any of your files.

![Demo: finding and fixing a real double-registration bug](docs/demo/demo.gif)

*A real Spring Boot backend: the scanner finds the spot, Blood finds the exact order of events, and the real Java code confirms it. [Watch as video](docs/demo/demo.mp4) or [run the model yourself](examples/tournament-registration/).*

It also installs short rules so AI coding agents (Claude Code, Codex, Cursor, OpenCode, Antigravity) follow the same advice.

> **Pre-alpha notice:** Blood (`v0.0.30` tested baseline, `2027-01-01`) has no backward compatibility before 1.0, experimental Windows support, and unaudited crypto/TLS bindings. Bloody Code links to Blood's live official [`skills/blood/SKILL.md`](https://github.com/anomalyco/blood/blob/dev/skills/blood/SKILL.md) instead of copying stale syntax.

## Try it in one minute

You only need [Node.js](https://nodejs.org/) 18 or newer and Git. This scans a small sample backend that is included, with three planted race bugs:

```bash
git clone https://github.com/Dev-Aryan-coder/Blood-Integrator.git
cd Blood-Integrator
node bin/bloody-code.cjs --check tests/backends/live/node
```

Then point `--check` at your own project. It only reads files and never changes them.

---

## See it in 5 seconds

Real `--check` output (shortened) on a small sample project with Laravel, Vue, PostgreSQL, and Redis:

```text
Bloody Code v0.1.0 — Blood Fit Report (read-only)
VERDICT [MAYBE]: Blood might fit in isolated parts of this project: 1 hot-path file(s), 1 state/concurrency spec candidate(s), 0 possible race(s) seen in the code. Measure your current code first. Do NOT use Blood for the main app, its UI, or its database tests. Keep Blood strictly out of 1 sensitive file(s).

Languages: PHP (5), JavaScript (1), Vue (1)
Stacks: PHP, Laravel, Node.js / JS, Vue
Databases: PostgreSQL, Redis

Maybe — hot-path candidates (benchmark baseline first; single source of truth via CLI or Wasm):
  - app/Services/CsvImportParser.php

Maybe — design-time model-check candidates (check races/states before coding in native stack):
  - app/Services/InventoryReservation.php

How this project could call Blood:
  - PHP: ready-made calling code in templates/sidecar-cli/call_sidecar.php
  - JavaScript: ready-made calling code in templates/sidecar-cli/call-sidecar.mjs, templates/wasm-kernel/load-wasm.mjs
  Add a working starter to this project: --add sidecar, --add wasm, or --add spec (never overwrites a file)

Do NOT use Blood here (security / auth / payments):
  - app/Http/Controllers/LoginController.php
```

---

## Which stacks work?

| What | Support today |
| --- | --- |
| **Scan and advice** | More than 30 languages by file extension, from JavaScript, Python, Java, and Go to PHP, Ruby, C#, C++, Swift, Kotlin, Dart, Elixir, and Lua. Works even when there is no manifest file. |
| **Finding races in the code** | Java, Kotlin, C#, JavaScript, TypeScript, Python, PHP, Ruby, and Go. It looks for "check, then create", "read, change, save back", and "finish twice". |
| **Framework names** | The common ones, such as React, Angular, Vue, React Native, Electron, Spring Boot, Android, Django, Laravel, Rails, ASP.NET, Flutter, Phoenix, and Unity. An unknown framework is not named, but its code is still checked. |
| **Databases** | MySQL, PostgreSQL, SQLite, SQL Server, Oracle, MongoDB, Redis, Cassandra, Elasticsearch, DynamoDB, ClickHouse, Firestore, and Supabase |
| **Ready-made code to call Blood** | JavaScript/TypeScript, Python, Java, C#, Go, Rust, PHP, and Ruby, all passing the same checks. Any other language that can start a program can still call a Blood command-line tool, but you write that part yourself. |

---

## Add Blood to your project

```bash
node bin/bloody-code.cjs --add sidecar /path/to/your-project --dry-run   # preview
node bin/bloody-code.cjs --add sidecar /path/to/your-project
```

| Starter | What you get in `blood/<name>/` | Use it for |
| --- | --- | --- |
| `sidecar` | A small Blood program, plus code to call it from the languages your project uses: JavaScript/TypeScript, Python, Java, C#, Go, Rust, PHP, or Ruby | Slow parsing, scanning, or counting of big files |
| `wasm` | A Blood function compiled to WebAssembly, plus a Node.js loader | Small, heavy functions inside Node.js |
| `spec` | A throwaway model that tries every order of events | Finding races in bookings, stock, or retries before you code them |

Each starter is a working sample with its own README: build it, try it, then replace the sample with your own logic.

- **Your files are safe:** everything goes into `blood/<name>/`. If a different file is already in the way, nothing at all is written. To undo it, delete the folder.
- **You need Blood and Clang to build it** (plus `wasm-ld` for `wasm`). Follow [Blood's own install steps](https://github.com/anomalyco/blood#get-started). It supports macOS 15+ on Apple Silicon and Linux. On Windows, use WSL2, because native Windows support is experimental. Bloody Code never installs anything for you.
- **Scanning needs no Blood at all.** `--check`, `--add`, and `--install` work without it.
- **Other languages** (Kotlin, Swift, Elixir, and so on) get the Blood program and written instructions, but no ready-made calling code.

---

## Use Blood / Maybe / Never

| Verdict | Examples | Rule |
| --- | --- | --- |
| **Skip Blood** | The main app, UI, CRUD, and app/API/database tests in any stack (for example React, Laravel, Spring Boot, Flutter, PostgreSQL) | Blood can be called by your app, but it cannot replace your framework or database. Speed up slow tests inside your own stack first ([Playbook 4](playbooks/04-native-test-speed.md)). Never duplicate business logic just to test it in Blood. |
| **Never in prod** | Auth, login, JWT/OAuth, TLS, crypto, payments/billing, webhooks | Blood's `v0.0.30` release notes say its crypto, TLS, and their bindings are unaudited and not for production. Its README recommends a wrapper around AWS-LC, an audited library, but the wrapper itself has not been audited. |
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

# 1. Run tests (167 built-in node:test checks; a language is skipped if its tools are missing)
npm test

# 2. Scan any project read-only
node bin/bloody-code.cjs --check /path/to/your-project
node bin/bloody-code.cjs --check /path/to/your-project --json

# 3. Add a working Blood starter: sidecar, wasm, or spec
node bin/bloody-code.cjs --add sidecar /path/to/your-project

# 4. Preview, then install thin rules non-destructively
node bin/bloody-code.cjs --install /path/to/your-project --dry-run
node bin/bloody-code.cjs --install /path/to/your-project
# Target specific agents: --agent auto|all|agents,claude,antigravity,cursor,opencode

# 5. Update or remove only Bloody Code-managed blocks/files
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
| `bin/bloody-code.cjs`, `lib/` | Read-only scanner, honest report formatter, starter command (`--add`), non-destructive multi-agent installer |
| `rules/bloody-code-core.md` | Short decision gate linking to upstream `anomalyco/blood` `skills/blood/SKILL.md` |
| `playbooks/` | Design-time race spec, sidecar CLI, Wasm kernel, native-stack test-speed guide |
| `templates/sidecar-cli/` | Verified `blood-wordcount` Blood CLI + tested Node.js, Python, Java 17, C#, Go, Rust, PHP, and Ruby callers (no shell, timeouts, bounded reads) |
| `templates/wasm-kernel/` | Verified `blood-checksum` (`4.2 KB`, zero host imports) + tested Node.js loader |
| `templates/design-time-spec/` | Verified `blood-booking-spec` (proves check-then-book race vs atomic fix) |
| `examples/` | The Blood model from the demo, ready to run |
| `bench/` | Reproducible WSL2 + Node.js benchmark scripts and real measured results |
| `evals/` | 10 agent evaluation prompts (5 held out), strict pass/fail rubric, and [results](evals/RESULTS.md) |
| `tests/` | 167 unit/integration tests, including 22 sample stacks, 24 small backends in eight languages, two live backends that are hit with two requests at once, and one shared set of checks for all eight calling languages |

---

## Honest limits (what is NOT done yet)
- **Agent evals are small:** Only Codex was tested cleanly (2 tries per prompt): on five new prompts, 7 of 10 strict passes with the rules and 5 of 10 without. Answers that broke a hard safety rule: 0 of 20 with the rules, 4 of 20 without. With the rules, the agent also read the project's own code less often. A less clean run with Claude helpers gave 6 of 10 with the rules and 4 of 10 without; Claude refused the bad ideas even without the rules. See [evals/RESULTS.md](evals/RESULTS.md). OpenCode, Claude Code, Cursor, and Antigravity are untested.
- **The rules changed after the evals:** They were reworded to cover any stack, and the scores above are for the version before that. The new wording has not been tested on an agent.
- **Any stack, tested unevenly:** Each of the 22 sample stacks is a tiny made-up project. Real code was checked for Java, TypeScript, Python, Rust, Perl, C++, Angular, and Django, but not for mobile, PHP, Ruby, C#, or Elixir.
- **Go, Rust, PHP, and Ruby calling code has not met real Blood yet:** it passed every check on GitHub's Linux and Windows machines, but with a stand-in program instead of a real Blood one. The other four languages were also run with real Blood.
- **Starters were built on one system:** All three were added to a sample project, built with Blood `0.0.30` in WSL2, and run. The JavaScript, Java, and C# examples were run from Windows against the Linux program. macOS and native Windows builds are untested.
- **Names and text patterns only:** Slow code and security files are found by file and folder name, so login code in a file called `helpers.js` will not be flagged. Possible races are found by text patterns inside functions. Both are hints, not proof: they miss things, and they flag safe code, for example when the database already has a unique rule.
- **Race finding misses things:** In its one fair test (24 bugs in eight small backends it had never seen), it found 17 and gave 1 false alarm. It was improved afterwards and now finds all 72 bugs in the three test sets, but it was tuned on them. Real projects use styles it does not know. Only its Java findings were checked on many real projects.
- **Missing benchmarks:** Java was not run (it is installed on the Windows host, not inside WSL2), and the 10 MB wordcount has no fair Node.js comparison yet.
- **Windows native Blood:** Experimental in `0.x`; all Blood verification above ran in WSL2 `Ubuntu-24.04`.
- **Two names:** The tool is called **Bloody Code**; its repository is `Blood-Integrator`.
- **Out of scope:** Auto-rewriting full apps into Blood, C ABI wrapper generation, custom crypto/TLS wrappers.

## License
[MIT](LICENSE). Not affiliated with Anomaly or Google.
