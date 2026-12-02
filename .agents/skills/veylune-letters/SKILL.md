---
name: veylune-letters
description: Use for the letter engine, writing anchor letters, grammar fragments, letter schema, paper looks, or fixing repeated letters.
---

# Letter Engine
Problem today: only 12 hand-written letters chosen by a hash of room coordinates, so repeats come fast.

## Four layers
1. Anchors: hand-written story letters at fixed coordinates (target 150-300 over time; 60 first). Immutable.
2. Grammar letters (~80% of what players find): tagged fragments (opening, address, event, object, place, feeling, closing, signature) per character voice. Deterministic by seed: same place = same letter for everyone.
3. Contextual letters: mention floor theme, room type, nearby object, candle lit or not, ward carried.
4. Player letters (existing): needs moderation (veylune-community).

## Schema (JSON per letter or fragment)
id, voice, thread, mood (warm|eerie|sad|funny|hint), intensity 0-3, floorMin, floorMax, requires[], paper, length (one-liner|note|page|long), text, slots[] (object, place, figure).

## Rules
- Mix lengths: 40% one-liners, 40% short notes, 15% a page, 5% long.
- Slots with memory: one named character keeps tone, pronouns, details consistent.
- Surprise slot: 1 letter in 12 contains a rare odd/funny/eerie line.
- Per-player history: never the same place twice in a session; a second reading shows a different margin note.
- Scale: 40 openings x 60 bodies x 30 closings per voice = 72,000 letters per voice before context slots.
- Write fragments short and concrete; each expresses a specific meaning (random sampling alone is meaningless).
- AI drafting happens now, offline, in this repo; ship static JSON. NO runtime AI calls. Mark every batch "needs human curation" in LOG.
- Use seeded RNG; cap caches with LRU.
- Paper looks: parchment, ledger page, torn corner, receipt, telegram, lined child's paper, burnt edge; ink colours; 4-6 handwriting fonts (small); wax seals, stains; shakier deeper. Map-fragment letters must hold coordinates that really work in the navigator.

## Voice quick reference (see veylune-story for cast)
M. formal, short. Pell jokes. Tomas quotes scripture. Keeper numbered entries ("Entry 311. ..."). Archivist IV dry hints about light. Wanderer: "do not run, stand, count to nine".
Example grammar: "If you are reading this," + "I hid the brass key under the globe." + "It knew my name." + "Tell no one but the dark."
Sample anchors (voice reference only, do not duplicate verbatim): see report Appendix A (grep "Appendix A").
Spec: report section 9.
