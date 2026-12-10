// The Farlands launch base: a pad in the Underworld sends you 50,000 blocks
// out, to a deck between every orbital facility, with sky cannons for the
// orbital strikes and a TARGET COMPUTER anyone can use (no operator needed).
//
// The base builds itself once, the first time someone steps on the gate:
// deck first (you are sent over as soon as it's down), then the sky cannons,
// then one facility at a time. Building places big structures, which costs
// the game a few heavy ticks, so it only starts when a player asks for it
// rather than in the background while people are playing. Progress is saved,
// so it carries on after a restart.
import { BlockPermutation, BlockVolume, Player, system, world } from "@minecraft/server";
import { ActionFormData, ModalFormData } from "@minecraft/server-ui";
import { LANDMARKS, UNDERWORLD_PAD, UNDERWORLD_RETURN } from "./farlands_config.js";
import { CHEST, CONSOLE, DECK, FACILITIES, HOME_PAD, HUB, HUB_ARRIVE, SKY_CANNONS, SKY_Y } from "./farlands_layout.js";
import { placeBuild, withLoaded } from "./builds/place.js";
import { BUILDS } from "./builds/catalog.js";
import { GROUND } from "./builds/ground.js";
import { getCannons, setCannons } from "./store.js";
import { WEAPON_DEFS } from "./weapons/defs.js";
import { launchWeapon, stockSpecimens } from "./weapons/control.js";
import { STRIKES, fireStrike } from "./strikes.js";
import { chooseStrike, chooseWeapon, makeDetonator, setFarlandsAim, tryLaunchAt } from "./apocalypse/control.js";
import { PREFIX, protectedReason } from "./strike.js";

const OW = "minecraft:overworld";
const ow = () => world.getDimension(OW);
const PROGRESS = "farlands:progress";
const STEPS = ["hub", "deck", "sky", ...FACILITIES.map((f) => f.kind), "ground", "done"];
const STARTED = "farlands:started";
function setStarted() {
  world.setDynamicProperty(STARTED, true);
}

function safe(fn) {
  try {
    return fn();
  } catch {
    return undefined;
  }
}

// -- progress -----------------------------------------------------------------------

/** How many build steps are finished (0 .. STEPS.length - 1). */
export function farlandsProgress() {
  const v = world.getDynamicProperty(PROGRESS);
  return typeof v === "number" ? v : 0;
}
function setProgress(n) {
  world.setDynamicProperty(PROGRESS, n);
  // Also on a scoreboard, so other packs (and the map's smoke test) can see it.
  safe(() => {
    const o = world.scoreboard.getObjective("farlands") ?? world.scoreboard.addObjective("farlands", "Farlands base");
    o.setScore("progress", n);
  });
}
export function farlandsReady() {
  return farlandsProgress() >= 1; // the hub is there: safe to arrive
}
export function farlandsDone() {
  return STEPS[farlandsProgress()] === "done";
}

let building = false;
let failures = 0;

/** Build the next missing step, then the one after, until done. */
export function buildFarlands(log = (m) => console.log("[farlands] " + m)) {
  if (building || farlandsDone()) return;
  building = true;
  const step = STEPS[farlandsProgress()];
  const next = (ok, msg) => {
    building = false;
    log(`${step}: ${ok ? "done" : "FAILED"}${msg ? " - " + msg : ""}`);
    // A failed step is retried (up to 3 times), then skipped so it can't block the rest.
    failures = ok ? 0 : failures + 1;
    if (ok || failures >= 3) {
      failures = 0;
      setProgress(farlandsProgress() + 1);
    }
    system.runTimeout(() => buildFarlands(log), ok ? 40 : 200);
  };
  try {
    if (step === "hub") system.runJob(guarded(buildHubFirst(() => next(true)), (e) => next(false, e)));
    else if (step === "deck") system.runJob(guarded(buildDeck(() => next(true)), (e) => next(false, e)));
    else if (step === "sky") system.runJob(guarded(buildSky(() => next(true)), (e) => next(false, e)));
    else if (step === "ground") system.runJob(guarded(groundAll(() => next(true)), (e) => next(false, e)));
    else placeFacility(FACILITIES.find((f) => f.kind === step), next);
  } catch (e) {
    next(false, String(e));
  }
}

