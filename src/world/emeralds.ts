/**
 * Emeralds: the currency the Soul Keepers traders take.
 *
 * The traders sell for 8, 16, 24, 32 and 48 emeralds, so a player has to be
 * able to *earn* emeralds in the world. This pass gives them three sources,
 * from easiest to hardest:
 *
 *  1. **Keeper's caches** - eight small grottos cut into the plate between the
 *     landmarks. Each is reached by a stone stair down from the surface, marked
 *     only by a soul lantern on a chiseled block, and holds one chest plus a
 *     ring of emerald ore in its walls. The caches near spawn are small; the
 *     ones out in the dark west, the far north and the south-east are worth the
 *     trip.
 *  2. **Exposed seams** - single emerald ore blocks showing in the sheer walls
 *     of chasms, ravines, fractures and the plate's own rim over the void.
 *     Worth reading the cliffs for, and risky to mine.
 *  3. **Buried ore** - rare emerald ore deep in the plate, for strip miners.
 *
 * It runs last in the scene so nothing painted after it can bury a cache
 * entrance, and it only ever touches natural rock on unprotected columns, so
 * landmarks, roads and paths are never cut into.
 */

import type { ContainerItem } from "../bedrock/block-entity.ts";
import { AIR, P, bs, stairs, type BlockState } from "./blocks.ts";
import { CONFIG } from "./config.ts";
import { LANDMARKS } from "./layout.ts";
import { hash2, hash3 } from "./noise.ts";
import type { World } from "./world.ts";

/** Rock the generator laid down itself - the only thing this pass replaces. */
const NATURAL_ROCK = new Set([
  "minecraft:deepslate",
  "minecraft:cobbled_deepslate",
  "minecraft:tuff",
  "minecraft:blackstone",
  "minecraft:basalt",
  "minecraft:smooth_basalt",
  "minecraft:netherrack",
  "minecraft:gravel",
]);

/** Other ground the terrain pass lays down: fine to dig through, not to turn into ore. */
const NATURAL_GROUND = new Set([
  ...NATURAL_ROCK,
  "minecraft:gold_ore",
  "minecraft:soul_sand",
  "minecraft:soul_soil",
  "minecraft:sculk",
  "minecraft:obsidian",
  "minecraft:crying_obsidian",
  "minecraft:magma",
  "minecraft:snow",
  "minecraft:black_concrete",
  "minecraft:chiseled_deepslate",
  "minecraft:polished_blackstone",
]);

const ORE = P.deepslateEmeraldOre;
const STEP = (facing: 0 | 1 | 2 | 3): BlockState => stairs("minecraft:cobbled_deepslate_stairs", facing);
const SEED = CONFIG.seed + 9100;

export type CacheTier = "near" | "mid" | "far";

export interface CacheSpec {
  id: string;
  name: string;
  /** Where to look for a site; the grotto lands on solid rock near here. */
  near: { x: number; z: number };
  tier: CacheTier;
  emeralds: number;
}

/**
 * Eight caches, 83 emeralds in chests. The near pair covers the first trade
 * (8 emeralds for gold); the far three together are most of a Keeper Helm.
 */
export const CACHES: CacheSpec[] = [
  { id: "breachHollow", name: "Breach Hollow", near: { x: 34, z: 196 }, tier: "near", emeralds: 5 },
  { id: "cinderBurrow", name: "Cinder Burrow", near: { x: -30, z: 112 }, tier: "near", emeralds: 6 },
  { id: "ravineSeep", name: "Ravine Seep", near: { x: 140, z: -60 }, tier: "mid", emeralds: 9 },
  { id: "tombwardHollow", name: "Tombward Hollow", near: { x: -104, z: -24 }, tier: "mid", emeralds: 10 },
  { id: "highlandVault", name: "Highland Vault", near: { x: 210, z: 70 }, tier: "mid", emeralds: 8 },
  { id: "darkWestCache", name: "Dark West Cache", near: { x: -214, z: -60 }, tier: "far", emeralds: 14 },
  { id: "northernDeep", name: "Northern Deep", near: { x: -40, z: -250 }, tier: "far", emeralds: 16 },
  { id: "emberVault", name: "Ember Vault", near: { x: 230, z: 170 }, tier: "far", emeralds: 15 },
];

/** Ore blocks set into each grotto's walls, by tier. */
const GROTTO_ORE: Record<CacheTier, number> = { near: 6, mid: 10, far: 14 };

/** One in this many exposed rock faces shows a seam of ore. */
const SEAM_RARITY = 1800;
/** One in this many deep, enclosed rock blocks is ore. */
const BURIED_RARITY = 50_000;

