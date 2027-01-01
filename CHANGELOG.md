# Changelog

## 0.1.0 — 2027-01-01 (initial release, local)

### Added
- **Read-only scanner (`--check`, `--json`):** Detects React, Next.js, Vue, Svelte, Node/TS, Java/Spring Boot, Python, Go, Rust, Blood, MySQL/PostgreSQL/SQLite/ORMs, coding-agent configs, local toolchain status, risk paths (`auth`, `jwt`, `crypto`, `payments`, etc.), hot-path candidates, and design-time concurrency spec candidates.
- **Non-destructive multi-agent installer (`--install`, `--update`, `--remove`, `--dry-run`, `--agent auto|all|LIST`):** Manages concise Bloody Code rules across `AGENTS.md`, `CLAUDE.md`, `.agents/rules/bloody-code.md`, `.cursor/rules/bloody-code.mdc`, and `.opencode/skills/bloody-code/SKILL.md`, linking to upstream `anomalyco/blood` `skills/blood/SKILL.md` (`v0.0.30` baseline).
- **4 playbooks:** Design-time state/race spec, sidecar CLI, Wasm kernel, and native-stack test-speed guide.
- **Verified Blood `0.0.30` starters + tested host callers:**
  - `blood-wordcount` (`121,432 B` Linux binary) + Node.js, Python, and Java 17 callers.
  - `blood-checksum` (`4,252 B` pure `.wasm`, zero host imports) + Node.js loader.
  - `blood-booking-spec` (2-actor race vs atomic claim model).
- **Repeatable benchmarks (`bench/`):** Checksum-verified win (`10 MB` CLI `1.43–2.79×` vs Python builtins, `25–29×` vs loop), tie (`4 MB` Wasm vs JS), and loss (`26 B` × 100 calls, over `1,000×` slower). Timings vary between runs.
- **Agent eval pack (`evals/`):** 5 prompts + strict pass/fail rubric, run on Codex with and without the rules (`evals/RESULTS.md`). The rules now tell agents to explain why, which raised strict passes from 1 to 7 of 10. On five new prompts: 7 of 10 with the rules, 5 of 10 without. A less clean run of the same prompts with Claude helpers: 6 of 10 with, 4 of 10 without.
- **Automated tests (`npm test`):** 56 passing tests covering scanner, installer, playbooks, host callers, Wasm loading, hardening fixes, and eval schema.

### Hardening fixes during build
- Excluded `index.js` false positives and `test-*`/`test_*` test files from hot-path detection.
- Scanner now splits names into whole words, so `AuthController.java` and `user_auth_parser.py` are flagged as security files, and Java names such as `BookingService.java` are found as candidates. React component files (`.tsx`/`.jsx`) are never suggested.
- Scanner now looks 20 folders deep (was 8) and warns when it skips anything deeper.
- Installer now keeps the user's text and line endings exactly, and leaves files that are not UTF-8 untouched.
- Fixed large-stdin deadlock and `Integer.MAX_VALUE` overflow in `SidecarCaller.java`.
- Switched `call_sidecar.py` to `subprocess.Popen` bounded streaming reads with early kill and `math.isfinite()` checks.
- Blocked symlink and non-file `.bak` overwrites in `lib/install.cjs`.
- Rejected empty/whitespace-only `--agent` values with exit code `2`.
