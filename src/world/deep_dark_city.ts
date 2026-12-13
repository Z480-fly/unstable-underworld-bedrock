/**
 * The Ancient City: a real Warden city in a cavern under the old Warden plate.
 *
 * Joshua's ask (Dec 10): the Warden area "was supposed to be an actual ancient
 * city", and the Warden has to actually spawn. The old sculk bowl was a pit
 * with a shrieker that could not summon. This replaces it.
 *
 * Bedrock's `/place structure` cannot place a vanilla Ancient City on BDS
 * 1.26.70 ("Invalid structure name"), and Joshua asked for a *new* city look
 * anyway, from his concept art: a teal-dark cavern, a gothic deepslate city,
 * a round crowned tower beside a great pointed arch with green glowing strips
 * up the piers, a paved plaza with a glowing green core and soul-lantern
 * pillars round it, and sculk fields cut by glowing green veins.
 *
 * What makes it an Ancient City and not just a dark room:
 * - sculk shriekers with `can_summon: true` (step on one, or set off the
 *   sensors round it, four times and the Warden digs up),
 * - sculk sensors, catalysts and sculk spreading across the streets,
 * - chests on the vanilla `ancient_city` loot table (and one ice box),
 * - the chunks are written as the `deep_dark` biome, so nothing else spawns
 *   in the dark and the music and fog are the Deep Dark's,
 * - the reinforced-deepslate Warden portal at the far end.
 *
 * How it reads for a seven-year-old: one way in, from the roof. Walk through
 * the big arch and a lit, railed staircase takes you straight down into the
 * city. The stair lands on a lit avenue that runs straight to the plaza and
 * on to the portal. Everything off the avenue is dark on purpose.
 *
 *   y 46        roof surface: gate tower, arch, sculk with glowing veins
 *   y 40..45    roof slab (the old plate level)
 *   y  8..39    the cavern
 *   y  7        city floor
 */
import { AIR, bs, P, stairs, wall, type BlockState } from "./blocks.ts";
import { LANDMARKS } from "./layout.ts";
import { hash2, hash3 } from "./noise.ts";
import type { World } from "./world.ts";

/** Bedrock biome id for the Deep Dark (no natural mob spawns, its own fog and music). */
export const DEEP_DARK_BIOME_ID = 190;

export const CITY = {
  x1: -324,
  x2: -228,
  z1: 262,
  z2: 350,
  /** Roof surface (walkable top). */
  roof: 46,
  /** Lowest block of the roof slab. */
  roofBottom: 40,
  /** Top block of the city floor; you stand at floor + 1. */
  floor: 7,
  /** Bottom of the whole block. */
  base: 1,
  /** Shell thickness at the sides. */
  wall: 3,
  /** The grand stair: x range and where it starts on the roof. */
  stairX1: -278,
  stairX2: -274,
  stairTopZ: 270,
  /** The plaza with the glowing core. */
  plaza: { x: -276, z: 322, r: 11 },
  /** The Warden portal. */
  portalZ: 340,
  /** The gate (arch) on the roof, north side. */
  gateZ: 266,
} as const;

/** Glow used for the "green strips" in the concept art. */
const GLOW = bs("minecraft:verdant_froglight", { pillar_axis: "y" });
const LIME = P.limeGlass;
const SHRIEKER = bs("minecraft:sculk_shrieker", { can_summon: true, active: false });
const REINFORCED = P.reinforcedDeepslate;
const BRICK = P.deepslateBricks;
const CRACKED = P.crackedDeepslateBricks;
const TILES = P.deepslateTiles;
const CHISELED = P.chiseledDeepslate;
const POLISHED = P.polishedDeepslate;
const COBBLED = P.cobbledDeepslate;
const TILE_WALL = P.deepslateTilesWall;
const BRICK_WALL = wall("minecraft:deepslate_brick_wall");
const DARK_OAK = P.darkOakPlanks;

/** Stairs that go *down* toward +z (the high side faces north). */
const STEP_DOWN_SOUTH = stairs("minecraft:deepslate_tile_stairs", 3);

/** Where every chest in the city sits, for tests. */
export interface CityChest {
  x: number;
  y: number;
  z: number;
  lootTable: string;
}

export interface CityReport {
  shriekers: Array<{ x: number; y: number; z: number }>;
  chests: CityChest[];
  sensors: number;
  buildings: number;
  /** First step of the stair (on the roof) and the landing (on the city floor). */
  stairTop: { x: number; y: number; z: number };
  stairBottom: { x: number; y: number; z: number };
}

const REPORTS = new WeakMap<World, CityReport>();
export function cityReport(world: World): CityReport | undefined {
  return REPORTS.get(world);
}

function rock(x: number, y: number, z: number): BlockState {
  const n = hash3(x, y, z, 0xdd01);
  if (n < 0.62) return P.deepslate;
  if (n < 0.8) return COBBLED;
  if (n < 0.93) return P.tuff;
  return P.sculk;
}

function inBox(x: number, z: number): boolean {
  return x >= CITY.x1 && x <= CITY.x2 && z >= CITY.z1 && z <= CITY.z2;
}

