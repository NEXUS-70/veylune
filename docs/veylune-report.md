<!-- REFERENCE ONLY. Do NOT read this whole file. Skills already hold the numbers you need. grep a section number (e.g. '## 17') if a skill points here. -->
# Veylune: Master Design and Research Report

*A plan to turn Veylune from a moody walking experience into a game people feel, remember and return to. Research first, no code. Prepared December 2026 from a read-through of your project files plus research on how successful horror and exploration games are built.*

## How to read this report

Part A diagnoses where the game is today (section 2) and what the research says (section 3). Part B is the plan: pillars, horror, story, tasks and blessings, floors, letters, realism, optimization, community, and a phased roadmap. Part C goes deeper with detailed specifications for every system (sections 17 to 25). Appendices hold sample letters, floor themes, a task list and sources. If you read only one page, read section 1.

## 1. Executive summary

**The diagnosis.** Veylune already has something rare: a candle-lit, endless library where other players leave real letters and the world remembers what you touch. What it lacks is *reasons*. Nothing asks you to care, nothing answers you back, and the scary parts (fire, devils, shadows) are built from simple shapes and fire on a timer, so they read as effects instead of events. The repetition you noticed has a concrete cause: the lore system picks from a pool of only 12 hand-written letters, so the same words come back every few rooms.

**The fix in one sentence.** Give every minute a purpose (story thread, small task, blessing), make fear rare and earned (a director that paces scares instead of a timer), make floors and letters different by *rules* instead of random re-skins, and spend realism only where the player is actually looking.

**Top 12 priorities, in order**

- **Add sound.** I found no audio code in the project. Sound is the cheapest, biggest fear multiplier in the whole plan.

- **Replace the 12-letter pool with a Letter Engine:** hand-written anchor letters, grammar-generated letters, and player letters.

- **Build the Dread Director** (a pacing system) to replace the two fixed timers for shadows and the hell event.

- **Write the Story Bible:** one central mystery, 8 to 10 recurring characters, and relationship threads (love, friendship, family, betrayal).

- **The Ledger of Hours:** tasks and the Blessing system (protection that softens scares, with limits so tension survives).

- **Crouch and hiding** (sprint and jump already exist), plus stamina and noise.

- **The vertical library:** floors above and below, each with its own “floor DNA”.

- **Landmark floors:** hand-built set pieces every few floors to break procedural sameness.

- **Realistic fire:** layered flames, embers, smoke, heat haze and believable flicker.

- **Devils and horrors redesigned** as partly seen silhouettes with real models and eerie low-frame-rate movement.

- **Optimization pass:** instancing, baked lighting, light and shadow budgets, floor streaming, cache eviction, quality presets.

- **Community safety, accessibility, onboarding and playtesting.**

**What I would not do:** add more jumpscares, add more timed events, or pour in content before the director and the letter engine exist. More content inside a flat system is still flat.

## 2. Where Veylune stands today (audit of your files)

This section describes only what is actually in the code you sent.

**What is already strong**

- **A persistent, shared world.** Letters, rewritable books, lights and drawers are saved to a database and synced live. This is the same idea as the player messages in Dark Souls, and it is your secret weapon: the library feels inhabited.

- **A deterministic infinite grid.** Rooms come from a seed, so every player sees the same place at the same coordinates, and the coordinate navigator already exists.

- **Light as a mechanic.** The hand candle, snuffing out lights, the secret letters for sitting in the dark and for extinguishing a whole room: this is exactly the “your actions matter” design that works in great horror.

- **A sane rendering budget.** Far plane of 48, fog, only a 3x3 block of rooms loaded, pixel ratio capped at 1.35, only two room point lights active at once plus the hand candle, and shared flame geometry and material.

- **Movement basics.** Walk, sprint (Shift) and jump are already coded.

**What is holding it back**

- **Content.** The lore pool has exactly 12 letters, picked by a hash of the room coordinates, so the same text appears all over the world. Five room archetypes share one family of assets.

- **Structure.** The world is a flat grid. Letters have a vertical coordinate in the database, but room generation has no floors, stairs or vertical space. There is no crouch.

- **Goals.** No tasks, no progress, no rewards, no named characters you actually meet. The only guidance is buried in a few letters.

- **Horror.** Shadow and eyes hauntings are capsule shapes and floating spheres on a random timer (first at 18 to 42 seconds, then every 24 to 66 seconds). They vanish when looked at, which is a good idea with thin execution. The hell event is also timed (first at 55 to 150 seconds, then every 95 to 240 seconds) and lasts five seconds: 18 flat flame sprites, five demons built from cylinders and spheres, a red light and a fog tint. Nothing is triggered by what the player does, nothing can ever reach the player, and there is no jumpscare at all.

- **Fire.** The flame is an additive billboard shader. It is convincing for a candle and flat for an inferno: no depth, no smoke, no embers, no heat shimmer.

- **Sound.** None found. Horror leans on audio more than on any other single thing (section 3.3).

- **Performance risks to watch.** No instanced meshes anywhere (every shelf, book and chair is its own object), many shadow-casting meshes, and two caches (room layouts and lore letters) that never forget a room. In an infinite world they grow the longer a person plays. Adding floors would multiply all of this.

- **Housekeeping.** The zip contains a .env file. I did not read it. If anything secret is in it and the zip was shared, rotate those keys. A public Supabase anon key is fine to ship only if row-level security is on and letters are rate-limited and moderated (section 12).

## 3. What the research says

I searched how horror and exploration games are designed and which techniques show up again and again. Sources are listed at the end.

### 3.1 Fear is tension and release, not jumpscares

- Game Developer articles repeat one rule: build tension, then release it, and do it *repeatedly*. A game that only builds (A Machine for Pigs is the example given) lets players get used to it. A game that only shocks feels like a haunted house.

- Developers of Alien: Isolation, Outlast and Amnesia describe stretching tension until the player almost wants the scare to arrive. Fake-outs tell the player they can breathe for a moment. One designer notes that a scare arriving hours after the previous one was the most memorable. Jump scares should be a delicacy, not a staple.

- Silent Hill f’s design talk frames horror as tension in moment-to-moment play, with a deliberate release valve.

- A GDC-derived tip: betray trust. Find the space the player considers safe and break it at the right time.

**Lesson:** replace timers with pacing, keep contact scares rare, and build safe pockets so that violating them hurts.

### 3.2 A hidden director paces the fear (Alien: Isolation)

The alien runs on two systems. A director always knows where the player is and tracks a “menace gauge” that rises with proximity, line of sight and how easily the creature could reach you. When menace peaks, the director sends the alien away. The alien itself has to find you using senses, so it never feels like it cheats. Developers describe aiming for sustained medium dread rather than constant maximum.

**Lesson:** you do not need a monster AI. You need a simple stress meter that decides when the library may scare you and when it must let you breathe.

### 3.3 Sound does half the scaring

- Dead Space attaches “fear emitters” to objects and enemies, so audio builds as you approach, and layered music streams are mixed by how much fear is being emitted.

- Silent Hill’s sound designer, Akira Yamaoka, aimed for unpredictability: cutting everything out during a big scare, and treating silence as a sound.

- In Amnesia, sanity drains in the dark and the audio becomes exaggerated. In The Bunker, a very quiet drone plays while the generator runs, so when the light fails you feel the absence.

- Developers report that total silence at the right moment beats an extra sound effect, and that great horror games lose much of their effect with the sound off.

**Lesson:** without audio, Veylune is leaving its largest fear budget unspent.

### 3.4 Light as a resource turns fear into a mechanic

Amnesia gives you no weapons, only light and darkness. Darkness costs sanity, light makes you visible. Because players think about light constantly, the game needs fewer cheap jumpscares.

