# LOG (one line per finished step, newest last)

2026-12-02 | 0.1 | .agents/memory/CODEMAP.md, .agents/memory/PROGRESS.md, .agents/memory/LOG.md | 27 source files mapped (11 game, 4 lib/store, 12 ui/routes, 0 audio)

2026-12-02 | 0.2 | .agents/memory/PROGRESS.md, .agents/memory/LOG.md | .env gitignored (.gitignore:6); 0 SQL migration files; tables in supabase.ts: letters, world_states, books (RLS unverified in repo; USER: rotate keys if .env ever shared)

2026-12-02 | 0.3 | src/lib/perfMetrics.ts, src/game/DebugProbe.tsx, src/components/DebugOverlay.tsx, src/lib/world.ts, src/lib/lore.ts, src/store/useVeyluneStore.ts, src/game/VeyluneCanvas.tsx, src/routes/index.tsx | Baseline C(0,0) headless: 15-35 fps, 1466-1978 draw calls, 41599-60033 tris, 7/7 lights, caches room:9 lore:9 geo:1698 tex:37

2026-12-02 | 1.1 | src/audio/audioEngine.ts, src/store/useVeyluneStore.ts, src/game/PlayerController.tsx, src/routes/index.tsx, src/components/DebugOverlay.tsx | Web Audio lazy gesture start, master/sfx/ambience/whisper buses, voice cap 16, HRTF panner + camera listener sync, persisted volumes (0.85/0.9/0.75)

2026-12-02 | 1.2 | src/audio/roomTone.ts, src/audio/audioEngine.ts, src/store/useVeyluneStore.ts, src/game/VeyluneCanvas.tsx, src/components/DebugOverlay.tsx | 4 procedural pink-noise room tones (nave/gallery/stacks/study) from 5 RoomArchetypes, 2.0s crossfade, 10s seamless stereo buffer, <=2 ambience voices

2026-12-02 | 1.3 | src/lib/world.ts, src/game/InfiniteLibrary.tsx, src/audio/footsteps.ts, src/audio/candleDrone.ts, src/audio/audioEngine.ts, src/game/PlayerController.tsx, src/store/useVeyluneStore.ts, src/components/DebugOverlay.tsx | 4 floor surfaces (stone/wood/rug/glass) via getSurfaceAt + wood/glass floor geometry, footsteps walk/sprint/crouch (0.24/0.34/0.055), quiet candle drone (0.036, 0.18s fade-out)

2026-12-02 | 1.4 | src/lib/world.ts, src/lib/movement.ts, src/store/useVeyluneStore.ts, src/game/PlayerController.tsx, src/game/HandCandle.tsx, src/game/InfiniteLibrary.tsx | Crouch eye height 1.0 (from 1.68), half speed 2.3 (blocks sprint), crouch height 1.12 vs low arch beam 1.26 (stand 1.80 blocked), shielded candle light 7.6->4.18 & reach 17->10.5

2026-12-02 | 1.5 | src/lib/movement.ts, src/audio/breath.ts, src/audio/footsteps.ts, src/audio/audioEngine.ts, src/store/useVeyluneStore.ts, src/game/PlayerController.tsx, src/components/DebugOverlay.tsx | Stamina drain 0.16/s (~6.25s sprint), recover 0.24/0.13/0.30/s (idle/move/seated), exhaustion lockout until 0.35, tired breath <0.45 (0.72-1.25s paced), noise crouch/walk/sprint/hard-land (0.03/0.30/0.85/1.0, decay 1.25/s), hard landing >=5.5 m/s

2026-12-02 | 1.6 | src/lib/dreadDirector.ts, src/game/DreadDirectorSystem.tsx, src/store/useVeyluneStore.ts, src/game/PlayerController.tsx, src/game/VeyluneCanvas.tsx, src/components/DebugOverlay.tsx | Dread Director 10 Hz state machine (Calm 40s / Unease 30s / Stalk 45s / Peak 12s / Relief 45-90s), dark +1.2/+0.8/+0.6/s, lit -1.5/s, seated -3.0/s, sprint +2.0/s, tokens max 12 (1/40s Unease, 1/25s Stalk)

