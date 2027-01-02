# Voidmarch — Game Design Document

> A drop-in/drop-out, persistent-world, co-op twin-stick space shooter for a group of friends (1–16 players), playable in the browser with no install.
>
> *About the name: a "march" is an old word for a borderland, literally a frontier. Voidmarch is the frontier of the void, pushed outward together.*

## 1. Vision

**The main idea: conquering sectors together, over a weekend of drop-in play** (#90). The server runs all weekend on the side. Friends drop in, clear sectors of the frontier together, leave, and come back to win back what the enemy retook while they were away. Every evening shows on the map: ground gained, and sometimes ground lost. Later, more ways to conquer a sector join clearing its garrison (#90, "Later").

- **Web only, no install.** Open a URL, pick a name, play.
- **Drop in / drop out.** The world is persistent and keeps existing when nobody is online. Some evenings 1 player is on, sometimes 3, on a busy evening 16.
- **Nobody feels behind.** Progress is mostly *shared* (the frontier). Personal progress is mostly *horizontal* (more options), with a modest, capped step up through part tiers (§4).
- **Shared goal:** clear the frontier sector by sector, ring by ring, defeating each faction's Dreadnought to open the next ring. Defeat all three and the season ends.
- **Personal goals:** collect all 12 ship parts and experiment with loadouts.
- **Players are friends.** Griefing and cheating are not design concerns. This lets us trust the client (see §9).

### The story

Small, light and funny (#656; @starquake: "Keep it light"). New texts should fit it.

> **The Voidmarch is the last border of the known stars. Nobody wanted it, so you moved in.**
>
> Then three fleets noticed you.
>
> The **Kla'ed** came first. They take what they see, and they saw you.
> The **Nairan** say the march was always theirs. They have very polite letters about it.
> The **Nautolan** were here before the stars. They don't hate you. You are just noisy.
>
> You have one home, a few old ships and your friends. Push them back, sector by sector.

Nobody has to read pages: the game tells it in one or two lines at a time, as text only, in places that show text anyway (#656).

- **The name screen** starts with it, between the title and "Pick a name": why you are here, and that the three fleets noticed you. A returning player doesn't see that screen. On a low screen, the story goes away when the server can't be reached, so "Play alone" has room.
- **The news of a ring that opens** introduces its fleet (§7).
- **A saved ship** says thanks (§13).
- **The victory screen** has one line under its title: "The march is quiet. The fleets went home to write angry letters. They will be back next season."

The intro bar and F1 say what to do, not the story. A Dreadnought that wakes gets no line.

## 2. Hard constraint: art

**Only use mechanics and items that exist in Foozle's "Void" asset packs** (CC0, <https://foozlecc.itch.io/>). Recoloring and tinting existing sprites **is allowed**.

| Pack | Contents | Use |
|---|---|---|
| Void – Main Ship | Player ship base sprite in 4 damage states, 4 engines, 4 shields, 4 weapons (with projectiles), all animated | Player ships |
| Void – Pickups Pack | 12 animated pickups, one per part: the 4 weapons, 4 engines and 4 shields (checked in #6), each a 15-frame 32 × 32 blink | Part drops, unlocks and tier upgrades |
| Void – Fleet Pack 1 (Kla'ed) | 8 ships: Scout, Fighter, Support Ship, Bomber, Torpedo Ship, Frigate, Battlecruiser, Dreadnought. Animated engines, shields, weapons, destruction. 5 projectiles | Faction 1 enemies |
| Void – Fleet Pack 2 (Nairan) | Same 8 classes, different faction look | Faction 2 enemies |
| Void – Fleet Pack 3 (Nautolan) | Same 8 classes, different faction look | Faction 3 enemies |
| Void – Environment Pack | Layered parallax backgrounds, animated planet, asteroid | World, home planet, asteroids |

Everything is pixel art at native resolution. Render with nearest-neighbor scaling (e.g. 2× or 3×). Aseprite sources are included if re-exporting is needed.

Sound comes from CC0 packs too: Kenney's Sci-Fi Sounds for effects, and Juhani Junkala's 5 Chiptunes (Action) for music. The music follows place, each place looping one track: Title Screen in the home sector, Level 1, 2 and 3 in rings 1, 2 and 3 (outside the map counts as ring 3), and Ending while the victory screen is open. It crossfades over 2 s as the place changes (#187). While the window has no focus the game goes quiet but plays on at full speed; the sound effects of that time are dropped, not played in a burst when focus comes back (#322).

**Things intentionally NOT in the game (no art for them):** currency/scrap, space stations, outposts, base building, player ship explosion.

**Future (allowed via reuse/recolor):** escort missions (enemy ships recolored as friendly convoys). Asteroid mining was dropped (#11).

## 3. Controls & feel

- **The HUD** (#91): see-through panels in the page, never taking the pointer, so ships behind them stay visible.
  - **The gauge, bottom left:** the three fitted parts as their Pickups pack icons, each bordered in its tier's color; hull pips (one per hit the ship can still take); shield charges. Online, a second column (#525): **REJOIN**, one gold block per respawn charge, 3 in all, empty ones included; and **KILLS**, the player's kills this season. KILLS is their row in the last `Standings` plus each `EnemyDestroyed` of theirs that came in since, counted when the message arrives, not when the explosion plays, so a kill isn't counted twice. Offline the column isn't there.
  - **The panel, top left,** as far in from the edges as the minimap: labelled rows for the squadron's name, the sector you're in, the mission and a world event's alert.
  - **Player cards** (#526), under the panel: one for each of your squadmates, at most three, in the order they joined. Players in other squadrons get none (@starquake chose "Only your own squadron": with 16 players, cards for everyone would be crowded). A card has the ship's hull picture with its damage, framed in the player's color, their name in it, and a block per hit for the hull (green) and the shield (blue), each shield block under a hull block. A downed player's card is gray, says DOWN in red, and has a bar that fills while someone revives them. Three cards fit on a phone too, clear of the gauge, and they hide when the panel does. The four hull pictures are decoded at boot as page images too, so a card loads nothing during play.
  - **Toasts at the top:** each notice, fading when it ends; the connection, while it isn't online.
  - **Announcements** (a new mission, a clear, an attack, a raid): a banner in the middle near the top, gold in a see-through box, one at a time for 6 s each, or 8 s when it introduces a fleet (#656). Each says in two short lines of simple English what happens and why to go: what you get ("Reward: a new part for everyone.") or what you lose ("Stop them, or we lose the sector.") (#606, decision 13). It's a page element on top of everything, the screens, the HUD and the full map included, and it takes no pointer or keyboard input, so it never blocks what's under it (#272).
  - **One-time hints** (#410, #606): a short hint the moment a new player needs it, once. A hint sits below the ship, in a see-through box with "HINT" before it. `frontend/src/sim/hints.ts` has the whole list (#606, decision 12), in simple English: after the news of the first mission, "Follow the gold arrow to your mission.", which waits while an attack runs that the player was told of, since a mission can wait and a sector under attack can be lost (#606, decision 32); on first entering the mission's sector, "Destroy all enemies here to clear the sector."; 20 s into the first game if the map wasn't opened, "Press M to open the map. You can choose another mission there." (on touch, "Tap the small map to open it. ..."); when a part the player can take first lies on screen (not another squadron's dropped part, #413), "Fly over a part to take it.", and bringing back a dropped part counts as taking one; when a shot or a ram first hits the hull from a side the shield leaves open while it has a whole charge, with the Front Shield fitted since the others cover more, "Aim at the enemy. Your shield only protects the front of your ship."; holding fire with the Big Space Gun, "The Big Space Gun charges for a moment before each shot. Hold to keep firing." on keys and touch alike (#606, decision 30); a downed friend on screen, "Stay next to your friend to bring them back."; a ship that needs help on screen, "Save this ship to get a respawn next to a friend. Destroy the guards, then stay next to it.", or "Stay next to this ship to save it. You get a respawn next to a friend." once no guards hold it (#606, decision 35); a respawn charge while a squadmate is online, "You can now respawn next to a friend in your squadron. Press J when your ship is down.", since alone J does nothing; touching the red force field, "Clear 4 sectors of this ring. Then destroy the Dreadnought to open the force field.", since the Dreadnought wakes only once 4 are cleared (#606, decision 33), or "The Dreadnought is awake. Find it on the map and destroy it to open the force field." while it is; and leaving the mission's sector after shooting ships there, "Most enemies you destroyed stay gone. Come back later for the rest.": a Frigate with its escorts and a Battlecruiser come back, and a sector an attack took gets all new enemies, so it never comes then, and it goes once the sector is cleared (#606, decision 34); and once the player has two parts of one kind, after the callout below is gone, "Each part has its own strengths. Click a slot at the bottom left and read the text below each part." (on touch, "Tap a slot ..."; while the mouse is kept in the window, "Press 1, 2 or 3 and read the text below each part."), which goes when the player opens a slot's list while it shows; a list opened before uses nothing up (#606, decision 36). A new part gets a callout above its slot instead, once per kind, when the player owns a second part of that kind, so there is something to switch to: "New weapon: Rockets" and "Press 1 or click here to switch." (while the mouse is kept in the window, a click fires, so "Press 1 to switch."; on touch, "Tap here to switch."), with the slot ringed in gold; a click or tap on the callout opens that slot's list, as the slot does. A part that only gets better keeps its notice and uses up nothing, and so does a dropped part brought back, which its owner still had a tier lower (#413). A hint or a callout goes after 20 s (#410, decision 13; @starquake: "Show it longer though. They might be in a fight"), or at once when the player does what it says (opens the map, takes a part, uses the slot, or shoots the Big Space Gun while its hint shows, though that one stays at least 4 s so it can be read; a shot before it shows uses nothing up), and never comes back; done before its moment, it never shows. The hints about a downed friend and a ship that needs help stay while the player is next to them, and are done when the friend is brought back or the ship is saved there (#606, decision 34); if the friend respawns or leaves, or the ship is gone, the hint goes too, and is not used up if it had shown for less than 2 s. One shows at a time, callouts included, and at least 20 s pass between two hints, so they never become a stream; a callout, the gun's, the force field's and the one about clearing the sector don't wait for that, and go before the other hints waiting, since they help only right then (#606, decision 16; the clear's and the gun's shot after @starquake's test of #611), and so does the respawn's right after the player saves a ship with a squadmate online, so they see what they got for it; a respawn from before waits like the others (#606, decision 35). Of the hints that wait, the gold arrow's goes first, and the one about the strengths of the parts last, since it can wait and most others help only for a while. None shows before the server has said which squadron the player is in, so the news of its mission comes first, nor with a banner, a screen, the join screen, the down panel, the standings Tab shows, the rotate notice or an open part list: it waits for them, and its time stands still while it waits, though a hint that comes back shows for at least 2 s. A hint for a moment (a part, a hit, a downed ship) waits only while that moment lasts, so it never starts after its moment has passed. A block that hides it ends it if the moment is over by then. If it had shown for less than 2 s in all, it is not used up, so a later moment can bring it again. Without a server, only the hints that make sense alone can come. The browser remembers which were seen, like the intro screen, and a Hints row in the settings turns them off; on again, every hint shows once more. Every hint's box is made at boot, a callout's and the parts' with their line for either mouse setting, since the setting can change during play, and the two-step hints' with both their lines.
  - **The keys** are on the intro screen (#193), in two versions (#606). The short one shows once on a first visit, after the name screen: the goal under a "GOAL" header, how to move, aim and fire, Play, and one line that says F1 (on touch, Help) shows the rest. It is a box in the middle of the screen with Play over its full width, so a new player can't miss that they must press it (@starquake, #675), and it has no title. It isn't see-through, since the ship is right behind it. While the game loads, it stands in the same place, above the loading strip. The news of the first mission on a page waits while an intro screen is open, this one or one F1 opened, so the news comes first and the gold arrow's hint after it; all other news shows over every screen (#606). It never scrolls, at 1280x720 or on a phone held sideways. F1 or the Help touch button opens the long one (#606, decision 29, mockup C): the goal under a "GOAL" header, with the rings; on the left, all the device's controls, sorted by what you want to do ("Fly and fight", "When your ship is down" with H, J and C, "Map and scores", "Screens and mouse"), the keys on one straight line and what they do on another; on the right, "How it works", the same facts as the hints, each with a picture as the game draws it (the gold, red and blue arrows, the force field, a part, the front shield, a gray downed ship and a ship, the sprites decoded at boot with the HUD's); and below, the game's link to copy or share, and Play. It fits 1280x720 without scrolling, and 1366x657 too (a 1366x768 laptop screen less the browser's bars). On a narrow screen or a phone it is one column: Play at the top beside the title, and the rest below it as you scroll, the pictures too. F1 on the short one turns it into the long one. The headers and Play are in all capitals on both, and so is the title, which only the long one has (#606, decision 31); key names are written as the keyboard writes them (W, Tab, Esc, F1); and what a key or a label does starts with a capital, like every line (#606, decision 29). Bottom right, a hint reads "F1 help · F2 settings · F11 fullscreen" on a keyboard: F11 is the browser's own key, and on a Mac the hint says Ctrl+Cmd+F, since F11 shows the desktop there; a window too narrow for that leaves the fullscreen key out (#675). On a development server or offline, F3 adds frames per second. Left of the hint, or above it where a narrow window has no room beside the part slots (#675), small and dim, the build that runs (#442, below); on touch, with no hint, it sits in the corner.
  - **Loading** (#227) starts at once, behind the name screen: the rules (the WebAssembly sim), the fonts, the sprite sheets, the sound effects and the music, and the boot bakes the enemy-fire glow. Once a name is entered, a strip docked at the bottom shows how far it got, by bytes from the game's code onward, and which category is loading (Ships, Enemies, Space, Sounds or Music, never a file's or an enemy's name), under the intro on a first visit or alone for a returning player, until the game is up. Play waits for it. Once every byte is in, the music still decodes and the game gets its graphics ready: the strip then says Getting ready, with a full bar and no number. A light moves along the bar for as long as the strip shows. It is a CSS animation of `transform` only, so it keeps moving while the game's code keeps the browser busy, and with "reduce motion" on it stays away (#521). The screens come one at a time: the name, the intro, then the join screen.
    - **Everything loads before play** (#465; @starquake: "I want everything to be loaded so it won't stutter during gameplay."): sprites, sounds, music, fonts, glows and other baked textures, and the sim. Nothing is downloaded, decoded, baked or sent to the GPU during play. There is one way to load, and no setting loads things later: a second, lazy path would need its own code and tests, and would bring the stutter back. #237 (ship sheets loaded on first use) and #235 (a glow baked during play) were closed for this. One thing is still made during play, and this is accepted: a new canvas size, from the player's own Resolution switch or from Auto's lower resolution, makes the textures of the canvas's size again (#601, decision 12).
    - **The music loads at boot too** (#469). The boot waits for all five tracks, downloaded and decoded, in the one format the browser plays (about 3.9 MB). The strip counts their bytes under a category of their own, Music, then says Getting ready while the tracks decode (#521), and the game starts once all five are decoded. All five stay decoded (about 109 MB), so a change of place crossfades at once.
    - **First use** (#471): what the game would make the first time it needs it is made at boot instead. Phaser builds its sprite shader again for each count of textures in one batch, the first time a batch holds that many, so the boot draws off screen one batch of each count the GPU batches, and a pickup with its glow (`frontend/src/scenes/warmup.ts`). The full map's sector names are made with the map. The game's fonts lack a few characters its texts draw, such as the arrow under the minimap, and the first text with one makes the browser search for another font, so the boot measures each of them in both fonts (#564; `frontend/e2e/glyphs.spec.ts` checks it). The strip stays until the GPU has drawn the game's first frame, which builds the shaders of all that shows from the start, the bloom included even with Effects off. A ship's name label is still made when the ship first shows, since it can't exist before the player does; a few other small texts are made when they first show (#471's PR lists them). The labels under ships and derelicts are drawn once as they are made, with their font measured at boot (#575; `frontend/e2e/labels.spec.ts` checks it). `frontend/e2e/warmup.spec.ts` checks that play builds no shader and that the map's first open makes no text. In Chrome's software renderer a shader's first draw to a new target or with a new blend still costs a frame. On the one desktop GPU measured (an Apple M2 Max) it didn't; phones are not measured yet.
    - **The bar is decent phones and desktops** (@starquake: "We prefer no stutter but it should work on decent phones and desktops."). Keeping everything loaded comes before saving memory, and lower-quality assets are not a way to save it (@starquake: "We don't want mono."). If memory becomes a problem on a decent phone, that is a question for @starquake, not a reason to load later.
    - **Waiting for the download is fine** (@starquake: "People expect to need to download a game before playing, more than a business app."), so the boot has no time budget. A PR that adds or grows assets gives the boot download size before and after. A faster boot that loads the same things is welcome: fewer requests, smaller files, files loaded side by side (#239).
    - **A slow, shared link:** the game may be played from the internet at a LAN party, where every machine shares the first download and the traffic during play. So after a deploy, a returning player downloads only the files that changed: each file's URL carries its own content hash (#470, see §9).
  - The minimap's sectors are see-through too (`MINIMAP_FILL_ALPHA`); the full map keeps its fill, since it covers the screen and the ship holds still under it.

- **Twin-stick:** WASD to move, mouse to aim, hold left mouse button to fire.
- **The mouse stays in the window** (#408): the first click in the game takes the browser's pointer lock, so a fast flick can't leave the window. The browser hides the cursor, so the game draws a pale crosshair, which starts where the cursor was and moves 1:1 with the mouse. Every screen (settings, help, map, victory, squadrons) lets the mouse go and the next click takes it again; the part list doesn't, since 1, 2 and 3 open it in a fight. Esc always lets go, as the browser decides: that closes the part list and opens nothing, so F2 opens the settings and keeps fullscreen. Touch never locks, and a settings row (Mouse) turns it off.
- **Fullscreen** (#408): not a setting. Only the switch goes fullscreen (@starquake: "Switching back to it while shooting is weird"): while the mouse is free, the touch screens' switch (Fullscreen / Windowed) shows alone in the top left, and on touch beside Help. A click in the game or a first tap never asks for it, and Esc or the system leaving fullscreen opens no screen. The whole page goes fullscreen, so the HUD stays. The game has no key for it: F11, or Ctrl+Cmd+F on a Mac, is the browser's own, and the corner names it (#675). After the switch, one Esc frees the mouse and leaves fullscreen together, since browsers tie both to it and a page can't stop it; after the browser's own key, Esc only frees the mouse.
- **On a tablet** (#180): floating touch sticks, each where a thumb lands. The left half moves, as far as it's pushed and up the screen as up; the right half aims and fires while pushed past a dead zone, so one thumb aims and shoots and letting go stops. Buttons stand in for the respawns and switching squadron while down (#45), and Help (#193), and a tap on a part slot opens its list (#191); a tap on the minimap opens the full map. It turns on by itself on a touch screen with no mouse (`pointer: coarse`), with `?touch=1` / `?touch=0` to force it, and hides the HUD's key hint. Some phones' GPUs (a PowerVR D-Series in a recent Pixel) run Phaser's all-in-one blend shader without an error but draw the bloomed world black, so the bloom blends with a small shader of its own (`frontend/src/scenes/blend.ts`), and a check a moment after the start turns the bloom off if the middle of the screen still comes out pure black. A small switch in the top left turns fullscreen on and off. Phones work too (@starquake: "Phone size should work too but things can be smaller for that if needed"): on a screen under 700 CSS pixels tall the sticks and buttons shrink, down to 0.6 of their size, and a touch that starts on the minimap and moves aims instead, since there the minimap covers much of where the aiming thumb lands; only a tap opens the map.
- The ship sprite **rotates to face the mouse**. Pixel art may look jaggy at odd angles. Start with free rotation, fall back to snapping to 16 directions if it looks bad.
- **Difficulty: gentle.** "Pretty bullets you can dodge", not bullet hell. Enemy projectiles are slow, readable and telegraphed.

## 4. The player ship

### Loadout and tiers

Three slots, four options each = 64 loadouts:

| Slot | Options (from Main Ship pack) | Gameplay role (tunable) |
|---|---|---|
| Weapon | Auto cannon, Rockets, Big space gun, Zapper (zigzag beam) | Different fire rate / damage / pattern |
| Engine | 4 engine variants | Speed / acceleration / handling trade-offs |
| Shield | 4 shield variants (incl. front, front+sides, round bubble) | Coverage vs strength trade-offs |

**Each weapon has its own advantage** (@starquake, #72: "Can we make the weapons have different advantages? Like make the missiles seeking missiles? And the bomb when exploding throw bullets in a star?"):

| Weapon | Advantage | Numbers |
|---|---|---|
| Auto cannon | Steady and precise | 1 damage every 0.13 s |
| Rockets | **Seek**: turn toward the nearest enemy within 60° and 400 px, up to 3 rad/s, so a jinking Scout can still slip one | 3 damage every 0.4 s, under the cannon's rate, since they need no aim |
| Big space gun | **Bursts** where the ball hits or after 150 px, into a star of 8 shards (the auto cannon's shot, recolored gold), seeded by the shot, so every screen draws the same star | 12 for the ball, then 2 per shard, 120 px out; the shards fly past the enemy the ball hit, so the burst is crowd damage, not a bigger single hit |
| Zapper | **Pierces**: the zigzag beam carries on through 2 more enemies after the first | 2 per enemy, 3 at most |

Tiers (below) raise each weapon's fire rate; the advantages stay as they are. Rockets that others fire are steered on each screen toward the enemies as it draws them, so a curve can differ a little between screens; only the shooter reports hits.

- Every new player starts with **one default part per slot**.
- **Parts are permanent unlocks.** Enemies drop part pickups. Collecting a pickup for a part you don't own unlocks it forever for your player.
- Loadout can be changed **anywhere, in a fight too** (#191, replacing the home-only rule of #6 and #78), with a half-second swap before a new weapon fires (`WeaponSwapSeconds`).
- Weapon/engine/shield *choices* should be sidegrades, never strictly better. A new player with defaults is useful in any fight.

### Tiers (getting stronger)

Decided in #6 (@starquake: "Should we consider upgrades. Doesn't it feel boring if you can't become stronger?"):

- **A part grows through three tiers: Super, Mega and Hyper.** A part starts plain ("Auto Cannon"). Picking up a part you already own upgrades it one tier: Super Auto Cannon, Mega Auto Cannon, then Hyper Auto Cannon, the cap.
- **Each tier adds about 15%** to that part's own strength: a weapon's fire rate, a shield's recharge, an engine's acceleration (tunable; @starquake picked 15 over 10: "Is the +10% enough? Shouldn't it be more?"). A Hyper part is about 1.45× a plain one, so each tier is felt in a fight. A veteran is stronger than a newcomer but never in a different league, and a newcomer with plain parts still pulls their weight.
- **The parts stay sidegrades of each other**: a Hyper Zapper and a Hyper Rocket are equals, and so are two plain ones. Tiers reward playing, not a best loadout.
- **Each tier has its own color**: Super blue, Mega violet, Hyper gold (#77's mockup). It tints the part on the ship, makes a pickup glow, and colors the part's slot in the HUD's gauge and its name under a player's name (@starquake: "We could use colors and show super mega and hyper in front of the name"). The packs have one sprite per part and no tier art, so tier colors are recolors, which the art rule allows.

As built (#77):

- **Drops:** a Scout drops a part 10% of the time, a Fighter 30%, and a boss always (#7). The part is one a player behind their squadron can use, else one a nearby player lacks, else one a nearby player can raise; nobody within 800 px able to use anything means no drop. A player below their squadmates' average level (a point per part owned and per tier) doubles the chance while nearby: catch-up drops.
- **Pickups** drift where the enemy fell, appearing with its explosion on the delayed timeline (#232), the Pickups Pack's icon glowing in the tier it would give you (plain parts don't glow, and one you have at Hyper is drawn faint). A pickup blinks in its last 10 s and is gone at 30 s.
- **Collecting:** a client reports flying over a pickup (the trust model), and the hub grants the part to the collector's whole squadron, wherever they are: each unlocks it or raises its tier. A pickup nobody in the squadron can use stays for someone who can. The HUD says who collected what ("Sanne: Mega Zapper").
- **Unlocks** are saved in the database (`unlocks`, #76) and sent in `Welcome`. Parts are fitted anywhere, with 1/2/3 or the gauge's drop-ups (§8, #191).

### Shields and facing

Because the ship faces the mouse, a **front shield blocks projectiles coming from the aim direction**. This rewards skill without extra art. The round shield covers all directions but is weaker (tunable).

### Health

- **3 hits and you're down.** The 4 damage-state sprites *are* the health display:
  1. Full health
  2. Slight damage
  3. Damaged
  4. Very damaged = downed
- Shields absorb hits on top of that (tunable per shield type).
- Health regenerates slowly out of combat (tunable).

As built (#46), in `internal/sim/damage.go`, the same Go code on the server
and in the browser's WebAssembly:

- A hit from inside the shield's arc, centered on the aim, takes one charge:
  the front shield holds 3 over 90°, front and side 2 over 180°, round 1 all
  around. Other hits, and hits with no charge left, cost a hull step.
- Bullets meet a charged shield where it is drawn, 21 to 25 px out
  (`ShieldStats.Radius`, from the sprites), on the side it covers; the
  rest fly on to the hull's 12 px.
- The shield recharges over its `Recharge` seconds once 3 s pass without a
  hit, twice as fast with a squadmate within 200 px. After 8 s without a hit the hull heals one step
  every 10 s.
- The shield is drawn while it holds a charge and flashes when it takes one;
  the hull sprite shows the hits taken and flashes on each. Everyone draws
  everyone's, from `ShipState.shield` and `damage`.
- **The red edge** (#605): while one more hit takes the ship down (the hull
  at `MAX_DAMAGE - 1`, and not down), the edge of the screen pulses red about
  once a second, and the middle stays clear. It counts only the hull: a
  Torpedo or Nautolan Wave hit takes two steps, so it can take the ship down
  with no red edge first, and a charged Round or Invincibility shield doesn't
  hide it. It is a warning, so it shows whatever the Effects setting. It is
  drawn like the vignette, on the HUD camera (`frontend/src/scenes/rededge.ts`).
- Each browser counts the hits on its own ship. Bullets that touch another
  player's ship end there on every screen, for the picture only. Until #433
  the hub also fired every enemy volley, to count the hits on the companions
  it flew.

### Bumping

As built (#48), in `internal/sim/bump.go`: ships and enemies don't overlap.

- Every ship bumps: players and enemies. Overlapping bodies push
  apart along the line between their centers, and the one pushed loses its
  speed into the other. Two ships on one point, as at the spawn, part along
  x, each to its own side.
- A collision closing at 120 px/s or more is a ram. It counts from 8 px
  short of touching (`RammingReach`): each ship sees the other as it was, and
  the rammer's own client stops it at the touch, so the rammed ship would
  otherwise rarely see an overlap. It costs each ship a
  shield charge, if the shield covers the side it came from, or a hull
  step. An enemy takes 2 damage, like a zapper hit. The same two bodies ram
  at most once a second.
- Each client bumps its own ship against every other ship and enemy as
  drawn, and reports a ram on an enemy as a `Hit` with `shot_id` 0. The
  hub pushes its enemies out of each other and the players' latest states,
  so every ship is moved by whoever flies it.
- A downed ship won't bump once going down exists (#47).
- Friendly ships only push each other, never ram (#68, widened in #112): no shield charge or hull step on either side. Only rams between a friendly ship and an enemy hurt. @starquake: "companions keep bumping into eachother, maybe we should just remove that damage."

## 5. Going down (a small setback)

- At 0 health the ship is **downed**: it stays as the "very damaged" sprite, drifting slowly, unable to shoot.
- **Revive:** a teammate hovering near the downed ship for N seconds (tunable, ~3s) revives it at 1 health step.
- **Respawn:** a downed player can choose to respawn at the home planet, or next to a living friend, after a short delay.
- **You drop a part, and may lose a tier** (#413, which replaced "Nothing is lost"; @starquake: "Als je down gaat drop je een item. Binnen 1 minuut moet je die dan oppakken.", that is: you drop an item and must pick it up within a minute). No currency and no whole part is ever lost.

As built (#47), in `internal/sim/revive.go`, run in the browser; the server runs only its `RescueStep`, for derelicts:

- **Down** at 3 hull hits: the ship keeps the very-damaged hull, loses its shield and drifts. It can't thrust or fire, and it isn't hit, bumped or targeted: bullets pass it and enemies ignore it. It doesn't heal on its own.
- **Revive:** a friendly ship that is up within 100 px (center to center, about a ship and a half between hulls; 60 until #66) fills the revive bar in 5 s, a squadmate in 3 s; with nobody near, the bar drains back at the friend rate, so a helper has to stay (@starquake: "Isn't it too easy right now?"). The ship comes back one hull step up ("damaged"), with its shield recharging as usual. Everyone sees `DOWN` under a downed ship, and under it a gold bar filling with the revive progress once there is some (`ShipState.revive`, #66).
- **Respawn:** 3 s after going down, the downed player gets a panel: **H** respawns at home, **J** beside the nearest squadmate that is up, both with a whole hull and a full shield. **J needs a respawn charge and uses one** (#433): the panel reads "[J] respawn beside Mira (2 left)", and with none left J moves to a gray line under it that says a rescue earns one; the touch button turns gray the same way and does nothing. The client sends `RespawnBeside`, and the server, which keeps the count, takes one off; with none left it ignores it. Waiting for a revive stays possible. The panel also lists **C**, switch squadron, from the moment the ship goes down: switching squadrons is for the downed only (#45); on touch a Squadron button sits beside the respawn buttons. A move leaves the ship down and the respawn delay running, and J then picks a squadmate in the new squadron. J puts the ship 40 px beside the squadmate (`sim.RespawnSpacing`).
- **A dropped part** (#413): as a ship goes down, it drops one of its three fitted parts that the player owns above plain, picked by chance (`sim.DownDrop`). Three plain parts drop nothing, so a new player loses nothing. The part is one tier lower at once, saved as such, and lies for 60 s (`sim.DroppedPartLifetime`) 60 px behind where the ship went down, against the way it drifts, so the part and the ship don't cover each other (`sim.DownDropSpot`); where no ship can go there, in a closed sector or past the world's edge, it lies where the ship went down. The owner, or anyone in their squadron, flies over it to bring it back: it goes up a tier again, from the tier the owner has then. Nobody else can take it, and they see it faint. Not brought back in time, the tier stays lost. While a part of theirs still lies there, going down again drops nothing. If the owner leaves the game, the minute runs on, and their squadmates (of the squadron they left) can still bring it back, until that squadron empties: a new squadron may get its name. An owner who comes back (a reload or a reconnect) keeps that squadron for this until they pick one; then the one they pick counts, whichever it is. A server that stops gives every part still lying there back to its owner. The part looks like a pickup, with the owner's name under it in their color; for whoever can bring it back its glow pulses once a second, in the tier it goes back to, and both maps mark it with a diamond. The owner reads "You dropped your Mega Zapper. Get it back within 1 minute"; the owner and their squadmates read "Mira got Sanne's Mega Zapper back"; and when the time is up, the owner reads "Your Zapper is now Super". On a development server, I raises the fitted weapon a tier, to try it.

## 6. Enemies

Each faction uses its 8 ship classes in these roles:

| Class | Role |
|---|---|
| Scout | Fast fodder, erratic movement, weak shots |
| Fighter | Standard fodder, strafes and fires at players |
| Bomber | Slow; drops large, slow, dodgeable projectiles |
| Torpedo Ship | Slow; fires telegraphed torpedoes |
| Support Ship | Shields/repairs nearby enemies — priority target |
| Frigate | Encounter boss (mini) |
| Battlecruiser | Encounter boss |
| Dreadnought | Siege boss (one per faction) |

- Enemy projectiles use the 5 projectiles from each fleet pack.
- Enemies use their pack's destruction animation when killed.
- Killed enemies may drop part pickups (drop rate tunable; favor parts the nearby players don't own yet).

As built in milestone 3 (#4), Scouts and Fighters, held in garrisons since #99 and by faction since #136, with Bombers and Torpedo Ships since #137 and Support Ships since #184:

- **Garrisons** (#99) replace the old spawning around players. Each sector but home holds one.
  - **Size:** 8 ships in ring 1, 12 in ring 2 and 16 in ring 3, with more Fighters outward (3, 6 and 10). That's for one player: each other player who enters adds half again, counted once. Joiners add, and leavers take nothing away.
  - **Taking the field:** a garrison waits as a count until a ship comes within 400 px of its sector. Then it takes the field anywhere in the sector, at least 80 px in from its sides, up to 24 at once (a map can cap it lower), with reinforcements only where no ship can see them.
  - **Holding the sector:** it engages anyone inside and chases only within the sector. While nobody is in it, each ship roams from one random point in the sector to the next at 40% of its top speed (#121). After 30 s with nobody near it goes back to a count.
  - **Losses stay** until the sector is cleared, held in memory.
  - **A cleared sector** gets the odd straggler: at most one Scout a minute while someone is in it. The home sector is quiet.
- **Scout**: 2 HP, fast (150 px/s), wanders erratically and closes to about 90 px; fires one small bullet.
- **Fighter**: 6 HP, slower (95 px/s), strafes around its target at about 170 px; fires one big bullet.
- **Firing**: a garrison comes for the nearest player inside its sector, and stragglers for anyone within 500 px. They fire once within 340 px, where their bullets still reach, every so many ticks with jitter; every volley is telegraphed by the weapon animating for 300 ms before the bullets leave; bullets are slow enough to dodge (110–130 px/s), aimed with a small seeded spread. Enemy shots have their own soft laser (Kenney `laserSmall_004`).
- **Losing interest** (#166): a straggler with nobody up in reach turns away from the nearest downed player and flies off at its roaming speed, vanishing once it's 800 px from every player, so a downed group gets a quiet spell to respawn or revive. Garrison ships keep roaming their sector instead, and stand down after 30 s with nobody near (#99).
- **Factions** (#136): each ring's garrisons and stragglers are its faction's: the Kla'ed in ring 1, the Nairan in ring 2 and the Nautolan in ring 3 (`sim.FactionOfRing`). An enemy carries its faction beside its class, on the wire too (`EnemyFaction`), and draws from its faction's pack. The faction makes it tougher (#9 decision 14, `sim.FactionStats`): Nairan Scouts and Fighters have 1.5x the Kla'ed hit points and fire 1.5x as often, the Nautolan 2x. A hit still takes one hull step, so their shots also fly faster and keep about the Kla'ed reach: the Nairan fire Bolts (Scout, 140 px/s) and Rays (Fighter, 165 px/s), the Nautolan Bullets (Scout, 165 px/s) and Spinning Bullets (Fighter, 195 px/s). The Nairan Fighter and both Nautolan ships are wider, so their hit circles are too (14 and 15 px). The Frigates of the later rings are their faction's (#139), and so is ring 3's Dreadnought (#140).
- **Smarter by faction** (#138, #9 decision 15, `sim.FactionSmarts`); the Kla'ed fight as they always did.
  - **Leading** (Nairan, Nautolan): a volley aims where its target will be when the shots arrive, from the velocity it reports, the shot's speed and the warning (`sim.LeadAngle`). Only `EnemyFired`'s angle changes.
  - **Flanking** (Nairan, Nautolan): each ship draws a side of its target when it spawns and keeps its distance there, so a pack spreads out around you instead of coming from one side.
  - **Dodging** (Nautolan): a ship sidesteps a shot heading at it within 160 px, once the shot is 0.2 s old, for 0.4 s, then rests 1.5 s, so it can still be hit. The hub knows players' shots from relaying them.
  - **Picking off the weak** (Nautolan): a ship goes for the most damaged ship within its reach, rather than the nearest.
- **Bombers and Torpedo Ships** (#137), the slow heavy hitters: 10% of a ring-1 garrison (#185), 20% of a ring-2 one and 30% of a ring-3 one, half each, drawn after the Support Ships take their places.
  - **Bomber**: 10 HP (15 Nairan, 20 Nautolan), slow (60 px/s), keeps 240 px from its target. It fires a pair of shots, Kla'ed Big Bullets (130 px/s, the Fighter's), Nairan Rockets (80 px/s) or Nautolan Bombs (100 px/s), that leave 0.4 rad either side of its aim and curve back in to cross 240 px down it, where the target was; every client draws the same curve from the spawn. No pack draws a Bomber's weapons, so its hull glows blue for the warning.
  - **Torpedo Ship**: 8 HP (12 Nairan, 16 Nautolan), keeps 260 px off, then lines up and holds still for a 0.75 s warning, its weapons animating, before one straight shot: a Kla'ed Torpedo (56 px/s), a Nairan Torpedo (70 px/s) or a Nautolan Wave (88 px/s), each reaching about 420 px. A Torpedo takes two hull steps, or two shield charges; every other shot takes one. The Kla'ed Torpedo is drawn in the pack's own colors, its exhaust teal; every other enemy shot is recolored blue (#36).
- **Support Ships** (#184), every faction's, in every ring: 1 in 8 of a garrison, the second of every eight in its line-up (`sim.GarrisonSupport`), so the first ships a garrison sends out bring one.
  - **Stats:** 4 HP (6 Nairan, 8 Nautolan), slow (70 px/s), no guns.
  - **Staying behind:** while its pack fights, it keeps 180 px past the middle of its pack, on the side away from the ship they fight. Its pack is its faction's other ships within 400 px of that ship, Support Ships aside. With no pack there it stays out of the fight, roaming its sector.
  - **Repairing:** it repairs the most worn of the enemies within 200 px, a point a second, and stays on that one while it needs it and is in range. A Frigate's or Dreadnought's shield comes back first, then the hull, and nothing goes past where it started. Every client draws a thin green line from it to the ship it repairs (`EnemyStatus.repairing`).
- **Enemy fire stands out** (#36): the Kla'ed bullets are drawn in a blue recolour of the pack's orange ones (`tools/recolor.py`, a palette swap), and they glow blue. Every faction's shots get the same blue (#136). Players' shots stay orange. The glow follows the F effects toggle. Since #143 the glow is baked once at boot into a glowing copy of each bullet sheet, the same math the old glow filter ran over a full-screen layer every frame.
- **Death**: the pack's destruction animation, and an explosion sound when it happens in view. No drops yet (pickups are milestone 5).

## 7. Bosses and scaling for 1–16 players

### Encounter bosses (Frigate, Battlecruiser)

- Normal fights, a few minutes long.
- **Health scales with the number of players** online (#132; it was the players nearby until then).
- Reset if everyone leaves or goes down.

**The Frigate, as built (#89).** One patrols each Frigate sector of the game map (`internal/world`, chosen with `MAP`), with three Fighters that keep station around it while it's there. It spawns at a random spot at least 200 px in from its sector's sides and drifts at 20 px/s from one random point in the sector to the next, holding still while any ship is within 380 px (#121). Bumps don't move it. It turns to the nearest ship and fires a ring of 12 big bullets every 3 s at anyone within 380 px.

**The later factions' Frigates (#139).** The map puts 3 in ring 1 (D3, E4, C4), 4 in ring 2 (E2, F5, C5, B3) and 6 in ring 3 (E1, G3, F6, C6, A4, B2): every other or every third sector, between the ones inside them. A Frigate is its ring's faction (`sim.FactionOfRing`) and comes only once its ring is open. A Nairan or Nautolan one has two Fighters and a Bomber as escorts. Its ring is its faction's big shot, as many more as the faction fires more often (`sim.FrigateRing`): 18 Nairan Rays, 24 Nautolan Spinning Bullets. Its health, shield and fight are a Kla'ed Frigate's (#9 decision 14 leaves the bosses' health as #132 sized it), and the boss bar names its faction.

- **Health**: 40, plus 30 for every player online, downed or not (#132; a companion counted half until #433). When someone logs in or off it keeps its share of health left, so it doesn't jump when ships fly in, fly home or go down. A group that splits up meets a Frigate sized for everyone.
- **Shield**: a bubble that takes 20 damage before the hull, and recharges all at once after 8 s without a hit.
- **Reset**: once nobody within 800 px is up, it heals fully and its shield comes back.
- **Destroyed**: it always drops a part for the players near it, and is back at its spot 5 minutes later.
- **The bar**: within 800 px, a health bar at the top of the screen shows its name, its health, and its shield as a thin blue line. Until #223 it also showed the players online its health was scaled for; no boss bar does now. The HUD's gauge sits bottom left and its panel top left, clear of it.

**The Battlecruiser, as built (#94).** The Kla'ed one, twice the Frigate's size, holds one ring-1 sector of the game map (E3), with no escorts: its sector's garrison fights beside it. Only the Kla'ed Battlecruiser has art here, and a ship's faction is its ring's, so the map allows it only in ring 1; the Nairan and Nautolan ones would need their own packs' sheets. It is built on the Frigate's machinery (`internal/game/battlecruiser.go`):

- **Patrol**: it drifts at 15 px/s between random points at least 240 px in from its sector's sides. While a ship is within 380 px it holds still and turns, a quarter turn in 3 s, to put a side toward the nearest one.
- **Guns**: its weapon sheet flashes gun ports along both sides. A broadside sweep fires all 8 out of both sides at once, 6 times 0.3 s apart, turning from the bow to the stern; during it, every second step, its two side turrets fire an aimed burst of 3 shots each that meet on the target's line 300 px out. After a 2 s wait, a salvo of 3 turret bursts follows, then another wait, and the turn starts again. Every shot is a Kla'ed big bullet in blue. The seed says which volley and which step of the sweep (`sim.BattlecruiserSeed`), so every client makes the same bullets; only a volley's first shot is warned.
- **Health**: three Frigates' (120, plus 90 for every player online), kept as a share when players log in or off, and a shield of 60 that comes back all at once after 8 s without a hit. It heals once nobody within 800 px is up.
- **Its fall**: a part for every player up within 800 px, a derelict at the wreck, a banner that says it fell, and a part dropped on the spot. Like a Frigate, it holds its sector: the sector is cleared only once it is down, and it doesn't come back to a cleared one. Otherwise it is back 10 minutes later.
- **The bar and the map**: its bar reads "KLA'ED BATTLECRUISER", and the map shows it with a marker between a Frigate's and the Dreadnought's.

### Siege bosses (Dreadnought)

- One per faction, guarding the path to the next ring.
- **Persistent health** stored on the server. It does not reset when players log off.
- A solo player beats it in about 20 minutes, twelve friends in about 15 (#223, replacing "a busy evening finishes it").
- **Slow regeneration** (tunable) so it's not purely a grind, and concentrated group effort matters.
- Defeating it **unlocks the next ring permanently** for everyone.

**The Kla'ed Dreadnought, as built (#124).** It wakes once 4 of ring 1's 6 sectors are cleared, in a ring-2 sector drawn at random, which opens on its own while it's awake. It's the pack's 128 px sprite, twice a Frigate, and it holds still.
- **Health, sized from measured damage (#132, #223):** its maximum is 1,100 plus 2,900 for every player online, downed or not, so a player at a dodging companion's rate, a "perfect" player, beats it in about 10 minutes alone and twelve in about 7.5; a player who dodges less takes longer. The numbers came from `TestDreadnought_DamageRate`, which flew a wing of companions against it (removed with them in #433) for 5 simulated minutes per weapon and tier: averaged over the four weapons at plain tier, a ship takes about 400 health off a minute, its time down included, once companions dodged (#249; 333 on the test's own seed, 400 over 24 seeds, and 258 before dodging). `base + perPlayer = 10 × 400` and `base + 12 × perPlayer = 12 × 7.5 × 400` give 1,091 and 2,909, rounded. The hub logs each ship's damage to a Dreadnought once a minute while it fights it, and at its fall (`dreadnought damage`), so real play can be read back against this. What's saved is the share of its health left, with the time of the save, every minute while it's awake, when it falls, and when the server stops (#582). Its maximum follows whoever is online now: a friend logging in raises its health in proportion, a friend logging off lowers it, and the share stays as it was. It regenerates 1% of its health an hour, the hours nobody was on included, up to full.
- **Fight:** it fires at the nearest ship within 520 px, taking its volleys in turn: a ring of 12 big bullets; a Ray sweep of 6 beams across 1.2 radians, each beam 6 Ray segments, 0.3 s apart; then a spread of 5 Waves across 0.9 radians, 2 s between them. The Ray and Wave are the pack's, recolored blue like all enemy fire. A shield bubble takes 120 damage first and comes back after 8 s without a hit. Each volley's seed says which it is, so every client expands it the same way.
- **On screen:** the boss bar names it, and the maps mark its sector with a bigger triangle than a Frigate's.
- **Its sector** (#223): while it's awake there, the sector's own garrison stays off the field, and one already out stands down, so the Dreadnought alone guards it. No world attack comes to that sector while it's awake, and the development key K refuses it too.
- **Its fall** opens ring 2 (#140, replacing #8 decision 12's rings 2 and 3 together) and saves a fresh Dreadnought's health for the next time one wakes. Every player who is up within 800 px of it gets a part, and 3 derelicts wait free around the wreck (#125). Everyone sees a banner, with the part they won. The banner of a ring that opens also introduces its fleet (#656): "The Nairan say it was always theirs. Expect a polite letter." for ring 2, and "The Nautolan were here before the stars. You are too loud." for ring 3. It also clears its sector at once (#223), however much of the garrison is left: the clear's banner and reward, saved, and one of the 4 cleared sectors that wake the next Dreadnought. A sector cleared before, when its ring was last open, stays as it is. The finale's sector is cleared before the season is won, so the result counts it.
- **Ring 1 falling back:** whenever fewer than 4 of ring 1's sectors are cleared while ring 2 is open, ring 2 and everything beyond it close again, with a banner, and a fresh Dreadnought at full health wakes once ring 1 is back at 4 (#8 decisions 9 and 10). Cleared sectors beyond the closed ring stay cleared.
- **Raids** (#223): the Kla'ed Dreadnought raids ring 1 and the Nairan one ring 2; the finale doesn't.
  - **When:** once the raided ring has a sector cleared, every 10–15 minutes (drawn), while a player is up in a hostile sector of it. The clock starts again after each raid, and whenever no raid may come: while the ring's Dreadnought is awake at its gate, after it has fallen, or with the season won.
  - **Where:** in the hostile sector a player is in, drawn among them, at least 600 px from every ship. A banner and a warning sound (the teleport's, an octave down, twice) go to everyone 4 s before it appears. It brings no escort, and the sector's garrison is unchanged.
  - **The fight:** its usual volleys and shield. Its health is the same saved share as the gate fight's, and the damage stays on it. Its boss bar reads RAID, and nothing on screen says how to drive it off, so that stays a surprise: the warning banner only says it's coming.
  - **Leaving:** it teleports out once it has taken a tenth of its maximum health this visit, after 2 minutes, or when every ship within 800 px of it is down. Driven off by damage, it gives every player up within 800 px a part, as at its fall; it never falls during a raid. Its gate waking calls a raid off first, keeping its share.
  - **The teleport** is the derelict's (#190), scaled to its 128 px.
  - **On a development server**, **U** sends a raid at once to the hostile sector you're in, whatever the clock says. The E2E map's Dreadnought is awake from the start, so it never raids there; hub tests cover raids.

**The Nairan Dreadnought (#140).** It guards ring 3 as the Kla'ed one guards ring 2: it wakes once 4 of ring 2's 12 sectors are cleared, in a ring-3 sector drawn at random that opens for it, and its fall opens ring 3. It's Fleet Pack 2's 128 px Dreadnought. Its health and its scaling to the players online are the Kla'ed one's, and its share of health is saved apart, keyed by faction (migration 007). It fires its own faction's shots in turn: a sweep of Nairan Ray beams, a spread of 5 Rockets, and a fan of 3 Torpedoes across 0.3 radians in place of the ring. Ring 2 falling below 4 cleared closes ring 3, and an awake Dreadnought beyond a ring that closes goes back to sleep, keeping its share.

**The Nautolan Dreadnought, the season's finale (#153).** It wakes once 4 of ring 3's 18 sectors are cleared, in a random ring-3 sector, which is open already. It goes back to sleep, keeping its share, if ring 3 falls below 4. It's Fleet Pack 3's 128 px Dreadnought, and it fires Nautolan Ray sweeps (the pack's Ray, recolored blue), spreads of 5 Waves, a ring of 24 Spinning Bullets, its Frigate's ring, and a spiral of them (#273). Its fall wins the season: the time is saved (`season.won_at`, migration 008), and it doesn't wake again until a new season.
- **The spiral** (#273): a burst of 3 bullets, 120° apart, every 0.1 s. The bursts turn one full circle in 1.6 s, and each spiral turns the other way. The first burst always points straight up, never at a ship. Every fourth burst (bursts 2, 6, 10 and 14, counting from 0) is a pause, so a spiral fires 12 bursts and 36 bullets. The bullets can fly 48 paths, 7.5° apart, and the pauses leave every fourth path empty. These are the same 12 paths in both turn directions, so a spiral always has 12 holes, 15° wide, in the same places around the Dreadnought. A ship that stands still in the middle of a hole is not hit from 150 px out; at 265 px out the safe spot is 39 px wide. A ship also fits between neighboring bullets on an arm: outside the hull, they are always more than 30 px apart, twice a ship's and a bullet's radius together. Its turn is ring, Ray sweep, spiral, Wave spread, which keeps its two volleys of Spinning Bullets apart. Its weapon animates once, at the first burst. Each burst is its own `EnemyFired`, so every client draws the same spiral.
- **Fire rate by faction** (#10 decision 8): every Dreadnought's gaps between volleys and beams are divided by its faction's shots multiplier (`sim.FactionStats`). The Kla'ed one waits 2 s after a volley, the Nairan one about 1.35 s and the Nautolan one 1 s. The spiral's 0.1 s between bursts is not divided. Their health stays the same, so each fight still takes about 15–20 minutes (#223).

## 8. World structure: the frontier

- **37 hexagonal sectors**: home and three rings around it, flat-top hexagons 990 px from center to corner, about the area of the 1,600 px squares they replaced (#117, built after #99's 7 × 7 grid).
  - Sectors are named on a column-and-row grid with home in D4: ring 1 is D3 above home, E3, E4, D5, C4 and C3 clockwise. Columns run A to G, and the rows of the outer columns are shorter (A2 to A5).
  - The world's edge is a hexagon 5,445 px from home to each side, through the outer sectors' far corners.
  - The HUD's panel names the sector you're in, with its state ("B3, hostile", "cleared" or "the home sector"), and faint lines outline each sector.
  - The grid's geometry is a sim rule (`internal/sim/sectors.go`), shared by the server, the client and the WebAssembly sim.
  - The game map (`internal/world`, `MAP`) holds what's in each sector: boss sectors (the `frontier` map puts a Frigate in alternate sectors of ring 1: D3, E4 and C4), garrison overrides and derelict spots.
- **A sector is cleared** once its garrison is destroyed, and its Frigate too in a boss sector.
  - Everyone is told ("Sector C3 cleared"), and the server keeps it in its database (`cleared_sectors`) across restarts.
  - A cleared boss sector's Frigate doesn't come back.
  - **Every clear rewards the whole server** (#101): a part for every player online, named in the notice ("Sector E4 cleared · Mega Zapper").
  - The maps come with #100.
- **World events** (#102): one at a time, about every 5 minutes while anyone is online. Each is announced in a banner, also to a player who joins while it runs (#411), named on the HUD with its time left ("D3 under attack · 9:12 to save it", "Ship needs help in C4 · 1:42"), and pointed at by an arrow at the screen's edge: red with "Attack D3" for an attack, light blue with "Help C4" for a distress call (#606). A player who joins while one runs first gets only their mission: the event's banner and arrow come after 30 s of play, so one thing comes at a time (#606, decision 8). The notice "The guards are gone" is left out too when that call's ship is freed within that time; a ship freed from a Frigate's fleet still brings it. An event that starts later is news at once. The end of an event is news only on a page that told of its start; a sector lost is news everywhere, since it changes the map (#606). The news of a mission to defend the sector under attack counts as telling of the attack, so its arrow, its last minute and its end show at once, also if the mission changes later (#606).
  - **An attack:** a Frigate and a ring-sized garrison come at a cleared sector next to hostile space. Destroy them all within 10 minutes and the sector holds. Otherwise it falls: it's forgotten as cleared and gets a fresh garrison. Its start banner warns of that ("Stop them, or we lose the sector."), and at 1:00 left a banner says "1 minute left to save sector D3", for everyone who saw the attack with more time on the clock (#272, #606). A squadron can pick the sector under attack as its mission, to defend it (#409). Holding it gives no reward of its own, since the attack's Frigate drops a part like every Frigate.
  - **Offline attacks:** with nobody online, an attack comes every 4 hours and runs an hour, so given long enough away everything but home goes back.
  - **A distress call:** when nothing can be attacked, a derelict (#52) waits with a guard of 3 in a sector next to cleared ground or home, held until the guard is gone (#114). Rescuing it wins the call, with a part for whoever is near. The call lasts at most 10 minutes; once the derelict is freed, it ends with the derelict's 2 minutes instead.
  - A map can keep events away (`noEvents`); the E2E map does, since an event would reach whichever spec is running.
  - **On a development server**, **K** starts an attack at once on the cleared sector you're in, in place of any event running, for trying events and for E2E (#176). **Shift+K** starts one that lasts 45 seconds, so a spec can watch the sector fall (#411).
- **Missions** (#101): each squadron has one, shown to everyone.
  - **The default:** the uncleared sector in the ring nearest home, nearest the squadron, so ring 1 comes first.
  - **Picking another:** a squadmate clicks another uncleared sector on the full map to send the squadron there (#100). When the sector clears, the squadron gets its next default.
  - **Defending a sector** (#409): while an attack runs, its sector can be picked too. If the attack is won, or called off on a development server, the squadron gets its next default. If the sector falls, the mission stays, now to clear it again.
  - **On screen:** the HUD's panel says "Mission: Clear sector D5", and a gold arrow at the screen's edge, named "Mission D5", points to it while you're elsewhere. A mission to a sector under attack says "Mission: Defend sector D3", and only the mission's banner shows, not the attack's. The attack's red arrow points there, so the gold one doesn't show. A blue arrow to a ship that needs help in the mission's sector hides it too (#606). Every edge arrow and its name stay clear of the HUD: the Fullscreen and touch buttons, the panel and the cards under it, the part slots with the bars, the minimap, and the text at the bottom right. Where one would cover them, it slides along the edge to the nearest clear spot and still points the same way (#606, after the test of #611).
- **The maps** (#100), drawn from what the client already knows:
  - **The minimap** sits small in the top right, always: every sector, home blue, cleared green and hostile red darker by ring; a coral triangle for each Frigate still up; your squadron's mission outlined in gold and the others' in violet; a white dot for you and dots for your squadmates. A line under it names each squadron's mission. A sector under attack flashes on both maps.
  - **The full map** toggles on M (Tab until #167 decision 7), with Esc closing it too. It adds the sector names, a title with ring 1's progress, and a legend. While it's open the world runs on, the ship holds still, and the HUD hides. A click on an uncleared sector, or on the one under attack, sends your squadron there.
- Camera follows the player, parallax backgrounds from the Environment pack. No texture is over 4096 px, so older GPUs hold them all (#222): the void's frames are a 3 x 3 grid; each stars layer is one still piece plus the regions that animate, drawn into a 640 x 360 texture the layer tiles; the planet is cropped to its glow and laid out 9 to a row; the Dreadnoughts' strips keep each different frame once, cropped around its center, and each animation lists the frames it plays, so it plays the pack's exactly (#236) (`cmd/cutsheets`).
- **Home planet** at the center of D4 (Environment planet). Spawn point and safe zone.
- **Switching parts** (#191, replacing #78's loadout screen): anywhere, in a fight too. A tap of **1**, **2** or **3** cycles the weapon, engine or shield through the parts the player owns (`nextPart`), on key-down; on a development server, and offline, they cycle every part. A click or tap on one of the gauge's slots (#91) opens a drop-up of that slot's owned parts above it, their icons in one column with the slot's, each with its name in its tier's color and a few words on what it does (`PART_HINTS`); a click on one fits it, and Esc or a click elsewhere closes it. A tap of a key also opens that slot's drop-up, which shows the fitted part (#259). Each next tap fits the next part, and the list stays open. It closes 2 s after the last tap (`PART_LIST_IDLE_MS`), or at once on Esc. Another slot's key switches that slot and opens its list instead. A held key does nothing more. A list only the pointer has used stays until it is closed. A new weapon waits out a half-second swap before it fires (`WeaponSwapSeconds`). The server saves any loadout made of owned parts, wherever it's fitted, and a player's next visit starts with it.
- **Three rings** around it, bands of sectors by distance from home:
  1. Kla'ed space: the 6 sectors around home
  2. Nairan space: the next 12
  3. Nautolan space (the third pack): the outer 18
- Each ring gets its own **tinted background** so it feels distinct (recoloring allowed). As built (#136): ring 2 green (`0x8fe0b0`) and ring 3 blue (`0x8fb4ff`), the background layers fading to the ring the ship is in over 1.5 s.
- **Closed rings** (#123, #140): only home and ring 1 are open until the Kla'ed Dreadnought falls, which opens ring 2; the Nairan Dreadnought's fall opens ring 3. The server keeps the open rings in its database and sends them, with any sector opened on its own (the Dreadnought's while it's awake), as the `Frontier`.
  - A closed sector pushes a ship back like the world's edge, in a 200 px band, and stops it at its side. The browser's sim applies it (`sim.ApplyFrontier`).
  - Nothing happens in one: no garrison wakes, no straggler, attack or distress call comes, and no mission goes there; a pick of one is refused.
  - In the world a closed sector is shaded; on the maps it's gray, and the HUD line says "closed".
  - Its sides with open ones carry a force field (#127): two red strands rippling out of step in a soft, flickering glow, which ripples wider, brightens and throws sparks near a ship. The field starts to flare 340 px from a ship, which reaches past the push-back band. Only the sides within 450 px of the ship are drawn each frame, since drawing every side costs too much; with effects off (F) it's one plain strand. A ship inside the band hears an electric zap, at most every 0.6 s and louder the deeper it is (Kenney's `forceField` sounds).
- Asteroids (Environment pack) as obstacles/cover.

### Season

- **A season lasts as long as the host likes** (#10 decision 13): it ends when the finale falls, and the host starts the next, after a weekend or a single day. How long the rings and bosses take is still to be timed in a playtest (#160).
- **Its milestones are logged** (#385), for that playtest: one `season milestone` info line when a sector brings a ring to the 4 cleared that wake its Dreadnought (`ring_sectors_cleared`), when a Dreadnought wakes (`dreadnought_woke`) and falls (`dreadnought_down`), and when the finale's fall wins the season (`season_won`). Each has the ring (1–3, the ring whose faction it is), the faction, the players online, and two durations: `since_season_start`, from the season's start, and `since_previous`, from the milestone before. The server keeps the milestone before in memory only, so the first one after a start counts from the later of the season's start and the server's, and `previous` says which: `season_start`, `server_start`, or the milestone's name. A Dreadnought that wakes before any milestone only restores the world as it was before the start, and isn't logged; a ring's count reaching 4 again is logged only while no Dreadnought is awake, since only then may it wake one. Nothing is stored.
- **The Nautolan Dreadnought's fall wins the season** (#153). The world stays open afterwards: no ring closes again, even if attacks retake sectors.
- **Season stats** (#154): the server counts each player's own kills, shots and hits, how often they went down, the derelicts they rescued, and the sectors cleared with them in it (#10 decision 9). A piercing shot counts as one hit, and a burst's shards as none. The counts are saved per player (`season_stats`, migration 009) every 10 s while they change, when the player leaves, and when the server stops.
- **The season so far** (#167): the server sends the standings (everyone with stats, and the season's start) in `Welcome` and whenever stats changed, every 10 s at most. A "Season so far" table shows the top 5 by kills plus your own row, with kills, hit rate and kills / deaths, under the squadron list on the join screen, and above the "You're down" panel while down or while Tab is held (decision 6). On touch it sits left of the ship instead, clear of the respawn buttons (#549). Each garrison notes a player's stats when they first come into its sector, and its clear (`SectorCleared`) carries what each did there; the "Mission complete" banner names the most kills, the best aim over at least 10 shots, and who went down.
- **The victory screen** (#156): the finale's fall sends everyone the season's result (`SeasonWon`): how long it took, the sectors cleared, and the stats of everyone who did anything, loaded from the database at start for those offline. A player joining a won season gets it in `Welcome`. The screen opens at the fall, and once per season for a joiner (the browser remembers the season it showed, by its start), and O reopens it. It's an HTML form over the game like the settings screen, the ship holding still under it while the world plays on. A development server sends it on request (`DevSeasonWon`, key Y) without winning anything, for E2E.
- **A new season is started by hand**, with the server stopped. It resets the frontier, the boss health and everyone's part unlocks, so a friend who missed a weekend isn't behind (#10 decisions 5–7). As built (#155): `voidmarch -new-season` runs `store.NewSeason`, one transaction that deletes the cleared sectors, the frontier, the Dreadnoughts' health, the unlocks and the season stats, clears every loadout and respawn charge (#433), and starts the season record now. A deleted row reads as a fresh file's: ring 1 open, the Dreadnoughts whole.

## 9. Technical architecture

### Overview

- **Server:** Go. Authoritative for the world state: enemies, bosses, frontier, player unlocks, persistence.
- **Client:** browser, HTML5 canvas, served by the Go server. Keep it simple (plain JS or TypeScript, no heavy framework needed).
- **Transport:** WebSockets.
- **Persistence:** a database for persistent state (frontier progress, Dreadnought health, player unlocks). SQLite is a good fit.

As built for the client's delivery (#227, #230, #238, #470): the server embeds the client and gzips its code, wasm, CSS and HTML. Each file has a URL with its own content hash, `/static/<path>?v=<hash>`, so a deploy changes only the URLs of the files that changed, and a returning player downloads only those. The server hashes the files once, as it starts (`internal/server/links.go`), and writes every file's hashed URL into `index.html` as an import map, which the page's Content-Security-Policy allows by its SHA-256. The browser resolves the modules' relative imports through it (`entry.js`'s `./main.js`, `main.js`'s vendor modules), so a new Phaser doesn't change `main.js`'s URL, and the client looks up every other file in it (`versioned` in `frontend/src/net/static.ts`). The server also rewrites `index.html`'s links and `style.css`'s `url()`s to the hashed URLs; a stylesheet's hash covers it as rewritten. A URL with its file's hash is served `immutable` for a year, so a return visit asks the server only for `index.html`. `index.html`, a URL without a hash or with an old one (a tab open across a deploy gets today's file), the old `/static/v/<build>/` URLs and files served from disk (`WEB_DIR`) revalidate against a content-hash ETag instead. There is no service worker (#465).

### Trust model (friends only)

Because all players are friends, **trust the client** for:
- Its own movement.
- "I got hit" detection.
- "I hit enemy X for Y damage" reports.

The server applies damage reports to enemies/bosses and broadcasts results. This avoids lag compensation complexity.

### Networking

- Server tick rate ~20 Hz (tunable). Broadcast snapshots of nearby entities.
- Client-side interpolation for other players and enemies.
- **Deterministic enemy bullet patterns:** the server sends "enemy E fires pattern P at tick T with seed S" and each client simulates the projectiles locally, instead of streaming every bullet.
- **Interest management** (#231): each player is sent only the enemies near their ship, and every boss; see *Enemies* below.

As built in milestone 2 (#3):

- **Protocol**: WebSocket at `/ws`, Protocol Buffers (`proto/voidmarch/v1/messages.proto`) in binary frames, or protobuf JSON in text frames per connection for debugging. The frames are compressed with `permessage-deflate` when the browser offers it, as Chrome and Firefox do. It keeps what it learned from earlier messages on the connection, since each snapshot is much like the last: it saves about a third of the bytes, for about 650 KB of memory per connection (#241).
- **Joining** (#560): the page opens its socket once every byte is in and the player has a name, when the strip says Getting ready. The handshake then happens while the music decodes and the game gets its graphics ready. The page says hello only once the game is ready to play, when the strip goes: the hello puts the ship in the world, so no ship flies while its player still looks at the strip. The server waits 30 s for the hello, long enough for a slow phone, and then closes the connection. If the socket closed before the game was ready, the page opens a new one at once, with no wait. The page sends only on an open socket, so a tab that another tab took over logs no error (#548). Measured on a warm reload in headless Chromium, 5 runs each, with `LAG_MS=1000` and Chrome's network latency at 2,000 ms (which delays the handshake but not the messages): the welcome came at 6.53 s instead of 6.82 s. With `LAG_MS=1000` alone, which doesn't delay the handshake, it came at about the same time (4.65 s and 4.60 s).
- **Ships**: each client sends its ship's state 20 times a second; the server keeps the latest and sends everyone a snapshot of the others every tick. Clients draw other ships 2 to 5 ticks (100 to 250 ms) in the past, blended between snapshots: the delay follows the measured jitter (the 95th percentile of how late snapshots arrive, plus a tick), and the render clock runs up to 10% slower or 5% faster to change it without a jump. When snapshots run late, a ship flies on along its velocity for up to 150 ms, and a correction from the next snapshot fades out over 100 ms (#232).
- **Shots**: a shot is one message; the server stamps it with its tick and relays it; every client simulates the projectile from that spawn (position is a pure function of spawn and age), on the same delayed timeline as the ships.
- **Enemies** (milestone 3, #4): the server runs them at the tick rate and sends their positions in each snapshot; clients draw them on the same delayed timeline, with the same extrapolation. A shot is one `EnemyFired` message (enemy, tick, seed, angle), announced 6 ticks ahead: clients animate the weapon from then, and at the tick expand the seed into bullets from the enemy's position in that tick's snapshot, with the same seeded pattern (`frontend/src/sim/patterns.ts`). Clients skip volleys from enemies more than 800 px away, which they could neither see nor be hit by. A client that sees its own shot touch an enemy sends a `Hit` (damage capped at 12); the server applies it, tells the others the shot ended (`ShotEnded`), and announces `EnemyDestroyed` when the HP runs out. Both carry the tick of the hit, so the others see them on the same delayed timeline as the shot and the enemy. Each client checks enemy bullets against its own ship. From #46 until #433 the hub also fired each volley, to check it against the companions.
- **Interest** (#231): a snapshot carries only the enemies within 1200 px of the player's ship (`sim.InterestRadius`), kept until they're past 1400 px (`sim.InterestMargin`, so one at the edge doesn't come and go every tick), plus every boss, which the maps and the boss bar show from afar. 1200 px covers a 32:9 screen's view (its half-diagonal is about 990 px) and the 800 px volley range. It does not cover every view since #475: a phone in portrait with pixel-perfect on shows 1170 x 2532 px at both resolutions (half-diagonal about 1395 px), so enemies can appear inside its top and bottom edges (#487). `EnemyFired` and `EnemyDestroyed` go only to the players who were sent that enemy in the last snapshot; `ShotEnded`, the other players, derelicts and world news still go to everyone. An enemy that leaves a player's snapshots is dropped quietly on the client, as a despawn is. `BenchmarkHub_SnapshotBytes` (`internal/game/interest_test.go`) measures the issue's world, 16 players in four groups of four and 386 Scouts over the other sectors: 7,733 bytes per snapshot (151 KiB/s per client) with every enemy, 615 bytes (12 KiB/s) with interest. Since #240 it is 4,905 bytes (96 KiB/s) and 229 bytes (4.5 KiB/s). Its Scouts stand still, with no velocity on the wire, so real snapshots are larger; the ratio is the point.
- **Snapshot size** (#240): a snapshot names each ship by its seat, a small number, and sends a seat's `PlayerInfo` (player id, name, color, owner, squadron, loadout) and an enemy's `EnemyInfo` (kind, faction, a boss's full health) only when that client doesn't have it yet, or it changed. So a player joining or reconnecting gets them all in their first snapshot, an enemy back in a player's interest comes with its info again, and a seat another ship takes over comes with the new ship's. Positions and velocities go as whole numbers of 1/8 px and 1/8 px/s, and angles of 1/4096 of a turn (`internal/wire/fixed.go`). `TestSnapshot_Size` measures a busy snapshot, 15 other ships and 180 enemies near, with every ship moving and player ids of 16 hex digits: 7,033 bytes before, 3,578 after; with 386 enemies, 13,198 before and 7,319 after. The first snapshot, with every info, is 5,450 and 10,069 bytes.
- **One message per tick** (#242): the server sends each client one WebSocket message a tick, holding everything for it since the last one, in order, up to and including the tick's snapshot (a `Batch`; a lone snapshot goes as it is). The connection's writer cuts them at the snapshot, so the hub's order, send queue and drop rule stay as they were. An event the hub makes between ticks, such as a relayed shot or a squadron answer, waits for the next snapshot, at most 50 ms; it carries its tick, and the client draws it on the delayed timeline. `TestNextFrame_ATickIsOneFrame` measures one client: in the busy world of `TestSnapshot_Size`, 2.9 messages a tick (up to 17) became one; in a fight of 16 players, 15 of them firing auto cannons, 7.7 (up to 22) became one. The bytes stay about the same; each message less saves its own TLS record and often its own TCP packet, and one `onmessage` call in the browser.
- **Players**: name and token in the database (#76); a client whose token the server doesn't know sets it aside in a list of the newest 5 set-aside keys, this one included, and asks the server whether it knows any of them (`POST /api/players/known`, #581): it joins with the newest one the server knows, and otherwise asks for a name again, so a player keeps their account when the server ran with the wrong database for a while. At most 16 players; a player silent for 10 s is removed (a hidden tab keeps sending, #57); a client too slow to keep up is dropped rather than slowing the others. A player plays through one connection at a time: a second tab with the same token takes over, and the server closes the first with code 4002, on which that tab stops reconnecting and waits behind a "Play here" screen (#353).
- **Which build runs** (#442): the bottom right names it, so a player or a tester can say what they played. Staging and production show their version, the tag they were deployed from (`v1.2.0`, or `v1.2.0-rc.1` on staging); a pull request's preview shows its number and the commit (`pr-578 f6d3684`); development, test and any other server show the commit (`5b441bf`). `APP_ENV` is `production` on every deployed server, so `deploy.sh` tells each one where it runs with `DEPLOY_ENV`, `PR_NUMBER` and `RELEASE_TAG` in its unit, and `/version` gives them beside the version and the commit. The page reads `/version` while it loads and makes the text then (`frontend/src/net/versionlabel.ts`); if the read fails, there is no label. A tab open across a deploy that changes only the server keeps the label it read.
- **A new version** (#462): a tab open across a deploy reconnects with the old client, which may not understand the new server. So the server names the client it serves: its build id is the hash of `index.html` as linked, which names every file by its hash (`internal/server/links.go`). The server writes the id into the page's `<meta name="voidmarch-build">` and sends it in every `Welcome`. When the two differ, the page shows "New version. Loading it now…" in the announcement banner for 2 seconds and reloads (`frontend/src/net/version.ts`). Any change to a client file does this, and a deploy that changes only the server reloads nobody. The page remembers the id in `sessionStorage` before it reloads, so it reloads at most once for each id; if the browser refuses storage, it plays on. A hidden tab waits until it is visible, since a hidden page can't start the game. A reload leaves fullscreen and lets the mouse go, and the sound may wait for the next click; only the changed files are downloaded. A server whose files can change while it runs (`WEB_DIR`) sends no id, and the page doesn't compare. A page from before #462 doesn't have this code, so it plays on with the old client until it is reloaded by hand.

### Persistent state (at minimum)

- Players: id, name, token, unlocked parts, current loadout.
- Frontier: which rings are unlocked, current season.
- Dreadnoughts: the share of health left per faction, last update time (for regeneration).

Enemies roaming the world do not need to be persisted; respawn them on server start.

As built (#76): a SQLite file (`DB_PATH`, `internal/store`, the pure Go `modernc.org/sqlite` driver) with embedded migrations. It holds players (id, name, a hash of the token, the loadout columns, created and last-seen times), and their unlocks (part and tier, filled from #77). Until #433 it also kept the hangar of companion ships (migration 011 drops it). Registrations are limited to 20 a minute per address, more than a full server, since friends on one network share an address, and a name never used to play is deleted after a day (#19). Behind a reverse proxy, `TRUSTED_PROXY_IPS` makes the limit count the client in the proxy's `X-Forwarded-For`.

### Identity

- Friends only: a player picks a name on first visit, the server issues a token stored in the browser. No passwords.

### Frame rate on modest hardware (#143)

The game is played on laptops, so the effects are built to stay cheap at 120 Hz on an integrated GPU (a Ryzen 5 7640U with Radeon 760M was the measure) without looking any different:

- **Bloom** runs its threshold and blur at half the screen's size (`frontend/src/scenes/resample.ts`); only the halo layer is smaller. Since #234 the threshold runs in the halving pass and the blend adds the half-size halo back smoothly, without a full-size pass between; it rounds as the dropped passes stored, so the glow differs by at most 1/255 on under 1% of the pixels.
- **The enemy-fire glow** is baked once at boot (`frontend/src/glow.ts`), not filtered every frame.
- **The vignette** is a stretched overlay of black at the filter's darkness (`frontend/src/vignette.ts`), drawn on the HUD camera over the bloomed world.
- **Engine trails** (#605): a thrusting player's ship leaves a copy of its own engine flame every 5 px it flies, which fades and shrinks over 0.32 s, drawn under the ships and the bullets. Enemies leave none, so their bullets stay easy to see. The trails follow Effects. There is one particle emitter per engine, made at boot (`frontend/src/scenes/trails.ts`). With 16 ships thrusting they cost about 0.15 ms of script time per frame, and no frames.
- **The minimap** redraws its markers ten times a second while the full map is closed. Its hexagons are drawn into a texture, redrawn only when they look different (#265): Phaser re-tessellates every shape of a Graphics every frame.
- **The sector edges and the closed sectors' shade** in the world are drawn only for the sectors near the view, and redrawn when those or the frontier change (#265).
- **Settings** (#145): a screen on F2 (Esc until #408) holds the options that were single keys: sound, music, controls, rotation, effects, a 60 fps cap and rendering at CSS pixels instead of device pixels, and later the mouse lock (#408) and the one-time hints (#410). It opens only when no other screen, the map or the join screen is up, and the ship holds still under it, as under the victory screen. Sound and Music are volumes (#437), each with a slider (#438): a drag moves it in steps of 5%, and the change is heard while it moves. A click or tap beside the slider only picks the row. Enter or Space steps a volume down by 5%, from 100% to 5%, then off, then back to 100%, and right and left step it up and down by 5%, stopping at the ends. The browser's own slider works with a mouse, with touch and with a screen reader. Sound scales the sound effects and the engine, and Music the music, each on its own (@starquake: "Split them"); at off that part plays nothing. An old save's on and off load as 100% and off, and its sound off loads the music as off too, since the old switch silenced the music. Each change applies at once and is remembered in the browser. The keys M, N, C, R, F, V and P are free again (@starquake: "we are going to use them for other stuff"). Touch has a Settings button in the top left, beside the fullscreen switch.
- **Software rendering** (#234): where WebGL draws on the CPU (SwiftShader, llvmpipe, Microsoft Basic Render, read from WebGL's renderer name), effects start off, since the bloom costs about 40% of each frame there. Only the default changes: effects the player picked in the settings win, and every device with a GPU, or without WebGL, starts with them on. It was the first automatic downgrade (#143 has none), for devices that run the game at about 22 fps; Auto (#601, below) came next.
- **Auto** (#601): Effects and Resolution start on Auto (@starquake: "default effects and resolution to auto and turn off effects or lower resolution in a sane way when 60fps can not be achieved"). When the game is slow, Auto turns them down by itself, one step at a time: on a screen above 1080p first the resolution, then the effects; at 1080p or lower only the effects. What the player picks always wins. The rules are in `frontend/src/sim/autoquality.ts`.
  - **Slow** is under 90% of 60 frames a second over 15 seconds of play. The longest 1% of frames, and any frame over a second, are left out, so one hitch never counts. On a display or browser that shows fewer than 60 by itself, such as a battery saver at 30, it is 90% of that. The display's own rate is measured from the time the page opens (`frontend/src/entry.ts`): for each 2 seconds, the frame time the fastest tenth of the frames reach, keeping the fastest result, so loading and a slow game don't lower it.
  - **What doesn't count:** the first 10 seconds of play (from the first frame that counts, so after the intro and the squadron screen), 2 seconds after a resize, a hidden tab, a window without focus, and an open screen. Auto does nothing when the game's own work fills more than 75% of a frame, since fewer pixels don't help then. A change to Effects or Resolution, by Auto or the player, starts the 15 seconds again.
  - **The lower resolution** keeps the zoom a whole number: the lower whole zoom whose canvas comes nearest to 1080p in pixels, stretched by the browser. So 1440p and 4K draw 1920x1080, and a 3440x1440 ultrawide 2580x1080; every art pixel keeps one size, and the view stays the same (`autoLowZoom` in `frontend/src/sim/zoom.ts`). At 1440p the browser stretches the canvas by 4/3, which makes a few lines in the canvas texts a pixel thicker; they still read well, and 1280x720 did not (#601's comments). The player's own low stays one canvas pixel per CSS pixel.
  - **The change waits for a calm moment**, since it costs a long frame: a screen open, the ship down, or no enemy within 640 world pixels. On an Apple M2 Max at 2560x1440 and at 3840x2160, in Chrome at 60 Hz, the frame that changes it keeps the browser busy for 51 to 61 ms (its Long Animation Frames timing), so the picture stops for about three frames. The game's own frame time in the debug report shows 37 to 47 ms of it, and the frame times the browser gives `requestAnimationFrame` show only one 33 ms gap, since they are the times the frames were planned for. Headless Firefox ran too unevenly to single out the change. The effects go at once.
  - **The player is told** with a notice for each step, and the settings show what Auto does now, such as "auto (low)". A click or the right arrow goes from Auto through each value and back to Auto, and the left arrow goes the other way. A step is never undone during play. The browser remembers it for 7 days, until the graphics card changes, or until the player picks Auto again for that row. Where WebGL draws in software Auto takes no step, since #234 already starts the effects off there, and without WebGL it takes none either. Each step goes into the debug report.
  - **Trying it:** on a development server, `?slow=30` counts every frame as at least 1/30 s and pretends a graphics card, so Auto acts on any computer, also on CI's software WebGL and on CI's Firefox, which draws without WebGL (`frontend/e2e/autoquality.spec.ts`). A frame counted longer than it took fills the 15 seconds sooner.
  - An old save's Resolution "full" loads as Auto, and its "low" stays low. Effects the player picked stay picked.
- **Measuring:** the debug state and the HUD carry the average and worst frame time of the last second, and the GPU's time per frame where the browser offers `EXT_disjoint_timer_query`.
- **The stutter recorder** (#481, `frontend/src/stutters.ts`) is always on from the start of play, and keeps its last 200 events. A long frame (over twice the average of the second before it, and at least 25 ms) comes with what happened in it and the two frames before it: texts drawn again (by their size, never their words), textures sent to the GPU, shaders built, objects added, a part fitted, a screen opened, sounds and messages. In Chrome it also gets the browser's Long Animation Frames account of the scripts. A late snapshot (more than two ticks after the last) comes with how long others were flown on along their velocity, and with the length of any long frame in the gap, since that much of the wait was the page, not the network. F9, or *Copy debug report* in the settings, copies the report as JSON, with the browser, the screen and the settings. The server logs a `late tick` warning when a tick's work takes longer than its 50 ms. Chrome's network throttling does not slow WebSocket messages, so a slow connection is tested with #168's setting.

## 10. Go conventions

- Prefer the **standard library**; use a third-party library only when it really is a better option (e.g. a WebSocket library, since the stdlib has no WebSocket server; an SQLite driver).
- Idiomatic Go following the Google Go Style Guide: <https://google.github.io/styleguide/go/> and the standard library's style.
- Use one of the official module layouts: <https://go.dev/doc/modules/layout> (a server project: `cmd/` for the binary, `internal/` for packages).
- Always handle errors. Never shadow `err`. Always wrap errors when returning them (`fmt.Errorf("...: %w", err)`).
- Tests with real databases (e.g. a temporary SQLite file), not mocks, unless mocking is the only option.
- Test assertion style:

```go
if got, want := err.Error(), "error creating question"; !strings.Contains(got, want) {
	t.Errorf("err.Error() = %q, should contain %q", got, want)
}
```

## 11. Milestones

1. **Single-player sandbox:** canvas client, one ship flying with WASD + mouse aim + shooting, parallax background, nearest-neighbor rendering of Void sprites.
2. **Multiplayer movement:** Go server with WebSockets, several browsers see each other fly and shoot.
3. **Enemies:** Kla'ed fodder (Scout, Fighter) spawned by the server, killed by players, destruction animations.
   - **Companion ships** (§13) followed, in slices alongside milestones 2–6, and were removed in #433.
4. **Health, downed state, revive, respawn.**
5. **Pickups and loadouts:** part drops, permanent unlocks, loadout changes (at the home planet then, anywhere since #191), persistence.
6. **Encounter boss:** Kla'ed Frigate with player-count scaling.
7. **Siege boss:** Kla'ed Dreadnought with persistent health and regeneration; unlock ring 2.
8. **Rings 2 and 3:** Nairan and Nautolan factions, tinted backgrounds.
9. **Season end and reset.**
10. **Later:** escort missions (#11). Asteroid mining was dropped there.

Sound and music arrived with the sandbox (#14), ahead of the milestones: Kenney's Sci-Fi Sounds for effects and Foozle's Explorer Chiptunes for music. #187 replaced the music with Juhani Junkala's 5 Chiptunes (Action), one track for each place.

## 12. Open questions

- Stats for each weapon, engine and shield.
- ~~Do personal unlocks reset at season end?~~ Yes, so a friend who missed a weekend isn't behind (#10 decision 6).
- ~~Dreadnought health and regeneration numbers~~: scaling with the players near it (#132), sized from the measured damage rate to about 20 minutes alone and 15 for twelve (#223).
- Map size and how rings are separated.
- ~~Sound and music~~: decided in #14 (Kenney Sci-Fi Sounds, Foozle Explorer Chiptunes and Eerie Space Music, all CC0); the music has been Juhani Junkala's 5 Chiptunes (Action), CC0, since #187.

## 13. Squadrons and derelicts

Companions, AI-flown wingmates from a shared hangar, flew from #26 to #433. Play-tests showed the game works with friends alone (@starquake: "It was fun with 4 and it'll probably be fun with 16."), so they were removed, with the hangar, `POOL_START`, the G key and the Summon button. All 16 seats are for players. The protocol's companion messages and fields are reserved.

### Derelicts

As built (#52), a derelict waits beside every Frigate, 160 px below it and towed along on its patrol, from the moment the Frigate spawns (#114): the Main Ship's "very damaged" hull, grayed, labeled "SHIP NEEDS HELP" with the time left (#606; "DERELICT" before).

- **Held:** while any enemy is within 600 px it is held: a darker hull, "SHIP NEEDS HELP · n GUARDS" counting the enemies near (#606), no timer and no rescue. The first time none is near it is freed, for good, and its 2 minutes start. A Frigate spot has one derelict at a time: a Frigate that comes back brings a new one only once the last is rescued or gone.
- A player hovering within 100 px for 5 s rescues it, the way a revive works. A bar under the label shows the progress, which drains when nobody is near. The rescue counts in the season stats. The notice of who rescued it has the saved ship's thanks on a second line (#656), such as "I was only parked here." or "Tell nobody I ran out of fuel.". The server's tick in the message picks one of six, so everyone reads the same one. The notice stays 6 s, and the others 4 s. On a low screen, notices move to the top edge while the news shows, so it doesn't cover them (#656). Until #433 a rescue added a ship to the hangar.
- **A rescue earns respawn charges** (#433): every player whose own ship is up within 100 px when it completes gets one, whoever finished it, up to 3 (`sim.MaxRespawnCharges`). A downed ship gets none. Charges are kept until used, across sessions (`players.respawn_charges`, migration 010), and a new season sets them to 0. The server sends the count in `Welcome` and in `RespawnCharges` when it changes, to that player only, just before the rescue, so that player's rescue notice says "respawn charge 2 of 3". A rescue at 3 still counts in the standings.
- An unrescued derelict drifts off 2 minutes after it was freed.
- **It teleports away** either way, rescued or drifting off (#190): the Main Ship's Invincibility Shield, tinted blue, closes round the hull, then hull and shield turn light blue and shrink into a flash that collapses to a point, over 1.2 s, with Kenney's `laserLarge_002` heard within about a view. The client needs no message for it: a derelict missing from a later snapshot has left.
- A map can also mark derelict spots that always have one waiting; only the E2E map uses them today.

### Squadrons

As built (#42), from @starquake's "We need some more mechanics around the groups":

- **Everyone flies in a squadron** of at most 4 players. On joining, a player picks a squadron with room on the join screen, or starts a new one. With nothing to pick, they start their own, so 16 solo players make 16 squadrons.
- **Greek names**, the first free one: Alpha, Beta, Gamma… An emptied squadron frees its name.
- **The join screen** says in two short lines what a squadron is, and to join your friends when unsure (#606). It lists the squadrons with room, the most players first, with seat marks. Full squadrons are only named. The last squadron flown is picked, and Enter joins it.
- **Moving squadron** (#45): only while down (decision 3), C, or the down panel's Squadron button on touch, reopens the join screen. It lists the player's own squadron too, marked as theirs with Stay; Stay, Esc, C or a tap beside it closes it without moving, and so does a revive. While flying, C does nothing. A move follows the joining rules, and a toast says where they moved.
- **The HUD** names the squadron and has a card for each squadmate (#526), and players' labels show their squadron.
- **Reasons to fly together** come with health and loadouts: shared part drops (#6); respawning next to a squadmate, faster revives between squadmates and a shield bonus flying together (#5).