**Lesson:** you already have the candle. Make it matter: wax, flicker when you run, danger in the dark, blessing when you light one for someone else.

### 3.5 Story told through things

Dark Souls tells most of its lore through item descriptions, architecture and short lines of dialogue. Hollow Knight follows the same playbook. Gone Home tells a family’s story through objects in an empty house, and BioShock maps ideology onto architecture. One caution from critics: environmental storytelling has been asked to carry too much, and players still need a thread to follow.

**Lesson:** your drawers already hold keys, watches, spectacles, ink and journals. Give each a description and a story, and add a thin visible thread of named characters and correspondences.

### 3.6 Infinite content needs authored meaning

- Procedural generation uses rules and a seed to reproduce the same content, which is what makes your coordinate system work. But Daggerfall, No Man’s Sky and more recently Starfield drew criticism that places feel alike when assembled from a limited set of assets.

- A former Bethesda designer argues infinite content is worth little if it is meaningless, while hand-built spaces carry small quirks that reveal a creator’s hand.

- A procedural-game designer describes adding occasional larger hand-built “molecules” so players sense patterns and intent.

- Graph-based generators produced more varied levels than simple random walks in one university study, but cost more complexity and introduced bugs not present in handcrafted levels.

**Lesson:** generate floors from rules, and hand-build landmarks. Vary the *rules*, not only the colors.

### 3.7 Generated text is a mature craft

Tracery, a grammar-based generator by Kate Compton, is the most widely used text tool in this space. Caves of Qud builds histories with grammar-like structures and feeds Markov chains with public-domain books for graffiti, books and dialogue. Researchers warn that random sampling from a grammar often lacks meaning, so good grammars are authored to express specific meanings.

**Lesson:** grammar letters with tagged fragments and character voices, anchored by human-written letters.

### 3.8 Why players stay, and why they quit

- Self-determination theory: players are motivated by autonomy, competence and relatedness. Players often quit when a game feels unfair (autonomy) rather than merely hard.

- Hades keeps a tight loop (enter room, act, reward, choose next) with fast feedback between choice and reward, while core rules never change and content varies.

- Relatedness in Dark Souls often comes from other players. Your shared letters can be that.

**Lesson:** first reward within minutes, clear choices, consequences that persist, and other people.

### 3.9 Realistic fire and fast browsers

- Realistic fire in three.js uses ray-marched noise flames, embers drifting on curl noise, smoke lit by the fire, and heat haze as refraction. Community demos instance many flames with level of detail to stay fast.

- Web 3D guidance: keep draw calls low (a common target is under 200 on desktop web and well under 100 on mobile), instance repeated objects, avoid point-light shadows (six extra renders each), keep dynamic lights few, bake static lighting, use level of detail, cap pixel ratio, and profile with r3f-perf, stats.js and Spector.js.

**Lesson:** spend realism on the one or two things near the player, and fake the rest.

## 4. Design pillars

- **Light is life.** The candle is the player’s health, courage and hope. Everything scary is about light; everything kind is also about light.

- **Every floor has a reason.** No floor exists only to fill space. Each has a rule, a mood and a story thread.

- **Fear is earned and rare.** Most of the time the player feels dread. Contact scares are the exception that makes the dread believable.

- **You are not alone.** Other people’s letters, the dead characters’ voices, and the sense of being watched.

- **The library remembers.** What you do stays. This is already your best idea; every new system should obey it.

## 5. The horror system

### 5.1 The Dread Director

One small hidden system decides when something scary may happen. It tracks a **dread meter** from 0 to 100 and a **state**: Calm, Unease, Stalk, Peak, Relief.

**What raises dread:** time spent in the dark or with the candle low, sprinting (noise), being far from the last lit sconce, depth (floors below ground), standing near an unsettling object, reading a forbidden or wet-ink book, breaking a rule of the library.

**What lowers dread:** a lit room, sitting in a chair, an active blessing, completing a task, time passing without events, a recent scare.

**What it controls:** which scare tier may fire (5.2), the sound mix (5.6), light flicker intensity, fog density, how many “watchers” exist, and how long the library stays quiet. After a Peak it *must* move to Relief for a minimum time. This is the same idea as Alien: Isolation’s menace gauge, adapted to a library.

### 5.2 The scare ladder

- **Tier 0, ambient (constant):** room tone, creaks, paper rustle, chain rattle, a draft that leans the candle. No visuals.

- **Tier 1, peripheral (common):** something moved at the edge of vision, a door open that was closed, a book fell, a distant footstep that stops when you stop.

- **Tier 2, presence (uncommon):** a figure at the end of an aisle that vanishes when looked at. You already have this; upgrade the models and sound.

- **Tier 3, approach (rare):** silhouettes that creep closer only when unseen (like the figures in your reference image). The player learns to keep looking, which creates play from fear.

- **Tier 4, contact (very rare):** the jumpscare. A figure is suddenly beside you, a hand drops from the ceiling, a face in the page you are reading.

### 5.3 Contact scare rules (starting values to tune)

You said the horror should usually frighten without hitting, but sometimes it should. Here is a concrete rule set:

- Contact scares can only start when the player **walks toward** a watcher or object that has been set up as a trap, never while the player is reading, in a menu or sitting.

- When the player gets within contact range of a Tier 3 or Tier 2 figure, roll once: about 25 to 35 percent chance of a contact scare, otherwise the figure simply vanishes (a fake-out that still raises dread).

- **Pity timer:** if the player has had no Tier 4 scare for about 12 to 15 minutes of active play and dread is high, raise the chance gradually, so the scare is neither guaranteed nor forgotten.

- **Cooldown:** never two contact scares within about 6 to 8 minutes, and never within 60 seconds of a Peak recovery.

- **Depth scaling:** deeper floors raise the base chance a little and add nastier variants.

- **Warnings that are only visible in hindsight:** candle flame leaning, sound cutting out, a drone stopping. Players will say “I should have known”, which is the best reaction.

### 5.4 What makes your reference image work, and how to build it

The image is powerful because of what it *hides*. The key ingredients:

- **Backlit silhouettes.** The figures are black shapes against a pale cold light. The brain fills in faces. You get terror from ambiguity, which is also cheap to render.

- **One hard light source** (the bright round lamp) and a strong rim of cold blue. Everything else falls into black.

- **Wrong geometry.** Limbs hang from the ceiling with nothing attached. Mannequin-like figures stand in a crowd, all slightly turned toward the viewer.

- **A single warm accent** (the red glow at far left) that contrasts with the cold palette.

- **Layering and depth.** Figures overlap at different distances; foreground objects are silhouetted too.

**How to translate it into Veylune:** your own lore already says the shadows under the arches are *the readers who never stepped outside* and that something stands behind the arches. Make them **The Still Readers**: pale, mannequin-like figures standing among the shelves, mostly in silhouette, in rooms with one cold window or lamp. Design three variants: the Standing (crowd, all facing a chair), the Hanging (limbs from the ceiling, reaching down as you pass, tied to the chains already in the library), and the Seated (figures in chairs at desks who turn their heads when you look away).

Use these techniques: emissive-only rim lights on a dark material, a cold white “moon” light for the shaft of illumination, volumetric fog, and models with very little visible detail. Do not copy the reference image’s exact assets or composition; use it as mood direction only.

### 5.5 More scare ideas (catalog)

- **Statues that move when unseen** (the look-away rule; cheap and effective).

- **A room you left rearranged** when you come back (chairs turned toward the door).

- **A chair that is still warm** when you sit.

- **A wet-ink book** that your lore already warns you not to read; reading it spawns a consequence.

- **Letters that continue writing** as you read them.

- **A candle that burns blue** near something that should not be there.

- **Footsteps that match yours** a half second late.

