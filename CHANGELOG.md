# Changelog

## 0.1.0 — 2027-01-01 (initial release, local)

### Added
- **Works on any tech stack:** The scanner knows more than 30 languages, the common web, mobile, desktop, backend, data, and game frameworks, and 13 databases. Code is checked even when the stack is unknown. Before this, it was built around React, Spring Boot, and MySQL: it did not recognise 12 of 22 sample stacks, and in 7 of them it missed the login file.
- **Adds Blood to a project (`--add sidecar|wasm|spec`):** Puts a working starter in `blood/<name>/` with its own README and calling code for the languages the project uses. It never overwrites a file: on any conflict it writes nothing, and if writing fails halfway it removes what it wrote.
- **Finds possible races by reading the code:** `--check` looks inside functions in nine languages for "check, then create", "read, change, save back", and "finish twice". On a real Spring Boot backend that it used to call "skip", it now finds a double-registration bug, which was confirmed by running the real code. Checked on 24 small backends in eight more languages (common ORMs and raw SQL); live Node.js and Python backends confirm that the bugs really happen and that the safe versions hold.
- **Demo:** video, GIF, and a runnable Blood model (`docs/demo/`, `examples/tournament-registration/`).
- **Runs its tests on GitHub** for Linux, Windows, and macOS, including Node.js 18 (`.github/workflows/test.yml`).
- **Calling code for eight languages:** JavaScript/TypeScript, Python, Java, C#, Go, Rust, PHP, and Ruby, all passing the same checks.
- **Read-only scanner (`--check`, `--json`):** Reports languages, stacks, databases, coding-agent configs, local toolchain status, security files to keep Blood out of (`auth`, `jwt`, `crypto`, `payments`, etc.), hot-path candidates, design-time concurrency spec candidates, and how each language in the project could call Blood.
- **Non-destructive multi-agent installer (`--install`, `--update`, `--remove`, `--dry-run`, `--agent auto|all|LIST`):** Manages concise Bloody Code rules across `AGENTS.md`, `CLAUDE.md`, `.agents/rules/bloody-code.md`, `.cursor/rules/bloody-code.mdc`, and `.opencode/skills/bloody-code/SKILL.md`, linking to upstream `anomalyco/blood` `skills/blood/SKILL.md` (`v0.0.30` baseline).
- **4 playbooks:** Design-time state/race spec, sidecar CLI, Wasm kernel, and native-stack test-speed guide.
- **Verified Blood `0.0.30` starters + tested host callers:**
  - `blood-wordcount` (`121,432 B` Linux binary) + Node.js, Python, and Java 17 callers.
  - `blood-checksum` (`4,252 B` pure `.wasm`, zero host imports) + Node.js loader.
  - `blood-booking-spec` (2-actor race vs atomic claim model).
- **Repeatable benchmarks (`bench/`):** Checksum-verified win (`10 MB` CLI `1.43–2.79×` vs Python builtins, `25–29×` vs loop), tie (`4 MB` Wasm vs JS), and loss (`26 B` × 100 calls, over `1,000×` slower). Timings vary between runs.
- **Agent eval pack (`evals/`):** 5 prompts + strict pass/fail rubric, run on Codex with and without the rules (`evals/RESULTS.md`). The rules now tell agents to explain why, which raised strict passes from 1 to 7 of 10. On five new prompts: 7 of 10 with the rules, 5 of 10 without. A less clean run of the same prompts with Claude helpers: 6 of 10 with, 4 of 10 without.
- **Automated tests (`npm test`):** 167 tests covering scanner (22 sample stacks), `--add`, calling code in every language (Go, Rust, PHP, and Ruby are skipped where their tools are missing), installer, playbooks, host callers, Wasm loading, hardening fixes, and eval schema.

### Hardening fixes during build
- Excluded `index.js` false positives and `test-*`/`test_*` test files from hot-path detection.
- Scanner now splits names into whole words, so `AuthController.java` and `user_auth_parser.py` are flagged as security files, and Java names such as `BookingService.java` are found as candidates. UI files (`.tsx`, `.vue`, `booking_screen.dart`, `BookingActivity.kt`, and so on) are never suggested.
- Scanner now looks 20 folders deep (was 8) and warns when it skips anything deeper.
- Installer now keeps the user's text and line endings exactly, and leaves files that are not UTF-8 untouched.
- `--add` and `--install` no longer crash on Linux and macOS when a file has the name of a folder they need (for example a program called `blood`). They leave it alone and say why.
- `SidecarCaller.java` now stops endless output at the limit. Before, it kept reading until the timeout and reported the wrong reason.
- Fixed large-stdin deadlock and `Integer.MAX_VALUE` overflow in `SidecarCaller.java`.
- Switched `call_sidecar.py` to `subprocess.Popen` bounded streaming reads with early kill and `math.isfinite()` checks.
- Blocked symlink and non-file `.bak` overwrites in `lib/install.cjs`.
- Rejected empty/whitespace-only `--agent` values with exit code `2`.
