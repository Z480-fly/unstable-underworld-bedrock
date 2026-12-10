import { BlockPermutation, world } from "@minecraft/server";
import { getCannons } from "../store.js";
import { MARKERS } from "./markers.js";

/** The facility nearest to `loc` in `dimension` (they're registered as kind "apocalypse"). */
export function findFacility(dimension, loc) {
  let best;
  let bestD = Infinity;
  for (const c of getCannons()) {
    if (c.kind !== "apocalypse" || c.dim !== dimension.id || !c.box) continue;
    const cx = (c.box.min.x + c.box.max.x) / 2;
    const cz = (c.box.min.z + c.box.max.z) / 2;
    const d = Math.hypot(cx - loc.x, cz - loc.z);
    if (d < bestD) {
      best = c;
      bestD = d;
    }
  }
  return best;
}

/** World position of a marker (local to the facility's min corner). */
export function at(facility, local) {
  const o = facility.box.min;
  return { x: o.x + local.x, y: o.y + local.y, z: o.z + local.z };
}

export function dimOf(facility) {
  return world.getDimension(facility.dim);
}

export { MARKERS };

/**
 * Changes blocks for animations and remembers what was there, so every
 * effect can be undone exactly (on abort, or when the sequence ends).
 */
export class Swapper {
  constructor(dimension) {
    this.dimension = dimension;
    this.saved = new Map();
  }

  key(p) {
    return `${p.x},${p.y},${p.z}`;
  }

  /** Set a block (type id) at p, saving the original the first time. */
  set(p, typeId, states) {
    try {
      const b = this.dimension.getBlock(p);
      if (!b) return false;
      const k = this.key(p);
      if (!this.saved.has(k)) this.saved.set(k, { p: { ...p }, perm: b.permutation });
      b.setPermutation(BlockPermutation.resolve(typeId, states ?? {}));
      return true;
    } catch {
      return false;
    }
  }

  /** Put one block back the way it was. */
  restore(p) {
    const k = this.key(p);
    const s = this.saved.get(k);
    if (!s) return;
    try {
      this.dimension.getBlock(s.p)?.setPermutation(s.perm);
    } catch {
      // chunk unloaded: leave it saved so restoreAll can retry
      return;
    }
    this.saved.delete(k);
  }

  restoreAll() {
    for (const s of [...this.saved.values()]) this.restore(s.p);
  }
}