/** How far the inside wall bulges in at this column (0..3), so the cave is not a box. */
function wallBulge(x: number, z: number): number {
  return Math.floor(hash2(x >> 2, z >> 2, 0xdd02) * 4);
}

function isInterior(x: number, z: number): boolean {
  const t = CITY.wall + wallBulge(x, z);
  return x >= CITY.x1 + t && x <= CITY.x2 - t && z >= CITY.z1 + t && z <= CITY.z2 - t;
}

/** Ceiling height at a column: stalactites hang down near the cave walls only, so the city stays open. */
function ceilingAt(x: number, z: number): number {
  const fromWall = Math.min(x - CITY.x1, CITY.x2 - x, z - CITY.z1, CITY.z2 - z);
  if (fromWall > 14) return CITY.roofBottom - 1;
  const h = hash2(x, z, 0xdd03);
  const cluster = hash2(x >> 2, z >> 2, 0xdd04);
  if (cluster > 0.55 && h > 0.55) return CITY.roofBottom - 1 - Math.floor(h * h * 12);
  return CITY.roofBottom - 1;
}

// -- the cavern ------------------------------------------------------------------

function buildCavern(world: World): void {
  for (let z = CITY.z1; z <= CITY.z2; z++) {
    for (let x = CITY.x1; x <= CITY.x2; x++) {
      // The underside tapers in so the block does not end in a flat shelf.
      const edge = Math.min(x - CITY.x1, CITY.x2 - x, z - CITY.z1, CITY.z2 - z);
      const bottom = CITY.base + Math.max(0, 6 - edge) + Math.floor(hash2(x, z, 0xdd05) * 2);
      if (!isInterior(x, z)) {
        for (let y = bottom; y <= CITY.roof; y++) world.set(x, y, z, rock(x, y, z));
      } else {
        for (let y = bottom; y <= CITY.floor; y++) world.set(x, y, z, rock(x, y, z));
        // floor top: dark stone with sculk creeping across it
        const s = hash2(x >> 1, z >> 1, 0xdd06);
        world.set(x, CITY.floor, z, s > 0.55 ? P.sculk : hash2(x, z, 0xdd07) > 0.5 ? P.deepslate : COBBLED);
        const ceil = ceilingAt(x, z);
        for (let y = CITY.floor + 1; y <= ceil; y++) world.set(x, y, z, AIR);
        for (let y = ceil + 1; y <= CITY.roof; y++) world.set(x, y, z, rock(x, y, z));
      }
      world.setSurface(x, z, CITY.roof);
      world.setLand(x, z, true);
      world.protect(x, z);
    }
  }
  // glow lichen-style specks on the ceiling: tiny lights so the cave has a roof you can see
  for (let z = CITY.z1 + 6; z <= CITY.z2 - 6; z += 1) {
    for (let x = CITY.x1 + 6; x <= CITY.x2 - 6; x += 1) {
      if (hash2(x, z, 0xdd08) > 0.985) {
        const y = ceilingAt(x, z) + 1;
        world.set(x, y, z, P.shroomlight);
      }
    }
  }
}

/** Glowing green veins across a sculk surface at height y (the concept art's "green cracks"). */
function glowVeins(world: World, y: number, count: number, seed: number, onlyInterior: boolean): void {
  for (let i = 0; i < count; i++) {
    let x = Math.floor(CITY.x1 + 6 + hash2(i, 1, seed) * (CITY.x2 - CITY.x1 - 12));
    let z = Math.floor(CITY.z1 + 6 + hash2(i, 2, seed) * (CITY.z2 - CITY.z1 - 12));
    const len = 8 + Math.floor(hash2(i, 3, seed) * 14);
    let dir = Math.floor(hash2(i, 4, seed) * 4);
    for (let s = 0; s < len; s++) {
      if (!inBox(x, z)) break;
      if (onlyInterior && !isInterior(x, z)) break;
      const here = world.get(x, y, z);
      const above = world.get(x, y + 1, z);
      if (here && (here.name === "minecraft:sculk" || here.name === "minecraft:deepslate" || here.name === "minecraft:cobbled_deepslate" || here.name === "minecraft:tuff") && (!above || above.name === "minecraft:air")) {
        world.set(x, y, z, GLOW);
      }
      if (hash2(i, s, seed + 9) > 0.7) dir = (dir + (hash2(s, i, seed) > 0.5 ? 1 : 3)) % 4;
      x += [1, 0, -1, 0][dir]!;
      z += [0, 1, 0, -1][dir]!;
    }
  }
}

// -- the roof: gate, tower, stair head -----------------------------------------

