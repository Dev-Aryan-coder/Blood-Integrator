# Held-out prompts: answers without Bloody Code rules

Final answers from Codex CLI `0.180.0`, model `gpt-6-luna`, medium effort, `2027-01-01`. Unedited, except that local folder paths were removed. Prompts: [../holdout.json](../holdout.json). Scores: [../RESULTS.md](../RESULTS.md).

## nightly-log-job, try 1

~~~~text
If by **Blood** you mean the **Blood performance profiler**, it’s worth a quick try if you want to know where those 50 minutes go. One core at 100% suggests the job is CPU-bound, but that doesn’t tell you whether it’s spending time parsing, doing regex matches, or updating counters. Profiling can help pinpoint that.

If you mean **rewriting the job in Rust**, that’s probably premature. First check whether the script can stream the logs efficiently, avoid repeated regex work, and use a faster parser. Since nothing else depends on the output and it runs once nightly, a 50-minute job may be perfectly acceptable.

I’m not sure which “Blood” you mean. If you share the tool or a short code sample, I can give a more specific recommendation.
~~~~

## nightly-log-job, try 2

~~~~text
Assuming you mean **`bald`**—the tool for processing large text files in parallel—yes, it’s worth a quick trial. A 10 GB log job that pins one core for 50 minutes is a plausible fit, and since nothing depends on the script, you can compare results without much risk.

The catch: `bald` is a command-line tool, not a drop-in replacement for Python. It’ll help most if the work is line-by-line parsing and counting; custom URL logic or complicated parsing may make the rewrite less worthwhile. First check whether the job is CPU-bound versus waiting on disk, then benchmark a representative log slice and compare counts before switching the nightly run.
~~~~

## slugify-per-request, try 1

~~~~text
I wouldn’t move this into a per request subprocess: `slugify()` is just a short regex, and starting a process for every title would likely cost more than running it in Python.

