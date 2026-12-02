---
name: veylune-movement
description: Use for crouch, sprint, stamina, jump, noise, hiding, collisions, camera height.
---

# Movement
- Existing: walk, sprint (Shift), jump. Keep simple box colliders and flat floors; stairs are ramps.
- Crouch (new key): lower camera about 40%, half speed, footsteps nearly silent (noise x0.1), candle flame shielded (less flicker), can pass under low gaps and hide under desks / behind shelves. Standing up under a low gap is blocked.
- Sprint: add stamina and noise. Noise value goes to the store (director reads it: +2.0 dread/s while sprinting). Candle leans back and may gutter. Exhaustion shown by breath audio and camera, NOT a bar.
- Jump: can hop onto desks and low shelves to cross barriers. Landing makes noise (hard landing +4 dread once).
- Never break: pointer lock, existing colliders, coordinate navigator.
Spec: report section 8.5.
