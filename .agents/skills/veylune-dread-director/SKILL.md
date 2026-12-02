---
name: veylune-dread-director
description: Use for any step about scares, hauntings, the hell event, dread meter, scare tiers, contact scares, pacing, or replacing timers. Holds exact numbers for the Dread Director.
---

# Dread Director (replaces the fixed haunting and hell timers)
Small state machine, ticks ~10 Hz, reads signals, decides what the library may do. State lives in the shared store: dread (0-100), state, tokens, cooldowns, wards.

## Signals (per second unless noted)
Raise: candle off or flame <30% +1.2 | every room light out +0.8 | wax <20% +0.5 | sprinting +2.0 | hard landing +4 once | nearest lit light >12 m +0.6 | marked object within 6 m +3 (+6 within 3 m with line of sight) | rule broken (chair broken, occupied room fully snuffed, forbidden book) +15 once | eerie letter read +8 once | depth: floor below 0 sets minimum dread 2 x depth, cap 25.
Lower: lit room -1.5 | seated -3 | active ward -1 each, cap -3 | task done -25 once | 90 s without events -0.5 | Relief -4.

## States
Calm 0-25 (min 40 s): Tier 0 only. Unease 25-50 (min 30 s): Tier 0-1, one Tier 1 every 25-50 s. Stalk 50-75 (min 45 s): Tier 0-3, one watcher active, Tier 3 only if dread >60 and none in last 4 min. Peak (>=75 or set piece, 6-20 s): one big event. Relief (45-90 s): Tier 0 only, warm cues. Rules: Peak ALWAYS goes to Relief; Calm reaches Peak only via scripted set piece or broken rule.

## Scare tokens (max 12; refill none in Calm, 1/40 s Unease, 1/25 s Stalk)
Tier1 cost 1, gap 20 s | Tier2 cost 3, gap 90 s | Tier3 cost 6, gap 4 min | Tier4 contact cost 10, gap 6-8 min | Hell event cost 12, gap 8 min, never before minute 12.

## Scare ladder
T0 ambient (sound only) | T1 peripheral (movement at edge, open door, falling book, footsteps that stop when you stop) | T2 presence (figure at aisle end, vanishes when looked at) | T3 approach (creeps only while unseen) | T4 contact (jumpscare).

## Spawn rules
Filter by the floor's scare profile. Spawn out of view 8-14 m away, 40-70 degrees off facing, never through walls (test colliders). Not within 4 s of entering a room or in a room just left. Prefer behind the player and on routes they must walk. Weight toward what has not appeared recently.
Fake-out: 1 in 5 Tier 2 builds sound and leans the candle but shows nothing. Breather cue: soft wood creak, tone returns.

## Contact rules (Tier 4)
Allowed only if tokens >=10, cooldown over, state Stalk/Peak, player walking toward the trap within ~1.8 m, not reading/menu/seated. Roll 30% (+pity: after 12-15 min of active play without T4 and dread high, rise gradually; +small depth bonus). Fail = fake-out, dread +10, contact blocked 2 min. Success = call `resolveContact(scare)` from the wards module. Never two within 6-8 min, never within 60 s of Peak recovery.

## Knobs
dread gain 1.0 (Gentle 0.6) | cooldown mult 1.0 | contact chance 30% (Gentle 0) | Peak length 12 s | depth slope 2/floor cap 25.

## Debug overlay (F3)
dread, state, tokens, cooldown timers, last 10 events, buttons to force a state. Log sessions as a timeline. Healthy 15 min: 6-10 T1, 2-4 T2, 0-1 T3, 0-1 T4. Dread high >3 min = exhausting; <25 for >4 min = boring.

## Plug-in notes
Keep the existing look-away behaviour (vanish after ~0.28 s direct view, within 5.5 m, or after 14 s). Remove the first/repeat timers of hauntings and the hell event.
Full spec: docs/veylune-report.md section 17 (grep, do not read whole).
