# Example: one team, registered twice

This is the Blood model from the [demo video](../../docs/demo/demo.mp4). It describes a real Spring Boot method that looks for an existing registration and then saves a new one.

```sh
blood check
blood test
blood run
```

`blood run` prints the shortest order of events that breaks the rule, and then shows that a unique rule in the database fixes it:

```text
Code as it is today:
  1. request A looks:  no registration yet
  2. request B looks:  no registration yet
  3. request A saves:  team registered
  4. request B saves:  team registered
  BROKEN: one team, 2 registrations
With a unique rule in the database:
  OK: rule holds in all 9 reachable states
```

## Was the bug real?
Yes. A model proves nothing about real code, so the real Java method was run as well (`2027-01-01`). 200 teams each sent two requests, released at the same moment, against an in-memory H2 database:

| | Registered twice | Failed requests |
| --- | ---: | ---: |
| Code as it was | 199 of 200 (another run: 200) | 0 |
| With the unique rule, and returning the first registration when the save is refused | **0 of 200** | 0 |

Releasing both requests together makes the bug as likely as possible. In daily use it would be much rarer. It was not run against MySQL, which the real project uses.