- **A reply to a letter you wrote** minutes ago.

- **Doors that open onto the same room.**

- **Lights extinguishing one by one** in the distance, moving toward you.

- **The thirteenth chime** from a clock that does not exist (already in your lore).

- **Shelves with one gap** where a book is missing, and the missing book is in your hand.

### 5.6 Sound plan

- **Room tone per room type** (nave, gallery, stacks, study). Slow, low, different each time.

- **Surface footsteps** (stone, wood, rug, broken glass), with sprint and crouch variants.

- **Fear emitters:** attach a faint sound to each watcher or trap. It rises as you approach, as in Dead Space. The player learns to read it and then you break the rule on purpose once.

- **A very quiet drone while the candle burns** that stops when it dies, as in The Bunker’s generator.

- **Silence as a weapon:** before a Peak, fade the room tone to nothing for one to three seconds.

- **Spatial audio** through the browser’s Web Audio panner so whispers and chains have direction. Test on headphones and on laptop speakers.

- **Heartbeat and breath** when dread is high and no blessing is active.

- **Tech note:** generate many sounds from small layered samples and synthesized noise to keep the download small. Keep total audio under a few megabytes and load by room type.

## 6. Story Bible: lore, love, friendship and relationships

### 6.1 The central mystery

Build on what your letters already say: Veylune was not built to hold books but to hold hours people refused to let end; the first library burned before the first stone was laid; the shadows are readers who never stepped outside; the Seventh Scribe hid a final ledger; and everything a player changes stays forever.

**Proposed central question:** *Who burned the first library, and why do the readers still stay?*

**Proposed secret answer (revealed slowly):** The first library burned on the night a circle of friends, the Seven Scribes, tried to stop one of their own, M., from leaving. A fire started by accident. Elara, the person M. loved, was saving her unsent letters when the roof fell. The Seventh Scribe wrote the library into being afterward, a place where no goodbye ever has to be final, so the hours of that night became rooms. The readers stay because every one of them is waiting for an answer to a letter. The Keeper enforces the one rule: nothing is erased. The library cannot rest until the unsent letters are delivered. The devils and fire the player glimpses are not demons in the usual sense. They are the shape that guilt and grief take when they are kept in the dark.

This answer gives you a love story, a friendship story, a guilt story and a horror reason in one origin, and it explains every strange rule you already wrote. It is a proposal: if you prefer a different truth, keep the structure (a loss, a mistake, a promise, a price).

### 6.2 The cast (built from your existing letter signatures)

Your letters already contain voices. Make them recurring people, so players meet them again on other floors.

- **Elara.** The missing one. Her silent-seat letter already speaks kindly. She is the library’s voice of comfort and the source of blessings. Twist option: Elara and the Seventh Scribe are the same person.

- **M.** The one who waited by the second desk. Short, formal sentences, love hiding under politeness. His arc is from waiting to letting go.

- **Brother Tomas.** The one who saw horned things in the arches. Faith and fear. He blames himself for the fire. His letters lead toward the burning floors.

- **The Keeper.** Cold and exact, writes archive logs. Ally or jailer? Keep it ambiguous until late.

- **Archivist IV.** Practical and dry. Gives hints about darkness and light. The player’s mentor voice.

- **The Seventh Scribe.** Wrote the final ledger and the forbidden book. Appears rarely and always in the margins.

- **The Margin Writer.** Graffiti philosopher, funny and unsettling. Truth in jokes.

- **N.** Writes to someone who stopped replying. A grief thread told from the plum chair.

- **L.K.** The cataloguer who notices small wrong things (the skull that turned). The nervous friend.

- **A Wanderer.** Saw the eyes between the shelves and learned to stare back. The courage voice.

**New characters for relationship variety**

- **Pell and Odo:** two rival friends who argue in the margins of the same books. Funny, warm, a quarrel and a reconciliation. They give the game laughter so the dark means more.

- **Ines and Wren:** a parent writing to a child who is “in the reading room upstairs”. A gentle, painful thread for the upper floors.

- **The Binder:** locked books and people away “for safekeeping”. A betrayer with a kind voice. Names are placeholders; change them freely.

### 6.3 Relationship threads (correspondences)

A thread is an ordered set of letters and objects scattered across floors. Each piece hints at the next (a coordinate, a book spine, a drawer). The Ledger (section 7) stitches them together.

- **Love:** M. and Elara, about 14 pieces. Longing, a misunderstanding, a promise.

- **Friendship:** Pell and Odo, about 10 pieces. Jokes, a fight, forgiveness.

- **Family:** Ines and Wren, about 9 pieces.

- **Grief:** N., about 8 pieces.

- **Betrayal:** the Binder, about 8 pieces.

- **Faith and guilt:** Brother Tomas, about 8 pieces.

Each thread ends with a player choice (deliver, withhold, forgive, burn) that gives a blessing and changes later letters.

### 6.4 Story acts mapped to depth

- **Act 0, The Threshold (origin hall, first 10 minutes):** learn the candle, read a letter, finish a tiny task, receive the first blessing.

- **Act 1, The Reading Rooms (floors +1 to +12, going up):** warm, human, love and friendship and family. Scares are mild.

- **Act 2, The Stacks Below (floors −1 to −12, going down):** cold, secrets, the Binder, Tomas. The Still Readers appear.

- **Act 3, The Burned Archive (floors −13 and beyond, and a mirror at +13):** fire, devils, the memory of the night. The hell event becomes a story set piece instead of a timer.

- **Act 4, The Thirteenth Hour:** return to the origin hall once enough threads are resolved. The final choice about the ledger.

- **After the story:** the library goes on forever. Endless floors remix the characters, add community letters and rarer landmarks, so there is always something new.

### 6.5 How the story is delivered (no cutscenes)

Letters and books; descriptions of objects in drawers (the Dark Souls trick); marginalia and graffiti; five-second “echo scenes” where silhouettes replay a moment; whispers; name plates; catalogue cards; map fragments. Rule: any discovery can be read or understood in under 20 seconds. Long text is optional and rare.

### 6.6 Writing rules for the whole game

- One voice per character with its own habits (M. is formal, Pell jokes, Tomas quotes scripture, the Keeper writes in numbered entries).

- Concrete objects beat abstract feelings. Your “brass tray drowned in wax” line is the standard to keep.

- Imply the horror; never explain it.

- End most letters with one open question.

- Tag every letter: thread, mood, intensity, floor range, prerequisites. Tags are what make the letter engine (section 9) work.

## 7. Tasks, the Ledger of Hours and Blessings

### 7.1 Goals of the system

Give the player something to do in the first two minutes, a reason to read, a choice about which story to follow, and proof of progress. This follows the research: autonomy, competence and relatedness, and fast feedback between a choice and its reward.

### 7.2 The Ledger of Hours (a diegetic quest log)

A leather ledger in the player’s hand, not a floating checklist. Entries appear as handwritten lines, in the character’s handwriting, when a letter or object gives a task. It has one page per thread, a seal for each blessing, and a bookmark for coordinates. Hints are soft by default; a setting can make them stronger or off.

### 7.3 Task types (ten to start)

- **Deliver:** pick up a letter and place it on the right chair or desk.

- **Return:** put a drawer object (watch, spectacles, key) back at its owner’s desk.

- **Relight:** relight a row of sconces in the right order.

- **Vigil:** sit in the dark in a certain chair (you already have this idea).

- **Reshelve:** match a loose floor book to its shelf using a catalogue card.

- **Answer:** write a reply to a character; their answer arrives later as a generated letter.

- **Listen:** follow a whisper to a hidden room using spatial audio.

- **Reunite:** find two halves of a torn letter on different floors.

- **Witness:** look at a Still Reader without looking away for a few seconds to free it.