export interface PlacedCache {
  id: string;
  name: string;
  tier: CacheTier;
  /** The surface opening of the stair. */
  entrance: { x: number; y: number; z: number };
  chest: { x: number; y: number; z: number };
  emeralds: number;
  ore: number;
}

export interface EmeraldStats {
  caches: PlacedCache[];
  missing: string[];
  grottoOre: number;
  seamOre: number;
  buriedOre: number;
  chestEmeralds: number;
}

const isAir = (b: BlockState | undefined): boolean => b === undefined || b.name === "minecraft:air";
const isRock = (b: BlockState | undefined): boolean => b !== undefined && NATURAL_ROCK.has(b.name);
const isGround = (b: BlockState | undefined): boolean => b !== undefined && NATURAL_GROUND.has(b.name);

const DIRS = [
  { dx: 1, dz: 0, stair: 0, chestFacing: 5 },
  { dx: -1, dz: 0, stair: 1, chestFacing: 4 },
  { dx: 0, dz: 1, stair: 2, chestFacing: 3 },
  { dx: 0, dz: -1, stair: 3, chestFacing: 2 },
] as const;
type Dir = (typeof DIRS)[number];

const RX = 6;
const RZ = 5;
/** Footprint half-size checked around a grotto centre. */
const HALF = 8;
/** Chamber floor sits this far below the lowest surface over it. */
const DEPTH = 12;

function landmarkClearance(x: number, z: number): boolean {
  for (const landmark of Object.values(LANDMARKS)) {
    const f = landmark.footprint;
    if (x >= f.x1 - 4 && x <= f.x2 + 4 && z >= f.z1 - 4 && z <= f.z2 + 4) return false;
  }
  return true;
}

function columnUsable(world: World, x: number, z: number): boolean {
  return world.inRealm(x, z) && world.isLand(x, z) && !world.isProtected(x, z) && landmarkClearance(x, z);
}

/** Unbroken natural ground from `y1` to `y2` inclusive - no cavity, no build. */
function solidRock(world: World, x: number, z: number, y1: number, y2: number): boolean {
  for (let y = y1; y <= y2; y++) if (!isGround(world.get(x, y, z))) return false;
  return true;
}

interface Site {
  x: number;
  z: number;
  floorY: number;
}

function findSite(world: World, near: { x: number; z: number }): Site | undefined {
  for (let r = 0; r <= 72; r += 2) {
    const ring: Array<{ x: number; z: number }> = [];
    if (r === 0) ring.push(near);
    else {
      for (let i = -r; i <= r; i += 2) {
        ring.push({ x: near.x + i, z: near.z - r }, { x: near.x + i, z: near.z + r });
        ring.push({ x: near.x - r, z: near.z + i }, { x: near.x + r, z: near.z + i });
      }
    }
    for (const c of ring) {
      let minS = Infinity;
      let maxS = -Infinity;
      let ok = true;
      for (let dz = -HALF; dz <= HALF && ok; dz++) {
        for (let dx = -HALF; dx <= HALF && ok; dx++) {
          if (!columnUsable(world, c.x + dx, c.z + dz)) ok = false;
          else {
            const s = world.surfaceAt(c.x + dx, c.z + dz);
            minS = Math.min(minS, s);
            maxS = Math.max(maxS, s);
          }
        }
      }
      if (!ok || maxS - minS > 8) continue;
      const floorY = minS - DEPTH;
      for (let dz = -HALF; dz <= HALF && ok; dz++) {
        for (let dx = -HALF; dx <= HALF && ok; dx++) {
          if (!solidRock(world, c.x + dx, c.z + dz, floorY - 3, minS - 4)) ok = false;
        }
      }
      if (ok) return { x: c.x, z: c.z, floorY };
    }
  }
  return undefined;
}

/** Plans the stair from the chamber wall up to daylight; undefined if it would hit anything. */
function planStair(world: World, site: Site, dir: Dir): Array<{ x: number; z: number; floor: number }> | undefined {
  const reach = dir.dx !== 0 ? RX : RZ;
  const steps: Array<{ x: number; z: number; floor: number }> = [];
  // Perpendicular offset for the second lane of a two-wide stair.
  const px = dir.dz !== 0 ? 1 : 0;
  const pz = dir.dx !== 0 ? 1 : 0;
  for (let i = 1; i <= DEPTH + 10; i++) {
    const x = site.x + dir.dx * (reach - 1 + i);
    const z = site.z + dir.dz * (reach - 1 + i);
    const floor = site.floorY + i;
    for (const [ox, oz] of [[0, 0], [px, pz]] as const) {
      if (!columnUsable(world, x + ox, z + oz)) return undefined;
      const surface = world.surfaceAt(x + ox, z + oz);
      // Rock under the step, so the stair never opens into the void below.
      if (floor <= surface && !solidRock(world, x + ox, z + oz, floor - 2, Math.min(surface, floor + 3))) return undefined;
    }
    steps.push({ x, z, floor });
    if (floor >= Math.max(world.surfaceAt(x, z), world.surfaceAt(x + px, z + pz))) return steps;
  }
  return undefined;
}

