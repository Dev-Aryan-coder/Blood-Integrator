# Blood Wasm starter

A tiny Blood function compiled to WebAssembly, for use inside Node.js without starting another program. The sample calculates an FNV-1a checksum, which is **not** for security. **Replace it with your own slow function.**

Added by [Bloody Code](https://github.com/Dev-Aryan-coder/Blood-Integrator). Nothing outside this folder was changed. To remove it, delete this folder.

## Before you start
- **Measure your current code first**, on real input. In our own benchmark, this sample only tied with plain JavaScript.
- Copying data in and out costs time, so many small calls can be slower.
- Do not use it for passwords, logins, or encryption. Blood is pre-alpha and its crypto is unaudited.
- This starter was tested with Blood `0.0.30` on Linux (WSL2).

## 1. Build it
You need [Blood](https://github.com/anomalyco/blood#get-started), Clang, and `wasm-ld` (part of LLD). Run these in Linux, macOS, or WSL:

```sh
mkdir -p bin
cd blood-checksum
blood check
blood test
blood build --target wasm32-unknown-unknown --emit cdylib --release -o ../bin/blood-checksum.wasm
cd ..
```

The `.wasm` file works on any system, so you can build it once. `bin/` is ignored by Git.

## 2. Call it
{{CALL}}

## 3. Make it yours
1. Change `blood-checksum/lib.blood` to do your slow job. Blood changes often, so use the [official Blood guide](https://github.com/anomalyco/blood/blob/dev/skills/blood/SKILL.md) instead of guessing the syntax.
2. Check that it gives **exactly the same result** as your current code on normal, empty, and very large input.
3. Measure again. If Blood wins, switch to it and remove the old version, so you never keep two copies of the same logic.

More detail: [Wasm playbook](https://github.com/Dev-Aryan-coder/Blood-Integrator/blob/main/playbooks/03-wasm-kernel.md).
