// ORBITAL STRIKES: fired straight from the detonator or the remote, at the
// detonator's target, typed coordinates, or a player. All real game things:
//   CREEPER RAIN  real creepers float down (slow falling) onto the target
//   ARROW STORM   real arrows, fired down fast and burning (like a Power V Flame bow)
//   BLACK HOLE    a singularity opens over the target: it rips the ground apart
//                 block by block, pulls in every mob and the debris, then
//                 collapses in a shockwave. The crater can be repaired.
import { ItemStack, Player, StructureSaveMode, system, world } from "@minecraft/server";
import { getCannons } from "./store.js";
import { PREFIX, lockTarget, protectedReason } from "./strike.js";
import { linePoints } from "./apocalypse/geometry.js";
import { standOn } from "./weapons/director.js";
import { aim, scatter } from "./weapons/defs.js";

export const STRIKES = {
  creeper: { label: "CREEPER RAIN", blurb: "creepers float down from orbit" },
  arrows: { label: "ARROW STORM", blurb: "a storm of burning arrows from the sky" },
  blackhole: { label: "BLACK HOLE", blurb: "a singularity that eats the ground and everything near it" },
  tnt: { label: "ORBITAL TNT", blurb: "the classic: rings of TNT dropped from orbit" },
};
export const CREEPER_COUNTS = [50, 100, 200];
const WARNING_TICKS = 60;
const COOLDOWN_TICKS = 20 * 8;
const CREEPER_CLEANUP_TICKS = 20 * 90;
const ARROW_CLEANUP_TICKS = 20 * 30;

/** player id -> tick their next strike is allowed */
const cooldown = new Map();

function safe(fn) {
  try {
    return fn();
  } catch {
    return undefined;
  }
}

export function strikeLabel(kind, opts = {}) {
  const s = STRIKES[kind];
  if (!s) return kind;
  if (kind === "creeper") return `${s.label} (${opts.count ?? 200}${opts.charged ? " charged" : ""})`;
  return s.label;
}

/** Where the strike lands: the ground for "surface" targets, else just above the target block. */
function landing(dim, t) {
  if (t.surface) return standOn(dim, t);
  return { x: t.x + 0.5, y: t.y + 1, z: t.z + 0.5 };
}

/**
 * Fire a strike. `target` {dim,x,y,z,surface?}.
 * @returns {string[]} problems (empty = launched)
 */