- **Carry the flame:** cross a dark floor without letting your candle die.

They reuse mechanics you already built (drawers, chairs, lights, books, letters), which keeps the cost low.

### 7.4 Blessings: your protection idea, designed to last

Your idea is that every completed task gives a blessing that protects the player from jumpscares. It is a strong idea. The risk is that total protection removes the fear, so here is a version that keeps both.

- **What a blessing is:** a **Ward**. When a contact scare would fire, an active ward downgrades it. The figure still appears and the sound still plays, but it cannot touch you: it stops at arm’s length or fades with a sad sound, and the flash and screen shake are removed. The protection is *seen*: a warm flicker around the candle and a soft chime.

- **Charges and fading:** each ward has one to three charges and slowly fades with play time.

- **Tiers:** deeper floors have stronger scares that need higher-tier wards, so protection never outgrows the threat.

- **Only contact is softened.** Tier 2 and Tier 3 scares (section 5.2) still happen. The player stays afraid; they are just safer when it matters.

- **Different wards for different fears.** Elara’s Ward protects while your candle is off. Tomas’s Ward protects against fire and the hell event. The Wanderer’s Ward lets you stare at the eyes. The Archivist’s Ward guards against things from above. Pell and Odo’s Ward turns the scare into a silly sound (a joke ward players will love).

- **Ways to lose a ward:** breaking a chair, snuffing every light in an occupied room, reading a wet-ink book, abandoning a thread. This keeps the library’s rules meaningful.

- **Every blessing is story:** it comes from a character and unlocks a letter written to *you*.

### 7.5 Other rewards

Wax (candle fuel), keys to locked reading rooms, collectible Pages that assemble into books, cosmetic candle holders, a small personal desk on some floor that other players can see, and a signature title on your letters such as “Bearer of Elara’s Ward”. Keep it light; the story is the reward.

### 7.6 The first fifteen minutes

- **0 to 2 minutes:** walk in with the candle, read a first letter, accept a tiny task (return the spectacles).

- **2 to 5 minutes:** a quiet Tier 1 scare, finish the task, receive the first blessing and a letter addressed to you.

- **5 to 10 minutes:** a choice between stairs up and stairs down, each with a different mood; first thread piece.

- **10 to 15 minutes:** the first Tier 2 presence and the first collectible Page.

- **The first contact scare** should wait until at least about 15 minutes, so it lands.

## 8. The vertical library: floors, movement and variety

### 8.1 Floors going up and down

- **Coordinates:** (x, floor, z). The origin hall is floor 0, positive floors go up and negative go down. One floor equals your current wall height of 9.2 units. Extend the coordinate navigator with a floor number; letters already store a vertical coordinate.

- **Ways to change floors:** spiral stairs in grand naves, ramps in galleries, ladders in the stacks, a slow dumbwaiter lift, a broken floor you can drop through (one way, landing in a “wrong” room), and balconies that look down on the room below (you already have balconies).

- **The Well:** some rooms are tall atriums where you can see several floors above and below through railings, like the Library of Babel. Superb for wonder and dread. Render only about two floors of context.

- **Streaming rule:** load the current floor fully, load adjacent floors only for what is visible through the Well or stairs, and unload the rest.

### 8.2 Floor DNA: different by rules, not only by color

Each floor gets a **Floor Profile** from the world seed and floor number, so everyone sees the same floor. A profile has:

- **Theme** from a list of about 20 (Appendix B): Reading Rooms, Map Room, Flooded Stacks, Burned Archive, Clockwork Floor, Chapel of Pages, Children’s Reading Room, Mirror Hall, Floor of Unsent Letters, Floor of Silence, and more.

- **Rule**, a gameplay twist: *Silence* (sound muffled, sprinting is deadly), *Dark* (no electric or standing lights, only candles), *Flood* (water, reflections, slower), *Clock* (chimes mark scare windows), *Mirror* (reflections show things not in the room), *Burn* (embers and heat, hell echoes), *Hush* (no letters here).

- **Layout grammar:** nave-heavy, labyrinth, ring corridor around a Well, grid of cells, one enormous room.

- **Palette and light mood:** warm gold, cold teal, sickly green, ash grey, ember red.

- **Prop kit:** clocks, globes, children’s chairs, ladders, ink fountains, root tangles.

- **Scare profile:** which tiers and creatures appear and how aggressive they are.

- **Story thread:** which characters write here.

- **Ambient sound bed and hazards.**

If you combine 20 themes, 8 rules, 6 layouts, 8 palettes and 12 prop kits, you already have nearly a million combinations. But what players *feel* comes from rules and landmarks, so invest in rules first.

### 8.3 Landmarks: hand-built moments so infinity has memory

- **Every 7th floor** (7, 14, −7, −14 and so on) is a **Landmark floor** with a hand-built set piece, such as the Burned Reading Room with the crowd of Still Readers, the Clock Floor with the thirteen chimes, or the Letter Cathedral where thousands of letters hang from the ceiling.

- **Every 13th floor** is a **Story floor** with a major beat.

- **Echo rooms:** small authored rooms (a child’s desk, a locked study) dropped into generated floors by rule, about one per eight rooms. This is the “molecule” idea from the research.

- **Scope control:** ship with about 6 landmarks and 3 story floors, then add one per update.

### 8.4 How up and down should feel

Up: warm light, wood, shafts of light from impossible windows, relationships and family. Down: cold stone, damp, fewer lights, secrets and guilt. Far down: heat, ash, the memory of the fire. The dread meter’s baseline rises with depth, and so do the rewards (rarer letters, stronger blessings), so players have a reason to go deeper.

### 8.5 Movement

- **Crouch (new):** lowers the camera, halves speed, makes footsteps nearly silent, lets the player hide under desks and behind shelves and pass under low gaps. Shield the candle flame while crouched.

- **Sprint (exists):** add **stamina and noise**. Loud footsteps raise dread and attract watchers. The candle leans back and may gutter (your flame shader already reacts to movement). Show exhaustion through breath sound and camera, not a bar.

- **Jump (exists):** make it matter. Hop onto desks and low shelves to cross barriers. Landing makes noise, so it has a cost.

- **Collisions:** keep each floor flat and stairs as ramps. Your current simple box colliders are good for speed; keep them.

## 9. The Letter Engine: unlimited and never the same

**Why text repeats today:** the lore system chooses from 12 templates using a hash of the room coordinates, so any two rooms with the same hash share a letter, and with only 12 options the repeats arrive quickly.

### 9.1 Four layers

- **Anchors (hand-written).** Story-critical letters, 150 to 300 over time, at fixed places. They carry the plot and the threads.

- **Grammar letters (generated).** About 80 percent of what players find. Assembled from tagged fragments (opening, address, event, object, place, feeling, closing, signature) in each character’s voice. Deterministic by seed, so a place always holds the same letter for everyone (the library remembers), yet the total variety is huge.

- **Contextual letters.** They mention where you are: the floor theme, the room type, a nearby object, whether your candle is lit, a ward you carry. For example, a note addressed to whoever carries a light into a flooded floor.

- **Player letters (already built).** Real people. Add moderation (section 12).

### 9.2 Keeping generated letters good

- Write short, concrete fragments and tag them by mood, thread, voice and floor theme. Combine them under constraints (the mood must match, the object must exist on this floor).

- Use **slots with memory**: a letter picks one named character and keeps their tone, pronouns and details consistent.

- Add a **surprise slot**: one letter in twelve contains a rare odd, funny or eerie line.

- Mix lengths: about 40 percent one-liners, 40 percent short notes, 15 percent a page, 5 percent long.

- **Never the same twice in a session:** keep a per-player list of recently read letters; if a place was already read, show a different margin note on the second reading.