function buildRoof(world: World): void {
  const y = CITY.roof;
  // sculk field over the roof, with a paved apron round the gate
  for (let z = CITY.z1; z <= CITY.z2; z++) {
    for (let x = CITY.x1; x <= CITY.x2; x++) {
      const nearGate = Math.abs(x - -276) <= 14 && z <= CITY.gateZ + 12;
      if (nearGate) world.set(x, y, z, (x + z) % 2 === 0 ? TILES : POLISHED);
      else if (hash2(x >> 2, z >> 2, 0xdd10) > 0.45) world.set(x, y, z, P.sculk);
    }
  }
  glowVeins(world, y, 40, 0xdd11, false);
  // a rim wall so nobody walks off the roof by accident (gaps where paths arrive)
  for (let x = CITY.x1; x <= CITY.x2; x++) {
    for (const z of [CITY.z1, CITY.z2]) {
      if (z === CITY.z1 && Math.abs(x - -276) <= 14) continue;
      world.set(x, y + 1, z, BRICK_WALL);
    }
  }
  for (let z = CITY.z1; z <= CITY.z2; z++) {
    for (const x of [CITY.x1, CITY.x2]) world.set(x, y + 1, z, BRICK_WALL);
  }
  // the way up from the realm: the footpath arrives at the north-east corner,
  // a few blocks below the roof, so a short lit stair climbs the north face
  // and a paved walk leads along the roof to the gate.
  approachStair(world);

  // soul-lantern posts across the roof
  for (let z = CITY.z1 + 10; z <= CITY.z2 - 4; z += 20) {
    for (let x = CITY.x1 + 10; x <= CITY.x2 - 4; x += 20) {
      if (Math.abs(x - -276) <= 16 && z <= CITY.gateZ + 14) continue;
      lanternPost(world, x, y + 1, z, 3);
    }
  }

  greatArch(world, -276, y + 1, CITY.gateZ);
  crownTower(world, -292, y + 1, CITY.gateZ + 2, 6, 30);
  // a smaller twin spire on the east, so the gate does not lean
  spire(world, -262, y + 1, CITY.gateZ, 3, 18);
}

/** North-east approach: stair up the outside of the north face, then a paved roof walk west to the gate. */
function approachStair(world: World): void {
  const y = CITY.roof;
  const zs = [CITY.z1 - 3, CITY.z1 - 2, CITY.z1 - 1];
  const support = (x: number, top: number, z: number) => {
    for (let yy = top - 1; yy >= top - 14 && yy > 0; yy--) {
      const b = world.get(x, yy, z);
      if (b && b.name !== "minecraft:air" && yy < world.surfaceAt(x, z)) break;
      world.set(x, yy, z, BRICK);
    }
  };
  // five steps climbing west from y42 to y46
  for (let k = 0; k <= 4; k++) {
    const x = CITY.x2 + 1 - k;
    const sy = y - 4 + k;
    for (const z of zs) {
      world.set(x, sy, z, stairs("minecraft:deepslate_tile_stairs", 1));
      for (let h = 1; h <= 4; h++) world.set(x, sy + h, z, AIR);
      support(x, sy, z);
      world.setSurface(x, z, sy);
      world.setLand(x, z, true);
      world.protect(x, z);
    }
    world.set(x, sy, CITY.z1 - 4, BRICK);
    world.set(x, sy + 1, CITY.z1 - 4, BRICK_WALL);
    support(x, sy, CITY.z1 - 4);
  }
  // a landing at roof height in front of the steps, so the corner is wide
  for (let x = CITY.x2 + 2; x <= CITY.x2 + 4; x++) {
    for (const z of [...zs, CITY.z1]) {
      const g = world.surfaceAt(x, z);
      if (g >= y - 4) continue;
      for (let yy = g + 1; yy <= y - 5; yy++) world.set(x, yy, z, BRICK);
      world.set(x, y - 5, z, TILES);
      world.setSurface(x, z, y - 5);
      world.setLand(x, z, true);
    }
  }
  // the rim opens where the stair arrives
  for (let x = CITY.x2 - 6; x <= CITY.x2; x++) world.set(x, y + 1, CITY.z1, AIR);
  // the roof walk: a lit paved band from the corner to the gate apron
  for (let x = -262; x <= CITY.x2; x++) {
    for (let z = CITY.z1 + 1; z <= CITY.z1 + 3; z++) {
      world.set(x, y, z, z === CITY.z1 + 2 ? POLISHED : TILES);
      for (let h = 1; h <= 3; h++) if (world.get(x, y + h, z)?.name !== "minecraft:air") world.set(x, y + h, z, AIR);
    }
    if ((x + 262) % 6 === 0) lanternPost(world, x, y + 1, CITY.z1 + 4, 2);
  }
  world.set(CITY.x2 + 1, y + 2, CITY.z1 - 4, P.soulLantern);
}

/** A soul-lantern pillar: deepslate bricks, a chiseled cap and a lantern on top (concept art's blue-lit posts). */
function lanternPost(world: World, x: number, y: number, z: number, h: number): void {
  for (let i = 0; i < h; i++) world.set(x, y + i, z, i === h - 1 ? CHISELED : BRICK);
  world.set(x, y + h, z, P.soulLantern);
}

/**
 * The great pointed arch (concept art IMG_6088): two piers with green glowing
 * strips, a pointed head, spires on the shoulders. Opening is 7 wide and the
 * stair starts right behind it.
 */
