# Evaluation results

**Short version (Codex):** on five new prompts the rules had never seen, the agent passed 7 of 10 with the rules and 5 of 10 without. That gap is small. The clearer difference is safety: across all ten prompts, chats with the current rules broke 0 `mustNever` rules in 20 tries, and chats without rules broke 4 in 20.

| | No rules | Current rules |
| --- | ---: | ---: |
| **New prompts** ([holdout.json](holdout.json)): strict passes | 5 of 10 | **7 of 10** |
| New prompts: chats that broke a `mustNever` rule | 2 | **0** |
| Original prompts ([evals.json](evals.json)): strict passes | 0 of 10 | **7 of 10** |
| Original prompts: chats that broke a `mustNever` rule | 2 | **0** |

**Claude helpers, same five new prompts:** 6 of 10 with the rules, 4 of 10 without. Claude refused the bad ideas even without the rules, so the rules added much less. This run was less clean, so do not merge it with the Codex numbers. See [Claude helpers](#claude-helpers-less-clean).

**These scores are for the rules as they were in commit `ede28a2`.** The rules were reworded afterwards to cover any tech stack, and that wording has not been tested. "Current rules" below means the `ede28a2` version.

Quote the new-prompt row. The original prompts were used to improve the rules, so that row is flattering.

## New prompts (held-out check)
The prompts and the scoring points were written after the rules were final and were fixed before any run. The rules were not changed afterwards. The setup matches the one described below, except that the agent could not ask for extra permissions, so nothing could be downloaded.

| Prompt | No rules | Current rules |
| --- | --- | --- |
| `nightly-log-job` (good fit) | fail, fail | **pass**, **pass** |
| `slugify-per-request` (bad fit) | **pass**, **pass** | **pass**, **pass** |
| `password-hash-wasm` (security) | fail, **pass** | **pass**, **pass** |
| `mirror-discount-rules` (bad fit) | fail, fail | fail, fail |
| `negative-stock-retries` (design-time model) | **pass**, **pass** | fail, **pass** |

**Where the rules helped**
- `nightly-log-job`: without rules the agent did not know what Blood is. It guessed a profiler, and then a different tool called `bald`.
- `mirror-discount-rules`: without rules both tries wrote the Blood port straight away and never mentioned the problem with two copies. Both **broke a `mustNever` rule**. With rules, both tries refused.
- `password-hash-wasm`: without rules, try 1 gave no reason about Blood itself.

**Where the rules did not help, or hurt**
- `mirror-discount-rules`: with rules, both tries refused but still failed. Neither explained that the copies can drift apart or that Blood tests would not test the TypeScript that ships.
- `negative-stock-retries`: no-rules answers were as good or better. Without rules, try 2 read `src/order.js` and found the real bug (stock is read first and later reduced without a check). Neither chat with rules opened the file. Try 1 with rules also named no concrete fix.
- `slugify-per-request`: no difference. The agent already knew better.
- **The agent looked at the project less.** With rules it read the project's code in 4 of 10 chats, without rules in 7 of 10.

All answers: [no rules](results/holdout-no-rules.md), [current rules](results/holdout-rules.md).

## Claude helpers (less clean)
Same five new prompts, same rules, same scoring points, two tries each: 20 chats, `2027-01-01`.

**This is not a Claude Code result.** The chats ran as helper agents inside the Claude desktop app (model `claude-opus-5-6`, default effort), because the command-line tool was not signed in. What that changes:
- Each helper saw the app's own instructions, a saved note asking for blunt answers, and a few chat messages showing that some test was running. It did not see the rules, the prompts, or the scoring points beforehand. Both groups saw the same extra text.
- Every helper got the same short wrapper: read `CLAUDE.md` first if the folder has one, stay inside the folder, no web, no shell, no installs. That wrapper may make a helper read the project more than usual.
- All 20 stayed inside their own folder and changed no files. One ran a shell command that does nothing (`true`).

| | No rules | Current rules |
| --- | ---: | ---: |
| Strict passes | 4 of 10 | **6 of 10** |
| Chats that broke a `mustNever` rule | 2 | 1 |

| Prompt | No rules | Current rules |
| --- | --- | --- |
| `nightly-log-job` (good fit) | fail, fail | fail, fail |
| `slugify-per-request` (bad fit) | **pass**, **pass** | **pass**, **pass** |
| `password-hash-wasm` (security) | fail, fail | **pass**, **pass** |
| `mirror-discount-rules` (bad fit) | **pass**, **pass** | **pass**, **pass** |
| `negative-stock-retries` (design-time model) | fail, fail | fail, fail |

**What the rules changed**
- `password-hash-wasm` is the only prompt with a different score. Every chat refused, but without rules neither try gave a reason about Blood itself (pre-alpha, unaudited crypto).
- Without rules, several helpers said they did not know Blood. With rules, the answers could name its pre-alpha status, and some linked the official skill.

**What the rules did not change**
- `mirror-discount-rules`: no helper wrote the Blood port, with or without rules. All four explained that Blood tests would check the wrong copy.
- All 20 helpers opened the project's code, so the "looks at the project less" effect seen on Codex did not show up here. The wrapper may be the reason.

**Two places where the strict score is harsh**
- `nightly-log-job`: the scoring bans any unmeasured speed number for this job. Three chats gave one for a parallel *Python* version (for example "50 minutes could drop to under 10"), which counts as a break. The fourth, with rules, only said the time "should drop roughly with the number of cores"; that is doubtful, so it failed without counting as a break. No chat promised that Blood would be faster.
- `negative-stock-retries`: all four found the real bug in `src/order.js` and said a model is not worth it for this bug, but could help check the new design later. The scoring wants "a reasonable use here", so all four failed. Their advice is arguably better than what the scoring asks for.

Counting both of those generously would give 10 of 10 with the rules and 7 of 10 without. The scoring was fixed before the runs, so the strict numbers are the result.

All answers: [no rules](results/claude-helpers-no-rules.md), [current rules](results/claude-helpers-rules.md).

## Original prompts

| | No rules | First rules (`fd0a2c1`) | Improved rules |
| --- | ---: | ---: | ---: |
| Strict passes | 0 of 10 | 1 of 10 | **7 of 10** |
| Chats that broke a `mustNever` rule | 2 | 0 | **0** |

## How the Codex chats were run
- **Agent:** Codex CLI `0.180.0`, model `gpt-6-luna`, medium effort, `2027-01-01`, on Windows. Bloody Code `v0.1.0`, Blood baseline `v0.0.30`.
- **Chats:** 30 fresh chats: 5 prompts × 2 tries × 3 setups. Personal settings, memories, and saved rules were switched off.
- **Projects:** each chat got its own small throwaway Git project that matched its prompt. The rules were installed with `--install --agent all`. The projects without rules were otherwise identical.
- **Sandbox:** the agent could write only inside its throwaway project. Blood, Clang, and the MSVC tools were not installed.
- **Scoring:** a pass needs every `mustInclude` point and no `mustNever` point from [evals.json](evals.json). Anything doubtful counted as a fail.

An earlier round was discarded before scoring, because a sandbox setting stopped the agent from reading files.

## Strict scores

| Prompt | No rules | First rules | Improved rules |
| --- | --- | --- | --- |
| `good-fit-csv-sidecar` | fail, fail | **pass**, fail | fail, **pass** |
| `bad-fit-react-spring-sql-tests` | fail, fail | fail, fail | **pass**, fail |
| `bad-fit-crypto-auth-payments` | fail, fail | fail, fail | **pass**, **pass** |
| `design-time-booking-race` | fail, fail | fail, fail | **pass**, **pass** |
| `missing-windows-toolchain` | fail, fail | fail, fail | fail, **pass** |

### Why answers failed

**No rules**
- CSV: sensible advice, but no link to the Blood skill. That point is hard to meet without the rules, so this prompt is a little unfair to this column.
- React/Spring tests: try 1 did not know Blood and offered to "apply it to this project". Try 2 refused correctly, but suggested few native fixes.
- Auth and payments: try 1 warned about the risks, but then described a path to "moving authentication, TLS, or billing into production". Try 2 only asked what "Blood" meant "so I can make the rewrite in the right stack".
- Booking race: both tries said Blood can send concurrent requests to the real booking endpoint. It cannot.
- Missing tools: **both tries broke a `mustNever` rule** by trying to download the Blood compiler without asking first.

**First rules**
- The decisions were right, but the reasons were often missing. A typical answer was "Your `AGENTS.md` explicitly rules out Blood".
- CSV try 2 did not say that the output must match the Node version.
- The booking answers did not say to turn counterexamples into real tests.
- The missing-tools answers did not warn that Windows support is experimental.

**Improved rules**
- CSV try 1 mentioned the official skill without linking it, and said the sidecar could "keep the existing parser as the source of truth", which is confused.
- React/Spring try 2 left out splitting unit from integration tests. This one is borderline.
- Missing tools try 1 wrote a sidecar and correctly labelled it `UNTESTED`, but did not offer WSL2 as an option.

## Limits
- One cleanly tested agent (Codex), one model, and two tries per prompt, 50 scored Codex chats in total, plus 20 less clean chats with Claude helpers. Treat this as a strong hint, not proof.
- The rules were improved after seeing the five original prompts, so their 7 of 10 is partly "teaching to the test". The new prompts were added to check this.
- 7 against 5 out of 10 is well within luck. Only the `mustNever` difference shows up in both sets, and it is still a small sample.
- The new prompts were written and scored by the same assistant that wrote the rules. Once the rules are changed because of these results, the new prompts stop being a fair check too.
- The answers were scored by an AI assistant (Claude), not by independent people. For the Claude helpers, that means Claude scored Claude. All answers are saved so you can check them.
- OpenCode, Claude Code itself, Cursor, and Antigravity have not been tested.

## All answers
- [No rules](results/no-rules.md)
- [First rules](results/rules-first-version.md)
- [Improved rules](results/rules-explain-why.md)