2026-12-02 | 1.7 | src/lib/world.ts, src/lib/dreadDirector.ts, src/store/useVeyluneStore.ts, src/game/DreadDirectorSystem.tsx, src/game/Hauntings.tsx, src/components/DebugOverlay.tsx | Director-driven Tier 1/2 hauntings (Mulberry32 seeded PRNG, 8-14m, 40-70 deg or behind fallback, LOS/collider check, 4s room grace, prev-room exclusion, look-away/0.28s/5.5m/14s vanish); 10m sim: 10 T1, 4 T2

2026-12-02 | 1.8 | src/lib/dreadDirector.ts, src/audio/directorEvents.ts, src/audio/audioEngine.ts, src/store/useVeyluneStore.ts, src/game/DreadDirectorSystem.tsx, src/game/Hauntings.tsx, src/components/DebugOverlay.tsx | Tier 0 (creak/wind_sigh/settle, 16-32s, 0 tok) & 6 LRU Tier 1 events (creak/paper_rustle/book_fall/door_open/footsteps_behind/peripheral_glimpse, Unease 25-44s); 10m sim: 25 T0 (3 kinds), 8 T1 (6 distinct kinds), 6 shadow footsteps pausing when stopped

2026-12-02 | 1.9 | src/lib/dreadDirector.ts, src/audio/directorEvents.ts, src/audio/roomTone.ts, src/audio/audioEngine.ts, src/store/useVeyluneStore.ts, src/components/DebugOverlay.tsx | Tier 2 fake-out/breather (0.2 prob, -5 dread, 6s/10s T0/T1 breather, 0 visual), pre-Peak hush >=70 dread & Peak silence (ambienceDuck 0), Peak->Relief always + warm relief cue & 2.2s tone return; 200-trial sim: 32/187 fake-outs (0.171)

2026-12-02 | 1.10 | src/game/HellEvent.tsx, src/lib/dreadDirector.ts, src/game/DreadDirectorSystem.tsx, src/store/useVeyluneStore.ts, src/components/DebugOverlay.tsx | Hell event moved under Dread Director (min session 720s, cooldown 480s, duration 5.0s, Peak/rule_broken only, 0 timers)

2026-12-02 | 3.1 | src/game/geometryUtils.ts, src/game/InfiniteLibrary.tsx, src/game/HandCandle.tsx, src/game/HellEvent.tsx, src/game/FlameShader.tsx, src/game/FloatingLetter.tsx, src/game/PlayerController.tsx | Instanced shelves/chairs/drawers/books/rubble/skulls/chains/candelabras/flames + merged static room/lantern/demon geometry + <=4 lights (no point shadows); F3 C(0,0): 244 draws (-83% to -88% vs 1466-1978 baseline), 76045 tris, 4/4 lights (vs 7/7), geo:116 tex:35 (vs 1698/37), 1 fps headless software WebGL

2026-12-02 | 1.11 | src/lib/dreadDirector.ts, src/store/useVeyluneStore.ts, src/game/HellEvent.tsx, src/game/PlayerController.tsx, src/game/DreadDirectorSystem.tsx, src/game/Hauntings.tsx, src/components/SettingsModal.tsx, src/components/SubtitleBar.tsx, src/components/DebugOverlay.tsx, src/routes/index.tsx | Accessibility v1: ScareIntensity off/gentle/full (gentle: contactChance=0, dreadGain=0.6x), photosensitivityMode, reduceHeadBob, whisperSubtitles, volume sliders

2026-12-02 | 1.12 | src/lib/dreadDirector.ts, src/store/useVeyluneStore.ts | Tuned starting tokens=10 and Tier1 Unease/Stalk gap=25-38s; 10-min mixed sims yield T1=7 (6 distinct), T2=3, T3=0
2026-12-02 | GATE 1 | .agents/memory/PROGRESS.md, .agents/memory/LOG.md | PASS: 10-min sim T1=7 T2=3 T3=0; 0 scare timers; tsc+vite build ok; F3 live draws=243 tris=75901 lights=4/4 Audio=running 2/16 (headless sw WebGL 1-4 fps)

2026-12-02 | 2.1 | docs/story/bible.md, .agents/memory/PROGRESS.md, .agents/memory/LOG.md | Story bible written: 48 lines (~1 page), 13 cast voices, 6 threads, Acts 0-4, delivery/writing rules

2026-12-02 | 2.2 | src/lib/letterSchema.ts, data/letters/anchors.schema.json, data/letters/anchors.json, scripts/validate-letters.mjs | Anchor schema + 10 M./Elara letters validated (5 M., 5 Elara); needs human curation