/** Run a build generator, reporting a throw instead of silently stopping the job. */
function* guarded(gen, onError) {
  try {
    yield* gen;
  } catch (e) {
    onError(String(e));
  }
}

// -- the deck -------------------------------------------------------------------------

const B = (name, states) => BlockPermutation.resolve(name, states);

function* fillLoaded(dim, min, max, block) {
  // In slices that stay well under the fill limit and the ticking-area size.
  for (let x = min.x; x <= max.x; x += 48) {
    const x2 = Math.min(max.x, x + 47);
    const box = { min: { x, y: min.y, z: min.z }, max: { x: x2, y: max.y, z: max.z } };
    yield* withLoaded(dim, box, () => {
      dim.fillBlocks(new BlockVolume(box.min, box.max), block);
    });
    yield;
  }
}

/** Just the middle of the deck and the hub, so the first visitor can be sent over quickly. */
function* buildHubFirst(done) {
  const dim = ow();
  const y = DECK.y;
  yield* fillLoaded(dim, { x: HUB.x - 20, y, z: DECK.minZ }, { x: HUB.x + 20, y, z: DECK.maxZ }, "minecraft:polished_blackstone");
  const hubBox = { min: { x: HUB.x - 8, y: y, z: HUB.z - 8 }, max: { x: HUB.x + 8, y: y + 3, z: HUB.z + 16 } };
  yield* withLoaded(dim, hubBox, () => buildHub(dim));
  done();
}

function* buildDeck(done) {
  const dim = ow();
  const y = DECK.y;
  yield* fillLoaded(dim, { x: DECK.minX, y, z: DECK.minZ }, { x: DECK.maxX, y, z: DECK.maxZ }, "minecraft:polished_blackstone");
  // Edges, lights and a low glass rail on the long sides (gaps where each facility meets the deck).
  yield* fillLoaded(dim, { x: DECK.minX, y, z: DECK.minZ }, { x: DECK.maxX, y, z: DECK.minZ }, "minecraft:polished_blackstone_bricks");
  yield* fillLoaded(dim, { x: DECK.minX, y, z: DECK.maxZ }, { x: DECK.maxX, y, z: DECK.maxZ }, "minecraft:polished_blackstone_bricks");
  for (let x = DECK.minX; x <= DECK.maxX; x += 48) {
    const box = { min: { x, y, z: DECK.minZ }, max: { x: Math.min(DECK.maxX, x + 47), y: y + 1, z: DECK.maxZ } };
    yield* withLoaded(dim, box, () => {
      for (let xx = box.min.x; xx <= box.max.x; xx++) {
        for (const z of [DECK.minZ, DECK.maxZ]) {
          const opening = FACILITIES.some((f) => Math.abs(xx - f.stand.x) <= 4 && Math.sign(z - HUB.z) === Math.sign(f.stand.z - HUB.z));
          if (!opening) dim.setBlockType({ x: xx, y: y + 1, z }, "minecraft:tinted_glass");
        }
        if ((xx - DECK.minX) % 8 === 0) {
          dim.setBlockType({ x: xx, y, z: DECK.minZ + 2 }, "minecraft:shroomlight");
          dim.setBlockType({ x: xx, y, z: DECK.maxZ - 2 }, "minecraft:shroomlight");
          dim.setBlockType({ x: xx, y, z: HUB.z }, "minecraft:sea_lantern");
        }
      }
      if (box.min.x === DECK.minX) for (let z = DECK.minZ; z <= DECK.maxZ; z++) dim.setBlockType({ x: DECK.minX, y: y + 1, z }, "minecraft:tinted_glass");
      if (box.max.x === DECK.maxX) for (let z = DECK.minZ; z <= DECK.maxZ; z++) dim.setBlockType({ x: DECK.maxX, y: y + 1, z }, "minecraft:tinted_glass");
    });
    yield;
  }
  // The hub: target computer, detonator chest, pad home.
  const hubBox = { min: { x: HUB.x - 8, y: y, z: HUB.z - 8 }, max: { x: HUB.x + 8, y: y + 3, z: HUB.z + 16 } };
  yield* withLoaded(dim, hubBox, () => buildHub(dim));
  done();
}

