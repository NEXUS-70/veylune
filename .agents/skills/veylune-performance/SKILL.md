---
name: veylune-performance
description: Use for repo mapping, profiling, instancing, light budget, caches, memory, culling, LOD, quality presets, load size, workers.
---

# Performance
Targets: desktop 60 fps, <200 draw calls, <1M visible triangles. Weak laptop/phone 30+ fps, <100 draw calls, pixel ratio 1. First playable screen ~8 MB, rest streamed.
Already good: far plane 48 + fog, 3x3 rooms loaded, pixel ratio cap 1.35, 2 room point lights + candle, shared flame material, box colliders.

## Work order (by payoff)
1. Instancing + merging: no mesh is instanced today. One InstancedMesh per object type per room; merge static room geometry.
2. Light budget: max 4 dynamic lights (candle, room light, fire light, one effect). Never point-light shadows (6 extra renders each). Rest emissive or baked.
3. Cull by room; nothing behind walls or on unseen floors.
4. LOD for models, flames, particles.
5. Cache discipline: LRU caps on room-layout and letter caches (they never forget a room now); dispose geometries/materials/textures on unload; pool hauntings, scare entities, particles.
6. KTX2 textures, Draco models, atlases, few unique materials.
7. Quality presets Low/Med/High + adaptive pixel ratio when fps dips.
8. No allocations in frame loops; director/scare logic ~10 Hz.
9. Web workers for room and letter generation.
10. Network: batch DB queries, cap visible letters per room, fade distant letters, debounce live updates.
11. Audio: <=16 voices, compressed files, load by theme.

## Measure
F3 overlay (fps, draw calls, tris, lights, cache sizes); browser performance tab; Spector.js / r3f-perf if the stack is r3f. A feature does not ship if it breaks the target on a mid-range laptop. Write numbers into LOG.

## Step 0.1 recipe (CODEMAP)
List files with `git ls-files` / find, skim only exports and top comments, write one line per file. Include: player controller, room generator + seed, lore/letters, hauntings, hell event, flame, store, DB layer, UI, input. Do not paste code.
Spec: report section 11.