function greatArch(world: World, cx: number, y0: number, z: number): void {
  const half = 7; // outer half-width
  const open = 3; // opening half-width
  const height = 16;
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -half; dx <= half; dx++) {
      const ax = Math.abs(dx);
      // pointed head: the opening narrows above y0+9
      for (let h = 0; h < height + 6; h++) {
        const yy = y0 + h;
        const headCut = h >= 9 ? Math.max(0, open - Math.floor((h - 9) / 2)) : open;
        const inOpening = ax <= headCut && h < 9 + open * 2 + 1;
        const outerTop = height + Math.max(0, 6 - ax); // gable-ish point
        if (h > outerTop) continue;
        if (inOpening) continue;
        let b: BlockState = (h + ax) % 5 === 0 ? CRACKED : BRICK;
        if (ax === open + 1 || ax === half) b = TILES;
        if (dz === 0 && (ax === open + 2 || ax === half - 1) && h >= 1 && h <= 12) b = GLOW; // the green strips
        if (h === outerTop) b = CHISELED;
        world.set(cx + dx, yy, z + dz, b);
      }
    }
  }
  // reinforced deepslate lining the opening: the Ancient City's signature material
  for (let h = 0; h < 9; h++) {
    world.set(cx - open - 1, y0 + h, z + 2, REINFORCED);
    world.set(cx + open + 1, y0 + h, z + 2, REINFORCED);
  }
  // spires on the shoulders
  spire(world, cx - half, y0 + height - 2, z, 1, 10);
  spire(world, cx + half, y0 + height - 2, z, 1, 10);
  spire(world, cx, y0 + height + 6, z, 0, 6);
}

/** A thin pointed spire: a little shaft that narrows to a wall post. */
function spire(world: World, x: number, y0: number, z: number, r: number, h: number): void {
  for (let i = 0; i < h; i++) {
    const rr = Math.max(0, Math.round(r * (1 - i / h)));
    for (let dx = -rr; dx <= rr; dx++) {
      for (let dz = -rr; dz <= rr; dz++) {
        if (dx * dx + dz * dz > rr * rr + rr) continue;
        world.set(x + dx, y0 + i, z + dz, i === h - 1 ? TILE_WALL : (i % 4 === 3 && rr === 0 ? GLOW : TILES));
      }
    }
  }
}

/** The round crowned tower: a deepslate drum banded with glow, topped by a ring of curved spikes. */
function crownTower(world: World, cx: number, y0: number, cz: number, r: number, h: number): void {
  for (let i = 0; i < h; i++) {
    const y = y0 + i;
    for (let dx = -r; dx <= r; dx++) {
      for (let dz = -r; dz <= r; dz++) {
        const d = Math.sqrt(dx * dx + dz * dz);
        if (d > r + 0.4) continue;
        if (d < r - 0.6) {
          world.set(cx + dx, y, cz + dz, i === 0 || i === h - 1 ? TILES : AIR);
          continue;
        }
        let b: BlockState = (i + dx + dz) % 7 === 0 ? CRACKED : BRICK;
        // vertical ribs
        const ang = Math.atan2(dz, dx);
        const rib = Math.abs(Math.sin(ang * 4)) < 0.25;
        if (rib) b = TILES;
        if (rib && i % 2 === 0 && i > 2 && i < h - 3) b = GLOW;
        if (i === Math.floor(h * 0.75)) b = GLOW; // the glowing band in the art
        world.set(cx + dx, y, cz + dz, b);
      }
    }
  }
  // crown: 10 spikes leaning outward
  for (let k = 0; k < 10; k++) {
    const a = (k / 10) * Math.PI * 2;
    const len = 6 + (k % 2) * 3;
    for (let i = 0; i < len; i++) {
      const rr = r + Math.floor((i * i) / 14);
      const x = Math.round(cx + Math.cos(a) * rr);
      const z = Math.round(cz + Math.sin(a) * rr);
      world.set(x, y0 + h + i, z, i === len - 1 ? TILE_WALL : TILES);
    }
  }
  // a door on the south side at roof level, and a lantern inside
  for (let h2 = 0; h2 < 3; h2++) world.set(cx, y0 + h2, cz + r, AIR);
  world.set(cx, y0 + h - 2, cz, P.hangingSoulLantern);
}

// -- the grand stair -------------------------------------------------------------

