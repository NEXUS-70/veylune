# Veylune agent pack — setup (2 minutes)

1. Unzip into your game project's root so you have `AGENTS.md`, `.agents/` and `docs/` next to `package.json`.
2. Do NOT put `.agents/` in .gitignore (Antigravity would stop indexing it). To keep it private, add it to `.git/info/exclude`.
3. Open the project in Antigravity. In the agent panel type ONE message:

   Read AGENTS.md and run /build 3

4. Every later session, same thing: `/build` (one step) or `/build 3` (three steps). Check progress with `/status`. At the end of a phase run `/gate`. For a bug use `/fix <what is wrong>`.

Tips to save tokens
- Start a fresh conversation after every 2-3 steps. Memory lives in `.agents/memory/`, not in the chat.
- Keep the terminal in "request review" mode so it cannot run destructive commands on its own.
- Edit `.agents/memory/DECISIONS.md` if you disagree with a default (tone, story, platform). The agent never asks; it follows that file.
- Steps tagged USER need you (rotate keys, run a DB migration, curate letters).
