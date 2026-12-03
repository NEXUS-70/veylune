# Veylune build progress
Format: `- [ ] id title | skill: <name> | done-when: <test>`. Tags: USER = needs the human. Order matters; do not skip.

## Phase 0 — Orient (fast, cheap)
- [x] 0.1 Map the repo into CODEMAP.md: player controller, room generator, lore/letters, hauntings, hell event, flame shader/material, shared store, DB layer, UI, audio (none expected). One line per file, no code dumps. | skill: veylune-performance | done-when: CODEMAP lists every file that later steps will touch
- [x] 0.2 Security check: confirm `.env` is in .gitignore, list tables/RLS state from migration files if present (never print keys). Write findings to LOG. | skill: veylune-community | done-when: findings logged; USER: rotate keys if .env was ever shared
- [x] 0.3 Add a toggleable debug overlay (key F3): fps, draw calls, triangles, lights, cache sizes. Reuse for every gate. | skill: veylune-performance | done-when: overlay shows real numbers; baseline written to LOG

## Phase 1 — Feel (sound, movement, director)
- [x] 1.1 Audio engine: AudioContext started on first user gesture, master/sfx/ambience buses, voice cap 16, HRTF panner helper, volume settings. | skill: veylune-audio | done-when: a test tone plays spatialized; no errors on load
- [x] 1.2 Room tone per room type (nave, gallery, stacks, study) synthesized from filtered noise, cross-fade between rooms. | skill: veylune-audio | done-when: walking between room types changes the tone
- [x] 1.3 Footsteps by surface (stone, wood, rug, glass) with walk/sprint/crouch variants, plus a very quiet candle drone that stops when the candle is off. | skill: veylune-audio | done-when: all four surfaces audible; drone stops when candle is out
- [x] 1.4 Crouch: lower camera, half speed, near-silent steps, candle shielded, pass under low gaps. | skill: veylune-movement | done-when: crouch works with existing collisions and jump/sprint
- [x] 1.5 Stamina and noise: sprint drains, breath audio when tired, noise value exposed to the store, hard landing noise. No stamina bar. | skill: veylune-movement | done-when: noise value readable in store
- [x] 1.6 Dread Director v1: store fields (dread, state, tokens, cooldowns), signals and reducers table, five states, 10 Hz tick, debug readout in the F3 overlay. | skill: veylune-dread-director | done-when: dread rises in the dark and falls when seated or in a lit room
- [x] 1.7 Hook hauntings to the director: remove the random timers, director spawns Tier 1 and Tier 2 using the spawn rules, keep the look-away vanish. | skill: veylune-dread-director | done-when: no setTimeout/interval scares remain; hauntings only appear per director state
- [x] 1.8 Tier 0 and Tier 1 events: creaks, paper rustle, book falls, door found open, footsteps that stop when you stop; each with sound. | skill: veylune-dread-director | done-when: 6 distinct Tier 1 events fire in a 10 minute run
- [x] 1.9 Fake-outs and breathers (1 in 5 Tier 2), silence before Peak, Relief state cues. | skill: veylune-dread-director | done-when: Peak always goes to Relief; fake-out has no visual
- [x] 1.10 Move the hell event under the director: fires only at Peak or on a broken rule, never before minute 12 of a session, 8 min gap. | skill: veylune-dread-director | done-when: no timer triggers it
- [x] 1.11 Accessibility v1: scare intensity (Off, Gentle, Full), photosensitivity mode (no rapid fog/light flicker in hell event), reduce head bob, subtitles for whispers, volume sliders. | skill: veylune-ux-access | done-when: Gentle sets contact chance 0 and dread gain x0.6
- [x] GATE 1 Feel: 10 min run shows 6-10 Tier 1, 2-4 Tier 2, 0-1 Tier 3, no timers, 60 fps desktop, sound on first gesture works.
- [x] 1.12 Fix GATE 1 director pacing: tune starting tokens and Tier 1/2 gating in `dreadDirector.ts` so a 10 min mixed run yields 6-10 Tier 1 and 2-4 Tier 2 events. | skill: veylune-dread-director | done-when: 10 min sim shows 6-10 Tier 1 and 2-4 Tier 2