/** A standing sign; `dir` is the way its text faces (0 south, 4 west, 8 north, 12 east). */
function sign(dim, at, dir, text) {
  dim.getBlock(at)?.setPermutation(B("minecraft:standing_sign", { ground_sign_direction: dir }));
  safe(() => dim.getBlock(at)?.getComponent("minecraft:sign")?.setText(text));
}

function buildHub(dim) {
  // Target computer: a crying-obsidian desk with a button on top.
  for (let dx = -1; dx <= 1; dx++) dim.setBlockType({ x: CONSOLE.x + dx, y: CONSOLE.y, z: CONSOLE.z }, "minecraft:crying_obsidian");
  dim.getBlock({ x: CONSOLE.x, y: CONSOLE.y + 1, z: CONSOLE.z })?.setPermutation(B("minecraft:polished_blackstone_button", { facing_direction: 1 }));
  sign(dim, { x: CONSOLE.x - 1, y: CONSOLE.y + 1, z: CONSOLE.z }, 0, "§lTARGET\nCOMPUTER\n§rPress the\nbutton");
  // Detonators for everyone.
  dim.setBlockType(CHEST, "minecraft:chest");
  const inv = safe(() => dim.getBlock(CHEST)?.getComponent("minecraft:inventory")?.container);
  if (inv) for (let i = 0; i < 6; i++) safe(() => inv.setItem(i, makeDetonator()));
  sign(dim, { x: CHEST.x, y: CHEST.y + 1, z: CHEST.z }, 0, "§lDETONATORS\n§rCast one at a\ntarget to fire");
  // The pad home.
  for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) dim.setBlockType({ x: HOME_PAD.x + dx, y: HOME_PAD.y, z: HOME_PAD.z + dz }, "minecraft:crying_obsidian");
  for (const [dx, dz] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) {
    for (let h = 1; h <= 3; h++) dim.setBlockType({ x: HOME_PAD.x + dx, y: HOME_PAD.y + h, z: HOME_PAD.z + dz }, "minecraft:obsidian");
    dim.setBlockType({ x: HOME_PAD.x + dx, y: HOME_PAD.y + 4, z: HOME_PAD.z + dz }, "minecraft:soul_lantern");
  }
  sign(dim, { x: HOME_PAD.x, y: HOME_PAD.y + 1, z: HOME_PAD.z - 3 }, 8, "§lBACK TO THE\nUNDERWORLD\n§rStand on the\npad");
  sign(dim, { x: HUB_ARRIVE.x - 0.5 + 2, y: HUB.y, z: HUB_ARRIVE.z - 0.5 }, 4, "§lTHE FARLANDS\n§rOrbital launch\nbase");
}

// -- sky cannons ----------------------------------------------------------------------

/** A cannon hanging in the sky, barrel pointing down, over the deck. */
function* buildSky(done) {
  const dim = ow();
  for (const c of SKY_CANNONS) {
    const box = { min: { x: c.x - 6, y: SKY_Y - 4, z: c.z - 6 }, max: { x: c.x + 6, y: SKY_Y + 20, z: c.z + 6 } };
    yield* withLoaded(dim, box, () => {
      const put = (x, y, z, b) => dim.setBlockType({ x: c.x + x, y: SKY_Y + y, z: c.z + z }, b);
      for (let y = 0; y <= 20; y++) {
        const r = y < 6 ? 2 : y < 8 ? 4 : y < 16 ? 3 : y < 18 ? 4 : 2;
        for (let x = -r; x <= r; x++) {
          for (let z = -r; z <= r; z++) {
            const d = Math.hypot(x, z);
            if (d > r + 0.3) continue;
            const edge = d > r - 0.8;
            let b = "minecraft:air";
            if (edge) b = y === 6 || y === 7 || y === 16 || y === 17 ? "minecraft:obsidian" : y < 6 ? "minecraft:polished_blackstone" : "minecraft:iron_block";
            else if (y === 0) b = c.strike === "tnt" ? "minecraft:tnt" : c.strike === "creeper" ? "minecraft:green_concrete" : c.strike === "arrows" ? "minecraft:target" : "minecraft:crying_obsidian";
            else if (y === 20) b = "minecraft:iron_block";
            else b = y % 4 === 1 ? "minecraft:sea_lantern" : "minecraft:black_stained_glass";
            put(x, y, z, b);
          }
        }
      }
      // Fins.
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (let y = 12; y <= 22; y++) for (let k = 4; k <= 5; k++) put(dx * k, y - 2, dz * k, "minecraft:polished_blackstone_bricks");
    });
    yield;
  }
  done();
}

