---
description: Run the quality gate at the end of a phase (performance + playtest checklist).
---

1. Find the first unticked `GATE` line in PROGRESS.md and read its checks.
2. Verify each check that can be verified in code or by running the game (frame rate, draw calls via stats overlay, no console errors, determinism: same coordinates give same content after reload). Do not guess; report measured numbers.
3. Load `veylune-performance` SKILL.md only if a performance number is missing.
4. If all pass, tick the GATE line and log it. If not, add the failing items as new `- [ ]` steps right below the gate and stop.
5. Print a 10-line playtest script for the user (what to do for 10 minutes, what to watch for, 3 questions to ask). Max 20 lines total.
