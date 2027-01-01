# Blood race-check starter

A small, **throwaway** model that tries every order of events to find a race, such as two people booking the same slot. Your app never calls it.

Added by [Bloody Code](https://github.com/Dev-Aryan-coder/Blood-Integrator). Nothing outside this folder was changed. To remove it, delete this folder.

## Before you start
- Use it for tricky logic: bookings, stock, retries, locks, or queues. Plain create/read/update/delete code does not need it.
- It checks the **model you write**, not your real code or your database.
- This starter was tested with Blood `0.0.30` on Linux (WSL2).

## 1. Run the sample
You need [Blood](https://github.com/anomalyco/blood#get-started) and Clang. Run these in Linux, macOS, or WSL:

```sh
cd blood-booking-spec
blood check
blood test
```

Both tests should pass. The first shows that "check, then book" allows a double booking. The second shows that doing both in one step prevents it.

## 2. Make it yours
1. Write down what must never happen, such as "stock never goes below zero".
2. Change `blood-booking-spec/main.blood` to describe your states and steps. Keep it tiny: 2 or 3 people and a few steps. Blood changes often, so use the [official Blood guide](https://github.com/anomalyco/blood/blob/dev/skills/blood/SKILL.md) instead of guessing the syntax.
3. Turn every failure it finds into a **real test in your own language**, against your real database.

A passing model proves nothing about your real code or your database settings, so keep the real tests.

More detail: [race-check playbook](https://github.com/Dev-Aryan-coder/Blood-Integrator/blob/main/playbooks/01-design-time-spec.md).