// -- the facilities -------------------------------------------------------------------

const YAW = { north: 180, south: 0 };

function placeFacility(f, next) {
  if (!f) return next(false, "unknown facility");
  if (getCannons().some((c) => c.kind === f.kind && c.dim === OW && c.box && Math.abs((c.box.min.x + c.box.max.x) / 2 - f.stand.x) < 8)) {
    return next(true, "already there");
  }
  // placeBuild works from a builder's position and facing: stand in an invisible one.
  const builder = {
    dimension: ow(),
    location: { x: f.stand.x + 0.5, y: HUB.y, z: f.stand.z + 0.5 },
    getRotation: () => ({ x: 0, y: YAW[f.facing] }),
    onScreenDisplay: { setActionBar() {} },
  };
  let finished = false;
  const finish = (ok, msg) => {
    if (finished) return;
    finished = true;
    next(ok, msg);
  };
  const before = new Set(getCannons().map((c) => c.id));
  placeBuild(/** @type {any} */ (builder), f.kind, (msg) => {
    if (!/§c/.test(msg)) return;
    // Forget a half-placed facility so the retry places it again (over the same spot).
    setCannons(getCannons().filter((c) => before.has(c.id)));
    finish(false, msg.replace(/§./g, ""));
  }, ({ corner, dimension }) => {
    const placed = getCannons().find((c) => c.kind === f.kind && c.dim === dimension.id && c.box.min.x === corner.x && c.box.min.z === corner.z);
    if (placed && WEAPON_DEFS[f.kind]) safe(() => stockSpecimens(placed));
    if (!placed) return finish(true);
    // The facility was made for real terrain: give it its ground before calling it done.
    system.runJob(guarded(groundThen(placed, () => finish(true)), (e) => finish(true, "ground: " + e)));
  });
}

// -- ground under the facilities ---------------------------------------------------------

/**
 * The facilities were built to sit in real terrain: below ground they use
 * structure void for dirt, so out here the entrance tunnel had no side walls
 * and the entrance hut floated on its own past the cannon. GROUND (generated
 * from the structures) lists the cells that need to be solid: a floor across
 * the whole footprint at deck height, joined to the deck, and walls around
 * every underground room and tunnel. Then lights lead from the deck to the
 * entrance, with a sign where the facility meets the deck.
 */
const GROUND_DONE = "farlands:ground:";
const FLOOR = "minecraft:polished_blackstone";
const WALL = "minecraft:blackstone";
/** Where each facility's entrance hut is, in its own coordinates, and the path of lights to it. */
const PATHS = {
  weapon: [[56, 110], [34, 100], [34, 0], [56, 0]], // round the cannon to the hut's door on its far side
  apocalypse: [[80, 0], [80, 2]],
};

function groundKey(c) {
  return GROUND_DONE + c.kind + "@" + c.box.min.x + "," + c.box.min.z;
}

function* groundThen(c, done) {
  yield* groundFacility(c);
  done();
}

