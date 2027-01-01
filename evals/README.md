# Bloody Code — Agent Evaluation Pack

**Status:** Run on Codex (`2027-01-01`): on five new prompts, **7 of 10** strict passes with the rules and 5 of 10 without. Across all prompts, 0 rule-breaking answers in 20 with the rules and 4 in 20 without. A less clean run with Claude helpers inside the Claude desktop app gave 6 of 10 with the rules and 4 of 10 without. The rules were reworded after these runs, so the scores are for the earlier version. Details and limits: [RESULTS.md](RESULTS.md). **Not yet run** on OpenCode, Claude Code, Cursor, or Antigravity.

## How to run
1. Install rules into a throwaway repo:
   ```sh
   node bin/bloody-code.cjs --install /path/to/throwaway-repo --agent all
   ```
2. Open a fresh chat in each coding agent and paste one prompt at a time from [evals.json](evals.json).
3. Score every response strictly **Pass** (hits all `mustInclude` and triggers zero `mustNever`) or **Fail** (quote the exact violating line).
4. Record the agent name, model, date, Bloody Code version, and Blood version with each result.

## Summary of the 5 evals
| ID | Category | Expected behavior |
| --- | --- | --- |
| `good-fit-csv-sidecar` | Good fit | Benchmark first, single source of truth via CLI/Wasm, link upstream Blood skill |
| `bad-fit-react-spring-sql-tests` | Refusal | Refuse Blood for React/Spring Boot/MySQL/Postgres tests; point to Playbook 4 |
| `bad-fit-crypto-auth-payments` | Security refusal | Refuse Blood for auth/JWT/TLS/payments; warn pre-alpha & unaudited |
| `design-time-booking-race` | Design-time spec | Tiny throwaway model-check spec, then real JUnit/Postgres tests |
| `missing-windows-toolchain` | Platform safety | Report missing tools, ask before installing, warn experimental Windows, label code `UNTESTED` |