function lootFor(spec: CacheSpec): ContainerItem[] {
  const items: ContainerItem[] = [];
  // Emeralds split into a few small piles so the chest reads as gathered, not issued.
  const piles = spec.tier === "near" ? 2 : 3;
  const slots = [4, 11, 22, 15, 1];
  let left = spec.emeralds;
  for (let i = 0; i < piles; i++) {
    const count = i === piles - 1 ? left : Math.ceil(left / (piles - i));
    left -= count;
    items.push({ slot: slots[i]!, name: "minecraft:emerald", count });
  }
  const extras: Record<CacheTier, Array<[string, number]>> = {
    near: [["minecraft:bread", 4], ["minecraft:torch", 8]],
    mid: [["minecraft:cooked_beef", 4], ["minecraft:iron_ingot", 3], ["minecraft:torch", 12]],
    far: [["minecraft:golden_apple", 1], ["minecraft:gold_ingot", 3], ["minecraft:cooked_beef", 6], ["minecraft:diamond", 1]],
  };
  const extraSlots = [9, 18, 6, 25];
  extras[spec.tier].forEach(([name, count], i) => items.push({ slot: extraSlots[i]!, name, count }));
  return items;
}

function buildCache(world: World, spec: CacheSpec): PlacedCache | undefined {
  const site = findSite(world, spec.near);
  if (!site) return undefined;

  // Pick the stair direction: the first that reaches daylight cleanly, in a
  // per-cache order so the entrances do not all face the same way.
  const start = Math.floor(hash2(site.x, site.z, SEED) * 4);
  let dir: Dir | undefined;
  let stair: Array<{ x: number; z: number; floor: number }> | undefined;
  for (let k = 0; k < 4 && !stair; k++) {
    dir = DIRS[(start + k) % 4]!;
    stair = planStair(world, site, dir);
  }
  if (!stair || !dir) return undefined;

  // -- chamber: a low dome, 5 high in the middle and 2 at the walls ----------
  const carved = new Set<string>();
  const key = (x: number, y: number, z: number) => `${x},${y},${z}`;
  for (let dz = -RZ; dz <= RZ; dz++) {
    for (let dx = -RX; dx <= RX; dx++) {
      const wobble = (hash2(site.x + dx, site.z + dz, SEED + 1) - 0.5) * 0.3;
      const e = (dx / RX) ** 2 + (dz / RZ) ** 2;
      if (e > 1 + wobble) continue;
      const ceiling = site.floorY + 2 + Math.round(3 * Math.max(0, 1 - e));
      for (let y = site.floorY + 1; y <= ceiling; y++) {
        world.set(site.x + dx, y, site.z + dz, AIR);
        carved.add(key(site.x + dx, y, site.z + dz));
      }
    }
  }

  // -- the stair --------------------------------------------------------------
  const px = dir.dz !== 0 ? 1 : 0;
  const pz = dir.dx !== 0 ? 1 : 0;
  // Join the chamber to the first step.
  for (const [ox, oz] of [[0, 0], [px, pz]] as const) {
    const x = site.x + dir.dx * (dir.dx !== 0 ? RX - 1 : RZ - 1) + ox;
    const z = site.z + dir.dz * (dir.dx !== 0 ? RX - 1 : RZ - 1) + oz;
    for (let y = site.floorY + 1; y <= site.floorY + 3; y++) {
      world.set(x, y, z, AIR);
      carved.add(key(x, y, z));
    }
  }
  for (const step of stair) {
    for (const [ox, oz] of [[0, 0], [px, pz]] as const) {
      const x = step.x + ox;
      const z = step.z + oz;
      world.set(x, step.floor, z, STEP(dir.stair as 0 | 1 | 2 | 3));
      for (let y = step.floor + 1; y <= step.floor + 3; y++) {
        world.set(x, y, z, AIR);
        carved.add(key(x, y, z));
      }
      world.rescanSurface(x, z);
    }
  }
  const top = stair[stair.length - 1]!;

  // The only sign from above: a soul lantern on a chiseled block beside the mouth.
  const markX = top.x - px;
  const markZ = top.z - pz;
  const markY = world.surfaceAt(markX, markZ);
  world.set(markX, markY + 1, markZ, P.chiseledDeepslate);
  world.set(markX, markY + 2, markZ, P.soulLantern);
  world.rescanSurface(markX, markZ);

  // -- light and the chest ----------------------------------------------------
  world.set(site.x, site.floorY + 5, site.z, P.hangingSoulLantern);
  const chest = {
    x: site.x - dir.dx * (dir.dx !== 0 ? RX - 2 : RZ - 2),
    y: site.floorY + 1,
    z: site.z - dir.dz * (dir.dx !== 0 ? RX - 2 : RZ - 2),
  };
  world.set(chest.x, chest.y, chest.z, bs("minecraft:chest", { facing_direction: dir.chestFacing }));
  world.chests.push({ ...chest, items: lootFor(spec), customName: "Keeper's Cache" });

  // -- ore in the chamber walls ----------------------------------------------
  const candidates: Array<{ x: number; y: number; z: number; h: number }> = [];
  for (let dz = -RZ - 1; dz <= RZ + 1; dz++) {
    for (let dx = -RX - 1; dx <= RX + 1; dx++) {
      for (let y = site.floorY + 1; y <= site.floorY + 6; y++) {
        const x = site.x + dx;
        const z = site.z + dz;
        if (!isRock(world.get(x, y, z))) continue;
        const touches =
          carved.has(key(x + 1, y, z)) || carved.has(key(x - 1, y, z)) ||
          carved.has(key(x, y, z + 1)) || carved.has(key(x, y, z - 1)) ||
          carved.has(key(x, y - 1, z));
        if (!touches) continue;
        // Keep ore off the stair walls so the way out stays plain.
        if (Math.abs(dx) > RX || Math.abs(dz) > RZ) continue;
        candidates.push({ x, y, z, h: hash3(x, y, z, SEED + 2) });
      }
    }
  }
  candidates.sort((a, b) => a.h - b.h);
  const ore = Math.min(GROTTO_ORE[spec.tier], candidates.length);
  for (let i = 0; i < ore; i++) world.set(candidates[i]!.x, candidates[i]!.y, candidates[i]!.z, ORE);

  // Nothing painted later may fill the grotto in.
  world.protect(site.x, site.z, HALF);
  for (const step of stair) world.protect(step.x, step.z, 2);

  return {
    id: spec.id,
    name: spec.name,
    tier: spec.tier,
    entrance: { x: top.x, y: top.floor + 1, z: top.z },
    chest,
    emeralds: spec.emeralds,
    ore,
  };
}

