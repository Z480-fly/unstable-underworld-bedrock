/**
 * The Veil Castle as rebuilt in Dec 2026 from Joshua's concept art, walked the
 * way a player walks it: from the causeway, through the open gate, into every
 * room, down the Undercroft and up to the Farlands portal. Joshua's complaint
 * was "some walls are blocked off from doors" - the reachability tests are the
 * check for that. Plus the ground beacons, which this file has always held.
 */
import { describe, expect, test } from "bun:test";
import { AIR, P } from "./blocks.ts";
import { LANDMARKS, type LandmarkId } from "./layout.ts";
import { beaconMast } from "./beacons.ts";
import { buildSceneWorld } from "./scene.ts";
import type { World } from "./world.ts";
import { LEVEL } from "./veil_castle.ts";
import { PALACE, STALLS } from "./veil_palace.ts";
import { UNDERCROFT, UNDERCROFT_BOUNDS } from "./veil_undercroft.ts";
import { FARLANDS_PORTAL_AT, buildFarlandsGate } from "./farlands_gate.ts";

/** The full generation pipeline, in the order build.ts runs it. */
let cached: World | undefined;
function generateWorld(): World {
  if (cached) return cached;
  cached = buildSceneWorld().world;
  buildFarlandsGate(cached); // build.ts adds the portal right after the scene
  return cached;
}

/** Plaza level: everything in the castle is measured up from here. */
const L = LEVEL;
const MID = 133;

const isAir = (world: World, x: number, y: number, z: number): boolean => {
  const name = world.get(x, y, z)?.name;
  return !name || name === AIR.name || name.startsWith("minecraft:light_block");
};
const PASSABLE = /carpet|light_block|torch|lantern|button|pressure_plate|flower|poppy|dandelion|daisy|cornflower|short_grass|rail|sign/;
const walkable = (world: World, x: number, y: number, z: number): boolean => {
  const name = world.get(x, y, z)?.name;
  return !name || name === AIR.name || PASSABLE.test(name);
};
const isSolid = (world: World, x: number, y: number, z: number): boolean => !isAir(world, x, y, z);

/** A cell a player can stand in: room for feet and head, a floor below. */
const isStandable = (world: World, x: number, y: number, z: number): boolean =>
  walkable(world, x, y, z) && walkable(world, x, y + 1, z) && isSolid(world, x, y - 1, z) && !walkable(world, x, y - 1, z);

/**
 * Every cell a player can walk to on foot from the causeway, inside the
 * castle's box (surface and undercroft). Four ways across, one step up or down.
 * This is the walkthrough Joshua did on his phone: "some walls are blocked off
 * from doors" fails here as an unreachable room.
 */
let reach: Set<string> | undefined;
function reachableFromCauseway(world: World): Set<string> {
  if (reach) return reach;
  const seen = new Set<string>();
  const key = (x: number, y: number, z: number) => `${x},${y},${z}`;
  const start: [number, number, number] = [PALACE.causeway.x1 + 1, L + 1, MID];
  const queue: Array<[number, number, number]> = [start];
  seen.add(key(...start));
  for (let i = 0; i < queue.length; i++) {
    const [x, y, z] = queue[i]!;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const nx = x + dx;
      const nz = z + dz;
      if (nx < -212 || nx > -120 || nz < 90 || nz > 176) continue;
      for (const dy of [0, 1, -1]) {
        const ny = y + dy;
        if (ny < 2 || ny > L + 30) continue;
        const k = key(nx, ny, nz);
        if (seen.has(k) || !isStandable(world, nx, ny, nz)) continue;
        // Stepping up needs head room over where you stand now.
        if (dy === 1 && !walkable(world, x, y + 2, z)) continue;
        seen.add(k);
        queue.push([nx, ny, nz]);
      }
    }
  }
  return (reach = seen);
}

const reachedIn = (seen: Set<string>, r: { x1: number; x2: number; z1: number; z2: number }, y1: number, y2: number): number => {
  let n = 0;
  for (const k of seen) {
    const [x, y, z] = k.split(",").map(Number) as [number, number, number];
    if (x > r.x1 && x < r.x2 && z > r.z1 && z < r.z2 && y >= y1 && y <= y2) n++;
  }
  return n;
};

