---
name: veylune-floors
description: Use for floors, stairs, vertical coordinates, the Well, floor themes and rules, landmarks, echo rooms, depth feel.
---

# Vertical library
- Coordinates (x, floor, z). Origin hall = floor 0; up positive, down negative. One floor = wall height 9.2. Extend navigator and DB vertical coordinate; floor 0 data must stay valid.
- Floor changes: spiral stairs (grand naves), ramps (galleries), ladders (stacks), slow dumbwaiter, one-way drop to a "wrong" room, balconies. The Well: tall atrium, see ~2 floors up/down via railings. Streaming: load current floor fully, adjacent floors only what is visible through Well/stairs, unload rest.
- Colliders: keep floors flat, stairs as ramps, keep simple boxes.

## Floor Profile (seeded from world seed + floor number; same for every player)
theme (24 below), rule, layout grammar (nave-heavy, labyrinth, ring corridor around a Well, grid of cells, one enormous room), palette (warm gold, cold teal, sickly green, ash grey, ember red), prop kit, scare profile (tiers and creatures allowed), story thread (which characters write here), ambient sound bed, hazards.
Rules: Silence (sound muffled, sprinting deadly) | Dark (no standing lights, candles only) | Flood (water, reflections, slower) | Clock (chimes mark scare windows) | Mirror (reflections show things not in room) | Burn (embers, heat, hell echoes) | Hush (no letters).
Invest in rules and landmarks first, colours last.

## Themes
Reading Rooms, Grand Nave, Labyrinth Stacks, Whisper Gallery, Map Room, Scriptorium, Flooded Stacks, Burned Archive, Clockwork Floor, Chapel of Pages, Children's Reading Room, Mirror Hall, Floor of Unsent Letters, Floor of Silence, Greenhouse of Roots, Ice Stacks, Observatory, Cellar of Barrels and Ink, Dollmaker's Floor, Floor of Sleepers, Bell Tower, Catalogue Maze, Hushed Floor, Mirror of Floor 0.

## Landmarks
Every 7th floor (7, 14, -7, -14) hand-built set piece; every 13th a Story floor with a major beat; echo rooms (small authored rooms like a child's desk, locked study) about 1 per 8 rooms. Ship ~6 landmarks and 3 story floors, then add one per update.

## Depth feel
Up: warm light, wood, impossible windows, relationships. Down: cold stone, damp, fewer lights, secrets, guilt. Far down: heat, ash, memory of fire. Dread baseline 2 x depth cap 25; rewards rarer deeper.
Spec: report section 8 and Appendix B.
