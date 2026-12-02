---
name: veylune-realism
description: Use for fire, embers, smoke, heat haze, burning, devils and creatures (Still Readers, Hangers, Watchers, Horned Ones, Ink-things), materials, light shafts, post-processing, atmosphere.
---

# Realism: spend pixels where the eye is
Within ~3 m: full detail, normal maps, hero flame, dust, decals. 3-15 m: simple materials, baked light, billboard flames, silhouettes. Beyond 15 m: fog and darkness (a feature). Most of the screen should be black.

## Fire v2 (current flame = flat additive billboard, no smoke/embers/haze, static red light)
- Hero flames (1-3 visible): volumetric, few ray-march steps through 3D noise; temperature ramp white-hot core, yellow, orange, deep red, dark tips; slow turbulence at root, faster/stretched at top; half resolution, low step count.
- Background flames: existing billboards + scrolling noise masks, varied heights, LOD by distance.
- Embers: a few hundred GPU points on curl noise, cool white to orange to red, fall as ash.
- Smoke: few large soft dark sprites lit by fire colour.
- Heat haze: refraction near fire only, half-res buffer, off on Low preset.
- ONE fire point light driven by layered noise (shifts toward orange at peaks), no shadows.
- Things burn: emissive mask spreading along shelves, char texture swap, flakes of burning paper. Fire sound via veylune-audio.

## Creatures (silhouette first, backlit, emissive eyes/rims on dark material)
- Models: ~1,500-3,000 tris close, 300-600 far, compressed GLB, one shared skeleton, 3-4 clips. Until real models exist use procedural low-poly with wrong proportions (long limbs, small heads, joints bending slightly wrong).
- Stop-motion: animate at 8-12 fps, pose to pose.
- Families, each with a learnable rule:
  Still Readers: pale mannequin-like silhouettes among shelves; variants Standing (crowd facing a chair), Hanging (limbs from ceiling chains), Seated (heads turn when you look away). Rule: look-away; approach only while unseen.
  Hangers: bodies/limbs from chains; Archivist's Ward calms them.
  Watchers: eyes between shelves; blink out of sync with a sound; stare back.
  Horned Ones: devils of the Burned Archive, seen only against fire.
  Ink-things: liquid shapes from wet-ink books.
- Look: one hard cold light (lamp/window) + cold blue rim + one warm accent; layered depth; volumetric fog; light shafts via cone meshes.

## Atmosphere
Light shafts + a few hundred dust motes around the candle; decals (dust, stains, cracks, wax drips, scorch); wet floors via cube-map probe (no real-time reflections); keep bloom (~0.95 threshold); faint chromatic aberration and grain growing with dread; colour grade per floor theme; head bob, breathing, hand sway; candle casts a clear pool of light. Textures: keep code-generated ones; add normal/roughness (KTX2) only for near surfaces. Bake static light/AO.
Hell event = story set piece on Burn floors (Tomas thread), photosensitivity mode removes rapid fog/light flicker.
Spec: report section 10 and 5.4.