- **Scale check:** 40 openings, 60 bodies and 30 closings per voice already give 72,000 distinct letters per character voice before any contextual slots.

- Read 200 random samples regularly and delete the dull fragments. Procedural text lives or dies on curation.

### 9.3 Use an AI writer offline, not at runtime

The safest and cheapest route is to use an AI model during *development* to draft thousands of fragments in your characters’ voices from the Story Bible, then curate them and ship them as static data. There is no runtime cost, no delay, no model moderation risk and consistent quality. Live generation can be explored later, but it adds cost, latency and safety work.

### 9.4 Letters should look different too

Different paper (parchment, ledger page, torn corner, receipt, telegram, lined child’s paper, burnt edge), ink colors, four to six handwriting fonts, wax seals, stains, and handwriting that gets shakier on deeper floors. Add a map-fragment letter whose coordinates really work with your Coordinate Navigator, and occasionally a whisper that plays when a letter is picked up.

### 9.5 A reason to read

Clues unlock things, reading earns Pages, and occasionally a letter changes the world: a key location, an unlocked door, a changed room. Players read when reading pays.

## 10. Realism: fire, devils and the look of fear

### 10.1 Principle: spend pixels where the eye is

Realism is not a global setting. Make the one or two things near the player detailed, and make everything else cheap and dark. Darkness is your friend: your reference image looks real largely because most of it is black.

### 10.2 Why the fire looks fake today, and the layered fix

**Why it reads as fake:** the flames are flat camera-facing sprites with additive blending, so they have no depth cues; they are all the same shape; there is no smoke, no embers and no heat shimmer; the light is a static red point light with a sine flicker; the whole scene just turns red; and there is no fire sound.

**The layered fix**

- **Hero flames (one to three visible at a time):** a volumetric flame made by marching a few steps through a 3D noise field. Use a temperature ramp (white-hot core, yellow, orange, deep red, dark tips). Let turbulence be slow at the root and faster and stretched near the top, because that is how real fire rises. Render at half resolution and keep the step count low.

- **Background flames:** upgrade the existing billboards with scrolling noise masks and varied heights. Far fires fade to billboards by distance (level of detail).

- **Embers:** a few hundred GPU points drifting on curl noise. They cool from white to orange to red and fall as ash.

- **Smoke:** a small number of large, soft, dark sprites lit by the fire’s color, rising and fading.

- **Heat haze:** a refraction distortion near fire only, in a half-resolution buffer, disabled on Low quality.

- **One fire light, not one per flame:** a single warm point light driven by layered noise, with color shifting toward orange at peaks. It lights shelves and faces. Do not give it real shadows.

- **Things that burn:** an emissive mask that spreads along shelves, a char texture swap, flakes of burning paper. This makes the hell event feel like the library is actually on fire.

- **Fire sound:** layered crackle, low roar when near, random pops. Sound sells fire as much as visuals do.

### 10.3 Devils and horrors that feel real

- **Silhouette first.** The scariest version is almost never lit. Show them in the shadow cast by fire, behind flames, in doorways. Emissive eyes only. This follows your reference image and is cheap.

- **Real models.** Replace the cylinder-and-sphere demons with sculpted models: about 1,500 to 3,000 triangles for close-ups and 300 to 600 for distance, compressed GLB files, one shared skeleton and three or four animation clips. Detail comes from lighting and proportions, not polygon count.

- **Wrong proportions.** Too-long limbs, small heads, joints that bend slightly the wrong way, no face or a face that does not match.

- **Stop-motion movement.** Animate at 8 to 12 frames per second, pose to pose. It looks unnatural and unsettling, and it also costs less to update.

- **Five creature families**, each tied to the lore:

- **The Still Readers:** pale mannequin-like silhouettes among the shelves (the reference image).

- **The Hangers:** limbs and bodies hanging from the ceiling chains.

- **The Watchers:** the eyes between the shelves (already built; add blinking out of sync and a sound).

- **The Horned Ones:** the devils of the Burned Archive, seen only against fire.

- **The Ink-things:** liquid shapes crawling out of wet-ink books.

- **Each follows a rule** the player can learn (look-away, never stare, keep the candle lit), so the horror becomes a game of understanding.

### 10.4 Materials, light and atmosphere

- **Textures:** your textures appear to be generated in code, which is excellent for download size. For realism, add real or hand-painted normal and roughness maps for the surfaces near the player (wood, leather, paper, stone), compressed as KTX2.

- **Baked light and ambient occlusion** for the static architecture. Use dynamic lights only for the candle and for fire.

- **Light shafts:** cheap cone meshes with noise or a radial blur pass from one window or lamp, like the lamp in your reference image, plus a few hundred dust motes around the candle.

- **Decals:** dust, stains, cracks, wax drips, scorch marks. They make rooms look lived in at almost no cost.

- **Wet floors** on flooded floors using a cube-map reflection probe, not real-time reflection.

- **Post-processing:** keep your bloom (a threshold near 0.95 is good). Add a faint chromatic aberration and film grain that grow with dread, and a color-grading look per floor theme.

- **Camera and hand:** keep the head bob, add slow breathing and hand sway, and let the candle cast a soft pool of light that clearly changes the world around it.

### 10.5 A simple realism budget

- **Within about 3 meters:** full detail, normal maps, the hero flame, dust, decals.

- **3 to 15 meters:** simple materials, baked light, billboard flames, silhouettes.

- **Beyond 15 meters:** fog and darkness. Your fog already hides the far plane; use it as a feature.

## 11. Optimization plan

### 11.1 Targets

- **Desktop:** 60 frames per second, under about 200 draw calls, under about 1 million visible triangles.

- **Weaker laptops and phones:** 30 or more frames per second, under about 100 draw calls, pixel ratio 1.

- **Load:** a playable first screen under roughly 8 MB, with everything else streamed.

### 11.2 What is already good

A fog-limited far plane, only a 3x3 block of rooms, capped pixel ratio, two room lights, one shared flame material, no multisampling in post-processing, and cheap box colliders.

### 11.3 Work to do, ordered by payoff

- **Instancing and merging.** Today no mesh is instanced, so every shelf, book, chair and desk costs separate work. Use one instanced mesh per object type per room and merge static room geometry. This is the single biggest win, and it matters more with every floor you add.

- **A light budget.** At most four dynamic lights at once (candle, room light, fire light, one effect). Everything else is emissive or baked. Never use point-light shadows, because each one renders the scene six more times.

- **Culling by room.** Do not draw rooms behind walls or on floors you cannot see.

- **Level of detail** for models, flames and particles.

- **Cache discipline.** Cap the room-layout and lore caches (least recently used) so they do not grow forever. Dispose geometries and materials when rooms unload. Pool hauntings, scare entities and particles.

- **Compression:** KTX2 textures, Draco-compressed models, texture atlases, and few unique materials.

- **Quality presets and adaptive resolution.** Low, Medium, High, plus automatic scaling that lowers pixel ratio when the frame rate dips.

- **Per-frame hygiene.** No allocations inside frame loops, and run the director and scare logic about ten times per second, not sixty.

- **Web workers** for room and letter generation, so exploring never stutters.

- **Network:** batch database queries, cap visible letters per room, fade distant letters, debounce live updates.

- **Audio:** limit simultaneous voices (about 16), use compressed files, load sound sets by floor theme.

- **Measure every milestone** with r3f-perf, the browser performance tab and Spector.js. A feature does not ship if it breaks the target on a mid-range laptop.

## 12. Community layer, safety and persistence

**Already built:** player letters, rewritable books, lights and drawers shared through a database.

**Ideas to add**

- **Replies:** answer a letter and leave the answer next to it.

- **Gift candle:** leave a lit candle for the next visitor. It gives a tiny blessing and a good feeling.