function* groundFacility(c) {
  const runs = GROUND[c.kind];
  const build = BUILDS[c.kind];
  if (!runs || !build || world.getDynamicProperty(groundKey(c)) === true) return;
  const dim = ow();
  const o = c.box.min;
  const floorY = -build.baseY - 1;
  const floorCells = new Set();
  for (let sx = 0; sx < build.size.x; sx += 48) {
    const box = { min: { x: o.x + sx, y: o.y, z: o.z }, max: { x: o.x + Math.min(build.size.x, sx + 48) - 1, y: o.y + floorY, z: o.z + build.size.z - 1 } };
    yield* withLoaded(dim, box, function* () {
      let n = 0;
      for (let i = 0; i < runs.length; i += 4) {
        const [x, y, z, len] = [runs[i], runs[i + 1], runs[i + 2], runs[i + 3]];
        if (x < sx || x >= sx + 48) continue;
        if (y === floorY) for (let k = 0; k < len; k++) floorCells.add(x + "," + (z + k));
        const a = { x: o.x + x, y: o.y + y, z: o.z + z };
        dim.fillBlocks(new BlockVolume(a, { x: a.x, y: a.y, z: a.z + len - 1 }), y === floorY ? FLOOR : WALL);
        if (++n % 64 === 0) yield;
      }
    });
    yield;
  }
  // Lights to the entrance, set into the new floor only.
  const path = PATHS[c.kind === "apocalypse" ? "apocalypse" : "weapon"];
  const lights = [];
  for (let i = 1; i < path.length; i++) {
    const [x0, z0] = path[i - 1];
    const [x1, z1] = path[i];
    const steps = Math.max(Math.abs(x1 - x0), Math.abs(z1 - z0));
    for (let k = 0; k <= steps; k += 4) lights.push([x0 + Math.round(((x1 - x0) * k) / steps), z0 + Math.round(((z1 - z0) * k) / steps)]);
  }
  const north = c.box.max.z < HUB.z;
  const lightBox = { min: { x: o.x, y: o.y + floorY, z: o.z }, max: { x: c.box.max.x, y: o.y + floorY + 2, z: c.box.max.z } };
  for (let sx = 0; sx < build.size.x; sx += 48) {
    const box = { min: { ...lightBox.min, x: o.x + sx }, max: { ...lightBox.max, x: o.x + Math.min(build.size.x, sx + 48) - 1 } };
    yield* withLoaded(dim, box, () => {
      for (const [x, z] of lights) {
        if (x < sx || x >= sx + 48 || !floorCells.has(x + "," + z)) continue;
        safe(() => dim.setBlockType({ x: o.x + x, y: o.y + floorY, z: o.z + z }, "minecraft:sea_lantern"));
      }
    });
    yield;
  }
  // A sign on the deck where the facility meets it.
  const signAt = { x: Math.floor((c.box.min.x + c.box.max.x + 1) / 2), y: DECK.y + 1, z: north ? DECK.minZ + 2 : DECK.maxZ - 2 };
  yield* withLoaded(dim, { min: { ...signAt, y: DECK.y }, max: { ...signAt, y: DECK.y + 2 } }, () => {
    sign(dim, signAt, north ? 0 : 8, north ? "§lENTRANCE\n§rFar side of the\ncannon. Follow\nthe lights" : "§lENTRANCE\n§rThe hut just\npast the deck");
  });
  world.setDynamicProperty(groundKey(c), true);
}

/** Ground for every facility already at the base (worlds built before this existed). */
function* groundAll(done) {
  for (const c of getCannons()) {
    if (c.dim !== OW || !c.box || c.box.min.x < HUB.x - 1000) continue;
    yield* groundFacility(c);
  }
  done();
}

// -- the pads -------------------------------------------------------------------------

/** player id -> tick they may use a pad again */
const padCooldown = new Map();

function onPad(p, pad) {
  if (!pad) return false;
  const l = p.location;
  return Math.abs(l.x - (pad.x + 0.5)) <= 1.5 && Math.abs(l.z - (pad.z + 0.5)) <= 1.5 && l.y >= pad.y + 0.5 && l.y <= pad.y + 2.5;
}

