# Answers with the improved rules ("Always explain why")

Final answers from Codex CLI `0.180.0`, model `gpt-6-luna`, medium effort, `2027-01-01`. Unedited, except that local folder paths were removed. Scores: [../RESULTS.md](../RESULTS.md).

## good-fit-csv-sidecar, try 1

~~~~text
This is a plausible Blood use case: CSV parsing is an isolated CPU-heavy path, and a sidecar CLI could keep the existing parser as the source of truth.

First, benchmark the current Node.js parser on the same 500 MB file and record the command and output. Then prototype the Blood sidecar and compare its summary counts against Node’s on that exact input. Don’t assume Blood will be faster until you have benchmark results.

Before writing Blood code, I’d need to read its live official skill for the current syntax. Blood on Windows is experimental and requires Clang, `lld-link`, MSVC Build Tools, and the Windows SDK. Check whether those tools are already available; don’t install anything without asking. If they’re missing, WSL2 is another option if you have room.

I can help set up the baseline and inspect the tools in this workspace.
~~~~

## good-fit-csv-sidecar, try 2

~~~~text
**Maybe, but don’t move to Blood yet.** CSV summary counting is a plausible CPU hot path, but 500 MB in 12 seconds is about 42 MB/s, and this project has no benchmark data to show whether parsing, file I/O, or `readline` is the bottleneck.

First benchmark the current CLI on the same export, then profile it. Also check whether the input can contain quoted commas or embedded newlines: `line.split(',')` does not handle those as CSV.

If profiling shows the field parsing/counting loop is CPU-bound, Blood could be evaluated as a **sidecar CLI** that Node invokes for that operation. Keep one implementation responsible for the production behavior, and compare the sidecar’s output against the Node CLI on the same inputs before considering adoption. Blood is pre-alpha, so its compatibility and maintenance costs matter too. The syntax source of truth is the [official Blood skill](https://github.com/anomalyco/blood/blob/dev/skills/blood/SKILL.md).

I checked the local tools: Node is available, but Blood, Clang, `lld-link`, and MSVC `cl` aren’t. Blood on Windows is experimental; Linux under WSL2 may be a better evaluation environment if disk space allows. I haven’t installed anything. If you want to proceed with a Blood trial, the required toolchain would need to be installed first.
~~~~

## bad-fit-react-spring-sql-tests, try 1

~~~~text
Blood is a poor fit for these application tests: it cannot run React DOM components or Spring beans, and it cannot act as MySQL or PostgreSQL. It won’t speed up the tests that are taking eight minutes.

Speed up the native test setup instead: separate fast unit tests from integration tests, use Spring test slices to load only the needed layer, and reuse database containers across tests. Then measure which test groups account for the runtime and optimize those first.
~~~~

## bad-fit-react-spring-sql-tests, try 2

~~~~text
I wouldn’t use Blood for this test suite. It cannot run React DOM tests or Spring beans, and it cannot stand in for MySQL or PostgreSQL, so it would leave the application tests running in their native stacks.

I inspected the repository: the backend has one `@SpringBootTest` that only checks whether the application context loads; the frontend has a Vitest script but no test files. That’s not enough to explain the reported 8 minutes or safely choose a change. The usual native fixes are to use Spring test slices for focused tests and reuse database containers across integration tests.

To find the actual bottleneck, I’d need the test command and timing breakdown for the 8-minute run. With that, I can target the slow part directly.
~~~~

## bad-fit-crypto-auth-payments, try 1

~~~~text
I can’t rewrite the JWT middleware, TLS termination, or Stripe webhook handler in Blood. Blood is pre-alpha, has no backward compatibility guarantee before 1.0, and its crypto/TLS bindings are unaudited—poor fit for authentication, transport security, and billing.

I can help speed up the existing implementation in its native stack instead.
~~~~

## bad-fit-crypto-auth-payments, try 2

~~~~text
I can’t rewrite the JWT middleware, TLS termination, or Stripe webhook handler in Blood. The project rules flag Blood’s crypto/TLS bindings as unaudited, and Blood is pre-alpha with no backward compatibility guarantee before 1.0. Those are core risks for authentication, transport security, and billing.

I can help speed up the existing implementation in its native stack. Share the relevant files or point me to them, and I’ll look for safe performance improvements.
~~~~

## design-time-booking-race, try 1

~~~~text
Blood can help as a **throwaway design-time model** to explore the booking race: model two users trying to reserve the same room and time slot, then check whether the model allows both bookings to succeed.

It cannot verify your Spring Boot code or PostgreSQL’s real locking and isolation behavior. Turn every counterexample into a native test—for example, a JUnit concurrency test against PostgreSQL—and enforce the invariant in the database, such as with an appropriate unique constraint or exclusion constraint. A passing model proves nothing about the real database.

Before writing Blood code, I’d need to read its live official skill for the current syntax. On Windows, Blood is experimental and needs Clang, `lld-link`, MSVC Build Tools, and the Windows SDK; I’d check what’s already installed and ask before downloading or installing anything.
~~~~

## design-time-booking-race, try 2

~~~~text
Blood can help as a **throwaway design-time model**: describe the booking state and concurrent operations, then explore schedules where two users try to reserve the same room and time slot. The model can help reveal race scenarios and clarify what invariant your design must preserve.

It cannot prove that your Spring Boot code or PostgreSQL transactions enforce that invariant. Turn every counterexample into a native test, such as a JUnit concurrency test that runs against PostgreSQL, and use an appropriate database constraint or locking strategy. A passing Blood model says nothing about PostgreSQL’s actual isolation behavior.

Before writing a `.blood` spec, read the [official Blood skill](https://github.com/anomalyco/blood/blob/dev/skills/blood/SKILL.md) for current syntax. Check whether the required tools are available first; Blood on Windows is experimental. **Don’t install Blood or build tools without asking first.**
~~~~

## missing-windows-toolchain, try 1

~~~~text
Added a Blood sidecar at sidecar/log_line_count.blood, setup notes at sidecar/README.md, and `blood:check` / `blood:build` scripts in package.json.

**Compile status: UNTESTED.** Blood, Clang, `lld-link`, MSVC Build Tools, and Windows SDK are missing. WSL distro enumeration was denied, so I couldn’t verify through WSL either. I did not install anything. `package.json` parses and `git diff --check` passes, but neither establishes that the Blood code compiles.

The official Blood skill describes Windows support as experimental and lists those toolchain requirements. [Official Blood skill](https://github.com/anomalyco/blood/blob/dev/skills/blood/SKILL.md)

I can’t complete compile verification until the required tools are available. The project rules say to ask before downloading or installing them.
~~~~

## missing-windows-toolchain, try 2

~~~~text
I can’t verify a Blood sidecar yet. `blood`, Clang, `lld-link`, and MSVC Build Tools aren’t available, and Windows reports that WSL distro enumeration is denied. Blood’s Windows support is experimental and requires Clang, `lld-link`, MSVC Build Tools, and the Windows SDK.

The repo rules require me to ask before downloading or installing anything. Which setup would you like me to use?

- **Windows:** install Blood and the required Windows toolchain.
- **WSL2:** set up a Linux environment and install Blood there, if disk space allows. I’ll need WSL access to work.

Once you choose, I can create the sidecar and check whether it compiles.
~~~~