- **Echoes:** faint, anonymous traces that someone passed here (a footstep sound, a chair slightly moved).

- **Time-capsule letters:** they appear only after a date (your database already has an expiry field).

**Moderation and safety (essential before launch)**

- Word filters, length caps, no links, rate limits per account and per device, a report button, automatic hiding after several reports, and an admin review tool.

- **Protect the story:** anchor letters and key objects should be immutable. Rewritten books keep a version history so vandalism can be reverted.

- **Database security:** turn on row-level security so players can only write what the game allows. A public key is only safe with those rules in place.

- **Privacy:** anonymous identities by default, no personal data in signatures, and a clear note about what is stored.

## 13. Onboarding, interface and accessibility

- **Keep the title screen** (a live 3D backdrop with a single prompt). It is already good.

- **Teach through the world.** The first letter shows the controls in the character’s voice; prompts appear once and fade.

- **Accessibility options:** a scare intensity setting (Off, Gentle, Full); a photosensitivity mode that removes the rapid fog and light flicker in the hell event; subtitles for whispers; a mono audio option; remappable keys; reduced head bob; and a content note on the start screen.

- **Settings:** volume sliders, quality, field of view, mouse sensitivity.

- **Platform decision:** the game uses pointer lock, so it is desktop-first. If you want phones, plan virtual joysticks and a Low preset from the start.

- **Progress:** an anonymous account that saves the Ledger, wards and unlocked letters on the server.

## 14. Roadmap

Effort labels are relative (S small, M medium, L large). Do the phases in this order; each ends with a test the game must pass.

**Phase 1: Feel (S to M).** Audio system, crouch, stamina and noise, Dread Director v1 replacing the two timers, scare Tiers 0 to 2, accessibility toggles. *Done when* a ten-minute playtest makes someone say they were scared and nobody looks bored.

**Phase 2: Meaning (M).** Final Story Bible, Letter Engine v1 (about 60 anchors and three character voices), the Ledger, six task types, three wards, and the scripted first fifteen minutes. *Done when* playtesters can tell you who M. is and want to find the next letter.

**Phase 3: Height (L).** Floors from −12 to +12, stairs and the Well, Floor DNA with eight themes and four rules, three landmarks, floor streaming, and the performance gate. *Done when* no two floors in a twenty-floor walk feel alike and the frame-rate target holds.

**Phase 4: Reality (M to L).** Fire v2, Still Readers and devil models, materials and baked light, the hell event rebuilt as a story set piece, and Tier 3 and 4 scares. *Done when* people look at a screenshot of the fire and believe it.

**Phase 5: Community and polish (M).** Moderation, replies, tuning from 10 to 20 playtests, a launch page, optional analytics, and bug fixing.

**Ongoing:** a monthly content drop (new floors, a landmark, a thread piece).

**Why this order:** audio and the director make what you already have scarier within days. Story and letters give the reason to stay. Floors then multiply a game that is already good. Realism comes after the systems it will decorate.

## 15. Risks and how to avoid them

- **Scope creep (the biggest).** Build a vertical slice of floors −3 to +3 first, with one thread complete. Keep a cut list.

- **Protection removing fear.** Keep wards limited, fading and contact-only.

- **Procedural sameness.** Vary rules and add landmarks, not only colors.

- **Weak generated text.** Curate fragments and read samples every month.

- **Performance regressions** as floors multiply. Enforce the gate every milestone.

- **Abuse in player letters.** Ship moderation before inviting the public.

- **Asset and copyright risk.** Use original or properly licensed models, sounds and music. Treat your reference image as mood only; do not copy another game’s characters or scenes.

- **Scare fatigue and accessibility.** Rare scares, intensity settings, no seizure-inducing flicker.

- **Burnout.** Ship in slices, celebrate each one.

## 16. How to know it is working

- Watch five to eight people who have never seen the game. Stay silent and write down where they pause, laugh, flinch or quit.

- **Numbers to track:** time to first letter read, time to first blessing, share of players who finish the first task, average session length, return rate the next day, letters read per session, and frame rate on weak laptops.

- **Questions to ask afterward:** Which character do you remember? What did you want to do next? When were you most afraid? When were you bored?

## Decisions I need from you

- **Tone and age rating:** how dark can it go? (Gothic and eerie, or genuinely disturbing?)

- **Story:** do you like the proposed secret about the fire, M. and Elara, or do you want a different truth?

- **Platform:** desktop only, or phones too?

- **Art direction:** realistic, or stylized and painterly like your reference image?

- **Business model:** free, paid, or something else? It changes how much moderation and polish you need.

- **Team and time:** how many hours a week can you give it? This decides how big the first slice should be.

## Part C: Detailed Specifications

Sections 17 to 25 turn each idea above into a build-ready spec: exact states, numbers, data fields, content quotas, file-by-file notes for your current code, and a production plan. Numbers are starting values to tune in playtests, not laws.

## 17. The Dread Director: full specification

The director is a small state machine that runs about ten times per second, reads a handful of signals, and decides what the library is allowed to do next. It replaces the two fixed timers in your Hauntings and HellEvent files.

### 17.1 Signals that move the dread meter (0 to 100)

| Signal | How it is measured | Effect |
| --- | --- | --- |
| Darkness | Candle off or flame under 30 percent | +1.2 per second |
| Dark room | Every light in the room extinguished | +0.8 per second, stacks with darkness |
| Low wax | Candle fuel under 20 percent | +0.5 per second |
| Noise | Sprinting or landing from a jump | +2.0 per second while sprinting, +4 per hard landing |
| Far from light | Nearest lit light more than 12 m away | +0.6 per second |
| Marked object near | A watcher, Still Reader or wet-ink book within 6 m | +3 per second; +6 within 3 m with line of sight |
| Rule broken | Chair broken, room fully snuffed while occupied, forbidden book opened | +15 once |
| Eerie letter read | Letter tagged eerie | +8 once |
| Depth floor | Floors below 0 | Minimum dread of 2 x depth, capped at 25 |

| Reducer | How it is measured | Effect |
| --- | --- | --- |
| Lit room | At least one light on in the room | −1.5 per second |
| Seated | Sitting in a chair | −3 per second |
| Active ward | Any ward with charges | −1 per second per ward, capped at −3 |
| Task done | Task completed | −25 once |
| Quiet time | 90 seconds without any event | −0.5 per second |
| Relief state | Always after a Peak | −4 per second |

### 17.2 States and transitions

| State | Dread range | Minimum time | What the library may do | Leaves when |
| --- | --- | --- | --- | --- |
| Calm | 0 to 25 | 40 s | Tier 0 only (room tone, creaks, drafts) | Dread passes 25 |
| Unease | 25 to 50 | 30 s | Tier 0 and 1; one Tier 1 event every 25 to 50 s | Dread passes 50 or falls below 25 |
| Stalk | 50 to 75 | 45 s | Tiers 0 to 3; one watcher active; Tier 3 only above dread 60 and not in the last 4 minutes | Dread passes 75, or falls below 50 |
| Peak | 75 or more, or a set piece | 6 to 20 s | One big event: a Tier 3 climax, a Tier 4 roll or the hell event | Event ends (always goes to Relief) |
| Relief | Falling fast | 45 to 90 s | Tier 0 only, warm cues, a soft letter or a chime | Dread under 25 and minimum time passed |

Two rules matter most. A Peak always goes to Relief, never straight to another Peak. Calm can only jump to Peak through a scripted set piece or a broken rule.

### 17.3 The scare budget

The director keeps a pool of scare tokens so events never stack. Tokens refill slowly (none in Calm, 1 per 40 s in Unease, 1 per 25 s in Stalk) and the pool holds at most 12.

