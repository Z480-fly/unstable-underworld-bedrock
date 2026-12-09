/**
 * The Farlands gate: a crying-obsidian pad at the Gate Field that sends you
 * 50,000 blocks out to the orbital launch base (packs/orbital-weapons-bp,
 * scripts/farlands.js). The blocks are built here; the script only watches
 * for a player standing on the pad.
 *
 * The Gate Field is the field of cut portals, so a gate that still works fits
 * in among the broken ones.
 */
import { LANDMARKS } from "./layout.ts";
import { findShrineSpot } from "./checkpoints.ts";
import { AIR, bs, P } from "./blocks.ts";
import type { World } from "./world.ts";

export interface FarlandsGate {
  /** The pad's centre block (feet stand one above it). */
  pad: { x: number; y: number; z: number };
  /** Where you arrive when you come back: beside the pad, not on it. */
  back: { x: number; y: number; z: number };
}

/** Searched for from here: the Gate Field, a little east of its centre so it clears the checkpoint shrine. */
export const FARLANDS_GATE_NEAR = { x: LANDMARKS.portalField.center.x + 14, z: LANDMARKS.portalField.center.z + 6 } as const;

const PILLAR = P.obsidian;
const PAD = P.cryingObsidian;
const TOP = bs("minecraft:soul_lantern", { hanging: false });

export function buildFarlandsGate(world: World): FarlandsGate {
  const spot = findShrineSpot(world, FARLANDS_GATE_NEAR);
  if (!spot) throw new Error(`no room for the Farlands gate near ${FARLANDS_GATE_NEAR.x},${FARLANDS_GATE_NEAR.z}`);
  const { x, z, deck } = spot;
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      world.set(x + dx, deck, z + dz, PAD);
      world.set(x + dx, deck - 1, z + dz, P.obsidian);
      world.setSurface(x + dx, z + dz, deck);
      for (let y = deck + 1; y <= deck + 4; y++) world.set(x + dx, y, z + dz, AIR);
    }
  }
  // Four obsidian pillars with soul lanterns, at the pad's corners (diagonal, so every side is open).
  for (const [dx, dz] of [[-2, -2], [2, -2], [-2, 2], [2, 2]] as const) {
    for (let y = deck; y <= deck + 3; y++) world.set(x + dx, y, z + dz, PILLAR);
    world.set(x + dx, deck + 4, z + dz, TOP);
  }
  // A doorstep on the east side to arrive on when you come back.
  for (let dz = -1; dz <= 1; dz++) {
    world.set(x + 2, deck, z + dz, P.obsidian);
    for (let y = deck + 1; y <= deck + 3; y++) world.set(x + 2, y, z + dz, AIR);
  }
  world.protect(x, z, 3);
  return {
    pad: { x, y: deck, z },
    back: { x: x + 2.5, y: deck + 1, z: z + 0.5 },
  };
}
