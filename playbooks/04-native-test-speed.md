# Playbook 4: Speed Up Native Tests *Without* Blood

**Status:** Standard engineering checklist (no Blood required; no Blood package used).

## Use when
- Your **React**, **Next.js**, **Spring Boot**, **Node/Express**, **Python/FastAPI**, **MySQL**, or **PostgreSQL** tests are slow.
- You were tempted to introduce Blood to "make app tests faster."

## Do NOT use when
- You already measured an isolated CPU-heavy non-security algorithm bottleneck (use Playbook 2 or 3 instead).

## Why not Blood here?
Blood cannot render React DOM components, load JVM/Spring beans, or emulate MySQL/PostgreSQL semantics. Rewriting app logic into Blood just to test it creates two drifting copies and **increases** bugs and work.

## Fastest real wins inside each stack

| Stack | Common slowdown | Fix in the same stack |
| --- | --- | --- |
| **Spring Boot + JUnit** | Booting full `@SpringBootTest` for every test class | Split fast plain unit tests (no Spring context) from sliced tests (`@WebMvcTest`, `@DataJpaTest`) and reuse one Spring context config across integration tests |
| **MySQL / PostgreSQL tests** | Recreating database container or schema per test | Reuse a single Testcontainers instance per test run, truncate tables or roll back transactions between tests, run real engine in CI (never substitute SQLite for Postgres/MySQL behavior checks) |
| **React / Vitest / Jest** | Rendering full pages with heavy providers or real timers | Use lightweight unit tests for pure logic, fake timers where appropriate, keep E2E (Playwright) focused on critical journeys, shard slow suites in CI |
| **Node / Python backends** | Real HTTP calls, slow password hashing, serial execution | Stub external HTTP boundaries, use fast test config for hashing *only* in tests, enable parallel workers with isolated DB schemas |

## Workflow
1. Profile the slowest 10 tests **before** changing anything (e.g., `--slow` / duration reporter in Vitest, Surefire/Gradle report in Java, `pytest --durations=10`).
2. Fix the #1 bottleneck in the native stack (usually booting the whole framework/DB repeatedly).
3. Re-measure and record before/after wall-clock time.
4. Only consider Blood later if a *specific* CPU-heavy helper shows up as the bottleneck *after* native optimizations.
