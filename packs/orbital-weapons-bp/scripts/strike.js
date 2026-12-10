// Shared helpers: the chat prefix, locking a strike target, and the map's protected zones.
import { system, world } from "@minecraft/server";
import { setTarget } from "./store.js";
import { PROTECTED_ZONES } from "./farlands_config.js";
import { BASE_ZONE } from "./farlands_layout.js";

export const PREFIX = "§4[§cORBITAL§4]§r ";

/**
 * Each target gets the next of six ticking-area names, removed again a minute
 * later. Bedrock silently adds nothing when an area is removed and one with
 * the same name is added in the same tick, which is why the old single name
 * left every second far-away shot landing in unloaded chunks, so a reused name
 * is removed first and added again on the next tick.
 */
const POOL = 6;
let seq = 0;
/** name -> lock number currently using it */
const owner = new Map();
/** Chunk radius kept loaded around a locked target so far-away strikes still land. */
const TICKING_RADIUS = 4;
const KEEP_TICKS = 20 * 60;

function addArea(dimension, name, target) {
  try {
    const r = dimension.runCommand(`tickingarea add circle ${target.x} ${target.y} ${target.z} ${TICKING_RADIUS} ${name} true`);
    return (r?.successCount ?? 1) > 0;
  } catch {
    return false;
  }
}

function removeArea(dimension, name) {
  try {
    dimension.runCommand(`tickingarea remove ${name}`);
  } catch {
    // none
  }
}

/**
 * Remember a strike target and keep its chunks loaded (a ticking area), so
 * the payload lands even when nobody is near it.
 */
export function lockTarget(dimension, loc) {
  const target = { dim: dimension.id, x: Math.floor(loc.x), y: Math.floor(loc.y), z: Math.floor(loc.z) };
  setTarget(target);
  const lock = ++seq;
  const name = `orbital_target_${lock % POOL}`;
  owner.set(name, lock);
  // Remove whatever holds this name (an older target, or one left from before a
  // restart) now, and add the new area on the next tick.
  removeArea(dimension, name);
  system.run(() => {
    if (!addArea(dimension, name, target)) system.runTimeout(() => addArea(dimension, name, target), 20);
  });
  system.runTimeout(() => {
    if (owner.get(name) !== lock) return; // reused for a newer target since
    owner.delete(name);
    removeArea(dimension, name);
  }, KEEP_TICKS);
  return { target, keptLoaded: true };
}

// -- players' homes ------------------------------------------------------------------

/**
 * Every bed a player has slept in (their spawn point) is a home, and no strike
 * may land within HOME_RADIUS of it, so nobody loses a house they built to a
 * friend's orbital strike. Saved in the world, up to MAX_HOMES of them.
 */
const HOMES = "orbital:homes";
export const HOME_RADIUS = 64;
const MAX_HOMES = 64;

export function getHomes() {
  try {
    const v = world.getDynamicProperty(HOMES);
    return typeof v === "string" ? JSON.parse(v) : [];
  } catch {
    return [];
  }
}

export function rememberHome(name, loc) {
  const homes = getHomes();
  const p = { name, dim: loc.dim, x: Math.floor(loc.x), z: Math.floor(loc.z) };
  if (homes.some((h) => h.dim === p.dim && Math.hypot(h.x - p.x, h.z - p.z) < 8)) return false;
  homes.push(p);
  while (homes.length > MAX_HOMES) homes.shift();
  try {
    world.setDynamicProperty(HOMES, JSON.stringify(homes));
  } catch {
    return false;
  }
  return true;
}

system.runInterval(() => {
  let players = [];
  try {
    players = world.getPlayers();
  } catch {
    return;
  }
  for (const pl of players) {
    try {
      const sp = pl.getSpawnPoint();
      if (sp) rememberHome(pl.name, { dim: sp.dimension.id, x: sp.x, z: sp.z });
    } catch {
      // no spawn point yet
    }
  }
}, 100);

/**
 * Why `target` may not be hit, or undefined if it may. The map's spawn, the
 * Veil Castle, Purgatory and the Farlands base itself are protected, so a
 * strike can't wreck the places every player needs.
 */
export function protectedReason(target) {
  if (!target) return undefined;
  for (const z of [...PROTECTED_ZONES, BASE_ZONE]) {
    if (z.dim && z.dim !== target.dim) continue;
    const inside = z.box
      ? target.x >= z.box.minX - (z.margin ?? 0) && target.x <= z.box.maxX + (z.margin ?? 0) && target.z >= z.box.minZ - (z.margin ?? 0) && target.z <= z.box.maxZ + (z.margin ?? 0)
      : Math.hypot(target.x - z.x, target.z - z.z) <= z.radius;
    if (inside) return `${z.name} is a protected zone: pick a target somewhere else`;
  }
  for (const h of getHomes()) {
    if (h.dim === target.dim && Math.hypot(target.x - h.x, target.z - h.z) <= HOME_RADIUS) return `that's next to ${h.name}'s home (their bed): homes are protected`;
  }
  return undefined;
}
