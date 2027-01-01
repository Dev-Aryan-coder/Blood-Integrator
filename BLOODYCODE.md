# Plan: Bloody Code (`Blood-Integrator`)

## Goal
Build **Bloody Code**, an open-source, zero-dependency CLI that **adds Blood to any working project, in any tech stack, where it really helps**. It finds the places where Blood fits, shows how the project can call it, scaffolds a safe starter with one source of truth, and gives AI coding agents (Claude Code, Codex, Cursor, OpenCode, Antigravity) the same rules. It keeps Blood out of places where it would do harm.

> **Direction corrected `2027-01-01`:** The original idea was Blood integration for any stack. Phases 1–6 narrowed it to React, Spring Boot, and MySQL, and focused on refusing bad fits. The scanner, rules, and docs now cover any stack. Real integration (`--add`) is Phase 7.

Repo: `https://github.com/Dev-Aryan-coder/Blood-Integrator.git` (first pushed `2027-01-01`; default product name: **Bloody Code**).

> **Naming note:** Product is **Bloody Code**, repo is **Blood-Integrator**. Decide before Phase 6 whether to rename the GitHub repo to `bloody-code` so the URL, README title, and CLI command match.

## Main journey
1. Developer runs `node bin/bloody-code.cjs --check` (later `npx bloody-code --check`) in any project folder (read-only).
2. Bloody Code detects the languages, frameworks, and databases (any stack), existing agent configs, and whether `blood` / Clang / MSVC / `wasm-ld` are installed locally.
3. It prints an honest **Blood Fit Report**: what **might fit** (CPU-heavy parsers/scanners, tricky state/race rules), how the project could call Blood, what to **skip** (the main app, its UI, and its database tests), and local toolchain readiness.
4. Developer runs `--add sidecar|wasm|spec` to put a working Blood starter in their project.
5. Developer runs `--install --dry-run`, then `--install` to add thin, non-destructive rules for their coding agent(s) pointing to `anomalyco/blood`'s live official `skills/blood/SKILL.md` (not a stale copy).
6. When a coding agent works on a real candidate, it follows Bloody Code's playbook: benchmark baseline first → build **one** source of truth (sidecar CLI, Wasm kernel, or design-time `verify` spec) → keep real tests in the native stack.

## Requirements
| ID | What must be true | Phase | Status |
|---|---|---|---|
| R1 | A real Blood binary compiles and passes a hello + test check locally (or via WSL2) so templates are never shipped blind. | 0 | done |
| R2 | `--check [path]` scans a project read-only and prints stack, agent configs, toolchain status, and an honest Use / Maybe / Skip Blood verdict (also `--json`). | 1 | done |
| R3 | `--check` detects React/JS/TS, Java/Spring Boot, Python, MySQL/PostgreSQL cues, and flags crypto/auth/payment folders as **Do NOT use Blood**. | 1 | done |
| R4 | `--install` / `--update` / `--remove` / `--dry-run` manages thin Bloody Code rules for `AGENTS.md`, `CLAUDE.md`, `.agents/`, `.cursor/rules/`, and OpenCode skills. | 2 | done |
| R5 | Installed rules point agents to `anomalyco/blood`'s upstream `skills/blood/SKILL.md` and record the tested Blood version (`v0.0.30` baseline). | 2 | done |
| R6 | Playbooks + starters for: (a) design-time race/state spec, (b) sidecar CLI + JS/TS, Python, Java (`ProcessBuilder`) callers, (c) Wasm starter + Node caller, (d) native-stack test-speed fallback (no Blood). | 3 | done |
| R7 | Reproducible benchmark suite measuring baseline JS/Python/Java vs Blood on 2 real hot-path tasks **and** 1 case where the native stack wins. | 4 | done (JS + Python; Java not benchmarked) |
| R8 | Agent evaluation pack with 5 real prompts (good fit, React/Spring Boot/MySQL refusal, crypto/auth refusal, race-condition check, missing toolchain). | 5 | done on Codex (new prompts: 7 of 10 with rules, 5 of 10 without, `evals/RESULTS.md`) and, less cleanly, on Claude helpers (6 of 10 and 4 of 10); other agents untested |
| R9 | Clear 5-second README with demo clip/screenshot of `--check`, honest benchmark table, MIT license, and `CHANGELOG.md`. | 6 | done (repo name still to decide) |
| R10 | `--check` works on any tech stack: common languages, frameworks, and databases are recognised, and code is checked even when the stack is unknown. | 7 | done (22 sample stacks tested; real code checked for some of them) |
| R11 | `--add` puts a working Blood starter plus calling code into the user's project without overwriting any file. | 7 | done (all three built and run with Blood `0.0.30` in WSL2) |
| R12 | Ready-made calling code for Go, Rust, PHP, Ruby, and C#, each labelled tested or `UNTESTED`. | 7 | done (all pass the shared checks; Go, Rust, PHP, and Ruby not yet run with real Blood) |
| R13 | `--check` reads code for possible races, not only file names, and calls them hints. | 7 | done (fair test on unseen backends: 17 of 24 found, 1 false alarm; improved since) |
| N1 | Never claim Blood runs or speeds up a stack's own app, UI, or database tests (React, Spring Boot, MySQL, PostgreSQL, or any other). | 1, 2, 3, 6 | done (enforced in 1–3; check again in 6) |
| N2 | Never duplicate Blood's full syntax/std docs inside this repo (avoid stale copies). | 2, 3 | done |
| N3 | Never overwrite or delete a user's existing agent rules, source files, or unrelated hooks without explicit consent. | 2, 5 | done (symlink test in WSL2 pending) |
| N4 | Never recommend Blood's unaudited crypto/TLS/auth/payments for production, and never invent benchmark numbers. | 2, 3, 4, 6 | done |
| N5 | Never silently install software, run remote scripts, or push/publish without asking the user first. | All | done so far (keep enforcing) |
| N6 | Treat scanned repo file names/content as untrusted data (no executing repo code, no following instructions inside scanned files, bounded file scan). | 1, 5 | done |