export function sendToFarlands(player) {
  if (!farlandsReady()) {
    if (!building) {
      setStarted();
      buildFarlands();
      player.sendMessage(PREFIX + "§eThe Farlands base is being built for the first time. Stay on the pad: you'll be sent over in a few seconds.");
    } else safe(() => player.onScreenDisplay.setActionBar("§eBuilding the Farlands base... stay on the pad"));
    return false;
  }
  player.teleport(HUB_ARRIVE, { dimension: ow(), facingLocation: { x: CONSOLE.x + 0.5, y: CONSOLE.y + 1, z: CONSOLE.z + 0.5 } });
  safe(() => player.addEffect("minecraft:resistance", 100, { amplifier: 4, showParticles: false }));
  safe(() => player.onScreenDisplay.setTitle("§5§lTHE FARLANDS", { subtitle: "§7orbital launch base", fadeInDuration: 5, stayDuration: 50, fadeOutDuration: 10 }));
  // Said once per visit to the base, not every time the pad fires.
  if (!welcomed.has(player.id)) {
    welcomed.add(player.id);
    player.sendMessage(PREFIX + "§dPress the §lTARGET COMPUTER§r§d button (or cast a detonator here) to fire any cannon anywhere.");
  }
  return true;
}

/** Players who have had the Farlands hint this session. */
const welcomed = new Set();

/** In the Farlands (anywhere near the base). */
function atBase(p) {
  return safe(() => p.dimension.id) === OW && p.location.x > HUB.x - 1000;
}

// A detonator cast at the base opens the TARGET COMPUTER: everything in sight here is the base itself.
setFarlandsAim((player) => {
  if (!atBase(player)) return false;
  openComputer(player).catch((e) => console.warn("[farlands] computer: " + e));
  return true;
});

function sendHome(player) {
  const back = UNDERWORLD_RETURN ?? world.getDefaultSpawnLocation();
  player.teleport({ x: back.x, y: back.y, z: back.z }, { dimension: ow() });
}

system.runInterval(() => {
  const now = system.currentTick;
  for (const p of safe(() => world.getPlayers()) ?? []) {
    if (safe(() => p.dimension.id) !== OW) continue;
    if (!farlandsDone() && atBase(p) && ((now / 5) | 0) % 8 === 0) {
      safe(() => p.onScreenDisplay.setActionBar(`§7Building the base... ${farlandsProgress()}/${STEPS.length - 1}§8 (cannons appear as they finish)`));
    }
    // Start building as soon as someone walks up to the gate, for a head start.
    if (UNDERWORLD_PAD && !farlandsReady() && !building && world.getDynamicProperty(STARTED) !== true) {
      const l = p.location;
      if (Math.abs(l.x - UNDERWORLD_PAD.x) < 20 && Math.abs(l.z - UNDERWORLD_PAD.z) < 20 && Math.abs(l.y - UNDERWORLD_PAD.y) < 8) {
        setStarted();
        buildFarlands();
      }
    }
    if ((padCooldown.get(p.id) ?? 0) > now) continue;
    if (onPad(p, UNDERWORLD_PAD)) {
      padCooldown.set(p.id, now + (farlandsReady() ? 60 : 40));
      safe(() => sendToFarlands(p));
    } else if (onPad(p, HOME_PAD)) {
      padCooldown.set(p.id, now + 60);
      safe(() => sendHome(p));
    } else if (p.location.x > HUB.x - 1000 && p.location.y < HUB.y - 50 && farlandsReady()) {
      // Fell off the base: catch them before the void does.
      padCooldown.set(p.id, now + 40);
      safe(() => p.teleport(HUB_ARRIVE, { dimension: ow() }));
      safe(() => p.addEffect("minecraft:resistance", 60, { amplifier: 4, showParticles: false }));
      safe(() => p.sendMessage(PREFIX + "§eCaught you! The void is a long way down."));
    }
  }
}, 5);

// -- the target computer --------------------------------------------------------------

/** Everything the computer can fire: placed facilities first, then the orbital strikes. */
export function computerWeapons() {
  const out = [];
  for (const f of FACILITIES) {
    const c = getCannons().find((x) => x.kind === f.kind && x.dim === OW && x.box);
    if (!c) continue;
    const label = f.kind === "apocalypse" ? "PROJECT APOCALYPSE" : WEAPON_DEFS[f.kind]?.label ?? f.kind;
    out.push({ id: f.kind, label: f.kind === "pearl" ? "PEARL TRAVEL (takes you there)" : label, facility: c });
  }
  for (const [kind, s] of Object.entries(STRIKES)) out.push({ id: kind, label: s.label, strike: kind });
  return out;
}