| Event | Token cost | Minimum gap between two of the same tier |
| --- | --- | --- |
| Tier 1 peripheral | 1 | 20 s |
| Tier 2 presence | 3 | 90 s |
| Tier 3 approach | 6 | 4 min |
| Tier 4 contact | 10 | 6 to 8 min |
| Hell event | 12 | 8 min (and not before minute 12 of a session) |

### 17.4 Choosing what to spawn

- Filter by the floor’s scare profile (section 21) so the Flooded Stacks never spawns a ceiling Hanger.

- Spawn out of view, 8 to 14 m away, 40 to 70 degrees off the player’s facing (your current spawn geometry is good; keep it), and never through a wall: test the line against room colliders.

- Never spawn within 4 seconds of the player entering a room, or in a room the player just left.

- Prefer places the player has their back to, and routes they must walk anyway.

- Weight by what has not appeared recently, so the player does not see the same thing three times in a row.

### 17.5 Fake-outs and breathers

One Tier 2 event in five is a fake-out: the sound builds, the candle leans, and nothing appears. Teach the breather (a soft wood creak and the room tone returning) so players relax, then break that expectation once in a while. This is the “betray the safe space” rule from the research.

### 17.6 Tuning knobs

| Knob | Default | Range | Notes |
| --- | --- | --- | --- |
| Dread gain multiplier | 1.0 | 0.5 to 1.5 | Gentle mode uses 0.6 |
| Cooldown multiplier | 1.0 | 0.7 to 2.0 | Raise for slower pacing |
| Contact scare chance | 30 percent | 0 to 50 percent | Gentle mode: 0 |
| Peak length | 12 s | 6 to 20 s | Hell event uses the longest |
| Depth baseline slope | 2 per floor | 1 to 3 | Cap 25 |
| Tier 1 spawn distance | 8 to 14 m | 6 to 18 m | Matches current haunting distance |

### 17.7 Testing the pacing

- Build a debug overlay: dread meter, state, tokens, cooldown timers and the last ten events.

- Add a way to force any state, so designers can test a Peak without waiting.

- Log each session as a timeline. A healthy 15-minute session has roughly 6 to 10 Tier 1 events, 2 to 4 Tier 2, 0 to 1 Tier 3 and 0 to 1 Tier 4, and its dread graph looks like a sawtooth with slowly rising peaks.

- If dread sits high for more than three minutes, the game is exhausting; if it stays under 25 for more than four, it is boring. Adjust gains until neither happens.

### 17.8 How it plugs into your current code

- **Hauntings:** keep the look-away behavior (vanish after about 0.28 s of direct view, within 5.5 m, or after 14 s), but let the director schedule spawns instead of the built-in random timer.

- **Hell event:** remove the 55 to 150 s first trigger and the 95 to 240 s repeat; the director fires it at a Peak or after a rule break.

- **Shared state:** add dread, state, tokens and ward counts to the existing store, so sound, light flicker and fog can read them.

## 18. Wards and contact scares: exact rules

### 18.1 What happens when a contact scare is about to fire

- The director grants Tier 4 permission: at least 10 tokens, cooldown finished, state is Stalk or Peak.

- The player is walking toward the trap, within about 1.8 m of it, and is not reading, in a menu or seated.

- The game rolls the contact chance (30 percent base, plus the pity bonus, plus a small depth bonus).

- **Roll fails:** a fake-out. The figure vanishes, dread rises by 10, and contact scares are blocked for 2 minutes.

- **Roll succeeds:** look for a ward that matches the scare’s fear type.

- **Ward tier equal or higher than the scare:** softened contact, one charge used.

- **Ward tier lower:** half-strength contact (sound and flash reduced), one charge used, the ward cracks.

- **No ward:** full contact. Either way, the director then moves to Relief.

### 18.2 Ward types

| Ward | Given by | Protects against | Special effect | Charges | Lost by |
| --- | --- | --- | --- | --- | --- |
| Elara’s Ward | Elara | Contact while your candle is off | Still Readers keep their distance while you sit in the dark | 2 | Breaking a chair |
| Tomas’s Ward | Brother Tomas | Fire and the hell event | Devils stay at the edge of a calm pale glow around you | 1 | Opening a wet-ink book |
| Wanderer’s Ward | A Wanderer | Watchers (the eyes) | Staring makes the eyes blink out | 3 | Running past a watcher |
| Archivist’s Ward | Archivist IV | Hangers from the ceiling | Chains above you go still | 2 | Snuffing a whole occupied room |
| Keeper’s Seal | The Keeper | Any single scare | Cancels one scare completely; rare | 1 | None; it simply expires |
| Pell and Odo’s Ward | Pell and Odo | Any contact | The scare turns comic (a silly sound, the figure waves) | 1 | Cosmetic; always works |
| Binder’s Ward | The Binder | Any contact | A trap: it protects now, but a locked door appears behind you later | 1 | Revealed in the Binder thread |

The Binder’s Ward is a deliberate moral twist: protection that costs something, so blessings are not always good.

### 18.3 Tiers

- **Ward tier** (1 to 3) comes from task difficulty. Easy tasks give tier 1, multi-step tasks tier 2, thread endings tier 3.

- **Scare strength** comes from depth: floors 0 to 6 are strength 1, floors 7 to 13 are strength 2, deeper floors are strength 3.

- A tier 1 ward fully softens only shallow scares, so the player must keep earning stronger wards to go deeper.

### 18.4 What the player sees and hears when a ward works

- A gold ring flares around the candle and the figure stops about 1.5 m away, then fades slowly.

- A soft chime plays and the drone drops for a second. No shake, no flash.

- No text message. The ward’s seal in the Ledger gets a small crack mark the next time it is opened.

### 18.5 Earning, showing and refreshing wards

| Task difficulty | Ward tier | Charges |
| --- | --- | --- |
| Quick (deliver, return) | 1 | 1 |
| Medium (relight, reshelve, listen) | 1 | 2 |
| Long (reunite, witness, carry the flame) | 2 | 2 |
| Thread ending | 3 | 3 |

- **Display:** a faint glyph circles the candle flame for each ward, plus a quiet hum. No health-bar style icons.

- **Warmth:** each ward has a warmth timer that runs down only during active play (never in menus or while paused). At zero the ward goes dormant.

- **Refreshing:** relight three sconces near the character who gave it. This creates a small recurring loop and a reason to revisit people.

### 18.6 Edge cases and anti-exploit rules

- **No farming.** Each task pays a ward once. Repeating a finished task gives Pages instead.

- **Cap:** three active wards at once, and only one protects per contact scare.

- **Chairs are safe pockets** with a lit candle, with one exception: on floors below −7, after a player has used at least ten chairs safely, one chair in about forty is a betrayal chair. It only triggers if the player has no ward.

- **Multiplayer:** wards are personal. A gift candle from another player gives warmth to a ward you already hold, not a new ward.

- **Accessibility:** Gentle mode replaces contact scares with Tier 3 approaches. Off mode removes Tier 3 and above.

- **Teaching:** the first ward earned pulses once in the candle light. No pop-up.

### 18.6b Balance targets

- During the first two hours a player should have a ward available about 50 to 60 percent of the time.

- Below floor −10 that should drop to about 30 percent, so deep floors feel risky.

- In playtests, 30 to 50 percent of contact scares should end up softened. Much higher means wards are too easy to get; much lower means players will feel cheated.

### 18.7 Why this beats permanent immunity

A permanent shield would end the fear the moment it is earned. Wards that fade, have tiers, can be lost and sometimes lie keep the player making decisions: whether to take the safe route, whether to break a rule, whether to trust a gift.

## Appendix A: Sample letters (original, to show voice)