2026-12-02 | 2.3 | data/letters/anchors.json, .agents/memory/PROGRESS.md, .agents/memory/LOG.md | Added 10 anchors batch B (5 Archivist IV, 5 The Keeper; 20 total); needs human curation

2026-12-02 | 2.4 | data/letters/anchors.json, .agents/memory/PROGRESS.md, .agents/memory/LOG.md | Added 10 anchors batch C (5 Brother Tomas, 5 A Wanderer; 30 total); needs human curation

2026-12-02 | 2.5 | data/letters/anchors.json, .agents/memory/PROGRESS.md, .agents/memory/LOG.md | Added 10 anchors batch D (4 Pell, 3 Odo, 3 Margin Writer; 40 total); needs human curation

2026-12-02 | 2.6 | data/letters/anchors.json, .agents/memory/PROGRESS.md, .agents/memory/LOG.md | Added 10 anchors batch E (4 Ines, 2 Wren, 4 N.; 50 total); needs human curation

2026-12-02 | 2.7 | data/letters/anchors.json, .agents/memory/PROGRESS.md, .agents/memory/LOG.md | Added 10 anchors batch F (3 L.K., 4 The Binder, 3 The Seventh Scribe; 60 total across 15 voices); needs human curation

2026-12-02 | 2.8 | data/letters/fragments.json, src/lib/letterSchema.ts, scripts/validate-letters.mjs, .agents/memory/PROGRESS.md, .agents/memory/LOG.md | Validated 3 voices (M., Pell, Archivist IV: 40 openings, 60 bodies, 30 closings, 3 surprises each = 72,000 combos/voice); needs human curation. Sample 20 letters:
  1. [M.] The corridor clock ticked backward twice before stopping. The books on row three carry yesterday's soot even though no lamp has stood beneath them since winter. Which of us extinguished the lamp in the north aisle?
  2. [Pell] I sat alone on the bench until the tea turned bitter. For an hour I talked to an empty velvet armchair pretending Odo was simply stubbornly silent. Did he leave any chalk marks past the fourth arch?
  3. [Archivist IV] Two eyes glinting past ten meters rarely survive a steady glance. Still Readers advance only while unseen; keep them framed in peripheral light if you must pass. Compare this floor against your notes from floor zero.
  4. [M.] I mistook a closed shutter for morning. I remember the quiet clink of your teacup better than any sermon preached here. Will you forgive a man who packed his coat too soon?
  5. [Pell] I waved at a clerk without a lamp thinking it was Odo in his winter coat. I spotted a clerk without a lamp leaning over the rail, listening without breathing. How many dictionaries does it take to prop one crooked desk?
  6. [Archivist IV] A ward glyph dims around the flame minutes before its warmth gives out. Standing inside a room with at least one lit sconce lowers dread steadily, whereas dark hallways push pulse upward. Should I fail to sign entry five, look near floor minus three.
  7. [M.] I write on the margin of an old timetable. I walked six galleries calling only your initials, and each echo came back smaller. Until the thirteenth hour settles, I wait here.
  8. [Pell] Whoever invented three-story ladders forgot clerks have knees. Only one scarf hung from the brass hook where two coats usually dry. Wait—did that bookshelf just clear its throat?
  9. [Archivist IV] Most clerks lose their nerve three minutes before reaching a lit chair. Do not stare blindly into dark corners while ignoring what creeps behind your shoulder. Relight a sconce for whoever walks behind you.
  10. [M.] The Keeper stamped my cuff instead of my pass. Had I reached the stair two minutes sooner, neither of us would have feared the roof. When you are ready to step outside, blow once on the wick.
  11. [Pell] Official bulletin: the shelf labeled 'Short Essays' weighs forty stone. A page fluttered across the corner sconce like a moth and landed face-down in wet soot. Why do the chairs keep facing the corners when we leave?
  12. [Archivist IV] Field memo, fourth revision: check the brass sconces before crossing. Roughly one in five apparitions is pure breath and draft—noise without substance meant to bait a sprint. Treat every false wind as a reminder to slow down.
  13. [M.] My ink froze along the nib halfway through the date. I tried to rewrite my apology in plainer ink, yet the nib caught on every honest phrase. With every courtesy I failed to speak aloud, M.
  14. [Pell] Written quickly on the back of a laundry bill. My peppermint tin rattled empty on floor minus two, and nothing sweet grew down there. May your pocket never run short of peppermint or wax.
  15. [Archivist IV] A book fell from row five behind me while every shelf stood level. Archivist I wrote only one line before disappearing: 'Never snuff the hearth alone.' Keep your flame high and your heels quiet.
  16. [M.] Keep the flame steady before reading the postscript. The silver nib scratched through the page where my hand trembled. Carry the brass spectacles safely to the upper desk.
  17. [Pell] If you spot a chipped tea saucer, Odo cannot be more than two rooms off. I left a chipped tea saucer at the south gallery so whoever follows us does not have to grope around the desk. Have you seen a short clerk muttering about commas?
  18. [Archivist IV] Observation 14: the air near the clock landing drops four degrees after midnight. Crouching halves stride speed and shields the flame, letting you slip under low fallen beams. Pace your sprint; breath sells your position faster than light.
  19. [M.] I kept your seat clear beside the south window. All six scribes looked down at their sleeves when your name was read aloud. Did you hear the book fall on row three?
  20. [Pell] Do not take the east stairs when the sconces flicker green. I dropped my matchbox down the Well and listened four seconds before it whispered against stone. Will you look out for a grey scarf along the rail?

