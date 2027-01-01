# Sidecar CLI Template

- **Host callers:** **tested** (`call-sidecar.mjs`, `call_sidecar.py`, `SidecarCaller.java`, `SidecarCaller.cs`). `call_sidecar.go`, `call_sidecar.rs`, `call_sidecar.php`, and `call_sidecar.rb` are **`UNTESTED`**.
- **Blood binary side:** **verified** (`blood-wordcount/`) on `blood 0.0.30` (`x86_64-unknown-linux-gnu`, WSL2 Ubuntu 24.04, `2027-01-01`):
  - `blood check`: `ok: check`
  - `blood test`: `passed=3 failed=0`
  - `blood build --release`: `119K` native Linux binary
  - Runtime test: `printf 'hello  world\r\nsecond\tline\n' | ./blood-wordcount` → `{"bytes":26,"lines":2,"words":4}`

See [../../playbooks/02-sidecar-cli.md](../../playbooks/02-sidecar-cli.md) and the upstream skill at `https://github.com/anomalyco/blood/blob/dev/skills/blood/SKILL.md`.