export function fireStrike(player, kind, target, opts = {}) {
  if (!STRIKES[kind]) return [`unknown strike ${kind}`];
  if (!target) return ["no target: cast the detonator at something, or pick coordinates"];
  const zone = protectedReason(target);
  if (zone) return [zone];
  if (kind === "blackhole" && player.dimension.id === target.dim) {
    const d = Math.hypot(player.location.x - target.x, player.location.z - target.z);
    if (d < BH.safe) return [`too close (${Math.round(d)} blocks): a black hole needs you at least ${BH.safe} blocks away or it pulls you in`];
  }
  const left = (cooldown.get(player.id) ?? 0) - system.currentTick;
  if (left > 0) return [`orbital uplink recharging (${Math.ceil(left / 20)}s)`];
  cooldown.set(player.id, system.currentTick + COOLDOWN_TICKS);
  const dim = world.getDimension(target.dim);
  lockTarget(dim, target);
  const label = strikeLabel(kind, opts);
  player.sendMessage(PREFIX + `§c${label}§r inbound on §e${target.x} ${target.surface ? "ground" : target.y} ${target.z}§r §7(3 s)`);
  // Warning: a red targeting beam and a title for everyone nearby.
  const warnAt = { x: target.x + 0.5, y: target.surface ? 64 : target.y + 1, z: target.z + 0.5 };
  for (const p of safe(() => dim.getPlayers({ location: warnAt, maxDistance: 96 })) ?? []) {
    safe(() => p.onScreenDisplay.setTitle("§c§l⚠ INCOMING ⚠", { subtitle: `§e${label}`, fadeInDuration: 0, stayDuration: 40, fadeOutDuration: 10 }));
  }
  let n = 0;
  const beam = system.runInterval(() => {
    const g = landing(dim, target);
    for (const q of linePoints({ ...g, y: g.y + 40 }, g, 2)) safe(() => dim.spawnParticle("minecraft:redstone_wire_dust_particle", q));
    if (n % 10 === 0) safe(() => dim.playSound("note.pling", g, { volume: 4, pitch: 0.5 + n / 60 }));
    if (++n * 4 >= WARNING_TICKS) system.clearRun(beam);
  }, 4);
  const report = (msg) => safe(() => player.sendMessage(PREFIX + msg));
  // A far-away target's chunks take a moment to load: wait for them (up to 15 s more).
  let waited = 0;
  const loaded = () => safe(() => dim.getBlock({ x: target.x, y: Math.max(dim.heightRange.min, Math.min(target.y, dim.heightRange.max - 1)), z: target.z })) !== undefined;
  const go = () => {
    if (!loaded() && waited < 300) {
      waited += 10;
      system.runTimeout(go, 10);
      return;
    }
    const g = landing(dim, target);
    if (kind === "creeper") creeperRain(dim, g, opts, report);
    else if (kind === "arrows") arrowStorm(dim, g, opts, report);
    else if (kind === "tnt") orbitalTnt(dim, g, report);
    else blackHole(dim, g, report);
  };
  system.runTimeout(go, WARNING_TICKS);
  return [];
}

// -- CREEPER RAIN -------------------------------------------------------------------

function creeperRain(dim, g, opts, report) {
  const total = Math.min(200, Math.max(1, opts.count ?? 200));
  const perWave = 10;
  let spawned = 0;
  let error = "";
  const run = system.runInterval(() => {
    for (const p of scatter(g, 18, Math.min(perWave, total - spawned))) {
      const at = { x: p.x, y: g.y + 18 + Math.random() * 14, z: p.z };
      try {
        const c = dim.spawnEntity("minecraft:creeper", at);
        spawned++;
        // A soft landing so they arrive alive (a 30-block fall would kill them).
        safe(() => c.addEffect("minecraft:slow_falling", 20 * 20, { amplifier: 0, showParticles: false }));
        safe(() => c.addTag("orbital_creeper"));
        if (opts.charged) safe(() => c.triggerEvent("minecraft:become_charged"));
      } catch (e) {
        error ||= String(e);
        spawned++; // count the attempt so the rain still ends
      }
    }
    safe(() => dim.playSound("random.fuse", g, { volume: 6, pitch: 0.6 }));
    if (spawned >= total) {
      system.clearRun(run);
      const real = safe(() => dim.getEntities({ type: "minecraft:creeper", tags: ["orbital_creeper"] }).length) ?? 0;
      report(error ? `§cCREEPER RAIN: some creepers couldn't spawn. §7Game said: ${error}` : `§aCREEPER RAIN: ${total} creepers dropped.§r §7Leftovers are cleared after 90 s.`);
      void real;
      // Leftovers would lag the world: clear any that haven't blown up after 90 s.
      system.runTimeout(() => {
        for (const c of safe(() => dim.getEntities({ type: "minecraft:creeper", tags: ["orbital_creeper"] })) ?? []) safe(() => c.remove());
      }, CREEPER_CLEANUP_TICKS);
    }
  }, 5);
}

// -- ORBITAL TNT --------------------------------------------------------------------

/** Rings of primed TNT, innermost first: 1 + 8 + 14 + 20 + 26 = 69 TNT. */
export const TNT_RINGS = [
  { r: 0, n: 1 },
  { r: 4, n: 8 },
  { r: 8, n: 14 },
  { r: 12, n: 20 },
  { r: 16, n: 26 },
];

