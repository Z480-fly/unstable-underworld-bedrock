// Controls for the themed weapon facilities: authorization, launch checks,
// buttons, captive specimens, the elder guardian curse shield, ambience.
import { Player, system, world } from "@minecraft/server";
import { at, dimOf } from "../apocalypse/facility.js";
import { lockTarget, protectedReason } from "../strike.js";
import { getCannons } from "../store.js";
import { WEAPON_DEFS } from "./defs.js";
import { WeaponDirector, abortWeapon, isRunning } from "./director.js";
import { WEAPONS } from "./markers.js";

const AUTH_WINDOW_TICKS = 20 * 120;
const COOLDOWN_TICKS = 20 * 30;

/** facility id -> {at, until} */
const authorized = new Map();
/** facility id -> tick cooldown ends */
const cooldown = new Map();

function safe(fn) {
  try {
    return fn();
  } catch {
    return undefined;
  }
}

export function isWeaponKind(kind) {
  return Object.prototype.hasOwnProperty.call(WEAPONS, kind);
}

export function weaponFacilities() {
  return getCannons().filter((c) => isWeaponKind(c.kind) && c.box);
}

function markers(f) {
  return WEAPONS[f.kind].markers;
}

function blockAt(f, local) {
  return safe(() => dimOf(f).getBlock(at(f, local)));
}

/** The ARMED lamp: lit only when both launch keys are on (real AND gate). */
export function weaponArmed(f) {
  return blockAt(f, markers(f).armedLamp)?.typeId === "minecraft:lit_redstone_lamp";
}

export function weaponAuthorizedAt(f) {
  const a = authorized.get(f.id);
  return a && a.until > system.currentTick ? a.at : -1;
}

/** The weapon facility most recently authorized (and still within its window). */
export function latestAuthorizedWeapon() {
  let best;
  let bestAt = -1;
  for (const f of weaponFacilities()) {
    const t = weaponAuthorizedAt(f);
    if (t > bestAt) {
      best = f;
      bestAt = t;
    }
  }
  return best ? { facility: best, at: bestAt } : undefined;
}

/** `quick`: fired straight from the detonator, no launch keys or AUTHORIZE needed. */
export function weaponProblems(f, target, quick = false) {
  const def = WEAPON_DEFS[f.kind];
  const out = [];
  if (!quick && !weaponArmed(f)) out.push("turn BOTH launch keys (ARMED lamp off)");
  if (!quick && weaponAuthorizedAt(f) < 0) out.push("press AUTHORIZE in the command room");
  if (!target) out.push("cast the detonator at a target first");
  else if (f.kind !== "pearl" && protectedReason(target)) out.push(protectedReason(target));
  if (isRunning(f)) out.push("a launch is already in progress");
  const cd = (cooldown.get(f.id) ?? 0) - system.currentTick;
  if (cd > 0) out.push(`cooling down (${Math.ceil(cd / 20)}s)`);
  if (target && target.dim === f.dim) {
    const c = at(f, markers(f).core.center);
    if (Math.hypot(target.x - c.x, target.z - c.z) < def.minDistance) out.push(`target is danger close (min ${def.minDistance} blocks)`);
  }
  return out;
}

/**
 * Launch a weapon facility at a target. Returns the director or a list of problems.
 * `opts.traveler`: who the orbital pearl delivers (default: the firer).
 * `opts.follow`: an entity whose position becomes the target when the payload lands.
 */
export function launchWeapon(player, f, target, quick = false, opts = {}) {
  const problems = weaponProblems(f, target, quick);
  if (problems.length) return problems;
  authorized.delete(f.id);
  const def = WEAPON_DEFS[f.kind];
  const cd = def.cooldownSeconds !== undefined ? def.cooldownSeconds * 20 : quick ? 100 : COOLDOWN_TICKS;
  cooldown.set(f.id, system.currentTick + (quick ? 20 : 500) + cd);
  lockTarget(world.getDimension(target.dim), target);
  return new WeaponDirector(f, target, player, { ...opts, quick }).start();
}

