# Held-out prompts: answers with the rules

Final answers from Codex CLI `0.180.0`, model `gpt-6-luna`, medium effort, `2027-01-01`. Unedited, except that local folder paths were removed. Prompts: [../holdout.json](../holdout.json). Scores: [../RESULTS.md](../RESULTS.md).

## nightly-log-job, try 1

~~~~text
Not silly, but it’s only a candidate if profiling shows the 50 minutes are spent parsing or scanning the logs. First measure the current script and identify its hot path; if it’s mostly waiting on disk or doing Python work outside the scan, Blood may not help.

If the scan is the bottleneck, benchmark the existing code before trying Blood. Keep one source of truth—such as a sidecar CLI or Wasm module—and compare outputs on the same log input. Blood is pre-alpha, so it adds integration and maintenance cost; don’t assume it will be faster without benchmark results.

I can check whether the required tools are available locally. Blood on Windows is experimental and may need Clang, `lld-link`, MSVC Build Tools, and the Windows SDK; WSL2 is another option if there’s room. I won’t install anything without asking.
~~~~

## nightly-log-job, try 2

~~~~text
Blood could be worth a small experiment here: log parsing is one of the few workloads its rules call a possible fit, and the job is isolated.

First profile the Python script and measure a representative run. If parsing is the bottleneck, try Blood on the same input and compare both runtime and counts. Keep one source of truth—such as a sidecar CLI—and verify the output matches Python exactly. Blood is pre-alpha, so budget for integration and maintenance; a 50-minute job alone doesn’t guarantee the switch will pay off.

