# CODEMAP (filled by step 0.1; one line per file: path — role — key exports)

## Game / 3D
- `src/game/VeyluneCanvas.tsx` — Three.js Canvas root, lighting, post-processing (Bloom, Vignette, Noise), scene composition, 10 Hz director ticker — `VeyluneCanvas`
- `src/game/DreadDirectorSystem.tsx` — Zero-alloc 10 Hz R3F ticker driving Dread Director during active gameplay — `DreadDirectorSystem`
- `src/game/DebugProbe.tsx` — R3F WebGL stats, light count, and cache size sampler for F3 overlay — `DebugProbe`
- `src/game/PlayerController.tsx` — First-person pointer-lock movement, crouch/sprint/stamina, jump/hard-landing, collision, raycast interaction, seating, noise/breath/dread signal sync — `PlayerController`
- `src/game/InfiniteLibrary.tsx` — 3x3 chunk room renderer (shelves, books, desks, chairs, candles, rubble, interactables) — `InfiniteLibrary`
- `src/game/StarterHall.tsx` — Unused/starter hall scene with bookshelves and sparkles — `StarterHall`
- `src/game/HandCandle.tsx` — First-person held candle mesh, sway, dynamic candle light — `HandCandle`
- `src/game/FlameShader.tsx` — Shared flame plane geometry, custom GLSL shader materials, flicker clock/sampler — `getSharedFlameGeometry`, `getSharedWorldFlameMaterial`, `createHandFlameMaterial`, `GlobalFlameClock`, `sampleCandleFlicker`, `AnimatedCandleFlame`
- `src/game/FloatingLetter.tsx` — Floating glowing parchment letter mesh and hover highlight — `FloatingLetter`
- `src/game/Hauntings.tsx` — Director-driven Tier 1/2 shadow figure, asynchronous out-of-sync blinking Watchers (`watcher_blink` spatial audio cue), pooled `MAX_FALLING_BOOK_POOL` `InstancedMesh` falling books with look-away vanish & unmount disposal, and mounted `StillReaders` — `Hauntings`, `MAX_FALLING_BOOK_POOL`
- `src/game/StillReaders.tsx` — Tier 3 Still Reader instanced gaunt silhouettes (`standing`, `seated`, `hanging` with pooled ceiling chains), custom `onBeforeCompile` Fresnel rim + backlit halo shader, 8-12 fps stop-motion pose stepping, Archivist's Ward calm/fade, 0 PointLights, unmount disposal — `StillReaders`, `MAX_STILL_READER_INSTANCES`
- `src/game/HornedOnes.tsx` — Burn-floor devil silhouettes with curved horns, visible only when silhouetted against active fire via Fresnel ember rim, 9 fps stop-motion, 0 PointLights, unmount disposal — `HornedOnes`
- `src/game/InkThings.tsx` — Pooled liquid obsidian tendril & pool renderer rising strictly from wet-ink book interactions with 10 fps curl motion and unmount disposal — `InkThings`
- `src/game/HellEvent.tsx` — Director-driven hell/fire hallucination event overlay in 3D scene — `HellEvent`
- `src/game/FireV2.tsx` — Volumetric ray-marched noise hero flame, GPU curl embers, fire-lit smoke, heat haze (disabled on Low preset), and ONE shared fire point light — `FireV2`
- `src/game/Jonakis.tsx` — Floating firefly/wisp particles around player — `Jonakis`
- `src/game/textures.ts` — Procedural canvas textures for stone, wood, paper, cloth — `DreamTextures`, `getDreamTextures`
- `src/game/geometryUtils.ts` — Geometry normalization and BufferGeometry merge collector for static batching — `normalizeForMerge`, `GeoCollector`

