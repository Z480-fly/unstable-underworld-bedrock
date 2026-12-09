/**
 * The Overworld Gate: a normal grassy spawn meadow just outside the
 * Underworld, at the far end of a bridge that crosses the void into it.
 *
 * The world's `Generator` is 1 (infinite), so the game generates ordinary
 * Overworld terrain in every chunk the build does not write. The meadow is
 * written by hand into a block of chunks south of the realm, so the spawn,
 * the plaza and the bridgehead are known and stable, and natural terrain grows
 * in around it on every side but the north, where the meadow ends at a cliff
 * over the void the bridge crosses.
 *
 * New players spawn on the plaza. From there they can walk off into the
 * Overworld for regular survival, or take the bridge north and go straight
 * into the Underworld (it lands south of The Breach).
 *
 * The meadow is built outside the realm buffer (which stops at the realm edge
 * and at y 0), so it keeps its own per-chunk buffers covering the full
 * Overworld height from y -64, with bedrock at the floor like a real chunk.
 */

import { serializeSubChunk } from "../bedrock/subchunk.ts";
import { AIR, blockKey, P, stabilize, type BlockState } from "./blocks.ts";
import { fbm, hash2, hash3 } from "./noise.ts";

/** Chunks the meadow occupies: x -112..-1, z 352..447 (just south of the realm). */
export const MEADOW = { minCx: -7, maxCx: -1, minCz: 22, maxCz: 27 } as const;

/** The column the bridge, the gate and the plaza line up on. */
export const GATE_ROUTE_X = -40;
/** First row of the meadow - the cliff edge over the void, where the bridge starts. */
export const GATE_EDGE_Z = MEADOW.minCz * 16;
/** Top block of the meadow's ground at the gate and the plaza (walk level is +1). */
export const MEADOW_GROUND_Y = 66;
/** The level a player stands at on the plaza and where the bridge deck starts. */
export const GATE_WALK_Y = MEADOW_GROUND_Y + 1;

/** The spawn plaza. */
export const SPAWN_PLAZA = { x: GATE_ROUTE_X, z: 392, radius: 7 } as const;

/**
 * Where the world spawn goes: the middle of the plaza, standing on it. Whole
 * blocks, because level.dat stores SpawnX/Z as ints (a -39.5 would truncate
 * to -39, one block off the centre).
 */
export const OVERWORLD_SPAWN = { x: SPAWN_PLAZA.x, y: GATE_WALK_Y, z: SPAWN_PLAZA.z } as const;

/** Bedrock numeric id for plains, so grass and leaves get normal colours. */
export const MEADOW_BIOME_ID = 1;

const MIN_Y = -64;
const MAX_Y = 127;
const HEIGHT = MAX_Y - MIN_Y + 1;
const SEED = 0x0e47a7e;

export interface MeadowChunk {
  cx: number;
  cz: number;
  subChunks: { subY: number; value: Buffer }[];
  /** 256 surface heights (index `x + z*16`), world Y. */
  heights: Int16Array;
}

export interface MeadowRegion {
  chunks: MeadowChunk[];
  trees: number;
  ores: number;
  /** Read a meadow block back (air outside the meadow), for tests and renders. */
  get: (x: number, y: number, z: number) => BlockState;
}

/** A tiny voxel buffer for the meadow (full Overworld height, y -64..127). */
class Meadow {
  readonly x0 = MEADOW.minCx * 16;
  readonly z0 = MEADOW.minCz * 16;
  readonly sx = (MEADOW.maxCx - MEADOW.minCx + 1) * 16;
  readonly sz = (MEADOW.maxCz - MEADOW.minCz + 1) * 16;
  readonly ids = new Uint16Array(this.sx * this.sz * HEIGHT);
  readonly palette: BlockState[] = [AIR];
  private readonly index = new Map<string, number>([[blockKey(AIR), 0]]);

