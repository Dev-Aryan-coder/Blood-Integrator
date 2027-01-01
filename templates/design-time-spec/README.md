# Design-Time Spec Template

- **Status:** **verified** (`blood-booking-spec/`) on `blood 0.0.30` (WSL2 Ubuntu 24.04, `2027-01-01`):
  - `blood check`: `ok: check`
  - `blood test`: `passed=2 failed=0` (proves buggy check-then-book allows double booking, and atomic claim prevents double booking across every reachable state in the 2-actor model).
- **Note:** This spec uses a tiny self-contained BFS checker (zero external packages). For larger models, Blood's optional `verify` package (`blood pkg add verify --test`) provides `Model<S, A>`, property tests, and shrinking — see `blood guide testing`.

Use this folder pattern only for **throwaway** state/concurrency specs before coding in Java/Spring Boot, JS/TS, or Python. Copy every counterexample into a **real native test** (JUnit, Vitest, or pytest) against your real app and database.

See [../../playbooks/01-design-time-spec.md](../../playbooks/01-design-time-spec.md).