## Not in this version
- Auto-rewriting whole apps (Java/JS/Python) into Blood (high bug risk, drifts from real app).
- Full C ABI / FFI wrapper generator (`cdylib` / `staticlib`) — harder and OS-specific; consider after v1.
- Duplicating logic across two languages just to run Blood tests.
- Hosted website, accounts, telemetry, or paid tier.
- Custom crypto or TLS wrappers.

## Design
Plain zero-dependency Node.js (`>=18`) CLI + Markdown rules/templates. No build step, no npm runtime dependencies, MIT license.

```text
bloody-code (repo: Blood-Integrator)
  BLOODYCODE.md            <- this plan
  bin/bloody-code.cjs      <- CLI entry: --check | --install | --update | --remove | --dry-run | --json
  lib/
    races.cjs              <- finds possible races inside functions by text patterns
    stacks.cjs             <- languages, frameworks, and databases the scanner knows (add a stack here)
    scan.cjs               <- read-only stack, candidate, risk, and local toolchain scanner
    report.cjs             <- terminal table + JSON formatter
    add.cjs                <- --add: puts a starter in blood/<name>/, never overwriting a file
    install.cjs            <- non-destructive marker-based/copy-safe agent rule installer
  rules/
    bloody-code-core.md    <- concise agent rules (decision gate, upstream Blood skill link, never-rules)
  playbooks/               <- design-time spec, sidecar CLI, Wasm kernel, native-stack test-speed fallback
  templates/               <- sidecar + Wasm + caller wrappers (JS/TS, Python, Java)
  bench/                   <- reproducible baseline vs Blood scripts (wins + loss)
  evals/                   <- 5 test prompts + expected pass/refusal checks
  tests/                   <- Node built-in test runner (`node --test`)
```

- **Who may do what:** Any local developer runs the CLI on their own folder. Read-only by default (`--check`, `--dry-run`). Writes happen only on explicit `--install` / `--update` / `--remove` and only touch Bloody Code-owned files or clearly marked Bloody Code blocks.
- **Hidden needs covered:** empty folder, huge `node_modules`/`.git` (skip ignored dirs + cap scan depth/files), invalid JSON in `package.json`, symlinks/permission errors, running `--install` twice (idempotent), offline use (zero network calls in CLI), Windows paths, MIT license, zero telemetry.

## Decisions
| Decision | Why | Rejected |
|---|---|---|
| Plain Node.js (`>=18`, `.cjs`, zero deps) | Already installed here (`v26.8.1`), cross-platform, instant `npx`, matches `Antigravity-Skill-Kit` pattern | Python (packaging friction for JS devs), Rust/Blood CLI (chicken-and-egg before Blood installs) |
| Honest filter + bridge angle | Real gap Blood's own `skills/blood/` does not cover; wins developer trust | Generic "10× faster in any stack" prompt pack |
| Reference upstream `skills/blood/SKILL.md` | Avoids daily staleness during pre-alpha churn (`v0.0.26` → `v0.0.30` in 4 days) | Copying Blood syntax docs into this repo |
| Test locally with `node --test` | Built into Node, zero dependencies | Adding Jest/Vitest for a tiny CLI |
| Keep repo under `Blood-Integrator/` | Matches cloned GitHub repo cleanly, separate from workspace `.agents/` | Mixing project code into the parent workspace folder |