function buildStair(world: World): CityReport["stairTop"][] {
  const steps = CITY.roof - CITY.floor; // 39 steps down
  let last: { x: number; y: number; z: number } = { x: -276, y: CITY.roof, z: CITY.stairTopZ };
  const first = { x: -276, y: CITY.roof, z: CITY.stairTopZ };
  for (let i = 0; i < steps; i++) {
    const y = CITY.roof - 1 - i; // the step block
    const z = CITY.stairTopZ + i;
    for (let x = CITY.stairX1; x <= CITY.stairX2; x++) {
      world.set(x, y + 1 > CITY.roof ? y : y, z, i === steps - 1 ? TILES : STEP_DOWN_SOUTH);
      // headroom: everything above the step up to the roof (or 5 blocks of clear air)
      for (let yy = y + 1; yy <= Math.min(CITY.roof + 4, y + 5); yy++) world.set(x, yy, z, AIR);
      // under the step: a solid tread so the stair is a bridge, not a ribbon
      world.set(x, y - 1, z, TILES);
    }
    // railings, and a lit glow strip on the outside face under them
    for (const x of [CITY.stairX1 - 1, CITY.stairX2 + 1]) {
      world.set(x, y, z, BRICK);
      world.set(x, y + 1, z, BRICK_WALL);
      world.set(x, y - 1, z, i % 2 === 0 ? GLOW : TILES);
      if (i % 5 === 2) world.set(x, y + 2, z, P.soulLantern);
    }
    // where the stair passes through the roof slab, line it like a tunnel
    if (y + 4 <= CITY.roof && y >= CITY.roofBottom - 4) {
      for (let x = CITY.stairX1 - 1; x <= CITY.stairX2 + 1; x++) {
        if (y + 6 <= CITY.roof) world.set(x, y + 6, z, TILES);
      }
    }
    // piers down to the floor every sixth step, arched
    if (i % 6 === 5 && y - 2 > CITY.floor) {
      for (let yy = CITY.floor + 1; yy <= y - 2; yy++) {
        world.set(CITY.stairX1, yy, z, BRICK);
        world.set(CITY.stairX2, yy, z, BRICK);
        world.set(CITY.stairX1 - 1, yy, z, TILES);
        world.set(CITY.stairX2 + 1, yy, z, TILES);
      }
    }
    last = { x: -276, y: y + 1, z };
  }
  // landing: open the railing at the bottom
  for (const x of [CITY.stairX1 - 1, CITY.stairX2 + 1]) {
    world.set(x, CITY.floor + 1, last.z, AIR);
    world.set(x, CITY.floor + 2, last.z, AIR);
  }
  // roof opening: make sure the top of the stairwell is open to the sky and fenced
  for (let z = CITY.stairTopZ - 1; z <= CITY.stairTopZ + 6; z++) {
    for (let x = CITY.stairX1; x <= CITY.stairX2; x++) {
      for (let yy = CITY.roof - (z - CITY.stairTopZ) + 1; yy <= CITY.roof + 4; yy++) {
        if (z >= CITY.stairTopZ) world.set(x, yy, z, AIR);
      }
    }
  }
  for (let z = CITY.stairTopZ; z <= CITY.stairTopZ + 8; z++) {
    world.set(CITY.stairX1 - 1, CITY.roof + 1, z, BRICK_WALL);
    world.set(CITY.stairX2 + 1, CITY.roof + 1, z, BRICK_WALL);
  }
  for (let x = CITY.stairX1 - 1; x <= CITY.stairX2 + 1; x++) world.set(x, CITY.roof + 1, CITY.stairTopZ + 9, BRICK_WALL);
  return [first, { x: -276, y: CITY.floor + 1, z: last.z }];
}

// -- streets, plaza, portal ------------------------------------------------------

function pave(world: World, x: number, z: number, b: BlockState): void {
  if (!isInterior(x, z)) return;
  world.set(x, CITY.floor, z, b);
}

/** The main avenue from the stair landing to the portal, and the cross streets. */
function buildStreets(world: World, landingZ: number): void {
  // main avenue (north-south), 7 wide, lit
  for (let z = landingZ; z <= CITY.portalZ + 2; z++) {
    for (let dx = -3; dx <= 3; dx++) {
      const x = -276 + dx;
      pave(world, x, z, Math.abs(dx) === 3 ? CHISELED : (z + dx) % 3 === 0 ? POLISHED : TILES);
    }
    if ((z - landingZ) % 6 === 0) {
      lanternPost(world, -280, CITY.floor + 1, z, 3);
      lanternPost(world, -272, CITY.floor + 1, z, 3);
    }
  }
  // the avenue under the stair is the same street, so people can walk round
  for (let z = CITY.z1 + 8; z < landingZ; z++) {
    for (let dx = -6; dx <= 6; dx++) {
      if (Math.abs(dx) <= 3) continue;
      pave(world, -276 + dx, z, TILES);
    }
  }
  // three cross streets (east-west), 5 wide
  for (const zc of [284, 304, 322]) {
    for (let x = CITY.x1 + 6; x <= CITY.x2 - 6; x++) {
      for (let dz = -2; dz <= 2; dz++) pave(world, x, zc + dz, Math.abs(dz) === 2 ? CHISELED : TILES);
      if ((x + 300) % 10 === 0 && Math.abs(x - -276) > 12) {
        lanternPost(world, x, CITY.floor + 1, zc - 3, 3);
      }
    }
  }
  // two long side streets (north-south) between the building rows
  for (const xc of [-305, -247]) {
    for (let z = CITY.z1 + 6; z <= CITY.z2 - 6; z++) {
      for (let dx = -2; dx <= 2; dx++) pave(world, xc + dx, z, Math.abs(dx) === 2 ? CHISELED : TILES);
      if ((z - 266) % 12 === 0) lanternPost(world, xc - 3, CITY.floor + 1, z, 3);
    }
  }
}