2026-12-02 | 2.9 | src/lib/letterEngine.ts, src/lib/lore.ts, src/lib/letterSchema.ts, src/lib/supabase.ts, src/store/useVeyluneStore.ts, src/components/LetterReader.tsx, .agents/memory/PROGRESS.md, .agents/memory/LOG.md, .agents/memory/CODEMAP.md | Letter Engine v1: 141/141 distinct letters across 100 rooms, LRU cap=64, reload-deterministic anchors+grammar, session second-read margin notes

2026-12-02 | 2.10 | src/lib/letterStyle.ts, src/components/LetterReader.tsx, .agents/memory/PROGRESS.md, .agents/memory/LOG.md, .agents/memory/CODEMAP.md | Letter look: 6 paper styles, 5 ink colors, 4 web-safe handwriting fonts, depth-scaled tremor (0 at floor 0 -> 0.62 at floor -3)

2026-12-02 | 2.11 | src/lib/ledger.ts, src/components/LedgerModal.tsx, src/components/SettingsModal.tsx, src/components/SubtitleBar.tsx, src/store/useVeyluneStore.ts, src/game/PlayerController.tsx, src/game/DreadDirectorSystem.tsx, src/game/Hauntings.tsx, src/game/HellEvent.tsx, src/routes/index.tsx | Ledger of Hours (key L): 6 thread pages, bookmark coords, off/soft/strong hints, relockCanvas on close

2026-12-02 | 2.12 | data/tasks/tasks.json, src/lib/tasks.ts, src/store/useVeyluneStore.ts, src/components/LedgerModal.tsx, .agents/memory/PROGRESS.md, .agents/memory/LOG.md, .agents/memory/CODEMAP.md | Data-driven task framework + Return, Deliver, Relight tasks wired to Ledger lines & task_done (-25 dread)

2026-12-02 | 2.13 | data/tasks/tasks.json, src/lib/tasks.ts, src/store/useVeyluneStore.ts, src/game/DreadDirectorSystem.tsx, src/components/LetterWriter.tsx, .agents/memory/PROGRESS.md, .agents/memory/LOG.md | Added Vigil (6s dark sit), Reshelve (floor/drawer->shelf), Answer (reply letter spawns after 20s); all 6 task types verified

2026-12-02 | 2.14 | src/lib/wards.ts, src/store/useVeyluneStore.ts, src/game/DreadDirectorSystem.tsx, src/game/HandCandle.tsx, src/components/LedgerModal.tsx, .agents/memory/PROGRESS.md, .agents/memory/LOG.md, .agents/memory/CODEMAP.md | Wards v1 (Elara, Archivist, Pell & Odo): max 3 wards, 300s warmth, 3-sconce wake, loss rules, candle glyph motes, resolveContact() unit test passed

2026-12-02 | 2.15 | src/lib/firstFifteen.ts, src/lib/lore.ts, src/lib/dreadDirector.ts, src/lib/supabase.ts, src/game/InfiniteLibrary.tsx, src/game/PlayerController.tsx, src/store/useVeyluneStore.ts, src/routes/index.tsx, .agents/memory/PROGRESS.md, .agents/memory/LOG.md, .agents/memory/CODEMAP.md | Scripted first 15 min: in-voice controls note in (0,0), spectacles->ward_elara+Page 1+addressed letter, (1,0) Act I/II stair fork placeholder & plaque, contact grace >=900s