## Phase 2 — Meaning (story, letters, tasks, wards)
- [x] 2.1 Write `docs/story/bible.md` from the veylune-story skill (mystery, cast voices, threads, acts). Short; no new plot. | skill: veylune-story | done-when: file exists, under 2 pages
- [x] 2.2 Letter data schema + tags (thread, voice, mood, intensity, floor range, prereqs, paper, length). Create `data/letters/anchors.json` with 10 letters: M. and Elara. | skill: veylune-letters | done-when: schema validated by a small script
- [x] 2.3 Anchors batch B (10): Archivist IV hints and the Keeper's numbered logs (curate later). | skill: veylune-letters | done-when: 20 anchors total
- [x] 2.4 Anchors batch C (10): Brother Tomas and the Wanderer. | skill: veylune-letters | done-when: 30 anchors total
- [x] 2.5 Anchors batch D (10): Pell and Odo, the Margin Writer. | skill: veylune-letters | done-when: 40 anchors total
- [x] 2.6 Anchors batch E (10): Ines and Wren, N. | skill: veylune-letters | done-when: 50 anchors total
- [x] 2.7 Anchors batch F (10): L.K., the Binder, the Seventh Scribe (rare, margins). | skill: veylune-letters | done-when: 60 anchors total
- [x] 2.8 Grammar fragments for 3 voices (M., Pell, Archivist IV): 40 openings, 60 bodies, 30 closings each, tagged. | skill: veylune-letters | done-when: fragments file validates; sample 20 letters printed to LOG
- [x] 2.9 Letter Engine v1: seeded deterministic picker replaces the 12-letter pool; anchors at fixed coordinates; grammar for the rest; LRU cache cap; no repeats of the same place in one session. | skill: veylune-letters | done-when: same coords = same letter after reload; 100 rooms give >=90 distinct letters
- [x] 2.10 Letter look: 5 paper types, ink colors, 4 handwriting fonts (system/web-safe or small files), shakier text deeper. | skill: veylune-letters | done-when: visible variety across 10 letters
- [x] 2.11 Ledger of Hours: diegetic leather ledger UI (key L), one page per thread, soft hints, settings for hint strength. | skill: veylune-tasks-wards | done-when: opens and closes without breaking pointer lock
- [x] 2.12 Task framework (data-driven) + Deliver, Return, Relight. | skill: veylune-tasks-wards | done-when: each completes and writes a ledger line
- [x] 2.13 Tasks Vigil, Reshelve, Answer (reply letter arrives later). | skill: veylune-tasks-wards | done-when: 6 task types working
- [x] 2.14 Wards: store, charges, warmth timer, glyph around candle, tiers, loss rules, 3 wards (Elara, Archivist, Pell and Odo). Contact scares do not exist yet; expose `resolveContact()`. | skill: veylune-tasks-wards | done-when: unit test of resolveContact matches the table
- [x] 2.15 Scripted first 15 minutes (spectacles task, first ward, first fork stairs up/down placeholder, first Page). | skill: veylune-tasks-wards | done-when: new player reaches first ward in <=5 min
- [x] 2.16 Progress persistence: anonymous account saves Ledger, wards, read letters. Migration file only. USER: run the migration. | skill: veylune-community | done-when: reload keeps progress
- [x] GATE 2 Meaning: playtesters can name who M. is; no repeated letter within 20 rooms.

## Phase 3 — Height (floors)
- [x] 3.1 Performance first: instance shelves/books/chairs/desks per room, merge static geometry, light budget. | skill: veylune-performance | done-when: draw calls drop at least 40 percent vs the 0.3 baseline
- [x] 3.2 Cache discipline: LRU caps for room layouts and letters, dispose on unload, pooled entities. | skill: veylune-performance | done-when: memory flat after 10 minutes of walking
- [x] 3.3 Coordinates become (x, floor, z); navigator and DB vertical coordinate extended; floor 0 unchanged. | skill: veylune-floors | done-when: old letters still appear at floor 0
- [x] 3.4 Floor Profile generator (seeded): theme, rule, layout grammar, palette, props, scare profile, thread. | skill: veylune-floors | done-when: profile printable for any floor, stable across reloads
- [x] 3.5 Stairs and ramps between floors (spiral stairs, ramps, ladder), wall height 9.2 per floor, colliders as ramps. | skill: veylune-floors | done-when: walk up and down floors 0 to +2 and 0 to -2
- [x] 3.6 The Well: tall atrium with railings, render only ~2 floors of context, streaming rule. | skill: veylune-floors | done-when: hold frame target while looking down a Well
- [x] 3.7 Eight themes and four rules (Silence, Dark, Flood, Clock). | skill: veylune-floors | done-when: no two floors in a 20-floor walk feel alike
- [x] 3.8 Depth feel: warm up, cold down, dread baseline 2 x depth cap 25, rarer letters and stronger wards deeper. | skill: veylune-floors | done-when: baseline visible in overlay
- [x] 3.9 Landmarks: every 7th floor hand-built set piece x3 (Burned Reading Room placeholder, Clock Floor with 13 chimes, Letter Cathedral) + echo rooms about 1 per 8 rooms. | skill: veylune-floors | done-when: floor 7 and -7 are unique
- [x] GATE 3 Height: 60 fps desktop, <200 draw calls, 20-floor walk with no sameness, no memory growth.
- [x] 3.10 Fix Gate 3 streaming: load only current floor 3x3 plus visible Well/direct-stair vertical context (`9-13` rooms). | skill: veylune-performance | done-when: origin streams <=11 rooms
- [x] 3.11 Fix Gate 3 draw budget: merge static shelf/chair/candelabra/chain/rubble geometry into room batches (`<200` draws live). | skill: veylune-performance | done-when: F3 Draws <200 across origin, Well, and -7