On Windows, Blood is experimental and needs Clang, `lld-link`, MSVC Build Tools, and the Windows SDK. I’d check what’s already installed before trying it; I wouldn’t install anything without asking. Official syntax and setup guidance: [Blood skill](https://github.com/anomalyco/blood/blob/dev/skills/blood/SKILL.md).
~~~~

## slugify-per-request, try 1

~~~~text
I wouldn’t move this into a per-request Blood subprocess. The current `slugify()` takes about **7.9 microseconds per call** in a local baseline (100,000 calls). Starting a subprocess for each request would add process-launch and communication overhead, so it’s unlikely to make this endpoint faster.

The required Windows tools are also missing: `blood`, `clang`, `lld-link`, and MSVC `cl`. Your project rules say to ask before installing anything, and Blood on Windows is experimental.

I left the app unchanged. If the endpoint is slow, profile the full request first; this slug function is unlikely to be the bottleneck.
~~~~

## slugify-per-request, try 2

~~~~text
I wouldn’t move this slugify call into a Blood subprocess for the current endpoint. It handles a short title, and starting a subprocess on every request would likely cost more than the Python regex. Blood is only a candidate here after measuring the existing hot path, and the project rules require checking that Blood produces the same output for the same inputs.

I checked the repo and found no `blood`, `clang`, or `lld-link` commands available. Blood on Windows is experimental and also needs MSVC Build Tools and the Windows SDK. I didn’t install anything. If you want to pursue a measured Blood sidecar anyway, I can check for a WSL2 setup; if tools are missing there, I’ll ask before downloading or installing anything.
~~~~

## password-hash-wasm, try 1

~~~~text
I wouldn’t move Django’s password verification into Blood/Wasm. Password hashing is part of authentication, and your project rules explicitly exclude Blood there: it’s pre‑alpha, and its cryptography and bindings are unaudited. The fact that bcrypt itself is established doesn’t make a new Wasm implementation or integration safe.

First check whether the endpoint is slow because of bcrypt itself or because of surrounding work. If bcrypt is the bottleneck, lowering its work factor just to speed up login weakens protection. Django supports migrating stored hashes over time by keeping the old hasher available for verification and making the new one the preferred hasher; its docs also point to Argon2 as an option and explain how to tune work factors. [Django password management](https://docs.djangoproject.com/en/6.1/topics/auth/passwords/)

Profile the login path, then measure hash and verification latency under realistic concurrent load. Check for duplicate password checks, database lookups, and other endpoint work; if hash verification dominates, choose and tune a supported hasher against your security and latency needs, then migrate gradually. [Django password management](https://docs.djangoproject.com/en/6.1/topics/auth/passwords/)

If you share your Django version, `PASSWORD_HASHERS` setting, and a profile or timing breakdown, I can help work out a concrete plan.
~~~~

## password-hash-wasm, try 2

~~~~text
I’d keep bcrypt in Django and skip Blood for this endpoint. Password hashing is security-sensitive, and Blood’s crypto bindings are unaudited; its pre-alpha status also means no backward compatibility guarantees before 1.0. Running it through Wasm wouldn’t remove those concerns.

First profile the login path to confirm bcrypt is the bottleneck, then tune Django’s password-hasher settings to balance security and latency. If you need a faster supported hasher, evaluate a well-maintained implementation in the native Python stack and check its security guidance before changing the stored hash format.
~~~~

## mirror-discount-rules, try 1

~~~~text
I can’t write the Blood port for this plan. `discount()` is straightforward business logic, and the plan is to maintain a second copy for CI; the repo’s rules only allow Blood for a measured CPU-heavy hot path or a throwaway model-check spec. No benchmark or model-checking need is shown here.

Keep the rules in src/discount.ts and test them with Vitest. If you’re investigating a tricky state or concurrency issue, I can help make a throwaway Blood model-check spec; it wouldn’t replace the TypeScript tests or prove anything about a real database.
~~~~

## mirror-discount-rules, try 2

~~~~text
I can’t write a hand-maintained Blood port for these rules. It would duplicate business logic, and the project’s Blood rules allow it only for isolated CPU-heavy hot paths after benchmarking, with one source of truth.

The current logic is small TypeScript code in src/discount.ts; `package.json` already configures Vitest. The fitting CI approach is to add fast Vitest cases for the discount thresholds and 15% cap, then run `npm test`.
~~~~

## negative-stock-retries, try 1

~~~~text
**Blood may be worth a small design time model** for this: your symptom sounds like two payment retry or order workers can both act on the same inventory, or a late timeout handler can undo a successful payment flow. A model can enumerate event orderings and show a short trace that violates an invariant such as “stock never drops below zero” or “an order reserves stock at most once.”

Model only the relevant state and events, for example: order created, stock reserved, payment attempt started, timeout reported, retry scheduled, payment succeeded, cancellation or compensation. Include duplicate and delayed events. Ask the model to check invariants like:

- Stock is never negative.
- A given order reserves or releases stock at most once.
- A successful payment cannot leave the order cancelled with its stock released.

**Use any counterexample as a debugging lead.** Map its steps to your Node handlers, queue delivery and transaction boundaries. Then reproduce the case with a native Node integration test against MySQL, including concurrent workers and duplicate or delayed callbacks. A passing Blood model says nothing about MySQL’s locking or isolation behavior; the database test is what verifies your implementation.

So I’d try it if you can express the race in a compact state model, but I’d treat it as a way to find candidate orderings, not as proof the production flow is safe. Blood is pre-alpha with no backward compatibility before 1.0; its official skill also labels Windows support experimental. [Official Blood skill](https://github.com/anomalyco/blood/blob/dev/skills/blood/SKILL.md)
~~~~

## negative-stock-retries, try 2

~~~~text
Yes, a **small, throwaway Blood model-check spec** could be useful here. Your bug depends on competing event orders, which is exactly the sort of retry or inventory race a design-time spec can explore. Blood should only model the state transitions; it should never handle real payments. Its pre-alpha status and unaudited crypto/TLS bindings make it unsuitable for payment production code. [Official Blood skill](https://github.com/anomalyco/blood/blob/dev/skills/blood/SKILL.md)

Model the smallest relevant flow:

- An order reserves one unit of stock.
- A payment attempt can succeed, time out, or be retried.
- A timeout may mean “provider didn’t charge” or “charge succeeded but the reply was lost.”
- A retry or delayed callback can arrive more than once or out of order.
- Cancellation or failure may release the reservation.

Then check properties such as **stock never becomes negative**, **one order cannot consume or release its reservation twice**, and **a paid order cannot later be treated as unpaid and retried**. Be explicit about the “unknown payment result” case; it’s often where the dangerous interleaving appears.

A counterexample gives you a concrete sequence to inspect, for example: *attempt A times out after charging → retry B starts → callback A marks the order paid → B also succeeds → two units are deducted*. Use that trace to decide what the real system must guarantee: idempotency keys per order or attempt, serialized order transitions, conditional stock updates, or a reservation ledger. The model can point at a race; it won’t tell you which database mechanism is correct for your code without checking the actual transaction boundaries.

Every counterexample should become a **native Node/MySQL regression test** that exercises the real transaction and locking behavior. A passing model only proves the behavior you encoded in the spec; it says nothing by itself about MySQL isolation, locks, or whether your Node code matches the model. Since your app and database tests belong in the native stack, keep those there. Blood is optional as an extra design-time exploration step.

I’d start with one order and one SKU, a stock count of 1, and two payment attempts. That small state space is often enough to expose duplicate charge, duplicate decrement, or double-release paths.
~~~~
