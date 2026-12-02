# Veylune core rules (always on)

Pillars: Light is life. Every floor has a reason. Fear is earned and rare. You are not alone. The library remembers.

Hard constraints
- World content is deterministic from seed + (x, floor, z). Use the seeded RNG, never Math.random, in world/letter/floor generation.
- No timer-based scares. Anything scary is scheduled by the Dread Director (once it exists).
- Never add jumpscares outside the director's Tier 4 rules.
- Perf: <=4 dynamic lights, no point-light shadows, no per-frame allocations, instance repeated meshes, cap pixel ratio, director logic ~10 Hz.
- Keep working: persistence/sync (letters, books, lights, drawers), coordinate navigator, walk/sprint/jump.
- Original or properly licensed assets only. The reference image is mood direction, never copied.

Safety
- Never open, print, or commit `.env` or any key. If a secret might be exposed, tell the user to rotate it.
- DB/RLS changes go in a migration file and are flagged to the user; never run them against production yourself.
- Never delete player data. Anchor letters are immutable.
