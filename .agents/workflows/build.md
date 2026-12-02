---
description: Do the next unfinished Veylune step, verify it, save progress, stop. Optional argument N = number of steps in a row (default 1, max 3).
---

1. Read `.agents/memory/PROGRESS.md`. Take the first line starting with `- [ ]` that is not marked BLOCKED. If none remain, say "All steps done" and run `/gate`.
2. If `.agents/memory/CODEMAP.md` still contains the line `(empty)`, the current step is 0.1 regardless of order.
3. Read ONLY: that step's skill SKILL.md (the `skill:` tag), `CODEMAP.md`, `DECISIONS.md`. Nothing else yet.
4. Write a plan of at most 5 bullets in your reply. Do not wait for approval unless the step is tagged `USER`.
5. Implement exactly this step. Do not start work from later steps.
6. Verify: only if you changed source code (.ts, .tsx, .js, .css, .glsl), run `npx tsc --noEmit` once. Run the full `npm run build` only at GATE steps. If you changed only .md or .json data, skip verification. Fix up to 3 times; if still failing mark the line `BLOCKED: <reason>` and stop.
7. Save: change `- [ ]` to `- [x]`; append one line to `.agents/memory/LOG.md` (date, step id, files touched, number worth tuning); add new files to `CODEMAP.md` (one line each); `git commit -m "veylune: <step id> <title>"` if this is a git repo.
8. Reply (max 8 lines): what changed, how to test it in 30 seconds, next step id.
9. If N > 1, repeat from 1 for the next step. If the finished step was the last before a `GATE` line, tell the user to run `/gate`.

Steps tagged `USER` need a human (e.g. rotate keys, run a migration, curate letters): stop and say exactly what to do. Everything else: use DECISIONS.md defaults and never ask questions.