describe("the Veil Castle (Dec 2026 rebuild from Joshua's concept art)", () => {
  test("the gate stands open: you can walk from the causeway into the hall along the purple runner", () => {
    const world = generateWorld();
    for (let z = MID - 2; z <= MID + 2; z++) {
      expect(isStandable(world, PALACE.gateX, L + 1, z), `the gate is blocked at z${z}`).toBe(true);
    }
    for (const x of [PALACE.causeway.x1 + 2, PALACE.forecourt.x1 + 2, PALACE.gateX - 1, PALACE.hall.x1 + 3]) {
      const name = world.get(x, L, MID)?.name ?? world.get(x, L + 1, MID)?.name;
      expect(name === P.purpleConcrete.name || world.get(x, L + 1, MID)?.name?.includes("carpet"), `no purple runner at x${x}: ${name}`).toBe(true);
    }
  });

  test("NEGATIVE: every room is reachable on foot from the causeway - no door is walled off", () => {
    const world = generateWorld();
    const seen = reachableFromCauseway(world);
    for (const name of ["hall", "library", "trading", "throne"] as const) {
      const r = PALACE[name];
      expect(reachedIn(seen, r, L + 1, L + 1), `the ${name} can't be walked into`).toBeGreaterThan(40);
    }
  });

  test("NEGATIVE: every door off the hall is a clear opening two blocks tall", () => {
    const world = generateWorld();
    for (const d of [PALACE.libraryDoor, PALACE.tradingDoor]) {
      for (let x = d.x1 + 1; x <= d.x2 - 1; x++) {
        for (const y of [L + 1, L + 2]) expect(walkable(world, x, y, d.z), `door blocked at ${x},${y},${d.z}`).toBe(true);
      }
    }
    for (let z = PALACE.throneDoor.z1 + 1; z <= PALACE.throneDoor.z2 - 1; z++) {
      for (const y of [L + 1, L + 2]) expect(walkable(world, PALACE.throneDoor.x, y, z), `throne door blocked at z${z} y${y}`).toBe(true);
    }
  });

  test("every Undercroft floor, and the Farlands portal at the bottom, can be walked to from the gate", () => {
    const world = generateWorld();
    const seen = reachableFromCauseway(world);
    for (const y of UNDERCROFT.floors) {
      expect(reachedIn(seen, UNDERCROFT_BOUNDS, y + 1, y + 1), `undercroft floor y${y} can't be reached`).toBeGreaterThan(200);
    }
    const portal = FARLANDS_PORTAL_AT;
    expect(seen.has(`${portal.x},${UNDERCROFT.deepest + 1},${portal.z + 4}`), "can't walk up to the Farlands portal").toBe(true);
  });

  test("the trading hall has a standing spot for every trader the trader function spawns", () => {
    const world = generateWorld();
    for (const x of STALLS.villagers) expect(isStandable(world, x, L + 1, 166), `villager stall at x${x}`).toBe(true);
    for (const x of STALLS.keepers) expect(isStandable(world, x, L + 1, 155), `keeper spot at x${x}`).toBe(true);
  });

  test("is pale: quartz and calcite, with blue roofs", () => {
    const world = generateWorld();
    const f = LANDMARKS.veilCastle.footprint;
    let quartz = 0;
    let roof = 0;
    for (let x = f.x1; x <= f.x2; x++) {
      for (let z = f.z1; z <= f.z2; z++) {
        for (let y = L; y < 92; y++) {
          const n = world.get(x, y, z)?.name ?? "";
          if (n.includes("quartz") || n === P.calcite.name) quartz++;
          if (n === P.blueConcrete.name || n === P.lightBlueConcrete.name) roof++;
        }
      }
    }
    expect(quartz).toBeGreaterThan(5000);
    expect(roof).toBeGreaterThan(500);
  });

  test("its white beacon stands on the gatehouse roof, not in the doorway", () => {
    const world = generateWorld();
    const m = beaconMast(world, "veilCastle");
    expect([m.x, m.z]).toEqual([PALACE.beacon.x, PALACE.beacon.z]);
    expect(world.get(m.x, m.beaconY, m.z)?.name).toBe(P.litBeacon.name);
    expect(world.get(m.x, m.beaconY + 1, m.z)?.name).toBe(P.whiteGlass.name);
    expect(m.beaconY).toBeGreaterThan(L + 15);
  });
});

describe("the ground beacons' pyramids", () => {
  test("NEGATIVE: every beacon stands on a full 5x5 netherite base, with clear air above", () => {
    const world = generateWorld();
    const BASE = new Set([
      "minecraft:iron_block",
      "minecraft:gold_block",
      "minecraft:emerald_block",
      "minecraft:diamond_block",
      "minecraft:netherite_block",
    ]);
    for (const id of Object.keys(LANDMARKS) as LandmarkId[]) {
      const mast = beaconMast(world, id);
      const { x, z, baseY, beaconY } = mast;
      for (let dz = -2; dz <= 2; dz++) {
        for (let dx = -2; dx <= 2; dx++) {
          const name = world.get(x + dx, baseY, z + dz)?.name ?? "";
          expect(
            BASE.has(name),
            `${id}'s beacon has no valid pyramid: (${x + dx}, ${baseY}, ${z + dz}) is ${name}`,
          ).toBe(true);
        }
      }
      expect(world.get(x, beaconY, z)?.name, `${id} is not a beacon`).toBe(P.litBeacon.name);
      // The beam's colour is the stained glass stacked on the beacon (one or
      // two panes); above that the shaft must be clear.
      const panes = mast.colours.glass2 ? 2 : 1;
      expect(world.get(x, beaconY + 1, z)?.name, `${id} has no colour glass on its beacon`).toBe(mast.colours.glass.name);
      for (let dy = panes + 1; dy <= panes + 8; dy++) {
        expect(
          isAir(world, x, beaconY + dy, z),
          `${id}'s beam is blocked at y${beaconY + dy}`,
        ).toBe(true);
      }
    }
  });
});