function orbitalTnt(dim, g, report) {
  let ring = 0;
  let dropped = 0;
  let error = "";
  const run = system.runInterval(() => {
    const { r, n } = TNT_RINGS[ring];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const at = { x: g.x + Math.cos(a) * r, y: g.y + 24, z: g.z + Math.sin(a) * r };
      try {
        const t = dim.spawnEntity("minecraft:tnt", at);
        safe(() => t.addTag("orbital_tnt"));
        dropped++;
      } catch (e) {
        error ||= String(e);
      }
    }
    safe(() => dim.playSound("random.fuse", { ...g, y: g.y + 20 }, { volume: 8, pitch: 0.7 }));
    if (++ring >= TNT_RINGS.length) {
      system.clearRun(run);
      const total = TNT_RINGS.reduce((s, x) => s + x.n, 0);
      report(dropped === total ? `§aORBITAL TNT: ${dropped} TNT dropped.` : `§cORBITAL TNT: ${dropped}/${total} TNT dropped.§r${error ? ` §7Game said: ${error}` : ""}`);
    }
  }, 3);
}

// -- ARROW STORM --------------------------------------------------------------------

function arrowStorm(dim, g, opts, report) {
  const volleys = 24;
  const perVolley = 15;
  let v = 0;
  let fired = 0;
  let error = "";
  const run = system.runInterval(() => {
    for (const p of scatter(g, 12, perVolley)) {
      const from = { x: p.x + (Math.random() - 0.5) * 8, y: g.y + 30, z: p.z + (Math.random() - 0.5) * 8 };
      try {
        const a = dim.spawnEntity("minecraft:arrow", from);
        // Fast arrows hit hard: arrow damage scales with speed (like a fully drawn Power V bow).
        a.getComponent("minecraft:projectile").shoot(aim(from, { ...p, y: g.y }, 4));
        safe(() => a.setOnFire(20, true)); // burning, like Flame
        safe(() => a.addTag("orbital_arrow"));
        fired++;
      } catch (e) {
        error ||= String(e);
      }
    }
    safe(() => dim.playSound("random.bow", { ...g, y: g.y + 10 }, { volume: 8, pitch: 0.8 }));
    if (++v >= volleys) {
      system.clearRun(run);
      const total = volleys * perVolley;
      report(fired === total ? `§aARROW STORM: ${fired} arrows fired.` : `§cARROW STORM: ${fired}/${total} arrows fired.§r${error ? ` §7Game said: ${error}` : ""}`);
      system.runTimeout(() => {
        for (const a of safe(() => dim.getEntities({ type: "minecraft:arrow", tags: ["orbital_arrow"] })) ?? []) safe(() => a.remove());
      }, ARROW_CLEANUP_TICKS);
    }
  }, 4);
}

// -- BLACK HOLE ---------------------------------------------------------------------

export const BH = {
  rise: 5, // the singularity hangs this far above the ground
  maxR: 9, // the biggest it gets: a sphere 19 blocks across
  feedTicks: 20 * 12,
  pull: 40, // how far its gravity reaches
  safe: 24, // how far the shooter must be
  maxDebris: 70,
};
const BACKUPS = "orbital:blackhole_backups";
const MAX_BACKUPS = 8;
/** Never eaten: things with inventories (your stuff), unbreakables, and liquids (they'd just flow back). */
export const PROTECTED = /bedrock|barrier|command_block|structure_|jigsaw|end_portal|portal|light_block|chest|barrel|shulker|furnace|smoker|hopper|dispenser|dropper|brewing|crafter|lectern|chiseled_bookshelf|decorated_pot|water|lava|bubble_column|reinforced_deepslate/;

