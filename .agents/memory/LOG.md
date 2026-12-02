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