/** Fire `weapon` (from computerWeapons) at `target` {dim,x,y,z,surface?}. Returns problems ([] = fired). */
export function fireFromComputer(player, weapon, target) {
  if (weapon.strike) {
    chooseStrike(player, weapon.strike, weapon.strike === "creeper" ? { count: 50 } : {});
    return fireStrike(player, weapon.strike, { ...target, surface: true }, weapon.strike === "creeper" ? { count: 50 } : {});
  }
  chooseWeapon(player, weapon.facility.id, weapon.id === "apocalypse" ? "apocalypse" : undefined);
  const t = { dim: target.dim, x: target.x, y: target.y, z: target.z, cap: target.cap };
  if (weapon.id === "apocalypse") {
    const r = tryLaunchAt(player, weapon.facility, t);
    return Array.isArray(r) ? r : [];
  }
  const r = launchWeapon(player, weapon.facility, t, true);
  return Array.isArray(r) ? r : [];
}

/** Typed coordinates: aim at the ground, searched for under the glass sky canopy (y 92 and up). */
const CANOPY_BOTTOM = 91;
function coordTarget(x, z) {
  return { dim: OW, x: Math.floor(x), y: 70, z: Math.floor(z), cap: CANOPY_BOTTOM };
}

async function openComputer(player) {
  const weapons = computerWeapons();
  const pick = new ActionFormData().title("TARGET COMPUTER").body("Pick a weapon.");
  for (const w of weapons) pick.button(w.strike ? `§4${w.label}\n§8sky cannon` : `§5${w.label}\n§8facility`);
  const a = await pick.show(player);
  if (a.canceled || a.selection === undefined) return;
  const weapon = weapons[a.selection];

  const where = new ActionFormData().title(weapon.label).body("Where should it land?");
  const choices = [];
  const others = world.getPlayers().filter((p) => p.id !== player.id && p.dimension.id === OW);
  for (const l of LANDMARKS.filter((l) => !protectedReason({ dim: OW, x: l.x, y: l.y, z: l.z }))) {
    where.button(l.name);
    choices.push(() => ({ dim: OW, x: Math.floor(l.x), y: Math.floor(l.y), z: Math.floor(l.z), cap: Math.floor(l.y) + 2 }));
  }
  for (const o of others) {
    where.button(`§2Player: ${o.name}`);
    choices.push(() => (o.isValid ? { dim: OW, x: Math.floor(o.location.x), y: Math.floor(o.location.y), z: Math.floor(o.location.z), cap: Math.floor(o.location.y) + 2 } : undefined));
  }
  where.button("§9Type coordinates...");
  choices.push("coords");
  const b = await where.show(player);
  if (b.canceled || b.selection === undefined) return;
  let target;
  if (choices[b.selection] === "coords") {
    const m = await new ModalFormData().title("Coordinates").textField("X", "e.g. 120").textField("Z", "e.g. -40").show(player);
    if (m.canceled || !m.formValues) return;
    const x = Number(m.formValues[0]);
    const z = Number(m.formValues[1]);
    if (!Number.isFinite(x) || !Number.isFinite(z)) {
      player.sendMessage(PREFIX + "§cThose aren't numbers.");
      return;
    }
    target = coordTarget(x, z);
  } else target = /** @type {any} */ (choices[b.selection])();
  if (!target) return;
  const problems = fireFromComputer(player, weapon, target);
  if (problems.length) player.sendMessage(PREFIX + "§c" + problems[0]);
  else player.sendMessage(PREFIX + `§aFIRING ${weapon.label}§r §7at ${target.x} ${target.z}.`);
}

/** Button handler (main.js). Returns true if it was the computer's button. */
export function onComputerButton(block, source) {
  const l = block.location;
  if (block.dimension.id !== OW || l.x !== CONSOLE.x || l.y !== CONSOLE.y + 1 || l.z !== CONSOLE.z) return false;
  if (source instanceof Player) openComputer(source).catch((e) => console.warn("[farlands] computer: " + e));
  return true;
}