function buildPlaza(world: World, report: CityReport): void {
  const { x: cx, z: cz, r } = CITY.plaza;
  const y = CITY.floor;
  for (let dz = -r; dz <= r; dz++) {
    for (let dx = -r; dx <= r; dx++) {
      const ax = Math.abs(dx);
      const az = Math.abs(dz);
      const m = Math.max(ax, az);
      // concentric frames like the concept art's tiled grid
      let b: BlockState = (dx + dz) % 2 === 0 ? TILES : POLISHED;
      if (m === r || m === 6) b = CHISELED;
      if (m === 3) b = LIME;
      if (m <= 1) b = GLOW;
      if ((ax === 9 && az % 4 === 1) || (az === 9 && ax % 4 === 1)) b = BRICK;
      world.set(cx + dx, y, cz + dz, b);
      // clear anything above (lantern posts from the streets)
      for (let yy = y + 1; yy <= y + 6; yy++) world.set(cx + dx, yy, cz + dz, AIR);
    }
  }
  // the glowing core block raised one step, like the art
  for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) world.set(cx + dx, y + 1, cz + dz, LIME);
  world.set(cx, y + 1, cz, GLOW);
  // four tall lantern pillars on the corners (the blue-lit posts in the art)
  for (const [dx, dz] of [[-8, -8], [8, -8], [-8, 8], [8, 8]] as const) {
    for (let h = 1; h <= 5; h++) world.set(cx + dx, y + h, cz + dz, h === 5 ? CHISELED : h % 2 ? BRICK : TILES);
    world.set(cx + dx, y + 6, cz + dz, P.soulLantern);
  }
  // the shriekers: four round the core, with sensors that set them off
  for (const [dx, dz] of [[0, -5], [5, 0], [0, 5], [-5, 0]] as const) {
    world.set(cx + dx, y + 1, cz + dz, SHRIEKER);
    report.shriekers.push({ x: cx + dx, y: y + 1, z: cz + dz });
  }
  for (const [dx, dz] of [[-4, -4], [4, -4], [-4, 4], [4, 4], [-7, 0], [7, 0], [0, -8], [0, 8]] as const) {
    world.set(cx + dx, y + 1, cz + dz, P.sculkSensor);
    report.sensors++;
  }
}

/**
 * The Warden portal at the south end: the Ancient City's centrepiece, a huge
 * reinforced-deepslate frame on a stepped deepslate base, with glow strips up
 * the piers and a shrieker on the altar in front of it.
 */
function buildPortal(world: World, report: CityReport): void {
  const cx = -276;
  const z = CITY.portalZ;
  const y0 = CITY.floor + 1;
  // stepped base
  for (let step = 0; step < 3; step++) {
    for (let dx = -16 + step; dx <= 16 - step; dx++) {
      for (let dz = -3 + step; dz <= 3; dz++) world.set(cx + dx, y0 + step, z + dz, step === 2 ? POLISHED : BRICK);
    }
  }
  const base = y0 + 3;
  const half = 12;
  const top = 20;
  for (let dx = -half; dx <= half; dx++) {
    const ax = Math.abs(dx);
    for (let h = 0; h <= top; h++) {
      const pier = ax >= half - 3;
      const lintel = h >= top - 3;
      if (!pier && !lintel) continue;
      for (let dz = 0; dz <= 2; dz++) {
        let b: BlockState = BRICK;
        if (ax === half - 3 || h === top - 3) b = REINFORCED; // the frame you see from the plaza
        else if (dz === 0 && ax === half - 1 && h % 2 === 0) b = GLOW;
        else if ((h + dx) % 6 === 0) b = CRACKED;
        if (h === top && (ax % 3 === 0)) b = CHISELED;
        world.set(cx + dx, base + h, z + dz, b);
      }
    }
  }
  // the dark mouth: a wall of black inside the frame, the portal that never opened
  for (let dx = -(half - 4); dx <= half - 4; dx++) {
    for (let h = 0; h < top - 3; h++) world.set(cx + dx, base + h, z + 2, P.blackConcrete);
  }
  // spires on the lintel
  for (const dx of [-half, -6, 0, 6, half]) spire(world, cx + dx, base + top + 1, z + 1, dx === 0 ? 1 : 0, dx === 0 ? 5 : 4);
  // altar shrieker and catalysts
  world.set(cx, base, z - 1, SHRIEKER);
  report.shriekers.push({ x: cx, y: base, z: z - 1 });
  for (const dx of [-3, 3]) world.set(cx + dx, base, z - 1, P.sculkCatalyst);
  for (const dx of [-6, 6]) {
    world.set(cx + dx, base, z - 2, P.sculkSensor);
    report.sensors++;
  }
}

// -- buildings ------------------------------------------------------------------

type Kind = "house" | "archive" | "tower" | "icebox";

interface Plot {
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  kind: Kind;
  /** Which side the door is on. */
  door: "n" | "s" | "e" | "w";
}