export function blackHoleBackups() {
  try {
    const raw = world.getDynamicProperty(BACKUPS);
    return typeof raw === "string" ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function setBackups(list) {
  // Forget the oldest backups (and free their saved copies) past the limit.
  for (const old of list.slice(0, Math.max(0, list.length - MAX_BACKUPS))) safe(() => world.structureManager.delete(old.id));
  world.setDynamicProperty(BACKUPS, JSON.stringify(list.slice(-MAX_BACKUPS)));
}

/**
 * Save the box `min`..`max` so it can be put back with "Repair".
 * @returns {boolean} whether it was saved
 */
export function saveArea(dim, min, max, label, center) {
  const id = `orbital:bk_${system.currentTick}_${Math.abs(min.x)}_${Math.abs(min.z)}`;
  try {
    world.structureManager.createFromWorld(id, dim, min, max, { includeEntities: false, saveMode: StructureSaveMode.World });
  } catch {
    return false;
  }
  setBackups([...blackHoleBackups(), { id, dim: dim.id, min, label, center }]);
  return true;
}

/** Put back the most recent crater in the player's dimension. */
export function repairBlackHole(player) {
  const list = blackHoleBackups();
  const mine = list.filter((b) => b.dim === player.dimension.id);
  const b = mine.at(-1);
  if (!b) {
    player.sendMessage(PREFIX + "§eNothing to repair in this dimension (no black hole craters or rifts).");
    return false;
  }
  const dim = world.getDimension(b.dim);
  try {
    world.structureManager.place(b.id, dim, b.min);
  } catch (e) {
    player.sendMessage(PREFIX + `§cCouldn't repair the crater at ${b.min.x} ${b.min.z} (go closer so it's loaded). §7Game said: ${e}`);
    return false;
  }
  safe(() => world.structureManager.delete(b.id));
  setBackups(list.filter((x) => x.id !== b.id));
  const c = b.center ?? { x: b.min.x + BH.maxR + 1, z: b.min.z + BH.maxR + 1 };
  player.sendMessage(PREFIX + `§a${b.label ?? "Crater"} repaired§r at ${Math.floor(c.x)} ${Math.floor(c.z)}. Everything is back the way it was.`);
  return true;
}

/** Things a black hole swallows whole (everything else is alive and gets hurt instead). */
const SWALLOW = /item|xp_orb|arrow|trident|snowball|egg|fireball|skull|pearl|potion|firework|tnt|wind_charge|boat|minecart|armor_stand|painting|leash_knot/;

function consume(e) {
  try {
    e.remove();
    return true;
  } catch {
    return false;
  }
}

export const inBox = (p, box) => p.x >= box.min.x && p.x <= box.max.x && p.y >= box.min.y && p.y <= box.max.y && p.z >= box.min.z && p.z <= box.max.z;

function blackHole(dim, g, report) {
  const R = BH.maxR;
  const c = { x: Math.floor(g.x) + 0.5, y: Math.floor(g.y) + BH.rise + 0.5, z: Math.floor(g.z) + 0.5 };
  const facilities = safe(() => getCannons().filter((f) => f.box && f.dim === dim.id).map((f) => f.box)) ?? [];
  const isProtected = (p) => facilities.some((b) => inBox(p, b));

  // Save the area first, so the crater can be repaired from the remote.
  const min = { x: Math.floor(c.x) - R - 1, y: Math.floor(c.y) - R - 1, z: Math.floor(c.z) - R - 1 };
  const max = { x: min.x + 2 * R + 2, y: min.y + 2 * R + 2, z: min.z + 2 * R + 2 };
  const saved = saveArea(dim, min, max, "Crater", c);
  if (!saved) report("§eBlack hole: couldn't save a backup, so this crater can't be repaired.");

  // Every block in the sphere, nearest first: it eats outward as it grows.
  const cells = [];
  for (let dx = -R; dx <= R; dx++)
    for (let dy = -R; dy <= R; dy++)
      for (let dz = -R; dz <= R; dz++) {
        const d = Math.hypot(dx, dy, dz);
        if (d <= R) cells.push({ d, x: Math.floor(c.x) + dx, y: Math.floor(c.y) + dy, z: Math.floor(c.z) + dz });
      }
  cells.sort((a, b) => a.d - b.d);

  let next = 0;
  let eaten = 0;
  let swallowed = 0;
  let t = 0;
  const debris = new Set();
  const P = (id, q) => safe(() => dim.spawnParticle(id, q));

  const eat = (cell) => {
    if (isProtected(cell)) return;
    const b = safe(() => dim.getBlock(cell));
    if (!b || b.isAir || PROTECTED.test(b.typeId)) return;
    if (safe(() => b.getComponent("minecraft:inventory"))) return;
    const type = b.typeId;
    try {
      b.setType("minecraft:air");
    } catch {
      return;
    }
    eaten++;
    // Some of it tears loose as real flying blocks that spiral in.
    if (debris.size < BH.maxDebris && Math.random() < 0.5) {
      const e = safe(() => dim.spawnItem(new ItemStack(type, 1), { x: cell.x + 0.5, y: cell.y + 0.5, z: cell.z + 0.5 }));
      if (e) {
        safe(() => e.addTag("orbital_debris"));
        debris.add(e);
      }
    } else P("minecraft:large_explosion", { x: cell.x + 0.5, y: cell.y + 0.5, z: cell.z + 0.5 });
  };

  const pull = (strong) => {
    const all = safe(() => dim.getEntities({ location: c, maxDistance: BH.pull })) ?? [];
    for (const e of all) {
      if (!e.isValid || e.typeId.startsWith("orbital:") || isProtected(e.location)) continue;
      const dx = c.x - e.location.x;
      const dy = c.y - e.location.y;
      const dz = c.z - e.location.z;
      const dist = Math.max(0.5, Math.hypot(dx, dy, dz));
      if (dist < 2) {
        if (!(e instanceof Player) && SWALLOW.test(e.typeId)) {
          // Swallowed: items, arrows, xp, debris.
          debris.delete(e);
          if (consume(e)) swallowed++;
          P("minecraft:sonic_explosion", c);
          continue;
        }
        if (strong) safe(() => e.applyDamage(6, { cause: "magic" }));
      }
      const s = Math.min(0.55, 0.06 + 2.2 / dist);
      // Fall in on a spiral (a little sideways pull), like matter round a real black hole.
      const v = { x: (dx / dist) * s + (-dz / dist) * s * 0.45, y: (dy / dist) * s + 0.04, z: (dz / dist) * s + (dx / dist) * s * 0.45 };
      if (e instanceof Player) safe(() => e.applyKnockback({ x: v.x * 2.2, z: v.z * 2.2 }, Math.max(-0.2, Math.min(0.45, v.y * 2))));
      else safe(() => e.applyImpulse(v));
    }
  };

  const draw = (r) => {
    // The event horizon: a ball of black ink.
    for (let i = 0; i < 14; i++) {
      const a = Math.random() * Math.PI * 2;
      const b = Math.acos(2 * Math.random() - 1);
      const k = Math.random() * r * 0.5;
      P("minecraft:squid_ink_bubble", { x: c.x + k * Math.sin(b) * Math.cos(a), y: c.y + k * Math.cos(b), z: c.z + k * Math.sin(b) * Math.sin(a) });
    }
    // The accretion disk: glowing rings spinning round it, slightly tilted.
    const spin = t * 0.12;
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * Math.PI * 2 + spin;
      const ro = r + 2.5;
      P(i % 2 ? "minecraft:endrod" : "minecraft:dragon_breath_trail", { x: c.x + Math.cos(a) * ro, y: c.y + Math.sin(a) * ro * 0.18, z: c.z + Math.sin(a) * ro });
      if (i % 3 === 0) {
        const ri = r * 0.75 + 1;
        P("minecraft:basic_flame_particle", { x: c.x + Math.cos(-a * 1.6) * ri, y: c.y + Math.sin(-a) * ri * 0.12, z: c.z + Math.sin(-a * 1.6) * ri });
      }
    }
    // Matter streaming in from far away.
    for (let i = 0; i < 8; i++) {
      const a = Math.random() * Math.PI * 2;
      const d = r + 4 + Math.random() * 14;
      P("minecraft:portal_reverse_particle", { x: c.x + Math.cos(a) * d, y: c.y + (Math.random() - 0.5) * 6, z: c.z + Math.sin(a) * d });
    }
    // Jets out of the poles.
    for (let y = 1; y < 24; y += 3) {
      P("minecraft:soul_particle", { x: c.x, y: c.y + r * 0.5 + y, z: c.z });
      P("minecraft:soul_particle", { x: c.x, y: c.y - r * 0.5 - y, z: c.z });
    }
  };

  safe(() => dim.playSound("ambient.weather.thunder", c, { volume: 12, pitch: 0.5 }));
  safe(() => dim.playSound("mob.endermen.portal", c, { volume: 12, pitch: 0.3 }));
  const run = system.runInterval(() => {
    t += 2;
    // It grows to full size in the first two-thirds, then feeds at full size.
    const r = 1.5 + (R - 1.5) * Math.min(1, t / (BH.feedTicks * 0.66));
    let bites = 0;
    while (next < cells.length && cells[next].d <= r && bites < 60) {
      eat(cells[next++]);
      bites++;
    }
    pull(t % 10 === 0);
    draw(r);
    if (t % 20 === 0) {
      safe(() => dim.playSound("beacon.ambient", c, { volume: 12, pitch: 0.5 }));
      safe(() => dim.playSound("mob.endermen.portal", c, { volume: 8, pitch: 0.4 + Math.random() * 0.2 }));
    }
    if (t >= BH.feedTicks) {
      system.clearRun(run);
      collapse();
    }
  }, 2);

  const collapse = () => {
    // Everything it was holding goes in at once...
    for (const e of debris) if (e.isValid && consume(e)) swallowed++;
    for (let i = 0; i < 60; i++) {
      const a = (i / 60) * Math.PI * 2;
      P("minecraft:endrod", { x: c.x + Math.cos(a) * 3, y: c.y, z: c.z + Math.sin(a) * 3 });
    }
    // ...then it collapses in a shockwave.
    system.runTimeout(() => {
      safe(() => dim.createExplosion(c, 4, { breaksBlocks: false, causesFire: false }));
      P("minecraft:huge_explosion_emitter", c);
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2;
        for (const d of [4, 8, 12]) P("minecraft:sonic_explosion", { x: c.x + Math.cos(a) * d, y: c.y - BH.rise + 1, z: c.z + Math.sin(a) * d });
      }
      safe(() => dim.playSound("mob.warden.sonic_boom", c, { volume: 16, pitch: 0.6 }));
      safe(() => dim.playSound("random.explode", c, { volume: 16, pitch: 0.5 }));
      for (const e of safe(() => dim.getEntities({ location: c, maxDistance: 30 })) ?? []) {
        if (e.typeId.startsWith("orbital:") || isProtected(e.location)) continue;
        const dx = e.location.x - c.x;
        const dz = e.location.z - c.z;
        const len = Math.max(0.5, Math.hypot(dx, dz));
        const f = Math.max(0.6, 3 - len / 10);
        if (e instanceof Player) safe(() => e.applyKnockback({ x: (dx / len) * f, z: (dz / len) * f }, 0.7));
        else safe(() => e.applyImpulse({ x: (dx / len) * f * 0.6, y: 0.6, z: (dz / len) * f * 0.6 }));
      }
      report(
        `§5BLACK HOLE collapsed.§r It ate §e${eaten}§r blocks and swallowed §e${swallowed}§r things.` +
          (saved ? " §7Want the ground back? Remote → Orbital strikes → Repair last crater." : "")
      );
    }, 10);
  };
}