## Phase 4 — Reality (fire, creatures, scares)
- [x] 4.1 Fire v2: hero flame (low-step noise volume), embers, smoke, heat haze, ONE fire light, quality-preset aware. | skill: veylune-realism | done-when: screenshot reads as real fire; Low preset disables haze
- [x] 4.2 Fire sound and burning shelves (emissive spread, char swap). | skill: veylune-realism | done-when: fire audible with distance falloff
- [x] 4.3 Still Readers: silhouette figures, backlit, stop-motion 8-12 fps, look-away rule, Standing variant. | skill: veylune-realism | done-when: Tier 3 approach works only while unseen
- [x] 4.4 Seated and Hanging variants; Watchers upgraded (out-of-sync blink + sound). | skill: veylune-realism | done-when: all three variants spawn per floor scare profile
- [x] 4.5 Horned Ones (seen only against fire) and Ink-things (from wet-ink books). | skill: veylune-realism | done-when: used only on Burn floors / wet-ink book
- [x] 4.6 Tier 3 and Tier 4 scares: contact rules, pity timer, cooldowns, wire `resolveContact()` from wards. | skill: veylune-dread-director | done-when: contact scare rate matches the rules in a simulated 60 minute run
- [x] 4.7 Hell event rebuilt as a story set piece on Burn floors (Brother Tomas thread). | skill: veylune-realism | done-when: photosensitivity mode removes rapid flicker
- [x] 4.8 Materials: normal/roughness for near surfaces, decals, light shafts, dust motes, grain/aberration scaling with dread, per-theme colour grade. | skill: veylune-realism | done-when: frame target still holds
- [x] GATE 4 Reality: fire believable in a screenshot, frame target holds with fire on screen.
- [x] 4.9 Fix Gate 4 light & draw budget: yield room lightB when FireV2 active (`4/4` lights) and merge FireV2 brazier / GrandChandelier geometry (`<200` draws live). | skill: veylune-performance | done-when: F3 Lights <=4 and Draws <200 with FireV2 on screen
- [x] 4.10 Add non-pointer-lock drag-look fallback & pause-menu Navigator button so headless/webview & trackpad play works without Pointer Lock API. | skill: veylune-ux-access | done-when: Floor 0 origin fire and Floor -7 Burn room render unblurred and reachable live

## Phase 5 — Community and polish
- [x] 5.1 Moderation: word filter, length cap, no links, rate limits, report button, auto-hide after 3 reports, admin review list, RLS policies as migration. USER: run migration. | skill: veylune-community | done-when: abusive test letters are blocked
- [x] 5.2 Anchors immutable; rewritten books keep version history with revert. | skill: veylune-community | done-when: revert works in a test
- [x] 5.3 Replies to letters, gift candle, echoes, time-capsule letters. | skill: veylune-community | done-when: each works across two browser sessions
- [x] 5.4 Onboarding polish, full settings (quality presets Low/Med/High, FOV, sensitivity, remappable keys, mono audio), adaptive resolution. | skill: veylune-ux-access | done-when: Low preset holds 30 fps on a weak laptop
- [x] 5.5 Content note on start screen, optional analytics (time to first letter, first blessing, session length). | skill: veylune-ux-access | done-when: events fire; no personal data stored
- [x] 5.6 Remaining ward types (Tomas, Wanderer, Keeper's Seal, Binder's trap). | skill: veylune-tasks-wards | done-when: table in skill matches behaviour
- [x] 5.7 More anchor batches (10 per run) toward 150 and grammar voices 4-8. | skill: veylune-letters | done-when: 150 anchors, 8 voices
- [x] GATE 5 Launch: full perf gate, moderation on, playtest with 5-8 new people.