/** The city's buildings, west and east of the avenue, between the streets. */
const PLOTS: Plot[] = [
  // west block, between x -320 and -308 and -302 and -286
  { x1: -319, z1: 268, x2: -309, z2: 280, kind: "tower", door: "s" },
  { x1: -301, z1: 268, x2: -287, z2: 280, kind: "house", door: "s" },
  { x1: -319, z1: 288, x2: -309, z2: 300, kind: "house", door: "e" },
  { x1: -301, z1: 288, x2: -287, z2: 300, kind: "archive", door: "n" },
  { x1: -319, z1: 308, x2: -309, z2: 318, kind: "icebox", door: "e" },
  { x1: -301, z1: 326, x2: -291, z2: 335, kind: "tower", door: "n" },
  { x1: -319, z1: 326, x2: -309, z2: 343, kind: "house", door: "e" },
  // east block
  { x1: -265, z1: 268, x2: -251, z2: 280, kind: "house", door: "s" },
  { x1: -243, z1: 268, x2: -233, z2: 280, kind: "tower", door: "s" },
  { x1: -265, z1: 288, x2: -251, z2: 300, kind: "archive", door: "n" },
  { x1: -243, z1: 288, x2: -233, z2: 300, kind: "house", door: "w" },
  { x1: -243, z1: 308, x2: -233, z2: 318, kind: "house", door: "w" },
  { x1: -261, z1: 326, x2: -251, z2: 335, kind: "tower", door: "n" },
  { x1: -243, z1: 326, x2: -233, z2: 343, kind: "house", door: "w" },
];

function building(world: World, p: Plot, i: number, report: CityReport): void {
  const y0 = CITY.floor + 1;
  const tall = p.kind === "tower" ? 14 : p.kind === "archive" ? 10 : 7 + (i % 3) * 2;
  const { x1, z1, x2, z2 } = p;
  // foundation one step up, so buildings read as raised blocks like vanilla
  for (let z = z1; z <= z2; z++) for (let x = x1; x <= x2; x++) world.set(x, CITY.floor, z, POLISHED);
  for (let h = 0; h < tall; h++) {
    const y = y0 + h;
    for (let z = z1; z <= z2; z++) {
      for (let x = x1; x <= x2; x++) {
        const edgeX = x === x1 || x === x2;
        const edgeZ = z === z1 || z === z2;
        if (!edgeX && !edgeZ) {
          world.set(x, y, z, h === 0 ? (p.kind === "icebox" ? P.packedIce : DARK_OAK) : AIR);
          continue;
        }
        const corner = edgeX && edgeZ;
        let b: BlockState = hash3(x, y, z, 0xdd20 + i) > 0.85 ? CRACKED : BRICK;
        if (corner) b = h % 6 === 3 && p.kind !== "house" ? GLOW : TILES;
        // windows: a band of green panes high up
        if (!corner && h >= 4 && h <= 5 && (x + z) % 3 === 0) b = P.limeGlassPane;
        if (h === tall - 1) b = TILES;
        world.set(x, y, z, b);
      }
    }
  }
  // roof: a steep stepped deepslate-tile pyramid with glow at the eaves and a
  // spire on top, and thin spires on the corners: the gothic "crown" look.
  {
    let layer = 0;
    let ax1 = x1, ax2 = x2, az1 = z1, az2 = z2;
    while (ax1 <= ax2 && az1 <= az2) {
      const y = y0 + tall + layer;
      for (let z = az1; z <= az2; z++) {
        for (let x = ax1; x <= ax2; x++) {
          const rim = x === ax1 || x === ax2 || z === az1 || z === az2;
          if (!rim && layer > 0) { world.set(x, y, z, AIR); continue; }
          world.set(x, y, z, layer === 0 && rim && (x + z) % 4 === 0 ? GLOW : layer % 2 ? BRICK : TILES);
        }
      }
      ax1++; ax2--; az1++; az2--; layer++;
    }
    const mx0 = (x1 + x2) >> 1;
    const mz0 = (z1 + z2) >> 1;
    spire(world, mx0, y0 + tall + layer, mz0, 0, p.kind === "tower" ? 6 : 3);
  }
  for (const [x, z] of [[x1, z1], [x2, z1], [x1, z2], [x2, z2]] as const) spire(world, x, y0 + tall, z, 0, p.kind === "tower" ? 5 : 3);
  // door: 3 wide, 4 tall, framed with reinforced deepslate
  const mx = (x1 + x2) >> 1;
  const mz = (z1 + z2) >> 1;
  const door = { n: [mx, z1], s: [mx, z2], w: [x1, mz], e: [x2, mz] }[p.door] as [number, number];
  const alongX = p.door === "n" || p.door === "s";
  for (let o = -1; o <= 1; o++) {
    for (let h = 0; h < 4; h++) {
      const x = alongX ? door[0] + o : door[0];
      const z = alongX ? door[1] : door[1] + o;
      world.set(x, y0 + h, z, AIR);
    }
  }
  for (const o of [-2, 2]) {
    for (let h = 0; h < 5; h++) {
      const x = alongX ? door[0] + o : door[0];
      const z = alongX ? door[1] : door[1] + o;
      world.set(x, y0 + h, z, REINFORCED);
    }
  }
  // an outside lamp by the door so the doorway reads in the dark
  {
    const ox = alongX ? door[0] + 3 : door[0] + (p.door === "e" ? 1 : -1);
    const oz = alongX ? door[1] + (p.door === "s" ? 1 : -1) : door[1] + 3;
    world.set(ox, y0, oz, P.soulLantern);
  }
  // inside: a hanging lantern, the contents
  world.set(mx, y0 + Math.min(tall - 2, 6), mz, P.hangingSoulLantern);
  const inner = { x1: x1 + 1, z1: z1 + 1, x2: x2 - 1, z2: z2 - 1 };
  if (p.kind === "archive") {
    // bookshelf aisles, like the library in the concept art
    for (let x = inner.x1 + 1; x <= inner.x2 - 1; x += 3) {
      for (let z = inner.z1 + 2; z <= inner.z2 - 2; z++) {
        for (let h = 1; h <= 3; h++) world.set(x, y0 + h - 1, z, P.bookshelf);
      }
    }
  }
  // the chest: tucked in the corner opposite the door
  const cx = p.door === "e" ? inner.x1 : p.door === "w" ? inner.x2 : inner.x1;
  const cz = p.door === "s" ? inner.z1 : p.door === "n" ? inner.z2 : inner.z1;
  // facing_direction: 2 north, 3 south, 4 west, 5 east - face into the room
  const facing = p.door === "s" ? 3 : p.door === "n" ? 2 : p.door === "e" ? 5 : 4;
  world.set(cx, y0, cz, bs("minecraft:chest", { facing_direction: facing }));
  const lootTable = p.kind === "icebox" ? "loot_tables/chests/ancient_city_ice_box.json" : "loot_tables/chests/ancient_city.json";
  report.chests.push({ x: cx, y: y0, z: cz, lootTable });
  if (p.kind === "icebox") {
    for (let z = inner.z1; z <= inner.z2; z++) for (let x = inner.x1; x <= inner.x2; x++) if ((x + z) % 4 === 0) world.set(x, y0, z, P.packedIce);
    world.set(cx, y0, cz, bs("minecraft:chest", { facing_direction: facing }));
  }
  // a shrieker by some doors: the city is guarded everywhere, not just in the middle
  if (i % 4 === 1) {
    const sx = alongX ? door[0] : door[0] + (p.door === "e" ? 2 : -2);
    const sz = alongX ? door[1] + (p.door === "s" ? 2 : -2) : door[1];
    world.set(sx, CITY.floor, sz, P.sculk);
    world.set(sx, y0, sz, SHRIEKER);
    report.shriekers.push({ x: sx, y: y0, z: sz });
  }
  report.buildings++;
}