## Core Logic, Lore & Data
- `src/lib/world.ts` — Deterministic seeded room generator with 64-room LRU layout cache (`LAYOUT_CACHE_MAX_ROOMS`), `(x, floor, z)` floor helpers (`floorToBaseY`, `yToFloor`), chunk coords, surface detection, colliders with Y bounds/low arch beams, LOS check, book passages, drifting placement — `WORLD_SEED`, `CHUNK_SIZE`, `WALL_HEIGHT`, `LAYOUT_CACHE_MAX_ROOMS`, `clearLayoutCache`, `floorToBaseY`, `yToFloor`, `PLAYER_STAND_HEIGHT`, `PLAYER_CROUCH_HEIGHT`, `LOW_ARCH_CLEARANCE`, `SurfaceKind`, `getChunkCoords`, `hash2D`, `getChunkLayout`, `getSurfaceAt`, `getLayoutCacheSize`, `isWorldBlocked`, `hasLineOfSightXZ`, `getCeilingClearanceAt`, `canStandAt`, `findSafeSpawnNear`, `pickRandomDriftingPlacement`, `getBookPassage`
- `src/lib/movement.ts` — Pure movement constants, crouch/sprint/jump/gait mode resolver, stamina & noise state machines, landing classifier, ceiling jump clamp — `EYE_HEIGHT`, `CROUCH_EYE_HEIGHT`, `WALK_SPEED`, `CROUCH_SPEED`, `SPRINT_SPEED`, `GRAVITY`, `JUMP_VELOCITY`, `STAND_HEAD_BOB`, `CROUCH_HEAD_BOB`, `MAX_STAMINA`, `STAMINA_DRAIN_PER_SEC`, `STAMINA_RECOVERY_THRESHOLD`, `STAMINA_TIRED_THRESHOLD`, `NOISE_CROUCH`, `NOISE_WALK`, `NOISE_SPRINT`, `NOISE_HARD_LANDING`, `HARD_LANDING_SPEED`, `MovementMode`, `StaminaState`, `NoiseState`, `LandingKind`, `resolveMovementMode`, `getMaxFootY`, `createStaminaState`, `stepStamina`, `getTiredness`, `getBreathIntervalSec`, `classifyLanding`, `createNoiseState`, `quantizeNoise`, `triggerLandingNoise`, `stepNoise`
- `src/lib/lore.ts` — Deterministic room letter assembler (anchors + grammar + LRU cache cap 64), darkness vigil & silent seat special letters, forbidden book — `getLoreLettersForChunk`, `getLoreChunkCacheSize`, `clearLoreChunkCache`, `createDarknessVigilLetter`, `createSilentSeatLetter`, `FORBIDDEN_BOOK_KEY`, `FORBIDDEN_BOOK_DATA`
- `src/lib/letterEngine.ts` — Seeded anchor lookup + deterministic grammar composer (M., Pell, Archivist IV) + `LruLetterChunkCache` — `LORE_CACHE_MAX_ROOMS`, `getAnchorsAtCoord`, `composeDeterministicLetter`, `anchorToPickedContent`, `getAllAnchors`, `LruLetterChunkCache`
- `src/lib/letterStyle.ts` — Deterministic paper styles, 5 ink colors, 4 handwriting font stacks, depth-scaled ink tremor — `PaperStyle`, `LetterLook`, `resolveLetterLook`
- `src/lib/ledger.ts` — Ledger of Hours thread page definitions, hint strength (`off`/`soft`/`strong`), and view builder — `HintStrength`, `LEDGER_THREADS`, `buildLedgerThreadView`
- `src/lib/tasks.ts` — Data-driven task engine (Deliver, Return, Relight, Vigil, Reshelve, Answer) + Ledger entry & delayed reply emission — `TaskType`, `TaskDefinition`, `TaskEngineState`, `createInitialTaskEngineState`, `activateTask`, `needsTaskTick`, `processTaskEvent`
- `src/lib/wards.ts` — Ward catalog (Elara, Archivist, Pell & Odo), warmth timer, loss rules, depth tier/warmth scaling (`computeWardTierForDepth`, `computeWardWarmthForDepth`), and `resolveContact()` — `WARD_CATALOG`, `computeWardTierForDepth`, `computeWardWarmthForDepth`, `grantWard`, `tickWardWarmth`, `warmWardsOnRelight`, `applyWardLossRule`, `resolveContact`
- `src/lib/firstFifteen.ts` — Scripted first 15 minutes orientation letter, addressed-to-you reward letter, and (1, 0) stair fork plaque definition — `FIRST_FORK_PLAQUE`, `createControlsOrientationLetter`, `createAddressedToYouLetter`, `getFirstForkWorldBounds`
- `src/lib/floorProfile.ts` — Seeded per-floor profile generator (24 themes, 8 rules, 5 grammars, 5 palettes, props, scares, threads), printable formatter & `isStandingLightOffByFloorRule` — `FLOOR_THEMES`, `FLOOR_RULES`, `LAYOUT_GRAMMARS`, `FLOOR_PALETTES`, `getFloorProfile`, `formatFloorProfile`, `getFloorSummaryTag`, `isStandingLightOffByFloorRule`
- `src/lib/stairs.ts` — Seeded vertical connectors between floors (spiral stairs, switchback ramps, wrought-iron ladders), The Well atrium shafts + `±2` floor streaming rule, floor/ceiling plane hole splitter, and walkable surface sampler — `WELL_HALF_EXTENT`, `WELL_STREAM_CONTEXT_FLOORS`, `isWellColumn`, `getStreamedRoomKeys`, `getBayForTransition`, `getUpTransitionAt`, `getRoomVerticalFeatures`, `buildRectsExcludingHoles`, `overlapsVerticalBay`, `sampleWalkableGround`
- `src/lib/landmarks.ts` — Hand-built 7th-floor set pieces (`burned_reading_room`, `clock_floor_13_chimes`, `letter_cathedral`) and 1-in-8 Echo Room generator — `getSeventhFloorLandmark`, `getEchoRoomAt`
- `src/lib/fireQuality.ts` — Quality preset scaling (`low`/`medium`/`high`) for Fire v2 ray steps, embers, smoke, haze & layered noise sampler — `QualityPreset`, `getFireQualityConfig`, `sampleFireNoise`
- `src/lib/dreadDirector.ts` — Pure Dread Director state machine (Calm/Unease/Stalk/Peak/Relief), signals/reducers, 10 Hz tick, scare tokens & cooldowns, seeded Tier 1/2 haunting & Tier 3 Still Reader spawner (`standing`/`seated`/`hanging` per `scareProfile`, Floor 0 untouched), asynchronous Watcher blink & throttled `watcher_blink` cue evaluator, 1-in-5 Tier 2 fake-outs, pre-Peak hush & Relief cues, room lighting sampler — `DIRECTOR_TICK_SEC`, `DIRECTOR_MAX_TOKENS`, `SCARE_COSTS`, `SCARE_COOLDOWN_SEC`, `HAUNTING_MAX_LIFETIME_SEC`, `TIER2_FAKEOUT_PROBABILITY`, `FAKEOUT_BREATHER_DREAD_RELIEF`, `PRE_PEAK_DREAD_THRESHOLD`, `WATCHER_EYE_COUNT`, `WATCHER_BLINK_DURATION_SEC`, `WATCHER_BLINK_MAX_AUDIBLE_DIST_M`, `WATCHER_BLINK_AUDIO_COOLDOWN_SEC`, `createDreadDirector`, `nextDirectorRandom`, `evaluateSignals`, `stepDreadDirector`, `applyDreadSignal`, `forceDirectorState`, `canTriggerScare`, `consumeScareBudget`, `markHauntingLookedAt`, `dismissActiveHaunting`, `dismissActiveStillReader`, `sampleRoomLightingStatus`, `computeWatcherBlinkState`, `evaluateWatcherBlinkAudioEdge`
- `src/lib/stillReaders.ts` — Pure Still Readers look-away rule (`isPlayerLookingAtTarget`), variant picker (`pickStillReaderVariant`), 8-12 fps stop-motion stepper (`stepStillReaderApproach`) with Seated head-snap & Hanging Archivist's Ward calm (`resolveStillReaderArchivistCalm`), Standing/Seated/Hanging pose tables, and cluster offset generator — `STILL_READER_VARIANTS`, `STILL_READER_STOP_MOTION_FPS`, `STILL_READER_LOOK_DOT_THRESHOLD`, `STILL_READER_SEATED_HEAD_SNAP_RAD`, `ActiveStillReader`, `isPlayerLookingAtTarget`, `pickStillReaderVariant`, `hasActiveArchivistWard`, `resolveStillReaderArchivistCalm`, `stepStillReaderApproach`, `shouldDismissStillReader`, `getStillReaderStandingPose`, `getStillReaderSeatedPose`, `getStillReaderHangingPose`, `getStillReaderPose`, `getStandingClusterOffsets`, `wrapAngleRad`
- `src/lib/floorCreatures.ts` — Pure Burn-floor Horned Ones gate/fire-backlighting math and deterministic wet-ink book Ink-things gate & lifecycle — `HORNED_ONE_MAX_INSTANCES`, `INK_THING_TENDRIL_COUNT`, `canSpawnHornedOne`, `computeHornedOneFireBacklight`, `getHornedOneAnchorOffsets`, `isWetInkBook`, `canSpawnInkThingFromBook`, `createActiveInkThing`, `stepActiveInkThing`
- `src/lib/perfMetrics.ts` — Mutable per-frame telemetry buffer read by DebugOverlay — `PerfMetrics`, `perfMetrics`
- `src/lib/supabase.ts` — Supabase client and CRUD helpers for letters, world states (lights/drawers), and books — `isSupabaseConfigured`, `supabase`, `Letter`, `WorldStateRecord`, `BookRecord`, `fetchLettersNearChunk`, `saveLetter`, `fetchWorldStatesNearChunk`, `upsertWorldState`, `fetchBooksNearChunk`, `saveBookEdit`
- `src/lib/progressPersistence.ts` — Anonymous session hydration, `localStorage` fallback, snapshot merger, and Supabase `player_progress` sync — `PROGRESS_STORAGE_KEY`, `PlayerProgressSnapshot`, `createProgressSnapshot`, `parseProgressSnapshot`, `loadLocalProgress`, `saveLocalProgress`, `mergeProgressSnapshots`, `ensureAnonymousUserId`, `loadRemoteProgress`, `saveRemoteProgress`
- `supabase/migrations/20261202_01_player_progress.sql` — SQL migration for `player_progress` table with strict anonymous owner RLS policies — (sql migration)
- `supabase/migrations/20261202_02_floor_coordinates.sql` — SQL migration adding `chunk_y DEFAULT 0` and compound `(chunk_x, chunk_y, chunk_z)` index — (sql migration)
- `src/store/useVeyluneStore.ts` — Zustand global game state (player, candle, crouch/sprint, noise, seated, Dread Director state/tokens/cooldowns/events, hovered/open letter/book, navigator, teleport, audio volume/mute settings) — `useVeyluneStore`