// -- /scriptevent orbital:farlands (command blocks, testing) ------------------------------

/**
 * `status` | `build` | `go` | `home` | `fire <weapon> <x> <z>` | `fire <weapon> landmark <n>`.
 * Acts as the player who ran it, or the first player online.
 */
export function farlandsCommand(text, source) {
  const a = (text ?? "").trim().split(/\s+/);
  const player = source instanceof Player ? source : world.getPlayers()[0];
  if (a[0] === "status") {
    const placed = computerWeapons().filter((w) => w.facility).map((w) => w.id);
    return `progress ${farlandsProgress()}/${STEPS.length - 1} (${STEPS[farlandsProgress()]}); facilities: ${placed.join(",") || "none"}; pad ${JSON.stringify(UNDERWORLD_PAD)}`;
  }
  if (a[0] === "build") {
    setStarted();
    buildFarlands();
    return "building";
  }
  if (!player) return "no player";
  if (a[0] === "go") return sendToFarlands(player) ? "sent" : "not ready";
  if (a[0] === "home") {
    sendHome(player);
    return "home";
  }
  if (a[0] === "fire") {
    const weapon = computerWeapons().find((w) => w.id === a[1]);
    if (!weapon) return `no weapon ${a[1]} (have ${computerWeapons().map((w) => w.id).join(",")})`;
    let target;
    if (a[2] === "landmark") {
      const l = LANDMARKS[Number(a[3])];
      if (!l) return "no such landmark";
      target = { dim: OW, x: l.x, y: l.y, z: l.z, cap: l.y + 2 };
    } else target = coordTarget(Number(a[2]), Number(a[3]));
    const problems = fireFromComputer(player, weapon, target);
    return problems.length ? `refused: ${problems.join("; ")}` : `fired ${weapon.id} at ${target.x} ${target.z}`;
  }
  return "usage: status | build | go | home | fire <weapon> <x> <z> | fire <weapon> landmark <n>";
}

// -- start building -------------------------------------------------------------------

// A build that was under way when the world closed carries on when it opens again.
system.runTimeout(() => {
  safe(() => {
    if (UNDERWORLD_PAD && world.getDynamicProperty(STARTED) === true && !farlandsDone()) buildFarlands();
  });
}, 20 * 10);

// The red-eye portal under the Veil Castle: a sign so nobody mistakes it for
// the End, and red sparks over the portal while someone is nearby.
const GATE_SIGN = "orbital:gate_sign_v1";
system.runInterval(() => {
  const pad = UNDERWORLD_PAD;
  if (!pad) return;
  for (const p of safe(() => world.getPlayers()) ?? []) {
    if (safe(() => p.dimension.id) !== OW) continue;
    const l = p.location;
    if (Math.abs(l.x - pad.x) > 24 || Math.abs(l.z - pad.z) > 24 || Math.abs(l.y - pad.y) > 12) continue;
    const dim = p.dimension;
    if (world.getDynamicProperty(GATE_SIGN) !== true) {
      safe(() => sign(dim, { x: pad.x - 2, y: pad.y + 1, z: pad.z + 4 }, 0, "§l§4THE FARLANDS\n§r§0Orbital launch\nbase. Jump in\nthe portal!"));
      safe(() => sign(dim, { x: pad.x + 2, y: pad.y + 1, z: pad.z + 4 }, 0, "§l§0NOT THE END!\n§r§0Red portal =\nthe Farlands.\nPad brings you back"));
      if (safe(() => dim.getBlock({ x: pad.x - 2, y: pad.y + 1, z: pad.z + 4 })?.typeId) === "minecraft:standing_sign") world.setDynamicProperty(GATE_SIGN, true);
    }
    for (let i = 0; i < 6; i++) {
      safe(() => dim.spawnParticle("minecraft:redstone_ore_dust_particle", { x: pad.x - 1 + Math.random() * 3, y: pad.y + 1.2 + Math.random() * 1.5, z: pad.z - 1 + Math.random() * 3 }));
    }
    break;
  }
}, 10);