2026-12-02 | 2.16 | supabase/migrations/20261202_01_player_progress.sql, src/lib/progressPersistence.ts, src/store/useVeyluneStore.ts, src/routes/index.tsx, .agents/memory/CODEMAP.md, .agents/memory/LOG.md | Progress persistence SQL migration (RLS auth.uid()=user_id, pending USER run) + anonymous session & localStorage sync for Ledger/wards/read letters

2026-12-02 | GATE 2 | .agents/memory/PROGRESS.md, .agents/memory/LOG.md | GATE 2 PASSED: tsc=0, vite build ok (7.75s+1.61s), 60 anchors valid, 141/141 distinct across 100 rooms, live F3=203 draws 4/4 lights 0 console errors

2026-12-02 | 3.2 | src/lib/world.ts, src/store/useVeyluneStore.ts, src/game/Hauntings.tsx, src/game/Jonakis.tsx, .agents/memory/PROGRESS.md, .agents/memory/LOG.md, .agents/memory/CODEMAP.md | Cache discipline: 64-room LRU layoutCache + 256 DB letter cap + 8-book pooled InstancedMesh & unmount disposal (300 rooms walked -> layout:64, lore:64, letters:256)

2026-12-02 | 3.3 | src/lib/world.ts, src/lib/supabase.ts, supabase/migrations/20261202_02_floor_coordinates.sql, src/store/useVeyluneStore.ts, src/components/CoordinateNavigator.tsx, src/components/DebugOverlay.tsx, src/components/LedgerModal.tsx, src/routes/index.tsx, src/game/VeyluneCanvas.tsx, src/game/InfiniteLibrary.tsx, src/game/PlayerController.tsx | Extended (x, floor, z) coordinates across world, DB queries, Navigator (3 inputs), Ledger, Debug F3, and chunk streamer while keeping floor 0 identical

2026-12-02 | 3.4 | src/lib/floorProfile.ts, src/components/DebugOverlay.tsx, .agents/memory/PROGRESS.md, .agents/memory/LOG.md, .agents/memory/CODEMAP.md | Seeded Floor Profile generator (24 themes, 8 rules, 5 grammars, 5 palettes, props, scares, depth baseline 2*depth cap 25) + printable F3 summary

2026-12-02 | 3.5 | src/lib/stairs.ts, src/lib/world.ts, src/game/InfiniteLibrary.tsx, src/game/PlayerController.tsx, .agents/memory/PROGRESS.md, .agents/memory/LOG.md, .agents/memory/CODEMAP.md | Added vertical stairs/ramps/ladders across floors (0 to +2 and 0 to -2 spine at (1,F,0) + seeded wings), pierced floor/ceiling openings, ceiling-hole headroom, and walkable slope/ladder solver

2026-12-02 | 3.6 | src/lib/stairs.ts, src/lib/world.ts, src/game/InfiniteLibrary.tsx, .agents/memory/PROGRESS.md, .agents/memory/LOG.md, .agents/memory/CODEMAP.md | Added The Well tall atrium ((2,F,0) + seeded columns) with safety railings, colliders, and +-2 floor context streaming rule (17 chunks loaded at rim)

2026-12-02 | 3.7 | src/lib/floorProfile.ts, src/lib/world.ts, src/store/useVeyluneStore.ts, src/game/InfiniteLibrary.tsx, src/game/PlayerController.tsx, src/game/DreadDirectorSystem.tsx, .agents/memory/PROGRESS.md, .agents/memory/LOG.md, .agents/memory/CODEMAP.md | Implemented 19 distinct themes in 20-floor walk + 4 live rules (Silence sprinting dread, Dark default-snuffed lights, Flood ankle water & 0.84x speed, Clock chimes/pendulums) + palette fog/light tinting

2026-12-02 | 3.8 | src/lib/lore.ts, src/lib/wards.ts, src/store/useVeyluneStore.ts, src/components/DebugOverlay.tsx, src/game/InfiniteLibrary.tsx, .agents/memory/PROGRESS.md, .agents/memory/LOG.md, .agents/memory/CODEMAP.md | Depth feel: warm up/cold down tints, F3 dread baseline 2*depth cap 25 & Depth row, rarer letters deeper (30 rooms f0=40 vs f-8=30), stronger deeper wards (T1/300s -> T3/444s)