## UI & Routes
- `src/routes/index.tsx` — Main `/` route mounting lazy `VeyluneCanvas`, HUD overlays, modals — `Route`
- `src/routes/__root.tsx` — TanStack Router root shell, head metadata, CSS import — `Route`
- `src/routes/about.tsx` — Static `/about` route — `Route`
- `src/router.tsx` — TanStack Router setup — `getRouter`
- `src/routeTree.gen.ts` — Auto-generated TanStack route tree — `routeTree`
- `src/components/LetterReader.tsx` — Modal to read selected/lore/player letter — `LetterReader`
- `src/components/LetterWriter.tsx` — Modal to compose and save a new letter (at spot or drifting) — `LetterWriter`
- `src/components/BookReader.tsx` — Modal to read and rewrite shelf/floor books — `BookReader`
- `src/components/CoordinateNavigator.tsx` — Teleport UI modal by `(x, y, z)` coordinates — `CoordinateNavigator`
- `src/components/DebugOverlay.tsx` — Toggleable F3 performance, light, cache, audio, noise, and Dread Director HUD overlay — `DebugOverlay`
- `src/components/SettingsModal.tsx` — Comfort & audio settings modal (scare intensity, photosensitivity, head bob, subtitles, hint strength, volume sliders) — `SettingsModal`
- `src/components/LedgerModal.tsx` — Diegetic leather-bound Ledger of Hours UI (key L) with 6 thread pages & hint strength toggle — `LedgerModal`
- `src/components/SubtitleBar.tsx` — Bottom-center whisper and ambient cue subtitle caption bar — `SubtitleBar`
- `src/components/Header.tsx` — Template navigation header — `Header`
- `src/components/Footer.tsx` — Template footer — `Footer`
- `src/components/ThemeToggle.tsx` — Template light/dark/auto theme toggle — `ThemeToggle`
- `src/styles.css` — Tailwind CSS v4 entry and typography fonts — (CSS)