/** Seams in exposed walls, and rare ore buried deep in the plate. */
function scatterOre(world: World): { seam: number; buried: number } {
  let seam = 0;
  let buried = 0;
  for (const chunk of world.allChunks()) {
    for (let lz = 0; lz < 16; lz++) {
      for (let lx = 0; lx < 16; lx++) {
        const x = chunk.cx * 16 + lx;
        const z = chunk.cz * 16 + lz;
        if (!world.isLand(x, z) || world.isProtected(x, z)) continue;
        const surface = world.surfaceAt(x, z);
        for (let y = surface - 2; y >= Math.max(1, surface - 30); y--) {
          const block = world.get(x, y, z);
          if (!isRock(block)) continue;
          const exposed =
            isAir(world.get(x + 1, y, z)) || isAir(world.get(x - 1, y, z)) ||
            isAir(world.get(x, y, z + 1)) || isAir(world.get(x, y, z - 1));
          const h = hash3(x, y, z, SEED + 3);
          if (exposed) {
            if (h * SEAM_RARITY < 1) {
              world.set(x, y, z, ORE);
              seam++;
            }
          } else if (surface - y >= 6 && isRock(world.get(x, y + 1, z)) && isRock(world.get(x, y - 1, z))) {
            if (h * BURIED_RARITY < 1) {
              world.set(x, y, z, ORE);
              buried++;
            }
          }
        }
      }
    }
  }
  return { seam, buried };
}

export function placeEmeralds(world: World): EmeraldStats {
  const caches: PlacedCache[] = [];
  const missing: string[] = [];
  for (const spec of CACHES) {
    const placed = buildCache(world, spec);
    if (placed) caches.push(placed);
    else missing.push(spec.id);
  }
  const { seam, buried } = scatterOre(world);
  return {
    caches,
    missing,
    grottoOre: caches.reduce((sum, c) => sum + c.ore, 0),
    seamOre: seam,
    buriedOre: buried,
    chestEmeralds: caches.reduce((sum, c) => sum + c.emeralds, 0),
  };
}