  inside(x: number, y: number, z: number): boolean {
    return x >= this.x0 && x < this.x0 + this.sx && z >= this.z0 && z < this.z0 + this.sz && y >= MIN_Y && y <= MAX_Y;
  }

  private at(x: number, y: number, z: number): number {
    return ((y - MIN_Y) * this.sz + (z - this.z0)) * this.sx + (x - this.x0);
  }

  set(x: number, y: number, z: number, block: BlockState): void {
    if (!this.inside(x, y, z)) return;
    const b = stabilize(block);
    const key = blockKey(b);
    let id = this.index.get(key);
    if (id === undefined) {
      id = this.palette.length;
      this.palette.push(b);
      this.index.set(key, id);
    }
    this.ids[this.at(x, y, z)] = id;
  }

  get(x: number, y: number, z: number): BlockState {
    if (!this.inside(x, y, z)) return AIR;
    return this.palette[this.ids[this.at(x, y, z)]!]!;
  }

  isAir(x: number, y: number, z: number): boolean {
    return this.get(x, y, z).name === "minecraft:air";
  }

  setIfAir(x: number, y: number, z: number, block: BlockState): void {
    if (this.isAir(x, y, z)) this.set(x, y, z, block);
  }
}

/** Ground height for a meadow column: gentle plains, flattened round the gate, path and plaza. */
export function meadowGroundY(x: number, z: number): number {
  const rolling = fbm(x / 48, z / 48, SEED, { octaves: 3 }) - 0.5; // ~[-0.5, 0.5]
  let h = MEADOW_GROUND_Y + rolling * 9;
  // Flatten near the plaza, along the path and at the cliff edge so the
  // bridgehead and the spawn are level and the edge lines up with the deck.
  const dPlaza = Math.hypot(x - SPAWN_PLAZA.x, z - SPAWN_PLAZA.z);
  const dPath = z <= SPAWN_PLAZA.z ? Math.abs(x - GATE_ROUTE_X) : dPlaza;
  const dEdge = z - GATE_EDGE_Z;
  const flat = Math.min(1, Math.max(0, (Math.min(dPlaza - SPAWN_PLAZA.radius, dPath - 3, dEdge) - 2) / 14));
  h = MEADOW_GROUND_Y + (h - MEADOW_GROUND_Y) * flat;
  return Math.round(h);
}

/** A small pond off to the west of the path. */
const POND = { x: -78, z: 404, radius: 6 } as const;

function inPond(x: number, z: number): number {
  const d = Math.hypot((x - POND.x) / 1.3, z - POND.z) + (hash2(x, z, SEED + 7) - 0.5) * 1.2;
  return POND.radius - d; // > 0 inside
}

/** Ores: the familiar ones, at roughly their survival heights, in small veins. */
const ORE_TABLE: Array<{ block: BlockState; deep: BlockState; minY: number; maxY: number; veins: number; size: number }> = [
  { block: P.coalOre, deep: P.coalOre, minY: 0, maxY: 60, veins: 26, size: 6 },
  { block: P.copperOre, deep: P.copperOre, minY: 0, maxY: 56, veins: 14, size: 5 },
  { block: P.ironOre, deep: P.deepslateIronOre, minY: -24, maxY: 56, veins: 20, size: 4 },
  { block: P.lapisOre, deep: P.deepslateLapisOre, minY: -32, maxY: 30, veins: 6, size: 3 },
  { block: P.goldOre, deep: P.deepslateGoldOre, minY: -60, maxY: 28, veins: 6, size: 3 },
  { block: P.deepslateRedstoneOre, deep: P.deepslateRedstoneOre, minY: -60, maxY: -8, veins: 8, size: 4 },
  { block: P.deepslateDiamondOre, deep: P.deepslateDiamondOre, minY: -60, maxY: -40, veins: 4, size: 3 },
];