## Assumptions, local reality & risks
Verified on the development machine (`2027-01-01`):
- **Windows host:** `node` (`v26.8.1`), `npm`, `git`, `wsl`, `winget`, `python` (`Python314`), `java`/`javac` (`jdk-17`), `gh`. Native `blood`, `clang`, `lld-link`, `cl`, `wasm-ld` are absent.
- **WSL2 `Ubuntu-24.04`:** `blood 0.0.30` (`#b47e811c`), `clang 18.1.3`, `wasm-ld` (`Ubuntu LLD 18.1.3`).

| Risk / assumption | What we do |
|---|---|
| Windows Blood is experimental and requires LLVM + MSVC Build Tools + `install.ps1` | Ask user before installing anything; recommend WSL2 Linux path if available, otherwise native Windows prereqs + `install.ps1` |
| Blood breaking changes before 1.0 | Pin tested Blood version in rules/templates (`v0.0.30`) and note tested date |
| Launching untested templates hurts credibility | Hard gate: do **not** mark any Blood template "verified" or publish benchmark numbers until Phase 0 + Phase 4 actually run |
| Users confuse repo name vs product name | Decide rename (`Blood-Integrator` → `bloody-code`) before Phase 6 |
| Agent ignores refusal rules in long chats | Include 5 evaluation prompts in Phase 5 and keep rules short & high-signal |

## Phases

### Phase 0: Prove Blood toolchain locally (approval required)
- Covers: R1, N5
- Needs first: Explicit user "yes" on **which** install path:
  - Option A (chosen & completed): Installed Blood inside **WSL2 Ubuntu 24.04** (`x86_64-unknown-linux-gnu`).
  - Option B (not used): Native Windows (experimental).
  - Option C (not used): Defer Phase 0.
- Tasks:
  - [x] Confirm WSL2 distro / user install choice (Ubuntu 24.04 installed by user).
  - [x] Install toolchain (`clang` `18.1.3`, `wasm-ld` / LLD `18.1.3`) + Blood (`v0.0.30` `#b47e811c`, store `#0a10e4f8`).
  - [x] Run `blood --version`, create throwaway project, run `blood check`, `blood test`, and `blood run`.
- Done when:
  - [x] Real `blood --version` and `blood test` output recorded with date.
- Result: _Done `2027-01-01` inside WSL2 `Ubuntu-24.04`: `blood 0.0.30 (#b47e811c, store vintage #0a10e4f8)`, `ok: check`, `ok listed=0 picked=1 executed=1 passed=1 failed=0 skipped=0 refused=0`, `hello from hello`. Local agent skill: `~/.blood/toolchains/v0.0.30/share/skill/SKILL.md`. Note: `rm -rf /tmp/blood-phase0-check` cleaned up the throwaway test project._

### Phase 1: Thin line — read-only `--check` scanner + honest report
- Covers: R2, R3, N1, N6
- Needs first: None (can start right away with Node.js, even if Phase 0 is deferred).
- Tasks:
  - [x] Create `package.json` (`bloody-code`, `bin`, `engines: >=18`, `MIT`), `LICENSE`, `.gitignore`.
  - [x] Build `lib/scan.cjs` (stack detection, candidate heuristics, crypto/auth/SQL risk flags, existing agent config detection, local toolchain check).
  - [x] Build `lib/report.cjs` (clean terminal table + `--json` output with Use / Maybe / Skip Blood verdict).
  - [x] Build `bin/bloody-code.cjs` (`--check`, `--json`, `--help`, exit codes).
  - [x] Add `tests/scan.test.cjs` covering empty dir, React+Spring Boot+MySQL sample, Python CSV/log sample, crypto/auth dir, missing `package.json` / bad JSON.
- Must handle: non-existent path, empty folder, huge dirs (`node_modules`, `.git`, `target`, `dist`), broken JSON, Windows/POSIX paths, no network.
- Done when:
  - [x] `node --test` passes on all fixtures.
  - [x] Running `node bin/bloody-code.cjs --check` on a mock React+Spring Boot+MySQL fixture clearly says **Skip Blood for app/DB tests**.
- Result: _Done `2027-01-01`. `npm test` (`node --test`): **12 passed, 0 failed** (after fixing 2 real bugs caught by tests: bare `index` matched `src/index.js`, and `log_scanner.py` failed the trailing-boundary regex). Tested CLI on self and a temp React + Spring Boot + MySQL + PostgreSQL mock repo. **Not tested:** symlink-loop skipping on Windows (requires symlink privileges), unreadable-dir permissions, and a real 5,000+ file repo (only capped at `maxFiles: 3` in test). Also note: `git` repo is still uncommitted and unpushed._

