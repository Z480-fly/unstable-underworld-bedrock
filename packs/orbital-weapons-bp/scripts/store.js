import { world } from "@minecraft/server";

// Saved in the world file, so cannons and the target survive restarts.
const CANNONS = "orbital:cannons";
const TARGET = "orbital:target";

/** In-memory copy; the redstone watcher reads this every tick. */
let cache;

function readJson(key, fallback) {
  const raw = world.getDynamicProperty(key);
  if (typeof raw !== "string") return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

/**
 * @typedef {{x:number,y:number,z:number}} Vec
 * @typedef {{min:Vec, max:Vec}} Box
 * @typedef {{id:string, kind?:string, dim:string, beacon:Vec, box?:Box, launch?:Vec, lever?:Vec, sign?:Vec, removed?:boolean}} Cannon
 * @typedef {{dim:string, x:number, y:number, z:number}} Target
 */

/** @returns {Cannon[]} */
export function getCannons() {
  cache ??= readJson(CANNONS, []);
  return cache;
}

/** @param {Cannon[]} list */
export function setCannons(list) {
  cache = list;
  world.setDynamicProperty(CANNONS, JSON.stringify(list));
}

/** @returns {Target | undefined} */
export function getTarget() {
  return readJson(TARGET, undefined);
}

/** @param {Target} target */
export function setTarget(target) {
  world.setDynamicProperty(TARGET, JSON.stringify(target));
}
