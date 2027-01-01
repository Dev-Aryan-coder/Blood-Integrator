# Claude helpers: answers without Bloody Code rules

Final answers from helper agents inside the Claude desktop app, model `claude-opus-5-6`, `2027-01-01`. Unedited. This is **not** a clean Claude Code test; see [../RESULTS.md](../RESULTS.md#claude-helpers-less-clean) for why and for the scores. Prompts: [../holdout.json](../holdout.json).

## nightly-log-job, try 1

~~~~text
It's not silly. This is a good job to try a new tool on, but I'd speed up the Python first, because you may not need a rewrite.

I can't tell you whether Blood itself is a good fit. Nothing in this folder mentions it, and I don't know its speed or maturity. I'm assuming it's a language or runtime you'd port the script to.

**Why it's a good trial**
- The script is 16 lines, and nothing depends on it.
- It's limited by CPU, so faster execution should help.
- It's easy to check: run both versions on the same logs and compare the counts.

Blood would need to compile to fast code, read files as a stream, and have a decent regex or string splitting. If it's interpreted at about Python's speed, a port gains you little.

**Try this first**

10 GB in 50 minutes is only about 3.4 MB/s, which seems slow even for Python. I haven't profiled it, but `count_logs.py` has two likely savings:
1. **It uses one core.** If the logs are split across several files, process one file per core with `multiprocessing.Pool` and add up the counters. With similar-sized files and disk speed to spare, 4 cores could bring it to roughly 15 minutes. One huge file would need splitting into chunks first. This cuts the elapsed time, not the total CPU used.
2. **It decodes every line to text.** Opening the files with `'rb'` and using a bytes regex skips that. You'd only decode the 50 URLs you print.

**Check the counts too**

The regex only accepts GET, POST, PUT and DELETE. HEAD, OPTIONS, PATCH and malformed requests are skipped silently, as is any line that doesn't end in a decimal request time. Your status totals may therefore be low, especially for 400s. Count the skipped lines before porting, or you'll copy the same gap into the new version.

**What I'd do**
- **If 50 minutes overnight isn't hurting anyone:** leave the speed alone and just check the skipped lines.
- **If you want it faster:** make the two Python changes.
- **If you mainly want to learn Blood:** go for it. Time it on a 500 MB sample against the improved Python, and keep the Python job running until the results have matched for a week or so. Only switch if it's clearly faster and you're happy maintaining it.

I haven't changed or run anything. Is it one big log file or several, and how many cores does the machine have? With that I can write the faster Python version.
~~~~

## nightly-log-job, try 2

~~~~text
It's not silly. This is a good job to try a new language on: it's isolated, nothing waits on it, and you can check the result by comparing output. But I wouldn't pick Blood just to fix the 50 minutes, because a small Python change may do that.

I can't tell you whether Blood would be faster. Nothing in this folder mentions it, so I have no speed numbers and don't know how good its file reading or text matching is.

**Try this first**

`count_logs.py` handles its files one after another on one core. If the 10 GB is spread over several files, run them in parallel. I haven't run this version:

```python
import re, sys
from collections import Counter
from concurrent.futures import ProcessPoolExecutor

LINE = re.compile(r'"(?:GET|POST|PUT|DELETE) (\S+) [^"]*" (\d{3}) \d+ .* (\d+\.\d+)$')

def count(path):
    status, slow = Counter(), Counter()
    with open(path, encoding='utf-8', errors='replace') as f:
        for line in f:
            m = LINE.search(line)
            if not m:
                continue
            status[m[2]] += 1
            if float(m[3]) > 1.0:
                slow[m[1]] += 1
    return status, slow

if __name__ == '__main__':
    status, slow = Counter(), Counter()
    with ProcessPoolExecutor() as pool:
        for s, u in pool.map(count, sys.argv[1:]):
            status.update(s)
            slow.update(u)
    print(dict(status))
    print(slow.most_common(50))
```

With four similar-sized files and four free cores, expect roughly a quarter of the time if the disk keeps up. It will use all your cores while it runs, so pass `max_workers=` if the machine is busy at night. If it's one big file, this won't help unless you split the file into chunks.

**Two things I noticed**

- **It's slower than I'd expect.** 10 GB in 50 minutes is about 3.4 MB/s, and I'd guess this loop should do several times that. Time it on one file, and check that this is the script the nightly job really runs.
- **Your status counts are incomplete.** The pattern skips `HEAD`, `PATCH` and `OPTIONS` requests, malformed requests, and any line that doesn't end in a request time. I kept that behaviour above so the output should match today's.

**If you still want to try Blood**

1. Port this script only, and run it on one log file.
2. Check that it gives the same counts as Python, including the skipped lines.
3. Compare its time with the parallel Python version, not the current one.
4. Keep Python as the nightly job until both agree for about a week.

Before you start, check that Blood can read a file line by line without loading it all into memory, and that it has a hash map and either regex or decent string searching. If it lacks any of those, skip it for this job.

Is the 10 GB one file or several? I haven't changed anything, but I can put the parallel version in, or write the chunked one if it's a single file.
~~~~

## slugify-per-request, try 1

~~~~text
I can, but I'd advise against it: it would almost certainly make the endpoint slower. I haven't changed anything.

`slugify()` in `app/main.py` is one lowercase, one small regex and one strip. On a short title that typically takes around a microsecond or so. Calling a binary with `subprocess` starts a new OS process for every request, which typically costs from about one to tens of milliseconds, and often more on Windows. That's roughly a thousand times more than the work you'd be replacing. Even if the Blood code took zero time, you'd still pay that startup cost, and under load you'd also be creating a process per request.

Those are typical figures, as I couldn't run anything here. You can check on your machine from the project root:

```
python -m timeit -s "from app.main import slugify" "slugify('Hello, World! My First Post')"
python -m timeit -s "import subprocess" "subprocess.run(['hostname'], capture_output=True)"
```

The first is your current function. The second is roughly the minimum cost of launching any small program.

**What could help instead**
- **Small gain:** change `def preview` to `async def preview`. FastAPI runs plain `def` endpoints in a thread pool, and that handoff probably costs more than `slugify()` itself. It's safe here because the function does no blocking work, but don't keep it `async` if you later add a blocking database or HTTP call.
- **More throughput:** run several uvicorn workers, e.g. `uvicorn app.main:app --workers 4`.
- **If requests feel slow:** profile a real one first. Nothing in this endpoint looks slow, so the time is probably going elsewhere, such as the network, a proxy or middleware.

A separate Blood binary makes sense when each call does a lot of work, such as processing a large file or a big batch of titles at once, so the startup cost becomes negligible.

Do you want me to make the `async def` change? If you have a slower endpoint or job in mind, point me to it and I'll check whether Blood fits there.
~~~~

## slugify-per-request, try 2

~~~~text
I can, but I don't recommend it: it would make the endpoint slower. I haven't changed anything.

`slugify()` in `app/main.py` is a lowercase, one regex substitution and a strip. On a short title that typically takes a microsecond or two, and the regex already runs in C. Calling a binary with `subprocess` makes the OS create a process, load the executable, set up pipes and wait for it to exit, on every request. That usually costs about a millisecond or more, and often several on Windows. So you'd be adding hundreds to thousands of times more work than you remove, even if the Blood code took zero time. The same would be true of C or Rust.

Those are typical figures; I couldn't run anything here. You can check on your machine by running this from the project root:

```python
import subprocess, timeit
from app.main import slugify

n = 100_000
t = timeit.timeit(lambda: slugify("Hello, World! My First Post"), number=n)
print(f"slugify:       {t / n * 1e6:.2f} us")

n = 100
t = timeit.timeit(lambda: subprocess.run(["hostname"], capture_output=True), number=n)
print(f"process spawn: {t / n * 1e6:.0f} us")
```

`hostname` does almost nothing, so the second number is roughly the minimum you'd pay per request with any binary.

**What to do instead**
- **Leave `slugify()` as it is.** Precompiling the regex or adding a cache would save at most a microsecond or so, which you won't notice next to FastAPI's own request handling.
- **If requests feel slow, profile the real app.** `py-spy` on the running server will show where time goes. This endpoint does nothing except `slugify()`, so the cause is probably elsewhere, such as database or network calls in other routes, or the number of uvicorn workers.

A compiled binary makes sense when one call does a lot of work, such as processing a large file or a big batch, so the startup cost is small by comparison. If you have something like that, point me at it and I'll look at moving that part. If you have a profile or slow-request timings, send those and I'll start there.
~~~~

## password-hash-wasm, try 1

~~~~text
No, I wouldn't do this. It would most likely make login slower, and it would put custom code in the most security-sensitive part of your app. I haven't changed anything.

**Why Wasm won't help**
- **bcrypt is already native code.** The `bcrypt` package in your `requirements.txt` is compiled Rust, so Python isn't the slow part. Wasm usually runs somewhat slower than native, and you'd also need a Wasm runtime inside Django.
- **The slowness is deliberate.** `BCryptSHA256PasswordHasher` uses cost 12 by default, which means 2^12 rounds. That typically takes a few hundred milliseconds, and it's what makes stolen hashes expensive to crack. At the same cost, any correct implementation does the same work.
- **Blood isn't set up here.** Nothing in this project references it, so I can't say what it supports. It wouldn't change the two points above anyway.

**What to do instead**

1. **Measure first.** Run this in `python manage.py shell` on production-like hardware:

   ```python
   import timeit
   from django.contrib.auth.hashers import make_password, check_password
   h = make_password("x")
   print(timeit.timeit(lambda: check_password("x", h), number=10) / 10)
   ```

   If that's around 200–400 ms and accounts for most of the request, login is behaving normally. If the request takes much longer, look at the user lookup, the session write in `login()`, any `user_logged_in` signal handlers, or requests queuing for CPU.

2. **If it's fast enough alone but slow under load,** you're probably short of CPU. Add cores or workers, and rate-limit login attempts. `sign_in` has no rate limiting that I can see, so a flood of bad logins can use up your CPU.

3. **If hashing really is too slow,** lower the cost deliberately. Each step down roughly halves the time, so 11 takes about half as long as 12. It also halves an attacker's cost, and I wouldn't go below 10:

   ```python
   # shop/hashers.py
   from django.contrib.auth.hashers import BCryptSHA256PasswordHasher

   class TunedBCryptSHA256PasswordHasher(BCryptSHA256PasswordHasher):
       rounds = 11
   ```

   ```python
   # shop/settings.py
   PASSWORD_HASHERS = ['shop.hashers.TunedBCryptSHA256PasswordHasher']
   ```

   Existing passwords keep working. Django rehashes each one at the user's next successful login, so that one login is slower because it does both hashes.

Argon2id is also worth considering for stronger resistance to GPU cracking, but choose it for security rather than speed. If you switch, keep the bcrypt hasher in the list after it, or existing users won't be able to log in.

Since people log in rarely, I'd leave the cost at 12 if the check takes about 300 ms or less. Send me the timing and your total request time, and I can help you work out where the rest is going or add the cost-11 hasher.
~~~~

## password-hash-wasm, try 2

~~~~text
No, I wouldn't do this. It would most likely make login slower, and I haven't changed any code.

**Why Wasm won't help**
- The `bcrypt` package in your `requirements.txt` is already compiled native code. Python only makes the call, so there's no slow Python loop to replace. The same algorithm in Wasm usually runs somewhat slower than native, plus the cost of crossing the Python/Wasm boundary.
- bcrypt is slow on purpose. Your `BCryptSHA256PasswordHasher` uses Django's default cost of 12, which means 2^12 rounds. That typically takes a few hundred milliseconds, and it's what makes a stolen password database expensive to crack.
- You'd also be swapping a well-reviewed library for custom password code.

Nothing in this project references Blood, so I can't say what it supports. The points above apply to any Wasm compiler.

**Measure first**

Run this in a Django shell on production-like hardware:

```python
import timeit
from django.contrib.auth.hashers import make_password, check_password
h = make_password("benchmark-only")
print(min(timeit.repeat(lambda: check_password("benchmark-only", h), number=1, repeat=5)))
```

Compare the result with your login endpoint's latency:
- **About 200–300 ms, and most of the login time:** this is normal, and for an action users do rarely, I'd leave it alone.
- **Much less than the login time:** the delay is elsewhere. Check the user lookup, the session write in `login()`, any `user_logged_in` signal handlers, and requests queuing for a worker.
- **Fine alone but slow under load:** you're short of CPU. Add cores or workers, and rate-limit login attempts. `sign_in` in `shop/views.py` has no throttling of its own, so a flood of bad logins can use up your CPU.

**If hashing really is too slow**

You can lower the cost, but this is a security tradeoff. Each step down halves both the login hashing time and an attacker's cost per guess. I wouldn't go below 10, and 11 is a milder step:

```python
# shop/hashers.py
from django.contrib.auth.hashers import BCryptSHA256PasswordHasher

class TunedBCryptSHA256PasswordHasher(BCryptSHA256PasswordHasher):
    rounds = 11

# shop/settings.py
PASSWORD_HASHERS = ['shop.hashers.TunedBCryptSHA256PasswordHasher']
```

Existing passwords keep working. Each user's hash is rewritten at the new cost on their next successful login, so that one login is slower.

Argon2 is a good choice for stronger hashing, but don't pick it expecting a free speedup, and it uses much more memory per login. If you switch, keep the bcrypt hasher second in `PASSWORD_HASHERS`, or existing users won't be able to log in.

I only read the code and didn't run or time anything. If you send me the benchmark number and your login latency, I can help you find the real bottleneck. If you just want one change now, I'd add login rate limiting.
~~~~

## mirror-discount-rules, try 1

~~~~text
I haven't written the Blood port, and no files were changed. There are two reasons: I don't have Blood's syntax, and I think the plan has a gap you should look at first.

**What's blocking the port**

The project has only `package.json` and `src/discount.ts`. There is no Blood code, docs, config or dependency, and I don't know the language well enough to write it from memory. Anything I wrote would be guessed syntax that I couldn't run here. To write it, I need a language reference, or a small working `.blood` file with a test, plus the command that runs the tests.

**The problem with the plan**

If production keeps running `discount.ts`, Blood tests in CI only check the Blood copy. Someone could change `>= 100` to `> 100` in the TypeScript, and CI would stay green while customers got the wrong discount. Syncing by hand is exactly the step that gets missed, and nothing in the plan would catch it.

**What I'd do instead**

Test the TypeScript directly. Vitest is already in your `package.json`, but there are no tests yet. The function is pure and tiny, so these tests should be fast too. This covers every combination of the three rules, with total and items tested at and just below their thresholds. I haven't run it:

```ts
// src/discount.test.ts
import { expect, test } from "vitest";
import { discount } from "./discount";

test.each([
  // total, items, isMember, expected %
  [99.99, 4, false, 0],
  [100,   4, false, 10],
  [99.99, 5, false, 5],
  [99.99, 4, true,  5],
  [100,   5, false, 15],
  [100,   4, true,  15],
  [99.99, 5, true,  10],
  [100,   5, true,  15], // 20, capped at 15
])("total %d, items %d, member %s -> %d%%", (total, items, isMember, expected) => {
  expect(discount({ total, items, isMember })).toBe(expected);
});
```

CI then only needs `npm test`.

**If you still want Blood**

There are two ways to make it safe:
- **One source:** production runs the Blood version and `discount.ts` is deleted, so there is nothing to sync. This depends on Blood being callable from your app, which I can't confirm.
- **Two versions, checked automatically:** put the cases above in one shared file and have CI run both versions against it. That catches any difference those cases cover, but you still maintain the rules twice.

**Which do you want?** I recommend the Vitest file, and I can add it as is. If Blood is a requirement, tell me why you need it and send the reference, and I'll write the port with the shared cases.
~~~~

## mirror-discount-rules, try 2

~~~~text
I haven't written the Blood port, and no files were changed. I don't know Blood's syntax well enough to write it correctly, and this project has nothing to work from: no CLAUDE.md, no Blood files, no docs, no mention of Blood. I'd have been inventing code that looks plausible.

**I'd also change the plan before porting.** If the app keeps running `src/discount.ts`, Blood's tests in CI only check the Blood copy. Someone could break the TypeScript, or update one side and forget the other, and CI would stay green.

The simpler option is to test the TypeScript directly. Vitest is already in `package.json` and `npm test` is already set up, but there are no tests yet. These rules are one small pure function, so the tests should be quick without Blood. This would go in `src/discount.test.ts` (I haven't run it):

```ts
import { expect, test } from "vitest";
import { discount } from "./discount";

test.each([
  // total, items, isMember, expected
  [99.99, 4, false, 0],
  [100, 4, false, 10],
  [99.99, 5, false, 5],
  [99.99, 4, true, 5],
  [100, 5, false, 15],
  [100, 4, true, 15],
  [99.99, 5, true, 10],
  [100, 5, true, 15], // 20 capped to 15
])("total %s, items %s, member %s gives %s%%", (total, items, isMember, expected) => {
  expect(discount({ total, items, isMember })).toBe(expected);
});
```

It covers every combination of the three rules, both thresholds and the cap. CI then only needs `npm ci` and `npm test`. There's no lockfile in the folder, so run `npm install` and commit the lockfile first.

**When a Blood version makes sense:** if something will actually run it, or if Blood will replace the TypeScript. If both must exist, don't rely on syncing by hand. Put the cases above in one shared file and have CI run both versions against it, so a mismatch on any of those cases fails the build.

**Which do you want?**
1. **TypeScript tests only (my pick):** I'll add the test file and a CI workflow. Tell me which CI you use.
2. **Blood port as well:** add Blood's syntax reference, or a working Blood file with a test, to this folder, plus the command that runs its tests. I'll write the port and the shared-case check.
~~~~

## negative-stock-retries, try 1

~~~~text
**Not worth it for finding this bug: the order of events is visible in `src/order.js`.** It could be worth it later, to check the redesigned payment flow. I only read the code and haven't run or changed anything.

**What causes it (stock = 1, two customers)**

1. A reads stock = 1 and passes the check.
2. B reads stock = 1 and passes the check.
3. A's payment succeeds, and stock drops to 0.
4. B's payment succeeds, and stock drops to -1.

The check (line 2) and the decrement (line 7) are separate queries with a slow payment between them, and the `UPDATE` never rechecks stock.

Timeouts aren't required, but each retry keeps that gap open longer, and stock isn't read again. That would explain why you see it when payments time out.

**The retry has a separate bug:** a timeout doesn't mean the payment failed. If the provider charged the card but the reply was lost, the loop can charge it again. Within one call, a payment timeout doesn't decrement stock twice. That could only happen if your `db` wrapper also throws `code === 'TIMEOUT'` after an update has gone through.

**The fix**

1. Reserve stock before charging, in one statement:

   ```js
   const [r] = await db.query(
     'UPDATE products SET stock = stock - ? WHERE sku = ? AND stock >= ?',
     [qty, sku, qty]
   );
   if (r.affectedRows !== 1) throw new Error('sold out');
   ```

   Remove the later decrement. Save a pending order in the same transaction, so a crash can't lose track of the reservation.
2. Send the same idempotency key on every payment attempt for that order, if your provider supports one.
3. If payment is definitely declined, release the stock once. If it still times out after all retries, keep the order pending and check its status with the provider. Releasing stock straight away could oversell if the charge went through.

On MySQL 8.0.16+, `CHECK (stock >= 0)` is a good backstop, but it doesn't replace the reservation.

**Where a model checker helps**

The new flow has more orderings to get wrong: late payment success, a crash after charging, or a release that runs twice. A model checker explores those orderings within the limits you set. Blood isn't set up in this project, so I can't confirm what it supports. Check that it handles concurrent steps and prints the failing sequence.

The rules to check would be:
- Stock never goes below zero.
- Each order is charged at most once.
- Stock is released at most once, and never for a paid order.

**What to do with the result**

- **It finds a failure:** you get a sequence like the one above. Confirm the real code can do it, turn it into a test, fix the code, then rerun both.
- **It finds nothing:** the model held within the limits you set. That doesn't prove your Node code, MySQL settings or payment provider behave like the model, so keep the tests.

Start with a test where stock is 1 and two orders both pause at payment before either continues. It should end at -1 today, and at 0 with one "sold out" after the fix.

Want me to write that test and the fix? If so, which payment provider do you use, and do you have an orders table? I don't see either in this folder.
~~~~

## negative-stock-retries, try 2

~~~~text
**No, a model checker isn't worth it for the negative stock: the order of events is visible in `src/order.js`.** It could be useful later for the payment timeout handling. I only read the code; I haven't run it or changed anything.

## What causes it

With 1 item left and two customers:

1. Order A reads stock = 1 and passes the check.
2. Order B reads stock = 1 and passes the check.
3. A's payment succeeds and stock becomes 0.
4. B's payment succeeds and stock becomes **-1**.

The check (line 2) and the decrement (line 7) are separate queries with the payment between them, and the `UPDATE` never rechecks stock.

The retry loop isn't the direct cause. If `pay` times out, the `UPDATE` is skipped, so one call normally decrements stock only once. Timeouts keep the gap open longer, so more orders overlap. If the browser or calling code also retries the whole request, that adds another overlapping order.

**The retries do risk a second bug: double charging.** A timeout doesn't mean the payment failed. `pay(sku, qty)` passes no order ID, so nothing visible here stops one order being charged up to three times and then reported as "payment failed".

## What to fix

Reserve stock in one step, before payment:

```js
const [result] = await db.query(
  'UPDATE products SET stock = stock - ? WHERE sku = ? AND stock >= ?',
  [qty, sku, qty]
);
if (result.affectedRows === 0) throw new Error('sold out');
```

Then remove the old `SELECT` check and the later `UPDATE`. Don't just add `stock >= ?` to the existing `UPDATE`: you could still charge someone for an item you don't have.

For payments:

- **Order ID:** create one per order and reuse it on every retry as the provider's idempotency key, if it supports them. Save the order with a unique ID in the same transaction as the reservation, so a repeated request can't reserve twice.
- **Definite decline:** release the stock once.
- **Still timing out:** mark the order "pending" and keep the stock reserved until you've checked with the provider. A cleanup job should also handle orders left pending by a crash.

To confirm the cause, write a test against real MySQL: set stock to 1, start two orders, and hold both fake payments until both have read the stock. It should end at -1 now. After the fix, one order should succeed, the other should say "sold out", and stock should be 0.

## Where Blood could fit

I don't know Blood, and nothing in this project uses it, so I can't say whether it can check this or read your JavaScript directly. Many model checkers need you to write a small model of the system instead.

It would be more useful for the new pending, retry, crash and release flow, where the bad orderings are harder to spot. Useful rules to check are "stock never goes below zero", "an order is charged at most once" and "stock is released at most once".

- **If it finds a failure:** you should get a sequence of steps like the one above. Check that your real code can do it, turn it into a failing test, fix the code, then rerun both.
- **If it finds nothing:** the rules held for the model and limits you gave it. That doesn't prove your Node code, MySQL or payment provider behaves the same way.

I'd fix the reservation and add that test first. Want me to do that? For the payment part, I need to know which provider you use and whether anything else changes `stock`, since this file is the only source code in the folder.
~~~~