### Phase 2: Non-destructive multi-agent installer
- Covers: R4, R5, N2, N3, N5
- Needs first: Phase 1 done.
- Tasks:
  - [x] Write `rules/bloody-code-core.md` (short, high-signal, points to upstream `anomalyco/blood` `skills/blood/SKILL.md`, version tag).
  - [x] Build `lib/install.cjs` supporting `--install`, `--update`, `--remove`, `--dry-run` for `AGENTS.md`, `CLAUDE.md`, `.agents/`, `.cursor/rules/`, OpenCode.
  - [x] Use idempotent marker blocks for shared files (`AGENTS.md`, `CLAUDE.md`) so user text is never overwritten; save `.bak` before modifying managed files on `--update`.
  - [x] Add `tests/install.test.cjs` (fresh repo, existing `AGENTS.md`, double-install idempotency, `--remove` leaves user text untouched, `--dry-run` writes nothing).
- Done when:
  - [x] `node --test` passes and throwaway folder diff confirms zero data loss on existing user files.
- Result: _Done `2027-01-01`. `npm test`: **22 passed, 0 failed** (12 scan + 10 install). Verified `--install --agent all --dry-run`, `--install --agent all`, and `--remove` on a temp folder with existing `AGENTS.md` (preserved `# My Project Rules`). Added `isInsideRoot()` helper using `path.relative()` to prevent prefix-collision bugs in ancestor symlink/prune checks. **Not tested:** symlink target refusal on Windows (needs symlink privileges), live reloading inside OpenCode/Cursor/Claude Code itself._

### Phase 3: Integration playbooks & starter templates
- Covers: R6, N1, N2, N4
- Needs first: Phase 2 done (+ Phase 0 to verify Blood templates compile; otherwise mark templates `UNTESTED`).
- Tasks:
  - [x] Write 4 short playbooks: design-time race/state spec, sidecar CLI, Wasm kernel, native-stack test-speed fallback (React/Vitest, Spring Boot/JUnit, SQL).
  - [x] Add minimal templates: sidecar CLI (`blood-wordcount/` + JS/TS, Python, and Java `ProcessBuilder` callers); Wasm kernel (`blood-checksum/` + Node loader); design-time spec (`blood-booking-spec/`).
  - [x] Verify host callers via automated tests AND compile/test/run all 3 `.blood` packages on real `blood 0.0.30` in WSL2 `Ubuntu-24.04`.
- Done when:
  - [x] Every playbook has clear "Use when / Do NOT use when" + verified status.
- Result: _Done `2027-01-01` (both host AND Blood sides). `npm test`: **35 passed, 0 failed** (after Phase 5 review fixes). In WSL2 `blood 0.0.30`: `blood-wordcount` (`ok: check`, `passed=3`, built `119K` Linux binary, output `{"bytes":26,"lines":2,"words":4}`), `blood-checksum` (`ok: check`, `passed=1`, built `4.2K` `.wasm` with zero host imports, passed live inside Node.js `load-wasm.mjs` returning `3214735720`), `blood-booking-spec` (`ok: check`, `passed=2`). Caught & fixed `.bytes()` → `std.bytes.of_str(...).view_of()` and a `b: .Confirmed` typo before building. Also removed stray `__pycache__/` and added `__pycache__/` + `*.pyc` to `.gitignore`._

### Phase 4: Reproducible benchmarks (Wins AND Loss)
- Covers: R7, N4
- Needs first: Phase 0 + Phase 3.
- Tasks:
  - [x] Build 2 real hot-path comparisons (`10 MB` log wordcount: Blood sidecar vs Python 3.12 builtins & byte loop; `4 MB` FNV-1a 32-bit: Blood `4.2K` Wasm vs Node.js `v26.8.1`) with pinned deterministic inputs and exact checksum verification.
  - [x] Build 1 honest loss case (26-byte payload × 100 calls: Blood sidecar over `1,000×` slower than in-process Python due to spawn overhead).
  - [x] Save reproducible scripts (`bench/run-wsl.sh`, `bench/run-wasm.mjs`) + machine specs + date + raw numbers in `bench/README.md`.
- Done when:
  - [x] Re-running the scripts reproduces every checksum and artifact size, and the checksums match across languages.
  - [ ] Re-running gives stable timings. **Not met:** ratios vary between runs (see "Reruns" in `bench/README.md`).
