# Blood sidecar starter

A small Blood program that your app can run. The sample counts bytes, lines, and words. **Replace it with your own slow job.**

Added by [Bloody Code](https://github.com/Dev-Aryan-coder/Blood-Integrator). Nothing outside this folder was changed. To remove it, delete this folder.

## Before you start
- **Measure your current code first**, on a real input file. Keep Blood only if the whole call is clearly faster, including starting the program.
- Do not use it for tiny jobs. Starting a program takes longer than a tiny job does.
- Do not use it for logins, payments, or encryption. Blood is pre-alpha and its crypto is unaudited.
- This starter was tested with Blood `0.0.30` on Linux (WSL2). Blood on Windows is experimental.

## 1. Build it
You need [Blood](https://github.com/anomalyco/blood#get-started) and Clang. Run these in Linux, macOS, or WSL:

```sh
cd blood-wordcount
blood check
blood test
blood build --release -o ../bin/blood-wordcount
cd ..
```

The program runs only on the kind of system that built it, so build it again for your server. `bin/` is ignored by Git.

**On Windows with WSL:** a program built in WSL does not run directly on Windows, so try the examples inside WSL too. If you call it from Windows through `wsl`, the first call can hit the 5-second timeout while WSL wakes up.

## 2. Call it
{{CALL}}

## 3. Make it yours
1. Change `blood-wordcount/main.blood` to do your slow job. Blood changes often, so use the [official Blood guide](https://github.com/anomalyco/blood/blob/dev/skills/blood/SKILL.md) instead of guessing the syntax.
2. Check that it gives **exactly the same output** as your current code on normal, empty, broken, and very large input.
3. Measure again. If Blood wins, switch to it and remove the old version, so you never keep two copies of the same logic.

More detail: [sidecar playbook](https://github.com/Dev-Aryan-coder/Blood-Integrator/blob/main/playbooks/02-sidecar-cli.md).