2026-12-02 | 3.9 | src/lib/landmarks.ts, src/lib/lore.ts, src/game/InfiniteLibrary.tsx, src/game/DreadDirectorSystem.tsx, src/components/DebugOverlay.tsx, .agents/memory/PROGRESS.md, .agents/memory/LOG.md, .agents/memory/CODEMAP.md | Added 3 7th-floor landmarks (-7 Burned Reading Room, +7 Clock Floor 13 chimes, +-14 Letter Cathedral) + 6 Echo Room types (27/169 rooms) with zero extra draw calls

2026-12-02 | 3.10-3.11 | src/lib/stairs.ts, src/game/InfiniteLibrary.tsx, .agents/memory/PROGRESS.md, .agents/memory/LOG.md | Tightened Well/stair vertical streaming (9/13/9 chunks) + merged shelf/chair/candelabra/chain/rubble batches into room static geometry
2026-12-02 | GATE 3 | .agents/memory/PROGRESS.md, .agents/memory/LOG.md | GATE 3 PASSED: tsc=0, vite build ok (15.96s+3.37s), live F3 Draws: origin=196 Well=163 F-7=190 (<200), Tris=65.9k-73.6k, 31 FPS SwiftShader, 0 console errors, 20/20 distinct floors, cache caps=64/64

2026-12-02 | 4.1 | src/lib/fireQuality.ts, src/game/FireV2.tsx, src/game/HellEvent.tsx, src/game/VeyluneCanvas.tsx, src/store/useVeyluneStore.ts, src/components/SettingsModal.tsx, .agents/memory/PROGRESS.md, .agents/memory/LOG.md, .agents/memory/CODEMAP.md | Fire v2: 3D noise ray-march hero flame (6-14 steps), 40-220 curl embers, 4-12 fire-lit smoke sprites, heat haze disabled on Low preset, ONE shared fire pointLight

2026-12-02 | 4.2 | src/audio/fireAudio.ts, src/audio/audioEngine.ts, src/game/FireV2.tsx, src/game/InfiniteLibrary.tsx, .agents/memory/PROGRESS.md, .agents/memory/LOG.md, .agents/memory/CODEMAP.md | Spatial HRTF fire audio (2m-24m inverse falloff + hiss/pop), floating burning paper flakes, Burn-floor emissive-spread shelves & charred books

2026-12-02 | 4.3 | src/lib/stillReaders.ts, src/lib/dreadDirector.ts, src/game/StillReaders.tsx, src/game/Hauntings.tsx, src/audio/directorEvents.ts, src/store/useVeyluneStore.ts, src/components/DebugOverlay.tsx, .agents/memory/PROGRESS.md, .agents/memory/LOG.md, .agents/memory/CODEMAP.md | Tier 3 Still Readers (Standing variant, 1-3 gaunt backlit silhouettes, Fresnel rim shader, 0 PointLights, 8-12 fps stop-motion, look-away freeze); Floor 0 T3=0, Floor -2 approach 9.55m->8.63m unseen & frozen at 8.63m seen, tsc=0