- Result: _Done `2027-01-01` (checksum-verified). `10 MB` wordcount: Blood `74.67 ms` vs Python builtins `106.94 ms` (`1.43×`, rerun `2.79×`) vs Python byte loop `2,181.49 ms` (`29.22×`, rerun `25.33×`). `4 MB` FNV-1a Wasm: **tie** (first run Blood `10.75 ms` vs JS `12.45 ms`, but a longer alternating check gave JS `9.5 ms` vs Blood `10.0 ms`). Tiny `26 B` × 100 calls: Blood `217.38 ms` vs Python `0.1564 ms` (`1,390×` slower, rerun `1,149×`). Artifacts: CLI `121,432 B` (`62,055 B` gzip), Wasm `4,252 B` (`1,818 B` gzip). **Not included:** Java benchmark (not installed in WSL2) and a fair Node.js wordcount._

### Phase 5: Agent evals & hardening
- Covers: R8, N3, N6
- Needs first: Phase 3 (+ Phase 4 for benchmark rules).
- Tasks:
  - [x] Write 5 evaluation prompts + pass/fail rubric in `evals/`.
  - [x] Run edge-case & security audit on CLI and templates (fixed `test-*`/`test_*` filename false positive, Java `SidecarCaller` large-stdin deadlock, and missing `timeout`/`maxBytes <= 0` validation across Node, Python, and Java callers).
  - [x] Test on a real open-source sample repo (`Antigravity-Skill-Kit`, 179 files) and record gaps.
- Done when:
  - [x] All tests pass (`56 passed, 0 failed`). The first review (35 tests) missed five scanner and installer bugs, which are now fixed and tested.
  - [x] Live eval runs recorded against at least 1 coding agent (Codex, 50 scored chats, plus 20 less clean Claude helper chats, all final answers saved in `evals/results/`).
- Result: _Mostly done `2027-01-01`. `npm test`: **35 passed, 0 failed** (after fixing Python streaming stdout buffering, `NaN`/`Inf`/`bool` validation, `.bak` symlink overwrite, empty `--agent` fallback, and Java `Integer.MAX_VALUE` overflow). A second review the same day fixed missed security file names, missed Java class names, silently skipped deep folders, changed line endings, and damaged non-UTF-8 files: **56 passed, 0 failed**._

### Phase 7: Any stack and real integration (do this before the Phase 6 launch)
- Covers: R10, R11, R12
- Needs first: Phases 1–5.
- Tasks:
  - [x] Widen the scanner to any stack (`lib/stacks.cjs`) and test it on 22 sample stacks.
  - [x] Compare old and new scanner results on real projects already on the development machine (no files lost, no new serious false alarms).
  - [x] Rewrite the README, rules, and plan around adding Blood to any project.
  - [x] Build `--add sidecar|wasm|spec [path]` with `--dry-run`, never overwriting a file.
  - [x] Add calling code for Go, Rust, PHP, Ruby, and C#.
  - [x] Test a fresh clone from GitHub and every README step.
  - [x] Run the Go, Rust, PHP, and Ruby checks on a machine that has those tools (`.github/workflows/test.yml` does this on GitHub), then remove their `UNTESTED` labels.
  - [ ] Test the reworded rules on an agent with new prompts.
- Done when:
  - [x] All tests pass (`163 passed, 0 failed, 4 skipped` on the development machine, because Go, Rust, PHP, and Ruby are not installed here).
  - [x] `--add` puts a starter into a fresh project and that starter really runs.

### Phase 6: README, demo, and public launch
- Covers: R9, N1, N4, N5
- Needs first: Phases 1–5 verified.
- Tasks:
  - [ ] Confirm repo naming (`Blood-Integrator` vs `bloody-code`).
  - [x] Record a terminal demo (50-second video and GIF from real output).
  - [x] Write crisp 5-second `README.md` with real benchmark numbers, honest limits, and `CHANGELOG.md`.
  - [x] Review files for secrets/large files (`0` secret hits, `0` files > 512 KB, `npm pack --dry-run` checked).
  - [ ] Ask user before `git commit`, `git push`, tag `v0.1.0`, or publishing launch posts (`Show HN`, Reddit, X).
- Done when:
  - [ ] Fresh clone test passes; user approves commit/push/launch copy.
- Result: _Prep done `2027-01-01`. `README.md` and `CHANGELOG.md` written, then corrected after benchmark reruns; `npm test`: **56 passed, 0 failed**. Caught `__pycache__/call_sidecar.cpython-314.pyc` leaking into `npm pack --dry-run` after Python tests — added `PYTHONDONTWRITEBYTECODE=1` to Python test spawns and removed the `.pyc` directory. **Still open:** rest of Phase 7, repo rename decision, and launch. First commit pushed and Codex evals done `2027-01-01`._