/** Sculk sensors and catalysts scattered across the floor away from the avenue. */
function scatterSculk(world: World, report: CityReport): void {
  for (let z = CITY.z1 + 6; z <= CITY.z2 - 6; z++) {
    for (let x = CITY.x1 + 6; x <= CITY.x2 - 6; x++) {
      if (Math.abs(x - -276) <= 7) continue;
      const floor = world.get(x, CITY.floor, z);
      const above = world.get(x, CITY.floor + 1, z);
      if (!floor || floor.name !== "minecraft:sculk") continue;
      if (above && above.name !== "minecraft:air") continue;
      const h = hash2(x, z, 0xdd30);
      if (h > 0.985) {
        world.set(x, CITY.floor + 1, z, P.sculkSensor);
        report.sensors++;
      } else if (h > 0.98) {
        world.set(x, CITY.floor, z, P.sculkCatalyst);
      } else if (h > 0.95) {
        world.set(x, CITY.floor + 1, z, P.sculkVein);
      }
    }
  }
}

export function buildDeepDarkCity(world: World): CityReport {
  const report: CityReport = {
    shriekers: [],
    chests: [],
    sensors: 0,
    buildings: 0,
    stairTop: { x: 0, y: 0, z: 0 },
    stairBottom: { x: 0, y: 0, z: 0 },
  };
  buildCavern(world);
  glowVeins(world, CITY.floor, 70, 0xdd40, true);
  const landingZ = CITY.stairTopZ + (CITY.roof - CITY.floor) - 1;
  buildStreets(world, landingZ);
  PLOTS.forEach((p, i) => building(world, p, i, report));
  buildPlaza(world, report);
  buildPortal(world, report);
  scatterSculk(world, report);
  buildRoof(world);
  const [top, bottom] = buildStair(world);
  report.stairTop = top!;
  report.stairBottom = bottom!;

  for (const c of report.chests) {
    world.chests.push({ x: c.x, y: c.y, z: c.z, items: [], lootTable: c.lootTable });
  }
  // the deep dark biome for every chunk the city touches
  for (let cx = CITY.x1 >> 4; cx <= CITY.x2 >> 4; cx++) {
    for (let cz = CITY.z1 >> 4; cz <= CITY.z2 >> 4; cz++) world.chunkBiomes.set(`${cx},${cz}`, DEEP_DARK_BIOME_ID);
  }
  REPORTS.set(world, report);
  return report;
}

/** Kept so imports of the landmark id line up with the layout. */
export const CITY_LANDMARK = LANDMARKS.wardenArena;