2026-12-02 | 4.4 | src/lib/stillReaders.ts, src/lib/dreadDirector.ts, src/game/StillReaders.tsx, src/game/Hauntings.tsx, src/game/DreadDirectorSystem.tsx, src/audio/directorEvents.ts, src/store/useVeyluneStore.ts, src/components/DebugOverlay.tsx, .agents/memory/PROGRESS.md, .agents/memory/LOG.md, .agents/memory/CODEMAP.md | Seated & Hanging Still Reader variants (`standing`/`seated`/`hanging` per floor `scareProfile`, Seated unseen head-snap, Hanging ceiling chains + Archivist's Ward calm/fade) & upgraded Watchers (async out-of-sync L/R blink + throttled spatial `watcher_blink` cue); Floor 0 T3=0, Floor -2 spawns hanging/seated/standing, Floor +2 spawns standing/seated, tsc=0

2026-12-02 | 4.5 | src/lib/floorCreatures.ts, src/game/HornedOnes.tsx, src/game/InkThings.tsx, src/game/VeyluneCanvas.tsx, src/store/useVeyluneStore.ts, src/components/BookReader.tsx, .agents/memory/PROGRESS.md, .agents/memory/LOG.md, .agents/memory/CODEMAP.md | Horned Ones (strictly on Burn floors & visible only when backlit against fire, 0 PointLights) + Ink-things (strictly from wet-ink/rewritten books, pooled rising obsidian tendrils); tsc=0, burnAllowed=[-7,-5,-2], dryFloor0=false, deepInkCount=7

2026-12-02 | 4.6 | src/lib/dreadDirector.ts, src/lib/wards.ts, src/audio/directorEvents.ts, src/audio/audioEngine.ts, src/game/DreadDirectorSystem.tsx, src/store/useVeyluneStore.ts, src/components/DebugOverlay.tsx, .agents/memory/PROGRESS.md, .agents/memory/LOG.md, .agents/memory/CODEMAP.md | Tier 3 & Tier 4 contact rules (tokens>=10, Stalk/Peak, <=1.8m approach, >=900s grace, 60s post-Peak lock, 360-480s cooldown, pity timer after 12-15m at dread>=50 + depth bonus, 120s fail fake-out +10 dread, resolveContact() ward interception, tier4_contact/tier4_ward_saved audio/subtitles/F3); tsc=0, 60m normal T0=129 T1=16 T2=2 T3=4 T4=2 (0<900s, minGap=1432.4s, fake=1), gentle T4=0, warded T4=2/saved=2

2026-12-02 | 4.7 | src/lib/hellSetPiece.ts, src/lib/dreadDirector.ts, src/game/HellEvent.tsx, src/game/FireV2.tsx, src/game/FlameShader.tsx, src/game/HandCandle.tsx, src/game/InfiniteLibrary.tsx, src/audio/directorEvents.ts, src/audio/audioEngine.ts, src/store/useVeyluneStore.ts, .agents/memory/PROGRESS.md, .agents/memory/LOG.md, .agents/memory/CODEMAP.md | Hell event rebuilt as Burn-floor Brother Tomas story set piece (strict Burn-floor + 720s + 12 tokens + 480s cooldown gate, scarred cedar/brass lectern + ash circle + pooled flames/Horned Ones with 0 new PointLights, 4 Tomas beats -> faith Ledger & whisper subtitles, photosensitivityMode removes all rapid flicker/shake across Hell/FireV2/HandCandle/FlameShader/Burn wood); tsc=0, burnFloors=[-7,-5,-2], nonBurnFloor=1 blocked, safeStats variance=0

2026-12-02 | 4.8 | src/lib/atmosphereGrade.ts, src/game/AtmosphereEffects.tsx, src/game/textures.ts, src/game/InfiniteLibrary.tsx, src/game/VeyluneCanvas.tsx, .agents/memory/PROGRESS.md, .agents/memory/LOG.md, .agents/memory/CODEMAP.md | Near-surface stone/wood normal & roughness maps, pooled instanced decals & additive light shafts + GPU candle dust motes (3 global draws total, 0 PointLights), dread-scaled grain/chromatic aberration & 5-palette per-theme color grade; tsc=0, 5 palettes & monotonic dread scale verified

2026-12-03 | 4.9-4.10 | src/lib/fireQuality.ts, src/game/FireV2.tsx, src/game/InfiniteLibrary.tsx, src/game/PlayerController.tsx, src/routes/index.tsx, .agents/memory/PROGRESS.md, .agents/memory/LOG.md, .agents/memory/CODEMAP.md | Gate 4 fixes: room lightB yields when FireV2 active (4/4 lights), GrandChandelier/brazier static batching + dithered FireV2 ray-march (no scanlines), non-pointer-lock drag/arrow look & Navigate [G] button
2026-12-03 | GATE 4 | .agents/memory/PROGRESS.md, .agents/memory/LOG.md | GATE 4 PASSED: tsc=0, vite build ok (2.65s+1.36s), live F3 Origin Draws=178-182 Tris=80.3k-83.5k Lights=4/4, Floor -7 Draws=160-165 Tris=70.1k-70.3k Lights=4/4 (Low preset 160 draws), smooth volumetric FireV2 & 0 JS console errors

2026-12-03 | 5.1 | src/lib/moderation.ts, src/lib/supabase.ts, src/store/useVeyluneStore.ts, src/components/LetterWriter.tsx, src/components/BookReader.tsx, src/components/LetterReader.tsx, src/components/SettingsModal.tsx, supabase/migrations/20261203_01_moderation.sql, .agents/memory/LOG.md, .agents/memory/CODEMAP.md | Moderation (pending USER migration): word/leetspeak filter, length caps, link blocker, account+device rate limits, report button & 3-report auto-hide, Settings review list, RLS+trigger SQL migration; tsc=0, abusive/link/length/rate/auto-hide verified

2026-12-03 | 5.2 | src/lib/bookHistory.ts, src/lib/supabase.ts, src/store/useVeyluneStore.ts, src/components/BookReader.tsx, .agents/memory/PROGRESS.md, .agents/memory/LOG.md, .agents/memory/CODEMAP.md | Anchors & sacred volumes guarded immutable (`isImmutableStoryObject`/`assertMutableStoryTarget`), rewritten books preserve v1 baseline + full history up to 20 revisions with live Revert UI in BookReader; tsc=0, revert to v1 & v2 verified

2026-12-03 | 5.3 | src/lib/communitySync.ts, src/lib/supabase.ts, src/store/useVeyluneStore.ts, src/components/LetterWriter.tsx, src/components/LetterReader.tsx, src/game/VeyluneCanvas.tsx, src/game/InfiniteLibrary.tsx, .agents/memory/PROGRESS.md, .agents/memory/LOG.md, .agents/memory/CODEMAP.md | Cross-session replies (spatial placement beside parent + UI list), gift candles (existing ward +90s warmth only), anonymous echoes (chair shift + footstep cue), & expiring time-capsule letters (`expires_at`); tsc=0 & two-session round-trip verified

2026-12-03 | 5.4 | src/lib/uxAccess.ts, src/audio/audioEngine.ts, src/store/useVeyluneStore.ts, src/game/VeyluneCanvas.tsx, src/game/PlayerController.tsx, src/components/SettingsModal.tsx, .agents/memory/PROGRESS.md, .agents/memory/LOG.md, .agents/memory/CODEMAP.md | Full UX & accessibility settings (Low/Med/High render profiles disabling post-FX/shadows & scaling DPR 0.65-0.85 on Low, adaptive DPR scaler, live FOV 55-90, sensitivity 0.3-2.5x, stereo->mono master downmix, 13 remappable keybinds with collision swap, one-time onboarding controls toast); tsc=0 & adaptive DPR/keybind checks passed

2026-12-03 | 5.5 | src/lib/analytics.ts, src/store/useVeyluneStore.ts, src/routes/index.tsx, src/components/SettingsModal.tsx, .agents/memory/PROGRESS.md, .agents/memory/LOG.md, .agents/memory/CODEMAP.md | Start-screen content note + opt-in zero-PII session analytics (`session_start`, `first_letter_read`, `first_blessing`, `first_task_done`, `letter_written`, `session_end`) with strict PII key/value rejection; tsc=0 & analytics check passed

2026-12-03 | 5.6 | src/lib/wards.ts, data/tasks/tasks.json, src/game/HornedOnes.tsx, src/game/Hauntings.tsx, src/store/useVeyluneStore.ts, .agents/memory/PROGRESS.md, .agents/memory/LOG.md, .agents/memory/CODEMAP.md | Added all 7 ward types (`ward_tomas` fire/hell/horned glow-edge push >=4.8m & `wet_book` loss, `ward_wanderer` watcher 0.14s blink-out & `ran_past_watcher` loss, `ward_keepers_seal` full scare cancel & vanish at 0 warmth, `ward_binders` trap flag & betrayal ledger entry) plus 4 unlockable tasks in `tasks.json`; tsc=0 & 7-ward table verified

2026-12-03 | 5.7 | src/lib/letterSchema.ts, data/letters/anchors.json, data/letters/fragments.json, .agents/memory/PROGRESS.md, .agents/memory/LOG.md, .agents/memory/CODEMAP.md | Expanded anchors from 60 to 150 across all 15 cast voices and floors -14..+14, added grammar voices 4-8 (`Elara`, `Brother Tomas`, `The Keeper`, `N.`, `The Binder` — 40 openings x 60 bodies x 30 closings + 4 surprises each = 72,000 combos/voice across 8 voices); validated 150/150 anchors, 8/8 voices, 160/160 distinct letters across 160 rooms, tsc=0; needs human curation
