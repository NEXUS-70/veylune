---
name: veylune-community
description: Use for moderation, player letters, replies, gift candles, echoes, time capsules, database security/RLS, anonymous accounts, progress saving, secrets.
---

# Community, safety, persistence
Built already: player letters, rewritable books, lights, drawers synced via database.

Add: replies (answer left beside the letter) | gift candle (tiny blessing, only warms an existing ward) | echoes (anonymous traces: footstep sound, chair slightly moved) | time-capsule letters (expiry field exists).

Moderation (before inviting the public): word filter, length caps, no links, rate limits per account and device, report button, auto-hide after several (3) reports, admin review list.
Protect the story: anchors and key objects immutable; rewritten books keep version history with revert.
Database: row-level security so players write only what the game allows; a public anon key is safe ONLY with RLS. Put SQL in migration files; never run against production; flag as USER step.
Privacy: anonymous identity by default, no personal data in signatures, short note on what is stored.
Secrets: never read/print `.env`; confirm it is gitignored; tell the user to rotate keys if the zip/repo was shared.
Progress: anonymous account saves Ledger, wards, read letters server-side.
Spec: report section 12.
