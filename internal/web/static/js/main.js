// src/main.ts
import Phaser18 from "./vendor/phaser.js";

// src/sim/rules.gen.ts
var WEAPONS = ["autoCannon", "rockets", "bigSpaceGun", "zapper"];
var ENGINES = ["base", "bigPulse", "burst", "supercharged"];
var SHIELDS = ["front", "frontAndSide", "round", "invincibility"];
var ENEMY_KINDS = ["scout", "fighter", "frigate", "dreadnought", "bomber", "torpedo", "support", "battlecruiser"];
var ENEMY_FACTIONS = ["klaed", "nairan", "nautolan"];
var PROJECTILE_KINDS = ["autoCannon", "rockets", "bigSpaceGun", "zapper", "klaedBullet", "klaedBigBullet", "klaedRay", "klaedWave", "nairanBolt", "nairanRay", "nautolanBullet", "nautolanSpinningBullet", "nairanRocket", "nairanTorpedo", "nautolanBomb", "nautolanWave", "nautolanRay", "klaedTorpedo", "shard"];
var FACTIONS = ["own", "remote", "enemy"];
var DEFAULT_LOADOUT = { weapon: "autoCannon", engine: "base", shield: "front", weaponTier: 0, engineTier: 0, shieldTier: 0 };
var TICK_RATE = 60;
var TICK_SECONDS = 1 / TICK_RATE;
var SECTOR_RADIUS = 990;
var GRID_RINGS = 3;
var WORLD_APOTHEM = 5445;
var WORLD_EDGE_BAND = 200;
var DERELICT_HOLD_RADIUS = 600;
var SHIP_RADIUS = 12;
var MAX_DAMAGE = 3;
var RESPAWN_DELAY = 3;
var MAX_RESPAWN_CHARGES = 3;
var REVIVE_RADIUS = 100;
var HOME_SPAWN_Y = 160;
var RESPAWN_SPACING = 40;
var RAM_DAMAGE = 2;
var SHARD_DAMAGE = 2;
var TIER_NAMES = ["", "Super", "Mega", "Hyper"];
var MAX_TIER = 3;
var PICKUP_REACH = 24;
var SHIELD_STATS = {
  front: { coverage: 1.5707963267948966, strength: 3, recharge: 5 },
  frontAndSide: { coverage: 3.141592653589793, strength: 2, recharge: 5 },
  round: { coverage: 6.283185307179586, strength: 1, recharge: 3 },
  invincibility: { coverage: 6.283185307179586, strength: 3, recharge: 12 }
};
var ENGINE_STATS = {
  base: { acceleration: 900, maxSpeed: 220, drag: 3.5 },
  bigPulse: { acceleration: 520, maxSpeed: 300, drag: 1.2 },
  burst: { acceleration: 1700, maxSpeed: 185, drag: 7 },
  supercharged: { acceleration: 1200, maxSpeed: 270, drag: 2 }
};
var WEAPON_STATS = {
  autoCannon: {
    interval: 0.13,
    charge: 0,
    damage: 1,
    speed: 520,
    lifetime: 0.9,
    muzzles: [{ forward: 9, right: -10.5 }, { forward: 9, right: 10.5 }],
    alternate: true
  },
  rockets: {
    interval: 0.4,
    charge: 0,
    damage: 3,
    speed: 140,
    lifetime: 1.5,
    muzzles: [{ forward: 7, right: -12 }, { forward: 7, right: 12 }],
    alternate: true
  },
  bigSpaceGun: {
    interval: 0.9,
    charge: 0.45,
    damage: 12,
    speed: 300,
    lifetime: 0.5,
    muzzles: [{ forward: 16, right: 0 }],
    alternate: false
  },
  zapper: {
    interval: 0.24,
    charge: 0.1,
    damage: 2,
    speed: 430,
    lifetime: 0.75,
    muzzles: [{ forward: 15, right: -11 }, { forward: 15, right: 11 }],
    alternate: false
  }
};
var ENEMY_RADIUS = {
  klaed: {
    scout: 11,
    fighter: 12,
    frigate: 19,
    dreadnought: 44,
    bomber: 16,
    torpedo: 20,
    support: 14,
    battlecruiser: 40
  },
  nairan: {
    scout: 11,
    fighter: 14,
    frigate: 21,
    dreadnought: 44,
    bomber: 16,
    torpedo: 20,
    support: 15,
    battlecruiser: 40
  },
  nautolan: {
    scout: 15,
    fighter: 15,
    frigate: 20,
    dreadnought: 44,
    bomber: 14,
    torpedo: 19,
    support: 16,
    battlecruiser: 40
  }
};
var RING_FACTIONS = ["klaed", "klaed", "nairan", "nautolan"];
var FRIGATE_REACH = 800;
var FRIGATE_SHIELD = 20;
var DREADNOUGHT_SHIELD = 120;
var BATTLECRUISER_SHIELD = 60;
var WIRE_UNITS_PER_PIXEL = 8;
var WIRE_UNITS_PER_TURN = 4096;
var LAYOUT = {
  ticks: 0,
  alpha: 1,
  shipX: 2,
  shipY: 3,
  shipVX: 4,
  shipVY: 5,
  shipAngle: 6,
  shipThrusting: 7,
  shipCooldown: 8,
  shipCharging: 9,
  shipNextMuzzle: 10,
  shipDamage: 11,
  shipRotationSnap: 12,
  shipWeapon: 13,
  shipEngine: 14,
  shipShield: 15,
  shipShieldCharge: 21,
  shipSinceHit: 22,
  shipDownFor: 23,
  shipRevive: 24,
  shipWeaponTier: 25,
  shipEngineTier: 26,
  shipShieldTier: 27,
  previousX: 16,
  previousY: 17,
  shots: 18,
  charges: 19,
  expired: 20,
  projectileCapacity: 256,
  poolOffset: 28,
  projectileSize: 9,
  projectileActive: 0,
  projectileKind: 1,
  projectileFaction: 2,
  projectileX: 3,
  projectileY: 4,
  projectileAngle: 5,
  projectileAge: 6,
  projectileShotId: 7,
  projectileShard: 8,
  shotsOffset: 2332,
  shotSize: 6,
  shotId: 0,
  shotWeapon: 1,
  shotMuzzle: 2,
  shotX: 3,
  shotY: 4,
  shotAngle: 5,
  chargesOffset: 2392,
  expiredOffset: 2397,
  expiredSize: 6,
  expiredKind: 0,
  expiredFaction: 1,
  expiredX: 2,
  expiredY: 3,
  expiredShotId: 4,
  expiredSlot: 5,
  stateSize: 3933,
  maxTargets: 128,
  targetSize: 4,
  shipTargetSize: 5,
  bumpSize: 8,
  scratchSize: 1024
};
var CAPTAINS = [
  { fleet: "klaed", name: "Ja'nokh Vi'zzar", title: "Warlord of the First Ring" },
  { fleet: "klaed", name: "Ba'rrak Wa'rmokh", title: "Breaker of Shields" },
  { fleet: "klaed", name: "E'rrok Gi'zrakh", title: "Eater of Hulls" },
  { fleet: "klaed", name: "Pi'thakh Kra'akh", title: "Picker of Wrecks" },
  { fleet: "klaed", name: "Sv'enn Ver'dinkh", title: "Burner of a Hundred Ships" },
  { fleet: "klaed", name: "Bo'bbokh Gra'vvak", title: "Loudest Gun in the Fleet" },
  { fleet: "nairan", name: "Yostan Naktiri", title: "Ambassador of Bad News" },
  { fleet: "nairan", name: "Thysian Damaran", title: "Keeper of the Force Field" },
  { fleet: "nairan", name: "Rhienar Sybaran", title: "Your Host for This Defeat" },
  { fleet: "nairan", name: "Abramar Balkiri", title: "Collector of Derelicts" },
  { fleet: "nautolan", name: "Ernosto Solun", title: "Older Than the Void" },
  { fleet: "nautolan", name: "Olvero Wermulon", title: "Survivor of Nine Wars, Bored by All" },
  { fleet: "nautolan", name: "Tomolotan Schoonolan", title: "Counter of Lost Pilots" },
  { fleet: "nautolan", name: "Iddolan Havingul", title: "Guard of the Last Ring, Again" },
  { fleet: "nautolan", name: "Kaimo Tellun", title: "Woken Up for This" }
];
var CAPTAIN_LINES = {
  klaed: [
    [
      "{number} of you? I expected a challenge.",
      "Only {number}? My gunners will fight over you!",
      "{number} little ships! Line up! I HATE aiming!",
      "{number} of you? Out of my space! NOW!",
      "Look! {number} ships and not one plan!",
      "Just you? Did nobody else dare?",
      "One ship? I had a bigger breakfast!",
      "Alone? HA! Are you brave, or lost?",
      "You came alone? Great! No witnesses!",
      "One of you, and ALL my guns! I love math!",
      "Seen {traitor}? That traitor flies for the Nairan now!",
      "If you meet {traitor}, shoot twice! From me!",
      "{traitor} left us for the Nairan! They have better snacks!"
    ],
    [
      "{name} has left the chat.",
      "HA! Bye, {name}! Mind your head!",
      "{name} flew right into that one!",
      "Hey! Who parked {name} there?",
      "Did you see that, {name}? No? I did!",
      "{downs} ships down this season! I LOVE my job!"
    ],
    [
      "{name} again? HA! I drew a target there for you!",
      "{name}! Back so soon? BOOM! Again!",
      "{name}! Dodge LEFT! No, the OTHER left!",
      "Stop it, {name}! My belly hurts from laughing!",
      "I should name a gun after {name}!"
    ],
    [
      "I didn't even use the big gun.",
      "Who wants to fight me? Nobody? HA!",
      "That was it? I did not even stand up!",
      "{number} down! Somebody sweep this up!",
      "Quiet at last! I can hear my own engine!"
    ],
    [
      "Bye! I'll just heal a little.",
      "HA! Run! Best move you made all day!",
      "Come back! I was not done shouting!",
      "Your engines work better than your guns!",
      "Go! Tell your friends who won!"
    ],
    [
      "That was my good side!",
      "HEY! I just had that painted!",
      "Stop shooting! I said STOP!",
      "That smoke is normal! It is ALWAYS there!",
      "I am not losing! I am resting my shield!"
    ],
    [
      "Tell nobody about this.",
      "You win! But I was LOUDER!",
      "My ship! My big, loud, beautiful ship!",
      "Who put all those holes in my ship?",
      "This is not over! Oh. Yes, it is."
    ]
  ],
  nairan: [
    [
      "Ah, {number} guests. Please form a line to lose.",
      "Welcome. {number} guests, and no manners.",
      "{number} ships, and not one good pilot. How brave.",
      "How kind of you to come. I will miss the {number} of you.",
      "Do come in. I cooked defeat for {number}.",
      "Only you? I set the table for more.",
      "You came alone? How sweet. And how short.",
      "One guest. I shall try not to yawn.",
      "Were your friends busy? I do understand.",
      "Just you. Then I need only one napkin.",
      "{traitor} came to us from the Kla'ed. So very loud.",
      "Do forgive the noise. {traitor} is new with us.",
      "We have {traitor} on loan. We kept the receipt."
    ],
    [
      "{name} is leaving us early. Such a shame.",
      "Thank you for your visit, {name}.",
      "Oh dear, {name}. Was that the plan?",
      "Hold still, {name}. Ah. You already do.",
      "{name}, I did say mind the bullets.",
      "{downs} ships down this season. You are all so generous."
    ],
    [
      "{name} again? I kept your parking spot warm.",
      "{name} again. You must like it down there.",
      "Practice makes perfect, {name}. Do keep practicing.",
      "Once more, {name}? You are too kind.",
      "{name}, you really do not have to do this for me."
    ],
    [
      "All finished? I had only just started.",
      "Please, do not get up for me.",
      "So quiet. So tidy. So lovely.",
      "I hope you enjoyed that. I did.",
      "Thank you for coming. Do mind the wrecks."
    ],
    [
      "Leaving so soon? You forgot to win.",
      "Thank you for flying so slowly.",
      "Do come again. Bring better luck.",
      "Goodbye. I shall polish this tiny scratch.",
      "A wise choice. Your first one today."
    ],
    [
      "How rude. I was still talking.",
      "Please stop. Think of my carpet.",
      "Ah. So you do know which button shoots.",
      "May I suggest a short break?",
      "That was quite unnecessary."
    ],
    [
      "Well played. I hated every moment.",
      "How embarrassing. Please look away.",
      "I would like to make a complaint.",
      "You win. Do not be smug about it.",
      "Do save the good plates. Goodbye."
    ]
  ],
  nautolan: [
    [
      "{number} ships. Fine. Let us get this over with.",
      "{number} of you. I was having a nap.",
      "Yes, yes. {number} heroes. It is always heroes.",
      "{number} this time. It will not help.",
      "Oh good. {number} more to forget.",
      "One ship. I will not even sit up.",
      "Just you? I will use half an eye.",
      "You came alone. That never ends well.",
      "Oh. A visitor. Do not touch anything.",
      "One ship. They do not even try now."
    ],
    [
      "There goes {name}. What a surprise.",
      "Good night, {name}.",
      "{name} found a bullet. It happens.",
      "{name} is down. Somebody write it in the book.",
      "{name} gets to lie down. I have to work.",
      "{downs} ships down this season. I still feel nothing."
    ],
    [
      "{name} again. Did we not just do this?",
      "Again, {name}? I am too old for this.",
      "Down again, {name}. You sleep more than I do.",
      "{name} again. Wake me when it is somebody new.",
      "I saw that coming, {name}. You did not. Again."
    ],
    [
      "Silence. Finally.",
      "Is that all? Good. Back to my nap.",
      "It always ends like this.",
      "Done already? My tea is still hot.",
      "All gone, the {number} of you. Turn off the lights."
    ],
    [
      "Leaving? Good. Close the door.",
      "Go. I will be here. I am always here.",
      "You run. I rest. A good day.",
      "Come back in a hundred years.",
      "Oh, is it over? I was not looking."
    ],
    [
      "Hm. I felt that one.",
      "Now I have to wake up. I hate that.",
      "That part was old anyway.",
      "Shooting at an old ship. Shame on you.",
      "Interesting. That is a new hole."
    ],
    [
      "Finally. I can sleep.",
      "Well. That is new.",
      "I wanted to retire anyway.",
      "So that is how it ends. I was close.",
      "Do not wake me up again."
    ]
  ]
};

// src/sim/tuning.ts
var VIEW_WIDTH = 640;
var VIEW_HEIGHT = 360;
var VOLUME_STEP = 5;
var ROTATION_SNAP_STEPS = 16;
var ASTEROID_SEED = 20260927;
var ASTEROID_COUNT = 60;
var ASTEROID_CLEAR_RADIUS = 260;
var ENEMY_VOLLEY_RANGE = 800;
var ENEMY_SOUND_RANGE = 400;
var BOSS_FALL_SHAKE_RANGE = 500;
var BOSS_FALL_SHAKE_MS = 400;
var BOSS_FALL_SHAKE_INTENSITY = 6e-3;
var ENGINE_MIX_STEP = 0.01;
var ENEMY_FIRE_GLOW_COLOR = 4172031;
var BOMBER_WARN_TINT = 2053248;
var ENEMY_FIRE_GLOW_STRENGTH = 6;
var ENEMY_FIRE_GLOW_QUALITY = 3;
var ENEMY_FIRE_GLOW_DISTANCE = 4;
var REPAIR_LINE_COLOR = 6217822;
var REPAIR_LINE_ALPHA = 0.35;
var REPAIR_LINE_WIDTH = 1;
var TIER_COLORS = [void 0, 5951999, 13073919, 16763196];
var PICKUP_BLINK_BEFORE = 10;
var PICKUP_LABEL_OFFSET = 20;
var PICKUP_PULSE_MS = 1e3;
var PICKUP_PULSE_STRENGTH = 3;
var PICKUP_PULSE_WHITEN = 0.6;
var PICKUP_GLOW_STRENGTH = 6;
var PICKUP_GLOW_QUALITY = 12;
var PICKUP_GLOW_DISTANCE = 6;
var PICKUP_USELESS_ALPHA = 0.45;
var SECTOR_LINE_COLOR = 14219519;
var SECTOR_LINE_ALPHA = 0.25;
var SECTOR_VIEW_MARGIN = 64;
var MISSION_COLOR = 16765562;
var MISSION_CSS = "#ffd27a";
var MISSION_ARROW_SIZE_PX = 24;
var MISSION_ARROW_MARGIN_PX = 44;
var MISSION_LABEL_OFFSET = 1.4;
var EDGE_ARROW_HUD_GAP_PX = 6;
var EDGE_ARROW_STEP_PX = 2;
var MAP_DEPTH = 10;
var TOUCH_BUTTON_DEPTH = 1e3;
var TOUCH_LABEL_DEPTH = 1001;
var EDGE_ARROW_DEPTH = 1002;
var CROSSHAIR_DEPTH = 2e3;
var MAX_CARDS = 3;
var NOTICE_MS = 4e3;
var MISSION_BANNER_MS = 6e3;
var MISSION_BANNER_Y = 0.22;
var MISSION_BANNER_ALPHA = 0.6;
var MISSION_BANNER_BORDER_PX = 1;
var NEW_VERSION_NOTICE_MS = 2e3;
var HINT_MS = 2e4;
var MAP_HINT_AFTER_MS = 2e4;
var HINT_GAP_MS = 2e4;
var HINT_RETURN_MS = 2e3;
var HINT_READ_MS = 4e3;
var HINT_BELOW_SHIP = 46;
var ATTACK_REMINDER_SECONDS = 60;
var DEV_SHORT_ATTACK_SECONDS = 45;
var EVENT_COLOR = 16734794;
var HELP_COLOR = 9427199;
var JOIN_EVENT_WAIT_MS = 3e4;
var DIM_COLOR = 9081760;
var DIM_CSS = "#8a93a0";
var UI_FONT_NAME = "Exo 2";
var HEADING_FONT_NAME = "Orbitron";
var UI_FONT = `'${UI_FONT_NAME}', sans-serif`;
var HEADING_FONT = `${HEADING_FONT_NAME}, sans-serif`;
var MINIMAP_WIDTH_PX = 170;
var MINIMAP_INSET_PX = 96;
var FULL_MAP_HEIGHT_PX = 470;
var MAP_MARGIN_PX = 10;
var MAP_HOME_COLOR = 3108764;
var MAP_CLEARED_COLOR = 2910780;
var MAP_HOSTILE_COLORS = [9056304, 9056304, 7218726, 5643549];
var MAP_FILL_ALPHA = 0.9;
var MINIMAP_FILL_ALPHA = 0.45;
var MAP_CLOSED_COLOR = 2763315;
var CLOSED_SHADE_ALPHA = 0.45;
var FIELD_COLOR = 16734794;
var FIELD_HOT_COLOR = 16751232;
var FIELD_STEP = 5;
var FIELD_DRAW_RANGE = 450;
var FIELD_FLARE_RANGE = 340;
var FIELD_RIPPLES = [
  { amplitude: 2.2, along: 0.05, speed: 3.1, phase: 0 },
  { amplitude: 1.2, along: 0.13, speed: -5.3, phase: 0 },
  { amplitude: 2.2, along: 0.07, speed: -4.2, phase: 1.7 },
  { amplitude: 1.2, along: 0.17, speed: 6.1, phase: 0 }
];
var FIELD_FLARE_SWELL = 2.5;
var FIELD_JITTER = 2.5;
var FIELD_STRAND_ALPHA = 0.55;
var FIELD_GLOW_ALPHA = 0.035;
var FIELD_GLOW_RADIUS = 9;
var FIELD_CORE_RADIUS = 4;
var FIELD_DOT_TEXELS = 4;
var FIELD_VIEW_MARGIN = 48;
var FIELD_SPARK_COLOR = 16765120;
var FIELD_SPARK_JUMP = 6;
var FIELD_ZAP_EVERY_MS = 600;
var FIELD_ZAP_VOLUME = 0.35;
var MAP_EDGE_COLOR = 1181712;
var MAP_PANEL_COLOR = 328458;
var MAP_PANEL_ALPHA = 0.82;
var MAP_FRIGATE_COLOR = 16739163;
var MAP_OTHER_MISSION_COLOR = 11566335;
var MAP_YOU_COLOR = 16777215;
var MAP_FLASH_MS = 300;
var RING_TINTS = [16777215, 16777215, 9429168, 9417983];
var RING_TINT_FADE_MS = 1500;
var MINIMAP_REDRAW_MS = 100;
var FPS_CAP = 60;
var AUTO_LOW_PIXELS = 1920 * 1080;
var AUTO_TARGET_FPS = 60;
var AUTO_SLOW_SHARE = 0.9;
var AUTO_WINDOW_MS = 15e3;
var AUTO_CHECK_MS = 1e3;
var AUTO_HITCH_SHARE = 0.01;
var AUTO_HITCH_MS = 1e3;
var AUTO_CPU_SHARE = 0.75;
var AUTO_WARMUP_MS = 1e4;
var AUTO_RESIZE_PAUSE_MS = 2e3;
var AUTO_MEMORY_MS = 7 * 24 * 60 * 60 * 1e3;
var AUTO_CALM_DISTANCE = 640;
var TOUCH_STICK_RADIUS_PX = 75;
var TOUCH_DEAD_ZONE = 0.2;
var TOUCH_AIM_REACH = 150;
var TOUCH_BUTTON_PX = 64;
var TOUCH_BUTTON_WIDTH_PX = 96;
var TOUCH_WIDE_BUTTON_PX = 240;
var TOUCH_BUTTON_GAP_PX = 14;
var TOUCH_EDGE_PX = 24;
var TOUCH_SETTINGS_WIDTH_PX = 136;
var TOUCH_RESPAWN_Y = 0.66;
var TOUCH_FULL_HEIGHT_PX = 700;
var TOUCH_SMALL_SHARE = 0.55;
var TOUCH_MIN_SCALE = 0.6;
var STANDINGS_TOP = 5;
var MISSION_AIM_MIN_SHOTS = 10;
var TELEPORT_CLOSE_S = 0.45;
var TELEPORT_HOLD_S = 0.15;
var TELEPORT_SHRINK_S = 0.35;
var TELEPORT_FLASH_S = 0.25;
var TELEPORT_SHIELD_START_SCALE = 2.4;
var TELEPORT_FLASH_RADIUS = 14;
var TELEPORT_COLOR = 5951999;
var TELEPORT_WHITE = 14219519;
var TELEPORT_SOUND_RANGE = 400;
var TELEPORT_DREADNOUGHT_SIZE = 128 / 48;
var PART_LIST_IDLE_MS = 2e3;
var CROSSHAIR_COLOR = SECTOR_LINE_COLOR;
var CROSSHAIR_EDGE_ALPHA = 0.55;
var VERSION_LABEL_CSS = "#8f84ad";
var VERSION_LABEL_GAP_PX = 12;
var CAPTAIN_READ_MS = 4e3;
var CAPTAIN_WAIT_MS = 12e3;
var CAPTAIN_LAST_WAIT_MS = 24e3;
var CAPTAIN_SOUND_AHEAD_MS = 150;
var CAPTAIN_PITCH_SPREAD = 0.1;

// src/sim/zoom.ts
function viewZoom(width, height, pixelPerfect) {
  const fit = Math.min(width / VIEW_WIDTH, height / VIEW_HEIGHT);
  return pixelPerfect && fit >= 1 ? Math.floor(fit) : fit;
}
function autoLowZoom(width, height) {
  const pixels = width * height;
  const full = Math.floor(Math.min(width / VIEW_WIDTH, height / VIEW_HEIGHT));
  if (pixels <= AUTO_LOW_PIXELS || full < 2) {
    return void 0;
  }
  let zoom = full - 1;
  for (let z = full - 2; z >= 1; z--) {
    if (Math.abs(pixels * z * z / (full * full) - AUTO_LOW_PIXELS) < Math.abs(pixels * zoom * zoom / (full * full) - AUTO_LOW_PIXELS)) {
      zoom = z;
    }
  }
  return { zoom, full };
}
function crosshairCell(zoom, ratio) {
  return Math.max(1, Math.round(Math.max(1, Math.round(zoom / ratio)) * ratio));
}
function textResolution(zoom) {
  return Math.max(1, Math.ceil(zoom));
}

// src/display.ts
function drawnResolution(setting, steps) {
  if (setting === "low") {
    return "low";
  }
  return setting === "auto" && steps.resolution ? "autoLow" : "full";
}
function renderSize(cssWidth, cssHeight, devicePixelRatio, resolution, pixelPerfect) {
  const dpr = Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1;
  const fullWidth = Math.max(1, Math.floor(cssWidth * dpr));
  const fullHeight = Math.max(1, Math.floor(cssHeight * dpr));
  const fullZoom = viewZoom(fullWidth, fullHeight, pixelPerfect);
  const lower = resolution === "autoLow" ? autoLowZoom(fullWidth, fullHeight) : void 0;
  if (resolution === "low") {
    return sized(cssWidth, cssHeight, 1, fullZoom / dpr);
  }
  if (lower === void 0) {
    return { width: fullWidth, height: fullHeight, zoom: 1 / dpr, ratio: dpr, cameraZoom: fullZoom };
  }
  return sized(cssWidth, cssHeight, dpr * lower.zoom / lower.full, pixelPerfect ? lower.zoom : fullZoom * lower.zoom / lower.full);
}
function sized(cssWidth, cssHeight, ratio, cameraZoom) {
  const fit = (css) => Math.max(1, Math.floor(css * ratio + 1e-6));
  return { width: fit(cssWidth), height: fit(cssHeight), zoom: 1 / ratio, ratio, cameraZoom };
}
function blankSamples(width, height) {
  const out = [];
  for (const fx of [0.3, 0.5, 0.7]) {
    for (const fy of [0.3, 0.5, 0.7]) {
      out.push({ x: Math.floor(width * fx), y: Math.floor(height * fy) });
    }
  }
  return out;
}
function allBlack(samples) {
  return samples.length > 0 && samples.every((p) => p[0] === 0 && p[1] === 0 && p[2] === 0);
}
function enlargedSize(small, output) {
  return {
    width: small.width * Math.max(1, Math.round(output.width / small.width)),
    height: small.height * Math.max(1, Math.round(output.height / small.height))
  };
}

// src/net/download.ts
async function download(url, received, fetcher = fetch) {
  const response = await fetcher(url);
  if (!response.ok) {
    throw new Error(`error downloading ${url}: ${String(response.status)}`);
  }
  const reader = response.body?.getReader();
  if (reader === void 0) {
    return new Uint8Array(await response.arrayBuffer());
  }
  const chunks = [];
  let length = 0;
  for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
    chunks.push(chunk.value);
    length += chunk.value.byteLength;
    received(length);
  }
  const body = new Uint8Array(length);
  let at2 = 0;
  for (const chunk of chunks) {
    body.set(chunk, at2);
    at2 += chunk.byteLength;
  }
  return body;
}
async function orDownload(early, url, received, fetcher = fetch) {
  return await early ?? download(url, received, fetcher);
}

// src/net/early.ts
function gameSocketUrl(location) {
  return `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws`;
}
var EarlySocket = class {
  socket;
  taken = false;
  /** token resolves once the downloads are done and the name is known; undefined to play alone, which opens nothing. */
  constructor(token, open) {
    void token.then((t) => {
      if (t !== void 0 && !this.taken) {
        this.socket = open();
      }
    });
  }
  /** The socket, once, if it was opened by now; later it opens none. */
  take() {
    this.taken = true;
    const socket = this.socket;
    this.socket = void 0;
    return socket;
  }
};

// src/net/static.ts
var STATIC = "/static/";
function fileUrls(importMap) {
  if (importMap === null || importMap === void 0) {
    return /* @__PURE__ */ new Map();
  }
  try {
    const { imports } = JSON.parse(importMap);
    if (typeof imports === "object" && imports !== null) {
      return new Map(Object.entries(imports).filter((entry) => typeof entry[1] === "string"));
    }
  } catch {
  }
  return /* @__PURE__ */ new Map();
}
var PAGE = fileUrls(typeof document === "undefined" ? void 0 : document.querySelector('script[type="importmap"]')?.textContent);
function versioned(url, urls = PAGE) {
  return urls.get(url) ?? url;
}

// src/net/versionlabel.ts
var VERSION_READ_MS = 1e4;
function text(value) {
  return typeof value === "string" && value !== "" ? value : void 0;
}
function versionLabel(info) {
  if (typeof info !== "object" || info === null) {
    return void 0;
  }
  const { deployEnv, prNumber, releaseTag, version, commit } = info;
  const shortCommit = text(commit);
  switch (deployEnv) {
    case "production":
    case "staging": {
      const tag = text(releaseTag);
      if (tag !== void 0) {
        return tag;
      }
      const release = text(version);
      return release === void 0 ? shortCommit : `v${release}`;
    }
    case "preview":
      return typeof prNumber === "number" && shortCommit !== void 0 ? `pr-${String(prNumber)} ${shortCommit}` : shortCommit;
    default:
      return shortCommit;
  }
}
async function readVersionLabel(fetcher = fetch, timeoutMs = VERSION_READ_MS) {
  try {
    const response = await fetcher("/version", { cache: "no-store", signal: AbortSignal.timeout(timeoutMs) });
    if (!response.ok) {
      return void 0;
    }
    return versionLabel(await response.json());
  } catch {
    return void 0;
  }
}

// src/sim/enemies.ts
var FACTION_NAMES = { klaed: "Kla'ed", nairan: "Nairan", nautolan: "Nautolan" };

// src/sim/loading.ts
var RULES = { key: "rules", url: `${STATIC}wasm/sim.wasm` };
var LOAD_CATEGORIES = ["ships", "enemies", "space", "sounds", "music"];
var SHIP_PREFIXES = ["hull-", "engine-", "flame-", "shield-", "weapon-", "projectile-", "pickup-"];
var CAPTAIN_FACES_KEY = "captain-faces";
var SPACE_KEYS = ["planet", "asteroid"];
function loadCategory(key) {
  if (ENEMY_FACTIONS.some((faction) => key.startsWith(`${faction}-`)) || key === CAPTAIN_FACES_KEY) {
    return "enemies";
  }
  if (SHIP_PREFIXES.some((prefix) => key.startsWith(prefix))) {
    return "ships";
  }
  if (key.startsWith("background-") || SPACE_KEYS.includes(key)) {
    return "space";
  }
  if (key.startsWith("sfx-")) {
    return "sounds";
  }
  if (key.startsWith("music-")) {
    return "music";
  }
  return void 0;
}
function loadRank(key) {
  const category = loadCategory(key);
  return category === void 0 ? LOAD_CATEGORIES.length : LOAD_CATEGORIES.indexOf(category);
}

// src/sounds.ts
var AUDIO = `${STATIC}audio`;
var both = (key, path) => ({ key, urls: [`${AUDIO}/${path}.ogg`, `${AUDIO}/${path}.mp3`] });
var SHOT_SOUNDS = {
  autoCannon: ["sfx-auto-cannon-0", "sfx-auto-cannon-1", "sfx-auto-cannon-2"],
  rockets: ["sfx-rocket-launch"],
  bigSpaceGun: ["sfx-big-space-gun-0", "sfx-big-space-gun-1"],
  zapper: ["sfx-zapper-0", "sfx-zapper-1"]
};
var EXPIRE_SOUNDS = {
  rockets: "sfx-rocket-blast",
  bigSpaceGun: "sfx-big-blast"
};
var CHARGE_SOUNDS = {
  bigSpaceGun: "sfx-charge"
};
var ENGINE_LOOPS = {
  base: "sfx-engine-base",
  bigPulse: "sfx-engine-big-pulse",
  burst: "sfx-engine-burst",
  supercharged: "sfx-engine-supercharged"
};
var SHIELD_SOUND = "sfx-shield";
var ENEMY_EXPLOSION_SOUND = "sfx-enemy-explosion";
var ENEMY_SHOT_SOUND = "sfx-enemy-shot";
var PART_SWITCH_SOUND = "sfx-part-switch";
var TELEPORT_SOUND = "sfx-teleport";
var FIELD_ZAP_SOUNDS = ["sfx-field-zap-0", "sfx-field-zap-1", "sfx-field-zap-2"];
var CAPTAIN_VOICES = {
  klaed: "sfx-captain-klaed",
  nairan: "sfx-captain-nairan",
  nautolan: "sfx-captain-nautolan"
};
var MUSIC = {
  home: "music-title-screen",
  ring1: "music-level-1",
  ring2: "music-level-2",
  ring3: "music-level-3",
  ending: "music-ending"
};
function effectFiles() {
  const files = [
    ...[0, 1, 2].map((i) => both(`sfx-auto-cannon-${i}`, `sfx/auto-cannon-${i}`)),
    ...[0, 1].map((i) => both(`sfx-zapper-${i}`, `sfx/zapper-${i}`)),
    ...[0, 1].map((i) => both(`sfx-big-space-gun-${i}`, `sfx/big-space-gun-${i}`)),
    both("sfx-rocket-launch", "sfx/rocket-launch"),
    both("sfx-rocket-blast", "sfx/rocket-blast"),
    both("sfx-big-blast", "sfx/big-blast"),
    both("sfx-charge", "sfx/charge"),
    both(ENEMY_EXPLOSION_SOUND, "sfx/enemy-explosion"),
    both(ENEMY_SHOT_SOUND, "sfx/enemy-shot"),
    both(SHIELD_SOUND, "sfx/shield"),
    both(PART_SWITCH_SOUND, "sfx/part-switch"),
    both(TELEPORT_SOUND, "sfx/teleport"),
    ...[0, 1, 2].map((i) => both(`sfx-field-zap-${i}`, `sfx/field-zap-${i}`)),
    ...ENEMY_FACTIONS.map((fleet) => both(CAPTAIN_VOICES[fleet], `captains/${fleet}`)),
    both("sfx-engine-base", "sfx/engine-base"),
    both("sfx-engine-big-pulse", "sfx/engine-big-pulse"),
    both("sfx-engine-burst", "sfx/engine-burst"),
    both("sfx-engine-supercharged", "sfx/engine-supercharged")
  ];
  return files;
}
function musicFiles() {
  return Object.values(MUSIC).map((key) => both(key, `music/${key.replace(/^music-/, "")}`));
}

// src/sim/loadout.ts
var DAMAGE_STATES = ["fullHealth", "slightDamage", "damaged", "veryDamaged"];
var damageState = (damage) => DAMAGE_STATES[Math.min(Math.max(0, Math.floor(damage)), DAMAGE_STATES.length - 1)] ?? "fullHealth";

// src/sim/parts.ts
var PARTS = [...WEAPONS, ...ENGINES, ...SHIELDS];
var PART_NAMES = {
  autoCannon: "Auto Cannon",
  rockets: "Rockets",
  bigSpaceGun: "Big Space Gun",
  zapper: "Zapper",
  base: "Base Engine",
  bigPulse: "Big Pulse Engine",
  burst: "Burst Engine",
  supercharged: "Supercharged Engine",
  front: "Front Shield",
  frontAndSide: "Front and Side Shield",
  round: "Round Shield",
  invincibility: "Invincibility Shield"
};
var PART_HINTS = {
  autoCannon: "steady and precise",
  rockets: "seek the nearest enemy",
  bigSpaceGun: "charges, then bursts into shards",
  zapper: "a zigzag beam that pierces",
  base: "balanced",
  bigPulse: "fast, but drifts",
  burst: "snappy, but slow",
  supercharged: "quick and fast",
  front: "3 charges, the front",
  frontAndSide: "2 charges, front and sides",
  round: "1 charge, all round",
  invincibility: "3 charges all round, slow to recharge"
};
function ownedParts(parts, unlocks) {
  return unlocks === void 0 ? [...parts] : parts.filter((p) => unlocks.has(p));
}
function partLabel(part, tier) {
  const name = TIER_NAMES[tier] ?? "";
  return name === "" ? PART_NAMES[part] : `${name} ${PART_NAMES[part]}`;
}
var tierColor = (tier) => TIER_COLORS[tier];
function tierCss(tier) {
  const color = tierColor(tier);
  return color === void 0 ? "#d8f8ff" : `#${color.toString(16).padStart(6, "0")}`;
}
function tierFromPickup(unlocks, part) {
  const tier = unlocks.get(part);
  if (tier === void 0) {
    return 0;
  }
  return tier + 1 < TIER_NAMES.length ? tier + 1 : void 0;
}
function withTiers(loadout, unlocks) {
  return {
    ...loadout,
    weaponTier: unlocks.get(loadout.weapon) ?? 0,
    engineTier: unlocks.get(loadout.engine) ?? 0,
    shieldTier: unlocks.get(loadout.shield) ?? 0
  };
}
var defaultUnlocks = () => /* @__PURE__ */ new Map([
  [DEFAULT_LOADOUT.weapon, 0],
  [DEFAULT_LOADOUT.engine, 0],
  [DEFAULT_LOADOUT.shield, 0]
]);
function nextPart(parts, current, unlocks) {
  const choices = unlocks === void 0 ? parts : parts.filter((p) => p === current || unlocks.has(p));
  const next = choices[(choices.indexOf(current) + 1) % choices.length];
  return next ?? current;
}

// src/sprites.ts
var ASSETS = `${STATIC}assets`;
var animationFrames = (sheet) => sheet.animation === void 0 ? Array.from({ length: sheet.frames }, (_, i) => i) : [...sheet.animation];
var still = (key, url, size) => ({
  key,
  url,
  frameWidth: size,
  frameHeight: size,
  frames: 1,
  fps: 0,
  loop: false
});
var DREADNOUGHT_CUTS = {
  klaed: {
    base: { width: 72, height: 102, frames: 1, columns: 1 },
    engine: { width: 70, height: 104, frames: 6, columns: 6, animation: [0, 1, 2, 3, 4, 5, 0, 1, 2, 3, 4, 5] },
    weapons: {
      width: 72,
      height: 102,
      frames: 39,
      columns: 13,
      animation: [
        0,
        1,
        2,
        3,
        4,
        5,
        6,
        7,
        8,
        9,
        10,
        11,
        12,
        13,
        14,
        15,
        16,
        17,
        18,
        19,
        20,
        21,
        22,
        23,
        24,
        25,
        26,
        20,
        27,
        22,
        23,
        24,
        25,
        26,
        20,
        21,
        22,
        23,
        24,
        25,
        26,
        20,
        27,
        22,
        23,
        24,
        25,
        26,
        28,
        29,
        30,
        31,
        32,
        33,
        34,
        12,
        35,
        36,
        37,
        38
      ]
    },
    destruction: { width: 126, height: 106, frames: 12, columns: 6 },
    shield: { width: 118, height: 118, frames: 10, columns: 5 }
  },
  nairan: {
    base: { width: 68, height: 102, frames: 1, columns: 1 },
    engine: { width: 34, height: 116, frames: 8, columns: 8 },
    weapons: {
      width: 68,
      height: 102,
      frames: 7,
      columns: 7,
      animation: [0, 1, 2, 3, 4, 5, 5, 0, 0, 5, 5, 5, 0, 0, 5, 5, 5, 0, 0, 5, 5, 5, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6]
    },
    destruction: { width: 112, height: 108, frames: 18, columns: 6 },
    shield: { width: 124, height: 124, frames: 8, columns: 8 }
  },
  nautolan: {
    base: { width: 72, height: 104, frames: 1, columns: 1 },
    engine: { width: 36, height: 116, frames: 7, columns: 7, animation: [0, 1, 2, 3, 0, 4, 5, 6] },
    weapons: {
      width: 72,
      height: 104,
      frames: 22,
      columns: 11,
      animation: [0, 1, 2, 3, 4, 5, 6, 7, 8, 8, 9, 9, 10, 11, 12, 13, 14, 15, 16, 17, 14, 15, 16, 17, 14, 15, 16, 17, 14, 15, 16, 18, 19, 20, 21]
    },
    destruction: { width: 72, height: 106, frames: 12, columns: 6 },
    shield: { width: 112, height: 116, frames: 20, columns: 5 }
  }
};
var withCut = (sheet, cut) => cut === void 0 ? sheet : {
  ...sheet,
  frameWidth: cut.width,
  frameHeight: cut.height,
  frames: cut.frames,
  columns: cut.columns,
  ...cut.animation === void 0 ? {} : { animation: cut.animation }
};
var WEAPONS_FPS = 18;
var ENEMY_FILES = {
  klaed: {
    scout: { size: 64, engine: 10, weapons: 6, destruction: 10 },
    fighter: { size: 64, engine: 10, weapons: 6, destruction: 9 },
    bomber: { size: 64, engine: 10, destruction: 8 },
    torpedo: { size: 64, engine: 10, weapons: 16, destruction: 10, weaponsFps: 21 },
    frigate: { size: 64, engine: 12, weapons: 6, destruction: 9, shield: 40 },
    dreadnought: { size: 128, engine: 12, weapons: 60, destruction: 12, shield: 10, cuts: DREADNOUGHT_CUTS.klaed },
    support: { size: 64, engine: 10, destruction: 10 },
    battlecruiser: { size: 128, engine: 12, weapons: 30, destruction: 14, shield: 16 }
  },
  nairan: {
    scout: { size: 64, engine: 8, weapons: 6, destruction: 16 },
    fighter: { size: 64, engine: 8, weapons: 28, destruction: 18, weaponsFps: 84 },
    bomber: { size: 64, engine: 8, destruction: 16 },
    torpedo: { size: 64, engine: 8, weapons: 12, destruction: 16, weaponsFps: 16 },
    frigate: { size: 64, engine: 8, weapons: 5, destruction: 16, shield: 8, weaponsFps: 15 },
    dreadnought: { size: 128, engine: 8, weapons: 34, destruction: 18, shield: 8, weaponsFps: 15, cuts: DREADNOUGHT_CUTS.nairan },
    support: { size: 64, engine: 8, destruction: 16 }
  },
  nautolan: {
    scout: { size: 64, engine: 8, weapons: 7, destruction: 9, weaponsFps: 21 },
    fighter: { size: 64, engine: 8, weapons: 9, destruction: 9, weaponsFps: 27 },
    bomber: { size: 64, engine: 8, destruction: 10 },
    torpedo: { size: 64, engine: 8, weapons: 16, destruction: 8, weaponsFps: 21 },
    frigate: { size: 64, engine: 8, weapons: 9, destruction: 9, shield: 36, shieldSize: 63, weaponsFps: 27 },
    dreadnought: { size: 128, engine: 8, weapons: 35, destruction: 12, shield: 20, weaponsFps: 21, cuts: DREADNOUGHT_CUTS.nautolan },
    support: { size: 64, engine: 8, destruction: 8 }
  }
};
var BULLET_VARIANT = "blue";
var BULLET_FPS = 12;
var BULLET_FRAMES = {
  klaedBullet: { faction: "klaed", file: "bullet", width: 4, height: 16, frames: 4 },
  klaedBigBullet: { faction: "klaed", file: "big-bullet", width: 8, height: 16, frames: 4 },
  // The Dreadnought's (#124): a beam segment, and a wave arc.
  klaedRay: { faction: "klaed", file: "ray", width: 18, height: 38, frames: 4 },
  klaedWave: { faction: "klaed", file: "wave", width: 64, height: 64, frames: 6 },
  nairanBolt: { faction: "nairan", file: "bolt", width: 9, height: 9, frames: 5 },
  nairanRay: { faction: "nairan", file: "ray", width: 18, height: 38, frames: 4 },
  nautolanBullet: { faction: "nautolan", file: "bullet", width: 12, height: 12, frames: 6 },
  nautolanSpinningBullet: { faction: "nautolan", file: "spinning-bullet", width: 8, height: 8, frames: 8 },
  // The heavy hitters' (#137): the Bombers' Rockets and Bombs, the Torpedo Ships' Torpedoes and Waves.
  nairanRocket: { faction: "nairan", file: "rocket", width: 9, height: 16, frames: 4 },
  nairanTorpedo: { faction: "nairan", file: "torpedo", width: 9, height: 24, frames: 3 },
  // The Kla'ed Torpedo keeps the pack's colors: its teal exhaust already stands apart from the players' orange.
  klaedTorpedo: { faction: "klaed", file: "torpedo", width: 11, height: 32, frames: 3, plain: true },
  nautolanBomb: { faction: "nautolan", file: "bomb", width: 16, height: 16, frames: 16 },
  nautolanWave: { faction: "nautolan", file: "wave", width: 64, height: 64, frames: 6 },
  // The Nautolan Dreadnought's beam (#153).
  nautolanRay: { faction: "nautolan", file: "ray", width: 18, height: 38, frames: 4 }
};
var strip = (key, url, size, frames, fps, loop = true, columns) => ({
  key,
  url,
  frameWidth: size,
  frameHeight: size,
  frames,
  ...columns === void 0 ? {} : { columns },
  fps,
  loop
});
var WEAPON_FILES = {
  // Frame 1 flashes the left barrel, frame 2 the right, then smoke.
  autoCannon: {
    weapon: "weapon-auto-cannon",
    projectile: "projectile-auto-cannon",
    frames: 7,
    projectileFrames: 4,
    releaseFrames: [1, 2],
    releaseFps: 16
  },
  // Two pods of three; a rocket leaves every second frame, left pod first.
  rockets: {
    weapon: "weapon-rockets",
    projectile: "projectile-rocket",
    frames: 17,
    projectileFrames: 3,
    releaseFrames: [2, 4, 6, 8, 10, 12],
    releaseFps: 2 / WEAPON_STATS.rockets.interval
  },
  // Frames 0-6 glow up while charging; the recoil starts on frame 7.
  bigSpaceGun: {
    weapon: "weapon-big-space-gun",
    projectile: "projectile-big-space-gun",
    frames: 12,
    projectileFrames: 10,
    releaseFrames: [7],
    releaseFps: 12
  },
  // The prongs light up over frames 2-7 and discharge after.
  zapper: {
    weapon: "weapon-zapper",
    projectile: "projectile-zapper",
    frames: 14,
    projectileFrames: 8,
    releaseFrames: [7],
    releaseFps: 30
  }
};
function weaponTiming(id) {
  const f = WEAPON_FILES[id];
  return { frames: f.frames, releaseFrames: f.releaseFrames, releaseFps: f.releaseFps };
}
var ENGINE_FILES = {
  base: { file: "engine-base", idle: 3, powering: 4 },
  bigPulse: { file: "engine-big-pulse", idle: 4, powering: 4 },
  burst: { file: "engine-burst", idle: 7, powering: 6 },
  supercharged: { file: "engine-supercharged", idle: 4, powering: 4 }
};
var SHIELD_FILES = {
  front: { file: "shield-front", frames: 10 },
  frontAndSide: { file: "shield-front-and-side", frames: 6 },
  round: { file: "shield-round", frames: 12 },
  invincibility: { file: "shield-invincibility", frames: 10 }
};
var HULL_FILES = {
  fullHealth: "hull-full-health",
  slightDamage: "hull-slight-damage",
  damaged: "hull-damaged",
  veryDamaged: "hull-very-damaged"
};
var hullUrl = (state) => `${ASSETS}/mainship/${HULL_FILES[state]}.png`;
var keys = {
  hull: (state) => `hull-${state}`,
  engine: (id) => `engine-${id}`,
  flameIdle: (id) => `flame-${id}-idle`,
  flamePowering: (id) => `flame-${id}-powering`,
  shield: (id) => `shield-${id}`,
  weapon: (id) => `weapon-${id}`,
  projectile: (id) => `projectile-${id}`,
  background: ["background-void", "background-stars", "background-big-stars"],
  /** A pieced background layer's layout (#222), and the texture its frame is drawn into. */
  layerLayout: (key) => `${key}-layout`,
  layerFrame: (key) => `${key}-frame`,
  planet: "planet",
  asteroid: "asteroid",
  enemyBase: (faction, kind) => `${faction}-${kind}-base`,
  enemyEngine: (faction, kind) => `${faction}-${kind}-engine`,
  enemyWeapons: (faction, kind) => `${faction}-${kind}-weapons`,
  enemyDestruction: (faction, kind) => `${faction}-${kind}-destruction`,
  enemyShield: (faction, kind) => `${faction}-${kind}-shield`,
  enemyBullet: (id) => `${BULLET_FRAMES[id].faction}-${BULLET_FRAMES[id].file}`,
  /** An enemy bullet with its glow baked in at boot (#143), drawn at half scale. */
  enemyBulletGlow: (id) => `${BULLET_FRAMES[id].faction}-${BULLET_FRAMES[id].file}-glow`,
  pickup: (part) => `pickup-${part}`
};
var LAYER_WIDTH = 640;
var LAYER_HEIGHT = 360;
var LAYER_FRAMES = 9;
var LAYER_FPS = 6;
var VOID = keys.background[0];
function layerSheets() {
  const env = `${ASSETS}/environment`;
  return keys.background.filter((key) => key !== VOID).map((key) => ({ key, url: `${env}/${key}.png`, layoutUrl: `${env}/${key}.json` }));
}
var pickupFile = (part) => `${WEAPONS.includes(part) ? "weapon" : ENGINES.includes(part) ? "engine" : "shield"}-${part.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`;
var PICKUP_FRAMES = 15;
var CAPTAIN_FACES_URL = `${ASSETS}/captains/faces.png`;
function sheets() {
  const ship = `${ASSETS}/mainship`;
  const env = `${ASSETS}/environment`;
  return [
    ...DAMAGE_STATES.map((s) => still(keys.hull(s), hullUrl(s), 48)),
    ...ENGINES.flatMap((id) => {
      const f = ENGINE_FILES[id];
      return [
        still(keys.engine(id), `${ship}/${f.file}.png`, 48),
        strip(keys.flameIdle(id), `${ship}/${f.file}-idle.png`, 48, f.idle, 10),
        strip(keys.flamePowering(id), `${ship}/${f.file}-powering.png`, 48, f.powering, 14)
      ];
    }),
    ...SHIELDS.map((id) => strip(keys.shield(id), `${ship}/${SHIELD_FILES[id].file}.png`, 64, SHIELD_FILES[id].frames, 12)),
    ...WEAPONS.flatMap((id) => {
      const f = WEAPON_FILES[id];
      return [
        // Frames are picked by WeaponAnimator, so no Phaser animation.
        strip(keys.weapon(id), `${ship}/${f.weapon}.png`, 48, f.frames, 0, false),
        strip(keys.projectile(id), `${ship}/${f.projectile}.png`, 32, f.projectileFrames, 12)
      ];
    }),
    {
      key: VOID,
      url: `${env}/${VOID}.png`,
      frameWidth: LAYER_WIDTH,
      frameHeight: LAYER_HEIGHT,
      frames: LAYER_FRAMES,
      columns: 3,
      fps: LAYER_FPS,
      loop: true
    },
    // Cropped to the 76 px its back glow reaches, around the same center (#222).
    strip(keys.planet, `${env}/planet-earth-like.png`, 76, 77, 8, true, 9),
    ...PARTS.map((part) => strip(keys.pickup(part), `${ASSETS}/pickups/${pickupFile(part)}.png`, 32, PICKUP_FRAMES, 12)),
    still(keys.asteroid, `${env}/asteroid.png`, 96),
    // Only the page shows it; here, the loading bar counts it with the rest.
    strip(CAPTAIN_FACES_KEY, CAPTAIN_FACES_URL, 50, 12, 0, false, 3),
    ...ENEMY_FACTIONS.flatMap(
      (faction) => ENEMY_KINDS.flatMap((kind) => {
        const f = ENEMY_FILES[faction][kind];
        if (f === void 0) {
          return [];
        }
        const dir = `${ASSETS}/${faction}`;
        const cut = (part, sheet) => withCut(sheet, f.cuts?.[part]);
        return [
          cut("base", still(keys.enemyBase(faction, kind), `${dir}/${kind}-base.png`, f.size)),
          cut("engine", strip(keys.enemyEngine(faction, kind), `${dir}/${kind}-engine.png`, f.size, f.engine, 12)),
          ...f.weapons === void 0 ? [] : [cut("weapons", strip(keys.enemyWeapons(faction, kind), `${dir}/${kind}-weapons.png`, f.size, f.weapons, f.weaponsFps ?? WEAPONS_FPS, false))],
          cut("destruction", strip(keys.enemyDestruction(faction, kind), `${dir}/${kind}-destruction.png`, f.size, f.destruction, 14, false)),
          ...f.shield === void 0 ? [] : [cut("shield", strip(keys.enemyShield(faction, kind), `${dir}/${kind}-shield.png`, f.shieldSize ?? f.size, f.shield, 20))]
        ];
      })
    ),
    ...Object.values(BULLET_FRAMES).map((f) => ({
      key: `${f.faction}-${f.file}`,
      url: `${ASSETS}/${f.faction}/${f.file}${f.plain === true ? "" : `-${BULLET_VARIANT}`}.png`,
      frameWidth: f.width,
      frameHeight: f.height,
      frames: f.frames,
      fps: BULLET_FPS,
      loop: true
    }))
  ];
}
function glowSheets() {
  return Object.keys(BULLET_FRAMES).map((id) => ({
    key: keys.enemyBullet(id),
    glowKey: keys.enemyBulletGlow(id),
    frameWidth: BULLET_FRAMES[id].width,
    frameHeight: BULLET_FRAMES[id].height,
    frames: BULLET_FRAMES[id].frames,
    fps: BULLET_FPS
  }));
}

// src/preload.ts
var FONTS = [
  { key: `font-${UI_FONT_NAME}`, name: UI_FONT_NAME, url: "/static/fonts/exo2.woff2" },
  { key: `font-${HEADING_FONT_NAME}`, name: HEADING_FONT_NAME, url: "/static/fonts/orbitron.woff2" }
];
function bootFiles() {
  const byRank = (files) => files.sort((a, b) => loadRank(a.key) - loadRank(b.key));
  return { sheets: byRank(sheets()), sounds: byRank([...effectFiles(), ...musicFiles()]) };
}
function bootSceneUrls() {
  const { sheets: s, sounds } = bootFiles();
  const layers = layerSheets().flatMap((layer) => [
    { key: layer.key, urls: [layer.url] },
    { key: keys.layerLayout(layer.key), urls: [layer.layoutUrl] }
  ]);
  return [...s.map((f) => ({ key: f.key, urls: [f.url] })), ...layers, ...sounds];
}
function bootKeys() {
  return bootSceneUrls().map((file) => file.key);
}

// src/scenes/boot.ts
import Phaser2 from "./vendor/phaser.js";

// src/glow.ts
var CHANNELS = 4;
var MAX = 255;
function double(src) {
  const width = src.width * 2;
  const height = src.height * 2;
  const data = new Uint8ClampedArray(width * height * CHANNELS);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const from = (Math.floor(y / 2) * src.width + Math.floor(x / 2)) * CHANNELS;
      data.set(src.data.subarray(from, from + CHANNELS), (y * width + x) * CHANNELS);
    }
  }
  return { width, height, data };
}
function alphaAt(src, x, y) {
  const x0 = Math.floor(x - 0.5);
  const y0 = Math.floor(y - 0.5);
  const fx = x - 0.5 - x0;
  const fy = y - 0.5 - y0;
  const at2 = (px2, py) => px2 < 0 || py < 0 || px2 >= src.width || py >= src.height ? 0 : (src.data[(py * src.width + px2) * CHANNELS + 3] ?? 0) / MAX;
  return at2(x0, y0) * (1 - fx) * (1 - fy) + at2(x0 + 1, y0) * fx * (1 - fy) + at2(x0, y0 + 1) * (1 - fx) * fy + at2(x0 + 1, y0 + 1) * fx * fy;
}
function jitter(ring2, u, v) {
  const s = Math.sin(ring2 * 12.9898 + (u + v) * 78.233) * 43758.5453;
  return s - Math.floor(s);
}
function bakeGlow(src, glow) {
  const pad = glow.distance;
  const width = src.width + 2 * pad;
  const height = src.height + 2 * pad;
  const data = new Uint8ClampedArray(width * height * CHANNELS);
  const maxAlpha = glow.distance * (glow.distance + 1) * glow.quality / 2;
  const red = (glow.color >> 16 & MAX) / MAX;
  const green = (glow.color >> 8 & MAX) / MAX;
  const blue = (glow.color & MAX) / MAX;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const sx = x - pad + 0.5;
      const sy = y - pad + 0.5;
      let total = 0;
      let angle = 0;
      for (let ring2 = 0; ring2 < glow.distance; ring2++) {
        angle += jitter(ring2, x / width, y / height);
        for (let i = 0; i < glow.quality; i++) {
          angle += Math.PI * 2 / glow.quality;
          total += (glow.distance - ring2) * alphaAt(src, sx + Math.cos(angle) * (ring2 + 1), sy + Math.sin(angle) * (ring2 + 1));
        }
      }
      const inside = sx > 0 && sy > 0 && sx < src.width && sy < src.height;
      const from = (Math.floor(sy) * src.width + Math.floor(sx)) * CHANNELS;
      const r = inside ? (src.data[from] ?? 0) / MAX : 0;
      const g = inside ? (src.data[from + 1] ?? 0) / MAX : 0;
      const b = inside ? (src.data[from + 2] ?? 0) / MAX : 0;
      const a = inside ? (src.data[from + 3] ?? 0) / MAX : 0;
      const outer = Math.min(1 - a, total / maxAlpha * glow.strength * (1 - a));
      const alpha = a + outer;
      const to = (y * width + x) * CHANNELS;
      if (alpha > 0) {
        data[to] = Math.round((r * a + outer * red) / alpha * MAX);
        data[to + 1] = Math.round((g * a + outer * green) / alpha * MAX);
        data[to + 2] = Math.round((b * a + outer * blue) / alpha * MAX);
        data[to + 3] = Math.round(alpha * MAX);
      }
    }
  }
  return { width, height, data };
}

// src/layers.ts
var frameName = (piece, frame) => `${String(piece)}/${String(frame)}`;
function pieceFrames(layout) {
  return layout.pieces.flatMap(
    (p, i) => Array.from({ length: p.frames }, (_, f) => ({ name: frameName(i, f), x: p.sheetX + f * p.width, y: p.sheetY, width: p.width, height: p.height }))
  );
}
function stamps(layout, frame) {
  return layout.pieces.map((p, i) => ({ name: frameName(i, frame % p.frames), x: p.x, y: p.y }));
}

// src/pageimages.ts
var held = [];
var portraitUrl = (state) => versioned(hullUrl(state));
var partIconUrl = (file) => versioned(`${STATIC}assets/pickups/${file}.png`);
var captainFacesUrl = () => versioned(CAPTAIN_FACES_URL);
var pageImageUrls = () => [...DAMAGE_STATES.map(portraitUrl), ...PARTS.map((part) => partIconUrl(pickupFile(part))), captainFacesUrl()];
async function decodePageImages(urls = pageImageUrls(), doc = document) {
  await Promise.all(
    urls.map(async (url) => {
      const image = doc.createElement("img");
      image.src = url;
      try {
        await image.decode();
        held.push(image);
      } catch {
      }
    })
  );
}

// src/scenes/dynamictexture.ts
import Phaser from "./vendor/phaser.js";
function addDynamicTexture(textures, key, width, height) {
  const renderer = textures.game.renderer;
  const before = new Set(renderer instanceof Phaser.Renderer.WebGL.WebGLRenderer ? renderer.glTextureWrappers : []);
  const texture = textures.addDynamicTexture(key, width, height);
  if (texture === null) {
    return null;
  }
  if (!(renderer instanceof Phaser.Renderer.WebGL.WebGLRenderer)) {
    return { texture, glTextures: 0 };
  }
  return { texture, glTextures: renderer.glTextureWrappers.filter((wrapper) => !before.has(wrapper)).length };
}

// src/scenes/starlayer.ts
function drawLayer(texture, sheet, layout, frame) {
  texture.clear();
  for (const stamp of stamps(layout, frame)) {
    texture.stamp(sheet, stamp.name, stamp.x, stamp.y, { originX: 0, originY: 0 });
  }
  texture.render();
}

// src/scenes/boot.ts
var ENEMY_FIRE_GLOW = {
  color: ENEMY_FIRE_GLOW_COLOR,
  strength: ENEMY_FIRE_GLOW_STRENGTH,
  quality: ENEMY_FIRE_GLOW_QUALITY,
  distance: ENEMY_FIRE_GLOW_DISTANCE
};
function bakeSheet(source, sheet) {
  const read = document.createElement("canvas");
  read.width = sheet.frameWidth * sheet.frames;
  read.height = sheet.frameHeight;
  const reader = read.getContext("2d", { willReadFrequently: true });
  reader?.drawImage(source, 0, 0);
  const frames = [];
  for (let i = 0; i < sheet.frames; i++) {
    const frame = reader?.getImageData(i * sheet.frameWidth, 0, sheet.frameWidth, sheet.frameHeight);
    if (frame !== void 0) {
      frames.push(bakeGlow(double({ width: frame.width, height: frame.height, data: frame.data }), ENEMY_FIRE_GLOW));
    }
  }
  const frameWidth = frames[0]?.width ?? 1;
  const frameHeight = frames[0]?.height ?? 1;
  const canvas = document.createElement("canvas");
  canvas.width = frameWidth * frames.length;
  canvas.height = frameHeight;
  const writer = canvas.getContext("2d");
  frames.forEach((f, i) => {
    writer?.putImageData(new ImageData(new Uint8ClampedArray(f.data), f.width, f.height), i * frameWidth, 0);
  });
  return { canvas, frameWidth, frameHeight };
}
var BootScene = class extends Phaser2.Scene {
  options;
  constructor(options) {
    super("boot");
    this.options = options;
  }
  preload() {
    this.load.on(Phaser2.Loader.Events.FILE_PROGRESS, (file, fraction) => {
      this.options.loading(file.key, fraction);
    });
    this.load.on(Phaser2.Loader.Events.FILE_COMPLETE, (key) => {
      this.options.loaded(key);
    });
    this.load.on(Phaser2.Loader.Events.FILE_LOAD_ERROR, (file) => {
      this.options.loaded(file.key);
    });
    this.load.once(Phaser2.Loader.Events.COMPLETE, () => {
      for (const key of bootKeys()) {
        this.options.loaded(key);
      }
    });
    const files = bootFiles();
    for (const sheet of files.sheets) {
      this.load.spritesheet(sheet.key, versioned(sheet.url), {
        frameWidth: sheet.frameWidth,
        frameHeight: sheet.frameHeight,
        // A grid's last row can have empty cells.
        endFrame: sheet.frames - 1
      });
    }
    for (const layer of layerSheets()) {
      this.load.image(layer.key, versioned(layer.url));
      this.load.json(keys.layerLayout(layer.key), versioned(layer.layoutUrl));
    }
    for (const sound of files.sounds) {
      this.load.audio(
        sound.key,
        sound.urls.map((url) => versioned(url))
      );
    }
  }
  /** Bakes a glowing copy of every enemy bullet sheet, once, in place of a glow filter every frame (#143). */
  bakeEnemyFireGlow() {
    for (const sheet of glowSheets()) {
      const { canvas, frameWidth, frameHeight } = bakeSheet(this.textures.get(sheet.key).getSourceImage(), sheet);
      const texture = this.textures.addCanvas(sheet.glowKey, canvas);
      if (texture === null) {
        continue;
      }
      for (let i = 0; i < sheet.frames; i++) {
        texture.add(i, 0, i * frameWidth, 0, frameWidth, frameHeight);
      }
      this.anims.create({
        key: sheet.glowKey,
        frames: this.anims.generateFrameNumbers(sheet.glowKey, { start: 0, end: sheet.frames - 1 }),
        frameRate: sheet.fps,
        repeat: -1
      });
    }
  }
  /**
   * Names each stars layer's pieces in its sheet, and makes the texture its frames are drawn into (#222).
   * The registry's `layerTextures` says how many WebGL textures each holds (#260).
   */
  cutLayers() {
    const glTextures = [];
    for (const layer of layerSheets()) {
      const layout = this.cache.json.get(keys.layerLayout(layer.key));
      const sheet = this.textures.get(layer.key);
      for (const frame of pieceFrames(layout)) {
        sheet.add(frame.name, 0, frame.x, frame.y, frame.width, frame.height);
      }
      const made = addDynamicTexture(this.textures, keys.layerFrame(layer.key), layout.width, layout.height);
      if (made !== null) {
        drawLayer(made.texture, layer.key, layout, 0);
        glTextures.push(made.glTextures);
      }
    }
    this.registry.set("layerTextures", glTextures);
  }
  create() {
    for (const sheet of sheets()) {
      if (sheet.fps > 0) {
        this.anims.create({
          key: sheet.key,
          frames: this.anims.generateFrameNumbers(sheet.key, { frames: animationFrames(sheet) }),
          frameRate: sheet.fps,
          repeat: sheet.loop ? -1 : 0
        });
      }
    }
    this.bakeEnemyFireGlow();
    this.cutLayers();
    const images = decodePageImages();
    void Promise.all([this.options.go, images]).then(([token]) => {
      this.registry.set("token", token);
      this.scene.add("sandbox", this.options.game(), true);
      this.scene.stop();
    });
  }
};

// src/scenes/sandbox.ts
import Phaser17 from "./vendor/phaser.js";

// src/background.ts
var BACKGROUND_INTERVAL_MS = 50;
var WORKER_SOURCE = `let timer;
onmessage = (event) => {
  clearInterval(timer);
  if (event.data > 0) {
    timer = setInterval(() => postMessage(0), event.data);
  }
};`;
function workerTimer() {
  let worker;
  return {
    start(intervalMs, tick) {
      worker ??= new Worker(URL.createObjectURL(new Blob([WORKER_SOURCE], { type: "text/javascript" })));
      worker.onmessage = tick;
      worker.postMessage(intervalMs);
    },
    stop() {
      worker?.postMessage(0);
    }
  };
}
var BackgroundTicker = class {
  page;
  timer;
  now;
  onTick;
  last = 0;
  running = false;
  changed = () => {
    this.sync();
  };
  constructor(onTick, page, timer, now2) {
    this.onTick = onTick;
    this.page = page;
    this.timer = timer;
    this.now = now2;
  }
  /** Starts watching the page's visibility. */
  start() {
    this.page.addEventListener("visibilitychange", this.changed);
    this.sync();
  }
  /** Stops watching, and ticking. */
  stop() {
    this.page.removeEventListener("visibilitychange", this.changed);
    this.halt();
  }
  /** Whether the worker is stepping the game. */
  get ticking() {
    return this.running;
  }
  sync() {
    if (this.page.visibilityState !== "hidden") {
      this.halt();
      return;
    }
    if (this.running) {
      return;
    }
    this.running = true;
    this.last = this.now();
    this.timer.start(BACKGROUND_INTERVAL_MS, () => {
      const at2 = this.now();
      this.onTick(at2 - this.last);
      this.last = at2;
    });
  }
  halt() {
    if (this.running) {
      this.running = false;
      this.timer.stop();
    }
  }
};

// src/debug.ts
function canvasBox(o) {
  const { x, y, width, height } = o.getBounds();
  return { x, y, width, height };
}
function publishDebugState(build, target = window) {
  let state;
  Object.defineProperty(target, "voidmarch", { get: () => state ??= build(), configurable: true, enumerable: true });
  return () => {
    if (state !== void 0) {
      state = build();
    }
  };
}

// src/frametimes.ts
var WINDOW_MS = 1e3;
var FrameTimes = class {
  frames = [];
  /** Notes a frame that took ms and ended at now (ms). */
  add(ms, now2) {
    this.frames.push({ at: now2, ms });
    const since = now2 - WINDOW_MS;
    const first = this.frames.findIndex((f) => f.at > since);
    this.frames = first < 0 ? [] : this.frames.slice(first);
  }
  /** The average frame time of the last second, 0 before the first frame; never above the worst, which rounding could otherwise push it past. */
  get average() {
    return this.frames.length === 0 ? 0 : Math.min(this.worst, this.frames.reduce((sum, f) => sum + f.ms, 0) / this.frames.length);
  }
  /** The longest frame of the last second, 0 before the first frame. */
  get worst() {
    return this.frames.reduce((most, f) => Math.max(most, f.ms), 0);
  }
};
var GpuTimer = class {
  /** The GPU time of the latest frame measured, in ms, if any. */
  last;
  gl;
  ext;
  active;
  pending = [];
  constructor(gl) {
    this.gl = gl;
    this.ext = gl.getExtension("EXT_disjoint_timer_query") ?? void 0;
  }
  /** Whether the browser offers a GPU timer. */
  get available() {
    return this.ext !== void 0;
  }
  /** Starts timing a frame's GPU work. */
  begin() {
    if (this.ext === void 0 || this.active !== void 0) {
      return;
    }
    const query = this.ext.createQueryEXT();
    if (query === null) {
      return;
    }
    this.ext.beginQueryEXT(this.ext.TIME_ELAPSED_EXT, query);
    this.active = query;
  }
  /** Stops timing the frame, and reads the frames whose results are in. */
  end() {
    const ext = this.ext;
    if (ext === void 0 || this.active === void 0) {
      return;
    }
    ext.endQueryEXT(ext.TIME_ELAPSED_EXT);
    this.pending.push(this.active);
    this.active = void 0;
    const disjoint = this.gl.getParameter(ext.GPU_DISJOINT_EXT) === true;
    while (this.pending.length > 0) {
      const query = this.pending[0];
      if (query === void 0 || ext.getQueryObjectEXT(query, ext.QUERY_RESULT_AVAILABLE_EXT) !== true) {
        break;
      }
      if (!disjoint) {
        this.last = Number(ext.getQueryObjectEXT(query, ext.QUERY_RESULT_EXT)) / 1e6;
      }
      ext.deleteQueryEXT(query);
      this.pending.shift();
    }
  }
};

// src/net/codec.ts
import { fromBinary, fromJsonString, toBinary, toJsonString } from "./vendor/protobuf.js";

// src/gen/voidmarch/v1/messages_pb.js
import { enumDesc, fileDesc, messageDesc, tsEnum } from "./vendor/protobuf-codegenv2.js";
var file_voidmarch_v1_messages = /* @__PURE__ */ fileDesc("Cht2b2lkbWFyY2gvdjEvbWVzc2FnZXMucHJvdG8SDHZvaWRtYXJjaC52MSK6AQoHTG9hZG91dBIkCgZ3ZWFwb24YASABKA4yFC52b2lkbWFyY2gudjEuV2VhcG9uEiQKBmVuZ2luZRgCIAEoDjIULnZvaWRtYXJjaC52MS5FbmdpbmUSJAoGc2hpZWxkGAMgASgOMhQudm9pZG1hcmNoLnYxLlNoaWVsZBITCgt3ZWFwb25fdGllchgEIAEoDRITCgtlbmdpbmVfdGllchgFIAEoDRITCgtzaGllbGRfdGllchgGIAEoDSKGAQoEUGFydBImCgZ3ZWFwb24YASABKA4yFC52b2lkbWFyY2gudjEuV2VhcG9uSAASJgoGZW5naW5lGAIgASgOMhQudm9pZG1hcmNoLnYxLkVuZ2luZUgAEiYKBnNoaWVsZBgDIAEoDjIULnZvaWRtYXJjaC52MS5TaGllbGRIAEIGCgRraW5kIjgKBlVubG9jaxIgCgRwYXJ0GAEgASgLMhIudm9pZG1hcmNoLnYxLlBhcnQSDAoEdGllchgCIAEoDSKzAQoJU2hpcFN0YXRlEgkKAXgYASABKAISCQoBeRgCIAEoAhIKCgJ2eBgDIAEoAhIKCgJ2eRgEIAEoAhINCgVhbmdsZRgFIAEoAhIRCgl0aHJ1c3RpbmcYBiABKAgSJgoHbG9hZG91dBgHIAEoCzIVLnZvaWRtYXJjaC52MS5Mb2Fkb3V0Eg4KBmRhbWFnZRgIIAEoDRIOCgZzaGllbGQYCSABKAISDgoGcmV2aXZlGAogASgCIhYKBUhlbGxvEg0KBXRva2VuGAEgASgJIoMBCglTaG90RmlyZWQSCgoCaWQYASABKA0SJAoGd2VhcG9uGAIgASgOMhQudm9pZG1hcmNoLnYxLldlYXBvbhIOCgZtdXp6bGUYAyABKA0SCQoBeBgEIAEoAhIJCgF5GAUgASgCEg0KBWFuZ2xlGAYgASgCSgQIBxAIUgljb21wYW5pb24iaQoDSGl0EhAKCGVuZW15X2lkGAEgASgNEg8KB3Nob3RfaWQYAiABKA0SDgoGZGFtYWdlGAMgASgNEg0KBXNoYXJkGAUgASgNEg8KB2dvZXNfb24YBiABKAhKBAgEEAVSCWNvbXBhbmlvbiIeCg5DaG9vc2VTcXVhZHJvbhIMCgRuYW1lGAEgASgJIrcFCg1DbGllbnRNZXNzYWdlEiQKBWhlbGxvGAEgASgLMhMudm9pZG1hcmNoLnYxLkhlbGxvSAASKAoFc3RhdGUYAiABKAsyFy52b2lkbWFyY2gudjEuU2hpcFN0YXRlSAASJwoEc2hvdBgDIAEoCzIXLnZvaWRtYXJjaC52MS5TaG90RmlyZWRIABIgCgNoaXQYBCABKAsyES52b2lkbWFyY2gudjEuSGl0SAASNwoPY2hvb3NlX3NxdWFkcm9uGAggASgLMhwudm9pZG1hcmNoLnYxLkNob29zZVNxdWFkcm9uSAASKAoHY29sbGVjdBgKIAEoCzIVLnZvaWRtYXJjaC52MS5Db2xsZWN0SAASMQoMcGlja19taXNzaW9uGAsgASgLMhkudm9pZG1hcmNoLnYxLlBpY2tNaXNzaW9uSAASOAoQZGV2X3N0YXJ0X2F0dGFjaxgMIAEoCzIcLnZvaWRtYXJjaC52MS5EZXZTdGFydEF0dGFja0gAEjQKDmRldl9zZWFzb25fd29uGA0gASgLMhoudm9pZG1hcmNoLnYxLkRldlNlYXNvbldvbkgAEjQKDmRldl9zdGFydF9yYWlkGA4gASgLMhoudm9pZG1hcmNoLnYxLkRldlN0YXJ0UmFpZEgAEjUKDnJlc3Bhd25fYmVzaWRlGBAgASgLMhsudm9pZG1hcmNoLnYxLlJlc3Bhd25CZXNpZGVIABI4ChBkZXZfcmFpc2Vfd2VhcG9uGBEgASgLMhwudm9pZG1hcmNoLnYxLkRldlJhaXNlV2VhcG9uSABCBgoEa2luZEoECAYQB0oECAkQCkoECAUQBkoECAcQCEoECA8QEFIJY29tcGFuaW9uUg5zcXVhZHJvbl9vcmRlclIGc3VtbW9uUgdkaXNtaXNzUgxyZXNwYXduX2hvbWUiDwoNUmVzcGF3bkJlc2lkZSIQCg5EZXZSYWlzZVdlYXBvbiIOCgxEZXZTdGFydFJhaWQiMQoORGV2U3RhcnRBdHRhY2sSDgoGc2VjdG9yGAEgASgJEg8KB3NlY29uZHMYAiABKA0iDgoMRGV2U2Vhc29uV29uIh0KC1BpY2tNaXNzaW9uEg4KBnNlY3RvchgBIAEoCSIVCgdDb2xsZWN0EgoKAmlkGAEgASgNIpEFCgdXZWxjb21lEhEKCXBsYXllcl9pZBgBIAEoCRINCgVjb2xvchgCIAEoDRIPCgdzcGF3bl94GAMgASgCEg8KB3NwYXduX3kYBCABKAISDAoEdGljaxgFIAEoDRIRCgl0aWNrX3JhdGUYBiABKA0SDAoEbmFtZRgJIAEoCRIqCglzcXVhZHJvbnMYCyABKAsyFy52b2lkbWFyY2gudjEuU3F1YWRyb25zEhAKCHNxdWFkcm9uGAwgASgJEiUKB3VubG9ja3MYDSADKAsyFC52b2lkbWFyY2gudjEuVW5sb2NrEiwKB3BpY2t1cHMYDiADKAsyGy52b2lkbWFyY2gudjEuUGlja3VwRHJvcHBlZBImCgdsb2Fkb3V0GA8gASgLMhUudm9pZG1hcmNoLnYxLkxvYWRvdXQSEwoLZGV2ZWxvcG1lbnQYECABKAgSFwoPY2xlYXJlZF9zZWN0b3JzGBEgAygJEi0KC3dvcmxkX2V2ZW50GBIgASgLMhgudm9pZG1hcmNoLnYxLldvcmxkRXZlbnQSEAoIbWFwX25hbWUYEyABKAkSKAoIZnJvbnRpZXIYFCABKAsyFi52b2lkbWFyY2gudjEuRnJvbnRpZXISKwoKc2Vhc29uX3dvbhgVIAEoCzIXLnZvaWRtYXJjaC52MS5TZWFzb25Xb24SKgoJc3RhbmRpbmdzGBYgASgLMhcudm9pZG1hcmNoLnYxLlN0YW5kaW5ncxIXCg9yZXNwYXduX2NoYXJnZXMYFyABKA0SDQoFYnVpbGQYGCABKAlKBAgIEAlKBAgHEAhKBAgKEAtSD3N1bW1vbl9hbnl3aGVyZVIPY29tcGFuaW9uX2xpbWl0Ugpjb21wYW5pb25zIkcKCVN0YW5kaW5ncxIqCgdwbGF5ZXJzGAEgAygLMhkudm9pZG1hcmNoLnYxLlBsYXllclN0YXRzEg4KBnNlYXNvbhgCIAEoAyJpCglTZWFzb25Xb24SDgoGc2Vhc29uGAEgASgDEg8KB3NlY29uZHMYAiABKAQSKgoHcGxheWVycxgDIAMoCzIZLnZvaWRtYXJjaC52MS5QbGF5ZXJTdGF0cxIPCgdzZWN0b3JzGAQgASgNIqMBCgtQbGF5ZXJTdGF0cxIRCglwbGF5ZXJfaWQYASABKAkSDAoEbmFtZRgCIAEoCRINCgVraWxscxgDIAEoDRINCgVzaG90cxgFIAEoDRIMCgRoaXRzGAYgASgNEg4KBmRlYXRocxgHIAEoDRIPCgdyZXNjdWVzGAggASgNEg8KB3NlY3RvcnMYCSABKA1KBAgEEAVSD2NvbXBhbmlvbl9raWxscyJDCg5TcXVhZHJvbk1lbWJlchIRCglwbGF5ZXJfaWQYASABKAkSDAoEbmFtZRgCIAEoCUoECAMQBFIKY29tcGFuaW9ucyJoCgxTcXVhZHJvbkluZm8SDAoEbmFtZRgBIAEoCRItCgdtZW1iZXJzGAIgAygLMhwudm9pZG1hcmNoLnYxLlNxdWFkcm9uTWVtYmVyEg8KB21pc3Npb24YBCABKAlKBAgDEARSBG1vZGUiWwoJU3F1YWRyb25zEi0KCXNxdWFkcm9ucxgBIAMoCzIaLnZvaWRtYXJjaC52MS5TcXVhZHJvbkluZm8SEQoJbmV4dF9uYW1lGAIgASgJSgQIAxAEUgZoYW5nYXIiTQoOU3F1YWRyb25Kb2luZWQSDAoEbmFtZRgBIAEoCUoECAIQA0oECAMQBEoECAQQBUoECAUQBlIEbW9kZVIJdG9va19vdmVyUgF4UgF5IiEKD1NxdWFkcm9uUmVmdXNlZBIOCgZyZWFzb24YASABKAkiwQEKCFNuYXBzaG90EgwKBHRpY2sYASABKA0SLgoJZGVyZWxpY3RzGAQgAygLMhsudm9pZG1hcmNoLnYxLkRlcmVsaWN0U3RhdGUSJgoFc2VhdHMYBSADKAsyFy52b2lkbWFyY2gudjEuU2VhdFN0YXRlEjEKDmVuZW15X3N0YXR1c2VzGAYgAygLMhkudm9pZG1hcmNoLnYxLkVuZW15U3RhdHVzSgQIAhADSgQIAxAEUgdwbGF5ZXJzUgdlbmVtaWVzIoYBCgpQbGF5ZXJJbmZvEhEKCXBsYXllcl9pZBgBIAEoCRIMCgRuYW1lGAIgASgJEg0KBWNvbG9yGAMgASgNEhAKCHNxdWFkcm9uGAUgASgJEiYKB2xvYWRvdXQYBiABKAsyFS52b2lkbWFyY2gudjEuTG9hZG91dEoECAQQBVIIb3duZXJfaWQiwQEKCVNlYXRTdGF0ZRIMCgRzZWF0GAEgASgNEiYKBGluZm8YAiABKAsyGC52b2lkbWFyY2gudjEuUGxheWVySW5mbxIJCgF4GAMgASgREgkKAXkYBCABKBESCgoCdngYBSABKBESCgoCdnkYBiABKBESDQoFYW5nbGUYByABKBESEQoJdGhydXN0aW5nGAggASgIEg4KBmRhbWFnZRgJIAEoDRIOCgZzaGllbGQYCiABKAISDgoGcmV2aXZlGAsgASgCIoABCglFbmVteUluZm8SJQoEa2luZBgBIAEoDjIXLnZvaWRtYXJjaC52MS5FbmVteUtpbmQSKwoHZmFjdGlvbhgCIAEoDjIaLnZvaWRtYXJjaC52MS5FbmVteUZhY3Rpb24SDgoGbWF4X2hwGAMgASgCEg8KB2NhcHRhaW4YBCABKA0ixQEKC0VuZW15U3RhdHVzEhAKCGVuZW15X2lkGAEgASgNEiUKBGluZm8YAiABKAsyFy52b2lkbWFyY2gudjEuRW5lbXlJbmZvEgkKAXgYAyABKBESCQoBeRgEIAEoERINCgVhbmdsZRgFIAEoERIKCgJ2eBgGIAEoERIKCgJ2eRgHIAEoERIKCgJocBgIIAEoAhIOCgZzaGllbGQYCSABKAISEQoJcmVwYWlyaW5nGAogASgNEhEKCWxlYXZlc19hdBgLIAEoAiJ6Cg1EZXJlbGljdFN0YXRlEhMKC2RlcmVsaWN0X2lkGAEgASgNEgkKAXgYAiABKAISCQoBeRgDIAEoAhINCgVhbmdsZRgEIAEoAhIOCgZyZXNjdWUYBSABKAISEQoJZ29uZV90aWNrGAYgASgNEgwKBGhlbGQYByABKAgixwEKCkVuZW15RmlyZWQSEAoIZW5lbXlfaWQYASABKA0SJQoEa2luZBgCIAEoDjIXLnZvaWRtYXJjaC52MS5FbmVteUtpbmQSDAoEdGljaxgDIAEoDRIMCgRzZWVkGAQgASgNEgkKAXgYBSABKAISCQoBeRgGIAEoAhINCgVhbmdsZRgHIAEoAhISCgp3YXJuX3RpY2tzGAggASgNEisKB2ZhY3Rpb24YCSABKA4yGi52b2lkbWFyY2gudjEuRW5lbXlGYWN0aW9uIoMBCg5FbmVteURlc3Ryb3llZBIQCghlbmVteV9pZBgBIAEoDRIlCgRraW5kGAIgASgOMhcudm9pZG1hcmNoLnYxLkVuZW15S2luZBIUCgxieV9wbGF5ZXJfaWQYAyABKAkSDAoEdGljaxgEIAEoDRIJCgF4GAUgASgCEgkKAXkYBiABKAIiTAoJU2hvdEVuZGVkEhEKCXBsYXllcl9pZBgBIAEoCRIPCgdzaG90X2lkGAIgASgNEgwKBHRpY2sYAyABKA0SDQoFc2hhcmQYBCABKA0iVAoKUmVtb3RlU2hvdBIRCglwbGF5ZXJfaWQYASABKAkSDAoEdGljaxgCIAEoDRIlCgRzaG90GAMgASgLMhcudm9pZG1hcmNoLnYxLlNob3RGaXJlZCIfCgpQbGF5ZXJMZWZ0EhEKCXBsYXllcl9pZBgBIAEoCSIGCgRGdWxsIjYKBUJhdGNoEi0KCG1lc3NhZ2VzGAEgAygLMhsudm9pZG1hcmNoLnYxLlNlcnZlck1lc3NhZ2Ui8QoKDVNlcnZlck1lc3NhZ2USKAoHd2VsY29tZRgBIAEoCzIVLnZvaWRtYXJjaC52MS5XZWxjb21lSAASKgoIc25hcHNob3QYAiABKAsyFi52b2lkbWFyY2gudjEuU25hcHNob3RIABIoCgRzaG90GAMgASgLMhgudm9pZG1hcmNoLnYxLlJlbW90ZVNob3RIABIoCgRsZWZ0GAQgASgLMhgudm9pZG1hcmNoLnYxLlBsYXllckxlZnRIABIiCgRmdWxsGAUgASgLMhIudm9pZG1hcmNoLnYxLkZ1bGxIABIvCgtlbmVteV9maXJlZBgGIAEoCzIYLnZvaWRtYXJjaC52MS5FbmVteUZpcmVkSAASNwoPZW5lbXlfZGVzdHJveWVkGAcgASgLMhwudm9pZG1hcmNoLnYxLkVuZW15RGVzdHJveWVkSAASLQoKc2hvdF9lbmRlZBgIIAEoCzIXLnZvaWRtYXJjaC52MS5TaG90RW5kZWRIABIsCglzcXVhZHJvbnMYDCABKAsyFy52b2lkbWFyY2gudjEuU3F1YWRyb25zSAASNwoPc3F1YWRyb25fam9pbmVkGA0gASgLMhwudm9pZG1hcmNoLnYxLlNxdWFkcm9uSm9pbmVkSAASOQoQc3F1YWRyb25fcmVmdXNlZBgOIAEoCzIdLnZvaWRtYXJjaC52MS5TcXVhZHJvblJlZnVzZWRIABI1Cg5waWNrdXBfZHJvcHBlZBgQIAEoCzIbLnZvaWRtYXJjaC52MS5QaWNrdXBEcm9wcGVkSAASMQoMcGlja3VwX3Rha2VuGBEgASgLMhkudm9pZG1hcmNoLnYxLlBpY2t1cFRha2VuSAASOQoQZGVyZWxpY3RfcmVzY3VlZBgSIAEoCzIdLnZvaWRtYXJjaC52MS5EZXJlbGljdFJlc2N1ZWRIABI1Cg5zZWN0b3JfY2xlYXJlZBgTIAEoCzIbLnZvaWRtYXJjaC52MS5TZWN0b3JDbGVhcmVkSAASMwoNZXZlbnRfc3RhcnRlZBgUIAEoCzIaLnZvaWRtYXJjaC52MS5FdmVudFN0YXJ0ZWRIABIvCgtldmVudF9lbmRlZBgVIAEoCzIYLnZvaWRtYXJjaC52MS5FdmVudEVuZGVkSAASKgoIZnJvbnRpZXIYFiABKAsyFi52b2lkbWFyY2gudjEuRnJvbnRpZXJIABIrCglib3NzX2ZlbGwYFyABKAsyFi52b2lkbWFyY2gudjEuQm9zc0ZlbGxIABItCgpzZWFzb25fd29uGBggASgLMhcudm9pZG1hcmNoLnYxLlNlYXNvbldvbkgAEiwKCXN0YW5kaW5ncxgZIAEoCzIXLnZvaWRtYXJjaC52MS5TdGFuZGluZ3NIABIvCgtyYWlkX3dhcm5lZBgaIAEoCzIYLnZvaWRtYXJjaC52MS5SYWlkV2FybmVkSAASLQoKcmFpZF9lbmRlZBgbIAEoCzIXLnZvaWRtYXJjaC52MS5SYWlkRW5kZWRIABIkCgViYXRjaBgcIAEoCzITLnZvaWRtYXJjaC52MS5CYXRjaEgAEjcKD3Jlc3Bhd25fY2hhcmdlcxgdIAEoCzIcLnZvaWRtYXJjaC52MS5SZXNwYXduQ2hhcmdlc0gAEjMKDWNhcHRhaW5fc3Bva2UYHiABKAsyGi52b2lkbWFyY2gudjEuQ2FwdGFpblNwb2tlSABCBgoEa2luZEoECA8QEEoECAkQCkoECAoQC0oECAsQDFIQc3F1YWRyb25fb3JkZXJlZFIRY29tcGFuaW9uX2dyYW50ZWRSEWNvbXBhbmlvbl9yZWZ1c2VkUhNjb21wYW5pb25fZGlzbWlzc2VkIiEKDlJlc3Bhd25DaGFyZ2VzEg8KB2NoYXJnZXMYASABKA0iVwoKUmFpZFdhcm5lZBIrCgdmYWN0aW9uGAEgASgOMhoudm9pZG1hcmNoLnYxLkVuZW15RmFjdGlvbhIOCgZzZWN0b3IYAiABKAkSDAoEdGljaxgDIAEoDSKVAQoJUmFpZEVuZGVkEhAKCGVuZW15X2lkGAEgASgNEisKB2ZhY3Rpb24YAiABKA4yGi52b2lkbWFyY2gudjEuRW5lbXlGYWN0aW9uEhIKCmRyaXZlbl9vZmYYAyABKAgSJwoFZ2FpbnMYBCADKAsyGC52b2lkbWFyY2gudjEuUGlja3VwR2FpbhIMCgR0aWNrGAUgASgNIuUBCgxDYXB0YWluU3Bva2USEAoIZW5lbXlfaWQYASABKA0SJQoEa2luZBgCIAEoDjIXLnZvaWRtYXJjaC52MS5FbmVteUtpbmQSDwoHY2FwdGFpbhgDIAEoDRIrCgZtb21lbnQYBCABKA4yGy52b2lkbWFyY2gudjEuQ2FwdGFpbk1vbWVudBIMCgRsaW5lGAUgASgNEg4KBm51bWJlchgGIAEoDRITCgtwbGF5ZXJfbmFtZRgHIAEoCRINCgVkb3ducxgIIAEoDRIPCgd0cmFpdG9yGAkgASgNEgsKA2xvdxgKIAEoCCKVAQoIQm9zc0ZlbGwSJQoEa2luZBgBIAEoDjIXLnZvaWRtYXJjaC52MS5FbmVteUtpbmQSJwoFZ2FpbnMYAiADKAsyGC52b2lkbWFyY2gudjEuUGlja3VwR2FpbhIMCgR0aWNrGAMgASgNEisKB2ZhY3Rpb24YBCABKA4yGi52b2lkbWFyY2gudjEuRW5lbXlGYWN0aW9uIi4KCEZyb250aWVyEhIKCm9wZW5fcmluZ3MYASABKA0SDgoGb3BlbmVkGAIgAygJItUBCg1QaWNrdXBEcm9wcGVkEgoKAmlkGAEgASgNEiAKBHBhcnQYAiABKAsyEi52b2lkbWFyY2gudjEuUGFydBIJCgF4GAMgASgCEgkKAXkYBCABKAISDAoEdGljaxgFIAEoDRIRCglnb25lX3RpY2sYBiABKA0SEAoIb3duZXJfaWQYByABKAkSEgoKb3duZXJfbmFtZRgIIAEoCRITCgtvd25lcl9jb2xvchgJIAEoDRIWCg5vd25lcl9zcXVhZHJvbhgKIAEoCRIMCgR0aWVyGAsgASgNIlUKC1BpY2t1cFRha2VuEgoKAmlkGAEgASgNEhEKCXBsYXllcl9pZBgCIAEoCRInCgVnYWlucxgDIAMoCzIYLnZvaWRtYXJjaC52MS5QaWNrdXBHYWluIlsKCldvcmxkRXZlbnQSKgoEa2luZBgBIAEoDjIcLnZvaWRtYXJjaC52MS5Xb3JsZEV2ZW50S2luZBIOCgZzZWN0b3IYAiABKAkSEQoJZW5kc190aWNrGAMgASgNIkgKDEV2ZW50U3RhcnRlZBInCgVldmVudBgBIAEoCzIYLnZvaWRtYXJjaC52MS5Xb3JsZEV2ZW50Eg8KB29uZ29pbmcYAiABKAgiQgoKRXZlbnRFbmRlZBInCgVldmVudBgBIAEoCzIYLnZvaWRtYXJjaC52MS5Xb3JsZEV2ZW50EgsKA3dvbhgCIAEoCCKCAQoNU2VjdG9yQ2xlYXJlZBIOCgZzZWN0b3IYASABKAkSDAoEdGljaxgCIAEoDRInCgVnYWlucxgDIAMoCzIYLnZvaWRtYXJjaC52MS5QaWNrdXBHYWluEioKB21pc3Npb24YBCADKAsyGS52b2lkbWFyY2gudjEuUGxheWVyU3RhdHMiYwoPRGVyZWxpY3RSZXNjdWVkEhMKC2RlcmVsaWN0X2lkGAEgASgNEhEKCXBsYXllcl9pZBgCIAEoCRIMCgR0aWNrGAMgASgNSgQIBBAFSgQIBRAGUgZoYW5nYXJSBmRvY2tlZCJFCgpQaWNrdXBHYWluEhEKCXBsYXllcl9pZBgBIAEoCRIkCgZ1bmxvY2sYAiABKAsyFC52b2lkbWFyY2gudjEuVW5sb2NrKnkKBldlYXBvbhIWChJXRUFQT05fVU5TUEVDSUZJRUQQABIWChJXRUFQT05fQVVUT19DQU5OT04QARISCg5XRUFQT05fUk9DS0VUUxACEhgKFFdFQVBPTl9CSUdfU1BBQ0VfR1VOEAMSEQoNV0VBUE9OX1pBUFBFUhAEKnIKBkVuZ2luZRIWChJFTkdJTkVfVU5TUEVDSUZJRUQQABIPCgtFTkdJTkVfQkFTRRABEhQKEEVOR0lORV9CSUdfUFVMU0UQAhIQCgxFTkdJTkVfQlVSU1QQAxIXChNFTkdJTkVfU1VQRVJDSEFSR0VEEAQqeQoGU2hpZWxkEhYKElNISUVMRF9VTlNQRUNJRklFRBAAEhAKDFNISUVMRF9GUk9OVBABEhkKFVNISUVMRF9GUk9OVF9BTkRfU0lERRACEhAKDFNISUVMRF9ST1VORBADEhgKFFNISUVMRF9JTlZJTkNJQklMSVRZEAQq7gEKCUVuZW15S2luZBIaChZFTkVNWV9LSU5EX1VOU1BFQ0lGSUVEEAASFAoQRU5FTVlfS0lORF9TQ09VVBABEhYKEkVORU1ZX0tJTkRfRklHSFRFUhACEhYKEkVORU1ZX0tJTkRfRlJJR0FURRADEhoKFkVORU1ZX0tJTkRfRFJFQUROT1VHSFQQBBIVChFFTkVNWV9LSU5EX0JPTUJFUhAFEhYKEkVORU1ZX0tJTkRfVE9SUEVETxAGEhYKEkVORU1ZX0tJTkRfU1VQUE9SVBAHEhwKGEVORU1ZX0tJTkRfQkFUVExFQ1JVSVNFUhAIKnwKDEVuZW15RmFjdGlvbhIdChlFTkVNWV9GQUNUSU9OX1VOU1BFQ0lGSUVEEAASFwoTRU5FTVlfRkFDVElPTl9LTEFFRBABEhgKFEVORU1ZX0ZBQ1RJT05fTkFJUkFOEAISGgoWRU5FTVlfRkFDVElPTl9OQVVUT0xBThADKuQBCg1DYXB0YWluTW9tZW50Eh4KGkNBUFRBSU5fTU9NRU5UX1VOU1BFQ0lGSUVEEAASGAoUQ0FQVEFJTl9NT01FTlRfRU5URVIQARIXChNDQVBUQUlOX01PTUVOVF9ET1dOEAISGAoUQ0FQVEFJTl9NT01FTlRfQUdBSU4QAxIbChdDQVBUQUlOX01PTUVOVF9BTExfRE9XThAEEhgKFENBUFRBSU5fTU9NRU5UX0xFQVZFEAUSFgoSQ0FQVEFJTl9NT01FTlRfTE9XEAYSFwoTQ0FQVEFJTl9NT01FTlRfRkFMTBAHKm4KDldvcmxkRXZlbnRLaW5kEiAKHFdPUkxEX0VWRU5UX0tJTkRfVU5TUEVDSUZJRUQQABIbChdXT1JMRF9FVkVOVF9LSU5EX0FUVEFDSxABEh0KGVdPUkxEX0VWRU5UX0tJTkRfRElTVFJFU1MQAkJGWkRnaXRodWIuY29tL3N0YXJxdWFrZS92b2lkbWFyY2gvaW50ZXJuYWwvZ2VuL3ZvaWRtYXJjaC92MTt2b2lkbWFyY2h2MWIGcHJvdG8z");
var ShipStateSchema = /* @__PURE__ */ messageDesc(file_voidmarch_v1_messages, 3);
var ClientMessageSchema = /* @__PURE__ */ messageDesc(file_voidmarch_v1_messages, 8);
var ServerMessageSchema = /* @__PURE__ */ messageDesc(file_voidmarch_v1_messages, 38);
var WeaponSchema = /* @__PURE__ */ enumDesc(file_voidmarch_v1_messages, 0);
var Weapon = /* @__PURE__ */ tsEnum(WeaponSchema);
var EngineSchema = /* @__PURE__ */ enumDesc(file_voidmarch_v1_messages, 1);
var Engine = /* @__PURE__ */ tsEnum(EngineSchema);
var ShieldSchema = /* @__PURE__ */ enumDesc(file_voidmarch_v1_messages, 2);
var Shield = /* @__PURE__ */ tsEnum(ShieldSchema);
var EnemyKindSchema = /* @__PURE__ */ enumDesc(file_voidmarch_v1_messages, 3);
var EnemyKind = /* @__PURE__ */ tsEnum(EnemyKindSchema);
var EnemyFactionSchema = /* @__PURE__ */ enumDesc(file_voidmarch_v1_messages, 4);
var EnemyFaction = /* @__PURE__ */ tsEnum(EnemyFactionSchema);
var WorldEventKindSchema = /* @__PURE__ */ enumDesc(file_voidmarch_v1_messages, 6);
var WorldEventKind = /* @__PURE__ */ tsEnum(WorldEventKindSchema);

// src/net/codec.ts
function wireFormatFrom(search) {
  return new URLSearchParams(search).get("wire") === "json" ? "json" : "binary";
}
function encodeClient(message, format) {
  return format === "json" ? toJsonString(ClientMessageSchema, message) : toBinary(ClientMessageSchema, message);
}
function decodeServer(data) {
  if (typeof data === "string") {
    return fromJsonString(ServerMessageSchema, data);
  }
  return fromBinary(ServerMessageSchema, data instanceof Uint8Array ? data : new Uint8Array(data));
}

// src/crosshair.ts
var ARM_CELLS = [2, 3, 4, 5];
var CROSSHAIR_CELLS = [
  [0, 0],
  ...ARM_CELLS.flatMap((d) => [
    [d, 0],
    [-d, 0],
    [0, d],
    [0, -d]
  ])
];
function edgeCells(cells) {
  const key = (x, y) => `${String(x)},${String(y)}`;
  const inside = new Set(cells.map(([x, y]) => key(x, y)));
  const edge = /* @__PURE__ */ new Map();
  for (const [x, y] of cells) {
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1]
    ]) {
      const k = key(x + dx, y + dy);
      if (!inside.has(k)) {
        edge.set(k, [x + dx, y + dy]);
      }
    }
  }
  return [...edge.values()];
}

// src/sim/math.ts
var TAU = Math.PI * 2;
function wrapAngle(angle) {
  return angle - TAU * Math.floor((angle + Math.PI) / TAU);
}
function normalize(x, y) {
  const length = Math.hypot(x, y);
  if (length === 0) {
    return { x: 0, y: 0 };
  }
  return { x: x / length, y: y / length };
}
function seededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = state + 1831565813 >>> 0;
    let t = state;
    t = Math.imul(t ^ t >>> 15, t | 1);
    t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

// src/sim/input.ts
var CONTROL_MODES = ["ship", "screen"];
function toCommand(input) {
  const move = input.moveX === void 0 || input.moveY === void 0 ? normalize(Number(input.right) - Number(input.left), Number(input.down) - Number(input.up)) : capped(input.moveX, input.moveY);
  return { moveX: move.x, moveY: move.y, aimX: input.pointerX, aimY: input.pointerY, fire: input.fire };
}
function capped(x, y) {
  const length = Math.hypot(x, y);
  return length > 1 ? { x: x / length, y: y / length } : { x, y };
}
function moveCrosshair(at2, movementX, movementY, scale, width, height) {
  return {
    x: clamp(at2.x + movementX * scale, 0, Math.max(0, width - 1)),
    y: clamp(at2.y + movementY * scale, 0, Math.max(0, height - 1))
  };
}
function rescalePoint(at2, width, height, toWidth, toHeight) {
  if (width <= 0 || height <= 0) {
    return at2;
  }
  return { x: at2.x * toWidth / width, y: at2.y * toHeight / height };
}
function clamp(value, low, high) {
  return Math.min(Math.max(value, low), high);
}

// src/sim/options.ts
var OPTION_IDS = ["sound", "music", "controls", "snapRotation", "effects", "fpsCap", "resolution", "pixelPerfect", "mouseLock", "hints", "taunts"];
var onOff = (on) => on ? "on" : "off";
var autoText = (option, text2) => option.picked === void 0 ? `auto (${text2(option.auto)})` : text2(option.picked);
function nextPick(option, values, direction = 1) {
  const picks = [void 0, ...values];
  const at2 = option.picked === void 0 ? 0 : values.indexOf(option.picked) + 1;
  return { ...option, picked: picks[(at2 + direction + picks.length) % picks.length] };
}
var FULL_VOLUME = 100;
var isVolume = (id) => id === "sound" || id === "music";
var volumeText = (volume) => volume <= 0 ? "off" : `${String(volume)}%`;
var clampVolume = (volume) => Math.min(FULL_VOLUME, Math.max(0, volume));
function snapVolume(volume) {
  return clampVolume(Math.round(volume / VOLUME_STEP) * VOLUME_STEP);
}
function stepVolume(volume, direction) {
  const steps = clampVolume(volume) / VOLUME_STEP;
  return clampVolume((direction > 0 ? Math.floor(steps) + 1 : Math.ceil(steps) - 1) * VOLUME_STEP);
}
function optionRows(options) {
  const values = {
    sound: ["Sound", volumeText(options.sound)],
    music: ["Music", volumeText(options.music)],
    controls: ["Controls", options.controls === "ship" ? "ship-relative" : "screen-relative"],
    snapRotation: ["Rotation", options.snapRotation ? `${String(ROTATION_SNAP_STEPS)} directions` : "free"],
    effects: ["Effects", autoText(options.effects, onOff)],
    fpsCap: ["Frame rate", options.fpsCap ? `capped at ${String(FPS_CAP)}` : "the display's own"],
    resolution: ["Resolution", autoText(options.resolution, (r) => r)],
    pixelPerfect: ["Pixel-perfect", onOff(options.pixelPerfect)],
    mouseLock: ["Mouse", options.mouseLock ? "kept in the window" : "free"],
    hints: ["Hints", onOff(options.hints)],
    taunts: ["Boss taunts", onOff(options.taunts)]
  };
  return OPTION_IDS.map((id) => {
    const row = { id, label: values[id][0], value: values[id][1] };
    return isVolume(id) ? { ...row, volume: options[id] } : row;
  });
}
function changeOption(options, id) {
  if (isVolume(id)) {
    return { ...options, [id]: options[id] <= 0 ? FULL_VOLUME : stepVolume(options[id], -1) };
  }
  if (id === "controls") {
    const next = CONTROL_MODES[(CONTROL_MODES.indexOf(options.controls) + 1) % CONTROL_MODES.length] ?? options.controls;
    return { ...options, controls: next };
  }
  if (id === "effects") {
    return { ...options, effects: nextPick(options.effects, [true, false]) };
  }
  if (id === "resolution") {
    return { ...options, resolution: nextPick(options.resolution, ["full", "low"]) };
  }
  return { ...options, [id]: !options[id] };
}
function stepOption(options, id, direction) {
  if (isVolume(id)) {
    return { ...options, [id]: stepVolume(options[id], direction) };
  }
  if (id === "effects") {
    return { ...options, effects: nextPick(options.effects, [true, false], direction) };
  }
  if (id === "resolution") {
    return { ...options, resolution: nextPick(options.resolution, ["full", "low"], direction) };
  }
  return changeOption(options, id);
}
function slideOption(options, id, volume) {
  return isVolume(id) ? { ...options, [id]: snapVolume(volume) } : options;
}
function moveSelection(selected, step, rows) {
  return rows === 0 ? 0 : ((selected + step) % rows + rows) % rows;
}

// src/settings.ts
var CONTROL_MODE_KEY = "voidmarch.controlMode";
function browserStorage() {
  try {
    return window.localStorage;
  } catch {
    return void 0;
  }
}
function loadControlMode(store = browserStorage()) {
  try {
    const saved = store?.getItem(CONTROL_MODE_KEY);
    return CONTROL_MODES.find((mode) => mode === saved) ?? "screen";
  } catch {
    return "screen";
  }
}
function saveControlMode(mode, store = browserStorage()) {
  try {
    store?.setItem(CONTROL_MODE_KEY, mode);
  } catch {
  }
}
var AUDIO_KEY = "voidmarch.audio";
var DEFAULT_AUDIO = { sound: 100, music: 100 };
function savedVolume(volume, on) {
  if (typeof volume === "number" && Number.isFinite(volume)) {
    return snapVolume(volume);
  }
  return on === void 0 ? void 0 : on ? 100 : 0;
}
function loadAudioSettings(store = browserStorage()) {
  try {
    const parsed = JSON.parse(store?.getItem(AUDIO_KEY) ?? "null");
    if (typeof parsed !== "object" || parsed === null) {
      return { ...DEFAULT_AUDIO };
    }
    const saved = parsed;
    const muted = typeof saved.muted === "boolean" ? saved.muted : void 0;
    const music = typeof saved.music === "boolean" ? saved.music : void 0;
    return {
      sound: savedVolume(saved.sound, muted === void 0 ? void 0 : !muted) ?? DEFAULT_AUDIO.sound,
      music: savedVolume(saved.music, muted === true ? false : music) ?? DEFAULT_AUDIO.music
    };
  } catch {
    return { ...DEFAULT_AUDIO };
  }
}
function saveAudioSettings(settings, store = browserStorage()) {
  try {
    store?.setItem(AUDIO_KEY, JSON.stringify(settings));
  } catch {
  }
}
var DISPLAY_KEY = "voidmarch.display";
var RESOLUTION_SETTINGS = ["auto", "full", "low"];
var DEFAULT_DISPLAY = { fpsCap: false, resolution: "auto", pointerLock: true, pixelPerfect: true };
function loadDisplaySettings(store = browserStorage()) {
  try {
    const parsed = JSON.parse(store?.getItem(DISPLAY_KEY) ?? "null");
    if (typeof parsed !== "object" || parsed === null) {
      return { ...DEFAULT_DISPLAY };
    }
    const saved = parsed;
    return {
      fpsCap: typeof saved.fpsCap === "boolean" ? saved.fpsCap : DEFAULT_DISPLAY.fpsCap,
      resolution: RESOLUTION_SETTINGS.find((r) => r === saved.resolution) ?? (saved.cssPixels === true ? "low" : DEFAULT_DISPLAY.resolution),
      pointerLock: typeof saved.pointerLock === "boolean" ? saved.pointerLock : DEFAULT_DISPLAY.pointerLock,
      pixelPerfect: typeof saved.pixelPerfect === "boolean" ? saved.pixelPerfect : DEFAULT_DISPLAY.pixelPerfect
    };
  } catch {
    return { ...DEFAULT_DISPLAY };
  }
}
function saveDisplaySettings(settings, store = browserStorage()) {
  try {
    store?.setItem(DISPLAY_KEY, JSON.stringify(settings));
  } catch {
  }
}
var VIEW_KEY = "voidmarch.view";
var DEFAULT_VIEW = { snapRotation: false, effects: void 0 };
function loadViewSettings(store = browserStorage()) {
  try {
    const parsed = JSON.parse(store?.getItem(VIEW_KEY) ?? "null");
    if (typeof parsed !== "object" || parsed === null) {
      return { ...DEFAULT_VIEW };
    }
    const saved = parsed;
    return {
      snapRotation: typeof saved.snapRotation === "boolean" ? saved.snapRotation : DEFAULT_VIEW.snapRotation,
      effects: typeof saved.effects === "boolean" ? saved.effects : DEFAULT_VIEW.effects
    };
  } catch {
    return { ...DEFAULT_VIEW };
  }
}
function saveViewSettings(settings, store = browserStorage()) {
  try {
    store?.setItem(VIEW_KEY, JSON.stringify(settings));
  } catch {
  }
}
var AUTO_KEY = "voidmarch.autoQuality";
function loadAutoMemory(store) {
  try {
    const parsed = JSON.parse(store?.getItem(AUTO_KEY) ?? "null");
    if (typeof parsed !== "object" || parsed === null || !("renderer" in parsed) || typeof parsed.renderer !== "string") {
      return void 0;
    }
    const saved = parsed;
    const memory = { renderer: parsed.renderer };
    for (const step of ["resolution", "effects"]) {
      const at2 = saved[step];
      if (typeof at2 === "number" && Number.isFinite(at2)) {
        memory[step] = at2;
      }
    }
    return memory;
  } catch {
    return void 0;
  }
}
function saveAutoMemory(memory, store) {
  try {
    if (memory.resolution === void 0 && memory.effects === void 0) {
      store?.removeItem(AUTO_KEY);
    } else {
      store?.setItem(AUTO_KEY, JSON.stringify(memory));
    }
  } catch {
  }
}
function loadAutoSteps(now2, renderer, store = browserStorage()) {
  const memory = loadAutoMemory(store);
  const fresh = (at2) => at2 !== void 0 && now2 - at2 < AUTO_MEMORY_MS;
  if (memory === void 0 || renderer !== void 0 && memory.renderer !== renderer) {
    return { resolution: false, effects: false };
  }
  return { resolution: fresh(memory.resolution), effects: fresh(memory.effects) };
}
function saveAutoStep(step, now2, renderer, store = browserStorage()) {
  const memory = loadAutoMemory(store);
  saveAutoMemory({ ...memory?.renderer === renderer ? memory : { renderer }, [step]: now2 }, store);
}
function forgetAutoStep(step, store = browserStorage()) {
  const memory = loadAutoMemory(store);
  if (memory !== void 0) {
    const { resolution, effects } = memory;
    saveAutoMemory(
      {
        renderer: memory.renderer,
        ...step === "resolution" || resolution === void 0 ? {} : { resolution },
        ...step === "effects" || effects === void 0 ? {} : { effects }
      },
      store
    );
  }
}
var TOKEN_KEY = "voidmarch.token";
function loadToken(store = browserStorage()) {
  try {
    return store?.getItem(TOKEN_KEY) ?? void 0;
  } catch {
    return void 0;
  }
}
var OLD_TOKENS_KEY = "voidmarch.oldTokens";
var MAX_OLD_TOKENS = 5;
function loadOldTokens(store = browserStorage()) {
  try {
    const parsed = JSON.parse(store?.getItem(OLD_TOKENS_KEY) ?? "[]");
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed.filter((token) => typeof token === "string").slice(0, MAX_OLD_TOKENS);
  } catch {
    return [];
  }
}
function setTokenAside(token, store = browserStorage()) {
  saveOldTokens([token, ...loadOldTokens(store).filter((t) => t !== token)], store);
  try {
    if (store?.getItem(TOKEN_KEY) === token) {
      store.removeItem(TOKEN_KEY);
    }
  } catch {
  }
}
function saveOldTokens(tokens, store) {
  try {
    store?.setItem(OLD_TOKENS_KEY, JSON.stringify(tokens.slice(0, MAX_OLD_TOKENS)));
  } catch {
  }
}
var SQUADRON_KEY = "voidmarch.squadron";
function loadLastSquadron(store = browserStorage()) {
  try {
    return store?.getItem(SQUADRON_KEY) ?? void 0;
  } catch {
    return void 0;
  }
}
function saveLastSquadron(name, store = browserStorage()) {
  try {
    store?.setItem(SQUADRON_KEY, name);
  } catch {
  }
}
var SEEN_SEASON_KEY = "voidmarch.seasonSeen";
function loadSeenSeason(store = browserStorage()) {
  try {
    return store?.getItem(SEEN_SEASON_KEY) ?? void 0;
  } catch {
    return void 0;
  }
}
function saveSeenSeason(season, store = browserStorage()) {
  try {
    store?.setItem(SEEN_SEASON_KEY, season);
  } catch {
  }
}
var BLOOM_BROKEN_KEY = "voidmarch.bloomBroken.2";
function loadBloomBroken(store = browserStorage()) {
  try {
    return store?.getItem(BLOOM_BROKEN_KEY) === "1";
  } catch {
    return false;
  }
}
function saveBloomBroken(store = browserStorage()) {
  try {
    store?.setItem(BLOOM_BROKEN_KEY, "1");
  } catch {
  }
}
var HINTS_KEY = "voidmarch.hints";
function loadHints(store = browserStorage()) {
  try {
    const parsed = JSON.parse(store?.getItem(HINTS_KEY) ?? "null");
    if (typeof parsed !== "object" || parsed === null) {
      return { on: true, seen: [] };
    }
    const saved = parsed;
    const seen = Array.isArray(saved.seen) ? saved.seen : [];
    return {
      on: typeof saved.on === "boolean" ? saved.on : true,
      seen: seen.filter((id) => typeof id === "string")
    };
  } catch {
    return { on: true, seen: [] };
  }
}
function saveHints(hints, store = browserStorage()) {
  try {
    store?.setItem(HINTS_KEY, JSON.stringify(hints));
  } catch {
  }
}
var TAUNTS_KEY = "voidmarch.taunts";
function loadTaunts(store = browserStorage()) {
  try {
    return store?.getItem(TAUNTS_KEY) !== "off";
  } catch {
    return true;
  }
}
function saveTaunts(on, store = browserStorage()) {
  try {
    store?.setItem(TAUNTS_KEY, on ? "on" : "off");
  } catch {
  }
}

// src/settingsscreen.ts
var REPORT_BUTTON = "Copy debug report";
var REPORT_BUTTON_COPIED = "Copied";
var REPORT_BUTTON_NOT_COPIED = "Could not copy";
var SettingsScreen = class {
  form;
  list;
  report;
  change;
  reportTimer;
  rows = [];
  selected = 0;
  /** copyReport copies the debug report, and says whether it worked. */
  constructor(change, copyReport, doc = document) {
    this.change = change;
    this.form = doc.querySelector("#settings-form");
    this.list = doc.querySelector("#settings-rows");
    this.report = doc.querySelector("#settings-report");
    this.report?.addEventListener("click", () => {
      void copyReport().then((copied) => {
        this.reported(copied);
      });
    });
    this.form?.addEventListener("submit", (event) => {
      event.preventDefault();
    });
    this.list?.addEventListener("pointerdown", (event) => {
      if (event.target instanceof HTMLInputElement) {
        this.pick(rowIndex(event.target));
      } else {
        event.preventDefault();
      }
    });
    this.list?.addEventListener("click", (event) => {
      const index = rowIndex(event.target);
      const row = this.rows[index];
      if (row === void 0) {
        return;
      }
      this.selected = index;
      if (row.volume === void 0) {
        this.change(row, 0);
      } else {
        this.update(this.rows);
      }
    });
    this.list?.addEventListener("input", (event) => {
      const index = rowIndex(event.target);
      const row = this.rows[index];
      if (row !== void 0 && event.target instanceof HTMLInputElement) {
        this.selected = index;
        this.change(row, { volume: event.target.valueAsNumber });
      }
    });
    this.list?.addEventListener("focusin", (event) => {
      this.pick(rowIndex(event.target));
    });
  }
  /** Picks the row at index, if there is one and it isn't picked yet. */
  pick(index) {
    if (this.rows[index] !== void 0 && index !== this.selected) {
      this.selected = index;
      this.update(this.rows);
    }
  }
  get open() {
    return this.form !== null && !this.form.hidden;
  }
  /** Opens the screen on its first row. */
  show(rows) {
    this.selected = 0;
    this.update(rows);
    if (this.form !== null) {
      this.form.hidden = false;
    }
  }
  /** Shows the rows' current values, changing the rows in place so a drag on a slider goes on. */
  update(rows) {
    this.rows = rows;
    const list = this.list;
    if (list === null) {
      return;
    }
    if (!sameRows(list, rows)) {
      list.replaceChildren(...rows.map((row, i) => makeRow(list.ownerDocument, row, i)));
    }
    rows.forEach((row, i) => {
      const element = list.children[i];
      if (element !== void 0) {
        showRow(element, row, i === this.selected);
      }
    });
    const focused = list.ownerDocument.activeElement;
    if (focused instanceof HTMLInputElement && list.contains(focused) && rowIndex(focused) !== this.selected) {
      focused.blur();
    }
    list.children[this.selected]?.scrollIntoView({ block: "nearest" });
  }
  hide() {
    const focused = this.form?.ownerDocument.activeElement;
    if (focused instanceof HTMLElement && this.form?.contains(focused) === true) {
      focused.blur();
    }
    if (this.form !== null) {
      this.form.hidden = true;
    }
    this.resetReport();
  }
  /** Says on the button whether the report was copied, for a while; not after the screen closed. */
  reported(copied) {
    const view = this.report?.ownerDocument.defaultView;
    if (!this.open || this.report === null || view === null || view === void 0) {
      return;
    }
    this.report.textContent = copied ? REPORT_BUTTON_COPIED : REPORT_BUTTON_NOT_COPIED;
    this.report.classList.toggle("copied", copied);
    view.clearTimeout(this.reportTimer);
    this.reportTimer = view.setTimeout(() => {
      this.resetReport();
    }, NOTICE_MS);
  }
  resetReport() {
    this.report?.ownerDocument.defaultView?.clearTimeout(this.reportTimer);
    this.reportTimer = void 0;
    if (this.report !== null) {
      this.report.textContent = REPORT_BUTTON;
      this.report.classList.remove("copied");
    }
  }
  /** Handles a key while open: up and down pick a row, Enter and Space change it, and left and right change it that way. Returns whether the key was the screen's. */
  key(event) {
    switch (event.code) {
      case "ArrowUp":
      case "ArrowDown":
        event.preventDefault();
        this.selected = moveSelection(this.selected, event.code === "ArrowUp" ? -1 : 1, this.rows.length);
        this.update(this.rows);
        return true;
      case "Enter":
      case "Space":
      case "ArrowLeft":
      case "ArrowRight": {
        event.preventDefault();
        const row = this.rows[this.selected];
        if (row !== void 0) {
          this.change(row, event.code === "ArrowLeft" ? -1 : event.code === "ArrowRight" ? 1 : 0);
        }
        return true;
      }
      default:
        return false;
    }
  }
};
function rowIndex(target) {
  const row = target instanceof Element ? target.closest("[data-row]") : null;
  return Number(row?.dataset.row);
}
function sameRows(list, rows) {
  return list.children.length === rows.length && rows.every((row, i) => list.children[i]?.getAttribute("data-id") === row.id);
}
function makeRow(doc, row, index) {
  const element = doc.createElement(row.volume === void 0 ? "button" : "div");
  if (element instanceof HTMLButtonElement) {
    element.type = "button";
  }
  element.className = row.volume === void 0 ? "settings-row" : "settings-row volume";
  element.dataset.row = String(index);
  element.dataset.id = row.id;
  const label = doc.createElement("span");
  label.className = "label";
  label.textContent = row.label;
  const value = doc.createElement("span");
  value.className = "value";
  if (row.volume === void 0) {
    element.append(label, value);
    return element;
  }
  const slider = doc.createElement("input");
  slider.type = "range";
  slider.min = "0";
  slider.max = "100";
  slider.step = String(VOLUME_STEP);
  slider.setAttribute("aria-label", row.label);
  element.append(label, slider, value);
  return element;
}
function showRow(element, row, selected) {
  element.classList.toggle("selected", selected);
  const value = element.querySelector(".value");
  if (value !== null && value.textContent !== row.value) {
    value.textContent = row.value;
  }
  const slider = element.querySelector("input");
  if (slider === null || row.volume === void 0) {
    return;
  }
  if (slider.valueAsNumber !== row.volume) {
    slider.value = String(row.volume);
  }
  slider.setAttribute("aria-valuetext", row.value);
  slider.style.setProperty("--fill", `${String(row.volume)}%`);
}

// src/elsewherescreen.ts
var ElsewhereScreen = class {
  form;
  play;
  playHere = () => void 0;
  constructor(doc = document) {
    this.form = doc.querySelector("#elsewhere-form");
    this.play = doc.querySelector("#elsewhere-play");
    this.form?.addEventListener("submit", (event) => {
      event.preventDefault();
      this.choose();
    });
  }
  get open() {
    return this.form !== null && !this.form.hidden;
  }
  /** Opens the screen; playHere runs once, when the player takes the game back. */
  show(touch, playHere) {
    if (this.form === null) {
      return;
    }
    this.playHere = playHere;
    this.form.hidden = false;
    if (!touch) {
      this.play?.focus({ preventScroll: true });
    }
  }
  /** Takes the game back to this tab, once per showing. */
  choose() {
    if (!this.open || this.form === null) {
      return;
    }
    this.form.hidden = true;
    this.playHere();
  }
};

// src/sim/hud.ts
function hullPips(damage) {
  return { on: Math.min(MAX_DAMAGE, Math.max(0, MAX_DAMAGE - Math.floor(damage))), of: MAX_DAMAGE };
}
function shieldPips(shield, strength) {
  return { on: Math.min(strength, Math.max(0, Math.floor(shield))), of: strength };
}
function rejoinPips(charges, online) {
  return online ? { on: Math.min(MAX_RESPAWN_CHARGES, Math.max(0, Math.floor(charges))), of: MAX_RESPAWN_CHARGES } : void 0;
}
function startNotice(text2, nowMs) {
  return { text: text2, untilMs: nowMs + NOTICE_MS };
}
function noticeAt(notice, nowMs) {
  return notice !== void 0 && nowMs < notice.untilMs ? notice.text : void 0;
}
function panelRows(state) {
  const rows = [];
  const row = (label, value, alert = false) => {
    rows.push({ label, value, alert });
  };
  if (state.squadron !== void 0) {
    row("Squadron", state.squadron);
  }
  if (state.sector !== void 0) {
    const { name, state: what } = state.sector;
    row("You're in", what === "home" ? `${name}, the home sector` : what === "unknown" ? name : `${name}, ${what}`);
  }
  if (state.mission !== void 0 && state.mission !== "") {
    row("Mission", `${state.mission === state.attack ? "Defend" : "Clear"} sector ${state.mission}`);
  }
  if (state.event !== "") {
    row("Alert", state.event, true);
  }
  return rows;
}
var DOWN_PANEL_GAP = "      ";
function downPanelText(state) {
  const respawn = state.canRespawn ? state.touch ? ["respawn with a button above"] : ["[H] respawn at home", ...state.beside === void 0 || state.charges <= 0 ? [] : [`[J] respawn beside ${state.beside} (${String(state.charges)} left)`]] : [`respawn in ${String(Math.ceil(state.wait))} s`];
  const choices = [...respawn, ...state.squadron && !state.touch ? ["[C] switch squadron"] : []].join(DOWN_PANEL_GAP);
  const gap = downPanelHint(state) === void 0 ? [""] : [];
  return ["You're down", ...gap, choices, "or wait: a friend next to you brings you back"].join("\n");
}
function downPanelHint(state) {
  if (state.touch || !state.canRespawn || state.beside === void 0 || state.charges > 0) {
    return void 0;
  }
  return `[J] respawn beside ${state.beside}: save a ship first`;
}
function connectionToast(status) {
  switch (status) {
    case void 0:
      return "Playing alone";
    case "online":
      return void 0;
    case "full":
      return "The frontier is full, try again soon";
    case "offline":
      return "Offline, reconnecting";
    case "elsewhere":
      return "Playing in another tab";
    default:
      return "Connecting";
  }
}

// src/sim/cards.ts
var cssColor = (color) => `#${color.toString(16).padStart(6, "0")}`;
function playerCard(p) {
  const down = p.damage >= MAX_DAMAGE;
  return {
    id: p.id,
    name: p.name,
    color: cssColor(p.color),
    portrait: damageState(p.damage),
    hull: hullPips(p.damage),
    shield: shieldPips(p.shield, Math.min(p.strength, MAX_DAMAGE)),
    down,
    revive: down ? Math.round(Math.min(1, Math.max(0, p.revive)) * 100) : 0
  };
}
function playerCards(players, squadron, joined = []) {
  const place = (p) => {
    const i = joined.indexOf(p.id);
    return i < 0 ? joined.length : i;
  };
  return squadron === "" ? [] : players.filter((p) => p.squadron === squadron).sort((a, b) => place(a) - place(b)).slice(0, MAX_CARDS).map(playerCard);
}

// src/hud.ts
var TOAST_FADE_MS = 600;
var HudView = class _HudView {
  root;
  gauge;
  panel;
  toastBox;
  cardBox;
  gaugeKey = "";
  panelKey = "";
  cardsKey = "";
  /** Each card drawn, by player, with what it showed. */
  cardEls = /* @__PURE__ */ new Map();
  toasts = /* @__PURE__ */ new Map();
  fit;
  /** The slot whose drop-up is open (#191). */
  open;
  /** Whether a part of the HUD showed, hid or may have changed size since takeShown last asked. */
  shownChanged = false;
  constructor(fit, doc = document) {
    this.fit = fit;
    this.root = doc.querySelector("#hud");
    this.gauge = doc.querySelector("#hud-gauge");
    this.panel = doc.querySelector("#hud-panel");
    this.toastBox = doc.querySelector("#hud-toasts");
    this.cardBox = doc.querySelector("#hud-cards");
    this.cardBox?.style.setProperty("--columns", String(MAX_DAMAGE));
    this.gauge?.addEventListener("pointerdown", (event) => {
      const target = event.target instanceof Element ? event.target : null;
      const option = target?.closest("[data-part]");
      const slot = target?.closest("[data-slot]");
      event.preventDefault();
      event.stopPropagation();
      if (option !== null && option !== void 0 && this.open !== void 0) {
        this.fit(this.open, option.dataset.part ?? "");
        this.close();
      } else if (slot !== null && slot !== void 0) {
        const kind = slot.dataset.slot;
        this.setOpen(this.open === kind ? void 0 : kind);
      }
    });
    doc.addEventListener("pointerdown", () => {
      this.close();
    });
  }
  /** Whether a slot's drop-up is open, so the scene's Esc closes it first. */
  get dropOpen() {
    return this.open;
  }
  /** Opens a slot's drop-up, as a tap of its key does (#259). */
  show(kind) {
    this.setOpen(kind);
  }
  /** Closes the drop-up, if it's open. */
  close() {
    this.setOpen(void 0);
  }
  setOpen(kind) {
    if (kind === this.open) {
      return;
    }
    this.open = kind;
    this.gaugeKey = "";
  }
  /** The panel's rows as "Label: value", for the E2E tests. */
  get rowTexts() {
    const cells = [...this.panel?.children ?? []].map((el) => el.textContent);
    const rows = [];
    for (let i = 0; i + 1 < cells.length; i += 2) {
      rows.push(`${cells[i] ?? ""}: ${cells[i + 1] ?? ""}`);
    }
    return rows;
  }
  /** The texts of the toasts on screen, fading ones excluded, for the E2E tests. */
  get toastTexts() {
    return [...this.toasts.entries()].filter(([, el]) => !el.classList.contains("gone")).map(([text2]) => text2);
  }
  /**
   * What covers the HUD this frame: the full map hides all of it, and a
   * screen or the down panel all but the toasts (#221). A drop-up out of
   * sight closes, or it would take the Esc meant for the screen.
   */
  cover(map, screen) {
    if (this.root === null) {
      return;
    }
    if (this.root.hidden !== map) {
      this.root.hidden = map;
      this.shownChanged = true;
    }
    if (this.root.classList.contains("toasts-only") !== screen) {
      this.root.classList.toggle("toasts-only", screen);
      this.shownChanged = true;
    }
    if (map || screen) {
      this.close();
    }
  }
  /**
   * Whether a part of the HUD showed or hid since the last call, the whole
   * HUD, the panel or a card, or the panel was drawn again. The edge arrows
   * then read where it is at once, since the page's own notice of the change
   * comes a frame late (#606).
   */
  takeShown() {
    const changed = this.shownChanged;
    this.shownChanged = false;
    return changed;
  }
  update(frame) {
    if (this.root === null) {
      return;
    }
    this.drawGauge(frame);
    this.drawPanel(frame.rows);
    this.drawCards(frame.players, frame.squadron, frame.joined);
    this.drawToasts(frame.toasts);
  }
  /** The players' cards as their ids, for the E2E tests. */
  get cardIds() {
    return [...this.cardBox?.querySelectorAll(".hud-card") ?? []].map((el) => el.dataset.player ?? "");
  }
  /** Your squadmates' cards under the panel (#526); one that didn't change stays as it is. */
  drawCards(players, squadron, joined) {
    const box = this.cardBox;
    if (box === null) {
      return;
    }
    const cards = playerCards(players, squadron, joined);
    const key = JSON.stringify(cards);
    if (key === this.cardsKey) {
      return;
    }
    this.cardsKey = key;
    this.shownChanged ||= cards.length !== this.cardEls.size;
    const doc = box.ownerDocument;
    const drawn = new Map(this.cardEls);
    this.cardEls.clear();
    box.replaceChildren(
      ...cards.map((card) => {
        const cardKey = JSON.stringify(card);
        const old = drawn.get(card.id);
        const el = old?.key === cardKey ? old.el : _HudView.card(doc, card);
        this.cardEls.set(card.id, { key: cardKey, el });
        return el;
      })
    );
  }
  /** One player's card: their ship as a portrait in their color, their name, and the hull and shield blocks, or DOWN and the revive. */
  static card(doc, card) {
    const el = doc.createElement("div");
    el.className = card.down ? "hud-card down" : "hud-card";
    el.dataset.player = card.id;
    el.dataset.hull = String(card.hull.on);
    el.dataset.shield = String(card.shield.on);
    el.dataset.portrait = card.portrait;
    const frame = doc.createElement("span");
    frame.className = "portrait";
    if (!card.down) {
      frame.style.borderColor = card.color;
    }
    const ship = doc.createElement("img");
    ship.alt = "";
    ship.src = portraitUrl(card.portrait);
    frame.append(ship);
    const name = doc.createElement("span");
    name.className = "name";
    name.style.color = card.color;
    name.textContent = card.name;
    const blocks = doc.createElement("span");
    blocks.className = "blocks";
    if (card.down) {
      const down = doc.createElement("span");
      down.className = "down-label";
      down.textContent = "DOWN";
      const bar = doc.createElement("span");
      bar.className = "revive";
      const fill2 = doc.createElement("i");
      fill2.style.width = `${String(card.revive)}%`;
      bar.append(fill2);
      blocks.append(down, bar);
    } else {
      for (const [kind, pips] of [
        ["hull", card.hull],
        ["shield", card.shield]
      ]) {
        for (let i = 0; i < pips.of; i++) {
          const pip = doc.createElement("span");
          pip.className = i < pips.on ? `pip ${kind} on` : `pip ${kind}`;
          blocks.append(pip);
        }
      }
    }
    el.append(frame, name, blocks);
    return el;
  }
  drawGauge(frame) {
    const key = JSON.stringify([frame.slots, frame.hull, frame.shield, frame.column, this.open, frame.callout]);
    if (this.gauge === null || key === this.gaugeKey) {
      return;
    }
    this.gaugeKey = key;
    const doc = this.gauge.ownerDocument;
    const slots = doc.createElement("div");
    slots.className = "hud-slots";
    for (const slot of frame.slots) {
      const box = doc.createElement("div");
      box.className = ["hud-slot", ...slot.kind === this.open ? ["open"] : [], ...slot.kind === frame.callout ? ["callout"] : []].join(" ");
      box.title = `${slot.name} (${slot.key})`;
      box.dataset.slot = slot.kind;
      box.style.borderColor = slot.kind === this.open ? "" : slot.color;
      const keyLabel = doc.createElement("span");
      keyLabel.className = "key";
      keyLabel.textContent = slot.key;
      box.append(_HudView.icon(doc, slot.file), keyLabel);
      slots.append(box);
    }
    const bars = doc.createElement("div");
    const { column } = frame;
    bars.className = column === void 0 ? "hud-bars" : "hud-bars wide";
    bars.append(..._HudView.pipRow(doc, "HULL", frame.hull, "hull"));
    if (column !== void 0) {
      bars.append(..._HudView.pipRow(doc, "REJOIN", column.rejoin, "rejoin"));
    }
    bars.append(..._HudView.pipRow(doc, "SHIELD", frame.shield, "shield"));
    if (column !== void 0) {
      const kills = doc.createElement("span");
      kills.className = "hud-kills";
      kills.textContent = String(column.kills);
      bars.append(_HudView.label(doc, "KILLS", true), kills);
    }
    this.gauge.replaceChildren(slots, bars);
    const open = frame.slots.find((s) => s.kind === this.open);
    if (open !== void 0) {
      this.drawDrop(doc, open, slots);
    }
  }
  /** A row of the gauge's bars: its label, then its pips. */
  static pipRow(doc, label, pips, kind) {
    const row = doc.createElement("span");
    row.className = `hud-pips ${kind}`;
    for (let i = 0; i < pips.of; i++) {
      const pip = doc.createElement("span");
      pip.className = i < pips.on ? "pip on" : "pip";
      row.append(pip);
    }
    return [_HudView.label(doc, label, kind === "rejoin"), row];
  }
  /** A bar's label; the second column's keep apart from the first's pips. */
  static label(doc, text2, second) {
    const name = doc.createElement("span");
    name.textContent = text2;
    if (second) {
      name.className = "second";
    }
    return name;
  }
  /** The open slot's drop-up, above it, its icons in one column with the slot's (#191). */
  drawDrop(doc, slot, slots) {
    const drop = doc.createElement("div");
    drop.className = "hud-drop";
    const title = doc.createElement("div");
    title.className = "title";
    title.textContent = `${slot.kind.toUpperCase()} \xB7 ${slot.key} cycles`;
    drop.append(title);
    for (const option of slot.options) {
      const row = doc.createElement("div");
      row.className = option.part === slot.part ? "option fitted" : "option";
      row.dataset.part = option.part;
      const text2 = doc.createElement("span");
      const name = doc.createElement("span");
      name.className = "name";
      name.textContent = option.name;
      name.style.color = option.color;
      const hint = doc.createElement("span");
      hint.className = "hint";
      hint.textContent = option.hint;
      text2.append(name, hint);
      row.append(_HudView.icon(doc, option.file), text2);
      drop.append(row);
    }
    this.gauge?.append(drop);
    const slotIcon = slots.querySelector(`[data-slot="${slot.kind}"] i`)?.getBoundingClientRect();
    const listIcon = drop.querySelector(".option i")?.getBoundingClientRect();
    if (slotIcon !== void 0 && listIcon !== void 0) {
      drop.style.left = `${String(drop.offsetLeft + slotIcon.left - listIcon.left)}px`;
    }
  }
  /** The texts of the open drop-up's parts, for the E2E tests. */
  get dropParts() {
    return [...this.gauge?.querySelectorAll(".hud-drop [data-part]") ?? []].map((el) => el.dataset.part ?? "");
  }
  static icon(doc, file) {
    const icon = doc.createElement("i");
    icon.style.backgroundImage = `url(${partIconUrl(file)})`;
    return icon;
  }
  drawPanel(rows) {
    const key = JSON.stringify(rows);
    if (this.panel === null || key === this.panelKey) {
      return;
    }
    this.panelKey = key;
    const doc = this.panel.ownerDocument;
    this.shownChanged = true;
    this.panel.hidden = rows.length === 0;
    this.panel.replaceChildren(
      ...rows.flatMap((row) => {
        const label = doc.createElement("span");
        label.className = "k";
        label.textContent = row.label;
        const value = doc.createElement("span");
        value.textContent = row.value;
        if (row.alert) {
          value.className = "alert";
        }
        return [label, value];
      })
    );
  }
  drawToasts(texts) {
    if (this.toastBox === null) {
      return;
    }
    const doc = this.toastBox.ownerDocument;
    for (const [text2, el] of this.toasts) {
      if (!texts.includes(text2) && !el.classList.contains("gone")) {
        el.classList.add("gone");
        setTimeout(() => {
          el.remove();
          if (this.toasts.get(text2) === el) {
            this.toasts.delete(text2);
          }
        }, TOAST_FADE_MS);
      }
    }
    for (const text2 of texts) {
      const shown = this.toasts.get(text2);
      if (shown !== void 0 && !shown.classList.contains("gone")) {
        continue;
      }
      shown?.remove();
      const el = doc.createElement("div");
      el.className = "hud-toast";
      el.textContent = text2;
      this.toastBox.append(el);
      this.toasts.set(text2, el);
    }
  }
};

// src/sim/captains.ts
function captainOf(id) {
  return CAPTAINS[id - 1];
}
var FACE_ROWS = { klaed: 0, nairan: 1, nautolan: 2, battlecruiser: 3 };
var MOODS = ["normal", "scared", "fallen"];
var MOMENT_LOW = 6;
var MOMENT_FALL = 7;
var NUMBER_WORDS = [
  "zero",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
  "eleven",
  "twelve",
  "thirteen",
  "fourteen",
  "fifteen",
  "sixteen"
];
var numberWord = (n) => NUMBER_WORDS[n] ?? String(n);
var capitalized = (word) => word.charAt(0).toUpperCase() + word.slice(1);
function fill(text2, spoke) {
  return text2.replace(/\{(\w+)\}/g, (_match, place, at2) => {
    switch (place) {
      case "number":
        return /(^|[.!?] )$/.test(text2.slice(0, at2)) ? capitalized(numberWord(spoke.number)) : numberWord(spoke.number);
      case "name":
        return spoke.playerName;
      case "downs":
        return String(spoke.downs);
      default:
        return captainOf(spoke.traitor)?.name ?? "";
    }
  });
}
function captainPitch(id) {
  const captain = captainOf(id);
  const fleet = CAPTAINS.filter((c) => c.fleet === captain?.fleet);
  const at2 = fleet.findIndex((c) => c.name === captain?.name);
  return at2 < 0 ? 1 : 1 + CAPTAIN_PITCH_SPREAD * (2 * at2 / (fleet.length - 1) - 1);
}
function captainLine(spoke, kind) {
  const captain = captainOf(spoke.captain);
  const text2 = captain === void 0 ? void 0 : CAPTAIN_LINES[captain.fleet][spoke.moment - 1]?.[spoke.line];
  if (captain === void 0 || text2 === void 0) {
    return void 0;
  }
  return {
    who: `${captain.name}, ${captain.title}`,
    text: fill(text2, spoke),
    fleet: captain.fleet,
    row: FACE_ROWS[kind === "battlecruiser" ? kind : captain.fleet],
    mood: spoke.moment === MOMENT_FALL ? "fallen" : spoke.low || spoke.moment === MOMENT_LOW ? "scared" : "normal",
    pitch: captainPitch(spoke.captain),
    last: spoke.moment === MOMENT_FALL
  };
}

// src/captainbox.ts
var BESIDE_PX = 28;
var GAP_PX = 8;
var EDGE_PX = 12;
var RIGHT_THUMB = 0.25;
function boxPlace({ gauge, cards, downPanel }, { width, height }, screenWidth) {
  if (downPanel !== void 0) {
    return { left: EDGE_PX, bottom: gauge.below, width: Math.min(width, downPanel - GAP_PX - EDGE_PX) };
  }
  const beside = gauge.right + BESIDE_PX;
  if (beside + width + EDGE_PX <= screenWidth) {
    return { left: beside, bottom: gauge.below, width };
  }
  const bottom = gauge.below + gauge.height + GAP_PX;
  const right = screenWidth * (1 - RIGHT_THUMB);
  const left = Math.max(EDGE_PX, right - width);
  if (cards.above >= bottom + height + GAP_PX || cards.right <= left) {
    return { left, bottom, width };
  }
  const pushed = cards.right + GAP_PX;
  return { left: pushed, bottom, width: Math.min(width, right - pushed) };
}
var CaptainBox = class {
  root;
  gauge;
  cards;
  face;
  who;
  title;
  said;
  rest;
  line;
  letters = 0;
  visible = false;
  changed = false;
  downPanel;
  /** Where the gauge was when it last showed: it hides while the ship is down. */
  gaugePlace = { right: 0, height: 0, below: EDGE_PX };
  /** The lines shown on this page, in order, for the E2E tests. */
  history = [];
  constructor(doc = document) {
    this.root = doc.querySelector("#captain");
    this.gauge = doc.querySelector("#hud-gauge");
    this.cards = doc.querySelector("#hud-cards");
    this.face = doc.querySelector("#captain-face");
    this.who = doc.querySelector("#captain-who");
    this.title = doc.querySelector("#captain-title");
    this.said = doc.querySelector("#captain-said");
    this.rest = doc.querySelector("#captain-rest");
    this.face?.style.setProperty("--faces", `url(${captainFacesUrl()})`);
  }
  /**
   * Shows talking, or hides the box when undefined, and while covered by a
   * screen; downPanel is the left edge of the panel a downed ship has. Call it
   * once the gauge shows or hides, which the box's place follows.
   */
  show(talking, covered, downPanel) {
    if (this.root === null) {
      return;
    }
    const started = talking !== void 0 && (talking.line !== this.line || !this.visible);
    if (talking !== void 0 && talking.line !== this.line) {
      this.history.push(`${talking.line.who}: ${talking.line.text}`);
      this.setLine(this.root, talking);
    }
    this.line = talking?.line;
    if (talking !== void 0 && talking.letters !== this.letters) {
      this.setLetters(talking);
    }
    const visible = talking !== void 0 && !covered;
    if (visible !== this.visible) {
      this.visible = visible;
      this.root.hidden = !visible;
      this.changed = true;
    }
    const moves = started || downPanel !== this.downPanel;
    this.downPanel = downPanel;
    if (moves) {
      this.changed ||= visible;
      this.layout();
    }
  }
  /** Puts the box where the gauge leaves room for it. */
  layout() {
    const gauge = this.gauge?.getBoundingClientRect();
    if (gauge !== void 0 && gauge.width > 0) {
      this.gaugePlace = { right: gauge.right, height: gauge.height, below: window.innerHeight - gauge.bottom };
    }
    if (this.root === null || !this.visible) {
      return;
    }
    const cards = this.cards?.getBoundingClientRect();
    const around = {
      gauge: this.gaugePlace,
      cards: cards === void 0 || cards.width === 0 ? { right: 0, above: Infinity } : { right: cards.right, above: window.innerHeight - cards.bottom },
      downPanel: this.downPanel
    };
    this.root.style.width = "";
    const { left, bottom, width } = boxPlace(around, { width: this.root.offsetWidth, height: this.root.offsetHeight }, window.innerWidth);
    this.root.classList.toggle("down", this.downPanel !== void 0);
    this.root.style.left = `${String(left)}px`;
    this.root.style.bottom = `${String(bottom)}px`;
    this.root.style.width = `${String(width)}px`;
  }
  /** Whether the box showed or hid since the last call, for the edge arrows that keep clear of it. */
  takeShown() {
    const { changed } = this;
    this.changed = false;
    return changed;
  }
  /** The box as shown, for the E2E tests. */
  get current() {
    const { line } = this;
    return line === void 0 || !this.visible ? void 0 : { who: line.who, text: line.text, letters: this.letters, mood: line.mood };
  }
  setLine(root, talking) {
    const { line } = talking;
    root.dataset.fleet = line.fleet;
    if (this.face !== null) {
      this.face.style.setProperty("--column", String(MOODS.indexOf(line.mood)));
      this.face.style.setProperty("--row", String(line.row));
    }
    if (this.who !== null && this.title !== null) {
      const comma = line.who.indexOf(",");
      this.who.textContent = line.who.slice(0, comma);
      this.title.textContent = line.who.slice(comma);
    }
    this.setLetters(talking);
  }
  /** The letters still to come keep their place, so the line doesn't move as it grows. */
  setLetters({ line, letters }) {
    this.letters = letters;
    if (this.said !== null && this.rest !== null) {
      this.said.textContent = line.text.slice(0, letters);
      this.rest.textContent = line.text.slice(letters);
    }
  }
};

// src/sim/hints.ts
var HINT_IDS = [
  "arrow",
  "clear",
  "map",
  "pickup",
  "frontShield",
  "newWeapon",
  "newEngine",
  "newShield",
  "gun",
  "revive",
  "rescue",
  "respawn",
  "forceField",
  "comeBack",
  "parts"
];
var CALLOUTS = {
  weapon: { id: "newWeapon", key: "1", parts: WEAPONS },
  engine: { id: "newEngine", key: "2", parts: ENGINES },
  shield: { id: "newShield", key: "3", parts: SHIELDS }
};
function calloutFor(kind) {
  return CALLOUTS[kind].id;
}
function calloutKind(id) {
  return Object.keys(CALLOUTS).find((kind) => CALLOUTS[kind].id === id);
}
var both2 = (line) => ({ keys: line, touch: line });
var LINES = {
  arrow: both2(["Follow the gold arrow to your mission."]),
  clear: both2(["Destroy all enemies here to clear the sector."]),
  map: {
    keys: ["Press ", { key: "M" }, " to open the map. You can choose another mission there."],
    touch: ["Tap the small map to open it. You can choose another mission there."]
  },
  pickup: both2(["Fly over a part to take it."]),
  frontShield: both2(["Aim at the enemy. Your shield only protects the front of your ship."]),
  // A press starts a charge that always ends in a shot, and holding fires again (internal/sim/weapons.go).
  gun: both2(["The Big Space Gun charges for a moment before each shot. Hold to keep firing."]),
  revive: both2(["Stay next to your friend to bring them back."]),
  // Every ship that is up next to it gets the respawn (internal/game/charges.go).
  rescue: both2(["Save this ship to get a respawn next to a friend. Destroy the guards, then stay next to it."]),
  respawn: {
    keys: ["You can now respawn next to a friend in your squadron. Press ", { key: "J" }, " when your ship is down."],
    touch: ["You can now respawn next to a friend in your squadron. Tap Respawn beside when your ship is down."]
  },
  // The Dreadnought wakes only once DreadnoughtWakesAt sectors of the ring are cleared (internal/sim/tuning.go).
  forceField: both2(["Clear 4 sectors of this ring. Then destroy the Dreadnought to open the force field."]),
  // A Frigate with its escorts and a Battlecruiser come back (internal/game/frigate.go, battlecruiser.go).
  comeBack: both2(["Most enemies you destroyed stay gone. Come back later for the rest."]),
  // The text below a part's name in its slot's list is its PART_HINTS.
  parts: {
    keys: ["Each part has its own strengths. Click a slot at the bottom left and read the text below each part."],
    touch: ["Each part has its own strengths. Tap a slot at the bottom left and read the text below each part."],
    mouseKept: ["Each part has its own strengths. Press ", { key: "1" }, ", ", { key: "2" }, " or ", { key: "3" }, " and read the text below each part."]
  }
};
var SECOND_STEPS = {
  rescue: ["Stay next to this ship to save it. You get a respawn next to a friend."],
  forceField: ["The Dreadnought is awake. Find it on the map and destroy it to open the force field."]
};
function hasSecondStep(id) {
  return SECOND_STEPS[id] !== void 0;
}
function mouseMatters(id) {
  return calloutKind(id) !== void 0 || LINES[id].mouseKept !== void 0;
}
function hintText(id, input, part = "", secondStep = false) {
  const kind = calloutKind(id);
  if (kind === void 0) {
    const second = secondStep ? SECOND_STEPS[id] : void 0;
    if (second !== void 0) {
      return { title: void 0, line: second };
    }
    const lines = LINES[id];
    return { title: void 0, line: input === "touch" ? lines.touch : input === "mouseKept" ? lines.mouseKept ?? lines.keys : lines.keys };
  }
  return { title: `New ${kind}: ${part}`, line: calloutLine(input, CALLOUTS[kind].key) };
}
function calloutLine(input, key) {
  switch (input) {
    case "touch":
      return ["Tap here to switch."];
    case "mouseKept":
      return ["Press ", { key }, " to switch."];
    case "mouseFree":
      return ["Press ", { key }, " or click here to switch."];
  }
}
function hintPlain(text2) {
  const line = text2.line.map((piece) => typeof piece === "string" ? piece : piece.key).join("");
  return text2.title === void 0 ? line : `${text2.title}
${line}`;
}
function newPartCallout(part, unlocks) {
  for (const { id, parts } of Object.values(CALLOUTS)) {
    if (parts.includes(part)) {
      return ownedParts(parts, unlocks).length >= 2 ? { id, part: partLabel(part, unlocks.get(part) ?? 0) } : void 0;
    }
  }
  return void 0;
}
function choosesParts(unlocks) {
  return Object.values(CALLOUTS).some(({ parts }) => ownedParts(parts, unlocks).length >= 2);
}
function hullHitPastShield(absorbed, chargesBefore) {
  return !absorbed && chargesBefore >= 1;
}
function anyOnScreen(points, view) {
  return points.some((p) => p.x >= view.x && p.x <= view.x + view.width && p.y >= view.y && p.y <= view.y + view.height);
}
var MOMENTS = /* @__PURE__ */ new Set(["arrow", "clear", "pickup", "frontShield", "gun", "revive", "rescue", "respawn", "forceField", "parts"]);
var AT_ONCE = /* @__PURE__ */ new Set(["clear", "newWeapon", "newEngine", "newShield", "gun", "forceField"]);
var Hints = class {
  enabled;
  seenIds;
  waiting = [];
  /** The moments due since the last step. */
  lasting = /* @__PURE__ */ new Set();
  /** The hint showing, its time toward its limit, its time on screen, whether a block hid it since, and whether it goes once read. */
  showing;
  visible;
  /** The time since the last hint went. */
  sinceLastMs = Infinity;
  save;
  constructor(saved, save) {
    this.enabled = saved.on;
    this.seenIds = new Set(HINT_IDS.filter((id) => saved.seen.includes(id)));
    this.save = save;
  }
  get on() {
    return this.enabled;
  }
  get seen() {
    return [...this.seenIds];
  }
  /** The hint the last step showed, or undefined. */
  get shown() {
    return this.visible;
  }
  /** Turns the hints off, or on again, which forgets every hint seen. */
  setOn(on) {
    this.enabled = on;
    this.waiting.length = 0;
    this.showing = void 0;
    this.visible = void 0;
    this.sinceLastMs = Infinity;
    if (on) {
      this.seenIds.clear();
    }
    this.persist();
  }
  /** Hint id's moment came, or lasts: it waits for its turn, unless it was seen; atOnce, it skips the pause and the queue. */
  due(id, part = "", atOnce = false) {
    if (!this.enabled) {
      return;
    }
    if (this.pending(id)) {
      this.lasting.add(id);
      const waits = this.waiting.find((h) => h.id === id);
      if (waits !== void 0 && atOnce) {
        waits.atOnce = true;
      }
      return;
    }
    if (this.seenIds.has(id)) {
      return;
    }
    this.lasting.add(id);
    this.waiting.push({ id, part, atOnce: atOnce || AT_ONCE.has(id) });
  }
  /** The player did what hint id says: it goes, and never shows. */
  done(id) {
    const pending = this.pending(id);
    if (calloutKind(id) !== void 0 && !pending) {
      return;
    }
    if (this.seenIds.has(id) && !pending) {
      return;
    }
    const at2 = this.waiting.findIndex((h) => h.id === id);
    if (at2 >= 0) {
      this.waiting.splice(at2, 1);
    }
    if (this.showing?.hint.id === id) {
      this.showing = void 0;
      this.visible = void 0;
      this.sinceLastMs = 0;
    }
    this.seenIds.add(id);
    this.persist();
  }
  /**
   * The player did what hint id says while it shows: it goes once it showed
   * HINT_READ_MS, so it never just flashes. Before it shows, it uses
   * nothing up: the hint still comes, as a shot says nothing of reading it.
   */
  doneOnceRead(id) {
    if (this.showing?.hint.id !== id) {
      return;
    }
    if (this.showing.shownMs < HINT_READ_MS) {
      this.showing.goesOnceRead = true;
      return;
    }
    this.done(id);
  }
  /** The player did what hint id says; it goes only if it shows now, and uses nothing up before that. */
  doneIfShown(id) {
    if (this.visible?.id === id) {
      this.done(id);
    }
  }
  /** What hint id says is over, with nothing the player did: it goes, and is not used up if it was barely seen. */
  over(id) {
    const at2 = this.waiting.findIndex((h) => h.id === id);
    if (at2 >= 0) {
      this.waiting.splice(at2, 1);
    }
    if (this.showing?.hint.id === id) {
      this.drop(this.showing);
      this.visible = void 0;
    }
  }
  /** Advances the hint showing by ms, unless blocked, and returns the hint to show now: none while blocked. */
  step(ms, blocked) {
    for (let i = this.waiting.length - 1; i >= 0; i--) {
      const id = this.waiting[i]?.id;
      if (id !== void 0 && MOMENTS.has(id) && !this.lasting.has(id)) {
        this.waiting.splice(i, 1);
      }
    }
    const { showing } = this;
    if (showing?.hidden === true && !blocked && MOMENTS.has(showing.hint.id) && !this.lasting.has(showing.hint.id)) {
      this.drop(showing);
    }
    this.lasting.clear();
    if (this.showing === void 0) {
      this.sinceLastMs += ms;
    } else {
      this.showing.ms = blocked ? Math.min(this.showing.ms, HINT_MS - HINT_RETURN_MS) : this.showing.ms + ms;
      this.showing.shownMs += blocked ? 0 : ms;
      this.showing.hidden = blocked;
      if (this.showing.ms >= HINT_MS || this.showing.goesOnceRead && this.showing.shownMs >= HINT_READ_MS) {
        this.showing = void 0;
        this.sinceLastMs = 0;
      }
    }
    const next = this.showing === void 0 && !blocked ? this.next() : void 0;
    if (next !== void 0) {
      this.showing = { hint: next, ms: 0, shownMs: 0, hidden: false, goesOnceRead: false };
      this.seenIds.add(next.id);
      this.persist();
    }
    this.visible = blocked ? void 0 : this.showing?.hint;
    return this.visible;
  }
  /** Ends the hint showing early: a later moment may bring it again if it was barely seen. */
  drop(showing) {
    if (showing.shownMs < HINT_RETURN_MS) {
      this.seenIds.delete(showing.hint.id);
      this.persist();
    } else {
      this.sinceLastMs = 0;
    }
    this.showing = void 0;
  }
  /** Takes the next hint to show: one due at once first, and any other once the pause after the last one is over: the gold arrow's before the rest, and the parts' after them. */
  next() {
    const atOnce = this.waiting.findIndex((h) => h.atOnce);
    const arrow = this.waiting.findIndex((h) => h.id === "arrow");
    const first = arrow >= 0 ? arrow : Math.max(0, this.waiting.findIndex((h) => h.id !== "parts"));
    const at2 = atOnce >= 0 ? atOnce : this.sinceLastMs >= HINT_GAP_MS ? first : -1;
    const next = at2 < 0 ? void 0 : this.waiting.splice(at2, 1)[0];
    return next === void 0 ? void 0 : { id: next.id, part: next.part };
  }
  pending(id) {
    return this.showing?.hint.id === id || this.waiting.some((h) => h.id === id);
  }
  persist() {
    this.save({ on: this.enabled, seen: [...this.seenIds] });
  }
};

// src/hints.ts
var HintView = class _HintView {
  root;
  boxes = /* @__PURE__ */ new Map();
  input;
  shown;
  secondStep = false;
  /** The ids of the hints shown on this page, in order, for the E2E tests. */
  history = [];
  /** pick opens the slot a callout points at, as a click or tap on the callout does; mouseKept is the Mouse setting (#408). */
  constructor(touch, mouseKept, pick, doc = document) {
    this.input = touch ? "touch" : "mouseFree";
    this.root = doc.querySelector("#hud-hints");
    const inputs = touch ? ["touch"] : ["mouseKept", "mouseFree"];
    for (const id of HINT_IDS) {
      const box = _HintView.box(doc, id, inputs);
      this.root?.append(box.el);
      this.boxes.set(id, box);
    }
    this.setMouseKept(mouseKept);
    this.root?.addEventListener("pointerdown", (event) => {
      const callout = event.target instanceof Element ? event.target.closest("[data-callout]") : null;
      const kind = callout?.dataset.callout;
      if (kind === "weapon" || kind === "engine" || kind === "shield") {
        event.preventDefault();
        event.stopPropagation();
        pick(kind);
      }
    });
  }
  /** Places the hint below the ship, which sits in the middle: cssPerWorld is CSS pixels per world pixel. */
  layout(cssPerWorld) {
    this.root?.style.setProperty("--hint-below", `${String(Math.round(HINT_BELOW_SHIP * cssPerWorld))}px`);
  }
  /** Follows the Mouse setting: while the mouse is kept in the window, a click fires, so a callout offers only its key. */
  setMouseKept(kept) {
    if (this.input === "touch") {
      return;
    }
    this.input = kept ? "mouseKept" : "mouseFree";
    for (const box of this.boxes.values()) {
      this.pickLine(box);
    }
  }
  /** Shows hint, or none, with its words for secondStep: whether its first step is done (#606, decision 34). */
  show(hint, secondStep = false) {
    if (hint?.id === this.shown?.id && hint?.part === this.shown?.part && secondStep === this.secondStep) {
      return;
    }
    this.secondStep = secondStep;
    if (this.shown !== void 0) {
      const old = this.boxes.get(this.shown.id);
      if (old !== void 0) {
        old.el.hidden = true;
      }
    }
    this.shown = hint;
    if (hint === void 0) {
      return;
    }
    const box = this.boxes.get(hint.id);
    if (box === void 0) {
      return;
    }
    if (box.part !== void 0) {
      box.part.textContent = hint.part;
    }
    this.pickLine(box);
    box.el.hidden = false;
    if (this.history.at(-1) !== hint.id) {
      this.history.push(hint.id);
    }
  }
  /** The words of the hint showing, for the E2E tests. */
  get text() {
    return this.shown === void 0 ? void 0 : hintPlain(hintText(this.shown.id, this.input, this.shown.part, this.secondStep));
  }
  /** Shows the one of box's lines that fits the input and the step. */
  pickLine(box) {
    const second = this.secondStep && box.lines.some((line) => line.secondStep);
    for (const line of box.lines) {
      line.el.hidden = line.input !== void 0 && line.input !== this.input || line.secondStep !== second;
    }
  }
  /**
   * A hint's box: "HINT" and its line below the ship, or a callout's title
   * and line above its slot. It gets a line for each of inputs where the
   * mouse setting matters, else one, and one more for a second step.
   */
  static box(doc, id, inputs) {
    const kind = calloutKind(id);
    const el = doc.createElement("div");
    el.hidden = true;
    el.dataset.hint = id;
    const mouse = mouseMatters(id);
    const lines = [];
    const addLine = (input, secondStep) => {
      const line = doc.createElement("span");
      line.className = "line";
      line.dataset.input = input;
      line.hidden = secondStep;
      line.append(...hintText(id, input, "", secondStep).line.map((piece) => _HintView.piece(doc, piece)));
      lines.push({ el: line, input: mouse ? input : void 0, secondStep });
    };
    for (const input of mouse ? inputs : inputs.slice(0, 1)) {
      addLine(input, false);
      if (hasSecondStep(id)) {
        addLine(input, true);
      }
    }
    if (kind === void 0) {
      el.className = "hud-hint";
      const label = doc.createElement("i");
      label.textContent = "HINT";
      el.append(label, ...lines.map((line) => line.el));
      return { el, part: void 0, lines };
    }
    el.className = "hud-callout";
    el.dataset.callout = kind;
    const title = doc.createElement("b");
    const part = doc.createElement("span");
    title.append(hintText(id, inputs[0] ?? "mouseFree").title ?? "", part);
    el.append(title, ...lines.map((line) => line.el));
    return { el, part, lines };
  }
  static piece(doc, piece) {
    if (typeof piece === "string") {
      return doc.createTextNode(piece);
    }
    const key = doc.createElement("kbd");
    key.textContent = piece.key;
    return key;
  }
};

// src/sim/babble.ts
var VOWELS = ["a", "e", "i", "o", "u"];
var ONSETS = [
  { letters: "", noise: 0 },
  { letters: "pb", noise: 0.01 },
  { letters: "td", noise: 0.012 },
  { letters: "kgq", noise: 0.016 },
  { letters: "szcx", noise: 0.045 },
  { letters: "fv", noise: 0.035 },
  { letters: "mn", noise: 0 },
  { letters: "lr", noise: 0 },
  { letters: "wh", noise: 0 },
  { letters: "jy", noise: 0 }
];
var NO_ONSET = 0;
var HUM = 6;
var HARD = [1, 2, 3, 4];
var SYLLABLES = ONSETS.length * VOWELS.length;
var VOICES = {
  klaed: { step: 0.088, spread: 0.16, drop: -0.12, slot: 0.2 },
  nairan: { step: 0.092, spread: 0.24, drop: 0.1, slot: 0.2 },
  nautolan: { step: 0.16, spread: 0.07, drop: -0.18, slot: 0.4 }
};
var WORD_GAP = 0.018;
var COMMA_GAP = 0.15;
var SENTENCE_GAP = 0.28;
var NUMBER_GAP = 0.02;
var NUMBER_SYLLABLES = 3;
var QUESTION_RISE = 0.28;
var QUESTION_PART = 0.3;
var plainLetters = (word) => word.split("").map((c) => c.normalize("NFD").charAt(0).toLowerCase()).join("");
var PAIRS = { y: "i", ee: "i", ea: "i", oo: "u", ou: "u", ai: "e", ei: "e" };
var vowelOf = (letters) => PAIRS[letters] ?? VOWELS.find((v) => v === letters.charAt(0)) ?? "e";
var onsetOf = (letter) => letter === "" ? NO_ONSET : Math.max(NO_ONSET, ONSETS.findIndex((o) => o.letters.includes(letter)));
function wordUnits(word, at2) {
  const letters = plainLetters(word);
  let vowels = [...letters.matchAll(/[aeiou]+|(?<=[a-z])y/g)];
  const silent = vowels.at(-1);
  if (vowels.length > 1 && silent?.[0] === "e" && silent.index === letters.length - 1) {
    vowels = vowels.slice(0, -1);
  }
  if (vowels.length === 0) {
    return [{ kind: "syllable", onset: HUM, vowel: "e", end: at2 + word.length }];
  }
  let from = 0;
  return vowels.map((vowel, i) => {
    const consonants = letters.slice(from, vowel.index).replace(/[^a-z]/g, "");
    from = vowel.index + vowel[0].length;
    return {
      kind: "syllable",
      onset: onsetOf(i === 0 ? consonants.charAt(0) : consonants.slice(-1)),
      vowel: vowelOf(vowel[0]),
      end: at2 + (i === vowels.length - 1 ? word.length : from)
    };
  });
}
function units(text2) {
  return [...text2.matchAll(/[\p{L}\p{M}']+|[^\p{L}\p{M}'\s]+/gu)].flatMap((m) => {
    const end = m.index + m[0].length;
    const first = m[0].charAt(0);
    if (/^[\p{L}\p{M}']/u.test(m[0])) {
      return [...wordUnits(m[0], m.index), { kind: "gap", seconds: WORD_GAP, end }];
    }
    if (/\d/.test(first)) {
      return [{ kind: "number", end }, { kind: "gap", seconds: NUMBER_GAP, end }];
    }
    return [{ kind: "gap", seconds: first === "," || first === "-" ? COMMA_GAP : SENTENCE_GAP, end }];
  });
}
function babble(text2, fleet, pitch, random) {
  const voice = VOICES[fleet];
  const parts = units(text2);
  const count = Math.max(1, parts.filter((u) => u.kind === "syllable").length);
  const asks = text2.trimEnd().endsWith("?");
  const sounds = [];
  const letters = [];
  let at2 = 0;
  let said = 0;
  const pick = (n) => Math.min(n - 1, Math.floor(random() * n));
  const sound = (onset, vowel, melody) => {
    const rate = pitch * melody * (1 + voice.spread * (random() * 2 - 1) / 2);
    sounds.push({ at: at2, clip: onset * VOWELS.length + vowel, rate });
    at2 += (voice.step + (ONSETS[onset]?.noise ?? 0)) / rate;
  };
  for (const unit of parts) {
    letters.push({ at: at2, end: unit.end });
    if (unit.kind === "gap") {
      at2 += unit.seconds;
    } else if (unit.kind === "number") {
      for (let i = 0; i < NUMBER_SYLLABLES; i++) {
        sound(HARD[pick(HARD.length)] ?? NO_ONSET, pick(VOWELS.length), 1);
      }
    } else {
      const through = said / count;
      said++;
      const rise = asks ? QUESTION_RISE * Math.max(0, through - (1 - QUESTION_PART)) / QUESTION_PART : 0;
      sound(unit.onset, VOWELS.indexOf(unit.vowel), 1 + voice.drop * through + rise);
    }
  }
  return { sounds, letters, seconds: at2 };
}

// src/sim/captaintalk.ts
var SECOND_MS = 1e3;
var TOGETHER_MS = 25;
var CaptainTalk = class {
  waiting;
  talking;
  /** The line that came last. */
  arrived;
  /** The line whose babble may still sound. */
  heard;
  /**
   * A captain, distance away, said line: it shows once it may, in place of
   * any line before it. Of two that come together, last words win, and else
   * the nearest captain's.
   */
  say(line, babble2, now2, distance) {
    const { arrived } = this;
    if (arrived !== void 0 && now2 - arrived.at < TOGETHER_MS && (arrived.last === line.last ? arrived.distance <= distance : arrived.last)) {
      return;
    }
    this.arrived = { last: line.last, distance, at: now2 };
    this.talking = void 0;
    this.waiting = { line, babble: babble2, since: now2 };
  }
  /** Whether last words are showing or waiting to: the victory screen lets them finish. */
  get lastWords() {
    return this.waiting?.line.last === true || this.talking?.line.last === true;
  }
  /** Forgets the lines, when the player turns the captains off. */
  clear() {
    this.waiting = void 0;
    this.talking = void 0;
  }
  /**
   * What to show and play now. A line that waits starts once nothing keeps
   * it, and is dropped once it waited too long to fit the fight. One that
   * shows goes on under a screen, without its babble.
   */
  step(now2, { covered, news }) {
    const shown = this.show(now2, covered || news);
    const { heard } = this;
    this.heard = covered ? void 0 : shown?.line;
    return { shown, stopped: heard === this.heard ? void 0 : heard?.fleet, sounds: covered ? [] : this.sounds(now2) };
  }
  show(now2, blocked) {
    if (this.talking !== void 0 && now2 - this.talking.since >= this.talking.babble.seconds * SECOND_MS + CAPTAIN_READ_MS) {
      this.talking = void 0;
    }
    const { waiting } = this;
    if (waiting !== void 0) {
      if (now2 - waiting.since > (waiting.line.last ? CAPTAIN_LAST_WAIT_MS : CAPTAIN_WAIT_MS)) {
        this.waiting = void 0;
      } else if (!blocked && this.talking === void 0) {
        this.waiting = void 0;
        this.talking = { line: waiting.line, babble: waiting.babble, since: now2, sounded: 0 };
      }
    }
    const { talking } = this;
    if (talking === void 0) {
      return void 0;
    }
    const seconds = (now2 - talking.since) / SECOND_MS;
    const letters = seconds >= talking.babble.seconds ? talking.line.text.length : talking.babble.letters.findLast((l) => l.at <= seconds)?.end ?? 0;
    return { line: talking.line, letters };
  }
  /**
   * The sounds that start soon, each once, so the browser's audio clock
   * times them and not the frames. One missed by more, as in a hidden tab or
   * under a screen, is left out.
   */
  sounds(now2) {
    const { talking } = this;
    if (talking === void 0) {
      return [];
    }
    const seconds = (now2 - talking.since) / SECOND_MS;
    const ahead = CAPTAIN_SOUND_AHEAD_MS / SECOND_MS;
    const due = [];
    for (let next = talking.babble.sounds[talking.sounded]; next !== void 0 && next.at <= seconds + ahead; next = talking.babble.sounds[talking.sounded]) {
      talking.sounded++;
      if (next.at >= seconds - ahead) {
        due.push({ ...next, delay: Math.max(0, next.at - seconds) });
      }
    }
    return due;
  }
};

// src/sim/hintmoments.ts
var NO_HINT_MEMO = { collected: 0, hullHits: 0, downed: [], ships: [], saved: 0, earned: 0, shotIn: void 0, restIn: void 0, kills: 0 };
function hintMoments(frame, memo) {
  const due = [];
  const done = [];
  const over = [];
  const secondStep = [];
  const atOnce = [];
  const mission = missionMoments(frame, memo, due, done, over);
  if (frame.playMs >= MAP_HINT_AFTER_MS) {
    due.push("map");
  }
  if (frame.mapOpen) {
    done.push("map");
  }
  if (frame.pickupOnScreen) {
    due.push("pickup");
  }
  if (frame.partsCollected !== memo.collected) {
    done.push("pickup");
  }
  if (!frame.frontShield) {
    over.push("frontShield");
  } else if (frame.hullHitsPastShield !== memo.hullHits) {
    due.push("frontShield");
  }
  const downed = reviveMoments(frame, memo, due, done, over);
  const ships = rescueMoments(frame, memo, due, done, over, secondStep);
  if (frame.respawnCharges > 0 && frame.squadmateOnline) {
    due.push("respawn");
    if (frame.chargesEarned !== memo.earned) {
      atOnce.push("respawn");
    }
  } else {
    over.push("respawn");
  }
  if (frame.respawnsBeside > 0) {
    done.push("respawn");
  }
  if (frame.zapping) {
    due.push("forceField");
  }
  if (frame.choosesParts) {
    due.push("parts");
  }
  if (frame.dreadnoughtAwake) {
    secondStep.push("forceField");
  }
  return {
    due,
    done,
    over,
    secondStep,
    atOnce,
    memo: { ...mission, collected: frame.partsCollected, hullHits: frame.hullHitsPastShield, downed, ships, saved: frame.shipsSaved, earned: frame.chargesEarned }
  };
}
function reviveMoments(frame, memo, due, done, over) {
  const down = frame.friends.filter((f) => f.damage >= MAX_DAMAGE);
  const onScreen = down.some((f) => f.onScreen);
  if (onScreen) {
    due.push("revive");
  }
  const back = memo.downed.filter((id) => !down.some((f) => f.id === id));
  if (back.some((id) => frame.friends.some((f) => f.id === id && f.near && f.damage > 0))) {
    done.push("revive");
  } else if (back.length > 0 && !onScreen) {
    over.push("revive");
  }
  return down.filter((f) => f.onScreen || memo.downed.includes(f.id)).map((f) => f.id);
}
function rescueMoments(frame, memo, due, done, over, secondStep) {
  const { ships } = frame;
  const onScreen = ships.filter((s) => s.onScreen);
  if (onScreen.length > 0) {
    due.push("rescue");
  }
  if (frame.shipsSaved !== memo.saved) {
    done.push("rescue");
  } else if (onScreen.length === 0 && memo.ships.some((id) => !ships.some((s) => s.id === id))) {
    over.push("rescue");
  }
  const nearest = (onScreen.length > 0 ? onScreen : ships).reduce((best, s) => best === void 0 || s.distance < best.distance ? s : best, void 0);
  if (nearest?.held === false) {
    secondStep.push("rescue");
  }
  return ships.filter((s) => s.onScreen || memo.ships.includes(s.id)).map((s) => s.id);
}
function missionMoments(frame, memo, due, done, over) {
  const { here, mission } = frame;
  let { restIn } = memo;
  if (restIn !== void 0 && frame.cleared.has(restIn)) {
    over.push("comeBack");
    restIn = void 0;
  }
  if (frame.missionArrow && !frame.attackShown) {
    due.push("arrow");
  }
  if (mission === void 0 || here !== mission) {
    const left = memo.shotIn;
    if (left !== void 0 && here !== left && !frame.cleared.has(left)) {
      due.push("comeBack");
      restIn = left;
    }
    return { shotIn: void 0, restIn, kills: frame.enemiesDestroyed };
  }
  done.push("arrow");
  if (frame.cleared.has(mission)) {
    return { shotIn: void 0, restIn, kills: frame.enemiesDestroyed };
  }
  due.push("clear");
  return { shotIn: frame.enemiesDestroyed > memo.kills ? mission : memo.shotIn, restIn, kills: memo.kills };
}
function gunMoment(frame, shotsBefore) {
  const fitted = frame.weapon === "bigSpaceGun";
  return { due: frame.fireHeld && !frame.downed && fitted, done: fitted && frame.shots > shotsBefore };
}

// src/announcement.ts
var px = (n) => `${String(n)}px`;
function bannerStyle(size, scale) {
  const border = MISSION_BANNER_BORDER_PX * scale;
  return {
    top: `${String(MISSION_BANNER_Y * 100)}%`,
    fontFamily: UI_FONT,
    fontSize: px(size.fontPx * scale),
    padding: `${px(size.paddingYPx * scale - border)} ${px(size.paddingXPx * scale - border)}`,
    borderWidth: px(border),
    borderColor: MISSION_CSS,
    color: MISSION_CSS,
    background: `rgb(0 0 0 / ${String(MISSION_BANNER_ALPHA * 100)}%)`
  };
}
var AnnouncementView = class {
  el;
  constructor(doc = document) {
    this.el = doc.querySelector("#announcement");
  }
  /** Shows an announcement, one line per entry. */
  show(lines) {
    if (this.el !== null) {
      this.el.textContent = lines.join("\n");
      this.el.hidden = false;
    }
  }
  hide() {
    if (this.el !== null) {
      this.el.hidden = true;
    }
  }
  /** Lays the banner out for the window's scale. */
  layout(size, scale) {
    if (this.el !== null) {
      Object.assign(this.el.style, bannerStyle(size, scale));
    }
  }
  /** The announcement showing, its lines joined by newlines, or undefined. */
  get text() {
    return this.el === null || this.el.hidden ? void 0 : this.el.textContent;
  }
  /** The font the banner is set in, as the page computes it. */
  get font() {
    return this.el === null ? "" : getComputedStyle(this.el).fontFamily;
  }
};

// src/sim/partkeys.ts
var PartListTimer = class {
  list;
  /** A part key was tapped, and its slot's list is open. */
  tapped(slot, at2) {
    this.list = { slot, at: at2 };
  }
  /**
   * Every frame, with the slot whose list is open now: whether to close it.
   * A list the pointer closed or moved to another slot is forgotten.
   */
  due(at2, open) {
    const list = this.list;
    if (list === void 0 || list.slot !== open) {
      this.list = void 0;
      return false;
    }
    if (at2 - list.at < PART_LIST_IDLE_MS) {
      return false;
    }
    this.list = void 0;
    return true;
  }
};

// src/sim/standings.ts
var PERCENT = 100;
var SECONDS_PER_HOUR = 3600;
var HOURS_PER_DAY = 24;
function hitRate(hits, shots) {
  return shots === 0 ? "\u2013" : `${String(Math.round(PERCENT * hits / shots))}%`;
}
function standingRows(players, playerId, top = STANDINGS_TOP) {
  const row = (p) => ({
    name: p.name,
    kills: String(p.kills),
    hitRate: hitRate(p.hits, p.shots),
    killsDeaths: `${String(p.kills)} / ${String(p.deaths)}`,
    you: p.playerId === playerId
  });
  const rows = players.slice(0, top).map(row);
  const own = players.slice(top).find((p) => p.playerId === playerId);
  if (own !== void 0) {
    rows.push(row(own));
  }
  return rows;
}
function seasonAge(startedSeconds, nowSeconds) {
  const hours = Math.max(0, Math.floor((nowSeconds - startedSeconds) / SECONDS_PER_HOUR));
  return `day ${String(Math.floor(hours / HOURS_PER_DAY) + 1)} \xB7 ${String(hours)} h`;
}
function missionStatsLine(mission, minShots = MISSION_AIM_MIN_SHOTS) {
  if (mission.length === 0) {
    return void 0;
  }
  const parts = [];
  const killer = mission.reduce((best, p) => p.kills > best.kills ? p : best);
  if (killer.kills > 0) {
    parts.push(`Most kills: ${killer.name} ${String(killer.kills)}`);
  }
  const aimers = mission.filter((p) => p.shots >= minShots);
  if (aimers.length > 0) {
    const aim = aimers.reduce((best, p) => p.hits / p.shots > best.hits / best.shots ? p : best);
    parts.push(`Best aim: ${aim.name} ${hitRate(aim.hits, aim.shots)}`);
  }
  const down = mission.filter((p) => p.deaths > 0).map((p) => p.name);
  parts.push(down.length === 0 ? "Nobody went down" : `Went down: ${down.join(", ")}`);
  return parts.join(" \xB7 ");
}

// src/victory.ts
var SECONDS_PER_MINUTE = 60;
var MINUTES_PER_HOUR = 60;
function formatTook(seconds) {
  const minutes = Math.floor(Math.max(0, seconds) / SECONDS_PER_MINUTE);
  const hours = Math.floor(minutes / MINUTES_PER_HOUR);
  const rest = minutes % MINUTES_PER_HOUR;
  return hours === 0 ? `${String(rest)} min` : `${String(hours)} h ${String(rest)} min`;
}
function victoryRows(result, playerId) {
  const sum = (pick) => result.players.reduce((total, p) => total + pick(p), 0);
  const rows = result.players.map((p) => ({
    name: p.name,
    kills: String(p.kills),
    hitRate: hitRate(p.hits, p.shots),
    killsDeaths: `${String(p.kills)} / ${String(p.deaths)}`,
    rescues: String(p.rescues),
    sectors: String(p.sectors),
    you: p.playerId === playerId
  }));
  const kills = sum((p) => p.kills);
  rows.push({
    name: "Everyone",
    kills: String(kills),
    hitRate: hitRate(
      sum((p) => p.hits),
      sum((p) => p.shots)
    ),
    killsDeaths: `${String(kills)} / ${String(sum((p) => p.deaths))}`,
    rescues: String(sum((p) => p.rescues)),
    sectors: String(result.sectors),
    you: false
  });
  return rows;
}
var COLUMNS = ["name", "kills", "hitRate", "killsDeaths", "rescues", "sectors"];
var VictoryScreen = class _VictoryScreen {
  form;
  took;
  body;
  totals;
  constructor(doc = document) {
    this.form = doc.querySelector("#victory-form");
    this.took = doc.querySelector("#victory-took");
    this.body = doc.querySelector("#victory-players");
    this.totals = doc.querySelector("#victory-totals");
    this.form?.addEventListener("submit", (event) => {
      event.preventDefault();
    });
  }
  get open() {
    return this.form !== null && !this.form.hidden;
  }
  show(result, playerId) {
    if (this.form === null) {
      return;
    }
    const doc = this.form.ownerDocument;
    if (this.took !== null) {
      this.took.textContent = `in ${formatTook(result.seconds)}`;
    }
    const rows = victoryRows(result, playerId);
    const everyone = rows.pop();
    this.body?.replaceChildren(...rows.map((row) => _VictoryScreen.row(doc, row)));
    this.totals?.replaceChildren(...everyone === void 0 ? [] : [_VictoryScreen.row(doc, everyone)]);
    this.form.hidden = false;
  }
  hide() {
    if (this.form !== null) {
      this.form.hidden = true;
    }
  }
  static row(doc, row) {
    const tr = doc.createElement("tr");
    if (row.you) {
      tr.className = "you";
    }
    for (const column of COLUMNS) {
      const td = doc.createElement("td");
      td.textContent = row[column];
      tr.append(td);
    }
    return tr;
  }
};

// src/standings.ts
var COLUMNS2 = ["name", "kills", "hitRate", "killsDeaths"];
var HEADINGS = ["Player", "Kills", "Hit rate", "Kills / deaths"];
var StandingsPanel = class _StandingsPanel {
  el;
  drawn = -1;
  constructor(selector, doc = document) {
    this.el = doc.querySelector(selector);
  }
  /** How many rows it shows, or 0 while hidden, for the E2E tests. */
  get rows() {
    return this.el === null || this.el.hidden ? 0 : this.el.querySelectorAll("tbody tr").length;
  }
  /**
   * Shows the table when show is set and anyone has stats, redrawing it only
   * when version moved; hides it otherwise.
   */
  update(show, players, playerId, started, version) {
    if (this.el === null) {
      return;
    }
    const visible = show && players.length > 0;
    this.el.hidden = !visible;
    if (!visible || version === this.drawn) {
      return;
    }
    this.drawn = version;
    const doc = this.el.ownerDocument;
    const title = doc.createElement("h3");
    title.textContent = "Season so far";
    const age = doc.createElement("span");
    age.textContent = started > 0 ? seasonAge(started, Date.now() / 1e3) : "";
    title.append(age);
    const table = doc.createElement("table");
    const head = doc.createElement("tr");
    for (const heading of HEADINGS) {
      const th = doc.createElement("th");
      th.textContent = heading;
      head.append(th);
    }
    const thead = doc.createElement("thead");
    thead.append(head);
    const body = doc.createElement("tbody");
    body.append(...standingRows(players, playerId).map((row) => _StandingsPanel.row(doc, row)));
    table.append(thead, body);
    this.el.replaceChildren(title, table);
  }
  static row(doc, row) {
    const tr = doc.createElement("tr");
    if (row.you) {
      tr.className = "you";
    }
    for (const column of COLUMNS2) {
      const td = doc.createElement("td");
      td.textContent = row[column];
      tr.append(td);
    }
    return tr;
  }
};

// src/scenes/mapview.ts
import "./vendor/phaser.js";

// src/sim/sectors.ts
var LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
var SQRT3 = Math.sqrt(3);
function ring({ q, r }) {
  return (Math.abs(q) + Math.abs(r) + Math.abs(q + r)) / 2;
}
function hexName({ q, r }) {
  const row = r + (q - (q & 1)) / 2 + GRID_RINGS;
  return `${LETTERS.charAt(q + GRID_RINGS)}${String(row + 1)}`;
}
function sectorAxial(name) {
  return parseHex(name);
}
function parseHex(name) {
  const col = LETTERS.indexOf(name.charAt(0));
  const row = Number(name.slice(1)) - 1;
  if (col < 0 || !/^[1-9]\d*$/.test(name.slice(1))) {
    return void 0;
  }
  const q = col - GRID_RINGS;
  const hex = { q, r: row - GRID_RINGS - (q - (q & 1)) / 2 };
  return ring(hex) <= GRID_RINGS ? hex : void 0;
}
function hexCenter({ q, r }) {
  return { x: SECTOR_RADIUS * 1.5 * q, y: SECTOR_RADIUS * SQRT3 * (r + q / 2) };
}
function sectorsInView(view) {
  return SECTOR_NAMES.filter((name) => {
    const c = hexCenter(parseHex(name) ?? { q: 0, r: 0 });
    const dx = Math.max(view.left - c.x, 0, c.x - view.right);
    const dy = Math.max(view.top - c.y, 0, c.y - view.bottom);
    return dx * dx + dy * dy <= SECTOR_RADIUS * SECTOR_RADIUS;
  });
}
function sectorName(x, y) {
  const q = 2 / 3 * x / SECTOR_RADIUS;
  const r = (-x / 3 + SQRT3 * y / 3) / SECTOR_RADIUS;
  const s = -q - r;
  let rq = Math.round(q);
  let rr = Math.round(r);
  const rs = Math.round(s);
  const dq = Math.abs(rq - q);
  const dr = Math.abs(rr - r);
  const ds = Math.abs(rs - s);
  if (dq > dr && dq > ds) {
    rq = -rr - rs;
  } else if (dr > ds) {
    rr = -rq - rs;
  }
  const hex = { q: rq + 0, r: rr + 0 };
  return ring(hex) <= GRID_RINGS ? hexName(hex) : void 0;
}
var GRID_EXTENT = { x: SECTOR_RADIUS * (1.5 * GRID_RINGS + 1), y: SECTOR_RADIUS * SQRT3 * (GRID_RINGS + 0.5) };
function sectorRing(name) {
  const hex = parseHex(name);
  return hex === void 0 ? void 0 : ring(hex);
}
var SECTOR_NAMES = (() => {
  const names = [];
  for (let q = -GRID_RINGS; q <= GRID_RINGS; q++) {
    for (let r = -GRID_RINGS; r <= GRID_RINGS; r++) {
      if (ring({ q, r }) <= GRID_RINGS) {
        names.push(hexName({ q, r }));
      }
    }
  }
  return names;
})();
var HOME_SECTOR = sectorName(0, 0) ?? "";
var ALL_OPEN = { openRings: 0, opened: /* @__PURE__ */ new Set() };
function sectorOpen(name, frontier) {
  const ring2 = sectorRing(name);
  return ring2 !== void 0 && (frontier.openRings === 0 || ring2 <= frontier.openRings || frontier.opened.has(name));
}
function closedEdges(frontier) {
  const edges = [];
  for (const name of SECTOR_NAMES) {
    if (sectorOpen(name, frontier)) {
      continue;
    }
    const center = sectorCenter(name) ?? { x: 0, y: 0 };
    const corners = sectorCorners(name);
    corners.forEach((a, i) => {
      const b = corners[(i + 1) % corners.length] ?? a;
      const side = (2 * i + 1) * Math.PI / 6;
      const across = sectorName(center.x + SQRT3 * SECTOR_RADIUS * Math.cos(side), center.y + SQRT3 * SECTOR_RADIUS * Math.sin(side));
      if (across !== void 0 && sectorOpen(across, frontier)) {
        edges.push({ a, b });
      }
    });
  }
  return edges;
}
function sectorState(name, cleared, frontier = ALL_OPEN) {
  if (name === HOME_SECTOR) {
    return "home";
  }
  if (!sectorOpen(name, frontier)) {
    return "closed";
  }
  if (cleared === void 0) {
    return "unknown";
  }
  return cleared.has(name) ? "cleared" : "hostile";
}
function sectorLine(x, y, cleared, frontier = ALL_OPEN) {
  const name = sectorName(x, y);
  if (name === void 0) {
    return "";
  }
  const state = sectorState(name, cleared, frontier);
  return state === "unknown" ? `Sector ${name}` : `Sector ${name} \xB7 ${state}`;
}
function sectorCorners(name) {
  const hex = parseHex(name);
  if (hex === void 0) {
    return [];
  }
  const center = hexCenter(hex);
  return Array.from({ length: 6 }, (_, i) => ({
    x: center.x + SECTOR_RADIUS * Math.cos(i * Math.PI / 3),
    y: center.y + SECTOR_RADIUS * Math.sin(i * Math.PI / 3)
  }));
}
function sectorCenter(name) {
  const hex = parseHex(name);
  return hex === void 0 ? void 0 : hexCenter(hex);
}
var NO_INSETS = { top: 0, right: 0, bottom: 0, left: 0 };
function missionArrow(ship, target, width, height, margin, insets = NO_INSETS) {
  const center = sectorCenter(target);
  if (center === void 0 || sectorName(ship.x, ship.y) === target) {
    return void 0;
  }
  const angle = Math.atan2(center.y - ship.y, center.x - ship.x);
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const reachX = (cos >= 0 ? width / 2 - insets.right : width / 2 - insets.left) - margin;
  const reachY = (sin >= 0 ? height / 2 - insets.bottom : height / 2 - insets.top) - margin;
  const scale = Math.min(reachX / Math.max(Math.abs(cos), 1e-9), reachY / Math.max(Math.abs(sin), 1e-9));
  return { x: width / 2 + cos * scale, y: height / 2 + sin * scale, angle };
}
function boxesMeet(a, b, gap = 0) {
  return a.x < b.x + b.width + gap && b.x < a.x + a.width + gap && a.y < b.y + b.height + gap && b.y < a.y + a.height + gap;
}
function arrowEdge(width, height, margin, insets = NO_INSETS) {
  const x = insets.left + margin;
  const y = insets.top + margin;
  return { x, y, width: width - insets.right - margin - x, height: height - insets.bottom - margin - y };
}
function arrowFootprint(angle, size, offset, label) {
  const dx = -Math.cos(angle) * size * offset;
  const dy = -Math.sin(angle) * size * offset;
  return (x, y) => {
    const left = Math.min(x - size, x + dx - label.width / 2);
    const top = Math.min(y - size, y + dy - label.height / 2);
    const right = Math.max(x + size, x + dx + label.width / 2);
    const bottom = Math.max(y + size, y + dy + label.height / 2);
    return { x: left, y: top, width: right - left, height: bottom - top };
  };
}
function clearOfHud(at2, edge, footprint, hud, step, gap) {
  const boxes = hud.filter((b) => b.width > 0 && b.height > 0);
  const { width: w, height: h } = edge;
  if (boxes.length === 0 || w <= 0 || h <= 0 || step <= 0) {
    return at2;
  }
  const around = 2 * (w + h);
  const point = (t) => {
    const d = (t % around + around) % around;
    if (d < w) {
      return { x: edge.x + d, y: edge.y };
    }
    if (d < w + h) {
      return { x: edge.x + w, y: edge.y + d - w };
    }
    if (d < 2 * w + h) {
      return { x: edge.x + w - (d - w - h), y: edge.y + h };
    }
    return { x: edge.x, y: edge.y + h - (d - 2 * w - h) };
  };
  const clamp2 = (v, max) => Math.min(Math.max(v, 0), max);
  const sides = [
    { gap: Math.abs(at2.y - edge.y), t: clamp2(at2.x - edge.x, w) },
    { gap: Math.abs(at2.x - edge.x - w), t: w + clamp2(at2.y - edge.y, h) },
    { gap: Math.abs(at2.y - edge.y - h), t: w + h + clamp2(edge.x + w - at2.x, w) },
    { gap: Math.abs(at2.x - edge.x), t: 2 * w + h + clamp2(edge.y + h - at2.y, h) }
  ];
  const start2 = sides.reduce((best, side) => side.gap < best.gap ? side : best).t;
  const clear = (t) => {
    const p = point(t);
    const box = footprint(p.x, p.y);
    return boxes.some((b) => boxesMeet(box, b, gap)) ? void 0 : p;
  };
  for (let k = 0; k * step <= around / 2; k++) {
    const p = clear(start2 + k * step) ?? clear(start2 - k * step);
    if (p !== void 0) {
      return { ...p, angle: at2.angle };
    }
  }
  return at2;
}
function goldArrowSector(mission, event) {
  return mission === event?.sector ? void 0 : mission;
}
function missionArrowLabel(sector) {
  return `Mission ${sector}`;
}
function missionNewsWaits(firstTold, introOpen) {
  return !firstTold && introOpen;
}
function missionBanner(sector, defend = false) {
  return defend ? [`Your squadron's mission: defend sector ${sector}`, "Stop the enemies, or we lose the sector."] : [`Your squadron's mission: clear sector ${sector}`, "Reward: a new part for everyone."];
}
function missionCompleteBanner(sector, part, stats) {
  const lines = [`Mission complete: sector ${sector} cleared`];
  if (stats !== void 0) {
    lines.push(stats);
  }
  if (part !== void 0) {
    lines.push(`Reward: ${part}`);
  }
  return lines;
}
var WHITE = 16777215;
var CHANNELS2 = [16, 8, 0];
var CHANNEL_MAX = 255;
function ringTint(x, y) {
  const name = sectorName(x, y);
  const ring2 = name === void 0 ? void 0 : sectorRing(name);
  return (ring2 === void 0 ? void 0 : RING_TINTS[ring2]) ?? WHITE;
}
function fadeColor(a, b, t) {
  const share = Math.min(1, Math.max(0, t));
  let out = 0;
  for (const shift of CHANNELS2) {
    const from = a >> shift & CHANNEL_MAX;
    const to = b >> shift & CHANNEL_MAX;
    const step = (to - from) * share;
    const moved = share > 0 && Math.abs(step) < 1 ? from + Math.sign(to - from) : Math.round(from + step);
    out |= moved << shift;
  }
  return out;
}

// src/sim/sectormap.ts
function layoutForWidth(x, y, width) {
  return { x, y, scale: width / (2 * GRID_EXTENT.x) };
}
function layoutForHeight(x, y, height) {
  return { x, y, scale: height / (2 * GRID_EXTENT.y) };
}
function minimapLayout(width, dpr) {
  const miniWidth = MINIMAP_WIDTH_PX * dpr;
  const inset = MINIMAP_INSET_PX * dpr;
  const miniHeight = mapSize(layoutForWidth(0, 0, miniWidth)).height;
  return layoutForWidth(width - inset - miniWidth / 2, inset + miniHeight / 2, miniWidth);
}
function mapSize(layout) {
  return { width: 2 * GRID_EXTENT.x * layout.scale, height: 2 * GRID_EXTENT.y * layout.scale };
}
var toScreen = (layout, p) => ({ x: layout.x + p.x * layout.scale, y: layout.y + p.y * layout.scale });
function sectorFill(name, state, flash) {
  if (flash && state.attack === name) {
    return EVENT_COLOR;
  }
  if (!sectorOpen(name, state.frontier)) {
    return MAP_CLOSED_COLOR;
  }
  if (name === HOME_SECTOR) {
    return MAP_HOME_COLOR;
  }
  if (state.cleared.has(name)) {
    return MAP_CLEARED_COLOR;
  }
  const ring2 = sectorRing(name) ?? 0;
  return MAP_HOSTILE_COLORS[Math.min(ring2, MAP_HOSTILE_COLORS.length - 1)] ?? EVENT_COLOR;
}
function drawnMap(state, layout, flash) {
  const outlines = /* @__PURE__ */ new Map();
  for (const m of state.missions) {
    if (m.own || !outlines.has(m.sector)) {
      outlines.set(m.sector, m.own ? MISSION_COLOR : MAP_OTHER_MISSION_COLOR);
    }
  }
  const sectors = SECTOR_NAMES.map((name) => ({
    name,
    center: toScreen(layout, sectorCenter(name) ?? { x: 0, y: 0 }),
    corners: sectorCorners(name).map((c) => toScreen(layout, c)),
    fill: sectorFill(name, state, flash),
    outline: outlines.get(name)
  }));
  const bySector = (points) => [...new Set(points.flatMap((p) => sectorName(p.x, p.y) ?? []))].map((name) => toScreen(layout, sectorCenter(name) ?? { x: 0, y: 0 }));
  const frigates = bySector(state.frigates);
  const dreadnoughts = bySector(state.dreadnoughts);
  const battlecruisers = bySector(state.battlecruisers);
  return {
    sectors,
    frigates,
    dreadnoughts,
    battlecruisers,
    you: toScreen(layout, state.you),
    squadmates: state.squadmates.map((s) => ({ ...toScreen(layout, s), color: s.color })),
    dropped: state.dropped.map((d) => ({ ...toScreen(layout, d), color: d.color }))
  };
}
function gridKey(drawn) {
  return drawn.sectors.map((s) => `${String(s.center.x)},${String(s.center.y)}:${String(s.fill)}:${String(s.outline ?? "")}`).join(" ");
}
function sectorAtScreen(layout, x, y) {
  return sectorName((x - layout.x) / layout.scale, (y - layout.y) / layout.scale);
}
function canPick(name, cleared, frontier, attack) {
  return name !== void 0 && name !== HOME_SECTOR && (!cleared.has(name) || name === attack) && sectorOpen(name, frontier);
}
function mapTitle(mapName, cleared, touch) {
  const ringOne = SECTOR_NAMES.filter((name) => sectorRing(name) === 1);
  const done = ringOne.filter((name) => cleared.has(name)).length;
  const title = mapName === "" ? "SECTORS" : mapName.toUpperCase();
  return `${title}  \xB7  ${String(done)} of ${String(ringOne.length)} ring-1 sectors cleared  \xB7  ${touch ? "Tap beside it to close" : "M or Esc closes"}`;
}
function missionsLine(missions) {
  return missions.map((m) => `${m.squadron} \u2192 ${m.sector}`).join(" \xB7 ");
}
function mapLegend(missions, dreadnought = false, battlecruiser = false, dropped = false, touch = false) {
  const own = missions.find((m) => m.own);
  const sent = missions.map((m) => `\u25A0 ${m.squadron}${m.own ? " (you)" : ""}: ${m.sector}`);
  const bosses = ["\u25B2 Frigate", ...battlecruiser ? ["\u25B2 Battlecruiser"] : [], ...dreadnought ? ["\u25B2 Dreadnought"] : []];
  return [
    [...sent, ...bosses, "\u25CF you", "\u25CF squadmate", ...dropped ? ["\u25C6 dropped part"] : []].join("     "),
    own === void 0 ? "" : `${touch ? "Tap" : "Click"} an uncleared sector to send ${own.squadron} there.`
  ];
}

// src/scenes/mapview.ts
var FONT_PX = 12;
var SMALL_FONT_PX = 11;
var PANEL_PAD_X_PX = 60;
var PANEL_PAD_TOP_PX = 34;
var PANEL_PAD_BOTTOM_PX = 56;
var PANEL_CORNER_PX = 6;
var TEXT_GAP_PX = 10;
var FRIGATE_SHARE = 0.3;
var FRIGATE_MIN_PX = 4;
var YOU_SHARE_OF_FRIGATE = 0.45;
var YOU_MIN_PX = 2;
var SQUADMATE_SHARE_OF_YOU = 0.8;
var DROPPED_SHARE_OF_YOU = 1.8;
var NAME_LIFT_SHARE = 0.55;
var DREADNOUGHT_MARKER = 1.7;
var BATTLECRUISER_MARKER = 1.35;
var MINIMAP_GRID_TEXTURE = "minimap-grid";
var MINI_EDGE_PX = 1;
var MINI_OUTLINE_PX = 2;
var FULL_EDGE_PX = 2;
var FULL_OUTLINE_PX = 3;
var MapView = class {
  open = false;
  /**
   * The minimap's hexagons, drawn into a texture only when they change: Phaser
   * redraws a Graphics' every shape every frame (#265). The markers on top are
   * few, and stay a Graphics.
   */
  miniGrid;
  miniGridImage;
  gridStamp;
  miniGridKey = "";
  /** The minimap texture's size and its top left corner on screen. */
  miniBox = { left: 0, top: 0, width: 2, height: 2 };
  mini;
  miniLabel;
  full;
  title;
  legend;
  names;
  miniLayout = layoutForWidth(0, 0, MINIMAP_WIDTH_PX);
  fullLayout = layoutForHeight(0, 0, FULL_MAP_HEIGHT_PX);
  dpr = 1;
  /** Whether the player uses touch, for how the full map says to close it and pick a sector. */
  touch;
  constructor(scene, touch, hideFromWorld) {
    this.touch = touch;
    const text2 = (size) => scene.add.text(0, 0, "", { fontFamily: UI_FONT, fontSize: `${String(size)}px`, color: "#d8f8ff", align: "center" }).setShadow(1, 1, "#000000", 0);
    const grid = scene.textures.addDynamicTexture(MINIMAP_GRID_TEXTURE, this.miniBox.width, this.miniBox.height);
    if (grid === null) {
      throw new Error("the minimap texture could not be made");
    }
    this.miniGrid = grid;
    this.miniGridImage = scene.add.image(0, 0, grid).setOrigin(0, 0).setVisible(false);
    this.gridStamp = scene.make.graphics({}, false);
    this.mini = scene.add.graphics();
    this.miniLabel = text2(SMALL_FONT_PX).setOrigin(0.5, 0);
    this.full = scene.add.graphics();
    this.title = text2(FONT_PX).setOrigin(0.5, 0);
    this.legend = text2(FONT_PX).setOrigin(0.5, 0);
    this.names = SECTOR_NAMES.map(
      (name) => text2(SMALL_FONT_PX).setText(name).setOrigin(0.5).setDepth(MAP_DEPTH + 1)
    );
    const objects = [this.miniGridImage, this.mini, this.miniLabel, this.full, this.title, this.legend, ...this.names];
    for (const o of [this.miniGridImage, this.mini, this.miniLabel, this.full, this.title, this.legend]) {
      o.setDepth(MAP_DEPTH);
    }
    this.setFullVisible(false);
    hideFromWorld(objects);
  }
  /** Places both maps for a screen of width by height device pixels. */
  resize(width, height, dpr) {
    this.dpr = dpr;
    this.miniLayout = minimapLayout(width, dpr);
    this.placeMiniGrid();
    const miniBottom = this.miniLayout.y + mapSize(this.miniLayout).height / 2;
    this.miniLabel.setFontSize(SMALL_FONT_PX * dpr).setPosition(this.miniLayout.x, miniBottom + MAP_MARGIN_PX * dpr / 2);
    const fullHeight = Math.min(FULL_MAP_HEIGHT_PX * dpr, height - (PANEL_PAD_TOP_PX + PANEL_PAD_BOTTOM_PX) * dpr);
    this.fullLayout = layoutForHeight(width / 2, height / 2 - (PANEL_PAD_BOTTOM_PX - PANEL_PAD_TOP_PX) * dpr / 2, fullHeight);
    this.title.setFontSize(FONT_PX * dpr);
    this.legend.setFontSize(FONT_PX * dpr);
    for (const name of this.names) {
      name.setFontSize(SMALL_FONT_PX * dpr);
    }
  }
  /** Where the full map's grid sits. */
  get layout() {
    return this.fullLayout;
  }
  /** Opens or closes the full map. */
  toggle() {
    this.open = !this.open;
    this.setFullVisible(this.open);
  }
  close() {
    this.open = false;
    this.setFullVisible(false);
  }
  /** Draws both maps; nothing when there's no state, offline. */
  draw(state, mapName, nowMs) {
    this.mini.clear();
    this.full.clear();
    if (state === void 0) {
      this.miniLabel.setText("");
      this.miniGridImage.setVisible(false);
      this.close();
      return;
    }
    const flash = Math.floor(nowMs / MAP_FLASH_MS) % 2 === 0;
    const local = { x: this.miniBox.width / 2, y: this.miniBox.height / 2, scale: this.miniLayout.scale };
    const mini = drawnMap(state, local, flash);
    this.drawMiniGrid(mini);
    this.drawMarkers(this.mini, mini, local);
    this.miniLabel.setText(missionsLine(state.missions));
    if (!this.open) {
      return;
    }
    const drawn = drawnMap(state, this.fullLayout, flash);
    const size = mapSize(this.fullLayout);
    const top = this.fullLayout.y - size.height / 2 - PANEL_PAD_TOP_PX * this.dpr;
    const bottom = this.fullLayout.y + size.height / 2 + PANEL_PAD_BOTTOM_PX * this.dpr;
    const halfWidth = size.width / 2 + PANEL_PAD_X_PX * this.dpr;
    this.full.fillStyle(MAP_PANEL_COLOR, MAP_PANEL_ALPHA).fillRoundedRect(this.fullLayout.x - halfWidth, top, halfWidth * 2, bottom - top, PANEL_CORNER_PX * this.dpr);
    this.drawSectors(this.full, drawn, FULL_EDGE_PX, FULL_OUTLINE_PX, MAP_FILL_ALPHA);
    this.drawMarkers(this.full, drawn, this.fullLayout);
    this.drawNames(drawn);
    this.title.setText(mapTitle(mapName, state.cleared, this.touch)).setPosition(this.fullLayout.x, top + TEXT_GAP_PX * this.dpr);
    const legendY = this.fullLayout.y + size.height / 2 + TEXT_GAP_PX * this.dpr;
    this.legend.setText(mapLegend(state.missions, state.dreadnoughts.length > 0, state.battlecruisers.length > 0, state.dropped.length > 0, this.touch).join("\n")).setPosition(this.fullLayout.x, legendY);
  }
  /** Whether (x, y) is on the minimap, which a tap opens the full map from (#180). */
  onMinimap(x, y) {
    return within(this.miniLayout, x, y);
  }
  /** Where the minimap and the line under it are drawn, in device pixels: the edge arrows keep clear of them (#606, after the test of #611). */
  minimapBoxes() {
    const { left, top, width, height } = this.miniBox;
    const line = this.miniLabel.visible && this.miniLabel.text !== "" ? [this.miniLabel.getBounds()] : [];
    return [{ x: left, y: top, width, height }, ...line.map(({ x, y, width: w, height: h }) => ({ x, y, width: w, height: h }))];
  }
  /** Whether (x, y) is on the open full map's grid, so a tap beside it closes it (#180). */
  onFull(x, y) {
    return this.open && within(this.fullLayout, x, y);
  }
  /** The sector a click on the open full map picks as the mission, if it can be picked. */
  pick(x, y, cleared, frontier, attack) {
    if (!this.open) {
      return void 0;
    }
    const name = sectorAtScreen(this.fullLayout, x, y);
    return canPick(name, cleared, frontier, attack) ? name : void 0;
  }
  /** Sizes the minimap's texture to the grid and its widest line, on whole pixels so it stays sharp. */
  placeMiniGrid() {
    const size = mapSize(this.miniLayout);
    const pad = Math.ceil(MINI_OUTLINE_PX * this.dpr);
    const width = 2 * Math.ceil(size.width / 2 + pad);
    const height = 2 * Math.ceil(size.height / 2 + pad);
    const left = Math.round(this.miniLayout.x - width / 2);
    const top = Math.round(this.miniLayout.y - height / 2);
    this.miniBox = { left, top, width, height };
    this.miniGrid.setSize(width, height);
    this.miniGridImage.setPosition(left, top).setSizeToFrame();
    this.mini.setPosition(left, top);
  }
  /** Redraws the minimap's texture when its hexagons look different. */
  drawMiniGrid(drawn) {
    this.miniGridImage.setVisible(true);
    const key = `${String(this.miniBox.width)}x${String(this.miniBox.height)} ${String(this.dpr)} ${gridKey(drawn)}`;
    if (key === this.miniGridKey) {
      return;
    }
    this.miniGridKey = key;
    this.drawSectors(this.gridStamp.clear(), drawn, MINI_EDGE_PX, MINI_OUTLINE_PX, MINIMAP_FILL_ALPHA);
    this.miniGrid.clear().draw(this.gridStamp).render();
  }
  drawSectors(g, drawn, edge, outline, fill2) {
    const scale = this.dpr;
    for (const s of drawn.sectors) {
      g.fillStyle(s.fill, fill2);
      polygon(g, s.corners);
      g.fillPath();
      g.lineStyle(edge * scale, MAP_EDGE_COLOR, 1);
      polygon(g, s.corners);
      g.strokePath();
    }
    for (const s of drawn.sectors) {
      if (s.outline !== void 0) {
        g.lineStyle(outline * scale, s.outline, 1);
        polygon(g, s.corners);
        g.strokePath();
      }
    }
  }
  /** The Frigates, the Battlecruisers, the Dreadnought, dropped parts, your squadmates and you, over a map's hexagons. */
  drawMarkers(g, drawn, layout) {
    const scale = this.dpr;
    const marker = Math.max(FRIGATE_MIN_PX * scale, SECTOR_RADIUS * layout.scale * FRIGATE_SHARE);
    g.fillStyle(MAP_FRIGATE_COLOR, 1);
    for (const f of drawn.frigates) {
      g.fillTriangle(f.x, f.y - marker, f.x - marker, f.y + marker, f.x + marker, f.y + marker);
    }
    const mid = marker * BATTLECRUISER_MARKER;
    for (const b of drawn.battlecruisers) {
      g.fillTriangle(b.x, b.y - mid, b.x - mid, b.y + mid, b.x + mid, b.y + mid);
    }
    const big = marker * DREADNOUGHT_MARKER;
    for (const d of drawn.dreadnoughts) {
      g.fillTriangle(d.x, d.y - big, d.x - big, d.y + big, d.x + big, d.y + big);
    }
    const dot = Math.max(YOU_MIN_PX * scale, marker * YOU_SHARE_OF_FRIGATE);
    const diamond = dot * DROPPED_SHARE_OF_YOU;
    for (const d of drawn.dropped) {
      g.fillStyle(d.color, 1);
      g.fillTriangle(d.x - diamond, d.y, d.x, d.y - diamond, d.x + diamond, d.y);
      g.fillTriangle(d.x - diamond, d.y, d.x, d.y + diamond, d.x + diamond, d.y);
    }
    for (const s of drawn.squadmates) {
      g.fillStyle(s.color, 1).fillCircle(s.x, s.y, dot * SQUADMATE_SHARE_OF_YOU);
    }
    g.fillStyle(MAP_YOU_COLOR, 1).fillCircle(drawn.you.x, drawn.you.y, dot);
  }
  drawNames(drawn) {
    const lift = SECTOR_RADIUS * this.fullLayout.scale * NAME_LIFT_SHARE;
    drawn.sectors.forEach((s, i) => {
      this.names[i]?.setText(s.name).setPosition(s.center.x, s.center.y - lift).setVisible(true);
    });
  }
  setFullVisible(visible) {
    this.full.setVisible(visible);
    this.title.setVisible(visible);
    this.legend.setVisible(visible);
    for (const name of this.names) {
      name.setVisible(visible);
    }
  }
};
function polygon(g, corners) {
  const [first, ...rest] = corners;
  if (first === void 0) {
    return g.beginPath();
  }
  g.beginPath().moveTo(first.x, first.y);
  for (const c of rest) {
    g.lineTo(c.x, c.y);
  }
  return g.closePath();
}
function within(layout, x, y) {
  const size = mapSize(layout);
  return Math.abs(x - layout.x) <= size.width / 2 && Math.abs(y - layout.y) <= size.height / 2;
}

// src/simwasm.ts
var SCRATCH_SIZE = LAYOUT.scratchSize;
var PATTERN_SIZE = 5;
var at = (list, i, fallback) => list[i] ?? fallback;
async function instantiate(bytes, go) {
  const { instance } = await WebAssembly.instantiate(bytes, go.importObject);
  void go.run(instance);
  return instance.exports;
}
var Sandbox = class {
  ship;
  /** Ship position before the last tick, for smooth drawing between ticks. */
  previous = { x: 0, y: 0 };
  projectiles;
  exports;
  mode = "ship";
  alphaValue = 0;
  ticksRun = 0;
  shipState;
  constructor(exports) {
    this.exports = exports;
    this.shipState = {
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      angle: 0,
      thrusting: false,
      loadout: { weapon: WEAPONS[0], engine: ENGINES[0], shield: SHIELDS[0], weaponTier: 0, engineTier: 0, shieldTier: 0 },
      damage: 0,
      shield: 0,
      sinceHit: 0,
      downFor: 0,
      revive: 0,
      cooldown: 0,
      charging: 0,
      nextMuzzle: 0,
      rotationSnap: 0
    };
    this.ship = this.shipState;
    this.projectiles = new Projectiles(this);
    this.read();
  }
  /** How far the display is between the last two ticks, from 0 to 1. */
  get alpha() {
    return this.alphaValue;
  }
  /** The fixed ticks run so far: the game's own clock, which a slow frame never shortens. */
  get ticks() {
    return this.ticksRun;
  }
  /** How WASD maps to movement; ship-relative unless the player switched. */
  get controlMode() {
    return this.mode;
  }
  set controlMode(mode) {
    this.mode = mode;
    this.exports.setControlMode(mode === "screen" ? 1 : 0);
  }
  /**
   * Runs as many fixed ticks as frameSeconds covers, using the same input for
   * each. The nearest squadmate that is up decides the shield's formation
   * bonus, and it or any friendly ship that is up revives a downed ship.
   */
  advance(frameSeconds, input, squadmateDistance = Infinity, friendDistance = Infinity) {
    const cmd = toCommand(input);
    this.exports.advance(frameSeconds, cmd.moveX, cmd.moveY, cmd.aimX, cmd.aimY, cmd.fire ? 1 : 0, squadmateDistance, friendDistance);
    const events = this.read();
    this.ticksRun += events.ticks;
    return events;
  }
  /** Applies a hit by a projectile of kind on the ship from direction from, as shipScan reports it (a Torpedo takes two steps); true when the shield took any. */
  takeHit(from, kind) {
    const absorbed = this.exports.takeHit(from, PROJECTILE_KINDS.indexOf(kind)) !== 0;
    this.read();
    return absorbed;
  }
  /** Whether the ship is down (#47). */
  get downed() {
    return this.ship.damage >= MAX_DAMAGE;
  }
  /** Whether the downed ship's player may respawn yet. */
  get canRespawn() {
    return this.downed && this.ship.downFor >= RESPAWN_DELAY;
  }
  /** Brings the downed ship back at (x, y), whole, once its player may; true when it did. */
  respawn(x, y) {
    const done = this.exports.respawn(x, y) !== 0;
    this.read();
    return done;
  }
  /** Puts the ship at (x, y) at rest, as a spawn does. */
  placeShip(x, y) {
    this.exports.placeShip(x, y);
    this.read();
  }
  setLoadout(loadout) {
    this.exports.setLoadout(
      WEAPONS.indexOf(loadout.weapon),
      ENGINES.indexOf(loadout.engine),
      SHIELDS.indexOf(loadout.shield),
      loadout.weaponTier,
      loadout.engineTier,
      loadout.shieldTier
    );
    this.read();
  }
  setDamage(damage) {
    this.exports.setDamage(damage);
    this.read();
  }
  setRotationSnap(steps) {
    this.exports.setRotationSnap(steps);
    this.read();
  }
  /** Opens home and the rings up to openRings, and the sectors in opened on their own (#123). */
  setFrontier(openRings, opened) {
    this.exports.setFrontier(openRings);
    for (const name of opened) {
      const hex = sectorAxial(name);
      if (hex !== void 0) {
        this.exports.openSector(hex.q, hex.r);
      }
    }
  }
  /**
   * Tests every active projectile of the faction along the path it flew in
   * the last stepSeconds against the targets, ends the ones that hit, and
   * returns what hit what: one call for the frame.
   */
  hitScan(faction, stepSeconds, targets) {
    const n = this.writeTargets(targets);
    const count = this.exports.hitScan(FACTIONS.indexOf(faction), stepSeconds, n);
    if (count === 0) {
      return [];
    }
    const pointer = this.exports.hitsPointer();
    const triples = new Float64Array(this.memory(), pointer, count * 3);
    const hits = Array.from({ length: count }, (_, i) => [triples[i * 3] ?? -1, triples[i * 3 + 1] ?? -1, triples[i * 3 + 2] === 1]);
    this.read();
    const out = [];
    for (const [slot, index, goesOn] of hits) {
      const projectile = this.projectiles.items[slot];
      const target = targets[index];
      if (projectile !== void 0 && target !== void 0) {
        out.push({ projectile, target, goesOn });
      }
    }
    return out;
  }
  /**
   * Turns the seeking projectiles of the faction toward the nearest of the
   * targets ahead of them, by at most their turn rate over stepSeconds (#72).
   */
  steer(faction, stepSeconds, targets) {
    const n = this.writeTargets(targets);
    this.exports.steer(FACTIONS.indexOf(faction), stepSeconds, n);
    this.read();
  }
  /**
   * Scatters the star a shot of weapon bursts into where it ended, as
   * projectiles of the faction named by the shot's id and owner. The owner
   * seeds it, so every screen draws the same star. The shards pass the
   * enemies the shot in slot from hit. Returns the shards.
   */
  burst(weapon, faction, x, y, shotId, owner, from = -1) {
    const scratch = this.scratch();
    const units2 = Array.from(owner.slice(0, SCRATCH_SIZE), (_, i) => owner.charCodeAt(i));
    scratch.set(units2);
    const seed = this.exports.burstSeed(units2.length, shotId);
    const count = this.exports.burst(WEAPONS.indexOf(weapon), FACTIONS.indexOf(faction), x, y, shotId, seed >>> 0, from);
    const slots = Array.from(this.scratch().subarray(0, count));
    return this.projectiles.adopt(slots, faction === "own" ? "" : owner);
  }
  /** Writes targets into scratch for a scan, and returns how many fit. */
  writeTargets(targets) {
    const n = Math.min(targets.length, LAYOUT.maxTargets);
    const scratch = this.scratch();
    for (let i = 0; i < n; i++) {
      const t = targets[i];
      if (t !== void 0) {
        scratch.set([t.x, t.y, t.radius, typeof t.id === "number" ? t.id : i], i * LAYOUT.targetSize);
      }
    }
    return n;
  }
  /**
   * Tests every enemy bullet along the path it flew in the last stepSeconds
   * against the ships, a charged shield's arc before the hull, and ends the
   * ones that hit. Returns what hit which ship, and the direction of the
   * contact from it, for takeHit.
   */
  shipScan(stepSeconds, ships) {
    const n = Math.min(ships.length, LAYOUT.maxTargets);
    const scratch = this.scratch();
    for (let i = 0; i < n; i++) {
      const s = ships[i];
      if (s !== void 0) {
        scratch.set([s.x, s.y, s.angle, SHIELDS.indexOf(s.shield), s.charges], i * LAYOUT.shipTargetSize);
      }
    }
    const count = this.exports.shipScan(stepSeconds, n);
    if (count === 0) {
      return [];
    }
    const triples = new Float64Array(this.memory(), this.exports.hitsPointer(), count * 3);
    const hits = Array.from({ length: count }, (_, i) => [triples[i * 3] ?? -1, triples[i * 3 + 1] ?? -1, triples[i * 3 + 2] ?? 0]);
    this.read();
    const out = [];
    for (const [slot, index, from] of hits) {
      const projectile = this.projectiles.items[slot];
      const ship = ships[index];
      if (projectile !== void 0 && ship !== void 0) {
        out.push({ projectile, ship, from });
      }
    }
    return out;
  }
  /**
   * Pushes the ship out of every body it overlaps and applies a hit for
   * each ram, from the rammed body's side. Returns the rams, by index into
   * bodies, and whether the shield took each.
   */
  bump(bodies) {
    const n = Math.min(bodies.length, LAYOUT.maxTargets);
    const scratch = this.scratch();
    for (let i = 0; i < n; i++) {
      const b = bodies[i];
      if (b !== void 0) {
        scratch.set([b.x, b.y, b.radius, b.vx, b.vy, b.key, b.side, b.gentle === true ? 1 : 0], i * LAYOUT.bumpSize);
      }
    }
    const count = this.exports.bump(n);
    const rams = [];
    if (count > 0) {
      const pairs = new Float64Array(this.memory(), this.exports.hitsPointer(), count * 2);
      for (let i = 0; i < count; i++) {
        rams.push({ index: pairs[i * 2] ?? -1, absorbed: pairs[i * 2 + 1] === 1 });
      }
    }
    this.read();
    return rams;
  }
  /** The bullets of an enemy's volley: pure and seeded, the same on every client. */
  enemyPattern(kind, faction, x, y, angle, seed) {
    const n = this.exports.enemyPattern(ENEMY_KINDS.indexOf(kind), ENEMY_FACTIONS.indexOf(faction), x, y, angle, seed >>> 0);
    const scratch = this.scratch();
    const out = [];
    for (let i = 0; i < n; i++) {
      const b = i * PATTERN_SIZE;
      out.push({
        kind: at(PROJECTILE_KINDS, scratch[b] ?? 0, PROJECTILE_KINDS[0]),
        x: scratch[b + 1] ?? x,
        y: scratch[b + 2] ?? y,
        angle: scratch[b + 3] ?? angle,
        curve: scratch[b + 4] ?? 0
      });
    }
    return out;
  }
  /** The module's calls, for the projectile pool. */
  get calls() {
    return this.exports;
  }
  memory() {
    const memory = this.exports.memory ?? this.exports.mem;
    if (memory === void 0) {
      throw new Error("the sim module exports no memory");
    }
    return memory.buffer;
  }
  /**
   * The state array, viewed afresh: a call may have grown the memory, which
   * detaches older views. The pointer comes first for the same reason.
   */
  state() {
    const pointer = this.exports.statePointer();
    return new Float64Array(this.memory(), pointer, LAYOUT.stateSize);
  }
  scratch() {
    const pointer = this.exports.scratchPointer();
    return new Float64Array(this.memory(), pointer, SCRATCH_SIZE);
  }
  /** Mirrors the state into the ship and projectiles, and returns the frame's events. */
  read() {
    const s = this.state();
    const get = (i) => s[i] ?? 0;
    const ship = this.shipState;
    ship.x = get(LAYOUT.shipX);
    ship.y = get(LAYOUT.shipY);
    ship.vx = get(LAYOUT.shipVX);
    ship.vy = get(LAYOUT.shipVY);
    ship.angle = get(LAYOUT.shipAngle);
    ship.thrusting = get(LAYOUT.shipThrusting) !== 0;
    ship.cooldown = get(LAYOUT.shipCooldown);
    ship.charging = get(LAYOUT.shipCharging);
    ship.nextMuzzle = get(LAYOUT.shipNextMuzzle);
    ship.damage = get(LAYOUT.shipDamage);
    ship.shield = get(LAYOUT.shipShieldCharge);
    ship.sinceHit = get(LAYOUT.shipSinceHit);
    ship.downFor = get(LAYOUT.shipDownFor);
    ship.revive = get(LAYOUT.shipRevive);
    ship.rotationSnap = get(LAYOUT.shipRotationSnap);
    ship.loadout.weapon = at(WEAPONS, get(LAYOUT.shipWeapon), WEAPONS[0]);
    ship.loadout.engine = at(ENGINES, get(LAYOUT.shipEngine), ENGINES[0]);
    ship.loadout.shield = at(SHIELDS, get(LAYOUT.shipShield), SHIELDS[0]);
    ship.loadout.weaponTier = get(LAYOUT.shipWeaponTier);
    ship.loadout.engineTier = get(LAYOUT.shipEngineTier);
    ship.loadout.shieldTier = get(LAYOUT.shipShieldTier);
    this.previous.x = get(LAYOUT.previousX);
    this.previous.y = get(LAYOUT.previousY);
    this.alphaValue = get(LAYOUT.alpha);
    this.projectiles.read(s);
    const events = { ticks: get(LAYOUT.ticks), charges: [], shots: [], expired: [] };
    for (let i = 0; i < get(LAYOUT.shots); i++) {
      const b = LAYOUT.shotsOffset + i * LAYOUT.shotSize;
      events.shots.push({
        id: get(b + LAYOUT.shotId),
        weapon: at(WEAPONS, get(b + LAYOUT.shotWeapon), WEAPONS[0]),
        muzzle: get(b + LAYOUT.shotMuzzle),
        x: get(b + LAYOUT.shotX),
        y: get(b + LAYOUT.shotY),
        angle: get(b + LAYOUT.shotAngle)
      });
    }
    for (let i = 0; i < get(LAYOUT.charges); i++) {
      events.charges.push(at(WEAPONS, get(LAYOUT.chargesOffset + i), WEAPONS[0]));
    }
    for (let i = 0; i < get(LAYOUT.expired); i++) {
      const b = LAYOUT.expiredOffset + i * LAYOUT.expiredSize;
      events.expired.push({
        kind: at(PROJECTILE_KINDS, get(b + LAYOUT.expiredKind), PROJECTILE_KINDS[0]),
        faction: at(FACTIONS, get(b + LAYOUT.expiredFaction), FACTIONS[0]),
        x: get(b + LAYOUT.expiredX),
        y: get(b + LAYOUT.expiredY),
        shotId: get(b + LAYOUT.expiredShotId),
        owner: this.projectiles.ownerOf(get(b + LAYOUT.expiredSlot))
      });
    }
    return events;
  }
};
var Projectiles = class {
  items;
  slots;
  owners;
  sandbox;
  constructor(sandbox2) {
    this.sandbox = sandbox2;
    this.slots = Array.from({ length: LAYOUT.projectileCapacity }, (_, slot) => ({
      slot,
      active: false,
      kind: PROJECTILE_KINDS[0],
      faction: FACTIONS[0],
      owner: "",
      shotId: 0,
      shard: 0,
      x: 0,
      y: 0,
      angle: 0,
      age: 0
    }));
    this.owners = this.slots.map(() => "");
    this.items = this.slots;
  }
  get activeCount() {
    return this.slots.reduce((n, p) => n + Number(p.active), 0);
  }
  /** Starts a projectile and returns it. */
  spawn(shot, options = {}) {
    const faction = options.faction ?? "own";
    const slot = this.sandbox.calls.spawn(
      PROJECTILE_KINDS.indexOf(shot.kind),
      FACTIONS.indexOf(faction),
      shot.x,
      shot.y,
      shot.angle,
      shot.curve ?? 0,
      options.ageSeconds ?? 0,
      options.shotId ?? 0
    );
    this.owners[slot] = options.owner ?? "";
    this.read(this.sandbox.state());
    const p = this.slots[slot];
    if (p === void 0) {
      throw new Error(`the sim refused to spawn ${shot.kind}`);
    }
    return p;
  }
  /** Ends a projectile, as a hit does. */
  deactivate(p) {
    this.sandbox.calls.deactivate(p.slot);
    this.read(this.sandbox.state());
  }
  /** Ends every projectile of a faction: the server's are gone once offline. */
  clear(faction) {
    this.sandbox.calls.clear(FACTIONS.indexOf(faction));
    this.read(this.sandbox.state());
  }
  /** The remote owner of the projectile in slot, '' for an own shot. */
  ownerOf(slot) {
    return this.owners[slot] ?? "";
  }
  /** Takes on projectiles the sim spawned itself, a burst's shards, for owner. */
  adopt(slots, owner) {
    for (const slot of slots) {
      this.owners[slot] = owner;
    }
    this.read(this.sandbox.state());
    return slots.map((slot) => this.slots[slot]).filter((p) => p !== void 0);
  }
  /** Ends a remote player's shot, or a shard of its burst, that hit something, and returns it. */
  end(owner, shotId, shard = 0) {
    const p = this.slots.find(
      (q) => q.active && q.faction === "remote" && q.owner === owner && q.shotId === shotId && q.shard === shard
    );
    if (p !== void 0) {
      this.deactivate(p);
    }
    return p;
  }
  /** Mirrors the pool from the state array. */
  read(s) {
    for (const p of this.slots) {
      const b = LAYOUT.poolOffset + p.slot * LAYOUT.projectileSize;
      p.active = (s[b + LAYOUT.projectileActive] ?? 0) !== 0;
      p.kind = at(PROJECTILE_KINDS, s[b + LAYOUT.projectileKind] ?? 0, PROJECTILE_KINDS[0]);
      p.faction = at(FACTIONS, s[b + LAYOUT.projectileFaction] ?? 0, FACTIONS[0]);
      p.owner = p.faction === "own" ? "" : this.owners[p.slot] ?? "";
      p.x = s[b + LAYOUT.projectileX] ?? 0;
      p.y = s[b + LAYOUT.projectileY] ?? 0;
      p.angle = s[b + LAYOUT.projectileAngle] ?? 0;
      p.age = s[b + LAYOUT.projectileAge] ?? 0;
      p.shotId = s[b + LAYOUT.projectileShotId] ?? 0;
      p.shard = s[b + LAYOUT.projectileShard] ?? 0;
    }
  }
};
function isWeapon(kind) {
  return WEAPONS.includes(kind);
}
var loaded;
async function loadSim(body) {
  if (loaded === void 0) {
    const Go = globalThis.Go;
    if (Go === void 0) {
      throw new Error("wasm_exec.js did not load: no Go runtime");
    }
    loaded = new Sandbox(await instantiate(await body, new Go()));
  }
  return loaded;
}
function sandbox() {
  if (loaded === void 0) {
    throw new Error("the sim is not loaded yet");
  }
  return loaded;
}

// src/sim/forcefield.ts
function distanceToSide(side, p) {
  const dx = side.b.x - side.a.x;
  const dy = side.b.y - side.a.y;
  const lengthSquared = dx * dx + dy * dy;
  const u = lengthSquared === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - side.a.x) * dx + (p.y - side.a.y) * dy) / lengthSquared));
  return Math.hypot(p.x - (side.a.x + dx * u), p.y - (side.a.y + dy * u));
}
function nearestSide(sides, p) {
  return sides.reduce((nearest, side) => Math.min(nearest, distanceToSide(side, p)), Number.POSITIVE_INFINITY);
}
function fieldSides(sides, ship, t, view) {
  const grown = {
    left: view.left - FIELD_VIEW_MARGIN,
    top: view.top - FIELD_VIEW_MARGIN,
    right: view.right + FIELD_VIEW_MARGIN,
    bottom: view.bottom + FIELD_VIEW_MARGIN
  };
  const out = [];
  for (const side of sides) {
    const span = distanceToSide(side, ship) <= FIELD_DRAW_RANGE ? clip(side, grown) : void 0;
    if (span !== void 0) {
      out.push(sampleSide(side, ship, t, span));
    }
  }
  return out;
}
function clip(side, view) {
  const dx = side.b.x - side.a.x;
  const dy = side.b.y - side.a.y;
  let from = 0;
  let to = 1;
  for (const [p, q] of [
    [-dx, side.a.x - view.left],
    [dx, view.right - side.a.x],
    [-dy, side.a.y - view.top],
    [dy, view.bottom - side.a.y]
  ]) {
    if (p === 0) {
      if (q < 0) {
        return void 0;
      }
      continue;
    }
    const r = q / p;
    if (p < 0) {
      from = Math.max(from, r);
    } else {
      to = Math.min(to, r);
    }
  }
  return from <= to ? [from, to] : void 0;
}
function sampleSide(side, ship, t, [from, to]) {
  const length = Math.hypot(side.b.x - side.a.x, side.b.y - side.a.y);
  const nx = -(side.b.y - side.a.y) / length;
  const ny = (side.b.x - side.a.x) / length;
  const steps = Math.ceil(length / FIELD_STEP);
  const first = Math.floor(from * steps);
  const [r1, r2, r3, r4] = FIELD_RIPPLES;
  const wave = (r, s) => r.amplitude * Math.sin(s * r.along + t * r.speed + r.phase);
  const samples = [];
  for (let i = first; i <= Math.ceil(to * steps); i++) {
    const s = i / steps * length;
    const x = side.a.x + (side.b.x - side.a.x) * (i / steps);
    const y = side.a.y + (side.b.y - side.a.y) * (i / steps);
    const flare = Math.max(0, 1 - Math.hypot(ship.x - x, ship.y - y) / FIELD_FLARE_RANGE) ** 2;
    const swell = 1 + flare * FIELD_FLARE_SWELL;
    const jitter2 = Math.sin(s * 0.9 + t * 31) * flare * FIELD_JITTER;
    const one = (wave(r1, s) + wave(r2, s)) * swell + jitter2;
    const two = (wave(r3, s) + wave(r4, s)) * swell - jitter2;
    samples.push({
      x: x + nx * one,
      y: y + ny * one,
      x2: x + nx * two,
      y2: y + ny * two,
      flare,
      flicker: 0.65 + 0.35 * Math.sin(t * 9 + s * 0.021) * Math.sin(t * 13.7 - s * 9e-3)
    });
  }
  return { samples, first, nx, ny };
}
function fieldColor(flare) {
  const channel = (shift) => {
    const from = FIELD_COLOR >> shift & 255;
    const to = FIELD_HOT_COLOR >> shift & 255;
    return Math.round(from + (to - from) * flare) << shift;
  };
  return channel(16) | channel(8) | channel(0);
}
function fieldDotImage() {
  const radius = FIELD_GLOW_RADIUS * FIELD_DOT_TEXELS;
  const core = FIELD_CORE_RADIUS * FIELD_DOT_TEXELS;
  const size = radius * 2;
  const data = new Uint8ClampedArray(size * size * 4).fill(255);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const d = Math.hypot(x + 0.5 - radius, y + 0.5 - radius);
      data[(y * size + x) * 4 + 3] = d <= core ? 255 : d <= radius ? 128 : 0;
    }
  }
  return { size, data };
}
function sparks(i, t) {
  return Math.sin(i * 12.9898 + Math.floor(t * 20) * 78.233) > 0.93;
}
function zapVolume(distance, downed) {
  if (downed || distance >= WORLD_EDGE_BAND) {
    return 0;
  }
  return FIELD_ZAP_VOLUME * (0.4 + 0.6 * (1 - Math.max(0, distance) / WORLD_EDGE_BAND));
}

// src/sim/touch.ts
function touchUnit(height, dpr) {
  const scale = Math.min(1, Math.max(TOUCH_MIN_SCALE, height / dpr / TOUCH_FULL_HEIGHT_PX));
  return dpr * scale;
}
function touchLayout(height, dpr) {
  const unit = touchUnit(height, dpr) / dpr;
  return {
    edge: TOUCH_EDGE_PX * unit,
    topRowBottom: (TOUCH_EDGE_PX + TOUCH_BUTTON_PX * TOUCH_SMALL_SHARE) * unit,
    respawnTop: height * TOUCH_RESPAWN_Y / dpr
  };
}
function touchButtons(screen) {
  const dpr = touchUnit(screen.height, screen.dpr);
  const small = { y: TOUCH_EDGE_PX * dpr, height: TOUCH_BUTTON_PX * dpr * TOUCH_SMALL_SHARE, gold: false };
  const settings = {
    ...small,
    button: "settings",
    label: "Settings",
    x: TOUCH_EDGE_PX * dpr + (screen.insetLeft ?? 0),
    width: TOUCH_SETTINGS_WIDTH_PX * dpr * TOUCH_SMALL_SHARE
  };
  const help = {
    ...settings,
    button: "help",
    label: "Help",
    x: settings.x + settings.width + TOUCH_BUTTON_GAP_PX * dpr,
    width: TOUCH_BUTTON_WIDTH_PX * dpr * TOUCH_SMALL_SHARE
  };
  const switcher = fullscreenSwitch(screen.fullscreen, help.x + help.width + TOUCH_BUTTON_GAP_PX * dpr, dpr);
  return [...downButtons(screen, dpr), settings, help, ...switcher];
}
function mouseButtons(screen) {
  const dpr = touchUnit(screen.height, screen.dpr);
  return fullscreenSwitch(screen.fullscreen, TOUCH_EDGE_PX * dpr + (screen.insetLeft ?? 0), dpr);
}
function fullscreenSwitch(fullscreen, x, dpr) {
  if (fullscreen === void 0) {
    return [];
  }
  return [
    {
      button: "fullscreen",
      label: fullscreen ? "Windowed" : "Fullscreen",
      x,
      y: TOUCH_EDGE_PX * dpr,
      width: TOUCH_WIDE_BUTTON_PX * dpr * TOUCH_SMALL_SHARE,
      height: TOUCH_BUTTON_PX * dpr * TOUCH_SMALL_SHARE,
      gold: false
    }
  ];
}
function downButtons(screen, dpr) {
  if (!screen.down) {
    return [];
  }
  const { width, height } = screen;
  const h = TOUCH_BUTTON_PX * dpr;
  const gap = TOUCH_BUTTON_GAP_PX * dpr;
  const wide = TOUCH_WIDE_BUTTON_PX * dpr;
  const row = [];
  if (screen.canRespawn) {
    row.push({ button: "respawnHome", label: "Respawn at home", gold: true, width: wide });
    if (screen.beside !== void 0) {
      row.push(
        screen.charges > 0 ? { button: "respawnBeside", label: `Respawn beside ${screen.beside}
${String(screen.charges)} left`, gold: false, width: wide } : { button: "respawnBeside", label: `Respawn beside ${screen.beside}
save a ship first`, gold: false, width: wide, dim: true }
      );
    }
  }
  if (screen.squadron) {
    row.push({ button: "squadron", label: "Squadron", gold: false, width: TOUCH_BUTTON_WIDTH_PX * dpr });
  }
  const total = row.reduce((sum, b) => sum + b.width, 0) + Math.max(0, row.length - 1) * gap;
  let x = (width - total) / 2;
  return row.map((b) => {
    const rect = { ...b, x, y: height * TOUCH_RESPAWN_Y, height: h };
    x += b.width + gap;
    return rect;
  });
}
function buttonAt(buttons, x, y) {
  return buttons.find((b) => x >= b.x && x <= b.x + b.width && y >= b.y && y <= b.y + b.height);
}
var TouchControls = class {
  tracks = /* @__PURE__ */ new Map();
  dpr = 1;
  /**
   * Starts touch id at (x, y) and returns what it does; undefined when that
   * stick is taken already. unit is touchUnit's: device pixels per CSS pixel
   * of touch UI.
   */
  start(id, x, y, width, buttons, onMinimap, unit) {
    this.dpr = unit;
    let role = buttonAt(buttons, x, y)?.button ?? (onMinimap ? "map" : void 0);
    if (role === void 0) {
      const stick = x < width / 2 ? "move" : "aim";
      role = this.held(stick) ? void 0 : stick;
    }
    if (role !== void 0) {
      this.tracks.set(id, { role, originX: x, originY: y, x, y });
    }
    return role;
  }
  /**
   * Moves touch id to (x, y). A touch that started on the minimap and moves
   * becomes the aim stick, if that's free: only a tap opens the map, since on
   * a phone the minimap covers much of where the aiming thumb lands.
   */
  moveTo(id, x, y) {
    const t = this.tracks.get(id);
    if (t === void 0) {
      return;
    }
    t.x = x;
    t.y = y;
    const moved = Math.hypot(x - t.originX, y - t.originY) > TOUCH_STICK_RADIUS_PX * this.dpr * TOUCH_DEAD_ZONE;
    if (t.role === "map" && moved && !this.held("aim")) {
      t.role = "aim";
    }
  }
  /** Ends touch id and returns what it was doing. */
  end(id) {
    const t = this.tracks.get(id);
    this.tracks.delete(id);
    return t?.role;
  }
  /** Lets go of every touch, as when the window loses focus. */
  clear() {
    this.tracks.clear();
  }
  /** Whether a touch is doing role. */
  held(role) {
    return [...this.tracks.values()].some((t) => t.role === role);
  }
  /** A stick's deflection: its offset over its reach, at most length 1, zero inside the dead zone. */
  stick(role) {
    const t = this.track(role);
    if (t === void 0) {
      return { x: 0, y: 0 };
    }
    const radius = TOUCH_STICK_RADIUS_PX * this.dpr;
    const x = (t.x - t.originX) / radius;
    const y = (t.y - t.originY) / radius;
    const length = Math.hypot(x, y);
    if (length < TOUCH_DEAD_ZONE) {
      return { x: 0, y: 0 };
    }
    return length > 1 ? { x: x / length, y: y / length } : { x, y };
  }
  /** The aim stick's direction while it's pushed past the dead zone, as a unit vector. */
  aim() {
    const { x, y } = this.stick("aim");
    const length = Math.hypot(x, y);
    return length === 0 ? void 0 : { x: x / length, y: y / length };
  }
  /** Whether the aim stick fires: pushed past the dead zone. */
  get firing() {
    return this.aim() !== void 0;
  }
  /** The sticks being held, for drawing: where each started, and its knob, kept within reach. */
  sticks() {
    const radius = TOUCH_STICK_RADIUS_PX * this.dpr;
    const out = [];
    for (const t of this.tracks.values()) {
      if (t.role !== "move" && t.role !== "aim") {
        continue;
      }
      const dx = t.x - t.originX;
      const dy = t.y - t.originY;
      const scale = Math.min(1, radius / Math.max(Math.hypot(dx, dy), Number.EPSILON));
      out.push({
        role: t.role,
        origin: { x: t.originX, y: t.originY },
        knob: { x: t.originX + dx * scale, y: t.originY + dy * scale },
        firing: t.role === "aim" && this.firing
      });
    }
    return out;
  }
  track(role) {
    return [...this.tracks.values()].find((t) => t.role === role);
  }
};
function touchMode(matches, search) {
  const asked = new URLSearchParams(search).get("touch");
  if (asked !== null) {
    return asked === "1";
  }
  return matches("(pointer: coarse)") && !matches("(any-pointer: fine)");
}

// src/sim/music.ts
function musicPlace(sector, victory) {
  if (victory) {
    return "ending";
  }
  switch (sector === void 0 ? void 0 : sectorRing(sector)) {
    case 0:
      return "home";
    case 1:
      return "ring1";
    case 2:
      return "ring2";
    default:
      return "ring3";
  }
}

// src/sim/world.ts
function asteroidField(seed = ASTEROID_SEED, count = ASTEROID_COUNT) {
  const random = seededRandom(seed);
  const field = [];
  const span = WORLD_APOTHEM - WORLD_EDGE_BAND;
  while (field.length < count) {
    const x = (random() * 2 - 1) * span;
    const y = (random() * 2 - 1) * span * 2 / Math.sqrt(3);
    const rotation = Math.floor(random() * 4) * (Math.PI / 2);
    const flip = random() < 0.5;
    if (Math.hypot(x, y) >= ASTEROID_CLEAR_RADIUS && worldReach(x, y) <= span) {
      field.push({ x, y, rotation, flip });
    }
  }
  return field;
}
function worldReach(x, y) {
  const slant = y * Math.sqrt(3) / 2;
  return Math.max(Math.abs(x), Math.abs(x / 2 + slant), Math.abs(-x / 2 + slant));
}

// src/sim/autoquality.ts
function autoCandidates(settings) {
  if (settings.softwareRenderer || settings.canvasRenderer) {
    return { resolution: false, effects: false };
  }
  return {
    resolution: settings.resolution === void 0 && settings.lowerResolution && !settings.steps.resolution,
    effects: settings.effects === void 0 && settings.effectsOn && !settings.steps.effects
  };
}
function frameCounts(moment) {
  return !moment.hidden && moment.focused && (moment.screen === "" || moment.screen === "down");
}
function calmMoment(screen, enemyDistance) {
  return screen !== "" || enemyDistance > AUTO_CALM_DISTANCE;
}
function restartsAuto(id) {
  return id === "effects" || id === "resolution";
}
function autoNotice(step, touch) {
  const where = touch ? "the settings" : "the settings (F2)";
  return step === "resolution" ? `Lower resolution, to keep the game smooth. You can change it in ${where}.` : `Effects off, to keep the game smooth. You can change them in ${where}.`;
}
function targetFps(displayFps) {
  return Math.min(AUTO_TARGET_FPS, displayFps);
}
function framesPerSecond(frames) {
  const kept = frames.map((f) => f.ms).sort((a, b) => a - b).slice(0, frames.length - Math.ceil(frames.length * AUTO_HITCH_SHARE));
  const ms = kept.reduce((sum, m) => sum + m, 0);
  return ms > 0 ? kept.length * 1e3 / ms : 0;
}
function medianCpu(frames) {
  const sorted = frames.map((f) => f.cpuMs).sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
}
function autoStep(frames, displayFps, can) {
  const target = targetFps(displayFps);
  if (frames.length === 0 || framesPerSecond(frames) >= target * AUTO_SLOW_SHARE) {
    return void 0;
  }
  if (medianCpu(frames) > 1e3 / target * AUTO_CPU_SHARE) {
    return void 0;
  }
  if (can.resolution) {
    return "resolution";
  }
  return can.effects ? "effects" : void 0;
}
var AutoQuality = class {
  frames = [];
  totalMs = 0;
  started = false;
  playing = false;
  quietUntil = Infinity;
  skipNext = true;
  checkedAt = -Infinity;
  lowWaiting;
  /** Whether the window holds 15 seconds of play. */
  get full() {
    return this.totalMs >= AUTO_WINDOW_MS;
  }
  /** The frames a second in the window, or undefined while it is empty. */
  get fps() {
    return this.frames.length === 0 ? void 0 : framesPerSecond(this.frames);
  }
  /** The median of the game's own work a frame in the window, in ms, or undefined while it is empty. */
  get cpuMs() {
    return this.frames.length === 0 ? void 0 : medianCpu(this.frames);
  }
  /** What led to the lower resolution while it waits for a calm moment (decision 12), or undefined. */
  get waiting() {
    return this.lowWaiting;
  }
  /** The game is up: its first 10 seconds of play start with the first frame that counts. */
  start() {
    this.started = true;
    this.clear();
  }
  /** Nothing counts until ms after now, such as after a resize; what counted before stays. */
  pause(now2, ms) {
    this.quietUntil = Math.max(this.quietUntil, now2 + ms);
  }
  /**
   * Notes a frame that took ms, with cpuMs of the game's own work, and ended
   * at now; counts says whether this moment counts at all. A frame of over a
   * second is a hitch, never a frame rate, so it is left out.
   */
  frame(ms, cpuMs, now2, counts) {
    if (counts && this.started && !this.playing) {
      this.playing = true;
      this.quietUntil = now2 + AUTO_WARMUP_MS;
    }
    if (!counts || now2 < this.quietUntil) {
      this.skipNext = true;
      return;
    }
    if (this.skipNext || ms > AUTO_HITCH_MS) {
      this.skipNext = false;
      return;
    }
    this.frames.push({ ms, cpuMs });
    this.totalMs += ms;
    let first = this.frames[0];
    while (first !== void 0 && this.totalMs - first.ms >= AUTO_WINDOW_MS) {
      this.frames.shift();
      this.totalMs -= first.ms;
      first = this.frames[0];
    }
  }
  /** The step to take now, at most once a second, only with a full window and outside a pause, or undefined. */
  check(now2, displayFps, can) {
    if (!this.full || now2 < this.quietUntil || now2 - this.checkedAt < AUTO_CHECK_MS || !can.resolution && !can.effects) {
      return void 0;
    }
    this.checkedAt = now2;
    return autoStep(this.frames, displayFps, can);
  }
  /** Auto chose the lower resolution for reason, which waits for a calm moment. */
  wait(reason) {
    this.lowWaiting = reason;
  }
  /**
   * A setting Auto works on changed, by Auto or the player: the frames so
   * far are of the old one, so the next step needs 15 new seconds, and a
   * step still waiting is dropped, since the player's pick wins (decision 4).
   */
  reset() {
    this.lowWaiting = void 0;
    this.clear();
  }
  clear() {
    this.frames.length = 0;
    this.totalMs = 0;
    this.skipNext = true;
  }
};

// src/squadrons.ts
var SQUADRON_CAP = 4;
function squadronChoices(list, current = "") {
  const choices = [];
  const full = [];
  for (const info of list.squadrons) {
    const players = info.members.map((m) => m.name);
    const own = info.name === current;
    if (players.length >= SQUADRON_CAP && !own) {
      full.push(info.name);
      continue;
    }
    const free = Math.max(0, SQUADRON_CAP - players.length);
    choices.push({
      name: info.name,
      players,
      seats: "\u25A0".repeat(players.length) + "\u25A1".repeat(free),
      note: own ? "your squadron" : `${String(free)} seat${free === 1 ? "" : "s"} free`,
      current: own
    });
  }
  return { choices, full };
}
function moveNotice(move) {
  return move.started ? `Started squadron ${move.name}` : `Moved to ${move.name}`;
}
function pickFirst(choices, last) {
  return choices.find((c) => c.name === last)?.name ?? choices[0]?.name;
}
var SquadronScreen = class {
  form;
  list;
  full;
  next;
  error;
  picked;
  /** The player's squadron while the screen is reopened in one, else "". */
  current = "";
  choose = () => void 0;
  constructor(doc = document) {
    this.form = doc.querySelector("#squadron-form");
    this.list = doc.querySelector("#squadron-list");
    this.full = doc.querySelector("#squadron-full");
    this.next = doc.querySelector("#squadron-next");
    this.error = doc.querySelector("#squadron-error");
    this.form?.addEventListener("submit", (event) => {
      event.preventDefault();
      this.pick(this.picked ?? "");
    });
    doc.querySelector("#squadron-start")?.addEventListener("click", () => {
      this.choose("");
    });
  }
  get open() {
    return this.form !== null && !this.form.hidden;
  }
  /** Whether the screen was reopened in a squadron, so closing it keeps the player there. */
  get reopened() {
    return this.current !== "";
  }
  /** Opens the screen; current is the player's squadron when they're in one. */
  show(squadrons, last, choose, current = "") {
    this.choose = choose;
    this.current = current;
    this.picked = pickFirst(squadronChoices(squadrons, current).choices, last);
    if (this.form !== null) {
      this.form.hidden = false;
    }
    this.update(squadrons);
  }
  /** Redraws the list, keeping the pick while its squadron is still there. */
  update(squadrons) {
    const { choices, full } = squadronChoices(squadrons, this.current);
    if (!choices.some((c) => c.name === this.picked)) {
      this.picked = choices[0]?.name;
    }
    if (this.next !== null) {
      this.next.textContent = squadrons.nextName;
    }
    if (this.full !== null) {
      this.full.textContent = full.length === 0 ? "" : `Full: ${full.join(", ")}.`;
    }
    this.list?.replaceChildren(...choices.map((c) => this.row(c)));
    if (this.open) {
      this.focusPick();
    }
  }
  /** Gives the picked squadron's Join (or Stay) the focus, so Enter picks it. */
  focusPick() {
    this.list?.querySelector(".picked button")?.focus();
  }
  showError(reason) {
    if (this.error !== null) {
      this.error.textContent = reason;
    }
  }
  hide() {
    this.current = "";
    if (this.form !== null) {
      this.form.hidden = true;
    }
    if (this.error !== null) {
      this.error.textContent = "";
    }
  }
  row(c) {
    const doc = this.list?.ownerDocument ?? document;
    const row = doc.createElement("div");
    row.className = ["squadron", c.name === this.picked ? "picked" : "", c.current ? "current" : ""].filter((n) => n !== "").join(" ");
    const name = doc.createElement("span");
    name.className = "name";
    name.textContent = c.name;
    const who = doc.createElement("span");
    who.className = "who";
    who.textContent = c.players.join(", ");
    const join = doc.createElement("button");
    join.type = "button";
    join.textContent = c.current ? "Stay" : "Join";
    join.addEventListener("click", () => {
      this.pick(c.name);
    });
    const seats = doc.createElement("span");
    seats.className = "seats-pips";
    seats.textContent = c.seats;
    const note = doc.createElement("span");
    note.className = "note";
    note.textContent = c.note;
    row.append(name, who, join, seats, note);
    return row;
  }
  /** Joins the named squadron, or stays: the player's own closes the screen. */
  pick(name) {
    if (name !== "" && name === this.current) {
      this.hide();
    } else {
      this.choose(name);
    }
  }
};

// src/weaponframes.ts
var HOLD_SECONDS = 0.6;
var WeaponAnimator = class {
  timing;
  segment;
  salvo = 0;
  constructor(timing) {
    this.timing = timing;
  }
  /** Plays the frames before the first release over the charge time. */
  charge(now2, seconds) {
    const first = this.timing.releaseFrames[0] ?? 0;
    this.segment = { start: 0, end: first - 1, startedAt: now2, fps: first / seconds, ends: false };
  }
  /**
   * Jumps to the next release frame fired from muzzle. Cycles with more
   * release frames than muzzles (rocket pods) pick the next one on that side.
   */
  release(now2, muzzle, muzzles) {
    const count = this.timing.releaseFrames.length;
    let index = this.salvo % count;
    for (let tries = 0; tries < count && index % muzzles !== muzzle % muzzles; tries++) {
      index = (index + 1) % count;
    }
    const last = index === count - 1;
    const start2 = this.timing.releaseFrames[index] ?? 0;
    const next = this.timing.releaseFrames[index + 1];
    this.segment = {
      start: start2,
      end: last || next === void 0 ? this.timing.frames - 1 : next - 1,
      startedAt: now2,
      fps: this.timing.releaseFps,
      ends: last
    };
    this.salvo = last ? 0 : index + 1;
  }
  /** Back to rest, e.g. after switching weapons. */
  reset() {
    this.segment = void 0;
    this.salvo = 0;
  }
  frame(now2) {
    const segment = this.segment;
    if (segment === void 0) {
      return 0;
    }
    const elapsed = now2 - segment.startedAt;
    const frame = segment.start + Math.floor(elapsed * segment.fps);
    if (frame <= segment.end) {
      return Math.max(segment.start, frame);
    }
    const heldFor = elapsed - (segment.end - segment.start + 1) / segment.fps;
    if (segment.ends || heldFor > HOLD_SECONDS) {
      this.reset();
      return 0;
    }
    return segment.end;
  }
};

// src/net/boss.ts
var BOSSES = {
  frigate: { name: "FRIGATE", shield: FRIGATE_SHIELD },
  battlecruiser: { name: "BATTLECRUISER", shield: BATTLECRUISER_SHIELD },
  dreadnought: { name: "DREADNOUGHT", shield: DREADNOUGHT_SHIELD }
};
function bossBar(bosses, x, y) {
  let nearest;
  let distance = FRIGATE_REACH;
  for (const boss2 of bosses) {
    const d = Math.hypot(boss2.x - x, boss2.y - y);
    if (d <= distance && BOSSES[boss2.kind] !== void 0) {
      nearest = boss2;
      distance = d;
    }
  }
  const boss = nearest === void 0 ? void 0 : BOSSES[nearest.kind];
  if (nearest === void 0 || boss === void 0 || nearest.maxHp <= 0) {
    return void 0;
  }
  const hp = Math.max(0, Math.ceil(nearest.hp));
  const max = Math.round(nearest.maxHp);
  const captain = captainOf(nearest.captain);
  return {
    name: `${captain === void 0 ? "" : `${captain.name.toUpperCase()} \xB7 `}${FACTION_NAMES[nearest.faction].toUpperCase()} ${boss.name}${nearest.raiding ? " \xB7 RAID" : ""}`,
    note: captain === void 0 || captain.fleet === nearest.faction ? "" : `On loan from the ${FACTION_NAMES[captain.fleet]}`,
    health: Math.min(hp / max, 1),
    shield: Math.min(Math.max(nearest.shield / boss.shield, 0), 1),
    text: `${String(hp)} / ${String(max)}`
  };
}
function bossFallShakes(kind, x, y, shipX, shipY) {
  return BOSSES[kind] !== void 0 && Math.hypot(x - shipX, y - shipY) <= BOSS_FALL_SHAKE_RANGE;
}

// src/net/clock.ts
var ServerClock = class _ServerClock {
  offset;
  ticksPerMs;
  constructor(tickRate) {
    this.ticksPerMs = tickRate / 1e3;
  }
  /** How far a stale estimate may fall back per report, in ticks. */
  static DRIFT = 0.05;
  /** Records that the server was at tick when a report arrived at nowMs. */
  observe(tick, nowMs) {
    const sample = tick - nowMs * this.ticksPerMs;
    this.offset = this.offset === void 0 ? sample : Math.max(sample, this.offset - _ServerClock.DRIFT);
  }
  /** The estimated server tick at nowMs, fractional; undefined before any report. */
  tickAt(nowMs) {
    return this.offset === void 0 ? void 0 : this.offset + nowMs * this.ticksPerMs;
  }
};

// src/net/delay.ts
var MIN_DELAY_TICKS = 2;
var MAX_DELAY_TICKS = 5;
var WINDOW = 200;
var PERCENTILE = 0.95;
var DelayEstimator = class {
  late = [];
  next = 0;
  cached = MIN_DELAY_TICKS;
  /** Records how many ticks after the clock's estimate a snapshot arrived. */
  observe(lateTicks) {
    if (this.late.length < WINDOW) {
      this.late.push(lateTicks);
    } else {
      this.late[this.next] = lateTicks;
      this.next = (this.next + 1) % WINDOW;
    }
    const sorted = [...this.late].sort((a, b) => a - b);
    const p = sorted[Math.floor(PERCENTILE * (sorted.length - 1))] ?? 0;
    this.cached = Math.min(MAX_DELAY_TICKS, Math.max(MIN_DELAY_TICKS, p + 1));
  }
  /** The delay to draw at, in ticks. */
  get target() {
    return this.cached;
  }
};

// src/net/timeline.ts
var MAX_SLOWDOWN = 0.1;
var MAX_SPEEDUP = 0.05;
var SNAP_TICKS = 20;
function delayLine(delayTicks, targetTicks) {
  return `delay ${delayTicks.toFixed(1)} / ${targetTicks.toFixed(1)} ticks`;
}
var Timeline = class {
  clock;
  estimator;
  ticksPerMs;
  render;
  lastDelay = 0;
  constructor(tickRate) {
    this.clock = new ServerClock(tickRate);
    this.estimator = new DelayEstimator();
    this.ticksPerMs = tickRate / 1e3;
  }
  /** Records a report of the server's tick (a snapshot, a welcome) that arrived at nowMs. */
  snapshot(tick, nowMs) {
    const expected = this.clock.tickAt(nowMs);
    if (expected !== void 0) {
      this.estimator.observe(Math.max(0, expected - tick));
    }
    this.clock.observe(tick, nowMs);
  }
  /** The estimated server tick at nowMs; undefined before any report. */
  serverTick(nowMs) {
    return this.clock.tickAt(nowMs);
  }
  /** The tick to draw others at, at nowMs; undefined before any report. It never goes back. */
  renderTick(nowMs) {
    const serverTick = this.clock.tickAt(nowMs);
    if (serverTick === void 0) {
      return void 0;
    }
    const goal = serverTick - this.estimator.target;
    const render = this.render;
    if (render === void 0 || goal - render.tick > SNAP_TICKS) {
      this.render = { tick: goal, atMs: nowMs };
    } else {
      const elapsed = Math.max(0, nowMs - render.atMs) * this.ticksPerMs;
      const step = Math.min(elapsed * (1 + MAX_SPEEDUP), Math.max(elapsed * (1 - MAX_SLOWDOWN), goal - render.tick));
      this.render = { tick: render.tick + step, atMs: Math.max(nowMs, render.atMs) };
    }
    this.lastDelay = serverTick - this.render.tick;
    return this.render.tick;
  }
  /** How far behind the server the last frame was drawn, in ticks. */
  get delay() {
    return this.lastDelay;
  }
  /** The delay the render clock is heading for, in ticks. */
  get target() {
    return this.estimator.target;
  }
};

// src/net/events.ts
function secondsLeft(endsTick, tick, tickRate) {
  return Math.max(0, Math.ceil((endsTick - tick) / tickRate));
}
function timeLeft(endsTick, tick, tickRate) {
  const seconds = secondsLeft(endsTick, tick, tickRate);
  return `${String(Math.floor(seconds / 60))}:${String(seconds % 60).padStart(2, "0")}`;
}
function eventLine(event, tick, tickRate) {
  if (event === void 0) {
    return "";
  }
  const left = timeLeft(event.endsTick, tick, tickRate);
  return event.kind === WorldEventKind.ATTACK ? `${event.sector} under attack \xB7 ${left} to save it` : `Ship needs help in ${event.sector} \xB7 ${left}`;
}
function eventStartBanner(event) {
  return event.kind === WorldEventKind.ATTACK ? [`Enemies attack sector ${event.sector}!`, "Stop them, or we lose the sector."] : [`A ship in sector ${event.sector} needs help`, "Reward: a new part, and 1 respawn next to a friend."];
}
function eventEndBanner(event, won) {
  if (event.kind === WorldEventKind.ATTACK) {
    return won ? [`Sector ${event.sector} is safe!`] : [`We lost sector ${event.sector}`];
  }
  return won ? [`The ship in sector ${event.sector} is saved`] : [`We lost the ship in sector ${event.sector}`];
}
function eventArrow(event) {
  return event.kind === WorldEventKind.ATTACK ? { label: `Attack ${event.sector}`, color: EVENT_COLOR } : { label: `Help ${event.sector}`, color: HELP_COLOR };
}
var EventAnnouncer = class {
  /** The event last announced, by kind, sector and end tick. */
  announced;
  joinedBefore = false;
  /** The play left before an event may show. */
  waitMs = 0;
  /** Whether the wait after the join holds the events back. */
  get holding() {
    return this.waitMs > 0;
  }
  /** An event that started, or one whose end moved (ongoing); returns the banner for a new one, which ends the wait. */
  started(event, ongoing) {
    if (ongoing && this.holding) {
      return void 0;
    }
    this.waitMs = 0;
    this.announced = eventKey(event);
    return ongoing ? void 0 : eventStartBanner(event);
  }
  /** The event running as the page joins; returns its start banner unless this page announced it already, or the first join's wait holds it. */
  joined(event) {
    if (!this.joinedBefore) {
      this.joinedBefore = true;
      this.waitMs = JOIN_EVENT_WAIT_MS;
    }
    return this.holding ? void 0 : this.announce(event);
  }
  /**
   * Counts ms of play during the wait; returns the banner of event, the one
   * running, as the wait ends, unless the mission is to defend it, whose own
   * news says it (#606, decision 13).
   */
  step(ms, event, defending = false) {
    if (!this.holding) {
      return void 0;
    }
    this.waitMs -= ms;
    if (this.waitMs > 0) {
      return void 0;
    }
    const banner = this.announce(event);
    return defending ? void 0 : banner;
  }
  /** An event that ended; returns its end banner if this page told of it, and always for a sector lost, which changes the map (#606). */
  ended(event, won) {
    const lost = event.kind === WorldEventKind.ATTACK && !won;
    return this.toldOf(event) || lost ? eventEndBanner(event, won) : void 0;
  }
  /** Counts event as told: the news of a mission to defend it named it (#606). */
  told(event) {
    this.announced = eventKey(event);
  }
  /** The event whose arrow shows: event, unless the wait after the join holds it back and this page has not told of it (#606, decision 8). */
  shown(event) {
    return this.mayShow(event) ? event : void 0;
  }
  /** Whether event's arrow and its last minute show here: once the wait is over, or once this page told of it (#606). */
  mayShow(event) {
    return !this.holding || event !== void 0 && this.toldOf(event);
  }
  /**
   * Whether "The guards are gone" may show for a ship just freed, gone at
   * goneTick: not while the news of its own call for help is held back (#606,
   * decision 8). A freed call ends with its ship, which tells it from a
   * Frigate's ship, whose notice always shows.
   */
  mayTellFreed(event, goneTick) {
    const called = event?.kind === WorldEventKind.DISTRESS && event.endsTick === goneTick;
    return !called || this.mayShow(event);
  }
  /** Whether this page told of event, whose end may have moved since. */
  toldOf(event) {
    return this.announced?.startsWith(`${eventPlace(event)}@`) === true;
  }
  announce(event) {
    if (event === void 0) {
      return void 0;
    }
    const key = eventKey(event);
    if (key === this.announced) {
      return void 0;
    }
    this.announced = key;
    return eventStartBanner(event);
  }
};
function eventKey(event) {
  return `${eventPlace(event)}@${String(event.endsTick)}`;
}
function eventPlace(event) {
  return `${String(event.kind)}:${event.sector}`;
}
var AttackReminder = class {
  /** The attack last checked, by sector and end tick, so a reconnect's copy of it counts as the same. */
  attack;
  armed = false;
  /** Checks the event running at tick; returns the banner the one time it's due. */
  check(event, tick, tickRate) {
    if (event?.kind !== WorldEventKind.ATTACK) {
      return void 0;
    }
    const seconds = secondsLeft(event.endsTick, tick, tickRate);
    const attack = `${event.sector}@${String(event.endsTick)}`;
    if (attack !== this.attack) {
      this.attack = attack;
      this.armed = seconds > ATTACK_REMINDER_SECONDS;
    }
    if (!this.armed || seconds > ATTACK_REMINDER_SECONDS) {
      return void 0;
    }
    this.armed = false;
    return seconds > 0 ? [`1 minute left to save sector ${event.sector}`] : void 0;
  }
};

// src/net/version.ts
function versionAction({ page, server, reloadedFor, hidden }) {
  if (page === "" || server === "" || page === server || reloadedFor === void 0 || reloadedFor === server) {
    return "play";
  }
  return hidden ? "wait" : "reload";
}
var RELOADED_KEY = "voidmarch.reloadedFor";
var NEW_VERSION_BANNER = ["New version. Loading it now\u2026"];
var VersionCheck = class {
  options;
  server = "";
  reloading = false;
  listening;
  constructor(options) {
    this.options = options;
  }
  /** Takes the server's build id from a Welcome. */
  welcome(server) {
    this.server = server;
    if (!this.reloading) {
      this.decide();
    }
  }
  /** Stops waiting for the tab to show. */
  stop() {
    this.unlisten();
  }
  decide() {
    const { build, page } = this.options;
    const action = versionAction({ page: build, server: this.server, reloadedFor: this.reloadedFor(), hidden: page.visibilityState === "hidden" });
    switch (action) {
      case "play":
        this.unlisten();
        return;
      case "wait":
        this.listen(() => {
          this.decide();
        });
        return;
      case "reload":
        this.unlisten();
        this.start();
    }
  }
  start() {
    try {
      this.options.storage().setItem(RELOADED_KEY, this.server);
    } catch {
      return;
    }
    this.reloading = true;
    this.options.announce();
    this.options.after(this.options.noticeMs, () => {
      this.reloadWhenVisible();
    });
  }
  reloadWhenVisible() {
    if (this.options.page.visibilityState !== "hidden") {
      this.unlisten();
      this.options.reload();
      return;
    }
    this.listen(() => {
      this.reloadWhenVisible();
    });
  }
  reloadedFor() {
    try {
      return this.options.storage().getItem(RELOADED_KEY);
    } catch {
      return void 0;
    }
  }
  listen(changed) {
    this.unlisten();
    this.listening = changed;
    this.options.page.addEventListener("visibilitychange", changed);
  }
  unlisten() {
    if (this.listening !== void 0) {
      this.options.page.removeEventListener("visibilitychange", this.listening);
      this.listening = void 0;
    }
  }
};

// src/scenes/audio.ts
import Phaser4 from "./vendor/phaser.js";

// src/mix.ts
var ENGINE_IDLE_VOLUME = 0.12;
var ENGINE_THRUST_VOLUME = 0.32;
var ENGINE_MIN_RATE = 0.85;
var ENGINE_RATE_RANGE = 0.35;
function engineMix(speed, maxSpeed, thrusting) {
  const fraction = maxSpeed > 0 ? Math.min(1, Math.max(0, speed / maxSpeed)) : 0;
  return {
    volume: thrusting ? ENGINE_THRUST_VOLUME : ENGINE_IDLE_VOLUME + (ENGINE_THRUST_VOLUME - ENGINE_IDLE_VOLUME) * fraction * 0.5,
    rate: ENGINE_MIN_RATE + ENGINE_RATE_RANGE * fraction
  };
}
var LoopLevel = class {
  step;
  applied;
  last;
  constructor(step) {
    this.step = step;
  }
  /** The value to set now, or undefined to leave the sound as it is. */
  next(value) {
    const settled = value === this.last;
    this.last = value;
    if (value === this.applied) {
      return void 0;
    }
    if (this.applied !== void 0 && Math.abs(value - this.applied) < this.step && !settled) {
      return void 0;
    }
    this.applied = value;
    return value;
  }
};
function nextVariant(variants, counter) {
  if (variants.length === 0) {
    return void 0;
  }
  return variants[counter % variants.length];
}
function randomVariant(variants, last, random) {
  const others = variants.length > 1 ? variants.filter((v) => v !== last) : variants;
  return others[Math.floor(random() * others.length)];
}
var DETUNE_CENTS = 80;
function shotDetune(random) {
  return (random() * 2 - 1) * DETUNE_CENTS;
}

// src/soundcut.ts
function playCut(manager, key, cut, config) {
  const sound = manager.add(key);
  sound.once("complete", () => {
    sound.destroy();
  });
  sound.addMarker({ ...cut });
  sound.play(cut.name, config);
}

// src/scenes/audio.ts
var SHOT_VOLUME = 0.35;
var REMOTE_SHOT_VOLUME = 0.5;
var ENEMY_SHOT_VOLUME = 0.15;
var ENEMY_SHOT_DETUNE = -300;
var CHARGE_VOLUME = 0.3;
var CHARGE_DETUNE = 300;
var EXPIRE_VOLUME = 0.3;
var UI_VOLUME = 0.3;
var TELEPORT_VOLUME = 0.3;
var CAPTAIN_VOLUME = 0.45;
var RAID_WARNING_VOLUME = 0.5;
var RAID_WARNING_DETUNE = -1200;
var RAID_WARNING_DELAYS = [0, 0.6];
var MUSIC_VOLUME = 0.3;
var MUSIC_FADE_MS = 2e3;
var ShipAudio = class {
  engine;
  engineId;
  engineVolume = new LoopLevel(ENGINE_MIX_STEP);
  engineRate = new LoopLevel(ENGINE_MIX_STEP);
  /** The track playing or fading in, and those fading out. */
  music;
  fading = /* @__PURE__ */ new Set();
  place = "home";
  awaitingUnlock = false;
  /** Whether the next track fades in: after a place change, not at the start or when the music is switched on. */
  fadeInNext = false;
  shots = 0;
  effectsPlayed = 0;
  lastShotVolume = 0;
  lastZap;
  scene;
  settings;
  /** Tells the stutter recorder of each sound played (#481). */
  mark;
  constructor(scene, settings, mark = () => void 0) {
    this.scene = scene;
    this.settings = settings;
    this.mark = mark;
    scene.sound.pauseOnBlur = true;
    this.playMusic();
  }
  /** Which sound backend Phaser picked for this browser. */
  get backend() {
    const sound = this.scene.sound;
    if (sound instanceof Phaser4.Sound.WebAudioSoundManager) {
      return "webaudio";
    }
    return sound instanceof Phaser4.Sound.HTML5AudioSoundManager ? "html5" : "none";
  }
  /** The key of the playing track, or null. */
  get playingMusic() {
    return this.music?.isPlaying === true ? this.music.key : null;
  }
  /** Where the music thinks the ship is. */
  get musicPlace() {
    return this.place;
  }
  /** The playing track's volume, 0 with none. */
  get musicVolume() {
    return this.music?.isPlaying === true ? this.music.volume : 0;
  }
  /** How many one-shot sounds have played, and the volume of the ship's own last shot, 0 before any. */
  get effects() {
    return { played: this.effectsPlayed, lastShotVolume: this.lastShotVolume };
  }
  /** The engine loop's volume as set now, 0 with none. */
  get engineLevel() {
    return this.engine?.volume ?? 0;
  }
  /** How many tracks are still fading out. */
  get fadingMusic() {
    return this.fading.size;
  }
  /** Swaps the engine loop to match the fitted engine. */
  setEngine(id) {
    if (id === this.engineId) {
      return;
    }
    this.engine?.destroy();
    this.engineId = id;
    this.engineVolume = new LoopLevel(ENGINE_MIX_STEP);
    this.engineRate = new LoopLevel(ENGINE_MIX_STEP);
    this.engine = this.scene.sound.add(ENGINE_LOOPS[id], { loop: true, volume: 0 });
    this.engine.play();
  }
  update(ship, events) {
    if (this.engine !== void 0) {
      const mix = engineMix(Math.hypot(ship.vx, ship.vy), ENGINE_STATS[ship.loadout.engine].maxSpeed, ship.thrusting);
      const volume = this.engineVolume.next(mix.volume * this.soundLevel);
      if (volume !== void 0) {
        this.engine.setVolume(volume);
      }
      const rate = this.engineRate.next(mix.rate);
      if (rate !== void 0) {
        this.engine.setRate(rate);
      }
    }
    for (const weapon of events.charges) {
      const key = CHARGE_SOUNDS[weapon];
      if (key !== void 0) {
        this.effect(key, { volume: CHARGE_VOLUME, detune: CHARGE_DETUNE });
      }
    }
    const volleys = /* @__PURE__ */ new Set();
    for (const shot of events.shots) {
      const volley = WEAPON_STATS[shot.weapon].alternate ? `${shot.weapon}-${shot.muzzle}-${volleys.size}` : shot.weapon;
      if (volleys.has(volley)) {
        continue;
      }
      volleys.add(volley);
      const key = nextVariant(SHOT_SOUNDS[shot.weapon], this.shots++);
      if (key !== void 0) {
        this.lastShotVolume = this.effect(key, { volume: SHOT_VOLUME, detune: shotDetune(Math.random) }) ?? this.lastShotVolume;
      }
    }
    for (const expired of events.expired) {
      const key = isWeapon(expired.kind) ? EXPIRE_SOUNDS[expired.kind] : void 0;
      if (key !== void 0) {
        this.effect(key, { volume: EXPIRE_VOLUME, detune: shotDetune(Math.random) });
      }
    }
  }
  /** Another player's shot: the same sound, quieter. */
  remoteShot(weapon) {
    const key = nextVariant(SHOT_SOUNDS[weapon], this.shots++);
    if (key !== void 0) {
      this.effect(key, { volume: SHOT_VOLUME * REMOTE_SHOT_VOLUME, detune: shotDetune(Math.random) });
    }
  }
  /** An enemy's shot: their own laser, soft and a little low. */
  enemyShot() {
    this.effect(ENEMY_SHOT_SOUND, { volume: ENEMY_SHOT_VOLUME, detune: ENEMY_SHOT_DETUNE + shotDetune(Math.random) });
  }
  enemyDestroyed() {
    this.effect(ENEMY_EXPLOSION_SOUND, { volume: EXPIRE_VOLUME, detune: shotDetune(Math.random) });
  }
  /** A derelict teleporting away (#190), or a Dreadnought (#223). */
  teleported() {
    this.effect(TELEPORT_SOUND, { volume: TELEPORT_VOLUME });
  }
  /** A Dreadnought coming to raid (#223): the teleport's sound, an octave down, louder, twice. */
  raidWarned() {
    for (const delay of RAID_WARNING_DELAYS) {
      this.effect(TELEPORT_SOUND, { volume: RAID_WARNING_VOLUME, detune: RAID_WARNING_DETUNE, delay });
    }
  }
  /** A syllable of a captain's babble (#417), cut from its fleet's file. Returns whether it plays. */
  captainSyllable(fleet, { clip: clip2, rate, delay }) {
    const { slot } = VOICES[fleet];
    return this.effect(CAPTAIN_VOICES[fleet], { volume: CAPTAIN_VOLUME, rate, delay }, { name: String(clip2), start: clip2 * slot, duration: slot }) !== void 0;
  }
  /** Stops fleet's babble (#417), for a line that took its place. */
  stopCaptain(fleet) {
    this.scene.sound.removeByKey(CAPTAIN_VOICES[fleet]);
  }
  shieldSwitched() {
    this.effect(SHIELD_SOUND, { volume: UI_VOLUME });
  }
  /** A force field zap (#127), at a volume from 0 to 1: a random one, never the last one again. */
  fieldZap(volume) {
    const key = randomVariant(FIELD_ZAP_SOUNDS, this.lastZap, Math.random);
    this.lastZap = key;
    if (key !== void 0) {
      this.effect(key, { volume });
    }
  }
  partSwitched() {
    this.effect(PART_SWITCH_SOUND, { volume: UI_VOLUME });
  }
  /** Sets the volume of the sound effects and the engine in percent, leaving the music alone; 0 plays none (#437). */
  setSoundVolume(volume) {
    this.settings.sound = volume;
  }
  /** Sets the music's volume in percent, leaving the sound effects alone; 0 stops it (#437). */
  setMusicVolume(volume) {
    if (volume === this.settings.music) {
      return;
    }
    this.settings.music = volume;
    for (const music of this.fading) {
      this.discard(music);
    }
    if (volume <= 0) {
      this.stopMusic();
    } else if (this.music === void 0) {
      this.playMusic();
    } else {
      this.scene.tweens.killTweensOf(this.music);
      this.music.setVolume(this.musicLevel);
    }
  }
  /** Crossfades to the place's music when the ship moves to another place (#187). */
  setMusicPlace(place) {
    if (place === this.place) {
      return;
    }
    this.place = place;
    this.fadeInNext = true;
    if (this.music !== void 0) {
      this.fadeOut(this.music);
      this.music = void 0;
    }
    this.playMusic();
  }
  /** The music's own level, scaled by the Music setting. */
  get musicLevel() {
    return MUSIC_VOLUME * this.settings.music / 100;
  }
  /** The sound effects' and the engine's level, from the Sound setting. */
  get soundLevel() {
    return this.settings.sound / 100;
  }
  playMusic() {
    if (this.settings.music <= 0 || this.music !== void 0) {
      return;
    }
    if (this.scene.sound.locked) {
      if (!this.awaitingUnlock) {
        this.awaitingUnlock = true;
        this.scene.sound.once(Phaser4.Sound.Events.UNLOCKED, () => {
          this.awaitingUnlock = false;
          this.playMusic();
        });
      }
      return;
    }
    const key = MUSIC[this.place];
    const fading = [...this.fading].find((sound) => sound.key === key);
    if (fading !== void 0) {
      this.fading.delete(fading);
      this.music = fading;
      this.fadeInNext = false;
      this.fadeTo(fading, this.musicLevel);
      return;
    }
    if (!this.scene.cache.audio.exists(key)) {
      return;
    }
    const music = this.scene.sound.add(key, { volume: this.fadeInNext ? 0 : this.musicLevel, loop: true });
    this.music = music;
    music.play();
    if (this.fadeInNext) {
      this.fadeInNext = false;
      this.fadeTo(music, this.musicLevel);
    }
  }
  /**
   * Plays a one-shot sound, unless the sound is paused (the window has no
   * focus, or the browser hasn't unlocked audio yet): a sound started then
   * would wait, and play with all the others when the sound resumes (#322).
   * Its volume is scaled by the Sound setting, and at off it doesn't play.
   * With cut it plays only that part of the file. Returns the volume it
   * played at, or undefined when it didn't play.
   */
  effect(key, config, cut) {
    const sound = this.scene.sound;
    if (this.settings.sound <= 0 || sound instanceof Phaser4.Sound.WebAudioSoundManager && sound.context.state !== "running") {
      return void 0;
    }
    const volume = (config.volume ?? 1) * this.soundLevel;
    if (cut === void 0) {
      sound.play(key, { ...config, volume });
    } else {
      playCut(sound, key, cut, { ...config, volume });
    }
    this.effectsPlayed++;
    this.mark(`sound ${key}`);
    return volume;
  }
  fadeOut(music) {
    this.fading.add(music);
    this.fadeTo(music, 0, () => {
      this.discard(music);
    });
  }
  fadeTo(music, volume, done) {
    this.scene.tweens.killTweensOf(music);
    this.scene.tweens.add({ targets: music, volume, duration: MUSIC_FADE_MS, onComplete: () => done?.() });
  }
  /** Drops a track that has faded out or been switched off. */
  discard(music) {
    this.scene.tweens.killTweensOf(music);
    this.fading.delete(music);
    music.destroy();
  }
  stopMusic() {
    for (const music of this.fading) {
      this.discard(music);
    }
    if (this.music !== void 0) {
      this.discard(this.music);
      this.music = void 0;
    }
  }
};

// src/scenes/bossbar.ts
import "./vendor/phaser.js";
var NAME_COLOR = "#ff9a8a";
var TEXT_COLOR = "#d8f8ff";
var HEALTH_FILL = 16734794;
var SHIELD_FILL = 9427199;
var TRACK = 328458;
var TRACK_ALPHA = 0.8;
var WIDTH_SHARE = 0.3;
var TOP_PX = 8;
var FONT_PX2 = 12;
var NOTE_FONT_PX = 11;
var HEALTH_PX = 10;
var SHIELD_PX = 3;
var GAP_PX2 = 2;
var BossBarView = class {
  name;
  note;
  text;
  bars;
  shown;
  width = 0;
  scale = 1;
  constructor(scene, hide) {
    const style = { fontFamily: UI_FONT, fontSize: `${String(FONT_PX2)}px` };
    this.name = scene.add.text(0, 0, "", { ...style, fontFamily: HEADING_FONT, color: NAME_COLOR }).setOrigin(0.5, 0).setShadow(1, 1, "#000000", 0);
    this.text = scene.add.text(0, 0, "", { ...style, color: TEXT_COLOR }).setOrigin(0.5, 0).setShadow(1, 1, "#000000", 0);
    this.note = scene.add.text(0, 0, "", { ...style, color: TEXT_COLOR }).setOrigin(0.5, 0).setShadow(1, 1, "#000000", 0);
    this.bars = scene.add.graphics();
    for (const object of [this.name, this.note, this.text, this.bars]) {
      hide(object);
    }
    this.show(void 0);
  }
  /** The bar as shown, for the E2E tests. */
  get current() {
    return this.shown;
  }
  /** Lays the bar out for a screen width in device pixels at dpr. */
  resize(width, dpr) {
    this.width = Math.round(width * WIDTH_SHARE);
    this.scale = dpr;
    const x = width / 2;
    this.name.setFontSize(FONT_PX2 * dpr).setPosition(x, TOP_PX * dpr);
    this.note.setFontSize(NOTE_FONT_PX * dpr).setPosition(x, this.name.y + this.name.height);
    this.text.setFontSize(FONT_PX2 * dpr);
    this.placeBars();
    this.draw();
  }
  /** Puts the bars and the health under the name, and under the note if there is one. */
  placeBars() {
    const note = this.note.text === "" ? 0 : this.note.height + GAP_PX2 * this.scale;
    this.bars.setPosition(Math.round(this.name.x - this.width / 2), this.name.y + this.name.height + note + GAP_PX2 * this.scale);
    this.text.setPosition(this.name.x, this.bars.y + (HEALTH_PX + SHIELD_PX + 2 * GAP_PX2) * this.scale);
  }
  /** Shows bar, or hides it when undefined. */
  show(bar) {
    const same = bar?.name === this.shown?.name && bar?.note === this.shown?.note && bar?.health === this.shown?.health && bar?.shield === this.shown?.shield && bar?.text === this.shown?.text;
    this.shown = bar;
    for (const object of [this.name, this.note, this.text, this.bars]) {
      object.setVisible(bar !== void 0);
    }
    if (bar === void 0 || same) {
      return;
    }
    this.name.setText(bar.name);
    this.note.setText(bar.note);
    this.text.setText(bar.text);
    this.placeBars();
    this.draw();
  }
  draw() {
    const bar = this.shown;
    this.bars.clear();
    if (bar === void 0) {
      return;
    }
    const s = this.scale;
    const health = HEALTH_PX * s;
    const shieldY = health + GAP_PX2 * s;
    const shield = SHIELD_PX * s;
    this.bars.fillStyle(TRACK, TRACK_ALPHA).fillRect(0, 0, this.width, health).fillRect(0, shieldY, this.width, shield).fillStyle(HEALTH_FILL, 1).fillRect(0, 0, Math.round(this.width * bar.health), health).fillStyle(SHIELD_FILL, 1).fillRect(0, shieldY, Math.round(this.width * bar.shield), shield);
  }
};

// src/scenes/fieldglow.ts
import Phaser6 from "./vendor/phaser.js";
var DOT_KEY = "field-dot";
var FieldGlow = class {
  scene;
  layer;
  below;
  dots = [];
  used = 0;
  shown = 0;
  /** The dots go into layer, just under below. */
  constructor(scene, layer, below) {
    this.scene = scene;
    this.layer = layer;
    this.below = below;
    if (!scene.textures.exists(DOT_KEY)) {
      const { size, data } = fieldDotImage();
      const canvas = document.createElement("canvas");
      canvas.width = size;
      canvas.height = size;
      canvas.getContext("2d")?.putImageData(new ImageData(new Uint8ClampedArray(data), size, size), 0, 0);
      scene.textures.addCanvas(DOT_KEY, canvas)?.setFilter(Phaser6.Textures.FilterMode.LINEAR);
    }
  }
  /** Starts a frame's dots. */
  begin() {
    this.used = 0;
  }
  /** Adds a dot at (x, y): its glow's radius times scale, in color, each of its two disks at alpha. */
  add(x, y, scale, color, alpha) {
    let dot = this.dots[this.used];
    if (dot === void 0) {
      dot = new Phaser6.GameObjects.Image(this.scene, 0, 0, DOT_KEY).setBlendMode(Phaser6.BlendModes.ADD);
      this.layer.addAt(dot, this.layer.getIndex(this.below));
      this.dots.push(dot);
    }
    dot.setPosition(x, y).setScale(scale / FIELD_DOT_TEXELS).setTint(color).setAlpha(alpha * 2).setVisible(true);
    this.used++;
  }
  /** How many dots the last frame drew. */
  get drawn() {
    return this.shown;
  }
  /** Hides the dots this frame didn't use. */
  end() {
    for (let i = this.used; i < this.shown; i++) {
      this.dots[i]?.setVisible(false);
    }
    this.shown = this.used;
  }
};

// src/net/connection.ts
import { create as create2 } from "./vendor/protobuf.js";

// src/net/mapping.ts
import { create } from "./vendor/protobuf.js";
var WEAPONS2 = {
  autoCannon: Weapon.AUTO_CANNON,
  rockets: Weapon.ROCKETS,
  bigSpaceGun: Weapon.BIG_SPACE_GUN,
  zapper: Weapon.ZAPPER
};
var ENGINES2 = {
  base: Engine.BASE,
  bigPulse: Engine.BIG_PULSE,
  burst: Engine.BURST,
  supercharged: Engine.SUPERCHARGED
};
var SHIELDS2 = {
  front: Shield.FRONT,
  frontAndSide: Shield.FRONT_AND_SIDE,
  round: Shield.ROUND,
  invincibility: Shield.INVINCIBILITY
};
function reverse(map) {
  return new Map(Object.entries(map).map(([k, v]) => [v, k]));
}
var WEAPON_IDS = reverse(WEAPONS2);
var ENGINE_IDS = reverse(ENGINES2);
var SHIELD_IDS = reverse(SHIELDS2);
var toWeapon = (id) => WEAPONS2[id];
var fromEnemyKind = (kind) => {
  switch (kind) {
    case EnemyKind.FIGHTER:
      return "fighter";
    case EnemyKind.FRIGATE:
      return "frigate";
    case EnemyKind.DREADNOUGHT:
      return "dreadnought";
    case EnemyKind.BOMBER:
      return "bomber";
    case EnemyKind.TORPEDO:
      return "torpedo";
    case EnemyKind.SUPPORT:
      return "support";
    case EnemyKind.BATTLECRUISER:
      return "battlecruiser";
    default:
      return "scout";
  }
};
var fromPlayerStats = (p) => ({
  playerId: p.playerId,
  name: p.name,
  kills: p.kills,
  shots: p.shots,
  hits: p.hits,
  deaths: p.deaths,
  rescues: p.rescues,
  sectors: p.sectors
});
var fromSeasonWon = (won) => ({
  season: won.season.toString(),
  seconds: Number(won.seconds),
  sectors: won.sectors,
  players: won.players.map(fromPlayerStats)
});
var fromEnemyFaction = (faction) => {
  switch (faction) {
    case EnemyFaction.NAIRAN:
      return "nairan";
    case EnemyFaction.NAUTOLAN:
      return "nautolan";
    default:
      return "klaed";
  }
};
var fromWeapon = (w) => WEAPON_IDS.get(w) ?? DEFAULT_LOADOUT.weapon;
function fromPart(part) {
  switch (part?.kind.case) {
    case "weapon":
      return WEAPON_IDS.get(part.kind.value);
    case "engine":
      return ENGINE_IDS.get(part.kind.value);
    case "shield":
      return SHIELD_IDS.get(part.kind.value);
    default:
      return void 0;
  }
}
function fromUnlocks(unlocks) {
  const out = /* @__PURE__ */ new Map();
  for (const u of unlocks) {
    const part = fromPart(u.part);
    if (part !== void 0) {
      out.set(part, tierOf(u.tier));
    }
  }
  return out;
}
function toShipState(ship) {
  return create(ShipStateSchema, {
    x: ship.x,
    y: ship.y,
    vx: ship.vx,
    vy: ship.vy,
    angle: ship.angle,
    thrusting: ship.thrusting,
    loadout: {
      weapon: WEAPONS2[ship.loadout.weapon],
      engine: ENGINES2[ship.loadout.engine],
      shield: SHIELDS2[ship.loadout.shield],
      weaponTier: ship.loadout.weaponTier,
      engineTier: ship.loadout.engineTier,
      shieldTier: ship.loadout.shieldTier
    },
    damage: ship.damage,
    shield: ship.shield,
    revive: ship.revive
  });
}
function fromLoadout(loadout) {
  return {
    weapon: fromWeapon(loadout?.weapon ?? Weapon.UNSPECIFIED),
    engine: ENGINE_IDS.get(loadout?.engine ?? Engine.UNSPECIFIED) ?? DEFAULT_LOADOUT.engine,
    shield: SHIELD_IDS.get(loadout?.shield ?? Shield.UNSPECIFIED) ?? DEFAULT_LOADOUT.shield,
    weaponTier: tierOf(loadout?.weaponTier),
    engineTier: tierOf(loadout?.engineTier),
    shieldTier: tierOf(loadout?.shieldTier)
  };
}
var tierOf = (tier) => Math.min(tier ?? 0, MAX_TIER);
var fromPixels = (units2) => units2 / WIRE_UNITS_PER_PIXEL;
var fromAngle = (units2) => units2 * 2 * Math.PI / WIRE_UNITS_PER_TURN;
function fromSeat(seat, loadout) {
  return {
    x: fromPixels(seat.x),
    y: fromPixels(seat.y),
    vx: fromPixels(seat.vx),
    vy: fromPixels(seat.vy),
    angle: fromAngle(seat.angle),
    thrusting: seat.thrusting,
    loadout: fromLoadout(loadout),
    damage: Math.min(seat.damage, DAMAGE_STATES.length - 1),
    shield: seat.shield,
    revive: seat.revive
  };
}

// src/net/snapshots.ts
var SnapshotReader = class {
  seats = /* @__PURE__ */ new Map();
  enemies = /* @__PURE__ */ new Map();
  /** Forgets everything, for a new connection: the server starts over too. */
  reset() {
    this.seats.clear();
    this.enemies.clear();
  }
  /** The next snapshot, leaving out a seat or an enemy whose info never came. */
  read(snapshot) {
    const players = [];
    for (const seat of snapshot.seats) {
      if (seat.info !== void 0) {
        this.seats.set(seat.seat, seat.info);
      }
      const info = this.seats.get(seat.seat);
      if (info === void 0) {
        continue;
      }
      players.push({
        playerId: info.playerId,
        name: info.name,
        color: info.color,
        squadron: info.squadron,
        ship: fromSeat(seat, info.loadout)
      });
    }
    const enemies = [];
    const known = /* @__PURE__ */ new Map();
    for (const status of snapshot.enemyStatuses) {
      const info = status.info ?? this.enemies.get(status.enemyId);
      if (info === void 0) {
        continue;
      }
      known.set(status.enemyId, info);
      enemies.push({
        enemyId: status.enemyId,
        kind: info.kind,
        faction: info.faction,
        x: fromPixels(status.x),
        y: fromPixels(status.y),
        angle: fromAngle(status.angle),
        vx: fromPixels(status.vx),
        vy: fromPixels(status.vy),
        hp: status.hp,
        maxHp: info.maxHp,
        shield: status.shield,
        repairing: status.repairing,
        leavesAt: status.leavesAt,
        captain: info.captain
      });
    }
    this.enemies = known;
    return { tick: snapshot.tick, players, enemies, derelicts: snapshot.derelicts };
  }
};

// src/net/connection.ts
var CLOSE_UNKNOWN_TOKEN = 4001;
var CLOSE_REPLACED = 4002;
var CLOSE_TRY_AGAIN_LATER = 1013;
var BACKOFF_MS = [1e3, 2e3, 4e3, 8e3];
var MAX_BACKOFF_MS = 1e4;
var FULL_RETRY_MS = 1e4;
var OPEN = 1;
var browserTimers = {
  setTimeout: (fn, ms) => window.setTimeout(fn, ms),
  clearTimeout: (handle) => {
    window.clearTimeout(handle);
  }
};
var Connection = class {
  options;
  makeSocket;
  timers;
  early;
  socket;
  retry;
  attempts = 0;
  stopped = false;
  welcomed = false;
  stateIntervalMs = 50;
  lastStateAt = Number.NEGATIVE_INFINITY;
  snapshots = new SnapshotReader();
  constructor(options) {
    this.options = options;
    this.makeSocket = options.socket ?? ((url) => new WebSocket(url));
    this.timers = options.timers ?? browserTimers;
    this.early = options.early;
  }
  /** Whether the server has welcomed this connection and it is still open. */
  get connected() {
    return this.welcomed;
  }
  start() {
    this.stopped = false;
    this.open();
  }
  stop() {
    this.stopped = true;
    this.takeEarly()?.close(1e3);
    this.timers.clearTimeout(this.retry);
    this.socket?.close(1e3);
    this.socket = void 0;
    this.welcomed = false;
  }
  /** Sends the ship's state past the throttle, for a change the server must not miss, such as a fitted part (#110). */
  sendStateNow(ship) {
    if (this.welcomed) {
      this.send(create2(ClientMessageSchema, { kind: { case: "state", value: toShipState(ship) } }));
    }
  }
  /** Sends the ship's state at the server's tick rate. */
  sendState(ship, nowMs) {
    if (!this.welcomed || nowMs - this.lastStateAt < this.stateIntervalMs) {
      return;
    }
    this.lastStateAt += this.stateIntervalMs;
    if (nowMs - this.lastStateAt >= this.stateIntervalMs) {
      this.lastStateAt = nowMs;
    }
    this.send(create2(ClientMessageSchema, { kind: { case: "state", value: toShipState(ship) } }));
  }
  /** Joins the named squadron, or starts a new one when name is empty. */
  sendChooseSquadron(name) {
    if (this.welcomed) {
      this.send(create2(ClientMessageSchema, { kind: { case: "chooseSquadron", value: { name } } }));
    }
  }
  /** Says our ship, down, respawned beside a squadmate, which uses a respawn charge (#433). */
  sendRespawnBeside() {
    if (this.welcomed) {
      this.send(create2(ClientMessageSchema, { kind: { case: "respawnBeside", value: {} } }));
    }
  }
  /** Sends a shot under its projectile-pool id, which a hit later reports. */
  sendShot(shot) {
    if (!this.welcomed) {
      return;
    }
    this.send(
      create2(ClientMessageSchema, {
        kind: {
          case: "shot",
          value: {
            id: shot.id,
            weapon: toWeapon(shot.weapon),
            muzzle: shot.muzzle,
            x: shot.x,
            y: shot.y,
            angle: shot.angle
          }
        }
      })
    );
  }
  /** Reports that one of our shots hit an enemy; the server trusts it. */
  /** Reports a hit on an enemy: by a shot, a shard of its burst, or a ram (shot 0); goesOn when a piercing shot carries on (#72). */
  sendHit(enemyId, shotId, damage, shard = 0, goesOn = false) {
    if (this.welcomed) {
      this.send(create2(ClientMessageSchema, { kind: { case: "hit", value: { enemyId, shotId, damage, shard, goesOn } } }));
    }
  }
  /** Sends the squadron to a sector (#101); the server keeps it only if it's uncleared. */
  sendPickMission(sector) {
    if (this.welcomed) {
      this.send(create2(ClientMessageSchema, { kind: { case: "pickMission", value: { sector } } }));
    }
  }
  /** Starts an attack on a cleared sector at once, lasting seconds or the usual time for 0; a development server only (#102, #411). */
  sendDevStartAttack(sector, seconds = 0) {
    if (this.welcomed) {
      this.send(create2(ClientMessageSchema, { kind: { case: "devStartAttack", value: { sector, seconds } } }));
    }
  }
  /** Sends a Dreadnought raiding the sector the ship is in at once; a development server only (#223). */
  sendDevStartRaid() {
    if (this.welcomed) {
      this.send(create2(ClientMessageSchema, { kind: { case: "devStartRaid", value: {} } }));
    }
  }
  /** Raises the fitted weapon a tier; a development server only (#413). */
  sendDevRaiseWeapon() {
    if (this.welcomed) {
      this.send(create2(ClientMessageSchema, { kind: { case: "devRaiseWeapon", value: {} } }));
    }
  }
  /** Asks for the season's result as if it were won now; a development server only (#156). */
  sendDevSeasonWon() {
    if (this.welcomed) {
      this.send(create2(ClientMessageSchema, { kind: { case: "devSeasonWon", value: {} } }));
    }
  }
  /** Says our ship flew over a pickup; the server decides who gets it. */
  sendCollect(id) {
    if (this.welcomed) {
      this.send(create2(ClientMessageSchema, { kind: { case: "collect", value: { id } } }));
    }
  }
  /** The early socket, once, while it is still connecting or open; one that closed is replaced at once, with no wait (#560). */
  takeEarly() {
    const early = this.early?.();
    this.early = void 0;
    return early !== void 0 && early.readyState <= OPEN ? early : void 0;
  }
  open() {
    const socket = this.takeEarly() ?? this.makeSocket(this.options.url);
    socket.binaryType = "arraybuffer";
    const hello = () => {
      this.send(create2(ClientMessageSchema, { kind: { case: "hello", value: { token: this.options.token } } }), socket);
    };
    if (socket.readyState === OPEN) {
      hello();
    } else {
      socket.onopen = hello;
    }
    socket.onmessage = (event) => {
      this.receive(event.data);
    };
    socket.onclose = (event) => {
      this.closed(socket, event.code);
    };
    this.socket = socket;
  }
  receive(data) {
    this.options.received?.();
    this.dispatch(decodeServer(data));
  }
  /** Hands a message to its event; a batch's messages in the order the server made them (#242). */
  dispatch(message) {
    const events = this.options.events;
    switch (message.kind.case) {
      case "batch":
        for (const inner of message.kind.value.messages) {
          this.dispatch(inner);
        }
        break;
      case "welcome":
        this.welcomed = true;
        this.attempts = 0;
        this.snapshots.reset();
        if (message.kind.value.tickRate > 0) {
          this.stateIntervalMs = 1e3 / message.kind.value.tickRate;
        }
        events.welcome(message.kind.value);
        break;
      case "snapshot":
        events.snapshot(this.snapshots.read(message.kind.value));
        break;
      case "shot":
        events.shot(message.kind.value);
        break;
      case "left":
        events.left(message.kind.value.playerId);
        break;
      case "full":
        events.full();
        break;
      case "enemyFired":
        events.enemyFired(message.kind.value);
        break;
      case "enemyDestroyed":
        events.enemyDestroyed(message.kind.value);
        break;
      case "shotEnded":
        events.shotEnded(message.kind.value);
        break;
      case "squadrons":
        events.squadrons(message.kind.value);
        break;
      case "squadronJoined":
        events.squadronJoined(message.kind.value);
        break;
      case "squadronRefused":
        events.squadronRefused(message.kind.value.reason);
        break;
      case "pickupDropped":
        events.pickupDropped(message.kind.value);
        break;
      case "pickupTaken":
        events.pickupTaken(message.kind.value);
        break;
      case "derelictRescued":
        events.derelictRescued(message.kind.value);
        break;
      case "sectorCleared":
        events.sectorCleared(message.kind.value);
        break;
      case "eventStarted":
        events.eventStarted(message.kind.value);
        break;
      case "eventEnded":
        events.eventEnded(message.kind.value);
        break;
      case "frontier":
        events.frontier(message.kind.value);
        break;
      case "bossFell":
        events.bossFell(message.kind.value);
        break;
      case "seasonWon":
        events.seasonWon(message.kind.value);
        break;
      case "standings":
        events.standings(message.kind.value);
        break;
      case "raidWarned":
        events.raidWarned(message.kind.value);
        break;
      case "raidEnded":
        events.raidEnded(message.kind.value);
        break;
      case "respawnCharges":
        events.respawnCharges(message.kind.value.charges);
        break;
      case "captainSpoke":
        events.captainSpoke(message.kind.value);
        break;
      default:
    }
  }
  closed(socket, code) {
    if (socket !== this.socket) {
      return;
    }
    this.socket = void 0;
    this.welcomed = false;
    if (this.stopped) {
      return;
    }
    this.options.events.disconnected();
    if (code === CLOSE_UNKNOWN_TOKEN) {
      this.options.events.unknownToken();
      return;
    }
    if (code === CLOSE_REPLACED) {
      this.options.events.replaced();
      return;
    }
    const delay = code === CLOSE_TRY_AGAIN_LATER ? FULL_RETRY_MS : BACKOFF_MS[this.attempts] ?? MAX_BACKOFF_MS;
    this.attempts++;
    this.retry = this.timers.setTimeout(() => {
      this.open();
    }, delay);
  }
  send(message, socket = this.socket) {
    if (socket?.readyState !== OPEN) {
      return;
    }
    const data = encodeClient(message, this.options.format);
    socket.send(typeof data === "string" ? data : data);
  }
};

// src/net/interpolation.ts
var MAX_SAMPLES = 32;
var MAX_EXTRAPOLATION_TICKS = 3;
var BLEND_TICKS = 2;
var MAX_BLEND_PX = 150;
function repeats(a, b) {
  return (a.vx !== 0 || a.vy !== 0) && a.x === b.x && a.y === b.y && a.vx === b.vx && a.vy === b.vy && a.angle === b.angle;
}
var StateBuffer = class {
  samples = [];
  ticksPerSecond;
  /** The tick drawn last and where sampling put it then, to see a newer snapshot move it. */
  drawn;
  /** What is left of a correction, set at a tick and fading from there. */
  offset;
  constructor(tickRate) {
    this.ticksPerSecond = tickRate;
  }
  /**
   * Adds the state at tick. A moving one where the newest left it is a stale
   * repeat (the hub had nothing newer), skipped so the step is bridged.
   */
  push(tick, state) {
    const last = this.samples.at(-1);
    if (last !== void 0 && (tick <= last.tick || repeats(last.state, state))) {
      return;
    }
    this.samples.push({ tick, state });
    if (this.samples.length > MAX_SAMPLES) {
      this.samples.shift();
    }
  }
  /** How many ticks past its newest snapshot it is at tick while it moves: flown on, then held (#481). 0 when still. */
  beyond(tick) {
    const last = this.samples.at(-1);
    if (last === void 0 || last.state.vx === 0 && last.state.vy === 0) {
      return 0;
    }
    return Math.max(0, tick - last.tick);
  }
  get empty() {
    return this.samples.length === 0;
  }
  /** The state at a (fractional) tick, or undefined with no samples. */
  sample(tick) {
    const first = this.samples[0];
    const last = this.samples.at(-1);
    if (first === void 0 || last === void 0) {
      return void 0;
    }
    if (tick <= first.tick) {
      return first.state;
    }
    if (tick >= last.tick) {
      const seconds = Math.min(tick - last.tick, MAX_EXTRAPOLATION_TICKS) / this.ticksPerSecond;
      if (seconds === 0 || last.state.vx === 0 && last.state.vy === 0) {
        return last.state;
      }
      return { ...last.state, x: last.state.x + last.state.vx * seconds, y: last.state.y + last.state.vy * seconds };
    }
    let i = this.samples.length - 1;
    while (i > 0 && (this.samples[i - 1]?.tick ?? 0) > tick) {
      i--;
    }
    const a = this.samples[i - 1];
    const b = this.samples[i];
    if (a === void 0 || b === void 0) {
      return last.state;
    }
    const t = (tick - a.tick) / (b.tick - a.tick);
    return {
      ...a.state,
      x: a.state.x + (b.state.x - a.state.x) * t,
      y: a.state.y + (b.state.y - a.state.y) * t,
      angle: wrapAngle(a.state.angle + wrapAngle(b.state.angle - a.state.angle) * t)
    };
  }
  /**
   * The state to draw this frame at renderTick. Where a newer snapshot moved
   * the tick drawn last, the difference fades out instead of showing as a jump.
   */
  draw(renderTick) {
    const pose = this.sample(renderTick);
    if (pose === void 0) {
      return void 0;
    }
    const drawn = this.drawn;
    const then = drawn === void 0 ? void 0 : this.sample(drawn.tick);
    if (drawn !== void 0 && then !== void 0 && (then.x !== drawn.x || then.y !== drawn.y)) {
      const left = this.offsetAt(drawn.tick);
      const x = left.x + drawn.x - then.x;
      const y = left.y + drawn.y - then.y;
      this.offset = Math.hypot(x, y) > MAX_BLEND_PX ? void 0 : { tick: drawn.tick, x, y };
    }
    this.drawn = { tick: renderTick, x: pose.x, y: pose.y };
    const offset = this.offsetAt(renderTick);
    return offset.x === 0 && offset.y === 0 ? pose : { ...pose, x: pose.x + offset.x, y: pose.y + offset.y };
  }
  offsetAt(tick) {
    const offset = this.offset;
    const share = offset === void 0 ? 0 : Math.min(1, 1 - (tick - offset.tick) / BLEND_TICKS);
    if (offset === void 0 || share <= 0) {
      return { x: 0, y: 0 };
    }
    return { x: offset.x * share, y: offset.y * share };
  }
};

// src/net/kills.ts
var SeasonKills = class {
  base = 0;
  since = /* @__PURE__ */ new Set();
  /** Your kills as the gauge shows them. */
  get count() {
    return this.base + this.since.size;
  }
  /** Starts again from your row in a Standings; a player with nothing done yet has none. */
  standings(players, playerId) {
    this.base = players.find((p) => playerId !== void 0 && p.playerId === playerId)?.kills ?? 0;
    this.since.clear();
  }
  /** Counts an enemy destroyed, when the message comes in, if you shot it down. */
  destroyed(enemyId, byPlayerId, playerId) {
    if (playerId !== void 0 && byPlayerId === playerId) {
      this.since.add(enemyId);
    }
  }
};

// src/net/label.ts
function relabel(shown, next) {
  if (shown.name === next.name && shown.color === next.color && shown.squadron === next.squadron) {
    return false;
  }
  shown.name = next.name;
  shown.color = next.color;
  shown.squadron = next.squadron;
  return true;
}

// src/net/remoteshots.ts
var TimedQueue = class {
  pending = [];
  tickRate;
  constructor(tickRate) {
    this.tickRate = tickRate;
  }
  add(tick, item) {
    this.pending.push({ tick, item });
  }
  /** Drops what matches before it is due. */
  remove(match) {
    this.pending = this.pending.filter((p) => !match(p.item));
  }
  /** Removes and returns what is at or before renderTick, with its age. */
  due(renderTick) {
    const due = [];
    this.pending = this.pending.filter((p) => {
      if (p.tick > renderTick) {
        return true;
      }
      due.push({ item: p.item, ageSeconds: (renderTick - p.tick) / this.tickRate });
      return false;
    });
    return due;
  }
};

// src/scenes/enemyview.ts
import Phaser10 from "./vendor/phaser.js";

// src/scenes/shipview.ts
import Phaser8 from "./vendor/phaser.js";

// src/scenes/labels.ts
import "./vendor/phaser.js";
var LABEL_FONT_SIZE = "8px";
var LABEL_SHADOW = { offsetX: 1, offsetY: 1, color: "#000000", blur: 0, fill: true };
var labelMetrics;
function labelStyle(color, resolution) {
  const style = { fontFamily: UI_FONT, fontSize: LABEL_FONT_SIZE, color, resolution, shadow: LABEL_SHADOW };
  if (labelMetrics !== void 0) {
    style.metrics = labelMetrics;
  }
  return style;
}
function measureLabelFont(scene) {
  const text2 = scene.make.text({ style: labelStyle("#ffffff", 1) }, false);
  labelMetrics = text2.getTextMetrics();
  text2.destroy();
}
function addLabel(scene, x, y, words, color, resolution) {
  return scene.add.text(x, y, words, labelStyle(color, resolution)).setOrigin(0.5, 0);
}

// src/scenes/shipview.ts
var SPRITE_FACING = Math.PI / 2;
var HIT_FLASH_MS = 70;
var LABEL_OFFSET = 26;
var LABEL_LINE = 9;
var DOWN_OFFSET = 18;
var DOWN_UNDER_NAME = 36;
var DOWN_COLOR = "#ffd27a";
var REVIVE_FILL = 16765562;
var REVIVE_BAR_WIDTH = 32;
var REVIVE_BAR_HEIGHT = 3;
var REVIVE_BAR_BELOW = 11;
var REVIVE_TRACK = 328458;
var REVIVE_TRACK_ALPHA = 0.85;
var ShipView = class {
  root;
  scene;
  weapon;
  engine;
  flame;
  hull;
  shield;
  label;
  /** The weapon under the name, in its tier's color (#77). */
  partLabel;
  downLabel;
  reviveBar;
  /** The revive progress the bar shows, from 0 to 1. */
  revive = 0;
  layer;
  loadout;
  thrusting = false;
  /** The state last drawn, so a drop flashes; undefined until the first. */
  damage;
  charges;
  constructor(scene, layer, x, y) {
    this.scene = scene;
    this.layer = layer;
    this.engine = scene.add.image(0, 0, keys.engine("base"));
    this.flame = scene.add.sprite(0, 0, keys.flameIdle("base"));
    this.hull = scene.add.image(0, 0, keys.hull("fullHealth"));
    this.weapon = scene.add.sprite(0, 0, keys.weapon("autoCannon"), 0);
    this.shield = scene.add.sprite(0, 0, keys.shield("front"));
    this.root = scene.add.container(x, y, [this.engine, this.flame, this.hull, this.weapon, this.shield]);
    layer.add(this.root);
  }
  /** Shows a name under the ship in the player's color (0xRRGGBB). */
  setLabel(scene, layer, name, color, resolution) {
    this.label?.destroy();
    this.label = addLabel(scene, this.root.x, this.root.y + LABEL_OFFSET, name, `#${color.toString(16).padStart(6, "0")}`, resolution);
    layer.add(this.label);
  }
  /** Shows a second line under the name, such as the weapon in its tier's color (#77, decision 11). */
  setLabelPart(text2, color, resolution) {
    if (this.label === void 0 || this.partLabel?.text === text2 && this.partLabel.style.color === color) {
      return;
    }
    this.partLabel?.destroy();
    this.partLabel = addLabel(this.scene, this.root.x, this.root.y + LABEL_OFFSET + LABEL_LINE, text2, color, resolution);
    this.layer.add(this.partLabel);
  }
  /** The weapon line under the name, for the E2E tests. */
  get labelPart() {
    return this.partLabel?.text;
  }
  /** Fits the parts; unchanged parts keep their animation running. */
  setLoadout(loadout) {
    const old = this.loadout;
    if (old?.engine !== loadout.engine) {
      this.engine.setTexture(keys.engine(loadout.engine));
      this.flame.play(this.thrusting ? keys.flamePowering(loadout.engine) : keys.flameIdle(loadout.engine));
    }
    if (old?.weapon !== loadout.weapon) {
      this.weapon.setTexture(keys.weapon(loadout.weapon), 0);
    }
    if (old?.shield !== loadout.shield) {
      this.shield.play(keys.shield(loadout.shield));
    }
    this.loadout = { ...loadout };
    for (const part of [this.weapon, this.engine, this.shield]) {
      this.restoreTint(part);
    }
  }
  /** A part's own tint: its tier's (#77, decision 12). */
  restoreTint(part) {
    part.setTintMode(Phaser8.TintModes.MULTIPLY);
    const l = this.loadout;
    const tier = l === void 0 ? 0 : part === this.weapon ? l.weaponTier : part === this.engine ? l.engineTier : part === this.shield ? l.shieldTier : 0;
    const color = tierColor(tier);
    if (color === void 0) {
      part.clearTint();
    } else {
      part.setTint(color);
    }
  }
  /** Draws the hull for the hits taken; a new hit flashes it. */
  setDamage(damage) {
    if (damage === this.damage) {
      return;
    }
    this.hull.setTexture(keys.hull(damageState(damage)));
    if (this.damage !== void 0 && damage > this.damage) {
      this.flash(this.hull);
    }
    this.damage = damage;
  }
  /** Draws the shield while it holds a whole charge; a lost charge flashes it. */
  setShield(charges) {
    const whole = Math.floor(charges);
    if (whole === this.charges) {
      return;
    }
    const lost = this.charges !== void 0 && whole < this.charges;
    this.charges = whole;
    if (lost) {
      this.flash(this.shield);
    } else {
      this.shield.setVisible(whole > 0);
    }
  }
  setThrusting(thrusting) {
    this.thrusting = thrusting;
    const engine = this.loadout?.engine ?? "base";
    this.flame.play(thrusting ? keys.flamePowering(engine) : keys.flameIdle(engine), true);
  }
  /** Places the ship facing angle (0 is +x). */
  place(x, y, angle) {
    this.root.setPosition(x, y).setRotation(angle + SPRITE_FACING);
    this.label?.setPosition(x, y + LABEL_OFFSET);
    this.partLabel?.setPosition(x, y + LABEL_OFFSET + LABEL_LINE);
    const down = y + (this.label === void 0 ? DOWN_OFFSET : DOWN_UNDER_NAME + (this.partLabel === void 0 ? 0 : LABEL_LINE));
    this.downLabel?.setPosition(x, down);
    this.reviveBar?.setPosition(x - REVIVE_BAR_WIDTH / 2, down + REVIVE_BAR_BELOW);
  }
  /**
   * Shows DOWN under a downed ship (#47), and under it a bar of its revive
   * progress once it has some (#66); gone when it's up.
   */
  setDown(down, revive, resolution) {
    if (!down) {
      this.downLabel?.destroy();
      this.downLabel = void 0;
      this.reviveBar?.destroy();
      this.reviveBar = void 0;
      this.revive = 0;
      return;
    }
    if (this.downLabel === void 0) {
      this.downLabel = addLabel(this.scene, 0, 0, "DOWN", DOWN_COLOR, resolution);
      this.reviveBar = this.scene.add.graphics();
      this.layer.add([this.downLabel, this.reviveBar]);
      this.place(this.root.x, this.root.y, this.root.rotation - SPRITE_FACING);
    }
    const fill2 = Math.round(Math.min(Math.max(revive, 0), 1) * REVIVE_BAR_WIDTH) / REVIVE_BAR_WIDTH;
    if (fill2 !== this.revive) {
      this.revive = fill2;
      this.drawReviveBar();
    }
  }
  drawReviveBar() {
    const bar = this.reviveBar?.clear();
    if (bar !== void 0 && this.revive > 0) {
      drawReviveBar(bar, this.revive);
    }
  }
  /** Whether DOWN is shown, and its text, for the E2E tests. */
  get downText() {
    return this.downLabel?.text;
  }
  /** The revive bar's fill while it's shown, for the E2E tests. */
  get reviveShown() {
    return this.downLabel === void 0 || this.revive <= 0 ? void 0 : this.revive;
  }
  /** Whether the shield is drawn, for the E2E tests. */
  get shieldShown() {
    return this.shield.visible;
  }
  /** A short white flash of a part; the shield then shows only while charged. */
  flash(part) {
    part.setVisible(true).setTint(16777215).setTintMode(Phaser8.TintModes.FILL);
    this.scene.time.delayedCall(HIT_FLASH_MS, () => {
      this.restoreTint(part);
      if (part === this.shield) {
        part.setVisible((this.charges ?? 0) > 0);
      }
    });
  }
  destroy() {
    this.root.destroy();
    this.label?.destroy();
    this.partLabel?.destroy();
    this.downLabel?.destroy();
    this.reviveBar?.destroy();
  }
};
function drawReviveBar(bar, fill2) {
  bar.fillStyle(REVIVE_TRACK, REVIVE_TRACK_ALPHA).fillRect(-1, -1, REVIVE_BAR_WIDTH + 2, REVIVE_BAR_HEIGHT + 2).fillStyle(REVIVE_FILL, 1).fillRect(0, 0, REVIVE_BAR_WIDTH * fill2, REVIVE_BAR_HEIGHT);
}

// src/scenes/teleportview.ts
import Phaser9 from "./vendor/phaser.js";

// src/sim/teleport.ts
var TELEPORT_DURATION_S = TELEPORT_CLOSE_S + TELEPORT_HOLD_S + TELEPORT_SHRINK_S + TELEPORT_FLASH_S;
var clamp01 = (x) => Math.min(Math.max(x, 0), 1);
function teleportFrame(elapsed) {
  const t = Math.max(elapsed, 0);
  const shrinking = TELEPORT_CLOSE_S + TELEPORT_HOLD_S;
  const shrunk = shrinking + TELEPORT_SHRINK_S;
  if (t >= TELEPORT_DURATION_S) {
    return { shieldScale: 0, shieldAlpha: 0, hullScale: 0, white: true, flashRadius: 0, flashAlpha: 0, done: true };
  }
  if (t < shrinking) {
    const eased = 1 - (1 - clamp01(t / TELEPORT_CLOSE_S)) ** 2;
    return {
      shieldScale: TELEPORT_SHIELD_START_SCALE + (1 - TELEPORT_SHIELD_START_SCALE) * eased,
      shieldAlpha: eased,
      hullScale: 1,
      white: false,
      flashRadius: 0,
      flashAlpha: 0,
      done: false
    };
  }
  if (t < shrunk) {
    const shrink = clamp01((t - shrinking) / TELEPORT_SHRINK_S);
    return {
      shieldScale: 1 - shrink,
      shieldAlpha: 1,
      hullScale: 1 - shrink,
      white: true,
      flashRadius: TELEPORT_FLASH_RADIUS * shrink,
      flashAlpha: shrink,
      done: false
    };
  }
  const collapse = clamp01((t - shrunk) / TELEPORT_FLASH_S);
  return { shieldScale: 0, shieldAlpha: 0, hullScale: 0, white: true, flashRadius: TELEPORT_FLASH_RADIUS * (1 - collapse), flashAlpha: 1, done: false };
}

// src/scenes/teleportview.ts
var FLASH_CORE = 0.5;
var TeleportEffect = class {
  start;
  size;
  shield;
  flash;
  constructor(scene, layer, x, y, rotation, now2, size) {
    this.start = now2;
    this.size = size;
    this.shield = scene.add.sprite(x, y, keys.shield("invincibility")).setRotation(rotation).setTint(TELEPORT_COLOR).setTintMode(Phaser9.TintModes.FILL).setBlendMode(Phaser9.BlendModes.ADD);
    this.shield.play(keys.shield("invincibility"));
    this.flash = scene.add.graphics().setPosition(x, y).setBlendMode(Phaser9.BlendModes.ADD);
    layer.add([this.shield, this.flash]);
  }
  /** Draws the shield and flash at now, in seconds, and returns the frame, for the hull to follow. */
  step(now2) {
    const f = teleportFrame(now2 - this.start);
    if (f.white) {
      this.shield.setTint(TELEPORT_WHITE);
    }
    this.shield.setScale(f.shieldScale * this.size).setAlpha(f.shieldAlpha).setVisible(f.shieldScale > 0 && f.shieldAlpha > 0);
    this.flash.clear();
    if (f.flashRadius > 0) {
      const radius = f.flashRadius * this.size;
      this.flash.fillStyle(TELEPORT_COLOR, f.flashAlpha).fillCircle(0, 0, radius);
      this.flash.fillStyle(TELEPORT_WHITE, f.flashAlpha).fillCircle(0, 0, radius * FLASH_CORE);
    }
    return f;
  }
  destroy() {
    this.shield.destroy();
    this.flash.destroy();
  }
};

// src/scenes/enemyview.ts
var FLASH_MS = 70;
var EnemyView = class {
  kind;
  faction;
  root;
  base;
  /** The weapons, for the kinds whose pack draws them; a Bomber has none (#137), nor a Support Ship (#184). */
  weapon;
  /** The shield bubble, for the kinds that have one (#89). */
  shield;
  scene;
  parent;
  teleporting;
  constructor(scene, parent, kind, faction) {
    this.scene = scene;
    this.parent = parent;
    this.kind = kind;
    this.faction = faction;
    const engine = scene.add.sprite(0, 0, keys.enemyEngine(faction, kind)).play(keys.enemyEngine(faction, kind));
    this.base = scene.add.image(0, 0, keys.enemyBase(faction, kind));
    const parts = [engine, this.base];
    if (scene.textures.exists(keys.enemyWeapons(faction, kind))) {
      const weapon = scene.add.sprite(0, 0, keys.enemyWeapons(faction, kind), 0);
      weapon.on(Phaser10.Animations.Events.ANIMATION_COMPLETE, () => {
        weapon.setFrame(0);
      });
      this.weapon = weapon;
      parts.push(weapon);
    }
    if (scene.textures.exists(keys.enemyShield(faction, kind))) {
      this.shield = scene.add.sprite(0, 0, keys.enemyShield(faction, kind)).play(keys.enemyShield(faction, kind)).setVisible(false);
      parts.push(this.shield);
    }
    this.root = scene.add.container(0, 0, parts);
    parent.add(this.root);
  }
  get x() {
    return this.root.x;
  }
  get y() {
    return this.root.y;
  }
  place(x, y, angle) {
    this.root.setPosition(x, y).setRotation(angle + SPRITE_FACING);
  }
  /** Shows the shield bubble while the shield holds a charge. */
  setShield(up) {
    this.shield?.setVisible(up);
  }
  /** The texture its hull is drawn with, for the E2E tests. */
  get texture() {
    return this.base.texture.key;
  }
  /** Whether the shield bubble shows, for the E2E tests. */
  get shieldShown() {
    return this.shield?.visible ?? false;
  }
  /** The telegraph before a volley leaves in ms: the weapon animation, or without weapons a blue glow for that long. */
  warn(ms) {
    if (this.weapon !== void 0) {
      this.weapon.play(keys.enemyWeapons(this.faction, this.kind));
      return;
    }
    this.base.setTint(BOMBER_WARN_TINT).setTintMode(Phaser10.TintModes.ADD);
    this.scene.time.delayedCall(ms, () => {
      this.base.clearTint().setTintMode(Phaser10.TintModes.MULTIPLY);
    });
  }
  /** A short white flash where a shot landed. */
  flash() {
    this.base.setTint(16777215).setTintMode(Phaser10.TintModes.FILL);
    this.scene.time.delayedCall(FLASH_MS, () => {
      this.base.clearTint().setTintMode(Phaser10.TintModes.MULTIPLY);
    });
  }
  /** Starts teleporting out at now, in seconds (#223): the derelict's teleport (#190), size times as big. */
  teleport(now2, size) {
    if (this.teleporting !== void 0) {
      return;
    }
    this.setShield(false);
    this.teleporting = new TeleportEffect(this.scene, this.parent, this.root.x, this.root.y, this.root.rotation, now2, size);
    this.step(now2);
  }
  /** Draws its teleport at now, in seconds; true once it's over, false while it runs or before it starts. */
  step(now2) {
    const f = this.teleporting?.step(now2);
    if (f === void 0) {
      return false;
    }
    if (f.white) {
      this.base.setTint(TELEPORT_WHITE).setTintMode(Phaser10.TintModes.FILL);
    }
    this.root.setScale(f.hullScale).setVisible(f.hullScale > 0);
    return f.done;
  }
  /** Goes, after the pack's destruction animation in place of the ship when it explodes. */
  destroy(explode = false) {
    this.teleporting?.destroy();
    this.teleporting = void 0;
    if (!explode) {
      this.root.destroy();
      return;
    }
    const boom = this.scene.add.sprite(this.root.x, this.root.y, keys.enemyDestruction(this.faction, this.kind)).setRotation(this.root.rotation);
    this.root.parentContainer.add(boom);
    this.root.destroy();
    boom.once(Phaser10.Animations.Events.ANIMATION_COMPLETE, () => {
      boom.destroy();
    });
    boom.play(keys.enemyDestruction(this.faction, this.kind));
  }
};

// src/scenes/derelictview.ts
import Phaser11 from "./vendor/phaser.js";
var DERELICT_TINT = 9080729;
var DERELICT_HELD_TINT = 4869724;
var DerelictView = class {
  scene;
  layer;
  hull;
  label;
  bar;
  fill = -1;
  teleporting;
  constructor(scene, layer, x, y, angle, label, resolution) {
    this.scene = scene;
    this.layer = layer;
    this.hull = scene.add.image(x, y, keys.hull("veryDamaged")).setRotation(angle + SPRITE_FACING).setTint(DERELICT_TINT).setTintMode(Phaser11.TintModes.MULTIPLY);
    this.label = addLabel(scene, x, y, label, DOWN_COLOR, resolution);
    this.bar = scene.add.graphics();
    this.place(x, y);
    layer.add([this.hull, this.label, this.bar]);
  }
  /** Where the hull is drawn. */
  get x() {
    return this.hull.x;
  }
  get y() {
    return this.hull.y;
  }
  /** Moves it to (x, y), with its label and bar: a held one goes where its Frigate tows it (#121). */
  place(x, y) {
    this.hull.setPosition(x, y);
    this.label.setPosition(x, y + DOWN_OFFSET);
    this.bar.setPosition(x - REVIVE_BAR_WIDTH / 2, y + DOWN_OFFSET + REVIVE_BAR_BELOW);
  }
  /** Shows the label, whether it's held, and the rescue's progress (0 to 1); the bar shows once there is some. */
  update(label, held2, rescue) {
    this.hull.setTint(held2 ? DERELICT_HELD_TINT : DERELICT_TINT);
    if (this.label.text !== label) {
      this.label.setText(label);
    }
    const fill2 = Math.round(Math.min(Math.max(rescue, 0), 1) * REVIVE_BAR_WIDTH) / REVIVE_BAR_WIDTH;
    if (fill2 === this.fill) {
      return;
    }
    this.fill = fill2;
    this.bar.clear();
    if (fill2 > 0) {
      drawReviveBar(this.bar, fill2);
    }
  }
  /** Starts teleporting away at now, in seconds: the label and bar go, and the Invincibility Shield closes in (#190). */
  teleport(now2) {
    if (this.teleporting !== void 0) {
      return;
    }
    this.label.setVisible(false);
    this.bar.setVisible(false);
    this.teleporting = new TeleportEffect(this.scene, this.layer, this.hull.x, this.hull.y, this.hull.rotation, now2, 1);
    this.step(now2);
  }
  /** Draws the teleport at now, in seconds; true once it's over, false while it runs or before it starts. */
  step(now2) {
    const f = this.teleporting?.step(now2);
    if (f === void 0) {
      return false;
    }
    if (f.white) {
      this.hull.setTint(TELEPORT_WHITE).setTintMode(Phaser11.TintModes.FILL);
    }
    this.hull.setScale(f.hullScale).setVisible(f.hullScale > 0);
    return f.done;
  }
  destroy() {
    this.hull.destroy();
    this.label.destroy();
    this.bar.destroy();
    this.teleporting?.destroy();
    this.teleporting = void 0;
  }
};

// src/net/derelict.ts
function derelictLabel(goneTick, tick, tickRate) {
  const seconds = Math.max(0, Math.ceil((goneTick - tick) / tickRate));
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `SHIP NEEDS HELP ${String(m)}:${String(s).padStart(2, "0")}`;
}
function heldLabel(holders2) {
  if (holders2 <= 0) {
    return "SHIP NEEDS HELP \xB7 GUARDED";
  }
  return `SHIP NEEDS HELP \xB7 ${String(holders2)} ${holders2 === 1 ? "GUARD" : "GUARDS"}`;
}
function guardsGone(wasHeld, held2) {
  return wasHeld === true && !held2;
}
function savedBeside(ship, downed, saved) {
  return saved !== void 0 && !downed && Math.hypot(saved.x - ship.x, saved.y - ship.y) <= REVIVE_RADIUS;
}
function holders(x, y, enemies) {
  return enemies.filter((e) => Math.hypot(e.x - x, e.y - y) < DERELICT_HOLD_RADIUS).length;
}
function rescueNotice(name, charges) {
  const rescued = `${name} rescued a ship`;
  return charges === void 0 ? rescued : `${rescued} \xB7 respawn charge ${String(charges)} of ${String(MAX_RESPAWN_CHARGES)}`;
}

// src/net/frontier.ts
var ringOpenedBy = (faction) => RING_FACTIONS.lastIndexOf(faction) + 1;
function bossFellBanner(kind, faction, part) {
  const ring2 = ringOpenedBy(faction);
  const lines = kind === "dreadnought" ? [`The ${FACTION_NAMES[faction]} Dreadnought is destroyed`, ring2 > GRID_RINGS ? "The season is won." : `Ring ${String(ring2)} is open.`] : [`The ${FACTION_NAMES[faction]} Battlecruiser is destroyed`];
  if (part !== void 0) {
    lines.push(`Reward: ${part}`);
  }
  return lines;
}
function ringNames(first, last) {
  if (first === last) {
    return `Ring ${String(last)} has`;
  }
  const rings = Array.from({ length: last - first + 1 }, (_, i) => String(first + i));
  return `Rings ${rings.slice(0, -1).join(", ")} and ${rings.at(-1) ?? ""} have`;
}
function ringsClosedBanner(before, after) {
  if (before < 2 || after >= before) {
    return void 0;
  }
  return [
    `${ringNames(after + 1, before)} closed`,
    `Ring ${String(after)} has fewer than 4 cleared sectors now. Clear them again to bring a new Dreadnought.`
  ];
}
function raidBanner(faction, sector) {
  return [`The ${FACTION_NAMES[faction]} Dreadnought is coming`, `It attacks sector ${sector}.`];
}
var RaidAnnouncer = class {
  /** The raid last warned about, by faction, sector and arrival tick. */
  warnedOf;
  /** A raid's warning; returns its banner unless this page showed it already. */
  warned(faction, sector, tick) {
    const raid = `${faction}:${sector}@${String(tick)}`;
    if (raid === this.warnedOf) {
      return void 0;
    }
    this.warnedOf = raid;
    return raidBanner(faction, sector);
  }
};
function raidEndedBanner(faction, drivenOff, part) {
  const name = `${FACTION_NAMES[faction]} Dreadnought`;
  if (!drivenOff) {
    return [`The ${name} flew away`];
  }
  const lines = [`We drove the ${name} away`, "Its damage stays."];
  if (part !== void 0) {
    lines.push(`Reward: ${part}`);
  }
  return lines;
}

// src/net/repair.ts
function repairLines(enemies) {
  const lines = [];
  for (const e of enemies.values()) {
    const target = e.repairing === 0 ? void 0 : enemies.get(e.repairing)?.drawn;
    if (e.drawn !== void 0 && target !== void 0) {
      lines.push({ fromX: e.drawn.x, fromY: e.drawn.y, toX: target.x, toY: target.y });
    }
  }
  return lines;
}

// src/net/noticelog.ts
var NOTICES_KEPT = 50;
function logNotice(log, text2) {
  log.said++;
  log.recent.push(text2);
  if (log.recent.length > NOTICES_KEPT) {
    log.recent.shift();
  }
}

// src/sim/duration.ts
function duration(seconds) {
  if (seconds % 60 !== 0) {
    return `${String(seconds)} seconds`;
  }
  const minutes = seconds / 60;
  return minutes === 1 ? "1 minute" : `${String(minutes)} minutes`;
}

// src/net/dropped.ts
function droppedBy(d) {
  return d.ownerId === "" ? void 0 : { owner: d.ownerId, name: d.ownerName, color: d.ownerColor, squadron: d.ownerSquadron, tier: d.tier };
}
function canTake(p, save) {
  return p.dropped === void 0 || save(p.dropped);
}
function gainOwn(unlocks, part, tier) {
  const isNew = !unlocks.has(part);
  unlocks.set(part, tier);
  return isNew;
}
function dropOwn(unlocks, part, tier) {
  unlocks.set(part, tier - 1);
}
function canSave(d, me, squadron, ownerSquadron) {
  const theirs = ownerSquadron === void 0 || ownerSquadron === "" ? d.squadron : ownerSquadron;
  return d.owner === me || squadron !== "" && theirs === squadron;
}
function forgetGoneSquadrons(parts, listed) {
  let changed = false;
  for (const d of parts) {
    if (d.squadron !== "" && !listed.includes(d.squadron)) {
      d.squadron = "";
      changed = true;
    }
  }
  return changed;
}
function reportAgain(reported, isDropped) {
  return [...reported].filter(isDropped);
}
function droppedNotice(part, tier, seconds) {
  return `You dropped your ${partLabel(part, tier)}. Get it back within ${duration(seconds)}`;
}
function savedNotice(part, tier, me, collector, owner) {
  const who = collector.id === me ? "You" : collector.name;
  let whose = `${owner.name}'s`;
  if (owner.id === me) {
    whose = "your";
  } else if (owner.id === collector.id) {
    whose = "their";
  }
  return `${who} got ${whose} ${partLabel(part, tier)} back`;
}
function lostNotice(part, tier) {
  const name = TIER_NAMES[tier] ?? "";
  return `Your ${PART_NAMES[part]} is now ${name === "" ? "plain" : name}`;
}
function pulse(ms, periodMs) {
  return (1 - Math.cos(2 * Math.PI * ms / periodMs)) / 2;
}
function towardWhite(color, share) {
  const channel = (shift) => {
    const c = color >> shift & 255;
    return Math.round(c + (255 - c) * share) << shift;
  };
  return channel(16) | channel(8) | channel(0);
}

// src/scenes/netplay.ts
var ENEMIES_GONE_KEPT = 20;
var now = () => performance.now();
var playerLabel = (name, squadron) => squadron === "" ? name : `${name} \xB7 ${squadron}`;
var NetPlay = class {
  status = "connecting";
  /** How many times the server welcomed this page: one per connection. */
  welcomes = 0;
  playerId;
  options;
  connection;
  remotes = /* @__PURE__ */ new Map();
  enemies = /* @__PURE__ */ new Map();
  /** The Support Ships' repair lines (#184), redrawn every frame. */
  repairGraphics;
  derelicts = /* @__PURE__ */ new Map();
  /** Derelicts gone from the snapshots, teleporting away (#190). */
  departing = /* @__PURE__ */ new Set();
  /** Derelicts seen to start teleporting away (#190). */
  teleports = 0;
  /** Raiding Dreadnoughts that left (#223), teleporting out once gone from the snapshots, and those doing it. */
  raidersLeaving = /* @__PURE__ */ new Set();
  departingRaiders = /* @__PURE__ */ new Set();
  /** Derelicts this player rescued (#52). */
  rescues = 0;
  /** The respawns beside a squadmate this player has left, as the server last said (#433). */
  respawnCharges = 0;
  /** The ships saved with this player's ship next to them, and the respawns beside a squadmate, for the hints (#606). */
  shipsSaved = 0;
  /** The respawn charges this page earned, each by saving a ship, for the hints (#606). */
  chargesEarned = 0;
  respawnsBeside = 0;
  /** Whether the last count the server sent was a charge earned, which the rescue's notice names. */
  chargeEarned = false;
  /** Every notice said, for the E2E specs. */
  notices = { said: 0, recent: [] };
  /** The world event running, as the server last said (#102). */
  worldEvent;
  attackReminder = new AttackReminder();
  eventAnnouncer = new EventAnnouncer();
  raidAnnouncer = new RaidAnnouncer();
  /** The last sector cleared and the part it gave this player, for the E2E tests (#101). */
  lastClear;
  /** Announcements waiting for the middle of the screen, oldest first (#101). */
  banners = [];
  /** The cleared sectors, by name (#99). */
  clearedSectors = /* @__PURE__ */ new Set();
  /** The game map's name ("frontier"), for the full map's title (#100). */
  mapName = "";
  /** Which sectors are open (#123), and a count that moves on every change, for redrawing. */
  frontier = ALL_OPEN;
  frontierVersion = 0;
  /** The season's result once it's won (#156), and whether the victory screen should open for it. */
  seasonResult;
  /** The season so far (#167): everyone's stats, when the season started, and a count that moves on every change. */
  standings = [];
  seasonStarted = 0;
  standingsVersion = 0;
  kills = new SeasonKills();
  victoryPending = false;
  enemyVolleys = new TimedQueue(20);
  enemyWarnings = new TimedQueue(20);
  destructions = new TimedQueue(20);
  shotEnds = new TimedQueue(20);
  /** Dropped parts, shown with the explosion of the enemy that dropped them (#232). */
  pickupDrops = new TimedQueue(20);
  /** The parts ships dropped as they went down, from the moment the server says so until they are gone (#413). */
  dropped = /* @__PURE__ */ new Map();
  latestSnapshot = 0;
  tickRate = 20;
  /** The last enemies that left the page, oldest first (#231). */
  gone = [];
  /** Enemies this player shot down, and enemy bullets that hit this ship. */
  enemiesDestroyed = 0;
  lastEnemyDestroyed;
  hitsTaken = 0;
  /** Rams the local ship made or took. */
  rams = 0;
  bumpKeys = /* @__PURE__ */ new Map();
  /** The squadrons as the server last listed them, and the player's own, "" before choosing. */
  squadrons;
  squadron = "";
  /** A move to another squadron asked for and not yet answered (#45). */
  moving;
  notice;
  /** The parts this player owns, at their tiers (#77); the server's word. */
  unlocks = defaultUnlocks();
  /** Parts this player came to own, a new part each, until the scene takes them for their callouts (#410). */
  newParts = [];
  /** Parts this player took by flying over them (#410). */
  partsCollected = 0;
  /** Shots and rams the hull took while the shield had a whole charge, from a side it doesn't cover (#410). */
  hullHitsPastShield = 0;
  /** The player's name, for their own notices. */
  name = "";
  /** Whether the server is for development, where 1/2/3 fit any part (#78). */
  development = false;
  /** Pickups this ship reported flying over, until it leaves them; a regrade forgets the dropped parts, to report them again (#413). */
  collecting = /* @__PURE__ */ new Set();
  timeline = new Timeline(20);
  shots = new TimedQueue(20);
  spawned = false;
  constructor(options) {
    this.options = options;
    this.repairGraphics = options.scene.add.graphics();
    options.ships.addAt(this.repairGraphics, 0);
    this.connection = new Connection({
      url: options.url,
      token: options.token,
      format: options.format,
      early: options.early,
      received: () => {
        options.stutters.mark("messages");
      },
      events: {
        welcome: (welcome) => {
          this.welcome(welcome);
        },
        snapshot: (snapshot) => {
          this.snapshot(snapshot);
        },
        shot: (remote) => {
          const shot = remote.shot;
          const shooter = this.remotes.get(remote.playerId);
          if (shot === void 0 || shooter === void 0) {
            return;
          }
          shooter.shotsSeen++;
          this.shots.add(remote.tick, {
            from: remote.playerId,
            id: shot.id,
            shot: { weapon: fromWeapon(shot.weapon), muzzle: shot.muzzle, x: shot.x, y: shot.y, angle: shot.angle }
          });
        },
        left: (playerId) => {
          this.keepDroppedSquadron(playerId);
          this.remove(playerId);
        },
        full: () => {
          this.status = "full";
        },
        unknownToken: () => {
          options.onUnknownToken();
        },
        replaced: () => {
          this.status = "elsewhere";
          options.squadronScreen.hide();
          options.onReplaced();
        },
        disconnected: () => {
          if (this.status !== "full") {
            this.status = "offline";
          }
          for (const id of [...this.remotes.keys()]) {
            this.remove(id);
          }
          for (const [id, enemy] of this.enemies) {
            enemy.view.destroy(false);
            this.enemies.delete(id);
          }
          this.syncDerelicts([], 0);
          this.resetTimeline(this.tickRate);
          options.pickups.clear();
          this.collecting.clear();
          options.sim.projectiles.clear("remote");
          options.sim.projectiles.clear("enemy");
        },
        enemyFired: (fired) => {
          this.enemyFired(fired);
        },
        enemyDestroyed: (destroyed) => {
          this.kills.destroyed(destroyed.enemyId, destroyed.byPlayerId, this.playerId);
          const enemy = this.enemies.get(destroyed.enemyId);
          if (enemy !== void 0) {
            enemy.destroyedAt = destroyed.tick;
          }
          this.destructions.add(destroyed.tick, destroyed);
        },
        shotEnded: (ended) => {
          this.shotEnds.add(ended.tick, { owner: ended.playerId, shotId: ended.shotId, shard: ended.shard });
        },
        squadrons: (list) => {
          this.squadrons = list;
          this.forgetGoneSquadrons(list);
          if (options.squadronScreen.open) {
            options.squadronScreen.update(list);
          }
        },
        squadronJoined: (joined) => {
          this.squadronJoined(joined);
        },
        squadronRefused: (reason) => {
          this.moving = void 0;
          options.squadronScreen.showError(reason);
        },
        pickupDropped: (dropped) => {
          const pickup = fromPickup(dropped);
          if (pickup !== void 0) {
            this.pickupDrops.add(dropped.tick, pickup);
            this.droppedPart(pickup);
          }
        },
        sectorCleared: (cleared) => {
          this.sectorCleared(cleared);
        },
        eventStarted: (started) => {
          this.worldEvent = started.event;
          const banner = started.event === void 0 ? void 0 : this.eventAnnouncer.started(started.event, started.ongoing);
          if (banner !== void 0) {
            this.banners.push(banner);
          }
        },
        frontier: (frontier) => {
          this.setFrontier(frontier);
        },
        bossFell: (fell) => {
          this.bossFell(fromEnemyKind(fell.kind), fromEnemyFaction(fell.faction), fell.gains);
        },
        seasonWon: (won) => {
          this.seasonWon(won, true);
        },
        standings: (standings) => {
          this.setStandings(standings);
        },
        raidWarned: (warned) => {
          const banner = this.raidAnnouncer.warned(fromEnemyFaction(warned.faction), warned.sector, warned.tick);
          if (banner !== void 0) {
            this.banners.push(banner);
            this.options.audio.raidWarned();
          }
        },
        raidEnded: (ended) => {
          this.raidEnded(ended);
        },
        respawnCharges: (charges) => {
          this.chargeEarned = charges > this.respawnCharges;
          if (this.chargeEarned) {
            this.chargesEarned++;
          }
          this.respawnCharges = charges;
        },
        eventEnded: (ended) => {
          this.worldEvent = void 0;
          const event = ended.event;
          if (event === void 0) {
            return;
          }
          if (event.kind === WorldEventKind.ATTACK && !ended.won) {
            this.clearedSectors.delete(event.sector);
          }
          const banner = this.eventAnnouncer.ended(event, ended.won);
          if (banner !== void 0) {
            this.banners.push(banner);
          }
        },
        captainSpoke: (spoke) => {
          options.onCaptain(spoke);
        },
        derelictRescued: (rescued) => {
          const name = rescued.playerId === this.playerId ? this.name : this.remotes.get(rescued.playerId)?.name ?? "a squadmate";
          this.say(rescueNotice(name, this.chargeEarned ? this.respawnCharges : void 0));
          this.chargeEarned = false;
          if (savedBeside(this.options.sim.ship, this.options.sim.downed, this.derelicts.get(rescued.derelictId)?.state)) {
            this.shipsSaved++;
          }
          if (rescued.playerId === this.playerId) {
            this.rescues++;
          }
        },
        pickupTaken: (taken) => {
          this.pickupTaken(taken);
        }
      }
    });
  }
  start() {
    this.connection.start();
  }
  /** Takes the game back from the tab that took over, which then waits in turn. */
  playHere() {
    if (this.status !== "elsewhere") {
      return;
    }
    this.status = "connecting";
    this.connection.start();
  }
  stop() {
    this.connection.stop();
    for (const view of this.departing) {
      view.destroy();
    }
    this.departing.clear();
    for (const view of this.departingRaiders) {
      view.destroy();
    }
    this.departingRaiders.clear();
    this.raidersLeaving.clear();
  }
  /** How many other ships and enemies this client has, for the debug report (#481). */
  get counts() {
    return { others: this.remotes.size, enemies: this.enemies.size };
  }
  /** Other players, for the HUD and the E2E tests. */
  get others() {
    return [...this.remotes.entries()].map(([id, r]) => ({
      id,
      name: r.name,
      color: r.color,
      x: r.view.root.x,
      y: r.view.root.y,
      shotsSeen: r.shotsSeen
    }));
  }
  /** The other players' hull and shield as last drawn, in the order this client met them, for their cards (#526). */
  get vitals() {
    return [...this.remotes.entries()].flatMap(([id, r]) => {
      const ship = r.drawn;
      return ship === void 0 ? [] : [
        {
          id,
          name: r.name,
          color: r.color,
          squadron: r.squadron,
          damage: ship.damage,
          shield: ship.shield,
          strength: SHIELD_STATS[ship.loadout.shield].strength,
          revive: ship.revive
        }
      ];
    });
  }
  /** How far in the past the others were last drawn, in ticks (#232). */
  get delayTicks() {
    return this.timeline.delay;
  }
  /** The delay the timeline heads for, from how late snapshots arrive (#232). */
  get targetDelayTicks() {
    return this.timeline.target;
  }
  /** The latest notice for the HUD, while it lasts. */
  get noticeText() {
    return noticeAt(this.notice, now());
  }
  /** The player's squadron as the server last listed it. */
  get squadronInfo() {
    return this.squadrons?.squadrons.find((s) => s.name === this.squadron);
  }
  /** The HUD's line for the world event running, counting down (#102). */
  eventLine(nowMs) {
    const tick = this.timeline.serverTick(nowMs);
    return tick === void 0 ? "" : eventLine(this.worldEvent, tick, this.tickRate);
  }
  /** The sector under attack (#102), undefined while none is. */
  get attackSector() {
    return this.worldEvent?.kind === WorldEventKind.ATTACK ? this.worldEvent.sector : void 0;
  }
  /** Whether the squadron's mission is to defend the sector under attack (#409). */
  get defending() {
    return this.attackSector !== void 0 && this.attackSector === this.mission;
  }
  /**
   * The world event whose arrow shows: none while the wait after the join
   * holds it back (#606, decision 8), unless this page told of it, as the
   * news of a mission to defend it does; it stays if the mission changes.
   */
  get shownEvent() {
    return this.eventAnnouncer.shown(this.worldEvent);
  }
  /**
   * Counts ms of play toward the end of the wait after the join, and then
   * queues the news of the event running, unless the mission's own news
   * says it already (#606, decision 13). Call it only while the game shows.
   */
  play(ms) {
    const banner = this.eventAnnouncer.step(ms, this.worldEvent, this.defending);
    if (banner !== void 0) {
      this.banners.push(banner);
    }
  }
  /**
   * The news of mission, the squadron's new one. A mission to defend the
   * attack running tells of it, so its arrow shows, and its end and its last
   * minute are news, even during the wait after the join (#606, decision 13).
   */
  missionNews(mission) {
    const defend = mission === this.attackSector;
    if (defend && this.worldEvent !== void 0) {
      this.eventAnnouncer.told(this.worldEvent);
    }
    return missionBanner(mission, defend);
  }
  /** The player's squadron's mission (#101), undefined without one. */
  get mission() {
    const mission = this.squadronInfo?.mission;
    return mission === void 0 || mission === "" ? void 0 : mission;
  }
  /** Takes the parts the fall gave this player, and announces it (#125). */
  bossFell(kind, faction, gains) {
    this.banners.push(bossFellBanner(kind, faction, this.takeGains(gains)));
  }
  /** Announces a raid's end, takes the parts it gave this player, and lets its Dreadnought teleport out (#223). */
  raidEnded(ended) {
    if (ended.enemyId === 0) {
      return;
    }
    this.raidersLeaving.add(ended.enemyId);
    const reward = this.takeGains(ended.gains);
    this.banners.push(raidEndedBanner(fromEnemyFaction(ended.faction), ended.drivenOff, reward));
  }
  /** Takes this player's part among gains, if any, and returns its label. */
  takeGains(gains) {
    let reward;
    for (const gain of gains) {
      const part = fromPart(gain.unlock?.part);
      if (gain.playerId === this.playerId && part !== void 0) {
        const tier = tierOf(gain.unlock?.tier);
        this.gain(part, tier);
        reward = partLabel(part, tier);
      }
    }
    if (reward !== void 0) {
      this.regradePickups();
      this.refit();
    }
    return reward;
  }
  /** Takes the server's frontier, and hands it to the sim so the ship stays out of closed sectors (#123). */
  setFrontier(message) {
    const closed = ringsClosedBanner(this.frontier.openRings, message.openRings);
    if (closed !== void 0) {
      this.banners.push(closed);
    }
    this.frontier = { openRings: message.openRings, opened: new Set(message.opened) };
    this.frontierVersion++;
    this.options.sim.setFrontier(message.openRings, message.opened);
  }
  /** What the maps show (#100), with the local ship at you. */
  mapState(you) {
    return {
      cleared: this.clearedSectors,
      frontier: this.frontier,
      frigates: this.bosses.filter((b) => b.kind === "frigate"),
      dreadnoughts: this.bosses.filter((b) => b.kind === "dreadnought"),
      battlecruisers: this.bosses.filter((b) => b.kind === "battlecruiser"),
      missions: (this.squadrons?.squadrons ?? []).flatMap(
        (s) => s.mission === "" ? [] : [{ squadron: s.name, sector: s.mission, own: s.name === this.squadron }]
      ),
      attack: this.attackSector,
      you,
      squadmates: [...this.remotes.values()].filter((r) => this.isSquadmate(r)).map((r) => ({ x: r.view.root.x, y: r.view.root.y, color: r.color })),
      dropped: [...this.dropped.values()].flatMap((d) => {
        const color = tierColor(d.dropped.tier);
        return color === void 0 || !this.canSave(d.dropped) ? [] : [{ x: d.x, y: d.y, color }];
      })
    };
  }
  /** Sends the squadron to another sector, picked on the full map (#100). */
  pickMission(sector) {
    this.connection.sendPickMission(sector);
  }
  /**
   * Keeps the season's result, and opens the victory screen for it: always
   * at the fall, and for a joiner only the first time this browser sees
   * that season (#156, decision 10).
   */
  seasonWon(won, always) {
    const result = fromSeasonWon(won);
    this.seasonResult = result;
    if (always || loadSeenSeason() !== result.season) {
      this.victoryPending = true;
      saveSeenSeason(result.season);
    }
  }
  /** Keeps the season so far (#167). */
  setStandings(standings) {
    this.standings = standings.players.map(fromPlayerStats);
    this.seasonStarted = Number(standings.season);
    this.standingsVersion++;
    this.kills.standings(this.standings, this.playerId);
  }
  /** Your kills this season, for the gauge (#525). */
  get seasonKills() {
    return this.kills.count;
  }
  /** Whether the victory screen should open now; asking clears it. */
  takeVictory() {
    const pending = this.victoryPending;
    this.victoryPending = false;
    return pending;
  }
  /** On a development server, asks for the season's result as if it were won now (#156). */
  devSeasonWon() {
    if (this.development) {
      this.connection.sendDevSeasonWon();
    }
  }
  /** On a development server, raises the fitted weapon a tier, to try dropping a part as the ship goes down (#413). */
  devRaiseWeapon() {
    if (this.development) {
      this.connection.sendDevRaiseWeapon();
    }
  }
  /** On a development server, sends a Dreadnought raiding the sector the ship is in, if it's hostile (#223). */
  devStartRaid() {
    if (this.development) {
      this.connection.sendDevStartRaid();
    }
  }
  /** On a development server, starts an attack on the sector the ship is in, if it's cleared (#102), lasting seconds or the usual time for 0 (#411). */
  devStartAttack(seconds = 0) {
    const { x, y } = this.options.sim.ship;
    const sector = sectorName(x, y);
    if (this.development && sector !== void 0) {
      this.connection.sendDevStartAttack(sector, seconds);
    }
  }
  /** Sends the ship's state now, so the server has a just-fitted loadout (#110). */
  sendStateNow() {
    this.connection.sendStateNow(this.options.sim.ship);
  }
  /** Tells the server our ship respawned beside a squadmate, using a respawn charge, counted here until it answers (#433). */
  respawnedBeside() {
    this.respawnsBeside++;
    this.respawnCharges = Math.max(0, this.respawnCharges - 1);
    this.connection.sendRespawnBeside();
  }
  /** The derelicts waiting to be rescued, for the hints (#606) and the E2E tests (#52). */
  get derelictList() {
    return [...this.derelicts.entries()].map(([id, d]) => ({
      id,
      x: d.view.x,
      y: d.view.y,
      rescue: d.state.rescue,
      held: d.state.held
    }));
  }
  /** Derelicts still teleporting away, for the E2E tests (#190). */
  get departingCount() {
    return this.departing.size;
  }
  /**
   * Draws the snapshot's derelicts and drops the ones no longer in it; one
   * whose guards just left is announced, unless the news of its call is held
   * back (#606). One gone from a later
   * snapshot was rescued or ran out of time, and teleports away either way
   * (#190); a disconnect, at tick 0, drops them at once.
   */
  syncDerelicts(states, tick) {
    const seen = /* @__PURE__ */ new Set();
    for (const state of states) {
      seen.add(state.derelictId);
      const label = state.held ? heldLabel(holders(state.x, state.y, [...this.enemies.values()].map((e) => e.view))) : derelictLabel(state.goneTick, tick, this.tickRate);
      let drawn = this.derelicts.get(state.derelictId);
      if (drawn === void 0) {
        const { scene, ships } = this.options;
        drawn = { view: new DerelictView(scene, ships, state.x, state.y, state.angle, label, this.options.labelResolution()), state };
        this.derelicts.set(state.derelictId, drawn);
      } else if (guardsGone(drawn.state.held, state.held) && this.eventAnnouncer.mayTellFreed(this.worldEvent, state.goneTick)) {
        this.say("The guards are gone");
      }
      drawn.state = state;
      drawn.view.place(state.x, state.y);
      drawn.view.update(label, state.held, state.rescue);
    }
    for (const [id, drawn] of this.derelicts) {
      if (!seen.has(id)) {
        this.derelicts.delete(id);
        if (tick > 0) {
          drawn.view.teleport(now() / 1e3);
          this.departing.add(drawn.view);
          this.teleports++;
          const ship = this.options.sim.ship;
          if (Math.hypot(drawn.state.x - ship.x, drawn.state.y - ship.y) <= TELEPORT_SOUND_RANGE) {
            this.options.audio.teleported();
          }
        } else {
          drawn.view.destroy();
        }
      }
    }
  }
  /** The bosses as drawn, with their health (#89). */
  get bosses() {
    return [...this.enemies.values()].flatMap(
      (e) => e.health === void 0 ? [] : [{ kind: e.view.kind, faction: e.view.faction, x: e.view.x, y: e.view.y, ...e.health }]
    );
  }
  /** Enemies as drawn, for the E2E tests. */
  get enemyList() {
    return [...this.enemies.entries()].map(([id, e]) => ({
      id,
      kind: e.view.kind,
      faction: e.view.faction,
      x: e.view.x,
      y: e.view.y,
      repairing: e.repairing,
      texture: e.view.texture
    }));
  }
  /** The last enemies that left the page, oldest first, for the E2E tests (#231). */
  get enemiesGone() {
    return this.gone.map((g) => ({ ...g }));
  }
  noteGone(id, exploded) {
    this.gone.push({ id, exploded });
    if (this.gone.length > ENEMIES_GONE_KEPT) {
      this.gone.shift();
    }
  }
  /**
   * Once a frame: send the local ship, draw the others and the enemies, spawn
   * their shots, and test hits. Returns where hits landed.
   */
  update(events) {
    const frame = { enemyHits: [], hitsOnMe: [], bossFalls: 0 };
    const nowMs = now();
    const seconds = nowMs / 1e3;
    this.connection.sendState(this.options.sim.ship, nowMs);
    for (const shot of events.shots) {
      this.connection.sendShot(shot);
    }
    for (const view of this.departing) {
      if (view.step(seconds)) {
        view.destroy();
        this.departing.delete(view);
      }
    }
    for (const view of this.departingRaiders) {
      if (view.step(seconds)) {
        view.destroy();
        this.departingRaiders.delete(view);
      }
    }
    const serverTick = this.timeline.serverTick(nowMs);
    const renderTick = this.timeline.renderTick(nowMs);
    if (serverTick === void 0 || renderTick === void 0) {
      return frame;
    }
    const reminder = this.eventAnnouncer.mayShow(this.worldEvent) ? this.attackReminder.check(this.worldEvent, serverTick, this.tickRate) : void 0;
    if (reminder !== void 0) {
      this.banners.push(reminder);
    }
    for (const { item: pickup } of this.pickupDrops.due(renderTick)) {
      this.options.pickups.add(pickup, this.viewer);
    }
    this.options.pickups.update(serverTick, this.tickRate, nowMs);
    this.expireDropped(serverTick);
    this.collect();
    for (const remote of this.remotes.values()) {
      this.options.stutters.beyond(remote.buffer.beyond(renderTick));
      const ship = remote.buffer.draw(renderTick);
      remote.drawn = ship;
      if (ship === void 0) {
        continue;
      }
      if (ship.loadout.weapon !== remote.weapon) {
        remote.weapon = ship.loadout.weapon;
        remote.animator = new WeaponAnimator(weaponTiming(remote.weapon));
      }
      remote.view.setLoadout(ship.loadout);
      remote.view.setLabelPart(partLabel(ship.loadout.weapon, ship.loadout.weaponTier), tierCss(ship.loadout.weaponTier), this.options.labelResolution());
      remote.view.setDamage(ship.damage);
      remote.view.setShield(ship.shield);
      remote.view.setDown(ship.damage >= MAX_DAMAGE, ship.revive, this.options.labelResolution());
      remote.view.setThrusting(ship.thrusting);
      remote.view.place(ship.x, ship.y, ship.angle);
      remote.view.weapon.setFrame(remote.animator.frame(seconds));
    }
    const volleys = /* @__PURE__ */ new Set();
    for (const { item: due, ageSeconds } of this.shots.due(renderTick)) {
      this.options.sim.projectiles.spawn(
        { kind: due.shot.weapon, x: due.shot.x, y: due.shot.y, angle: due.shot.angle },
        { ageSeconds, faction: "remote", owner: due.from, shotId: due.id }
      );
      const volley = WEAPON_STATS[due.shot.weapon].alternate ? void 0 : `${due.from}:${due.shot.weapon}`;
      if (volley === void 0 || !volleys.has(volley)) {
        this.options.audio.remoteShot(due.shot.weapon);
      }
      if (volley !== void 0) {
        volleys.add(volley);
      }
      const shooter = this.remotes.get(due.from);
      if (shooter !== void 0) {
        const stats = WEAPON_STATS[due.shot.weapon];
        shooter.animator.release(seconds, stats.alternate ? due.shot.muzzle : 0, stats.alternate ? stats.muzzles.length : 1);
      }
    }
    const { sim } = this.options;
    for (const { item: ended } of this.shotEnds.due(renderTick)) {
      const p = sim.projectiles.end(ended.owner, ended.shotId, ended.shard);
      if (p?.kind === "bigSpaceGun") {
        sim.burst(p.kind, "remote", p.x, p.y, p.shotId, ended.owner, p.slot);
      }
    }
    for (const e of events.expired) {
      if (e.faction === "remote" && e.kind === "bigSpaceGun") {
        sim.burst(e.kind, "remote", e.x, e.y, e.shotId, e.owner);
      }
    }
    this.drawEnemies(renderTick, frame);
    const stepSeconds = events.ticks * TICK_SECONDS;
    sim.steer("own", stepSeconds, this.enemyTargets());
    sim.steer("remote", stepSeconds, this.enemyTargets());
    this.bump(frame);
    this.testHits(frame, stepSeconds);
    return frame;
  }
  /**
   * Everyone flies in a squadron: with squadrons to choose from the player
   * picks on the join screen, and with none they start their own.
   */
  pickSquadron(list) {
    if (list === void 0 || squadronChoices(list).choices.length === 0) {
      this.connection.sendChooseSquadron("");
      return;
    }
    this.options.squadronScreen.show(list, loadLastSquadron(), (name) => {
      this.connection.sendChooseSquadron(name);
    });
  }
  /** Whether the player is online in a squadron, so C can move them to another (#45). */
  get canSwitchSquadron() {
    return this.status === "online" && this.squadron !== "" && this.squadrons !== void 0;
  }
  /**
   * Reopens the join screen in the player's squadron, to move to another
   * (#45); false when there's no squadron to move from.
   */
  openSquadrons() {
    const list = this.squadrons;
    if (!this.canSwitchSquadron || list === void 0) {
      return false;
    }
    this.options.squadronScreen.show(
      list,
      this.squadron,
      (name) => {
        this.moving = { started: name === "" };
        this.connection.sendChooseSquadron(name);
      },
      this.squadron
    );
    return true;
  }
  /** In a squadron now; a move says so. */
  squadronJoined(joined) {
    this.options.squadronScreen.hide();
    if (this.moving !== void 0 && joined.name !== this.squadron) {
      this.say(moveNotice({ ...this.moving, name: joined.name }));
    }
    this.moving = void 0;
    this.squadron = joined.name;
    saveLastSquadron(joined.name);
    this.regradePickups();
  }
  /** Shows a notice in the HUD for a few seconds. */
  say(text2) {
    this.notice = startNotice(text2, now());
    logNotice(this.notices, text2);
  }
  drawEnemies(renderTick, frame) {
    for (const enemy of this.enemies.values()) {
      if (enemy.destroyedAt === void 0 && enemy.lastSeen === this.latestSnapshot) {
        this.options.stutters.beyond(enemy.buffer.beyond(renderTick));
      }
      const pose = enemy.buffer.draw(renderTick);
      enemy.drawn = enemy.destroyedAt === void 0 ? pose : void 0;
      if (pose !== void 0) {
        enemy.view.place(pose.x, pose.y, pose.angle);
      }
    }
    const g = this.repairGraphics.clear().lineStyle(REPAIR_LINE_WIDTH, REPAIR_LINE_COLOR, REPAIR_LINE_ALPHA);
    for (const line of repairLines(this.enemies)) {
      g.lineBetween(line.fromX, line.fromY, line.toX, line.toY);
    }
    for (const { item } of this.enemyWarnings.due(renderTick)) {
      this.enemies.get(item.enemyId)?.view.warn(item.warnTicks * 1e3 / this.tickRate);
    }
    for (const { item: volley, ageSeconds } of this.enemyVolleys.due(renderTick)) {
      this.fireVolley(volley, ageSeconds);
    }
    for (const { item: destroyed } of this.destructions.due(renderTick)) {
      this.destroyEnemy(destroyed, frame);
    }
    for (const [id, enemy] of this.enemies) {
      if (enemy.destroyedAt === void 0 && enemy.lastSeen < this.latestSnapshot && enemy.lastSeen < renderTick) {
        this.enemies.delete(id);
        this.noteGone(id, false);
        if (this.raidersLeaving.delete(id)) {
          this.raiderLeaves(enemy.view);
        } else {
          enemy.view.destroy(false);
        }
      }
    }
  }
  /** A raiding Dreadnought gone from the snapshots teleports out (#223), heard near the ship. */
  raiderLeaves(view) {
    view.teleport(now() / 1e3, TELEPORT_DREADNOUGHT_SIZE);
    this.departingRaiders.add(view);
    const ship = this.options.sim.ship;
    if (Math.hypot(view.x - ship.x, view.y - ship.y) <= TELEPORT_SOUND_RANGE * TELEPORT_DREADNOUGHT_SIZE) {
      this.options.audio.teleported();
    }
  }
  /** The enemies as drawn, as targets for hits and seeking shots. */
  enemyTargets() {
    return [...this.enemies.entries()].map(([id, e]) => ({ id, x: e.view.x, y: e.view.y, radius: ENEMY_RADIUS[e.view.faction][e.view.kind] }));
  }
  /** Where the other ships are and the hits they took, as drawn, for the hints (#606). */
  get friendShips() {
    return [...this.remotes.entries()].flatMap(([id, r]) => r.drawn === void 0 ? [] : [{ id, x: r.drawn.x, y: r.drawn.y, damage: r.drawn.damage }]);
  }
  /** Whether another player of this player's squadron is online, up or down. */
  get squadmateOnline() {
    return [...this.remotes.values()].some((r) => this.isSquadmate(r));
  }
  /** How far the nearest squadmate that is up is; Infinity for none. */
  get squadmateDistance() {
    return this.nearestUp((r) => this.isSquadmate(r))?.distance ?? Infinity;
  }
  /** How far the nearest enemy still flying is from x, y, as last drawn; Infinity for none. */
  enemyDistance(x, y) {
    let nearest = Infinity;
    for (const enemy of this.enemies.values()) {
      if (enemy.destroyedAt === void 0 && enemy.drawn !== void 0) {
        nearest = Math.min(nearest, Math.hypot(enemy.drawn.x - x, enemy.drawn.y - y));
      }
    }
    return nearest;
  }
  /** How far the nearest friendly ship that is up is, for revives; Infinity for none. */
  get friendDistance() {
    return this.nearestUp(() => true)?.distance ?? Infinity;
  }
  /** The nearest squadmate that is up, by its label, for a respawn beside them (#47). */
  nearestSquadmate() {
    return this.nearestUp((r) => this.isSquadmate(r));
  }
  isSquadmate(r) {
    return this.squadron !== "" && r.squadron === this.squadron;
  }
  /** The nearest other ship that is up and which picks, as drawn, and how far it is. */
  nearestUp(which) {
    const { ship } = this.options.sim;
    let best;
    for (const r of this.remotes.values()) {
      const s = r.drawn;
      if (s === void 0 || s.damage >= MAX_DAMAGE || !which(r)) {
        continue;
      }
      const distance = Math.hypot(s.x - ship.x, s.y - ship.y);
      if (best === void 0 || distance < best.distance) {
        best = { x: s.x, y: s.y, name: r.name, distance };
      }
    }
    return best;
  }
  /**
   * The player's shots against enemies as drawn, reported to the server (the
   * design's trust model); enemy bullets against the local ship, which take
   * its shield or hull. Bullets that touch other ships end there, for the
   * picture only: the hub and their owners count that damage. Each projectile
   * is tested along the path it flew during the frame's stepSeconds, so low
   * frame rates don't skip hits.
   */
  testHits(frame, stepSeconds) {
    const targets = this.enemyTargets();
    const { sim } = this.options;
    const { ship } = sim;
    const ships = [];
    if (!sim.downed) {
      ships.push({ id: -1, x: ship.x, y: ship.y, angle: ship.angle, shield: ship.loadout.shield, charges: ship.shield });
    }
    for (const r of this.remotes.values()) {
      const s = r.drawn;
      if (s !== void 0 && s.damage < MAX_DAMAGE) {
        ships.push({ id: ships.length, x: s.x, y: s.y, angle: s.angle, shield: s.loadout.shield, charges: s.shield });
      }
    }
    for (const { projectile: p, target, goesOn } of sim.hitScan("own", stepSeconds, targets)) {
      const damage = p.kind === "shard" ? SHARD_DAMAGE : isWeapon(p.kind) ? WEAPON_STATS[p.kind].damage : 0;
      if (damage === 0) {
        continue;
      }
      this.connection.sendHit(target.id, p.shotId, damage, p.shard, goesOn);
      this.enemies.get(target.id)?.view.flash();
      frame.enemyHits.push({ x: p.x, y: p.y });
      if (p.kind === "bigSpaceGun" && !goesOn) {
        sim.burst(p.kind, "own", p.x, p.y, p.shotId, this.playerId ?? "", p.slot);
      }
    }
    for (const { projectile: p, ship: target, from } of sim.shipScan(stepSeconds, ships)) {
      if (target.id === -1) {
        this.hitsTaken++;
        const charges = sim.ship.shield;
        if (hullHitPastShield(sim.takeHit(from, p.kind), charges)) {
          this.hullHitsPastShield++;
        }
        frame.hitsOnMe.push({ x: p.x, y: p.y });
      } else {
        frame.enemyHits.push({ x: p.x, y: p.y });
      }
    }
  }
  /**
   * Pushes the local ship out of every ship and enemy as drawn. A ram costs
   * it a shield charge or hull step, and a rammed enemy takes RAM_DAMAGE,
   * reported like a shot's hit with no shot. The others' clients and the hub
   * bump their own ships.
   */
  bump(frame) {
    const { sim } = this.options;
    if (sim.downed) {
      return;
    }
    const bodies = [];
    const rammed = [];
    for (const [id, remote] of this.remotes) {
      const s = remote.drawn;
      if (s !== void 0 && s.damage < MAX_DAMAGE) {
        const side = this.playerId !== void 0 && this.playerId < id ? 1 : -1;
        bodies.push({ x: s.x, y: s.y, vx: s.vx, vy: s.vy, radius: SHIP_RADIUS, key: this.bumpKey(id), side, gentle: true });
        rammed.push(void 0);
      }
    }
    for (const [id, enemy] of this.enemies) {
      const e = enemy.drawn;
      if (e !== void 0) {
        const radius = ENEMY_RADIUS[enemy.view.faction][enemy.view.kind];
        bodies.push({ x: e.x, y: e.y, vx: e.vx, vy: e.vy, radius, key: -id, side: 1 });
        rammed.push(id);
      }
    }
    let charges = sim.ship.shield;
    for (const { index, absorbed } of sim.bump(bodies)) {
      this.rams++;
      if (hullHitPastShield(absorbed, charges)) {
        this.hullHitsPastShield++;
      }
      charges -= absorbed ? 1 : 0;
      frame.hitsOnMe.push({ x: sim.ship.x, y: sim.ship.y });
      const enemyId = rammed[index];
      if (enemyId !== void 0) {
        this.connection.sendHit(enemyId, 0, RAM_DAMAGE);
        this.enemies.get(enemyId)?.view.flash();
      }
    }
  }
  /** A number naming another ship for the ram cooldown, the same for as long as the page runs. */
  bumpKey(name) {
    let key = this.bumpKeys.get(name);
    if (key === void 0) {
      key = this.bumpKeys.size + 1;
      this.bumpKeys.set(name, key);
    }
    return key;
  }
  /**
   * Spawns a volley's bullets from where the enemy is at its tick, unless it
   * was shot down first or is too far away to matter.
   */
  fireVolley(volley, ageSeconds) {
    const enemy = this.enemies.get(volley.enemyId);
    if (enemy === void 0 || enemy.destroyedAt !== void 0 && enemy.destroyedAt < volley.tick) {
      return;
    }
    const origin = enemy.buffer.sample(volley.tick) ?? volley;
    const ship = this.options.sim.ship;
    if (Math.hypot(origin.x - ship.x, origin.y - ship.y) > ENEMY_VOLLEY_RANGE) {
      return;
    }
    for (const bullet of this.options.sim.enemyPattern(volley.kind, volley.faction, origin.x, origin.y, volley.angle, volley.seed)) {
      this.options.sim.projectiles.spawn(bullet, { ageSeconds, faction: "enemy", owner: String(volley.enemyId) });
    }
    this.options.audio.enemyShot();
  }
  enemyFired(fired) {
    if (fired.warnTicks > 0) {
      this.enemyWarnings.add(fired.tick - fired.warnTicks, { enemyId: fired.enemyId, warnTicks: fired.warnTicks });
    }
    this.enemyVolleys.add(fired.tick, {
      enemyId: fired.enemyId,
      kind: fromEnemyKind(fired.kind),
      faction: fromEnemyFaction(fired.faction),
      tick: fired.tick,
      seed: fired.seed,
      angle: fired.angle,
      x: fired.x,
      y: fired.y
    });
  }
  destroyEnemy(destroyed, frame) {
    const enemy = this.enemies.get(destroyed.enemyId);
    if (enemy === void 0) {
      return;
    }
    this.enemies.delete(destroyed.enemyId);
    this.noteGone(destroyed.enemyId, true);
    const ship = this.options.sim.ship;
    if (Math.hypot(enemy.view.x - ship.x, enemy.view.y - ship.y) <= ENEMY_SOUND_RANGE) {
      this.options.audio.enemyDestroyed();
    }
    if (bossFallShakes(fromEnemyKind(destroyed.kind), enemy.view.x, enemy.view.y, ship.x, ship.y)) {
      frame.bossFalls++;
    }
    enemy.view.destroy(true);
    if (destroyed.byPlayerId === this.playerId) {
      this.enemiesDestroyed++;
      this.lastEnemyDestroyed = destroyed.enemyId;
    }
  }
  welcome(welcome) {
    this.options.onBuild(welcome.build);
    this.welcomes++;
    this.status = "online";
    this.playerId = welcome.playerId;
    this.name = welcome.name;
    this.worldEvent = welcome.worldEvent;
    const joinBanner = this.eventAnnouncer.joined(welcome.worldEvent);
    if (joinBanner !== void 0) {
      this.banners.push(joinBanner);
    }
    this.mapName = welcome.mapName;
    this.respawnCharges = welcome.respawnCharges;
    this.chargeEarned = false;
    this.seasonResult = void 0;
    if (welcome.standings !== void 0) {
      this.setStandings(welcome.standings);
    }
    if (welcome.seasonWon !== void 0) {
      this.seasonWon(welcome.seasonWon, false);
    }
    if (welcome.frontier !== void 0) {
      this.setFrontier(welcome.frontier);
    }
    this.clearedSectors.clear();
    for (const sector of welcome.clearedSectors) {
      this.clearedSectors.add(sector);
    }
    this.unlocks = defaultUnlocks();
    for (const [part, tier] of fromUnlocks(welcome.unlocks)) {
      this.unlocks.set(part, tier);
    }
    this.refit();
    this.squadrons = welcome.squadrons;
    this.squadron = welcome.squadron;
    this.options.pickups.clear();
    this.collecting.clear();
    this.dropped.clear();
    for (const dropped of welcome.pickups) {
      const pickup = fromPickup(dropped);
      if (pickup !== void 0) {
        this.options.pickups.add(pickup, this.viewer);
        if (pickup.dropped !== void 0) {
          this.dropped.set(pickup.id, { ...pickup, dropped: pickup.dropped });
        }
      }
    }
    this.development = welcome.development;
    this.moving = void 0;
    if (welcome.squadron === "") {
      this.pickSquadron(welcome.squadrons);
    }
    this.timeline = new Timeline(welcome.tickRate);
    this.tickRate = welcome.tickRate;
    this.resetTimeline(welcome.tickRate);
    this.timeline.snapshot(welcome.tick, now());
    this.options.stutters.reconnected();
    if (!this.spawned) {
      this.spawned = true;
      this.options.sim.placeShip(welcome.spawnX, welcome.spawnY);
      if (welcome.loadout !== void 0) {
        this.options.sim.setLoadout(withTiers(fromLoadout(welcome.loadout), this.unlocks));
      }
    }
  }
  /** Reports each pickup the ship flies over once, until it leaves it (#77), or a regrade forgets a dropped part (#413). */
  collect() {
    const ship = this.options.sim.ship;
    const near = ship.damage >= MAX_DAMAGE ? [] : this.options.pickups.near(ship.x, ship.y, PICKUP_REACH);
    const ids = new Set(near.map((p) => p.id));
    for (const id of this.collecting) {
      if (!ids.has(id)) {
        this.collecting.delete(id);
      }
    }
    for (const id of ids) {
      if (!this.collecting.has(id)) {
        this.collecting.add(id);
        this.connection.sendCollect(id);
      }
    }
  }
  /** A sector is cleared; the part it gave this player is theirs now (#101). */
  sectorCleared(cleared) {
    this.clearedSectors.add(cleared.sector);
    const ours = cleared.sector === this.mission;
    let reward;
    let gained = "";
    for (const gain of cleared.gains) {
      const part = fromPart(gain.unlock?.part);
      if (gain.playerId !== this.playerId || part === void 0) {
        continue;
      }
      const tier = tierOf(gain.unlock?.tier);
      this.gain(part, tier);
      reward = partLabel(part, tier);
      gained = ` \xB7 ${reward}`;
    }
    this.say(`Sector ${cleared.sector} cleared${gained}`);
    this.lastClear = { sector: cleared.sector, reward };
    if (ours) {
      this.banners.push(missionCompleteBanner(cleared.sector, reward, missionStatsLine(cleared.mission.map(fromPlayerStats))));
    }
    this.regradePickups();
    this.refit();
  }
  /** A pickup is gone; the parts this player gained are theirs now. */
  pickupTaken(taken) {
    this.pickupDrops.remove((p) => p.id === taken.id);
    this.options.pickups.remove(taken.id);
    this.collecting.delete(taken.id);
    if (taken.playerId === this.playerId) {
      this.partsCollected++;
    }
    const dropped = this.dropped.get(taken.id);
    this.dropped.delete(taken.id);
    const collector = taken.playerId === this.playerId ? this.name : this.remotes.get(taken.playerId)?.name ?? "a squadmate";
    for (const gain of taken.gains) {
      const part = fromPart(gain.unlock?.part);
      if (gain.playerId !== this.playerId || part === void 0) {
        continue;
      }
      const tier = tierOf(gain.unlock?.tier);
      this.gain(part, tier);
      if (dropped === void 0) {
        this.say(`${collector}: ${partLabel(part, tier)}`);
      }
    }
    if (dropped !== void 0) {
      this.broughtBack(dropped, taken);
    }
    this.regradePickups();
    this.refit();
  }
  /** Gives this player part at tier, noting a part they didn't own. */
  gain(part, tier) {
    if (gainOwn(this.unlocks, part, tier)) {
      this.newParts.push(part);
    }
  }
  /** A ship dropped a part as it went down (#413): its owner's part is a tier lower at once, and they read what to fetch. */
  droppedPart(pickup) {
    const by = pickup.dropped;
    if (by === void 0) {
      return;
    }
    this.dropped.set(pickup.id, { ...pickup, dropped: by });
    if (by.owner !== this.playerId) {
      return;
    }
    dropOwn(this.unlocks, pickup.part, by.tier);
    this.regradePickups();
    this.refit();
    this.say(droppedNotice(pickup.part, by.tier, (pickup.goneTick - pickup.tick) / this.tickRate));
  }
  /** The owner and their squadmates read who brought a dropped part back (#413, decision 10). */
  broughtBack(dropped, taken) {
    const by = dropped.dropped;
    if (!this.canSave(by)) {
      return;
    }
    const gain = taken.gains.find((g) => g.playerId === by.owner);
    const tier = gain?.unlock === void 0 ? by.tier : tierOf(gain.unlock.tier);
    const collector = { id: taken.playerId, name: this.remotes.get(taken.playerId)?.name ?? "A squadmate" };
    this.say(savedNotice(dropped.part, tier, this.playerId ?? "", collector, { id: by.owner, name: by.name }));
  }
  /** Forgets the dropped parts whose time is up at tick; the owner reads the tier their part has now (#413). */
  expireDropped(tick) {
    for (const [id, d] of this.dropped) {
      if (tick < d.goneTick) {
        continue;
      }
      this.dropped.delete(id);
      if (d.dropped.owner === this.playerId) {
        this.say(lostNotice(d.part, this.unlocks.get(d.part) ?? 0));
      }
    }
  }
  /** Keeps the squadron of a player who left on the part their ship dropped, as the server does: its players can still bring it back (#413). */
  keepDroppedSquadron(playerId) {
    const squadron = this.remotes.get(playerId)?.squadron;
    if (squadron === void 0 || squadron === "") {
      return;
    }
    for (const d of this.dropped.values()) {
      if (d.dropped.owner === playerId) {
        d.dropped.squadron = squadron;
      }
    }
    this.regradePickups();
  }
  /** Forgets an emptied squadron kept on the dropped parts, as the server does (#413, decision 5). */
  forgetGoneSquadrons(list) {
    const listed = list.squadrons.map((s) => s.name);
    if (forgetGoneSquadrons([...this.dropped.values()].map((d) => d.dropped), listed)) {
      this.regradePickups();
    }
  }
  /**
   * Redraws the pickups for this player. Who may take a dropped part can
   * change with it, so one the ship sits on is reported again: the server
   * may have refused it before (#413).
   */
  regradePickups() {
    this.options.pickups.regrade(this.viewer);
    for (const id of reportAgain(this.collecting, (id2) => this.dropped.has(id2))) {
      this.collecting.delete(id);
    }
  }
  /** Whether this player can take a pickup: a kill's part, or a dropped part they can bring back (#410, #413). */
  canTake(pickup) {
    return canTake(pickup, (by) => this.canSave(by));
  }
  /** Whether this player can bring a dropped part back: it's theirs or a squadmate's (#413). */
  canSave(by) {
    return canSave(by, this.playerId ?? "", this.squadron, this.remotes.get(by.owner)?.squadron);
  }
  /** How the pickups look to this player. */
  get viewer() {
    return {
      unlocks: this.unlocks,
      canSave: (by) => this.canSave(by),
      labelResolution: this.options.labelResolution()
    };
  }
  /** Fits the ship's parts at the tiers this player owns them at. */
  refit() {
    const sim = this.options.sim;
    const loadout = withTiers(sim.ship.loadout, this.unlocks);
    const l = sim.ship.loadout;
    if (loadout.weaponTier !== l.weaponTier || loadout.engineTier !== l.engineTier || loadout.shieldTier !== l.shieldTier) {
      sim.setLoadout(loadout);
    }
  }
  /** Drops everything waiting for the delayed timeline. */
  resetTimeline(tickRate) {
    this.shots = new TimedQueue(tickRate);
    this.enemyVolleys = new TimedQueue(tickRate);
    this.enemyWarnings = new TimedQueue(tickRate);
    this.destructions = new TimedQueue(tickRate);
    this.shotEnds = new TimedQueue(tickRate);
    this.pickupDrops = new TimedQueue(tickRate);
  }
  snapshot(snapshot) {
    const at2 = now();
    this.options.stutters.snapshot(at2, 1e3 / this.tickRate);
    this.timeline.snapshot(snapshot.tick, at2);
    this.latestSnapshot = snapshot.tick;
    let added = false;
    for (const player of snapshot.players) {
      let remote = this.remotes.get(player.playerId);
      if (remote === void 0) {
        remote = this.add(player.playerId, player.name, player.color, player.squadron);
        added = true;
      }
      const moved = remote.squadron !== player.squadron;
      if (relabel(remote, player)) {
        if (moved) {
          this.regradePickups();
        }
        remote.view.setLabel(
          this.options.scene,
          this.options.ships,
          playerLabel(remote.name, remote.squadron),
          remote.color,
          this.options.labelResolution()
        );
      }
      remote.buffer.push(snapshot.tick, player.ship);
    }
    if (added) {
      this.regradePickups();
    }
    this.syncDerelicts(snapshot.derelicts, snapshot.tick);
    for (const state of snapshot.enemies) {
      let enemy = this.enemies.get(state.enemyId);
      if (enemy === void 0) {
        enemy = {
          view: new EnemyView(this.options.scene, this.options.ships, fromEnemyKind(state.kind), fromEnemyFaction(state.faction)),
          buffer: new StateBuffer(this.tickRate),
          drawn: void 0,
          lastSeen: snapshot.tick,
          destroyedAt: void 0,
          health: void 0,
          repairing: 0
        };
        this.enemies.set(state.enemyId, enemy);
      }
      enemy.lastSeen = snapshot.tick;
      enemy.repairing = state.repairing;
      if (state.maxHp > 0) {
        enemy.health = { hp: state.hp, maxHp: state.maxHp, shield: state.shield, raiding: state.leavesAt > 0, captain: state.captain };
        enemy.view.setShield(state.shield > 0);
      }
      enemy.buffer.push(snapshot.tick, { x: state.x, y: state.y, angle: state.angle, vx: state.vx, vy: state.vy });
    }
  }
  /** Another player's ship. */
  add(id, name, color, squadron) {
    const { scene, ships } = this.options;
    const view = new ShipView(scene, ships, 0, 0);
    view.setLabel(scene, ships, playerLabel(name, squadron), color, this.options.labelResolution());
    const remote = {
      view,
      buffer: new StateBuffer(this.tickRate),
      animator: new WeaponAnimator(weaponTiming("autoCannon")),
      weapon: "autoCannon",
      name,
      color,
      squadron,
      drawn: void 0,
      shotsSeen: 0
    };
    this.remotes.set(id, remote);
    return remote;
  }
  remove(id) {
    this.remotes.get(id)?.view.destroy();
    this.remotes.delete(id);
  }
};
function fromPickup(dropped) {
  const part = fromPart(dropped.part);
  if (part === void 0) {
    return void 0;
  }
  const pickup = { id: dropped.id, part, x: dropped.x, y: dropped.y, tick: dropped.tick, goneTick: dropped.goneTick };
  const by = droppedBy(dropped);
  if (by !== void 0) {
    pickup.dropped = by;
  }
  return pickup;
}

// src/scenes/pickups.ts
import "./vendor/phaser.js";
var PickupsView = class {
  scene;
  layer;
  drawn = /* @__PURE__ */ new Map();
  /** The server tick and tick rate of the last update. */
  tick = 0;
  tickRate = 1;
  constructor(scene, layer) {
    this.scene = scene;
    this.layer = layer;
  }
  /** Puts a pickup down, drawn for viewer. */
  add(pickup, viewer) {
    this.remove(pickup.id);
    const sprite = this.scene.add.sprite(pickup.x, pickup.y, keys.pickup(pickup.part), 0);
    this.layer.add(sprite);
    let label;
    if (pickup.dropped !== void 0) {
      const { name, color } = pickup.dropped;
      label = addLabel(this.scene, pickup.x, pickup.y + PICKUP_LABEL_OFFSET, name, `#${color.toString(16).padStart(6, "0")}`, viewer.labelResolution);
      this.layer.add(label);
    }
    const drawn = { pickup, sprite, blinking: false, label, pulsing: void 0 };
    this.drawn.set(pickup.id, drawn);
    this.grade(drawn, viewer);
  }
  remove(id) {
    const drawn = this.drawn.get(id);
    drawn?.sprite.destroy();
    drawn?.label?.destroy();
    this.drawn.delete(id);
  }
  clear() {
    for (const id of [...this.drawn.keys()]) {
      this.remove(id);
    }
  }
  /** Redraws every pickup's glow, after this player's unlocks or squadron changed. */
  regrade(viewer) {
    for (const drawn of this.drawn.values()) {
      this.grade(drawn, viewer);
    }
  }
  /**
   * Blinks the pickups in their last seconds and removes the ones whose time
   * is up, at the server tick, and pulses the dropped parts' glow at nowMs.
   */
  update(tick, tickRate, nowMs) {
    this.tick = tick;
    this.tickRate = tickRate;
    const strength = pulse(nowMs, PICKUP_PULSE_MS);
    for (const [id, d] of this.drawn) {
      if (tick >= d.pickup.goneTick) {
        this.remove(id);
        continue;
      }
      if (!d.blinking && tick >= d.pickup.goneTick - PICKUP_BLINK_BEFORE * tickRate) {
        d.blinking = true;
        d.sprite.play(keys.pickup(d.pickup.part));
      }
      if (d.pulsing !== void 0) {
        d.pulsing.glow.outerStrength = PICKUP_GLOW_STRENGTH * (1 + (PICKUP_PULSE_STRENGTH - 1) * strength);
        d.pulsing.glow.color = towardWhite(d.pulsing.color, PICKUP_PULSE_WHITEN * strength);
      }
    }
  }
  /** The pickups within reach of (x, y). */
  near(x, y, reach) {
    return [...this.drawn.values()].map((d) => d.pickup).filter((p) => Math.hypot(p.x - x, p.y - y) <= reach);
  }
  /** The pickups on the ground, for the E2E tests. */
  get items() {
    return [...this.drawn.values()].map((d) => d.pickup);
  }
  /** The dropped parts on the ground as drawn, for the E2E tests: whose, the name under each, whether it pulses and blinks, and the seconds it has left. */
  get droppedItems() {
    return [...this.drawn.values()].flatMap(
      ({ pickup, label, pulsing, blinking }) => pickup.dropped === void 0 || label === void 0 ? [] : [{ id: pickup.id, owner: pickup.dropped.owner, label: label.text, pulsing: pulsing !== void 0, blinking, secondsLeft: (pickup.goneTick - this.tick) / this.tickRate }]
    );
  }
  grade(drawn, viewer) {
    const { sprite, pickup } = drawn;
    const tier = pickup.dropped === void 0 ? tierFromPickup(viewer.unlocks, pickup.part) : savedTier(pickup.dropped, viewer);
    sprite.setAlpha(tier === void 0 ? PICKUP_USELESS_ALPHA : 1);
    sprite.filters?.internal.clear();
    drawn.pulsing = void 0;
    const color = tier === void 0 ? void 0 : tierColor(tier);
    if (color === void 0) {
      return;
    }
    const glow = wearPickupGlow(sprite, color);
    if (pickup.dropped !== void 0 && glow !== void 0) {
      drawn.pulsing = { glow, color };
    }
  }
};
function savedTier(dropped, viewer) {
  return viewer.canSave(dropped) ? dropped.tier : void 0;
}
function wearPickupGlow(image, color) {
  image.enableFilters();
  return image.filters?.internal.addGlow(color, PICKUP_GLOW_STRENGTH, 0, 1, false, PICKUP_GLOW_QUALITY, PICKUP_GLOW_DISTANCE);
}

// src/scenes/resample.ts
import Phaser13 from "./vendor/phaser.js";
var RESAMPLE_NODE = "FilterResample";
var FRAGMENT = [
  "#pragma phaserTemplate(shaderName)",
  // mediump can be 16 bits on a phone, too coarse for pixel positions past 2048 (#180).
  "#ifdef GL_FRAGMENT_PRECISION_HIGH",
  "precision highp float;",
  "#else",
  "precision mediump float;",
  "#endif",
  "uniform sampler2D uMainSampler;",
  "uniform vec2 inputSize;",
  "uniform float threshold;",
  "varying vec2 outTexCoord;",
  "#pragma phaserTemplate(fragmentHeader)",
  "void main ()",
  "{",
  "    vec2 p = outTexCoord * inputSize - 0.5;",
  "    vec2 f = fract(p);",
  "    vec2 i = floor(p);",
  "    vec4 a = texture2D(uMainSampler, (i + vec2(0.5, 0.5)) / inputSize);",
  "    vec4 b = texture2D(uMainSampler, (i + vec2(1.5, 0.5)) / inputSize);",
  "    vec4 c = texture2D(uMainSampler, (i + vec2(0.5, 1.5)) / inputSize);",
  "    vec4 d = texture2D(uMainSampler, (i + vec2(1.5, 1.5)) / inputSize);",
  "    vec4 color = floor(mix(mix(a, b, f.x), mix(c, d, f.x), f.y) * 255.0 + 0.5) / 255.0;",
  "    gl_FragColor = clamp((color - threshold) / (1.0 - threshold), 0.0, 1.0);",
  "}"
].join("\n");
var Resample = class extends Phaser13.Filters.Controller {
  scale;
  threshold;
  constructor(camera, scale, threshold = 0) {
    super(camera, RESAMPLE_NODE);
    this.scale = scale;
    this.threshold = threshold;
  }
};
var ResampleNode = class extends Phaser13.Renderer.WebGL.RenderNodes.BaseFilterShader {
  inputSize = [1, 1];
  threshold = 0;
  constructor(manager) {
    super(RESAMPLE_NODE, manager, void 0, FRAGMENT);
  }
  run(controller, inputDrawingContext, outputDrawingContext) {
    const resample = controller instanceof Resample ? controller : void 0;
    const scale = resample?.scale ?? 1;
    this.threshold = resample?.threshold ?? 0;
    this.inputSize = [inputDrawingContext.width, inputDrawingContext.height];
    const output = outputDrawingContext ?? this.manager.renderer.drawingContextPool.get(
      Math.max(1, Math.round(inputDrawingContext.width * scale)),
      Math.max(1, Math.round(inputDrawingContext.height * scale))
    );
    return super.run(controller, inputDrawingContext, output, new Phaser13.Geom.Rectangle());
  }
  setupUniforms() {
    this.programManager.setUniform("inputSize", this.inputSize);
    this.programManager.setUniform("threshold", this.threshold);
  }
};
function registerResample(renderer) {
  if (renderer.renderNodes.getNode(RESAMPLE_NODE) === null) {
    renderer.renderNodes.addNodeConstructor(RESAMPLE_NODE, ResampleNode);
  }
}

// src/vignette.ts
function vignetteDarkness(u, v, vignette) {
  const d = Math.hypot(u - vignette.x, v - vignette.y);
  if (d > vignette.radius) {
    return 1;
  }
  return Math.sin(d / vignette.radius * 3.14 * vignette.strength);
}
function vignetteImage(size, vignette) {
  const data = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      data[(y * size + x) * 4 + 3] = Math.round(vignetteDarkness((x + 0.5) / size, (y + 0.5) / size, vignette) * 255);
    }
  }
  return data;
}

// src/scenes/touchview.ts
var UI = 9427199;
var GOLD = 16773258;
var PANEL = 328458;
var KNOB_RADIUS = 32;
var LINE_PX = 2;
var BUTTON_ALPHA = 0.7;
var RING_ALPHA = 0.45;
var KNOB_ALPHA = 0.35;
var FONT_PX3 = 13;
var TouchView = class {
  g;
  labels = [];
  scene;
  hide;
  constructor(scene, hideFromWorld) {
    this.scene = scene;
    this.hide = hideFromWorld;
    this.g = scene.add.graphics().setDepth(TOUCH_BUTTON_DEPTH);
    hideFromWorld(this.g);
  }
  /** Draws the sticks being held and the buttons, unit device pixels to a CSS pixel of touch UI (touchUnit). */
  draw(controls, buttons, unit) {
    const g = this.g.clear();
    for (const s of controls.sticks()) {
      const color = s.firing ? GOLD : UI;
      g.fillStyle(PANEL, RING_ALPHA).fillCircle(s.origin.x, s.origin.y, TOUCH_STICK_RADIUS_PX * unit);
      g.lineStyle(LINE_PX * unit, color, RING_ALPHA).strokeCircle(s.origin.x, s.origin.y, TOUCH_STICK_RADIUS_PX * unit);
      g.fillStyle(color, KNOB_ALPHA).fillCircle(s.knob.x, s.knob.y, KNOB_RADIUS * unit);
      g.lineStyle(LINE_PX * unit, color, 1).strokeCircle(s.knob.x, s.knob.y, KNOB_RADIUS * unit);
    }
    while (this.labels.length < buttons.length) {
      const label = this.scene.add.text(0, 0, "", { fontFamily: UI_FONT, align: "center" }).setOrigin(0.5).setDepth(TOUCH_LABEL_DEPTH);
      this.hide(label);
      this.labels.push(label);
    }
    this.labels.forEach((label, i) => {
      const b = buttons[i];
      label.setVisible(b !== void 0);
      if (b === void 0) {
        return;
      }
      const color = b.dim ? DIM_COLOR : b.gold ? GOLD : UI;
      const radius = b.height / 2;
      g.fillStyle(PANEL, BUTTON_ALPHA).fillRoundedRect(b.x, b.y, b.width, b.height, radius);
      g.lineStyle(LINE_PX * unit, color, BUTTON_ALPHA).strokeRoundedRect(b.x, b.y, b.width, b.height, radius);
      const css = b.dim ? DIM_CSS : b.gold ? "#fff08a" : "#d8f8ff";
      label.setText(b.label).setFontSize(FONT_PX3 * unit);
      if (label.style.color !== css) {
        label.setColor(css);
      }
      label.setPosition(b.x + b.width / 2, b.y + b.height / 2);
    });
  }
};

// src/scenes/blend.ts
import Phaser14 from "./vendor/phaser.js";
var FRAGMENT2 = [
  "#pragma phaserTemplate(shaderName)",
  // mediump can be 16 bits on a phone, too coarse for pixel positions past 2048 (#180).
  "#ifdef GL_FRAGMENT_PRECISION_HIGH",
  "precision highp float;",
  "#else",
  "precision mediump float;",
  "#endif",
  "uniform sampler2D uMainSampler;",
  "uniform sampler2D uMainSampler2;",
  "uniform vec2 topSize;",
  "uniform vec2 copySize;",
  "uniform float amount;",
  "uniform vec4 color;",
  "uniform float mode;",
  "varying vec2 outTexCoord;",
  "#pragma phaserTemplate(fragmentHeader)",
  "vec4 top ()",
  "{",
  "    if (topSize.x == 0.0) {",
  "        return texture2D(uMainSampler2, outTexCoord);",
  "    }",
  "    vec2 at = (floor(outTexCoord * copySize) + 0.5) / copySize;",
  "    vec2 p = at * topSize - 0.5;",
  "    vec2 f = fract(p);",
  "    vec2 i = floor(p);",
  "    vec4 a = texture2D(uMainSampler2, (i + vec2(0.5, 0.5)) / topSize);",
  "    vec4 b = texture2D(uMainSampler2, (i + vec2(1.5, 0.5)) / topSize);",
  "    vec4 c = texture2D(uMainSampler2, (i + vec2(0.5, 1.5)) / topSize);",
  "    vec4 d = texture2D(uMainSampler2, (i + vec2(1.5, 1.5)) / topSize);",
  "    return floor(mix(mix(a, b, f.x), mix(c, d, f.x), f.y) * 255.0 + 0.5) / 255.0;",
  "}",
  "void main ()",
  "{",
  "    vec4 base = texture2D(uMainSampler, outTexCoord);",
  "    vec4 blend = top() * color;",
  "    vec4 blended = blend + base * (1.0 - blend.a);",
  "    if (mode > 1.5) {",
  "        blended = blend;",
  "    } else if (mode > 0.5) {",
  "        blended = base + blend;",
  "    }",
  "    gl_FragColor = mix(base, blended, amount);",
  "}"
].join("\n");
function modeOf(blendMode) {
  if (blendMode === Phaser14.BlendModes.COPY) {
    return 2;
  }
  return blendMode === Phaser14.BlendModes.ADD ? 1 : 0;
}
var SmallBlendNode = class extends Phaser14.Renderer.WebGL.RenderNodes.BaseFilterShader {
  constructor(manager) {
    super("FilterBlend", manager, void 0, FRAGMENT2);
  }
  setupTextures(controller, textures) {
    textures[1] = controller.glTexture;
  }
  setupUniforms(controller, drawingContext) {
    const blend = controller;
    const top = blend.glTexture;
    const sameSize = top.width === drawingContext.width && top.height === drawingContext.height;
    const copy = enlargedSize(top, drawingContext);
    this.programManager.setUniform("uMainSampler2", 1);
    this.programManager.setUniform("topSize", sameSize ? [0, 0] : [top.width, top.height]);
    this.programManager.setUniform("copySize", [copy.width, copy.height]);
    this.programManager.setUniform("amount", blend.amount);
    this.programManager.setUniform("color", blend.color);
    this.programManager.setUniform("mode", modeOf(blend.blendMode));
  }
};
var registered = /* @__PURE__ */ new WeakSet();
function registerSmallBlend(renderer) {
  if (registered.has(renderer)) {
    return;
  }
  registered.add(renderer);
  renderer.renderNodes.addNode("FilterBlend", new SmallBlendNode(renderer.renderNodes));
}

// src/fullscreen.ts
function fullscreenState(doc = document) {
  if (doc.fullscreenEnabled !== true && doc.webkitFullscreenEnabled !== true) {
    return void 0;
  }
  return (doc.fullscreenElement ?? doc.webkitFullscreenElement ?? null) !== null;
}
function switchFullscreen(on, doc = document) {
  const state = fullscreenState(doc);
  if (state === void 0 || state === on) {
    return;
  }
  const page = doc.documentElement;
  if (on) {
    if (page.requestFullscreen !== void 0) {
      page.requestFullscreen().catch(() => void 0);
    } else {
      page.webkitRequestFullscreen?.();
    }
  } else if (doc.exitFullscreen !== void 0) {
    doc.exitFullscreen().catch(() => void 0);
  } else {
    doc.webkitExitFullscreen?.();
  }
}

// src/diag.ts
var KEEP = 4;
var Diagnostics = class {
  errors = [];
  info;
  gl;
  canvas;
  constructor(gl, canvas) {
    this.gl = gl;
    this.canvas = canvas;
    this.info = describe(gl);
    window.addEventListener("error", (event) => {
      this.note(`error: ${event.message}`);
    });
    window.addEventListener("unhandledrejection", (event) => {
      this.note(`rejected: ${String(event.reason)}`);
    });
    const consoleError = console.error.bind(console);
    console.error = (...args) => {
      this.note(`console: ${args.map(String).join(" ")}`);
      consoleError(...args);
    };
  }
  /** Reads WebGL's error flag once a frame, keeping any error it held. */
  check() {
    const code = this.gl?.getError() ?? 0;
    if (code !== 0) {
      this.note(`gl error 0x${code.toString(16)}`);
    }
  }
  /** The lines for the HUD; the canvas's size as it is now, since a phone turning changes it. */
  lines() {
    const size = `canvas ${String(this.canvas.width)}x${String(this.canvas.height)} window ${String(window.innerWidth)}x${String(window.innerHeight)} dpr ${String(window.devicePixelRatio)}`;
    return [...this.info, size, ...this.errors];
  }
  note(message) {
    this.errors.push(message.slice(0, 160));
    if (this.errors.length > KEEP) {
      this.errors.shift();
    }
  }
};
function describe(gl) {
  if (gl === void 0) {
    return ["no WebGL"];
  }
  const version = typeof WebGL2RenderingContext !== "undefined" && gl instanceof WebGL2RenderingContext ? "webgl2" : "webgl1";
  const debug = gl.getExtension("WEBGL_debug_renderer_info");
  const gpu = debug === null ? "gpu ?" : String(gl.getParameter(debug.UNMASKED_RENDERER_WEBGL));
  const maxTexture = String(gl.getParameter(gl.MAX_TEXTURE_SIZE));
  const highp = gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT)?.precision ?? 0;
  const mediump = gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.MEDIUM_FLOAT)?.precision ?? 0;
  return [`${version} \xB7 ${gpu}`, `max texture ${maxTexture} \xB7 fragment highp ${String(highp)} mediump ${String(mediump)} bits`];
}

// src/renderer.ts
var MASKED_RENDERER = "WebKit WebGL";
var SOFTWARE_RENDERERS = /swiftshader|llvmpipe|softpipe|microsoft basic render|apple software renderer/i;
function rendererName(gl) {
  const plain = String(gl.getParameter(gl.RENDERER));
  if (plain !== MASKED_RENDERER) {
    return plain;
  }
  const debug = gl.getExtension("WEBGL_debug_renderer_info");
  return debug === null ? plain : String(gl.getParameter(debug.UNMASKED_RENDERER_WEBGL));
}
function isSoftwareRenderer(name) {
  return SOFTWARE_RENDERERS.test(name);
}

// src/scenes/warmup.ts
import Phaser15 from "./vendor/phaser.js";

// src/warmup.ts
function warmUpDraws(texturesPerBatch) {
  const most = Math.max(1, Math.floor(texturesPerBatch));
  const batches = Array.from({ length: most }, (_, i) => ({ kind: "batch", textures: i + 1 }));
  return [...batches, { kind: "glow" }];
}
var WARM_UP_GLYPHS = "\xB7\u2013\u2026\u2192\u25A0\u25A1\u25CF\u25B2\u25C6";

// src/scenes/warmup.ts
var TARGET_KEY = "warm-up";
var TARGET_PX = 8;
var GLYPH_FONT_PX = 16;
var pixelKey = (i) => `${TARGET_KEY}-${String(i)}`;
function addPixel(textures, key) {
  const canvas = document.createElement("canvas");
  canvas.width = 1;
  canvas.height = 1;
  const context = canvas.getContext("2d");
  if (context !== null) {
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, 1, 1);
  }
  textures.addCanvas(key, canvas);
}
function spritesFor(scene, draw, pixels) {
  if (draw.kind === "batch") {
    return pixels.slice(0, draw.textures).map((key, i) => scene.make.image({ x: i % TARGET_PX, y: Math.floor(i / TARGET_PX) % TARGET_PX, key }, false));
  }
  const glowing = scene.make.image({ x: TARGET_PX / 2, y: TARGET_PX / 2, key: pixelKey(0) }, false);
  wearPickupGlow(glowing, 16777215);
  return [glowing];
}
function warmUpGlyphs() {
  const context = document.createElement("canvas").getContext("2d");
  if (context === null) {
    return;
  }
  for (const font of [UI_FONT, HEADING_FONT]) {
    context.font = `${String(GLYPH_FONT_PX)}px ${font}`;
    context.measureText(WARM_UP_GLYPHS);
  }
}
function warmUp(scene) {
  warmUpGlyphs();
  measureLabelFont(scene);
  const renderer = scene.renderer;
  if (!(renderer instanceof Phaser15.Renderer.WebGL.WebGLRenderer)) {
    return;
  }
  const draws = warmUpDraws(renderer.renderNodes.maxParallelTextureUnits);
  const most = Math.max(...draws.map((d) => d.kind === "batch" ? d.textures : 1));
  const pixels = Array.from({ length: most }, (_, i) => pixelKey(i));
  for (const key of pixels) {
    addPixel(scene.textures, key);
  }
  const target = scene.textures.addDynamicTexture(TARGET_KEY, TARGET_PX, TARGET_PX);
  if (target !== null) {
    for (const draw of draws) {
      const sprites = spritesFor(scene, draw, pixels);
      target.clear().draw(sprites).render();
      for (const sprite of sprites) {
        sprite.destroy();
      }
    }
  }
  for (const key of [TARGET_KEY, ...pixels]) {
    scene.textures.remove(key);
  }
}
function finishDrawing(renderer) {
  if (!(renderer instanceof Phaser15.Renderer.WebGL.WebGLRenderer)) {
    return;
  }
  const gl = renderer.gl;
  gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
}

// src/stutters.ts
var KEEP_EVENTS = 200;
var FRAMES_BEFORE = 3;
var LONG_FRAME_FACTOR = 2;
var LONG_FRAME_MIN_MS = 25;
var LATE_SNAPSHOT_TICKS = 2;
var KEEP_SCRIPTS = 3;
var mostlyIn = (from, to, spanFrom, spanTo) => Math.min(to, spanTo) - Math.max(from, spanFrom) > (to - from) / 2;
var tenth = (ms) => Math.round(ms * 10) / 10;
function slowestScripts(list) {
  const scripts = /* @__PURE__ */ new Map();
  for (const script of list) {
    scripts.set(script.what, (scripts.get(script.what) ?? 0) + script.ms);
  }
  return [...scripts].map(([what, ms]) => ({ what, ms: tenth(ms) })).sort((x, y) => y.ms - x.ms).slice(0, KEEP_SCRIPTS);
}
function joinScripts(a, b) {
  return {
    ms: tenth(a.ms + b.ms),
    blockingMs: tenth(a.blockingMs + b.blockingMs),
    layoutMs: tenth(a.layoutMs + b.layoutMs),
    renderMs: tenth(a.renderMs + b.renderMs),
    scripts: slowestScripts([...a.scripts, ...b.scripts])
  };
}
function fileName(url) {
  const path = url.split(/[?#]/)[0] ?? "";
  const file = path.split("/").at(-1) ?? "";
  return file === "" && path.includes("://") ? "page" : file;
}
function scriptName(script) {
  const where = [fileName(script.sourceURL), script.sourceFunctionName].filter((s) => s !== "").join(" ");
  const invoker = script.invoker.replace(/\S+:\/\/\S+/g, fileName);
  return where === "" || where === invoker ? invoker : `${invoker} (${where})`;
}
var UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function textureName(key, canvas) {
  return canvas && UUID.test(key) ? "text" : key;
}
var StutterRecorder = class {
  recorded = [];
  /** The last frames and their marks, oldest first; the last is the frame running now. */
  recent = [];
  total = /* @__PURE__ */ new Map();
  times = new FrameTimes();
  frameCount = 0;
  started = false;
  startedAt = 0;
  skipNext = false;
  lastSnapshotAt;
  /** The most ticks any other moving thing was drawn past its newest snapshot, since that snapshot. */
  beyondTicks = 0;
  hiddenNow = false;
  lastFrameEnd = 0;
  /** The time span of the last skipped frame, such as a hidden page's gap: the browser's slow frames inside it are no stutter. */
  skippedFrom = 0;
  skippedTo = 0;
  /**
   * The browser's slow frames that came before their frame was judged and
   * were not long on their own. Only the very next frame() can take them, and
   * only if it is long; otherwise they are dropped.
   */
  pending = [];
  maxFlyTicks;
  /** maxFlyTicks is how far past its newest snapshot a ship flies on before it holds. */
  constructor(maxFlyTicks) {
    this.maxFlyTicks = maxFlyTicks;
  }
  /** The events kept, oldest first. The same array every time, so reading it copies nothing. */
  get events() {
    return this.recorded;
  }
  /** Starts recording once play starts, at now, so the boot's own frames don't count. */
  start(now2) {
    this.started = true;
    this.startedAt = now2;
    this.lastFrameEnd = now2;
    this.skipNext = true;
    this.recent.length = 0;
    this.recent.push({ ms: 0, marks: /* @__PURE__ */ new Map() });
  }
  /** Notes that the page was hidden or shown: a hidden page draws no frames, and that gap isn't a stutter. */
  setHidden(hidden) {
    this.hiddenNow = hidden;
    this.skipNext = true;
    this.lastSnapshotAt = void 0;
    this.skippedFrom = this.lastFrameEnd;
    this.skippedTo = Infinity;
  }
  /** Counts something that happened in the frame running now, such as "text 37x8". */
  mark(what) {
    const marks = this.recent.at(-1)?.marks;
    if (!this.started || marks === void 0) {
      return;
    }
    marks.set(what, (marks.get(what) ?? 0) + 1);
    const space = what.indexOf(" ");
    const kind = space < 0 ? what : what.slice(0, space);
    this.total.set(kind, (this.total.get(kind) ?? 0) + 1);
  }
  /**
   * Ends the frame that ran for ms, until now, and starts the next. One much
   * longer than the average of the second before it is recorded, with the
   * marks of the frames up to it.
   */
  frame(ms, now2) {
    const running = this.recent.at(-1);
    if (!this.started || running === void 0) {
      return;
    }
    const averageMs = this.times.average;
    this.frameCount++;
    running.ms = ms;
    this.lastFrameEnd = now2;
    const skip = this.skipNext;
    this.skipNext = false;
    if (skip) {
      this.skippedFrom = now2 - ms;
      this.skippedTo = now2;
    } else {
      this.times.add(ms, now2);
    }
    if (!skip && this.isLong(ms, averageMs)) {
      const frames = this.recent.map((f) => ({ ms: tenth(f.ms), marks: Object.fromEntries(f.marks) }));
      const browser = this.takeSlowFrames(now2 - ms, now2);
      this.add({ kind: "longFrame", at: tenth(now2), ms: tenth(ms), averageMs: tenth(averageMs), frames, ...browser === void 0 ? {} : { browser } });
      for (const e of this.recorded) {
        if (e.kind === "lateSnapshot" && e.at - e.gapMs < now2 && e.at > now2 - ms) {
          e.longFrameMs = Math.max(e.longFrameMs ?? 0, Math.min(e.gapMs, tenth(ms)));
        }
      }
    }
    this.pending.length = 0;
    const next = this.recent.length >= FRAMES_BEFORE ? this.recent.shift() : void 0;
    if (next === void 0) {
      this.recent.push({ ms: 0, marks: /* @__PURE__ */ new Map() });
      return;
    }
    next.ms = 0;
    next.marks.clear();
    this.recent.push(next);
  }
  /** Takes the slow frames the browser reported from..to before the long frame they belong to was recorded, joined into one. */
  takeSlowFrames(from, to) {
    let browser;
    const join = (b) => {
      browser = browser === void 0 ? b : joinScripts(browser, b);
    };
    for (let i = this.recorded.length - 1; i >= 0; i--) {
      const e = this.recorded[i];
      if (e?.kind === "slowScript" && mostlyIn(e.at - e.ms, e.at, from, to)) {
        this.recorded.splice(i, 1);
        join({ ms: e.ms, blockingMs: e.blockingMs, layoutMs: e.layoutMs, renderMs: e.renderMs, scripts: e.scripts });
      }
    }
    for (const p of this.pending) {
      if (mostlyIn(p.from, p.to, from, to)) {
        join(p.browser);
      }
    }
    return browser;
  }
  /** Whether a frame of ms is a stutter, when the average frame is averageMs. */
  isLong(ms, averageMs) {
    return averageMs > 0 && ms > Math.max(LONG_FRAME_MIN_MS, averageMs * LONG_FRAME_FACTOR);
  }
  /** Notes that Auto took a step at now, with the frame rate, the display's rate and the game's own work that led to it (#601). */
  autoStep(why, now2) {
    if (this.started) {
      this.add({ kind: "autoQuality", at: tenth(now2), step: why.step, fps: tenth(why.fps), displayFps: tenth(why.displayFps), cpuMs: tenth(why.cpuMs) });
    }
  }
  /** Notes how many ticks past its newest snapshot a moving ship or enemy was drawn this frame. */
  beyond(ticks) {
    this.beyondTicks = Math.max(this.beyondTicks, ticks);
  }
  /** Notes a snapshot that arrived at now; one long after the last is recorded. */
  snapshot(now2, tickMs) {
    const last = this.lastSnapshotAt;
    this.lastSnapshotAt = now2;
    const beyond = this.beyondTicks;
    this.beyondTicks = 0;
    if (!this.started || this.hiddenNow || last === void 0 || now2 - last <= LATE_SNAPSHOT_TICKS * tickMs) {
      return;
    }
    const longFrameMs = this.recorded.reduce(
      (most, e) => e.kind === "longFrame" && e.at - e.ms < now2 && e.at > last ? Math.max(most, e.ms) : most,
      0
    );
    const gapMs = tenth(now2 - last);
    this.add({
      kind: "lateSnapshot",
      at: tenth(now2),
      gapMs,
      flownOnMs: tenth(Math.min(beyond, this.maxFlyTicks) * tickMs),
      heldMs: tenth(Math.max(0, beyond - this.maxFlyTicks) * tickMs),
      ...longFrameMs > 0 ? { longFrameMs: Math.min(gapMs, longFrameMs) } : {}
    });
  }
  /** Forgets the last snapshot, after a reconnect, so the wait for the first one isn't a late one. */
  reconnected() {
    this.lastSnapshotAt = void 0;
    this.beyondTicks = 0;
  }
  /**
   * Adds what the browser says took a slow frame's time to the long frame it
   * mostly lies in. One with no long frame yet is its own event when it is
   * long for this device; otherwise it waits for the next frame, which takes
   * it if that frame is long.
   */
  slowFrame(entry) {
    const end = entry.startTime + entry.duration;
    const skipped = entry.startTime >= this.skippedFrom && end <= this.skippedTo;
    if (!this.started || this.hiddenNow || entry.startTime < this.startedAt || skipped) {
      return;
    }
    const scripts = slowestScripts(entry.scripts.map((s) => ({ what: scriptName(s), ms: s.duration })));
    const browser = {
      ms: tenth(entry.duration),
      blockingMs: tenth(entry.blockingDuration),
      layoutMs: tenth(entry.styleAndLayoutStart > 0 ? end - entry.styleAndLayoutStart : 0),
      renderMs: tenth(entry.renderStart > 0 ? end - entry.renderStart : 0),
      scripts
    };
    const match = this.recorded.findLast((e) => e.kind === "longFrame" && mostlyIn(entry.startTime, end, e.at - e.ms, e.at));
    if (match !== void 0) {
      match.browser = match.browser === void 0 ? browser : joinScripts(match.browser, browser);
      return;
    }
    if (this.isLong(entry.duration, this.times.average)) {
      this.add({ kind: "slowScript", at: tenth(end), ...browser });
    } else {
      this.pending.push({ from: entry.startTime, to: end, browser });
    }
  }
  /** The report as of now, ms since the page opened. */
  report(context, now2) {
    return {
      report: "voidmarch stutters",
      sinceBootMs: Math.round(now2),
      context,
      frames: this.frameCount,
      totals: Object.fromEntries(this.total),
      events: [...this.recorded]
    };
  }
  add(event) {
    this.recorded.push(event);
    if (this.recorded.length > KEEP_EVENTS) {
      this.recorded.shift();
    }
  }
};
var REPORT_MAX_CHARS = 6e4;
var REPORT_FRAME_CHARS = 32;
function formatReport(report) {
  const { events, ...head } = report;
  const lines = events.map((e) => `  ${JSON.stringify(e)}`);
  let size = lines.reduce((sum, line) => sum + line.length + 2, 0);
  let dropped = 0;
  const top = () => JSON.stringify(dropped === 0 ? head : { ...head, droppedEvents: dropped }, null, 1).replace(/\n}$/, "");
  while (dropped < lines.length && top().length + size + REPORT_FRAME_CHARS > REPORT_MAX_CHARS) {
    size -= (lines[dropped]?.length ?? 0) + 2;
    dropped++;
  }
  const kept = lines.slice(dropped).join(",\n");
  return `${top()},
 "events": [${kept === "" ? "" : `
${kept}
 `}]
}`;
}
var REPORT_COPIED = "Debug report copied";
var REPORT_NOT_COPIED = "Could not copy the debug report";
async function copyText(text2, clipboard) {
  if (clipboard === void 0) {
    return false;
  }
  try {
    await clipboard.writeText(text2);
    return true;
  } catch {
    return false;
  }
}

// src/scenes/stutterhooks.ts
import Phaser16 from "./vendor/phaser.js";
var textRecorder;
function hookTexts(recorder) {
  const hooked = textRecorder !== void 0;
  textRecorder = recorder;
  if (hooked) {
    return;
  }
  const proto = Phaser16.GameObjects.Text.prototype;
  const updateText = Reflect.get(proto, "updateText");
  proto.updateText = function() {
    const text2 = updateText.call(this);
    textRecorder?.mark(`text ${String(Math.round(this.width))}x${String(Math.round(this.height))}`);
    return text2;
  };
}
function hookGl(gl, recorder) {
  const methods = gl;
  const count = (name, what) => {
    const original = methods[name];
    if (original === void 0) {
      return;
    }
    methods[name] = (...args) => {
      recorder.mark(what);
      return original.apply(gl, args);
    };
  };
  count("texImage2D", "upload");
  count("texSubImage2D", "upload");
  count("createProgram", "shader");
}
function hookStutters(scene, recorder) {
  hookTexts(recorder);
  const renderer = scene.renderer;
  if (renderer instanceof Phaser16.Renderer.WebGL.WebGLRenderer) {
    hookGl(renderer.gl, recorder);
  }
  scene.sys.events.on(Phaser16.Scenes.Events.ADDED_TO_SCENE, (object) => {
    recorder.mark(`add ${object.type}`);
  });
  scene.textures.on(Phaser16.Textures.Events.ADD, (key, texture) => {
    recorder.mark(`texture ${textureName(key, texture instanceof Phaser16.Textures.CanvasTexture)}`);
  });
  document.addEventListener("visibilitychange", () => {
    recorder.setHidden(document.hidden);
  });
  if (typeof PerformanceObserver !== "undefined" && PerformanceObserver.supportedEntryTypes.includes("long-animation-frame")) {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        recorder.slowFrame(entry);
      }
    }).observe({ type: "long-animation-frame" });
  }
}

// src/scenes/sandbox.ts
var PARALLAX = [0.05, 0.15, 0.3];
var CAMERA_LERP = 0.15;
var CANVAS_RENDERER = "canvas";
var cssColor2 = (color) => `#${color.toString(16).padStart(6, "0")}`;
var CROSSHAIR_EDGE = edgeCells(CROSSHAIR_CELLS);
var PAGE_HUD = ["#hud-panel", "#hud-cards", "#hud-gauge", "#captain"];
var BLOOM_BLUR = 3;
var BLOOM_THRESHOLD = 0.55;
var BLOOM_BLUR_STEPS = 4;
var BLOOM_AMOUNT = 0.6;
var VIGNETTE = { x: 0.5, y: 0.5, radius: 0.9, strength: 0.35 };
var VIGNETTE_KEY = "vignette";
var VIGNETTE_SIZE = 256;
var EFFECT_ZOOM = 2;
var BAKED_GLOW_SCALE = 0.5;
var BLOOM_SCALE = 0.5;
var HUD_REFRESH_MS = 250;
var HIT_SPARKS = 5;
var SHARD_TINT = 16765562;
var HUD_FONT_PX = 12;
var HUD_MARGIN_PX = 8;
var DOWN_PANEL_FONT_PX = 14;
var DOWN_PANEL_PADDING_X = 12;
var DOWN_PANEL_PADDING_Y = 8;
var DOWN_PANEL_Y = 0.8;
var BLOOM_CHECK_FRAME = 30;
var KEY_HINT = "F1 help \xB7 F2 settings";
var PART_KEY_SLOTS = /* @__PURE__ */ new Map([
  ["Digit1", "weapon"],
  ["Digit2", "engine"],
  ["Digit3", "shield"]
]);
var SandboxScene = class extends Phaser17.Scene {
  sim = sandbox();
  world;
  backgrounds = [];
  backgroundFrame = 0;
  /** The background's tint now, fading toward the ring the ship is in (#136). */
  backgroundTint = 16777215;
  ships;
  pickups;
  /** The HUD's page elements (#91): the gauge, the panel and the toasts. */
  hudView = new HudView((kind, part) => {
    this.fitPart(kind, part);
  });
  /** Whether the text HUD shows frames per second: F3 on a development server (#91, decision 2). */
  showFps = false;
  /** The own ship's loadout as last drawn, so any change redraws it. */
  shownLoadout = "";
  ship;
  net;
  victoryScreen = new VictoryScreen();
  settingsScreen = new SettingsScreen(
    (row, how) => {
      this.setOption(row.id, how);
    },
    () => this.copyReport()
  );
  squadronScreen = new SquadronScreen();
  /** Shown while another tab of the same player plays (#353). */
  elsewhereScreen = new ElsewhereScreen();
  /** The intro screen (#193), from the first visit's front door (#227) and from F1. */
  introScreen;
  /** Tells the front door the game is up. */
  ready;
  early;
  /** The season so far on the join screen, and above the down panel while down or while Tab is held (#167). */
  standingsJoin = new StandingsPanel("#standings-join");
  standingsDown = new StandingsPanel("#standings-down");
  standingsHeld = false;
  /** A phone held upright, where the page shows only the rotate notice. */
  portrait = window.matchMedia("(orientation: portrait)");
  /** Twin-stick touch controls on a tablet (#180). */
  touchOn = touchMode((query) => window.matchMedia(query).matches, window.location.search);
  touch = new TouchControls();
  touchView;
  touchButtonRects = [];
  /** Where the mission arrow's tip was last drawn, in canvas pixels. */
  missionArrowTip;
  /** Whether the left button went down on the fullscreen switch, which neither fires nor keeps the mouse (#408). */
  switchPressed = false;
  /** The safe area's insets in canvas pixels, read on resize (#180, #442, #549). */
  insets = { top: 0, right: 0, bottom: 0, left: 0 };
  /** The page's HUD boxes the edge arrows keep clear of, in canvas pixels, read when they change size, when a part shows or hides, and on resize. */
  pageHudBoxes = [];
  /** What each edge arrow's label and arrow cover now, in canvas pixels. */
  edgeArrowBoxes = /* @__PURE__ */ new Map();
  maps;
  /** The sector edges near the view (#99) and the closed ones' shade (#123), with the frontier and the sectors they were drawn for (#265). */
  sectorLines;
  closedLayer;
  closedDrawn = -1;
  sectorsDrawn = "";
  /** The force field on the closed sectors' edge (#127): its sides, its layer, drawn every frame, and its zaps. */
  closedSides = [];
  fieldLayer;
  fieldGlow;
  lastZap = Number.NEGATIVE_INFINITY;
  fieldZaps = 0;
  projectileSprites = [];
  /** Enemy bullets fly on their own layer, above the players' shots, so enemy fire stands out (#36). */
  enemyFire;
  muzzleFlash;
  puff;
  bloom;
  bloomBlur;
  /** Set where the bloom draws the world black, so it stays off (#180). */
  bloomBroken = false;
  /** The vignette as an overlay on the HUD camera, over the bloomed world (#143). */
  vignette;
  hudCamera;
  hud;
  versionText;
  versionLabel;
  /** The key hint alone, never drawn: the HUD's lines are right-aligned, so the hint's own width places the build beside it. */
  keyHintMeasure;
  bossBar;
  missionArrow;
  /** The crosshair drawn while the mouse is kept in the window (#408). */
  crosshairView;
  /** Where the crosshair is on the screen while the mouse is locked, else undefined. */
  crosshair;
  /** Where the cursor was when the lock was asked for: the crosshair starts there. */
  lockStart;
  missionLabel;
  attackLabel;
  helpLabel;
  /** The announcement banner, a page element over everything (#272, decision 3). */
  announcement = new AnnouncementView();
  announcedMission;
  /** Whether this page told of a mission yet. */
  missionTold = false;
  /** The new version's announcement shows until the page reloads (#462). */
  newVersion = false;
  /** When the announcement showing ends, or undefined while none shows. */
  announcementUntil;
  downPanel;
  /** The gray line under the down panel: J without a respawn charge (#433). */
  downPanelHint;
  /** Whether the ship was down last frame and was respawned since, to count revives. */
  wasDown = false;
  respawned = false;
  revives = 0;
  moveKeys;
  effects = true;
  /** The effects the player picked in the settings, or undefined to leave them to the renderer (#234). */
  effectsPicked;
  /** Whether `?effects=0` turned the effects off for this visit, until the player changes the Effects row. */
  effectsOffAsked = false;
  /** Whether WebGL draws in software, where effects start off (#234). */
  softwareRenderer = false;
  /** The graphics card, as WebGL names it, or `canvas` without WebGL: Auto's steps hold for one card (#601, decision 11). */
  rendererLabel = CANVAS_RENDERER;
  /** The steps Auto took in this browser (#601). */
  autoSteps = { resolution: false, effects: false };
  /** The resolution the canvas draws at, for the window fit in main.ts; undefined until the scene is made. */
  drawn;
  /** Judges whether the game is slow, to turn things on Auto down (#601). */
  autoQuality = new AutoQuality();
  displayRate;
  /** When Phaser's step started, and the game's own work in the last frame, in ms (#601, decision 8). */
  stepStartedAt = 0;
  cpuMs = 0;
  /** `?slow=30`: on a development server, the game counts as running at that rate, on a graphics card (#601). */
  askedSlowFps;
  pretendingSlow = false;
  /** WebGL's limits and the page's errors in the HUD, with `?diag=1` (#180). */
  diagnostics;
  shotsFired = 0;
  hudUpdatedAt = 0;
  debug;
  /** Brings window.voidmarch up to date at the end of a frame, once something has read it (#264). */
  refreshDebug;
  frameTimes = new FrameTimes();
  /** The game time the frames have been given so far, in ms. */
  gameMs = 0;
  /** Long frames and late snapshots, for F9's debug report (#481). */
  stutters = new StutterRecorder(MAX_EXTRAPOLATION_TICKS);
  lastFrameAt = 0;
  /** The screen open when the recorder last heard, so it hears of each change. */
  markedScreen = "";
  /** The toast after copying the debug report, and when it goes. */
  reportToast;
  mapsDrawnAt = -Infinity;
  displaySettings;
  gpuTimer;
  weaponFrames = new WeaponAnimator(weaponTiming("autoCannon"));
  audioSettings;
  audio;
  /** Closes the drop-up a tap of 1, 2 or 3 showed (#259). */
  partList = new PartListTimer();
  /** The one-time hints (#410): which one shows, and their boxes on the page. */
  hints = new Hints(loadHints(), (saved) => {
    saveHints(saved);
  });
  hintView;
  /** The boss captains' lines (#417): which one shows, its box on the page, and whether the player wants them. */
  captainTalk = new CaptainTalk();
  captainBox;
  captainShown;
  captainSyllables = 0;
  taunts = loadTaunts();
  /** The slot the callout showing points at. */
  calloutSlot;
  /** Time played online, for the map's hint, and what the hints' moments remember from the last frame (#606). */
  playMs = 0;
  hintMemo = NO_HINT_MEMO;
  /** The hints whose first step is done, which then have other words (#606, decision 34). */
  hintSecondSteps = [];
  /** The shots fired as the hints last looked, for the gun's hint. */
  hintShots = 0;
  /** Whether the fire button is held, and the force field zaps the ship, this frame. */
  fireHeld = false;
  zapping = false;
  /** The news shown on this page, for the E2E tests. */
  bannersShown = [];
  constructor(options) {
    super("sandbox");
    this.introScreen = options.intro;
    this.ready = options.ready;
    this.early = options.early;
    this.versionText = options.versionLabel;
    this.displayRate = options.displayRate;
    this.introScreen.onClose(() => {
      if (this.squadronScreen.open) {
        this.squadronScreen.focusPick();
      }
    });
  }
  create() {
    this.sim.controlMode = loadControlMode();
    this.audioSettings = loadAudioSettings();
    this.displaySettings = loadDisplaySettings();
    this.audio = new ShipAudio(this, this.audioSettings, (what) => {
      this.stutters.mark(what);
    });
    this.world = this.add.layer();
    this.createBackgrounds();
    this.createScenery();
    const pickupLayer = this.add.layer();
    this.world.add(pickupLayer);
    this.pickups = new PickupsView(this, pickupLayer);
    this.ships = this.add.container(0, 0);
    this.world.add(this.ships);
    this.ship = new ShipView(this, this.ships, this.sim.ship.x, this.sim.ship.y);
    this.createProjectiles();
    this.createParticles();
    this.createCameras();
    this.timeGpu();
    this.checkBloom();
    this.createInput();
    if (this.touchOn) {
      this.createTouch();
    } else {
      this.touchView = new TouchView(this, (object) => {
        this.cameras.main.ignore(object);
      });
    }
    const asked = new URLSearchParams(window.location.search);
    const view = loadViewSettings();
    if (view.snapRotation) {
      this.sim.setRotationSnap(ROTATION_SNAP_STEPS);
    }
    const renderer = this.renderer;
    this.rendererLabel = renderer instanceof Phaser17.Renderer.WebGL.WebGLRenderer ? rendererName(renderer.gl) : CANVAS_RENDERER;
    this.softwareRenderer = renderer instanceof Phaser17.Renderer.WebGL.WebGLRenderer && isSoftwareRenderer(this.rendererLabel);
    this.effectsPicked = view.effects;
    const slow = Number(asked.get("slow"));
    this.askedSlowFps = slow > 0 ? slow : void 0;
    this.game.events.on(Phaser17.Core.Events.PRE_STEP, () => {
      this.stepStartedAt = performance.now();
    });
    this.game.events.on(Phaser17.Core.Events.POST_RENDER, () => {
      this.cpuMs = performance.now() - this.stepStartedAt;
    });
    const sizedFor = drawnResolution(this.displaySettings.resolution, loadAutoSteps(Date.now(), void 0));
    this.autoSteps = loadAutoSteps(Date.now(), this.rendererLabel);
    this.drawn = drawnResolution(this.displaySettings.resolution, this.autoSteps);
    if (this.drawn !== sizedFor) {
      window.dispatchEvent(new Event("resize"));
    }
    this.effectsOffAsked = asked.get("effects") === "0";
    if (!this.effectsShown()) {
      this.setEffects(false);
    }
    if (asked.get("diag") === "1") {
      this.diagnostics = new Diagnostics(renderer instanceof Phaser17.Renderer.WebGL.WebGLRenderer ? renderer.gl : void 0, this.game.canvas);
    }
    this.applyLoadout();
    this.hintView = new HintView(this.touchOn, this.displaySettings.pointerLock, (kind) => {
      this.hudView.show(kind);
    });
    this.captainBox = new CaptainBox();
    this.resize();
    this.scale.on(Phaser17.Scale.Events.RESIZE, (_game, _base, _display, previousWidth, previousHeight) => {
      this.keepCrosshairInPlace(previousWidth, previousHeight);
      this.resize();
    });
    this.startNetPlay();
    this.debug = {
      ready: true,
      scene: this.scene.key,
      ship: { x: 0, y: 0, angle: 0, thrusting: false },
      shipOnCanvas: { x: 0, y: 0 },
      versionLabel: void 0,
      hudText: { x: 0, y: 0, width: 0, height: 0 },
      loadout: this.sim.ship.loadout,
      damage: "fullHealth",
      shield: 0,
      shieldShown: false,
      rotationSnap: 0,
      controlMode: this.sim.controlMode,
      effects: this.effects,
      softwareRenderer: this.softwareRenderer,
      projectiles: 0,
      ownShards: 0,
      shakes: 0,
      unlocks: {},
      pickups: [],
      droppedParts: [],
      droppedOnMap: 0,
      shotsFired: 0,
      simTicks: 0,
      zoom: 1,
      view: { x: 0, y: 0, width: 0, height: 0 },
      fps: 0,
      layerTextures: this.registry.get("layerTextures") ?? [],
      frameMs: { average: 0, worst: 0 },
      gameMs: 0,
      stutters: [],
      debugReport: void 0,
      fpsCap: false,
      cssPixels: false,
      resolution: "auto",
      autoLow: false,
      autoSteps: { resolution: false, effects: false },
      autoQuality: { fps: void 0, displayFps: 0, cpuMs: void 0, full: false, pending: false },
      pixelPerfect: true,
      gpuMs: void 0,
      weaponFrame: 0,
      audio: {
        sound: 0,
        music: 0,
        locked: true,
        backend: "none",
        musicPlace: "home",
        playingMusic: null,
        musicVolume: 0,
        engineVolume: 0,
        effectsPlayed: 0,
        lastShotVolume: 0,
        fadingMusic: 0
      },
      net: { status: "offline", playerId: void 0, others: [], delayTicks: 0, targetDelayTicks: 0, welcomes: 0 },
      enemies: [],
      enemiesGone: [],
      enemiesDestroyed: 0,
      lastEnemyDestroyed: void 0,
      enemyFireGlow: false,
      field: { distance: null, zaps: 0, dots: 0 },
      hitsTaken: 0,
      rams: 0,
      downed: false,
      revive: 0,
      canRespawn: false,
      downLabel: void 0,
      reviveBar: void 0,
      revives: 0,
      downPanel: void 0,
      respawnCharges: 0,
      notice: void 0,
      notices: { said: 0, recent: [] },
      hud: { panel: [], toasts: [], cards: [] },
      squadron: "",
      squadronScreen: false,
      victoryScreen: false,
      settingsScreen: false,
      pointerLocked: false,
      fullscreen: void 0,
      crosshair: void 0,
      introScreen: false,
      hint: void 0,
      hintsShown: [],
      captain: void 0,
      captainLines: [],
      captainSyllables: 0,
      bannersShown: [],
      standings: { join: 0, down: 0 },
      touch: this.touchOn,
      touchButtons: [],
      touchSticks: [],
      touchFiring: false,
      mapOpen: false,
      openRings: 0,
      openedSectors: [],
      mapLayout: { x: 0, y: 0, scale: 0 },
      boss: void 0,
      sector: "",
      mission: void 0,
      missionArrowTip: void 0,
      edgeArrows: [],
      edgeArrowBoxes: [],
      hudBoxes: [],
      worldEvent: void 0,
      lastClear: void 0,
      clearedSectors: [],
      missionBanner: void 0,
      missionBannerFont: "",
      derelicts: [],
      rescues: 0,
      teleports: 0,
      departing: 0
    };
    this.refreshDebug = publishDebugState(() => this.debugState());
    hookStutters(this, this.stutters);
    warmUp(this);
    this.readyAfterFirstFrame();
  }
  /**
   * Ends the loading strip, and says hello to the server (#560), once the
   * GPU has drawn the first frame (#471): it builds the shaders of all that
   * is on screen from the start, so play doesn't. The bloom draws in it even
   * with Effects off, so turning them on builds nothing.
   */
  readyAfterFirstFrame() {
    if (this.bloom !== void 0) {
      this.bloom.active = !this.bloomBroken;
    }
    this.game.events.once(Phaser17.Core.Events.POST_RENDER, () => {
      finishDrawing(this.renderer);
      this.setEffects(this.effects);
      this.ready();
      this.net?.start();
      this.stutters.start(performance.now());
      this.autoQuality.start();
    });
  }
  update(time, deltaMs) {
    this.frameTimes.add(deltaMs, time);
    this.gameMs += deltaMs;
    this.markFrame();
    if (this.pointerLocked && !this.lockWanted) {
      document.exitPointerLock();
    }
    this.drawCrosshair();
    const input = this.readInput();
    this.fireHeld = input.fire;
    const events = this.sim.advance(deltaMs / 1e3, input, this.net?.squadmateDistance, this.net?.friendDistance);
    this.burstExpired(events);
    const net = this.net?.update(events);
    if (loadoutKey(this.sim.ship.loadout) !== this.shownLoadout) {
      this.applyLoadout();
    }
    this.openVictoryIfDue();
    this.updateStandings();
    this.drawTouch();
    this.diagnostics?.check();
    this.drawShip(events);
    this.countRevive();
    this.updateDownPanel();
    if (net !== void 0) {
      this.showHits(net);
    }
    this.drawProjectiles();
    this.updatePartList();
    this.playEffects(events);
    this.audio.update(this.sim.ship, events);
    this.scrollBackgrounds(time, deltaMs);
    this.bossBar.show(bossBar(this.net?.bosses ?? [], this.sim.ship.x, this.sim.ship.y));
    this.audio.setMusicPlace(musicPlace(sectorName(this.sim.ship.x, this.sim.ship.y), this.victoryScreen.open));
    this.drawMissionArrow();
    this.drawMaps();
    this.drawSectors();
    this.drawField(time);
    if (this.net?.status === "online" && !this.screenOpen && !this.squadronScreen.open) {
      this.net.play(deltaMs);
    }
    this.announceMission(time);
    this.updateCaptain();
    this.updateHints(deltaMs);
    this.hudView.cover(this.maps.open, this.screenOpen || this.squadronScreen.open || this.sim.downed);
    this.drawCaptain();
    if (time - this.hudUpdatedAt > HUD_REFRESH_MS) {
      this.hudUpdatedAt = time;
      this.updateHud();
    }
    const captainMoved = this.captainBox.takeShown();
    if (this.hudView.takeShown() || captainMoved) {
      this.readPageHud();
      this.drawMissionArrow();
    }
    this.refreshDebug();
  }
  /**
   * Announces in the middle of the screen, one after another: a finished
   * mission, then the squadron's new one whenever it starts or changes (#101).
   */
  announceMission(time) {
    const net = this.net;
    if (net === void 0 || this.newVersion) {
      return;
    }
    const mission = net.mission;
    if (!missionNewsWaits(this.missionTold, this.introScreen.open)) {
      if (mission !== void 0 && mission !== this.announcedMission) {
        net.banners.push(net.missionNews(mission));
        this.missionTold = true;
      }
      this.announcedMission = mission;
    }
    if (this.announcementUntil !== void 0 && time <= this.announcementUntil) {
      return;
    }
    const next = net.banners.shift();
    if (next !== void 0) {
      this.announcement.show(next);
      this.bannersShown.push(next.join("\n"));
      this.announcementUntil = time + MISSION_BANNER_MS;
    } else if (this.announcementUntil !== void 0) {
      this.announcement.hide();
      this.announcementUntil = void 0;
    }
  }
  /** A captain talked (#417): the line waits for its turn, unless the player turned them off or this client doesn't know it. */
  captainSpoke(spoke) {
    const line = this.taunts ? captainLine(spoke, fromEnemyKind(spoke.kind)) : void 0;
    if (line !== void 0) {
      this.captainTalk.say(line, babble(line.text, line.fleet, line.pitch, Math.random), performance.now(), this.captainDistance(spoke.captain));
    }
  }
  /** How far the boss of captain is from the ship. */
  captainDistance(captain) {
    const boss = this.net?.bosses.find((b) => b.captain === captain);
    return boss === void 0 ? Infinity : Math.hypot(boss.x - this.sim.ship.x, boss.y - this.sim.ship.y);
  }
  /** Steps the captain's line and plays its babble (#417): it starts after the news and the hints, and never under a screen or a part list. */
  updateCaptain() {
    const news = this.announcementUntil !== void 0 || (this.net?.banners.length ?? 0) > 0 || this.newVersion || this.hintView.text !== void 0;
    const { shown, stopped, sounds } = this.captainTalk.step(performance.now(), { covered: this.captainCovered, news });
    this.captainShown = shown;
    if (stopped !== void 0) {
      this.audio.stopCaptain(stopped);
    }
    for (const sound of sounds) {
      if (shown !== void 0 && this.audio.captainSyllable(shown.line.fleet, sound)) {
        this.captainSyllables++;
      }
    }
  }
  get captainCovered() {
    return this.screenOpen || this.squadronScreen.open || this.hudView.dropOpen !== void 0 || this.touchOn && this.portrait.matches;
  }
  /** Draws the captain's box (#417), after the gauge beside it showed or hid. */
  drawCaptain() {
    const downPanel = this.sim.downed ? canvasBox(this.downPanel).x / this.cssRatio() : void 0;
    this.captainBox.show(this.captainShown, this.captainCovered, downPanel);
  }
  /**
   * The one-time hints (#410): their moments, what the player did, and the
   * hint to show, never before the squadron and so its mission's news is
   * known, nor with a banner, a screen, the down panel, the
   * standings Tab shows, the rotate notice or a part list, which a callout
   * would cover.
   */
  updateHints(deltaMs) {
    const net = this.net;
    const blocked = net !== void 0 && (net.status !== "online" || net.squadronInfo === void 0) || this.screenOpen || this.squadronScreen.open || this.sim.downed || this.announcementUntil !== void 0 || this.newVersion || this.hudView.dropOpen !== void 0 || this.standingsHeld || this.captainShown !== void 0 || this.touchOn && this.portrait.matches;
    if (net?.status === "online") {
      this.reportHintMoments(net, blocked, deltaMs);
    } else if (net !== void 0) {
      this.hintMemo = { ...this.hintMemo, hullHits: net.hullHitsPastShield };
    }
    const gun = gunMoment({ fireHeld: this.fireHeld, downed: this.sim.downed, weapon: this.sim.ship.loadout.weapon, shots: this.shotsFired }, this.hintShots);
    this.hintShots = this.shotsFired;
    if (gun.due) {
      this.hints.due("gun");
    }
    if (gun.done) {
      this.hints.doneOnceRead("gun");
    }
    const shown = this.hints.step(deltaMs, blocked);
    this.hintView.show(shown, shown !== void 0 && this.hintSecondSteps.includes(shown.id));
    const slot = shown === void 0 ? void 0 : calloutKind(shown.id);
    if (slot !== this.calloutSlot) {
      this.calloutSlot = slot;
      this.updateHudView();
    }
  }
  /** Tells the hints what came and what the player did this frame. */
  reportHintMoments(net, blocked, deltaMs) {
    const { ship } = this.sim;
    const view = this.cameras.main.worldView;
    if (!blocked) {
      this.playMs += deltaMs;
    }
    const distance = (p) => Math.hypot(p.x - ship.x, p.y - ship.y);
    const moments = hintMoments(
      {
        playMs: this.playMs,
        mapOpen: this.maps.open,
        pickupOnScreen: anyOnScreen(
          this.pickups.items.filter((p) => net.canTake(p)),
          view
        ),
        partsCollected: net.partsCollected,
        hullHitsPastShield: net.hullHitsPastShield,
        frontShield: ship.loadout.shield === "front",
        friends: net.friendShips.map((f) => ({
          id: f.id,
          damage: f.damage,
          onScreen: anyOnScreen([f], view),
          near: !this.sim.downed && distance(f) <= REVIVE_RADIUS
        })),
        ships: net.derelictList.map((d) => ({ id: d.id, held: d.held, onScreen: anyOnScreen([d], view), distance: distance(d) })),
        shipsSaved: net.shipsSaved,
        respawnCharges: net.respawnCharges,
        chargesEarned: net.chargesEarned,
        squadmateOnline: net.squadmateOnline,
        respawnsBeside: net.respawnsBeside,
        zapping: this.zapping,
        dreadnoughtAwake: net.frontier.opened.size > 0,
        missionArrow: this.missionArrowTip !== void 0,
        attackShown: net.shownEvent?.kind === WorldEventKind.ATTACK,
        here: sectorName(ship.x, ship.y),
        mission: net.mission,
        cleared: net.clearedSectors,
        enemiesDestroyed: net.enemiesDestroyed,
        choosesParts: choosesParts(net.unlocks)
      },
      this.hintMemo
    );
    this.hintMemo = moments.memo;
    this.hintSecondSteps = moments.secondStep;
    for (const id of moments.due) {
      this.hints.due(id, "", moments.atOnce.includes(id));
    }
    for (const id of moments.done) {
      this.hints.done(id);
    }
    for (const id of moments.over) {
      this.hints.over(id);
    }
    for (const part of net.newParts.splice(0)) {
      const callout = newPartCallout(part, net.unlocks);
      if (callout !== void 0) {
        this.hints.due(callout.id, callout.part);
      }
    }
    const open = this.hudView.dropOpen;
    if (open !== void 0) {
      this.hints.done(calloutFor(open));
      this.hints.doneIfShown("parts");
    }
  }
  /**
   * The arrows at the screen's edge, each saying what it points at (#606):
   * gold toward the squadron's mission (#101), red toward an attack and
   * light blue toward a ship that needs help (#102), each while the ship is
   * elsewhere; only the event's toward an event in the mission's sector
   * (#409).
   */
  drawMissionArrow() {
    const g = this.missionArrow.clear();
    const event = this.net?.shownEvent;
    const mission = goldArrowSector(this.net?.mission, event);
    const hud = this.hudBoxes();
    this.missionArrowTip = this.drawArrow(g, this.missionLabel, mission === void 0 ? void 0 : { sector: mission, label: missionArrowLabel(mission), color: MISSION_COLOR }, hud);
    const arrow = event === void 0 ? void 0 : { sector: event.sector, ...eventArrow(event) };
    this.drawArrow(g, this.attackLabel, arrow?.color === EVENT_COLOR ? arrow : void 0, hud);
    this.drawArrow(g, this.helpLabel, arrow?.color === HELP_COLOR ? arrow : void 0, hud);
  }
  /** What the edge arrows keep clear of, in canvas pixels: the buttons, the page's HUD, the minimap and the text at the bottom right (#606, after the test of #611). */
  hudBoxes() {
    const version = this.versionLabel?.visible === true && this.versionLabel.text !== "" ? [canvasBox(this.versionLabel)] : [];
    return [...this.touchButtonRects, ...this.pageHudBoxes, ...this.maps.minimapBoxes(), canvasBox(this.hud), ...version];
  }
  /** Reads where the page's HUD sits, in canvas pixels: the panel, the squadmates' cards and the part slots with the bars. */
  readPageHud() {
    const toCanvas = this.scale.width / Math.max(1, window.innerWidth);
    this.pageHudBoxes = PAGE_HUD.flatMap((selector) => {
      const r = document.querySelector(selector)?.getBoundingClientRect();
      return r === void 0 ? [] : [{ x: r.left * toCanvas, y: r.top * toCanvas, width: r.width * toCanvas, height: r.height * toCanvas }];
    });
  }
  /** Draws one edge arrow toward a sector, with its label and color, clear of hud, and gives where its tip is, in canvas pixels. */
  drawArrow(g, label, target, hud) {
    const { width, height } = this.scale;
    const dpr = this.dpr();
    const margin = MISSION_ARROW_MARGIN_PX * dpr;
    const pointed = target === void 0 ? void 0 : missionArrow(this.sim.ship, target.sector, width, height, margin, this.insets);
    label.setVisible(pointed !== void 0);
    if (pointed === void 0 || target === void 0) {
      this.edgeArrowBoxes.delete(label);
      return void 0;
    }
    const size = MISSION_ARROW_SIZE_PX * dpr;
    label.setText(target.label).setFontSize(HUD_FONT_PX * dpr);
    const footprint = arrowFootprint(pointed.angle, size, MISSION_LABEL_OFFSET, label);
    const at2 = clearOfHud(pointed, arrowEdge(width, height, margin, this.insets), footprint, hud, EDGE_ARROW_STEP_PX * dpr, EDGE_ARROW_HUD_GAP_PX * dpr);
    this.edgeArrowBoxes.set(label, footprint(at2.x, at2.y));
    const tip = { x: at2.x + Math.cos(at2.angle) * size, y: at2.y + Math.sin(at2.angle) * size };
    const side = (turn) => ({ x: at2.x + Math.cos(at2.angle + turn) * size * 0.7, y: at2.y + Math.sin(at2.angle + turn) * size * 0.7 });
    const left = side(Math.PI / 2);
    const right = side(-Math.PI / 2);
    g.fillStyle(target.color, 1).fillTriangle(tip.x, tip.y, left.x, left.y, right.x, right.y);
    label.setPosition(at2.x - Math.cos(at2.angle) * size * MISSION_LABEL_OFFSET, at2.y - Math.sin(at2.angle) * size * MISSION_LABEL_OFFSET);
    return tip;
  }
  createBackgrounds() {
    this.backgrounds = keys.background.map((key, i) => {
      const layout = this.cache.json.get(keys.layerLayout(key));
      const texture = layout === void 0 ? void 0 : this.textures.get(keys.layerFrame(key));
      const pieces = layout !== void 0 && texture instanceof Phaser17.Textures.DynamicTexture ? { sheet: key, layout, texture } : void 0;
      const sprite = (pieces === void 0 ? this.add.tileSprite(0, 0, VIEW_WIDTH, VIEW_HEIGHT, key, 0) : this.add.tileSprite(0, 0, VIEW_WIDTH, VIEW_HEIGHT, pieces.texture)).setScrollFactor(0);
      this.world.add(sprite);
      return { sprite, factor: PARALLAX[i] ?? 0, pieces };
    });
  }
  createScenery() {
    this.sectorLines = this.add.graphics();
    this.world.add(this.sectorLines);
    this.closedLayer = this.add.graphics();
    this.world.add(this.closedLayer);
    this.fieldLayer = this.add.graphics().setBlendMode(Phaser17.BlendModes.ADD);
    this.world.add(this.fieldLayer);
    this.fieldGlow = new FieldGlow(this, this.world, this.fieldLayer);
    for (const rock of asteroidField()) {
      this.world.add(this.add.image(rock.x, rock.y, keys.asteroid).setRotation(rock.rotation).setFlipX(rock.flip));
    }
    this.world.add(this.add.sprite(0, 0, keys.planet).play(keys.planet));
  }
  /** Plays with others once the player has a name; without one it stays single-player. */
  startNetPlay() {
    const token = this.registry.get("token") ?? loadToken();
    if (token === void 0) {
      return;
    }
    const version = new VersionCheck({
      build: document.querySelector('meta[name="voidmarch-build"]')?.content ?? "",
      page: document,
      storage: () => window.sessionStorage,
      announce: () => {
        this.newVersion = true;
        this.announcement.show(NEW_VERSION_BANNER);
      },
      reload: () => {
        window.location.reload();
      },
      after: (ms, callback) => window.setTimeout(callback, ms),
      noticeMs: NEW_VERSION_NOTICE_MS
    });
    this.events.once(Phaser17.Scenes.Events.SHUTDOWN, () => {
      version.stop();
    });
    this.net = new NetPlay({
      scene: this,
      ships: this.ships,
      sim: this.sim,
      audio: this.audio,
      url: gameSocketUrl(window.location),
      token,
      format: wireFormatFrom(window.location.search),
      early: this.early,
      labelResolution: () => textResolution(this.cameras.main.zoom),
      onUnknownToken: () => {
        setTokenAside(token);
        window.location.reload();
      },
      onReplaced: () => {
        this.showElsewhere();
      },
      onBuild: (build) => {
        version.welcome(build);
      },
      squadronScreen: this.squadronScreen,
      pickups: this.pickups,
      onCaptain: (spoke) => {
        this.captainSpoke(spoke);
      },
      stutters: this.stutters
    });
    this.events.once(Phaser17.Scenes.Events.SHUTDOWN, () => this.net?.stop());
    const background = new BackgroundTicker(
      (deltaMs) => {
        this.stepHidden(deltaMs);
      },
      document,
      workerTimer(),
      () => performance.now()
    );
    background.start();
    this.events.once(Phaser17.Scenes.Events.SHUTDOWN, () => {
      background.stop();
    });
  }
  /**
   * One step while the tab is hidden: the ship coasts with nothing held, its
   * state goes to the server, and nothing is drawn. The ship stays in the
   * world, exposed (#57).
   */
  stepHidden(deltaMs) {
    const { pointerX, pointerY } = this.readInput();
    const idle = { up: false, down: false, left: false, right: false, pointerX, pointerY, fire: false };
    const events = this.sim.advance(deltaMs / 1e3, idle, this.net?.squadmateDistance, this.net?.friendDistance);
    this.burstExpired(events);
    this.net?.update(events);
    this.hintMemo = { ...this.hintMemo, hullHits: this.net?.hullHitsPastShield ?? this.hintMemo.hullHits };
    this.autoQuality.frame(deltaMs, 0, performance.now(), false);
    this.refreshDebug();
  }
  createProjectiles() {
    this.projectileSprites = this.sim.projectiles.items.map(() => {
      const sprite = this.add.sprite(0, 0, keys.projectile("autoCannon")).setVisible(false);
      this.world.add(sprite);
      return sprite;
    });
    this.enemyFire = this.add.layer();
    this.world.add(this.enemyFire);
  }
  createParticles() {
    this.muzzleFlash = this.add.particles(0, 0, keys.projectile("bigSpaceGun"), {
      frame: [2, 3, 4],
      lifespan: 120,
      speed: { min: 10, max: 40 },
      scale: { start: 0.35, end: 0 },
      alpha: { start: 0.9, end: 0 },
      blendMode: Phaser17.BlendModes.ADD,
      emitting: false
    });
    this.puff = this.add.particles(0, 0, keys.projectile("bigSpaceGun"), {
      frame: [6, 7, 8],
      lifespan: 260,
      speed: { min: 15, max: 60 },
      scale: { start: 0.4, end: 0 },
      alpha: { start: 0.8, end: 0 },
      blendMode: Phaser17.BlendModes.ADD,
      emitting: false
    });
    this.world.add([this.muzzleFlash, this.puff]);
  }
  /**
   * Bloom as Phaser's AddEffectBloom draws it, but with its threshold and
   * blur at half the screen's size (#143): the threshold in the halving
   * resample, and the blur added back by the blend, smoothly, with no
   * full-size pass between (#234).
   */
  createBloom(main) {
    if (!(this.renderer instanceof Phaser17.Renderer.WebGL.WebGLRenderer)) {
      return;
    }
    registerResample(this.renderer);
    registerSmallBlend(this.renderer);
    const bloom = main.filters.external.addParallelFilters();
    bloom.top.add(new Resample(main, BLOOM_SCALE, BLOOM_THRESHOLD));
    this.bloomBlur = bloom.top.addBlur(0, BLOOM_BLUR * BLOOM_SCALE, BLOOM_BLUR * BLOOM_SCALE, 1, 16777215, BLOOM_BLUR_STEPS);
    bloom.blend.blendMode = Phaser17.BlendModes.ADD;
    bloom.blend.amount = BLOOM_AMOUNT;
    this.bloom = bloom;
  }
  /**
   * The vignette the camera's filter used to draw, as one stretched image of
   * black at its darkness: the same look without a pass over every pixel.
   */
  createVignette() {
    if (!this.textures.exists(VIGNETTE_KEY)) {
      const canvas = document.createElement("canvas");
      canvas.width = VIGNETTE_SIZE;
      canvas.height = VIGNETTE_SIZE;
      canvas.getContext("2d")?.putImageData(new ImageData(new Uint8ClampedArray(vignetteImage(VIGNETTE_SIZE, VIGNETTE)), VIGNETTE_SIZE, VIGNETTE_SIZE), 0, 0);
      this.textures.addCanvas(VIGNETTE_KEY, canvas)?.setFilter(Phaser17.Textures.FilterMode.LINEAR);
    }
    return this.add.image(0, 0, VIGNETTE_KEY).setOrigin(0, 0);
  }
  createCameras() {
    const main = this.cameras.main;
    main.setBackgroundColor("#05030a");
    main.startFollow(this.ship.root, true, CAMERA_LERP, CAMERA_LERP);
    main.setRoundPixels(true);
    this.createBloom(main);
    this.vignette = this.createVignette();
    main.ignore(this.vignette);
    this.hud = this.add.text(8, 8, "", { fontFamily: UI_FONT, fontSize: "12px", color: "#d8f8ff", align: "right" }).setOrigin(1, 1).setShadow(1, 1, "#000000", 0);
    main.ignore(this.hud);
    this.createVersionLabel();
    this.downPanel = this.add.text(0, 0, "", {
      fontFamily: UI_FONT,
      fontSize: `${String(DOWN_PANEL_FONT_PX)}px`,
      color: "#d8f8ff",
      align: "center",
      backgroundColor: "#05030acc"
    }).setOrigin(0.5, 0).setShadow(1, 1, "#000000", 0).setVisible(false);
    main.ignore(this.downPanel);
    this.downPanelHint = this.add.text(0, 0, "", {
      fontFamily: UI_FONT,
      fontSize: `${String(DOWN_PANEL_FONT_PX)}px`,
      color: DIM_CSS,
      align: "center",
      backgroundColor: "#05030acc"
    }).setOrigin(0.5, 0).setShadow(1, 1, "#000000", 0).setVisible(false);
    main.ignore(this.downPanelHint);
    this.bossBar = new BossBarView(this, (object) => main.ignore(object));
    this.missionArrow = this.add.graphics().setDepth(EDGE_ARROW_DEPTH);
    const edgeLabel = (color) => this.add.text(0, 0, "", { fontFamily: UI_FONT, fontSize: "12px", color: cssColor2(color) }).setOrigin(0.5).setShadow(1, 1, "#000000", 0).setDepth(EDGE_ARROW_DEPTH);
    this.missionLabel = edgeLabel(MISSION_COLOR);
    this.attackLabel = edgeLabel(EVENT_COLOR);
    this.helpLabel = edgeLabel(HELP_COLOR);
    main.ignore([this.missionArrow, this.missionLabel, this.attackLabel, this.helpLabel]);
    const pageHud = new ResizeObserver(() => {
      this.readPageHud();
    });
    for (const selector of PAGE_HUD) {
      const el = document.querySelector(selector);
      if (el !== null) {
        pageHud.observe(el);
      }
    }
    this.events.once(Phaser17.Scenes.Events.SHUTDOWN, () => {
      pageHud.disconnect();
    });
    this.crosshairView = this.add.graphics().setDepth(CROSSHAIR_DEPTH);
    main.ignore(this.crosshairView);
    this.maps = new MapView(this, this.touchOn, (objects) => main.ignore(objects));
    this.hudCamera = this.cameras.add(0, 0, this.scale.width, this.scale.height);
    this.hudCamera.ignore(this.world);
  }
  /** The build, made once with its final text, for the HUD camera alone (#442). A click on it does nothing. */
  createVersionLabel() {
    if (this.versionText === void 0) {
      return;
    }
    const style = { fontFamily: UI_FONT, fontSize: `${String(HUD_FONT_PX)}px` };
    this.versionLabel = this.add.text(0, 0, this.versionText, { ...style, color: VERSION_LABEL_CSS }).setShadow(1, 1, "#000000", 0);
    this.cameras.main.ignore(this.versionLabel);
    if (!this.touchOn) {
      this.keyHintMeasure = this.make.text({ text: KEY_HINT, style }, false);
    }
  }
  createInput() {
    const keyboard = this.input.keyboard;
    if (keyboard === null) {
      throw new Error("keyboard input is disabled");
    }
    const codes = Phaser17.Input.Keyboard.KeyCodes;
    this.moveKeys = {
      up: keyboard.addKey(codes.W),
      down: keyboard.addKey(codes.S),
      left: keyboard.addKey(codes.A),
      right: keyboard.addKey(codes.D)
    };
    this.input.mouse?.disableContextMenu();
    const onKeyDown = (event) => {
      if (event.repeat) {
        if (event.code === "Tab" && this.standingsHeld) {
          event.preventDefault();
        }
        return;
      }
      const partSlot = PART_KEY_SLOTS.get(event.code);
      if (event.code === "F9") {
        event.preventDefault();
        void this.copyReport().then((copied) => {
          this.reportToast = { text: copied ? REPORT_COPIED : REPORT_NOT_COPIED, until: performance.now() + NOTICE_MS };
          this.updateHud();
        });
      } else if (this.elsewhereScreen.open) {
        this.elsewhereKey(event);
      } else if (event.code === "F1") {
        event.preventDefault();
        this.toggleIntro();
      } else if (this.introScreen.open) {
        this.introKey(event);
      } else if (this.hudView.dropOpen !== void 0 && event.code === "Escape") {
        this.hudView.close();
      } else if (this.settingsScreen.open) {
        this.settingsKey(event);
      } else if (this.victoryScreen.open) {
        this.victoryKey(event);
      } else if (this.squadronScreen.reopened) {
        this.squadronKey(event);
      } else if (this.maps.open) {
        this.mapKey(event);
      } else if (event.code === "KeyM" && this.canOpenMap()) {
        this.maps.toggle();
      } else if (event.code === "Tab" && !this.squadronScreen.open) {
        event.preventDefault();
        this.standingsHeld = true;
      } else if (event.code === "KeyO") {
        this.openVictory();
      } else if (event.code === "KeyC") {
        this.openSquadrons();
      } else if (event.code === "F2") {
        event.preventDefault();
        this.openSettings();
      } else if (partSlot !== void 0) {
        this.tapPartKey(partSlot);
      } else {
        this.handleDebugKey(event.code, event.shiftKey);
      }
    };
    const onKeyUp = (event) => {
      if (event.code === "Tab") {
        this.standingsHeld = false;
      }
    };
    const onBlur = () => {
      this.standingsHeld = false;
      this.dropFire();
    };
    this.input.on(Phaser17.Input.Events.POINTER_DOWN, (pointer) => {
      if (this.touchOn) {
        return;
      }
      this.switchPressed = false;
      if (buttonAt(this.touchButtonRects, pointer.x, pointer.y)?.button === "fullscreen") {
        this.switchPressed = true;
        switchFullscreen(fullscreenState() !== true);
        return;
      }
      this.requestLock(pointer);
      const sector = this.maps.pick(pointer.x, pointer.y, this.net?.clearedSectors ?? /* @__PURE__ */ new Set(), this.net?.frontier ?? ALL_OPEN, this.net?.attackSector);
      if (sector !== void 0) {
        this.net?.pickMission(sector);
      }
    });
    this.input.on(Phaser17.Input.Events.POINTER_UP, () => {
      this.switchPressed = false;
    });
    const onMouseMove = (event) => {
      this.moveLockedCrosshair(event);
    };
    const onLockChange = () => {
      this.lockChanged();
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    document.addEventListener("mousemove", onMouseMove);
    document.addEventListener("pointerlockchange", onLockChange);
    this.events.once(Phaser17.Scenes.Events.SHUTDOWN, () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
      document.removeEventListener("mousemove", onMouseMove);
      document.removeEventListener("pointerlockchange", onLockChange);
      if (this.pointerLocked) {
        document.exitPointerLock();
      }
    });
  }
  /** The full map opens online, and not over the join screen, where the keys and the mouse are its own. */
  canOpenMap() {
    return this.net?.status === "online" && !this.squadronScreen.open;
  }
  /** Reopens the join screen to move to another squadron, only while down (#45, decision 3), and not over another screen. */
  openSquadrons() {
    if (!this.sim.downed || this.screenOpen) {
      return;
    }
    if (this.net?.openSquadrons() === true) {
      this.hudView.close();
    }
  }
  /** A key while the join screen is reopened: C and Esc close it without moving, the form has Tab and Enter, and the rest wait. */
  squadronKey(event) {
    if (event.code === "KeyC" || event.code === "Escape") {
      this.squadronScreen.hide();
    }
  }
  /** A key while the full map is open: M and Esc close it, and the rest wait. */
  mapKey(event) {
    if (event.code === "KeyM" || event.code === "Escape") {
      event.preventDefault();
      this.maps.close();
    }
  }
  /**
   * Draws the edges of the sectors near the view and shades the closed ones
   * (#123), only when those sectors or the frontier change: Phaser redraws a
   * Graphics' every shape every frame (#265).
   */
  drawSectors() {
    const version = this.net?.frontierVersion ?? 0;
    const frontier = this.net?.frontier ?? ALL_OPEN;
    if (version !== this.closedDrawn) {
      this.closedDrawn = version;
      this.closedSides = closedEdges(frontier);
    }
    const { worldView } = this.cameras.main;
    const names = sectorsInView({
      left: worldView.x - SECTOR_VIEW_MARGIN,
      top: worldView.y - SECTOR_VIEW_MARGIN,
      right: worldView.right + SECTOR_VIEW_MARGIN,
      bottom: worldView.bottom + SECTOR_VIEW_MARGIN
    });
    const key = `${String(version)} ${names.join(",")}`;
    if (key === this.sectorsDrawn) {
      return;
    }
    this.sectorsDrawn = key;
    const lines = this.sectorLines.clear().lineStyle(1, SECTOR_LINE_COLOR, SECTOR_LINE_ALPHA);
    const shade = this.closedLayer.clear();
    for (const name of names) {
      const corners = sectorCorners(name);
      polygon(lines, corners).strokePath();
      if (!sectorOpen(name, frontier)) {
        polygon(shade.fillStyle(0, CLOSED_SHADE_ALPHA), corners).fillPath();
      }
    }
  }
  /** Draws the force field along the closed sides near the ship, and zaps while the ship is in its push-back band (#127). */
  drawField(time) {
    const g = this.fieldLayer.clear();
    const ship = this.sim.ship;
    const { worldView } = this.cameras.main;
    const view = { left: worldView.x, top: worldView.y, right: worldView.right, bottom: worldView.bottom };
    this.fieldGlow.begin();
    for (const { samples, first, nx, ny } of fieldSides(this.closedSides, ship, time / 1e3, view)) {
      if (this.effects) {
        for (const s of samples) {
          this.fieldGlow.add(s.x, s.y, 1 + s.flare, fieldColor(s.flare), FIELD_GLOW_ALPHA * s.flicker * (1 + s.flare * 3));
        }
      }
      samples.forEach((s, at2) => {
        const i = first + at2;
        const prev = samples[at2 - 1];
        if (prev === void 0) {
          return;
        }
        g.lineStyle(1, fieldColor(s.flare), Math.min(1, FIELD_STRAND_ALPHA * s.flicker * (1 + s.flare * 1.2)));
        g.lineBetween(prev.x, prev.y, s.x, s.y);
        if (!this.effects) {
          return;
        }
        g.lineStyle(1, fieldColor(s.flare / 2), Math.min(1, FIELD_STRAND_ALPHA * 0.6 * s.flicker * (1 + s.flare * 1.5)));
        g.lineBetween(prev.x2, prev.y2, s.x2, s.y2);
        if (s.flare > 0.3 && sparks(i, time / 1e3)) {
          const jump = Math.sin(i + time / 25) * FIELD_SPARK_JUMP;
          g.fillStyle(FIELD_SPARK_COLOR, s.flare).fillRect(s.x + nx * jump, s.y + ny * jump, 1, 1);
        }
      });
    }
    this.fieldGlow.end();
    const volume = zapVolume(nearestSide(this.closedSides, ship), this.sim.downed);
    this.zapping = volume > 0;
    if (volume > 0 && time - this.lastZap >= FIELD_ZAP_EVERY_MS) {
      this.lastZap = time;
      this.fieldZaps++;
      this.audio.fieldZap(volume);
    }
  }
  /** Draws the maps, and hides the HUD's lines under the open full map (#100, decision 9). */
  drawMaps() {
    const now2 = performance.now();
    if (this.maps.open || now2 - this.mapsDrawnAt >= MINIMAP_REDRAW_MS) {
      this.mapsDrawnAt = now2;
      const net = this.net;
      const state = net?.status === "online" ? net.mapState(this.sim.ship) : void 0;
      this.maps.draw(state, net?.mapName ?? "", now2);
      this.debug.droppedOnMap = state?.dropped.length ?? 0;
    }
    const alpha = this.maps.open ? 0 : 1;
    for (const o of [this.hud, this.missionArrow, this.missionLabel, this.attackLabel, this.helpLabel]) {
      o.setAlpha(alpha);
    }
    this.versionLabel?.setAlpha(alpha);
  }
  /** Opens the victory screen once the season is won (#156), over the map. */
  openVictory() {
    const result = this.net?.seasonResult;
    if (result === void 0) {
      return;
    }
    this.maps.close();
    this.victoryScreen.show(result, this.net?.playerId);
  }
  /** Opens the victory screen when the season is won, after the last boss's last words (#417), or for a joiner seeing a won season the first time (#156). */
  openVictoryIfDue() {
    if (!this.captainTalk.lastWords && this.net?.takeVictory() === true) {
      this.openVictory();
    }
  }
  /** Shows the season so far on the join screen while it's up, and above the down panel while down (#167). */
  updateStandings() {
    const net = this.net;
    const players = net?.standings ?? [];
    for (const [panel, show] of [
      [this.standingsJoin, this.squadronScreen.open],
      // Holding Tab shows it too, in the same place (#167, decision 6).
      // Under the reopened join screen, its own copy shows instead.
      [this.standingsDown, (this.sim.downed || this.standingsHeld) && !this.squadronScreen.open]
    ]) {
      panel.update(show, players, net?.playerId, net?.seasonStarted ?? 0, net?.standingsVersion ?? 0);
    }
  }
  /** A key while the victory screen is open: O and Esc close it, and the rest wait. */
  victoryKey(event) {
    if (event.code === "KeyO" || event.code === "Escape") {
      this.victoryScreen.hide();
    }
  }
  /**
   * Whether a screen or the full map covers the game, so the ship holds still
   * and the touch controls hide. The join screen counts only when reopened:
   * a joining ship flies while its player picks.
   */
  get screenOpen() {
    return this.maps.open || this.victoryScreen.open || this.settingsScreen.open || this.introScreen.open || this.squadronScreen.reopened || this.elsewhereScreen.open;
  }
  /** Another tab took the game over: every other screen, map and list closes under the one that says so. */
  showElsewhere() {
    this.introScreen.hide();
    this.closeSettings();
    this.victoryScreen.hide();
    this.maps.close();
    this.hudView.close();
    this.standingsHeld = false;
    this.elsewhereScreen.show(this.touchOn, () => {
      this.net?.playHere();
    });
  }
  /** A key while another tab plays: Enter plays here, and the rest wait. */
  elsewhereKey(event) {
    if (event.code === "Enter" || event.code === "NumpadEnter") {
      event.preventDefault();
      this.elsewhereScreen.choose();
    }
  }
  /** Opens the long intro screen in place of any other screen, map or list, turns the short one into it, or closes it. */
  toggleIntro() {
    if (this.introScreen.shown === "short") {
      this.introScreen.expand();
      return;
    }
    if (this.introScreen.open) {
      this.introScreen.hide();
      return;
    }
    this.closeSettings();
    this.victoryScreen.hide();
    this.maps.close();
    this.hudView.close();
    this.standingsHeld = false;
    this.introScreen.show(this.touchOn);
  }
  /** A key while the intro screen is open: Esc closes it, and the rest wait. */
  introKey(event) {
    if (event.code === "Escape") {
      this.introScreen.hide();
    }
  }
  get pointerLocked() {
    return document.pointerLockElement === this.game.canvas;
  }
  /** Whether a click in the game should keep the mouse in the window (#408): not with touch, and not while a screen wants the cursor. */
  get lockWanted() {
    return this.displaySettings.pointerLock && !this.touchOn && !this.screenOpen && !this.squadronScreen.open;
  }
  /** Asks the browser to keep the mouse in, on a click on the game itself; a refusal leaves the cursor as it is. */
  requestLock(pointer) {
    if (!this.lockWanted || this.pointerLocked || pointer.wasTouch || pointer.event.target !== this.game.canvas) {
      return;
    }
    this.lockStart = { x: pointer.x, y: pointer.y };
    Promise.resolve(this.game.canvas.requestPointerLock()).catch(() => void 0);
  }
  /** Keeps the crosshair, and where it is to start, at the same place when the view resizes, as it does going fullscreen. */
  keepCrosshairInPlace(previousWidth, previousHeight) {
    const { width, height } = this.scale;
    if (this.crosshair !== void 0) {
      this.crosshair = rescalePoint(this.crosshair, previousWidth, previousHeight, width, height);
    }
    if (this.lockStart !== void 0) {
      this.lockStart = rescalePoint(this.lockStart, previousWidth, previousHeight, width, height);
    }
  }
  moveLockedCrosshair(event) {
    if (this.crosshair === void 0 || !this.pointerLocked) {
      return;
    }
    const { width, height, displayScale } = this.scale;
    this.crosshair = moveCrosshair(this.crosshair, event.movementX, event.movementY, displayScale.x, width, height);
  }
  /**
   * The mouse was kept in, or let go. Let go with nothing over the game and
   * the window still in focus, it was Esc: the part list closes, and nothing
   * opens; F2 opens the settings (#408).
   */
  lockChanged() {
    if (this.pointerLocked) {
      this.crosshair = this.lockStart ?? { x: this.scale.width / 2, y: this.scale.height / 2 };
      return;
    }
    this.dropFire();
    if (this.crosshair === void 0) {
      return;
    }
    this.crosshair = void 0;
    if (this.screenOpen || this.squadronScreen.open || !document.hasFocus()) {
      return;
    }
    this.hudView.close();
  }
  /** Stops firing until the next press, for a release the page may never see. */
  dropFire() {
    for (const pointer of this.input.manager.pointers) {
      pointer.primaryDown = false;
    }
  }
  drawCrosshair() {
    const g = this.crosshairView.clear();
    if (this.crosshair === void 0) {
      return;
    }
    const cell = crosshairCell(this.cameras.main.zoom, this.cssRatio());
    const x = Math.round(this.crosshair.x - cell / 2);
    const y = Math.round(this.crosshair.y - cell / 2);
    g.fillStyle(0, CROSSHAIR_EDGE_ALPHA);
    for (const [dx, dy] of CROSSHAIR_EDGE) {
      g.fillRect(x + dx * cell, y + dy * cell, cell, cell);
    }
    g.fillStyle(CROSSHAIR_COLOR, 1);
    for (const [dx, dy] of CROSSHAIR_CELLS) {
      g.fillRect(x + dx * cell, y + dy * cell, cell, cell);
    }
  }
  /** Opens the settings screen (#145), unless the join screen is up. */
  openSettings() {
    if (this.squadronScreen.open) {
      return;
    }
    this.settingsScreen.show(optionRows(this.options()));
  }
  /** Closes the settings screen, and stops firing: a press on a slider also reaches the game, and may still be held (#438). */
  closeSettings() {
    if (this.settingsScreen.open) {
      this.dropFire();
    }
    this.settingsScreen.hide();
  }
  /** A key while the settings screen is open: F2 or Esc closes it, the arrows and Enter are its own, and the rest wait. */
  settingsKey(event) {
    if (event.code === "Escape" || event.code === "F2") {
      event.preventDefault();
      this.closeSettings();
    } else {
      this.settingsScreen.key(event);
    }
  }
  /** The settings screen's options, as they are now. */
  options() {
    return {
      sound: this.audioSettings.sound,
      music: this.audioSettings.music,
      controls: this.sim.controlMode,
      snapRotation: this.sim.ship.rotationSnap !== 0,
      effects: { picked: this.effectsOffAsked ? false : this.effectsPicked, auto: this.autoEffects() },
      fpsCap: this.displaySettings.fpsCap,
      resolution: { picked: this.displaySettings.resolution === "auto" ? void 0 : this.displaySettings.resolution, auto: this.autoLowShown() ? "low" : "full" },
      pixelPerfect: this.displaySettings.pixelPerfect,
      mouseLock: this.displaySettings.pointerLock,
      hints: this.hints.on,
      taunts: this.taunts
    };
  }
  /** Changes one option to its next value, an arrow's way or to where its slider is, applies it at once and remembers it (#145). */
  setOption(id, how) {
    const next = how === 0 ? changeOption(this.options(), id) : typeof how === "number" ? stepOption(this.options(), id, how) : slideOption(this.options(), id, how.volume);
    if (restartsAuto(id)) {
      this.autoQuality.reset();
    }
    switch (id) {
      case "sound":
        this.audio.setSoundVolume(next.sound);
        saveAudioSettings(this.audioSettings);
        break;
      case "music":
        this.audio.setMusicVolume(next.music);
        saveAudioSettings(this.audioSettings);
        break;
      case "controls":
        this.sim.controlMode = next.controls;
        saveControlMode(next.controls);
        break;
      case "snapRotation":
        this.sim.setRotationSnap(next.snapRotation ? ROTATION_SNAP_STEPS : 0);
        break;
      case "effects":
        this.effectsOffAsked = false;
        this.effectsPicked = next.effects.picked;
        if (next.effects.picked === void 0) {
          this.forgetAutoStep("effects");
        }
        this.setEffects(this.effectsShown());
        break;
      case "fpsCap":
        this.displaySettings = { ...this.displaySettings, fpsCap: next.fpsCap };
        saveDisplaySettings(this.displaySettings);
        this.game.loop.setFPSLimit(next.fpsCap ? FPS_CAP : 0);
        break;
      case "resolution":
        this.displaySettings = { ...this.displaySettings, resolution: next.resolution.picked ?? "auto" };
        saveDisplaySettings(this.displaySettings);
        if (next.resolution.picked === void 0) {
          this.forgetAutoStep("resolution");
        }
        this.drawn = drawnResolution(this.displaySettings.resolution, this.autoSteps);
        window.dispatchEvent(new Event("resize"));
        break;
      case "pixelPerfect":
        this.displaySettings = { ...this.displaySettings, pixelPerfect: next.pixelPerfect };
        saveDisplaySettings(this.displaySettings);
        this.resize();
        break;
      case "mouseLock":
        this.displaySettings = { ...this.displaySettings, pointerLock: next.mouseLock };
        saveDisplaySettings(this.displaySettings);
        this.hintView.setMouseKept(next.mouseLock);
        break;
      case "hints":
        this.hints.setOn(next.hints);
        break;
      case "taunts":
        this.taunts = next.taunts;
        saveTaunts(next.taunts);
        if (!next.taunts) {
          this.captainTalk.clear();
        }
        break;
    }
    if (id === "snapRotation" || id === "effects") {
      saveViewSettings({ snapRotation: next.snapRotation, effects: this.effectsPicked });
    }
    this.settingsScreen.update(optionRows(this.options()));
    this.updateHud();
  }
  /** The parts 1/2/3 and the drop-ups choose from (#191): the player's own, or undefined for every part where anything goes. */
  get ownedUnlocks() {
    return this.partKeys ? void 0 : this.net?.unlocks ?? defaultUnlocks();
  }
  /** Fits a part picked from a slot's drop-up (#191). */
  fitPart(kind, part) {
    const { loadout } = this.sim.ship;
    if (loadout[kind] === part || this.sim.downed) {
      return;
    }
    this.fit({ ...loadout, [kind]: part });
    this.applyLoadout();
    if (kind === "shield") {
      this.audio.shieldSwitched();
    } else {
      this.audio.partSwitched();
    }
  }
  /** Anything goes in development and offline: 1/2/3 cycle every part, and F3 shows frames per second (#91, #191). */
  get partKeys() {
    return this.net?.status !== "online" || this.net.development;
  }
  /** A tap of 1, 2 or 3 (#259): fit that slot's next part, and show its list for a while. */
  tapPartKey(kind) {
    this.hudView.show(kind);
    this.partList.tapped(kind, performance.now());
    this.cyclePart(kind);
  }
  /** Every frame: the list a tap showed closes once the taps stop. */
  updatePartList() {
    if (this.partList.due(performance.now(), this.hudView.dropOpen)) {
      this.hudView.close();
      this.updateHud();
    }
  }
  /** Fits a slot's next part (#191), and redraws the HUD. */
  cyclePart(kind) {
    const { loadout } = this.sim.ship;
    const owned = this.ownedUnlocks;
    switch (kind) {
      case "weapon":
        this.fit({ ...loadout, weapon: nextPart(WEAPONS, loadout.weapon, owned) });
        break;
      case "engine":
        this.fit({ ...loadout, engine: nextPart(ENGINES, loadout.engine, owned) });
        break;
      case "shield":
        this.fit({ ...loadout, shield: nextPart(SHIELDS, loadout.shield, owned) });
        break;
    }
    this.applyLoadout();
    if (kind === "shield") {
      this.audio.shieldSwitched();
    } else {
      this.audio.partSwitched();
    }
  }
  handleDebugKey(code, shift) {
    if (!this.partKeys && code === "F3") {
      return;
    }
    switch (code) {
      case "KeyK":
        this.net?.devStartAttack(shift ? DEV_SHORT_ATTACK_SECONDS : 0);
        break;
      case "KeyY":
        this.net?.devSeasonWon();
        break;
      case "KeyU":
        this.net?.devStartRaid();
        break;
      case "KeyI":
        this.net?.devRaiseWeapon();
        break;
      case "F3":
        this.showFps = !this.showFps;
        this.updateHud();
        break;
      case "KeyH":
        this.respawn(false);
        break;
      case "KeyJ":
        this.respawn(true);
        break;
      default:
    }
  }
  /** Canvas pixels per CSS pixel, for sizing the HUD: the device's at full resolution, fewer at a lower one (#143, #601). */
  dpr() {
    const ratio = this.cssRatio();
    return this.touchOn ? touchUnit(this.scale.height, ratio) : ratio;
  }
  /** The canvas pixels per CSS pixel. */
  cssRatio() {
    return this.renderSize().ratio;
  }
  /** The canvas's size and zooms for the window, as main.ts sizes it. */
  renderSize() {
    return renderSize(window.innerWidth, window.innerHeight, window.devicePixelRatio, this.drawn ?? "full", this.displaySettings.pixelPerfect);
  }
  /** Whether the effects show: off for `?effects=0`, else the player's pick, or Auto's (#234, #601). */
  effectsShown() {
    return !this.effectsOffAsked && (this.effectsPicked ?? this.autoEffects());
  }
  /** Auto's effects: off where WebGL draws in software (#234), or once Auto turned them off (#601). */
  autoEffects() {
    return !this.drawsInSoftware() && !this.autoSteps.effects;
  }
  /** Whether WebGL draws in software, unless `?slow` pretends a graphics card. */
  drawsInSoftware() {
    return this.softwareRenderer && !this.pretendingSlow;
  }
  /** Whether the game draws without WebGL, unless `?slow` pretends a graphics card, as on CI's Firefox. */
  drawsOnCanvas() {
    return this.rendererLabel === CANVAS_RENDERER && !this.pretendingSlow;
  }
  /** The rate `?slow` pretends the game runs at, on a development server only (#601). */
  slowFps() {
    return this.net?.development === true ? this.askedSlowFps : void 0;
  }
  /**
   * Feeds Auto a frame that took ms, until now, and takes the step it asks
   * for (#601). The effects go off at once; the resolution waits for a calm
   * moment, since changing it costs a long frame (decision 12).
   */
  judgeQuality(ms, now2) {
    const slow = this.slowFps();
    if (slow !== void 0 && !this.pretendingSlow) {
      this.pretendingSlow = true;
      this.setEffects(this.effectsShown());
    }
    const screen = this.openScreen();
    const counts = frameCounts({ hidden: document.hidden, focused: document.hasFocus(), screen });
    this.autoQuality.frame(slow === void 0 ? ms : Math.max(ms, 1e3 / slow), slow === void 0 ? this.cpuMs : 0, now2, counts);
    const waiting = this.autoQuality.waiting;
    if (waiting === void 0 && !this.autoQuality.full) {
      return;
    }
    const can = autoCandidates({
      resolution: this.displaySettings.resolution === "auto" ? void 0 : this.displaySettings.resolution,
      effects: this.effectsOffAsked ? false : this.effectsPicked,
      effectsOn: this.effects,
      steps: this.autoSteps,
      lowerResolution: this.hasLowerResolution(),
      softwareRenderer: this.drawsInSoftware(),
      canvasRenderer: this.drawsOnCanvas()
    });
    if (waiting !== void 0) {
      if (!can.resolution) {
        this.autoQuality.reset();
      } else if (calmMoment(screen, this.net?.enemyDistance(this.sim.ship.x, this.sim.ship.y) ?? Infinity)) {
        this.takeAutoStep("resolution", waiting, now2);
      }
      return;
    }
    const displayFps = slow === void 0 ? this.displayRate.fps : AUTO_TARGET_FPS;
    const step = this.autoQuality.check(now2, displayFps, can);
    if (step === void 0) {
      return;
    }
    const reason = { fps: this.autoQuality.fps ?? 0, displayFps, cpuMs: this.autoQuality.cpuMs ?? 0 };
    this.autoQuality.reset();
    if (step === "resolution") {
      this.autoQuality.wait(reason);
    } else {
      this.takeAutoStep(step, reason, now2);
    }
  }
  /** Turns step down for reason, remembers it in this browser, and tells the player and the debug report (#601, decisions 11 and 13). */
  takeAutoStep(step, reason, now2) {
    this.stutters.autoStep({ step, ...reason }, now2);
    this.autoSteps = { ...this.autoSteps, [step]: true };
    saveAutoStep(step, Date.now(), this.rendererLabel);
    if (step === "resolution") {
      this.stutters.mark("auto resolution");
      this.drawn = drawnResolution(this.displaySettings.resolution, this.autoSteps);
      window.dispatchEvent(new Event("resize"));
    } else {
      this.setEffects(this.effectsShown());
    }
    this.autoQuality.reset();
    this.net?.say(autoNotice(step, this.touchOn));
    if (this.settingsScreen.open) {
      this.settingsScreen.update(optionRows(this.options()));
    }
  }
  /** Whether the screen is above 1080p, where Auto has a lower resolution (#601, decision 6). */
  hasLowerResolution() {
    const dpr = window.devicePixelRatio > 0 ? window.devicePixelRatio : 1;
    return autoLowZoom(Math.floor(window.innerWidth * dpr), Math.floor(window.innerHeight * dpr)) !== void 0;
  }
  /** Whether Auto draws its lower resolution now: once it took that step, on a screen above 1080p (#601, decision 6). */
  autoLowShown() {
    return this.autoSteps.resolution && this.hasLowerResolution();
  }
  /** Forgets Auto's step, as when the player picks Auto again (#601, decision 11). */
  forgetAutoStep(step) {
    this.autoSteps = { ...this.autoSteps, [step]: false };
    forgetAutoStep(step);
  }
  /** Fits a loadout, each part at the tier this player owns it at. */
  fit(loadout) {
    this.sim.setLoadout(withTiers(loadout, this.net?.unlocks ?? /* @__PURE__ */ new Map()));
    this.net?.sendStateNow();
  }
  applyLoadout() {
    const { weapon, engine } = this.sim.ship.loadout;
    this.stutters.mark(`loadout ${weapon}`);
    this.shownLoadout = loadoutKey(this.sim.ship.loadout);
    this.ship.setLoadout(this.sim.ship.loadout);
    this.weaponFrames = new WeaponAnimator(weaponTiming(weapon));
    this.audio.setEngine(engine);
    this.updateHud();
  }
  resize() {
    this.stutters.mark("resize");
    this.autoQuality.pause(performance.now(), AUTO_RESIZE_PAUSE_MS);
    const { width, height } = this.scale;
    const zoom = this.renderSize().cameraZoom;
    this.cameras.main.setZoom(zoom).centerOn(this.ship.root.x, this.ship.root.y);
    this.insets = this.safeInsets();
    this.readPageHud();
    if (this.touchOn) {
      this.publishTouchLayout();
    }
    const effectScale = zoom / EFFECT_ZOOM;
    if (this.bloomBlur !== void 0) {
      this.bloomBlur.x = BLOOM_BLUR * effectScale * BLOOM_SCALE;
      this.bloomBlur.y = BLOOM_BLUR * effectScale * BLOOM_SCALE;
    }
    this.hudCamera.setSize(width, height);
    if (this.crosshair !== void 0) {
      this.crosshair = moveCrosshair(this.crosshair, 0, 0, 1, width, height);
    }
    this.vignette.setDisplaySize(width, height);
    this.hintView.layout(zoom / this.cssRatio());
    this.captainBox.layout();
    const dpr = this.dpr();
    this.hud.setFontSize(HUD_FONT_PX * dpr);
    this.versionLabel?.setFontSize(HUD_FONT_PX * dpr);
    this.keyHintMeasure?.setFontSize(HUD_FONT_PX * dpr);
    this.layoutHud();
    this.maps.resize(width, height, dpr);
    this.bossBar.resize(width, dpr);
    this.downPanel.setFontSize(DOWN_PANEL_FONT_PX * dpr).setPosition(width / 2, height * DOWN_PANEL_Y);
    this.downPanelHint.setFontSize(DOWN_PANEL_FONT_PX * dpr);
    this.layoutDownPanel();
    this.announcement.layout(
      { fontPx: DOWN_PANEL_FONT_PX, paddingXPx: DOWN_PANEL_PADDING_X, paddingYPx: DOWN_PANEL_PADDING_Y },
      dpr / this.cssRatio()
    );
    for (const { sprite } of this.backgrounds) {
      sprite.setPosition(width / 2, height / 2).setSize(Math.ceil(width / zoom), Math.ceil(height / zoom));
    }
  }
  /** Turns the touch controls on (#180): screen-relative sticks, their view, and the canvas's touches. */
  createTouch() {
    this.sim.controlMode = "screen";
    document.body.classList.add("touch");
    this.touchView = new TouchView(this, (object) => {
      this.cameras.main.ignore(object);
    });
    const canvas = this.game.canvas;
    const at2 = (t) => {
      const r = canvas.getBoundingClientRect();
      return { x: (t.clientX - r.left) * canvas.width / r.width, y: (t.clientY - r.top) * canvas.height / r.height };
    };
    const onStart = (event) => {
      event.preventDefault();
      for (const t of event.changedTouches) {
        this.touchStart(t.identifier, at2(t));
      }
    };
    const onMove = (event) => {
      event.preventDefault();
      for (const t of event.changedTouches) {
        const p = at2(t);
        this.touch.moveTo(t.identifier, p.x, p.y);
      }
    };
    const onEnd = (event) => {
      event.preventDefault();
      for (const t of event.changedTouches) {
        this.touchEnd(t.identifier);
      }
    };
    const onBlur = () => {
      this.touch.clear();
    };
    canvas.addEventListener("touchstart", onStart, { passive: false });
    canvas.addEventListener("touchmove", onMove, { passive: false });
    canvas.addEventListener("touchend", onEnd, { passive: false });
    canvas.addEventListener("touchcancel", onEnd, { passive: false });
    window.addEventListener("blur", onBlur);
    const victory = document.querySelector("#victory-form");
    const closeVictory = () => {
      this.victoryScreen.hide();
    };
    victory?.addEventListener("click", closeVictory);
    this.events.once(Phaser17.Scenes.Events.SHUTDOWN, () => {
      canvas.removeEventListener("touchstart", onStart);
      canvas.removeEventListener("touchmove", onMove);
      canvas.removeEventListener("touchend", onEnd);
      canvas.removeEventListener("touchcancel", onEnd);
      window.removeEventListener("blur", onBlur);
      victory?.removeEventListener("click", closeVictory);
    });
  }
  /** Tells the page's stylesheet where the touch buttons sit, so the boxes over the game keep clear of them (#549). */
  publishTouchLayout() {
    const { edge, topRowBottom, respawnTop } = touchLayout(this.scale.height, this.cssRatio());
    const root = document.documentElement.style;
    root.setProperty("--touch-edge", `${String(edge)}px`);
    root.setProperty("--touch-top-row", `${String(topRowBottom)}px`);
    root.setProperty("--touch-respawn-row", `${String(respawnTop)}px`);
  }
  /** The safe area's insets (the notch, the round corners, the home bar), in canvas pixels, from the page's safe-area probe. */
  safeInsets() {
    const probe = document.querySelector("#safe-area");
    if (probe === null) {
      return { top: 0, right: 0, bottom: 0, left: 0 };
    }
    const style = getComputedStyle(probe);
    const toCanvas = this.scale.width / Math.max(1, window.innerWidth);
    const side = (css) => parseFloat(css) * toCanvas || 0;
    return { top: side(style.paddingTop), right: side(style.paddingRight), bottom: side(style.paddingBottom), left: side(style.paddingLeft) };
  }
  /** A touch lands: it closes an open screen (the join screen only when reopened) or map, picks a sector, or starts a stick, a button or the map. */
  touchStart(id, p) {
    if (this.elsewhereScreen.open) {
      return;
    }
    if (this.introScreen.open) {
      this.introScreen.hide();
      return;
    }
    if (this.settingsScreen.open) {
      this.closeSettings();
      return;
    }
    if (this.victoryScreen.open) {
      this.victoryScreen.hide();
      return;
    }
    if (this.squadronScreen.reopened) {
      this.squadronScreen.hide();
      return;
    }
    if (this.maps.open) {
      const sector = this.maps.pick(p.x, p.y, this.net?.clearedSectors ?? /* @__PURE__ */ new Set(), this.net?.frontier ?? ALL_OPEN, this.net?.attackSector);
      if (sector !== void 0) {
        this.net?.pickMission(sector);
      } else if (!this.maps.onFull(p.x, p.y)) {
        this.maps.close();
      }
      return;
    }
    this.touch.start(id, p.x, p.y, this.scale.width, this.touchButtonRects, this.maps.onMinimap(p.x, p.y), this.dpr());
  }
  /** A touch lifts: a button does its job on release, like its key. */
  touchEnd(id) {
    switch (this.touch.end(id)) {
      case "settings":
        this.openSettings();
        break;
      case "help":
        this.toggleIntro();
        break;
      case "respawnHome":
        this.respawn(false);
        break;
      case "respawnBeside":
        this.respawn(true);
        break;
      case "squadron":
        this.openSquadrons();
        break;
      case "fullscreen":
        switchFullscreen(fullscreenState() !== true);
        break;
      case "map":
        if (this.canOpenMap()) {
          this.maps.toggle();
        }
        break;
      case "move":
      case "aim":
      case void 0:
        break;
    }
  }
  /** The touch sticks as input (#180): the left one moves, and the right one aims and fires while pushed. */
  readTouch() {
    const { x, y, angle } = this.sim.ship;
    const move = this.touch.stick("move");
    const aim = this.touch.aim() ?? { x: Math.cos(angle), y: Math.sin(angle) };
    return {
      up: false,
      down: false,
      left: false,
      right: false,
      moveX: move.x,
      moveY: move.y,
      pointerX: x + aim.x * TOUCH_AIM_REACH,
      pointerY: y + aim.y * TOUCH_AIM_REACH,
      fire: this.touch.firing
    };
  }
  /** Lays out and draws the touch buttons and sticks, or with a mouse the fullscreen switch while the mouse is free (#408); none over a screen or the full map. */
  drawTouch() {
    if (this.touchView === void 0) {
      return;
    }
    const ratio = this.cssRatio();
    if (!this.touchOn) {
      const covered = this.screenOpen || this.squadronScreen.open || this.pointerLocked;
      this.touchButtonRects = covered ? [] : mouseButtons({ height: this.scale.height, dpr: ratio, fullscreen: fullscreenState(), insetLeft: this.insets.left });
      this.touchView.draw(this.touch, this.touchButtonRects, touchUnit(this.scale.height, ratio));
      const cursor = buttonAt(this.touchButtonRects, this.input.activePointer.x, this.input.activePointer.y) === void 0 ? "" : "pointer";
      if (this.game.canvas.style.cursor !== cursor) {
        this.game.canvas.style.cursor = cursor;
      }
      return;
    }
    this.touchButtonRects = this.screenOpen ? [] : touchButtons({
      width: this.scale.width,
      height: this.scale.height,
      dpr: ratio,
      down: this.sim.downed,
      canRespawn: this.sim.canRespawn,
      beside: this.net?.nearestSquadmate()?.name,
      charges: this.net?.respawnCharges ?? 0,
      squadron: this.net?.canSwitchSquadron === true,
      fullscreen: fullscreenState(),
      insetLeft: this.insets.left
    });
    this.touchView.draw(this.touch, this.touchButtonRects, this.dpr());
  }
  readInput() {
    const pointer = this.input.activePointer;
    const aim = this.crosshair === void 0 ? pointer.positionToCamera(this.cameras.main) : this.cameras.main.getWorldPoint(this.crosshair.x, this.crosshair.y);
    if (this.touchOn && !this.screenOpen) {
      return this.readTouch();
    }
    if (this.screenOpen) {
      const { x, y, angle } = this.sim.ship;
      return {
        up: false,
        down: false,
        left: false,
        right: false,
        pointerX: x + Math.cos(angle),
        pointerY: y + Math.sin(angle),
        fire: false
      };
    }
    return {
      up: this.moveKeys.up.isDown,
      down: this.moveKeys.down.isDown,
      left: this.moveKeys.left.isDown,
      right: this.moveKeys.right.isDown,
      pointerX: aim.x,
      pointerY: aim.y,
      // Firefox on Linux can report no button on every move while it is held (#445).
      fire: pointer.primaryDown && !this.switchPressed
    };
  }
  drawShip(events) {
    const { ship, previous, alpha } = this.sim;
    this.ship.place(previous.x + (ship.x - previous.x) * alpha, previous.y + (ship.y - previous.y) * alpha, ship.angle);
    this.ship.setThrusting(ship.thrusting);
    this.ship.setDamage(ship.damage);
    this.ship.setShield(ship.shield);
    this.ship.setDown(this.sim.downed, ship.revive, textResolution(this.cameras.main.zoom));
    this.animateWeapon(events);
  }
  /** While the ship is down: how to get back, respawning once it may (#47). */
  updateDownPanel() {
    if (!this.sim.downed) {
      this.downPanel.setVisible(false);
      this.downPanelHint.setVisible(false);
      if (this.squadronScreen.reopened) {
        this.squadronScreen.hide();
      }
      return;
    }
    const state = {
      canRespawn: this.sim.canRespawn,
      wait: RESPAWN_DELAY - this.sim.ship.downFor,
      beside: this.net?.nearestSquadmate()?.name,
      charges: this.net?.respawnCharges ?? 0,
      touch: this.touchOn,
      squadron: this.net?.canSwitchSquadron === true
    };
    const text2 = downPanelText(state);
    const hint = downPanelHint(state) ?? "";
    if (this.downPanel.text !== text2 || this.downPanelHint.text !== hint) {
      this.downPanel.setText(text2);
      this.downPanelHint.setText(hint);
      this.layoutDownPanel();
    }
    this.downPanel.setVisible(true);
    this.downPanelHint.setVisible(hint !== "");
  }
  /** Puts the gray line just under the down panel, the two as wide as the wider and padded as one box. */
  layoutDownPanel() {
    const x = DOWN_PANEL_PADDING_X * this.dpr();
    const y = DOWN_PANEL_PADDING_Y * this.dpr();
    const hinted = this.downPanelHint.text !== "";
    const panel = this.downPanel.setFixedSize(0, 0).setPadding(x, y, x, hinted ? 0 : y);
    const hint = this.downPanelHint.setFixedSize(0, 0).setPadding(x, 0, x, y);
    if (!hinted) {
      return;
    }
    const width = Math.max(panel.width, hint.width);
    panel.setFixedSize(width, 0);
    hint.setFixedSize(width, 0).setPosition(panel.x, panel.y + panel.height);
  }
  /** Respawns at home, or beside the nearest squadmate that is up, once the ship may. */
  respawn(beside) {
    if (!beside) {
      if (this.sim.respawn(0, HOME_SPAWN_Y)) {
        this.respawned = true;
      }
      return;
    }
    const mate = this.net?.nearestSquadmate();
    if (mate === void 0 || this.net === void 0 || this.net.respawnCharges <= 0) {
      return;
    }
    if (this.sim.respawn(mate.x + RESPAWN_SPACING, mate.y)) {
      this.respawned = true;
      this.net.respawnedBeside();
    }
  }
  /** Counts the ship coming back up without a respawn: a friend revived it. */
  countRevive() {
    const down = this.sim.downed;
    if (this.wasDown && !down && !this.respawned) {
      this.revives++;
    }
    this.wasDown = down;
    this.respawned = false;
  }
  animateWeapon(events) {
    const now2 = this.time.now / 1e3;
    const stats = WEAPON_STATS[this.sim.ship.loadout.weapon];
    const own = events.shots;
    if (events.charges.length > 0) {
      this.weaponFrames.charge(now2, stats.charge);
    }
    if (stats.alternate) {
      for (const shot of own) {
        this.weaponFrames.release(now2, shot.muzzle, stats.muzzles.length);
      }
    } else if (own.length > 0) {
      this.weaponFrames.release(now2, 0, 1);
    }
    this.ship.weapon.setFrame(this.weaponFrames.frame(now2));
  }
  /** Our own big space gun balls that ran out burst into their star, as on every screen (#72). */
  burstExpired(events) {
    for (const e of events.expired) {
      if (e.faction === "own" && e.kind === "bigSpaceGun") {
        this.sim.burst(e.kind, "own", e.x, e.y, e.shotId, this.net?.playerId ?? "");
      }
    }
  }
  drawProjectiles() {
    this.sim.projectiles.items.forEach((p, i) => {
      const sprite = this.projectileSprites[i];
      if (sprite === void 0) {
        return;
      }
      sprite.setVisible(p.active);
      if (!p.active) {
        return;
      }
      sprite.setPosition(p.x, p.y).setRotation(p.angle + SPRITE_FACING);
      if (p.kind === "shard") {
        sprite.play(keys.projectile("autoCannon"), true).setTint(SHARD_TINT).setScale(1);
      } else if (isWeapon(p.kind)) {
        sprite.play(keys.projectile(p.kind), true).clearTint().setScale(1);
      } else if (this.effects) {
        sprite.play(keys.enemyBulletGlow(p.kind), true).clearTint().setScale(BAKED_GLOW_SCALE);
      } else {
        sprite.play(keys.enemyBullet(p.kind), true).clearTint().setScale(1);
      }
      const layer = p.faction === "enemy" ? this.enemyFire : this.world;
      if (sprite.displayList !== layer) {
        sprite.displayList.remove(sprite);
        layer.add(sprite);
      }
    });
  }
  playEffects(events) {
    this.shotsFired += events.shots.length;
    if (!this.effects) {
      return;
    }
    for (const shot of events.shots) {
      this.muzzleFlash.explode(3, shot.x, shot.y);
    }
    for (const p of events.expired) {
      this.puff.explode(4, p.x, p.y);
    }
  }
  /** Sparks where shots land, a hull flash when an enemy bullet hits us, and a shake when a boss falls near us (#355). */
  showHits(net) {
    for (const hit of net.enemyHits) {
      this.puff.explode(HIT_SPARKS, hit.x, hit.y);
    }
    for (const hit of net.hitsOnMe) {
      this.puff.explode(HIT_SPARKS, hit.x, hit.y);
    }
    if (this.effects && net.bossFalls > 0) {
      this.cameras.main.shake(BOSS_FALL_SHAKE_MS, BOSS_FALL_SHAKE_INTENSITY);
      this.debug.shakes++;
    }
  }
  /** Scrolls each layer at its parallax factor and tints it for the ship's ring; TileSprites cannot play animations, so frames step here. */
  scrollBackgrounds(time, deltaMs) {
    const camera = this.cameras.main;
    const frame = Math.floor(time / 1e3 * LAYER_FPS) % LAYER_FRAMES;
    const frameChanged = frame !== this.backgroundFrame;
    this.backgroundFrame = frame;
    const tint = fadeColor(this.backgroundTint, ringTint(this.sim.ship.x, this.sim.ship.y), deltaMs / RING_TINT_FADE_MS);
    const tintChanged = tint !== this.backgroundTint;
    this.backgroundTint = tint;
    for (const { sprite, factor, pieces } of this.backgrounds) {
      sprite.setTilePosition(camera.scrollX * factor, camera.scrollY * factor);
      if (frameChanged && pieces !== void 0) {
        drawLayer(pieces.texture, pieces.sheet, pieces.layout, frame);
      } else if (frameChanged) {
        sprite.setFrame(frame);
      }
      if (tintChanged) {
        sprite.setTint(tint);
      }
    }
  }
  /** Times the GPU's work for each frame, where the browser can (#143). */
  timeGpu() {
    const renderer = this.renderer;
    if (!(renderer instanceof Phaser17.Renderer.WebGL.WebGLRenderer)) {
      return;
    }
    const timer = new GpuTimer(renderer.gl);
    if (!timer.available) {
      return;
    }
    this.gpuTimer = timer;
    renderer.on(Phaser17.Renderer.Events.PRE_RENDER, () => {
      timer.begin();
    });
    renderer.on(Phaser17.Renderer.Events.POST_RENDER, () => {
      timer.end();
    });
  }
  /** Turns the bloom and the vignette on or off: F, or `?effects=0` for a device without a keyboard. The bloom stays off where it draws the world black. */
  setEffects(on) {
    this.effects = on;
    if (this.bloom !== void 0) {
      this.bloom.active = on && !this.bloomBroken;
    }
    this.vignette.setVisible(on);
    this.updateHud();
  }
  /**
   * Turns the bloom off for good in this browser if it draws the world black,
   * as Phaser's parallel filters do on some phones' GPUs (a PowerVR D-Series,
   * #180): a moment after the start, if every sample across the middle of the
   * screen is pure black, which the world's background never is.
   */
  checkBloom() {
    const renderer = this.renderer;
    if (!(renderer instanceof Phaser17.Renderer.WebGL.WebGLRenderer) || this.bloom === void 0) {
      return;
    }
    if (loadBloomBroken()) {
      this.bloomBroken = true;
      this.bloom.active = false;
      return;
    }
    let frames = 0;
    const check = () => {
      frames++;
      if (frames < BLOOM_CHECK_FRAME || this.bloom?.active !== true) {
        return;
      }
      renderer.off(Phaser17.Renderer.Events.POST_RENDER, check);
      const gl = renderer.gl;
      const bound = gl.getParameter(gl.FRAMEBUFFER_BINDING);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      const samples = blankSamples(gl.drawingBufferWidth, gl.drawingBufferHeight).map(({ x, y }) => {
        const pixel = new Uint8Array(4);
        gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
        return pixel;
      });
      gl.bindFramebuffer(gl.FRAMEBUFFER, bound);
      if (allBlack(samples)) {
        this.bloomBroken = true;
        this.bloom.active = false;
        saveBloomBroken();
      }
    };
    renderer.on(Phaser17.Renderer.Events.POST_RENDER, check);
  }
  /** Tells the stutter recorder a frame ended, and of a screen that opened or closed in it (#481). */
  markFrame() {
    const now2 = performance.now();
    this.stutters.frame(now2 - this.lastFrameAt, now2);
    this.judgeQuality(now2 - this.lastFrameAt, now2);
    this.lastFrameAt = now2;
    const screen = this.openScreen();
    if (screen !== this.markedScreen) {
      this.markedScreen = screen;
      this.stutters.mark(`screen ${screen === "" ? "closed" : screen}`);
    }
  }
  /** The screen in front, '' for none. */
  openScreen() {
    if (this.settingsScreen.open) {
      return "settings";
    }
    if (this.maps.open) {
      return "map";
    }
    if (this.introScreen.open) {
      return "intro";
    }
    if (this.victoryScreen.open) {
      return "victory";
    }
    if (this.squadronScreen.open) {
      return "squadrons";
    }
    if (this.elsewhereScreen.open) {
      return "elsewhere";
    }
    return this.sim.downed ? "down" : "";
  }
  /** Copies the debug report (#481), for F9 or the settings' button; whether it worked. */
  copyReport() {
    const text2 = formatReport(this.stutters.report(this.reportContext(), performance.now()));
    this.debug.debugReport = text2;
    return copyText(text2, navigator.clipboard);
  }
  /** The device and the settings, for the debug report (#481, decision 3). */
  reportContext() {
    const renderer = this.renderer;
    const counts = this.net?.counts;
    return {
      browser: navigator.userAgent,
      dpr: window.devicePixelRatio,
      canvas: `${String(this.game.canvas.width)}x${String(this.game.canvas.height)}`,
      window: `${String(window.innerWidth)}x${String(window.innerHeight)}`,
      renderer: renderer instanceof Phaser17.Renderer.WebGL.WebGLRenderer ? rendererName(renderer.gl) : CANVAS_RENDERER,
      resolution: optionRows(this.options()).find((row) => row.id === "resolution")?.value ?? "",
      pixelPerfect: this.displaySettings.pixelPerfect,
      effects: this.effects,
      fpsCap: this.displaySettings.fpsCap,
      touch: this.touchOn,
      online: this.net?.status === "online",
      others: counts?.others ?? 0,
      enemies: counts?.enemies ?? 0
    };
  }
  /** The HUD's frame rate: frames a second, the worst frame of the last second, and the GPU's time where known. */
  fpsLine() {
    const gpu = this.gpuTimer?.last;
    return `${String(Math.round(this.game.loop.actualFps))} fps (worst ${this.frameTimes.worst.toFixed(1)} ms${gpu === void 0 ? "" : `, gpu ${gpu.toFixed(1)} ms`})`;
  }
  updateHud() {
    this.hud.setText([
      // The hint is about keys, so a tablet goes without it (#180, decision 6).
      ...this.touchOn ? [] : [KEY_HINT],
      ...this.showFps ? [this.fpsLine()] : [],
      ...this.diagnostics?.lines() ?? [],
      ...this.diagnostics !== void 0 && this.net?.status === "online" ? [delayLine(this.net.delayTicks, this.net.targetDelayTicks)] : []
    ]);
    this.layoutHud();
    this.updateHudView();
  }
  layoutHud() {
    const dpr = this.dpr();
    this.hud.setPosition(this.scale.width - HUD_MARGIN_PX * dpr, this.scale.height - HUD_MARGIN_PX * dpr);
    this.layoutVersionLabel();
  }
  /**
   * Puts the build on the key hint's line, left of it, wherever F3's lines
   * push the hint (#442, decision 5). On touch, with no hint, it sits in the
   * corner, inside a phone's safe area, and above any lines the HUD shows there.
   */
  layoutVersionLabel() {
    const label = this.versionLabel;
    if (label === void 0) {
      return;
    }
    const hud = this.hud;
    const top = hud.text === "" ? hud.y : hud.y - hud.displayHeight;
    if (this.keyHintMeasure === void 0) {
      label.setOrigin(1, 1).setPosition(hud.x - this.insets.right, Math.min(top, hud.y - this.insets.bottom));
      return;
    }
    label.setOrigin(1, 0).setPosition(hud.x - this.keyHintMeasure.width - VERSION_LABEL_GAP_PX * this.dpr(), top);
  }
  /** Draws the gauge, the panel, the squadmates' cards under the panel and the toasts (#91). */
  updateHudView() {
    const { ship } = this.sim;
    const { loadout } = ship;
    const net = this.net;
    const online = net?.status === "online";
    const owned = this.ownedUnlocks;
    const unlocks = this.net?.unlocks ?? defaultUnlocks();
    const view = (part, tier) => ({ part, file: pickupFile(part), name: partLabel(part, tier), color: tierCss(tier), hint: PART_HINTS[part] });
    const slot = (kind, key, parts, part, tier) => ({
      ...view(part, tier),
      kind,
      key,
      options: ownedParts(parts, owned).map((p) => view(p, unlocks.get(p) ?? 0))
    });
    const info = net?.squadronInfo;
    const here = sectorName(ship.x, ship.y);
    const report = this.reportToast !== void 0 && performance.now() < this.reportToast.until ? this.reportToast.text : void 0;
    const toasts = [connectionToast(net?.status), net?.noticeText, report].filter((t) => t !== void 0);
    const rejoin = rejoinPips(net?.respawnCharges ?? 0, online);
    this.hudView.update({
      slots: [
        slot("weapon", "1", WEAPONS, loadout.weapon, loadout.weaponTier),
        slot("engine", "2", ENGINES, loadout.engine, loadout.engineTier),
        slot("shield", "3", SHIELDS, loadout.shield, loadout.shieldTier)
      ],
      hull: hullPips(ship.damage),
      shield: shieldPips(ship.shield, SHIELD_STATS[loadout.shield].strength),
      column: rejoin === void 0 || net === void 0 ? void 0 : { rejoin, kills: net.seasonKills },
      rows: panelRows({
        squadron: info?.name,
        sector: here === void 0 ? void 0 : { name: here, state: sectorState(here, online ? net.clearedSectors : void 0, net?.frontier) },
        mission: net?.mission,
        attack: net?.attackSector,
        event: net?.eventLine(performance.now()) ?? ""
      }),
      toasts,
      players: net?.vitals ?? [],
      squadron: net?.squadron ?? "",
      joined: info?.members.map((m) => m.playerId) ?? [],
      callout: this.calloutSlot
    });
  }
  /** The state window.voidmarch shows, brought up to date. */
  debugState() {
    const { ship, projectiles } = this.sim;
    this.debug.ship.x = ship.x;
    this.debug.ship.y = ship.y;
    this.debug.ship.angle = ship.angle;
    this.debug.ship.thrusting = ship.thrusting;
    this.debug.damage = damageState(ship.damage);
    this.debug.shield = ship.shield;
    this.debug.shieldShown = this.ship.shieldShown;
    this.debug.rotationSnap = ship.rotationSnap;
    this.debug.controlMode = this.sim.controlMode;
    this.debug.effects = this.effects;
    this.debug.fpsCap = this.game.loop.hasFpsLimit;
    this.debug.cssPixels = this.drawn === "low";
    this.debug.resolution = this.displaySettings.resolution;
    this.debug.autoLow = this.drawn === "autoLow" && this.autoLowShown();
    this.debug.autoSteps = this.autoSteps;
    this.debug.autoQuality = {
      fps: this.autoQuality.fps,
      displayFps: this.displayRate.fps,
      cpuMs: this.autoQuality.cpuMs,
      full: this.autoQuality.full,
      pending: this.autoQuality.waiting !== void 0
    };
    this.debug.pixelPerfect = this.displaySettings.pixelPerfect;
    this.debug.enemyFireGlow = this.effects;
    this.debug.hud = { panel: this.hudView.rowTexts, toasts: this.hudView.toastTexts, cards: this.hudView.cardIds };
    const distance = nearestSide(this.closedSides, this.sim.ship);
    this.debug.field = { distance: Number.isFinite(distance) ? distance : null, zaps: this.fieldZaps, dots: this.fieldGlow.drawn };
    this.debug.projectiles = projectiles.activeCount;
    this.debug.unlocks = Object.fromEntries(this.net?.unlocks ?? []);
    this.debug.pickups = this.pickups.items.map(({ id, part, x, y, dropped }) => ({ id, part, x, y, owner: dropped?.owner ?? "" }));
    this.debug.droppedParts = this.pickups.droppedItems;
    this.debug.ownShards = projectiles.items.filter((p) => p.active && p.faction === "own" && p.kind === "shard").length;
    this.debug.shotsFired = this.shotsFired;
    this.debug.simTicks = this.sim.ticks;
    const { worldView, zoom } = this.cameras.main;
    this.debug.zoom = zoom;
    this.debug.view = { x: worldView.x, y: worldView.y, width: worldView.width, height: worldView.height };
    this.debug.versionLabel = this.versionLabel === void 0 ? void 0 : { text: this.versionLabel.text, box: canvasBox(this.versionLabel) };
    this.debug.hudText = canvasBox(this.hud);
    this.debug.shipOnCanvas = { x: (this.ship.root.x - worldView.x) * zoom, y: (this.ship.root.y - worldView.y) * zoom };
    this.debug.fps = this.game.loop.actualFps;
    this.debug.frameMs = { average: this.frameTimes.average, worst: this.frameTimes.worst };
    this.debug.gameMs = this.gameMs;
    this.debug.stutters = this.stutters.events;
    this.debug.gpuMs = this.gpuTimer?.last;
    this.debug.weaponFrame = Number(this.ship.weapon.frame.name);
    this.debug.audio.sound = this.audioSettings.sound;
    this.debug.audio.music = this.audioSettings.music;
    this.debug.audio.locked = this.sound.locked;
    this.debug.audio.musicPlace = this.audio.musicPlace;
    this.debug.audio.playingMusic = this.audio.playingMusic;
    this.debug.audio.musicVolume = this.audio.musicVolume;
    this.debug.audio.engineVolume = this.audio.engineLevel;
    this.debug.audio.effectsPlayed = this.audio.effects.played;
    this.debug.audio.lastShotVolume = this.audio.effects.lastShotVolume;
    this.debug.audio.fadingMusic = this.audio.fadingMusic;
    this.debug.audio.backend = this.audio.backend;
    this.debug.net.status = this.net?.status ?? "offline";
    this.debug.net.playerId = this.net?.playerId;
    this.debug.net.others = this.net?.others ?? [];
    this.debug.net.delayTicks = this.net?.delayTicks ?? 0;
    this.debug.net.targetDelayTicks = this.net?.targetDelayTicks ?? 0;
    this.debug.net.welcomes = this.net?.welcomes ?? 0;
    this.debug.enemies = this.net?.enemyList ?? [];
    this.debug.enemiesGone = this.net?.enemiesGone ?? [];
    this.debug.enemiesDestroyed = this.net?.enemiesDestroyed ?? 0;
    this.debug.lastEnemyDestroyed = this.net?.lastEnemyDestroyed;
    this.debug.hitsTaken = this.net?.hitsTaken ?? 0;
    this.debug.rams = this.net?.rams ?? 0;
    this.debug.downed = this.sim.downed;
    this.debug.revive = ship.revive;
    this.debug.canRespawn = this.sim.canRespawn;
    this.debug.downLabel = this.ship.downText;
    this.debug.reviveBar = this.ship.reviveShown;
    this.debug.revives = this.revives;
    this.debug.downPanel = this.downPanel.visible ? [this.downPanel.text, ...this.downPanelHint.visible ? [this.downPanelHint.text] : []].join("\n") : void 0;
    this.debug.respawnCharges = this.net?.respawnCharges ?? 0;
    this.debug.notice = this.net?.noticeText;
    this.debug.notices = this.net?.notices ?? this.debug.notices;
    this.debug.squadron = this.net?.squadron ?? "";
    this.debug.squadronScreen = this.squadronScreen.open;
    this.debug.victoryScreen = this.victoryScreen.open;
    this.debug.settingsScreen = this.settingsScreen.open;
    this.debug.pointerLocked = this.pointerLocked;
    this.debug.fullscreen = fullscreenState();
    this.debug.crosshair = this.crosshair === void 0 ? void 0 : { ...this.crosshair };
    this.debug.introScreen = this.introScreen.open;
    this.debug.hint = this.hintView.text;
    this.debug.hintsShown = [...this.hintView.history];
    this.debug.captain = this.captainBox.current;
    this.debug.captainLines = [...this.captainBox.history];
    this.debug.captainSyllables = this.captainSyllables;
    this.debug.bannersShown = [...this.bannersShown];
    this.debug.standings = { join: this.standingsJoin.rows, down: this.standingsDown.rows };
    this.debug.touchButtons = this.touchButtonRects.map((b) => b.button);
    this.debug.touchSticks = this.touch.sticks().map((s) => s.role);
    this.debug.touchFiring = this.touch.firing;
    this.debug.mapOpen = this.maps.open;
    this.debug.openRings = this.net?.frontier.openRings ?? 0;
    this.debug.openedSectors = [...this.net?.frontier.opened ?? []];
    this.debug.mapLayout = { ...this.maps.layout };
    this.debug.boss = this.bossBar.current;
    this.debug.mission = this.net?.mission;
    const toCss = window.innerWidth / Math.max(1, this.scale.width);
    this.debug.edgeArrows = [this.missionLabel, this.attackLabel, this.helpLabel].filter((label) => label.visible).map((label) => label.text);
    this.debug.edgeArrowBoxes = [this.missionLabel, this.attackLabel, this.helpLabel].flatMap((label) => {
      const box = this.edgeArrowBoxes.get(label);
      return label.visible && box !== void 0 ? [{ text: label.text, box: { ...box } }] : [];
    });
    this.debug.hudBoxes = this.hudBoxes().map(({ x, y, width, height }) => ({ x, y, width, height }));
    this.debug.missionArrowTip = this.missionArrowTip === void 0 ? void 0 : { x: this.missionArrowTip.x * toCss, y: this.missionArrowTip.y * toCss };
    this.debug.lastClear = this.net?.lastClear;
    this.debug.clearedSectors = this.net?.status === "online" ? [...this.net.clearedSectors].sort() : [];
    this.debug.worldEvent = this.net?.worldEvent === void 0 ? void 0 : this.net.eventLine(performance.now());
    this.debug.missionBanner = this.announcement.text;
    this.debug.missionBannerFont = this.announcement.font;
    this.debug.sector = sectorLine(this.sim.ship.x, this.sim.ship.y, this.net?.status === "online" ? this.net.clearedSectors : void 0, this.net?.frontier);
    this.debug.derelicts = this.net?.derelictList ?? [];
    this.debug.rescues = this.net?.rescues ?? 0;
    this.debug.teleports = this.net?.teleports ?? 0;
    this.debug.departing = this.net?.departingCount ?? 0;
    return this.debug;
  }
};
var loadoutKey = (l) => `${l.weapon}:${l.engine}:${l.shield}:${String(l.weaponTier)}${String(l.engineTier)}${String(l.shieldTier)}`;

// src/main.ts
function start({ door, intro, token, rules, displayRate }) {
  const assets = Promise.all([
    loadSim(
      orDownload(rules, versioned(RULES.url), (bytes) => {
        door.receive(RULES.key, bytes);
      })
    ).then(() => {
      door.loaded(RULES.key);
    }),
    ...FONTS.map(async (font) => {
      await document.fonts.load(`16px '${font.name}'`).catch(() => []);
      door.loaded(font.key);
    })
  ]);
  let versionLabel2;
  const version = readVersionLabel().then((label) => {
    versionLabel2 = label;
  });
  const early = new EarlySocket(
    Promise.all([door.downloaded, token]).then(([, t]) => t),
    () => new WebSocket(gameSocketUrl(window.location))
  );
  const display = loadDisplaySettings();
  let sandbox2;
  const size = windowSize(void 0);
  const boot = new BootScene({
    loading: (key, fraction) => {
      door.advance(key, fraction);
    },
    loaded: (key) => {
      door.loaded(key);
    },
    go: Promise.all([assets, version, token]).then(([, , t]) => t),
    game: () => sandbox2 = new SandboxScene({
      intro,
      ready: () => {
        door.start();
      },
      early: () => early.take(),
      versionLabel: versionLabel2,
      displayRate
    })
  });
  const game = new Phaser18.Game({
    type: Phaser18.AUTO,
    parent: "game",
    backgroundColor: "#05030a",
    pixelArt: true,
    roundPixels: true,
    banner: false,
    // Sized in device pixels and shown at CSS size, so pixel art stays even
    // at any display scaling (see display.ts).
    scale: {
      mode: Phaser18.Scale.NONE,
      width: size.width,
      height: size.height,
      zoom: size.zoom
    },
    scene: [boot],
    // V caps it at 60 (#143); 0 follows the display. Phaser's smoothing would cap frames at 1/60 s around a focus change (#322).
    fps: { limit: display.fpsCap ? FPS_CAP : 0, smoothStep: false }
  });
  fitToWindow(game, () => sandbox2?.drawn);
}
function windowSize(drawn) {
  const display = loadDisplaySettings();
  const resolution = drawn ?? drawnResolution(display.resolution, loadAutoSteps(Date.now(), void 0));
  return renderSize(window.innerWidth, window.innerHeight, window.devicePixelRatio, resolution, display.pixelPerfect);
}
function fitToWindow(game, drawn) {
  const fit = () => {
    const size = windowSize(drawn());
    game.scale.resize(size.width, size.height);
    game.scale.setZoom(size.zoom);
  };
  window.addEventListener("resize", fit);
  const refit = () => {
    requestAnimationFrame(fit);
  };
  document.addEventListener("fullscreenchange", refit);
  document.addEventListener("webkitfullscreenchange", refit);
  const watchRatio = () => {
    window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`).addEventListener(
      "change",
      () => {
        fit();
        watchRatio();
      },
      { once: true }
    );
  };
  watchRatio();
}
export {
  start
};