## Audio
- `src/audio/audioEngine.ts` — Gesture-unlocked Web Audio graph (master/sfx/ambience/whisper buses + ambience ducking), 16-voice cap, HRTF panner, zero-alloc listener sync, spatial test tone, room tone, footsteps, hard landing, breath, candle drone & director cues — `MAX_AUDIO_VOICES`, `unlockAudioOnGesture`, `attachAudioGestureListeners`, `setAudioVolumes`, `setAmbienceDuck`, `setRoomToneForArchetype`, `playFootstep`, `playHardLanding`, `playBreath`, `playDirectorCue`, `setCandleDroneLit`, `getAudioContext`, `getBusNode`, `allocateVoice`, `createHrtfPanner`, `updateAudioListener`, `playSpatialTestTone`, `getAudioDebugState`
- `src/audio/roomTone.ts` — Procedural filtered-noise room tone synthesizer, 2s cross-fade & ducking controller for nave/gallery/stacks/study — `RoomToneType`, `ROOM_TONE_CROSSFADE_SEC`, `ARCHETYPE_TO_ROOM_TONE`, `ROOM_TONE_PRESETS`, `getRoomToneForArchetype`, `createRoomToneController`
- `src/audio/footsteps.ts` — Procedural surface footsteps (stone/wood/rug/glass) with walk/sprint/crouch/land variants on sfx bus — `FootstepSurface`, `FootstepGait`, `FOOTSTEP_GAIT_MODIFIERS`, `FOOTSTEP_SURFACE_PRESETS`, `createFootstepController`
- `src/audio/candleDrone.ts` — Quiet warm candle hum/crackle drone on ambience bus that stops when candle is extinguished — `CANDLE_DRONE_LEVEL`, `CANDLE_DRONE_FADE_IN_SEC`, `CANDLE_DRONE_FADE_OUT_SEC`, `createCandleDroneController`
- `src/audio/breath.ts` — Non-overlapping filtered-noise heavy breath synthesizer on sfx bus for tired/recovering stamina — `BreathPhase`, `BreathVoiceHandle`, `BreathHost`, `BreathStateSnapshot`, `createBreathController`
- `src/audio/directorEvents.ts` — Spatialized HRTF Web Audio synthesizer for Tier 0/1/2/3 Dread Director cues (creaks, wind, settle, paper rustle, book fall, door/drawer open, following footsteps, glimpse draft, asynchronous `watcher_blink`, `tier3_still_reader`, fake-out breather, peak hush, relief warm) — `DirectorVoiceHandle`, `DirectorPannerOptions`, `DirectorEventsHost`, `DirectorEventsStateSnapshot`, `createDirectorEventsController`
- `src/audio/fireAudio.ts` — Spatialized HRTF Web Audio loop for fire crackle, ember pop, and roaring flames with 2m–24m inverse distance falloff — `FIRE_AUDIO_LEVEL`, `FIRE_REF_DISTANCE`, `FIRE_MAX_DISTANCE`, `FIRE_ROLLOFF_FACTOR`, `computeFireDistanceAttenuation`, `createFireAudioController`


## Docs & Data
- `docs/story/bible.md` — Concise Veylune story bible (mystery, 13 cast voices, 6 threads, Acts 0-4, delivery/writing rules) — (markdown)

- `src/lib/letterSchema.ts` — Letter tags, enums, `AnchorLetter` TypeScript schema, and `validateAnchorLetters` validator — `LETTER_THREADS`, `LETTER_VOICES`, `LETTER_MOODS`, `LETTER_PAPERS`, `LETTER_LENGTHS`, `AnchorLetter`, `validateAnchorLetters`
- `data/letters/anchors.schema.json` — JSON Schema draft-2020-12 for immutable anchor letters — (schema)
- `data/letters/anchors.json` — Hand-drafted immutable story anchor letters (60 across 15 voices) — (data)
- `data/letters/fragments.json` — Tagged grammar fragments (40 openings, 60 bodies, 30 closings, 3 surprises each for M., Pell, Archivist IV) — (data)
- `scripts/validate-letters.mjs` — Node validation script for anchor letter JSON files — (script)

- `data/tasks/tasks.json` — Data-driven task definitions (Return, Deliver, Relight, Vigil, Reshelve, Answer) — (data)