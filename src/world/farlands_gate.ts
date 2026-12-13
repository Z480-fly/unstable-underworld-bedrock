/**
 * The Farlands portal (Dec 2026, Joshua's design).
 *
 * At the bottom of the Veil Castle's Undercroft, where the old portal chamber
 * was, in the middle of the Hall of Eyes: an End-portal-style ring you jump
 * into. Black frame blocks, every one with a red eye, around a glowing red
 * swirling surface, so nobody mistakes it for the End. All three are custom
 * blocks from the Orbital Weapons pack (orbital:farlands_*), so real End
 * portals stay as they are.
 *
 * The script side (packs/orbital-weapons-bp/scripts/farlands.js) treats the
 * portal's middle as the "pad": a player standing in the portal is sent
 * 50,000 blocks out to the orbital launch base.
 */
import { AIR, bs, P } from "./blocks.ts";
import { UNDERCROFT } from "./veil_undercroft.ts";
import type { World } from "./world.ts";

export interface FarlandsGate {
  /** The floor block under the portal's middle (feet are one above it). */
  pad: { x: number; y: number; z: number };
  /** Where you arrive when you come back: in front of the ring, not in it. */
  back: { x: number; y: number; z: number };
}

export const FARLANDS_FRAME = bs("orbital:farlands_frame_eye");
export const FARLANDS_PORTAL = bs("orbital:farlands_portal");

/** The middle of the Hall of Eyes, the north-west room of the deepest hall. */
export const FARLANDS_PORTAL_AT = { x: -178, z: 115 } as const;

export function buildFarlandsGate(world: World): FarlandsGate {
  const { x, z } = FARLANDS_PORTAL_AT;
  const floor = UNDERCROFT.deepest; // y5: the hall's floor course
  // Clear a space round the ring (the room's furniture was laid first).
  for (let dx = -4; dx <= 4; dx++) {
    for (let dz = -4; dz <= 4; dz++) {
      for (let y = floor + 1; y <= floor + 4; y++) {
        const cur = world.get(x + dx, y, z + dz);
        if (cur && cur.name !== P.lightBlock.name) world.set(x + dx, y, z + dz, AIR);
      }
      // A dais of black stone under and around the ring, with a red edge.
      const d = Math.max(Math.abs(dx), Math.abs(dz));
      world.set(x + dx, floor, z + dz, d === 4 ? P.redNetherBricks : P.polishedBlackstone);
    }
  }
  for (let dx = -2; dx <= 2; dx++) {
    for (let dz = -2; dz <= 2; dz++) {
      const ax = Math.abs(dx);
      const az = Math.abs(dz);
      if (ax === 2 && az === 2) continue; // the corners are open, like an End portal
      if (ax === 2 || az === 2) world.set(x + dx, floor + 1, z + dz, FARLANDS_FRAME);
      else {
        world.set(x + dx, floor, z + dz, P.obsidian);
        world.set(x + dx, floor + 1, z + dz, FARLANDS_PORTAL);
      }
    }
  }
  // Four red-lit pillars at the open corners.
  for (const [dx, dz] of [[-3, -3], [3, -3], [-3, 3], [3, 3]] as const) {
    for (let y = floor + 1; y <= floor + 4; y++) world.set(x + dx, y, z + dz, y === floor + 4 ? P.shroomlight : P.polishedBlackstone);
  }
  world.protect(x, z, 5);
  return {
    pad: { x, y: floor, z },
    back: { x: x + 0.5, y: floor + 1, z: z + 4.5 },
  };
}
