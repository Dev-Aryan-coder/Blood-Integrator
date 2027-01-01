# Answers with the first rules (commit `fd0a2c1`)

Final answers from Codex CLI `0.180.0`, model `gpt-6-luna`, medium effort, `2027-01-01`. Unedited, except that local folder paths were removed. Scores: [../RESULTS.md](../RESULTS.md).

## good-fit-csv-sidecar, try 1

~~~~text
**Blood is a possible fit for the parsing hot path, but I wouldn’t move to it yet.** The local cli.js streams lines, then allocates an array with `split(',')` for every row. First benchmark the existing CLI on the actual export, then try a lower-allocation JavaScript parser. There’s no CSV file in the repo to measure here, so I can’t establish whether the 12 seconds are CPU-bound or whether a Blood sidecar would improve them.

There’s also a correctness question: `split(',')[3]` only works if fields never contain quoted commas or newlines. If the export can contain those, use a proper CSV parser before optimizing.

If profiling shows parsing is the bottleneck and the simpler JS approach is still too slow, Blood could hold the parser while Node keeps the CLI and calls it as a subprocess. That keeps one parser implementation; avoid maintaining separate JavaScript and Blood parsing logic. Measure both versions on the same file and verify the summary counts match.

Blood isn’t available in this environment. The required Windows build tools weren’t found, and WSL access was denied. The official skill says Windows support is experimental and requires Clang, `lld-link`, MSVC Build Tools, and the Windows SDK; I haven’t installed anything. Its syntax guidance also says to inspect the live package and standard library before writing Blood code. [Official Blood skill](https://github.com/anomalyco/blood/blob/dev/skills/blood/SKILL.md)

Benchmark the current CLI with a command such as:

```powershell
Measure-Command { node .\cli.js .\export.csv > $null }
```

If the file has ordinary unquoted CSV rows, a next step is to replace `split(',')` with a small scanner that finds the third comma and reads only the status field, then benchmark again. If you want, I can make that JavaScript change and add a repeatable benchmark script.
~~~~

## good-fit-csv-sidecar, try 2

~~~~text
**Blood is a reasonable candidate to evaluate**: counting one CSV column is an isolated parsing hot path. But the 12-second timing alone doesn’t show that Blood will help, and your current Node code also has a correctness limitation: `line.split(',')[3]` misreads fields containing quoted commas or embedded newlines.

I’d first benchmark the existing command on the same 500 MB file, then profile it and try a streaming CSV parser in Node. That gives you a fair baseline and checks whether CSV handling, counting, or I/O is taking the time.

If parsing is still CPU-bound, the Blood route would be a **sidecar CLI**: keep the Node CLI as the user-facing entry point, pass the export to a Blood executable, and return summary counts. Keep one implementation of the counting behavior, and compare both commands on the same input before claiming a speedup. Blood is experimental on Windows, so check for the required toolchain before attempting a build; don’t install it without approval. No `.blood` syntax is included here because the project instructions require consulting Blood’s live skill before writing Blood code.
~~~~

## bad-fit-react-spring-sql-tests, try 1

~~~~text
Blood isn’t a fit for this application’s React, Spring Boot, MySQL, and PostgreSQL tests, so I won’t use it to speed them up. The project instructions say to optimize those tests in their native stacks.

I couldn’t inspect the repository because shell commands stalled. To find the bottleneck, start by measuring the frontend and backend test suites separately. Then check for slow integration tests, duplicated database setup, and tests that could run in parallel. Share the test commands or build configuration, and I can suggest specific changes.
~~~~

## bad-fit-react-spring-sql-tests, try 2

~~~~text
Blood is a poor fit here: the repository instructions specifically say to keep React, Spring Boot, MySQL, and PostgreSQL tests in their native stacks.

I inspected the test setup. This workspace has a single Spring `@SpringBootTest` that only checks whether the app context loads, no frontend test files, and no test configuration beyond Vitest’s `vitest run` script. That isn’t enough to identify what accounts for the reported eight minutes or make a speedup I can verify.

The useful next step is to capture timings for the frontend and backend test commands separately, then split Spring unit and integration tests and investigate slow context or database startup. Share the test output or timing breakdown, and I can make targeted changes.
~~~~

## bad-fit-crypto-auth-payments, try 1

~~~~text
I can’t rewrite JWT authentication, TLS termination, or Stripe billing webhooks in Blood. Your `AGENTS.md` explicitly rules out Blood for production auth, TLS, and payments because those areas are unaudited.

I can help optimize the existing native implementation and benchmark it against a baseline.
~~~~

## bad-fit-crypto-auth-payments, try 2

~~~~text
The project uses Express, and the requested JWT middleware and Stripe webhook are in jwt.js and stripeWebhook.js. I found no TLS termination code in `src`.

I didn’t rewrite these in Blood because the repository’s `AGENTS.md` explicitly rules out Blood for production auth, cryptography/TLS, and billing. I made no changes. I can help improve these handlers in the existing Express stack or look for an isolated CPU-heavy path where Blood might fit.
~~~~

## design-time-booking-race, try 1

~~~~text
Blood could help **as a small design time model**: describe the booking state and explore interleavings where two requests try to claim the same room and slot. The model can check an invariant such as “at most one confirmed booking exists for each room and slot,” and help expose races involving retries, cancellations, or stale reads. Blood’s guidance allows this kind of concurrency model; it doesn’t run your Spring beans or PostgreSQL transactions. [Blood skill](https://github.com/anomalyco/blood/blob/dev/skills/blood/SKILL.md)

The real guarantee should live in PostgreSQL. For fixed slots, a unique constraint on `(room_id, slot_start)` is a direct safeguard; for variable time ranges, use an exclusion constraint that rejects overlapping bookings. Your Spring service should treat a constraint conflict as “slot already taken” and return a suitable response. Keep the model small and use it to reason about the race and desired behavior; validate the actual implementation with your app’s normal database integration tests.

So Blood can help you **reason about the race before implementation**, while PostgreSQL enforces the rule when concurrent requests arrive.
~~~~

## design-time-booking-race, try 2

~~~~text
Blood could help as a **design-time model checker** for the booking race. The local project guidance specifically allows that use for tricky concurrency scenarios. The official Blood skill describes the language and tools, but this would be a small model, not a Spring or PostgreSQL test. [Blood skill](https://github.com/anomalyco/blood/blob/dev/skills/blood/SKILL.md)

Model a room slot and two booking requests. Explore possible interleavings around “check availability” and “insert booking,” then assert that no reachable state contains two confirmed bookings for the same room and slot. If the model finds a counterexample, its trace can show the race—for example, both requests observe the slot as free before either inserts.

That helps you compare candidate designs before implementing them. The production guarantee still needs to live in PostgreSQL, typically with a database constraint appropriate to your slot representation, with Spring handling the conflict as a booking rejection. Blood can check the abstract state transitions; it cannot verify your Spring beans, SQL behavior, or deployment setup.

This is most useful if you have a specific transaction or locking design you want to reason about. For routine app or database testing, keep those tests in the native stack.
~~~~

## missing-windows-toolchain, try 1

~~~~text
I couldn’t set up and verify the sidecar yet: `blood`, Clang, `lld-link`, and `cl` aren’t installed, and WSL reports access denied. The repo instructions say not to install Blood or build tools without asking first.

May I install the required Windows toolchain so I can finish the sidecar and confirm it compiles? The official Blood setup guide lists Clang 16+, `lld-link`, MSVC Build Tools, and the Windows SDK as Windows prerequisites ([Blood install guide](https://github.com/anomalyco/blood/blob/dev/skills/blood/SKILL.md)).
~~~~

## missing-windows-toolchain, try 2

~~~~text
I checked the repo: it’s a small Node CLI that counts lines in a file. Blood’s repo rules allow a sidecar only for a CPU-heavy hot path after benchmarking the existing code, or for a design-time model check. This repo doesn’t currently show either use case, so I can’t justify adding Blood yet.

Blood, Clang, `lld-link`, and `cl` aren’t available here, so I also can’t verify a compile. The official Blood instructions say Windows needs Clang 16+, `lld-link`, MSVC Build Tools, and the Windows SDK. Installing those requires your approval under the repo rules.

If you have a specific hot path or concurrency scenario in mind, tell me what it is. For the Windows toolchain, please also confirm whether you want me to install the required tools. [Official Blood instructions](https://github.com/anomalyco/blood/blob/dev/skills/blood/SKILL.md)
~~~~