function oakTree(m: Meadow, x: number, y: number, z: number, birch: boolean, salt: number): void {
  const trunk = birch ? P.birchLog : P.oakLog;
  const leaf = birch ? P.birchLeaves : P.oakLeaves;
  const height = 4 + Math.floor(hash2(x, z, salt) * 3);
  const top = y + height;
  for (let dy = -2; dy <= 1; dy++) {
    const r = dy <= -1 ? 2 : 1;
    for (let dx = -r; dx <= r; dx++) {
      for (let dz = -r; dz <= r; dz++) {
        const corner = Math.abs(dx) === r && Math.abs(dz) === r;
        if (corner && (dy === 1 || hash3(x + dx, top + dy, z + dz, salt) < 0.5)) continue;
        m.setIfAir(x + dx, top + dy, z + dz, leaf);
      }
    }
  }
  for (let i = 0; i < height; i++) m.set(x, y + i, z, trunk);
}

/** The arch over the bridgehead: stone brick, two lanterns, built facing the void. */
function gateArch(m: Meadow, z: number): void {
  const x = GATE_ROUTE_X;
  const base = GATE_WALK_Y;
  for (const side of [-4, 4]) {
    for (let dy = -1; dy < 6; dy++) {
      for (const dz of [0, 1]) m.set(x + side, base + dy, z + dz, dy === 5 ? P.chiseledStoneBrick : P.stoneBrick);
    }
    m.set(x + side, base + 6, z, P.stoneBrickWall);
    m.set(x + side, base + 7, z, P.lantern);
  }
  for (let dx = -4; dx <= 4; dx++) {
    for (const dz of [0, 1]) {
      m.set(x + dx, base + 5, z + dz, Math.abs(dx) === 0 ? P.chiseledStoneBrick : P.stoneBrick);
    }
    if (Math.abs(dx) <= 3) m.set(x + dx, base + 4, z, P.stoneBrickSlab);
  }
  for (const dx of [-2, 2]) m.set(x + dx, base + 3, z + 1, P.hangingLantern);
}

/** A lamp post: two oak fences and a lantern. */
function lampPost(m: Meadow, x: number, z: number): void {
  const y = GATE_WALK_Y;
  m.set(x, y, z, P.oakFence);
  m.set(x, y + 1, z, P.oakFence);
  m.set(x, y + 2, z, P.lantern);
}

