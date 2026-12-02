---
name: veylune-tasks-wards
description: Use for the Ledger of Hours, tasks, rewards, blessings/wards, protection from contact scares, first fifteen minutes.
---

# Ledger of Hours (diegetic quest log)
Leather ledger opened with a key (L), handwritten lines in each character's hand, one page per thread, a seal per blessing, bookmark for coordinates. Hints soft by default; setting for stronger/off.

## Ten task types (reuse existing mechanics)
Deliver (letter to chair/desk) | Return (drawer object to owner's desk) | Relight (sconces in right order) | Vigil (sit in the dark in a chair) | Reshelve (match loose book to shelf via catalogue card) | Answer (write reply; answer arrives later as generated letter) | Listen (follow whisper to hidden room) | Reunite (two halves of torn letter on different floors) | Witness (look at a Still Reader without looking away for a few seconds) | Carry the flame (cross dark floor without candle dying).
Data-driven: a task = id, giver, type, params, difficulty, reward, ledger text.

## Wards (blessings that soften contact scares only)
- When a contact scare would fire, an active ward downgrades it: figure appears, sound plays, but stops at arm's length (~1.5 m) or fades; no flash, no shake. Only Tier 4 contact is softened.
- Resolve: ward tier >= scare strength -> softened, 1 charge. Lower tier -> half-strength (reduced sound/flash), 1 charge, ward cracks. No matching ward -> full contact. Then director goes to Relief.
- Ward tier from task difficulty: Quick (deliver/return) tier1 1 charge | Medium (relight, reshelve, listen) tier1 2 charges | Long (reunite, witness, carry flame) tier2 2 charges | Thread ending tier3 3 charges.
- Scare strength by depth: floors 0-6 =1, 7-13 =2, deeper =3.
- Warmth timer runs only during active play; at zero ward goes dormant. Refresh: relight three sconces near the giver.
- Cap 3 active wards, only one protects per contact scare. No farming: a task pays once (repeat gives Pages).
- Display: faint glyph circling the flame per ward + quiet hum. No health-bar icons. First ward pulses once, no popup. Gold ring flare + soft chime when it works; Ledger seal gets a crack mark.
- Gift candle from another player adds warmth to a ward you already have, never a new ward.
- Betrayal chair: below floor -7, after >=10 safe chair uses, ~1 chair in 40 triggers only if no ward.

| Ward | Giver | Protects | Special | Charges | Lost by |
| Elara's | Elara | contact while candle off | Still Readers keep distance in the dark | 2 | breaking a chair |
| Tomas's | Brother Tomas | fire, hell event | devils stay at edge of pale glow | 1 | opening wet-ink book |
| Wanderer's | Wanderer | Watchers | staring makes eyes blink out | 3 | running past a watcher |
| Archivist's | Archivist IV | Hangers | chains go still | 2 | snuffing whole occupied room |
| Keeper's Seal | Keeper | any one scare | cancels fully, rare | 1 | expires |
| Pell and Odo's | Pell and Odo | any contact | scare turns comic | 1 | cosmetic, always works |
| Binder's | Binder | any contact | protects now, a locked door appears behind you later | 1 | revealed in Binder thread |

Balance: first 2 hours a ward available 50-60% of time; below -10 about 30%; 30-50% of contact scares end softened.
Other rewards: wax, keys, Pages that assemble into books, candle holders, personal desk, signature title ("Bearer of Elara's Ward").
First 15 min: 0-2 read first letter, tiny task (return spectacles) | 2-5 quiet Tier 1, finish task, first ward, letter addressed to you | 5-10 fork stairs up/down, first thread piece | 10-15 first Tier 2, first Page | first contact scare not before ~15 min.
Ward effects on scares are wired in Phase 4 via `resolveContact()`.
Spec: report sections 7 and 18.