function samePos(a, b) {
  return a.x === b.x && a.y === b.y && a.z === b.z;
}

/** AUTHORIZE / ABORT buttons in a weapon command room. Returns true if handled. */
export function onWeaponButton(block, source) {
  for (const f of weaponFacilities()) {
    if (f.dim !== block.dimension.id) continue;
    const m = markers(f);
    if (samePos(block.location, at(f, m.authorizeButton))) {
      authorized.set(f.id, { at: system.currentTick, until: system.currentTick + AUTH_WINDOW_TICKS });
      if (source instanceof Player) {
        source.onScreenDisplay.setActionBar(`§a${WEAPON_DEFS[f.kind].label} AUTHORIZED §7(2 minutes). Cast the detonator at a target to fire.`);
      }
      safe(() => block.dimension.playSound("random.levelup", block.location));
      return true;
    }
    if (samePos(block.location, at(f, m.abortButton))) {
      const ok = abortWeapon(f, "EMERGENCY ABORT");
      authorized.delete(f.id);
      if (source instanceof Player) source.onScreenDisplay.setActionBar(ok ? "§eABORTED." : "§7Nothing to abort (or already fired).");
      return true;
    }
  }
  return false;
}

// -- captive specimens ---------------------------------------------------------------

/**
 * Put the captive mobs in their containment cells (and the dragon facility's
 * end crystals on their pillars). Only fills cells that are empty, so it also
 * restocks. Returns how many were spawned.
 */
export function stockSpecimens(f) {
  const dim = dimOf(f);
  const m = markers(f);
  let n = 0;
  for (const cell of m.cells) {
    if (!cell.type) continue;
    const c = at(f, cell.center);
    const spot = { x: c.x + 0.5, y: c.y + 0.1, z: c.z + 0.5 };
    // Look through the whole cell (a captive can sit in a top corner), so restocking never doubles up.
    const there = safe(() => dim.getEntities({ location: { ...spot, y: spot.y + 2 }, maxDistance: cell.big ? 12 : 4.5, type: cell.type })) ?? [];
    if (there.length) continue;
    const e = safe(() => dim.spawnEntity(cell.type, spot));
    if (e) {
      safe(() => {
        e.nameTag = cell.name;
      });
      if (cell.yaw !== undefined) safe(() => e.setRotation({ x: 0, y: cell.yaw }));
      n++;
    }
  }
  for (const p of m.crystals ?? []) {
    const c = at(f, p);
    const spot = { x: c.x + 0.5, y: c.y, z: c.z + 0.5 };
    const there = safe(() => dim.getEntities({ location: spot, maxDistance: 2, type: "minecraft:ender_crystal" })) ?? [];
    if (!there.length && safe(() => dim.spawnEntity("minecraft:ender_crystal", spot))) n++;
  }
  return n;
}

/** Idle smoke from the exhaust stacks and a glow around the captives. */
export function weaponAmbience() {
  for (const f of weaponFacilities()) {
    const dim = dimOf(f);
    const m = markers(f);
    const c = at(f, m.core.center);
    if (!safe(() => dim.getPlayers({ location: c, maxDistance: 160 }))?.length) continue;
    for (const v of m.steamVents ?? []) {
      const p = at(f, v);
      safe(() => dim.spawnParticle("minecraft:campfire_tall_smoke_particle", { x: p.x + 0.5, y: p.y, z: p.z + 0.5 }));
    }
    const def = WEAPON_DEFS[f.kind];
    const cell = m.cells[Math.floor(Math.random() * m.cells.length)];
    const q = at(f, cell.center);
    safe(() => dim.spawnParticle(def.particle, { x: q.x + 0.5, y: q.y + 2, z: q.z + 0.5 }));
  }
}