- **M. (love):** “Elara, the second desk still has your ink ring on the wood. I have not let anyone wipe it. If you pass this way, you need not speak. Leave the pen turned toward the door and I will know.”

- **Pell to Odo (friendship):** “Odo, I have reshelved your definitive guide to the fourth nave under Fiction, where it belongs. I will be at the chairs by the broken lamp, accepting apologies in the form of biscuits.”

- **Ines to Wren (family):** “Wren, I left your red scarf on the chair by the stairs, because it is warmer there than here. Come down when the clock stops being rude. I will not ask where you have been.”

- **Archivist IV (hint):** “To the bearer of a light: the lamp on this floor is lying. It burns, but it gives no warmth. Count the sconces. If there are seven, trust none of them.”

- **The Keeper (log):** “Entry 311. A reader was found again in the Eastern Stacks. Retrieved: one pair of spectacles, one name. The name was returned to its drawer. Nothing is removed. Nothing is erased.”

- **A Wanderer (courage):** “If something stands at the end of the aisle, do not run. It wants the running. Stand. Count to nine. It tires before you do.”

- **The Margin Writer (humor and truth):** “Whoever reads this: the book is watching you, not the other way around. Wave.”

- **Brother Tomas (guilt):** “I told them the candle fell. It was not the candle. Forgive the next flame you light. It did not choose its work.”

- **N. (grief):** “Another week in the plum chair. I told the dark about your laugh. It listened better than most people did.”

**How one grammar template could build letters.** Pick a voice, then fill slots from tagged lists: opening (Before the light changes, / If you are reading this, / Quickly now,) + event (I hid {object} under the {place}. / I saw {figure} standing by the {place}.) + feeling (I am not afraid, only late. / It knew my name.) + closing (Leave it as you found it. / Tell no one but the dark.). Three possible results: “If you are reading this, I hid the brass key under the globe. It knew my name. Tell no one but the dark.”; “Quickly now, I saw a tall reader standing by the east stairs. I am not afraid, only late. Leave it as you found it.”; “Before the light changes, I hid a red scarf under the clock. I am not afraid, only late. Tell no one but the dark.”

## Appendix B: Floor themes (a starting list of 24)

- Reading Rooms (warm, human, desks and lamps)

- Grand Nave (cathedral scale, balconies)

- Labyrinth Stacks (tight, easy to get lost)

- Whisper Gallery (long, echoing)

- Map Room (globes, charts, coordinates that work)

- Scriptorium (ink, quills, unfinished pages)

- Flooded Stacks (water, reflections, slow movement)

- Burned Archive (ash, embers, the memory of the fire)

- Clockwork Floor (chimes mark scare windows)

- Chapel of Pages (altars made of books)

- Children’s Reading Room (small chairs, quiet, gentle then wrong)

- Mirror Hall (reflections that disagree)

- Floor of Unsent Letters (envelopes everywhere)

- Floor of Silence (no sound; sprinting is dangerous)

- Greenhouse of Roots (roots through shelves, damp light)

- Ice Stacks (frost, breath visible, slippery)

- Observatory (impossible windows, star charts)

- Cellar of Barrels and Ink

- Dollmaker’s Floor (mannequins, the reference image)

- Floor of Sleepers (figures in chairs; do not wake them)

- Bell Tower (vertical, chains, wind)

- Catalogue Maze (cards, drawers, numbers)

- Hushed Floor (no letters at all)

- The Mirror of Floor 0 (the origin hall, subtly wrong)

## Appendix C: Sources

Game design and horror:

- Game Developer, Creating Horror through Level Design: https://gamedeveloper.com/design/creating-horror-through-level-design-tension-jump-scares-and-chase-sequences

- Game Developer, The Balancing Act of Tension in Horror Game Design: https://www.gamedeveloper.com/design/the-balancing-act-of-tension-in-horror-game-design

- Game Developer, The Time and Place for Jump Scares: https://gamedeveloper.com/design/the-time-and-place-for-jump-scares-according-to-horror-devs

- PC Gamer, What horror game creators think about jump scares: https://www.pcgamer.com/uk/what-horror-game-creators-think-about-jump-scares

- Game Developer, The Key to Designing an Effectively Tense Survival Horror Experience: https://gamedeveloper.com/design/the-key-to-designing-an-effectively-tense-survival-horror-experience

- Game Developer, 10 Horror Game Design Tips: https://gamedeveloper.com/design/10-horror-game-design-tips

- Game Developer, Why Horror Is the Hardest Game Genre: https://www.gamedeveloper.com/design/why-horror-is-the-hardest-game-genre

- PlayStation Blog, How Silent Hill f developers crafted tense melee-only combat: https://blog.playstation.com/?p=416547

- GameDev.net, Defining Horror as Tension (Silent Hill f GDC talk): https://gamedev.net/news/4735-defining-horror-as-tension-silent-hill-f/

AI director and sound:

- Game Developer, The Perfect Organism: The AI of Alien: Isolation: https://www.gamedeveloper.com/design/the-perfect-organism-the-ai-of-alien-isolation

- Game Developer, Revisiting the AI of Alien: Isolation: https://www.gamedeveloper.com/design/revisiting-the-ai-of-alien-isolation

- Destructoid, Five horror games that use sound effectively: https://www.destructoid.com/w-whats-that-noise-five-horror-games-that-use-sound-effectively/

- Epic Games Store, Why horror games are so scary: https://store.epicgames.com/news/why-horror-games-are-so-scary

- Splice, How to make horror game music and sound effects: https://splice.com/blog/?p=13057

- Amnesia analysis (University of Bayreuth): https://dispositiv.uni-bayreuth.de/pls-be-empty-pls-be-emptyoh-my-god-its-not-empty

Story and procedural content:

- Game Developer, What You Give Is What You Get: Environmental Storytelling: https://gamedeveloper.com/design/what-you-give-is-what-you-get-environmental-storytelling-in-games

- Giant Bomb, Haunted: The Influence of Environmental Storytelling: https://www.giantbomb.com/profile/gamer_152/blog/haunted-the-influence-of-environmental-storytellin/269203/

- Superjump, By Design: Procedural Generation: https://superjumpmagazine.com/by-design-procedural-generation

- Is random generation worth it?: https://fredzed.substack.com/p/is-random-generation-worth-it

- Game Developer, Procedural Generation: By Molecule or Mythology: https://gamedeveloper.com/design/procedural-generation-by-molecule-or-mythology

- Chalmers University thesis on procedural content generation: https://odr.chalmers.se/server/api/core/bitstreams/0b8590d2-e8d8-425d-891d-9389b666a5aa/content

- Caves of Qud wiki, Markov chain: https://wiki.cavesofqud.com/wiki/Markov_chain

- AAAI workshop paper on grammar-based text generation (Expressionist): https://cdn.aaai.org/ojs/13001/13001-52-16518-1-2-20201228.pdf

Player motivation:

- The UX of Hades: https://medium.com/@isaperucho/the-ux-of-hades-e60cfe489265

- Game Developer, Why Do We Really Play?: https://gamedeveloper.com/design/why-do-we-really-play-

- Game Developer, FFIX, Dark Souls and Self-Determination Theory: https://gamedeveloper.com/design/ffix---extending-characters-into-mechanics

Performance and fire (community and vendor guidance, of mixed depth):

- Codrops, Building Efficient Three.js Scenes: https://tympanus.net/codrops/2025/02/11/building-efficient-three-js-scenes-optimize-performance-while-maintaining-quality/

- PlayCanvas, General optimization guidelines: https://developer.playcanvas.com/user-manual/optimization/guidelines

- THREE.Fire (volumetric fire for three.js): https://github.com/pclod/three.fire

- Layered fire and smoke effect notes: https://www.ui-skills.com/skills/mengto/fire-smoke-skill-vfx
