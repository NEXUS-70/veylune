# Token discipline (always on)

- Read only what the current step needs. Start from `.agents/memory/CODEMAP.md`; grep and read line ranges, not whole files.
- Load ONE skill (the one named in the step). Do not load others unless the step says so.
- Never read `docs/veylune-report.md` in full.
- One step per run. If a step needs more than ~6 files changed, split it in PROGRESS.md (a, b) and do (a) only.
- No refactors of unrelated code. No new dependency unless required; log it.
- Run build/lint once at the end. Max 3 fix attempts, then mark the step `BLOCKED: reason` and stop.
- Max 2 browser screenshots per step, only if the step's done-when needs it.
- Final reply <= 8 lines. No essays, no restating the plan.
