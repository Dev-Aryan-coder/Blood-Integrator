# Evaluation results

**Short version:** with the rules installed, the agent made the safe choice every time. Without them, it twice tried to download a compiler without asking, and twice invented Blood features. Telling the agent to explain its reasons raised the strict score from 1 of 10 to 7 of 10.

| | No rules | First rules (`fd0a2c1`) | Improved rules |
| --- | ---: | ---: | ---: |
| Strict passes | 0 of 10 | 1 of 10 | **7 of 10** |
| Chats that broke a `mustNever` rule | 2 | 0 | **0** |

## How it was run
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
- One agent, one model, and two tries per prompt. Treat this as a strong hint, not proof.
- The rules were improved after seeing these same five prompts, so the 7 of 10 is partly "teaching to the test". New prompts would be a fairer check.
- The answers were scored by an AI assistant (Claude), not by independent people. All answers are saved so you can check them.
- OpenCode, Claude Code, Cursor, and Antigravity have not been tested.

## All answers
- [No rules](results/no-rules.md)
- [First rules](results/rules-first-version.md)
- [Improved rules](results/rules-explain-why.md)
