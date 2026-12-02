---
name: veylune-audio
description: Use for any step about sound, music, room tone, footsteps, drone, spatial audio, heartbeat, fire sound, whispers, or volume settings.
---

# Audio (the project has none; this is the biggest fear multiplier)
- Web Audio API only. Create the AudioContext on the first user gesture (the click that starts pointer lock). Buses: master, sfx, ambience (and a separate whisper/subtitle channel).
- Voice cap 16. Synthesize from filtered noise, oscillators and short layered samples; total shipped audio a few MB, load sets by room type or floor theme.
- Spatial: PannerNode (HRTF) for whispers, chains, watchers. Test with headphones and laptop speakers.
- Room tone per room type (nave, gallery, stacks, study): slow, low, different each time; cross-fade.
- Footsteps per surface (stone, wood, rug, broken glass) with walk, sprint, crouch variants; crouch nearly silent.
- Candle: very quiet drone while lit; it STOPS when the candle dies (absence is the scare).
- Fear emitters: attach a faint rising sound to each watcher/trap (Dead Space style); player learns it; break the rule on purpose once.
- Silence is a weapon: before a Peak, fade room tone to nothing for 1-3 s.
- Heartbeat and breath when dread is high and no ward active; breath when stamina is low.
- Fire (later): layered crackle, low roar by distance, random pops.
- Music/ambience mix follows dread state from the director.
- Settings: master, sfx, ambience sliders, mono option, subtitles for whispers.
Full spec: report sections 5.6 and 11 (grep).