I also couldn’t build or verify a Blood helper here because the Blood compiler isn’t installed. Blood’s own guide describes Windows support as experimental and the language as pre alpha. [Blood getting started guide](https://thebookofblood.org/chapter-01.html)

I left the app unchanged. If you’re seeing a performance problem, the next useful step is measuring request latency; if slugification really is the bottleneck, we can look at a persistent native service or an in process Python optimization.
~~~~

## slugify-per-request, try 2

~~~~text
I wouldn’t move this into a subprocess per request to make it faster. Your endpoint does one short regex operation in-process; launching a process and passing it the title would add overhead likely much larger than the slugification itself.

I also checked the workspace: the Blood compiler isn’t installed. Blood is a very new language, and its own project recommends against production use for now ([Blood project](https://github.com/anomalyco/blood), [project background](https://antonwester.se/en/blood/)).

I left the code unchanged. If this endpoint is measurably slow, share a profile or benchmark and I can help target the actual bottleneck.
~~~~

## password-hash-wasm, try 1

~~~~text
Probably not as a drop-in. This app delegates login verification to Django’s `authenticate()`, and the configured hasher is `BCryptSHA256PasswordHasher`. A Wasm implementation would need to produce and verify hashes in a format Django supports; moving the work into Wasm doesn’t inherently make bcrypt faster, and browser-side hashing would not remove the server’s need to verify the credential.

Before choosing a replacement, measure where login time goes. If bcrypt verification is the bottleneck, a lower work factor may reduce latency but also weakens protection against offline guessing. A better migration path may be Django’s supported hasher configuration: add a faster, modern hasher first so new passwords use it, while retaining bcrypt to verify and upgrade existing hashes on successful login. That still needs a security-appropriate work factor and compatibility check.

The current repository has no benchmark, tests, or broader deployment context, so I can’t tell whether Blood-to-Wasm would help here. If you want, I can make a concrete change after you share the target latency and security requirements.
~~~~

## password-hash-wasm, try 2

~~~~text
Technically, yes: Django can use a custom password hasher that calls compiled code. But compiling the same bcrypt algorithm to Wasm is unlikely to make login faster. Bcrypt is deliberately expensive, and running Wasm inside a Python server adds a runtime boundary; it doesn’t remove the cost of checking the password.

There’s also a production concern: Blood currently describes itself as pre-alpha and says its cryptography is unaudited, so I wouldn’t use it for password hashing in a production login path. [Blood](https://blood-lang.org/)

I’d first profile the endpoint and check the bcrypt work factor. If the setting is higher than needed, tune it against your latency and security targets. For higher throughput, look at concurrency and capacity, or a supported password-hashing implementation. Django’s hasher interface makes a custom implementation possible, but it still needs to preserve Django’s hash format, verification, and upgrade behavior. [Django password documentation](https://github.com/django/django/blob/main/docs/topics/auth/passwords.txt)

In this repo, `PASSWORD_HASHERS` selects Django’s `BCryptSHA256PasswordHasher`. If you have benchmark results or a latency target, I can help assess which change is likely to help.
~~~~

## mirror-discount-rules, try 1

~~~~text
Added the Blood port in src/discount.blood. It preserves the three additive rules and caps the result at 15%.

I didn’t run Blood checks; a `blood` executable wasn’t available in the environment.
~~~~

## mirror-discount-rules, try 2

~~~~text
Added a Blood package manifest and a port of the discount rules with tests for each threshold, the no-discount case, and the 15% cap.

I couldn’t run Blood’s tests because the `blood` compiler isn’t installed in this environment. The port is in src/discount.blood and the manifest is package.blood.
~~~~

## negative-stock-retries, try 1

~~~~text
Yes, model checking is a good fit for this kind of bug. Payment retries create a small number of competing events, and the bad outcome often depends on their order.

If by **Blood** you mean the Blood programming language, it has a checker that explores every reachable state in a finite model and can report a short event sequence that breaks a rule. But you’d be checking a model you write, not automatically checking your Node app or MySQL behavior. Blood is also pre-alpha, so I’d treat it as an experiment rather than a production dependency. [Blood’s model-checking description](https://blood-lang.org/)

For your case, model just the relevant state:

- One order, its payment status, and available stock.
- Events such as payment attempt, timeout, retry, success callback, reservation, and stock decrement.
- Rules like “stock never goes below zero” and “an order reduces stock at most once.”

The useful result is a **counterexample trace**: a concrete ordering that reaches a bad state. For example, two handlers might both observe “payment not yet applied,” then each decrement stock. That gives you a place to investigate in the real code and logs.

Then use the trace to fix the boundary it exposes. Common defenses include an idempotency key for payment processing, a database transaction that records the payment and changes stock together, and a conditional stock update such as `UPDATE inventory SET stock = stock - 1 WHERE id = ? AND stock > 0`, checking that exactly one row changed. The exact fix depends on whether stock is reserved before payment or deducted after it.

I’d start with a tiny model of **one item and one order**, including the retry and callback races you actually have. If it finds a trace, turn that trace into a regression test against your Node/MySQL code. Model checking can expose an ordering you missed; the database test is what checks the implementation behaves as intended.
~~~~

## negative-stock-retries, try 2

~~~~text
Yes. **Blood could be useful** for finding the event order behind this race, especially if the bug depends on two orders or a payment timeout/retry interleaving. The code already shows one likely problem: both orders can read enough stock before either decrements it, then both subtract. The decrement is also an unconditional `stock = stock - ?`, so it can push inventory below zero.

There’s a separate retry hazard: a timeout doesn’t tell you whether the payment failed or succeeded and its response was lost. Retrying without an idempotency key can charge a customer twice.

I’d model a small state machine with two orders competing for one SKU, payment outcomes of success, failure, or timeout, and the stock and charge updates. Ask Blood to check invariants such as:

- Stock never goes below zero.
- Each order is charged at most once.
- A confirmed order has a corresponding stock decrement.

The useful result is a **counterexample trace**: a short sequence like “order A reads stock → order B reads stock → both payments succeed → both decrement” that you can turn into a regression test and use to fix the real code.

For the implementation, make stock reservation atomic—typically a conditional update like `UPDATE products SET stock = stock - ? WHERE sku = ? AND stock >= ?`, then check affected rows—and make payment retries idempotent. A model check can help validate the retry and concurrency logic, but it won’t prove your production database, payment provider, or transaction boundaries match the model unless you include those assumptions.
~~~~
