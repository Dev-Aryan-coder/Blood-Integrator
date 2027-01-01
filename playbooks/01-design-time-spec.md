# Playbook 1: Design-Time State & Race Spec

**Status:** **Verified** (`templates/design-time-spec/blood-booking-spec/`) on `blood 0.0.30` (WSL2 Ubuntu 24.04, `2027-01-01`: `blood check` ok, `passed=2 failed=0`). Uses pure Blood BFS; Blood's optional `pkg/verify` package was not installed in this template.

## Use when
- You are about to implement tricky state transitions, retries, locks, double-booking prevention, inventory reservations, or queue/workflow rules, in any language.
- Finding a subtle race or impossible state *before* writing production code saves hours of debugging.

## Do NOT use when
- You want to replace the real app's own test runner (JUnit, Vitest, pytest, PHPUnit, RSpec, ...).
- The logic is simple CRUD or UI rendering with no concurrency or tricky invariants.
- You plan to keep a Blood copy of business rules running alongside the real one (two copies drift apart and hide bugs).

**Quick start:** `node bin/bloody-code.cjs --add spec <project>` puts a working sample in `blood/spec/`.

## Workflow
1. Write down 2–4 plain invariants that must **never** break (example: *"Two users can never confirm the same slot at the same time"*).
2. Read the live official Blood skill (`https://github.com/anomalyco/blood/blob/dev/skills/blood/SKILL.md`, baseline `v0.0.30`) and Blood's `pkg/verify` guide (`blood guide testing`).
3. Create a tiny, **throwaway** spec folder (for example, `specs/<feature>/` — never imported by production code) modeling only the abstract states and transitions.
4. Run the model checker to search all reachable states up to a small bound (e.g., 2–3 actors, 3–5 steps).
5. Turn every counterexample found into a **normal test in your native stack** (JUnit, Vitest, or pytest) covering the real code and real database constraints (like unique indexes or optimistic locking).
6. Clearly mark the spec as design-time only (delete it or keep it with a note stating it is not executed by CI unless Blood is installed).

## Failure cases to watch
- **State-space explosion:** keep the model tiny (few actors, small counters) or checking will stall.
- **False confidence:** a passing finite model only proves the simplified spec, **not** your SQL isolation level, Hibernate config, or network retries. Always verify the real constraint in MySQL/PostgreSQL tests.