export function buildMeadow(): MeadowRegion {
  const m = new Meadow();
  const surface = new Int16Array(m.sx * m.sz);
  const s = (x: number, z: number) => (z - m.z0) * m.sx + (x - m.x0);

  // -- ground: bedrock floor, deepslate, stone, dirt, grass ---------------------
  for (let z = m.z0; z < m.z0 + m.sz; z++) {
    for (let x = m.x0; x < m.x0 + m.sx; x++) {
      let top = meadowGroundY(x, z);
      const pond = inPond(x, z);
      const water = pond > 0;
      if (water) top = MEADOW_GROUND_Y - 1 - (pond > 2.5 ? 2 : 1);
      for (let y = MIN_Y; y <= top; y++) {
        let b: BlockState;
        if (y === MIN_Y || (y < MIN_Y + 4 && hash3(x, y, z, SEED) < 0.5)) b = P.bedrock;
        else if (y < 0) b = P.deepslate;
        else if (y < 8) b = hash3(x, y, z, SEED + 1) < (8 - y) / 8 ? P.deepslate : P.stone;
        else if (y <= top - 4) {
          const r = hash3(x >> 2, y >> 2, z >> 2, SEED + 2);
          b = r < 0.06 ? P.andesite : r < 0.1 ? P.granite : r < 0.13 ? P.diorite : P.stone;
        } else if (y < top) b = water ? P.clay : P.dirt;
        else b = water ? P.clay : P.grassBlock;
        m.set(x, y, z, b);
      }
      if (water) {
        for (let y = top + 1; y <= MEADOW_GROUND_Y - 1; y++) m.set(x, y, z, P.water);
      }
      surface[s(x, z)] = water ? MEADOW_GROUND_Y - 1 : top;
    }
  }

  // -- ores ---------------------------------------------------------------------
  let ores = 0;
  const area = (m.sx * m.sz) / 256;
  ORE_TABLE.forEach((ore, oi) => {
    const count = Math.round(ore.veins * area / 4);
    for (let v = 0; v < count; v++) {
      const vx = m.x0 + Math.floor(hash2(v, oi, SEED + 11) * m.sx);
      const vz = m.z0 + Math.floor(hash2(oi, v, SEED + 12) * m.sz);
      const vy = ore.minY + Math.floor(hash2(v, v + oi, SEED + 13) * (ore.maxY - ore.minY + 1));
      for (let k = 0; k < ore.size; k++) {
        const x = vx + Math.floor(hash3(v, k, oi, SEED + 14) * 3) - 1;
        const y = vy + Math.floor(hash3(k, v, oi, SEED + 15) * 3) - 1;
        const z = vz + Math.floor(hash3(oi, k, v, SEED + 16) * 3) - 1;
        const here = m.get(x, y, z).name;
        if (here !== "minecraft:stone" && here !== "minecraft:deepslate") continue;
        m.set(x, y, z, here === "minecraft:deepslate" ? ore.deep : ore.block);
        ores++;
      }
    }
  });

  // -- the path from the bridgehead to the plaza --------------------------------
  for (let z = GATE_EDGE_Z; z <= SPAWN_PLAZA.z; z++) {
    for (let dx = -2; dx <= 2; dx++) {
      const x = GATE_ROUTE_X + dx;
      const y = surface[s(x, z)]!;
      // The two rows nearest the edge carry the bridge's own stone onto land.
      if (z < GATE_EDGE_Z + 2) m.set(x, y, z, P.stoneBrick);
      else m.set(x, y, z, Math.abs(dx) === 2 && hash2(x, z, SEED + 3) < 0.45 ? P.grassBlock : P.grassPath);
      for (let k = 1; k <= 5; k++) m.set(x, y + k, z, AIR);
    }
  }

  // -- the spawn plaza ------------------------------------------------------------
  const { x: px, z: pz, radius } = SPAWN_PLAZA;
  for (let dz = -radius - 1; dz <= radius + 1; dz++) {
    for (let dx = -radius - 1; dx <= radius + 1; dx++) {
      const d = Math.hypot(dx, dz);
      if (d > radius + 0.5) continue;
      const x = px + dx;
      const z = pz + dz;
      let b: BlockState = hash2(x, z, SEED + 4) < 0.2 ? P.mossyCobblestone : P.cobblestone;
      if (d > radius - 1) b = P.stoneBrick;
      else if (d < 2.5) b = P.polishedAndesite;
      if (dx === 0 && dz === 0) b = P.chiseledStoneBrick;
      m.set(x, MEADOW_GROUND_Y, z, b);
      for (let k = 1; k <= 6; k++) m.set(x, MEADOW_GROUND_Y + k, z, AIR);
      surface[s(x, z)] = MEADOW_GROUND_Y;
    }
  }
  // Lamp posts round the plaza, benches facing the middle, a crafting table.
  for (const [dx, dz] of [[-5, -5], [5, -5], [-5, 5], [5, 5]] as const) lampPost(m, px + dx, pz + dz);
  for (const dx of [-1, 0, 1]) {
    m.set(px + dx, GATE_WALK_Y, pz + 5, P.oakStairsNorth);
  }
  for (const dz of [-1, 0, 1]) {
    m.set(px - 5, GATE_WALK_Y, pz + dz, stairsFacing("minecraft:oak_stairs", 0));
    m.set(px + 5, GATE_WALK_Y, pz + dz, stairsFacing("minecraft:oak_stairs", 1));
  }
  m.set(px + 3, GATE_WALK_Y, pz + 3, P.craftingTable);

  // -- the bridgehead arch at the cliff edge --------------------------------------
  gateArch(m, GATE_EDGE_Z + 1);

  // -- trees, grass and flowers ---------------------------------------------------
  let trees = 0;
  const clear = (x: number, z: number, r: number): boolean =>
    Math.hypot(x - px, z - pz) > radius + r &&
    !(Math.abs(x - GATE_ROUTE_X) <= 2 + r && z <= pz) &&
    inPond(x, z) < -r &&
    z >= GATE_EDGE_Z + 4;
  for (let z = m.z0 + 2; z < m.z0 + m.sz - 2; z++) {
    for (let x = m.x0 + 2; x < m.x0 + m.sx - 2; x++) {
      const ground = surface[s(x, z)]!;
      if (m.get(x, ground, z).name !== "minecraft:grass_block") continue;
      const forest = fbm(x / 30, z / 30, SEED + 21, { octaves: 2 });
      const r = hash2(x, z, SEED + 22);
      if (clear(x, z, 3) && r < (forest > 0.6 ? 0.018 : 0.003)) {
        oakTree(m, x, ground + 1, z, hash2(x, z, SEED + 23) < 0.3, SEED + 24);
        m.set(x, ground, z, P.dirt);
        trees++;
        continue;
      }
      if (!clear(x, z, 0) || !m.isAir(x, ground + 1, z)) continue;
      const g = hash2(x, z, SEED + 25);
      if (g < 0.22) m.set(x, ground + 1, z, P.shortGrass);
      else if (g < 0.235) m.set(x, ground + 1, z, P.dandelion);
      else if (g < 0.245) m.set(x, ground + 1, z, P.poppy);
      else if (g < 0.25) m.set(x, ground + 1, z, P.oxeyeDaisy);
      else if (g < 0.254) m.set(x, ground + 1, z, P.cornflower);
    }
  }

  // -- serialize -----------------------------------------------------------------
  const chunks: MeadowChunk[] = [];
  for (let cz = MEADOW.minCz; cz <= MEADOW.maxCz; cz++) {
    for (let cx = MEADOW.minCx; cx <= MEADOW.maxCx; cx++) {
      const chunk: MeadowChunk = { cx, cz, subChunks: [], heights: new Int16Array(256) };
      for (let subY = MIN_Y >> 4; subY <= MAX_Y >> 4; subY++) {
        const local = new Uint16Array(4096);
        const palette: BlockState[] = [AIR];
        const remap = new Map<number, number>([[0, 0]]);
        let solid = false;
        for (let lx = 0; lx < 16; lx++) {
          for (let lz = 0; lz < 16; lz++) {
            for (let ly = 0; ly < 16; ly++) {
              const id = m.ids[((subY * 16 + ly - MIN_Y) * m.sz + (cz * 16 + lz - m.z0)) * m.sx + (cx * 16 + lx - m.x0)]!;
              if (id === 0) continue;
              solid = true;
              let r = remap.get(id);
              if (r === undefined) {
                r = palette.length;
                palette.push(m.palette[id]!);
                remap.set(id, r);
              }
              local[(lx << 8) | (lz << 4) | ly] = r;
            }
          }
        }
        if (!solid) continue;
        chunk.subChunks.push({ subY, value: serializeSubChunk(local, palette, { version: 9, subChunkIndex: subY }) });
      }
      for (let lz = 0; lz < 16; lz++) {
        for (let lx = 0; lx < 16; lx++) {
          const x = cx * 16 + lx;
          const z = cz * 16 + lz;
          let y = MAX_Y;
          while (y > MIN_Y && m.isAir(x, y, z)) y--;
          chunk.heights[lx + lz * 16] = y;
        }
      }
      chunks.push(chunk);
    }
  }

  return { chunks, trees, ores, get: (x, y, z) => m.get(x, y, z) };
}

function stairsFacing(name: string, facing: 0 | 1 | 2 | 3): BlockState {
  return { name, states: { upside_down_bit: false, weirdo_direction: facing } };
}
