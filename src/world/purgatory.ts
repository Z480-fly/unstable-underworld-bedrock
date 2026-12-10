/**
 * Purgatory: the region transplanted from the user's `Purgatory Simulator`
 * world, so the world becomes OVERWORLD -> UNDERWORLD -> PURGATORY as one
 * continuous physical place rather than a separate dimension.
 *
 * Nothing here reconstructs terrain - it reads the source world's own subchunk
 * payloads (vendored under `assets/purgatory`, see its README) and re-emits
 * them into this project's LevelDB at an offset, so Purgatory keeps the exact
 * blocks the user built. The Underworld generator itself is untouched.
 *
 * Coordinates
 * -----------
 * The source build covers chunks `cx 0..33`, `cz -3..34` and world `y 26..273`.
 * It is placed west of the Underworld realm (whose west edge is `x = -352`):
 *
 *   worldX = localX - 896     -> local blocks -896..-353, immediately west of
 *                                 the realm edge
 *   worldZ = localZ - 256     -> centred on the Underworld (world z -304..303)
 *   worldY = localY + 16      -> its floor (~y 26) lands at y ~42, a step down
 *                                 from the Underworld's west coast (~y 44),
 *                                 which the connecting plateau in
 *                                 `purgatory_approach.ts` bridges
 *
 * All three offsets are multiples of 16, so every source subchunk maps onto
 * exactly one destination subchunk and the blocks never need re-packing - only
 * the palette is filtered through `stabilize` so no gravity block can fall out
 * of the imported terrain.
 *
 * Lighting
 * --------
 * The source build is a tower: a probe of its columns shows the same storey
 * repeating every 35 blocks - a deepslate-tile floor, an 11-block air gap, a
 * tuff course, another floor - seven storeys up to y=270, with no light
 * anywhere in it. Transplanted verbatim that is a 230-block black shaft, and
 * "inside the prison" is a place you cannot see in.
 *
 * So the transplant is no longer quite verbatim. `planLighting` finds enclosed
 * air volumes with no light source in them and hangs a lamp from the ceiling of
 * each, on a fixed grid. It is deliberately narrow:
 *
 * - only *enclosed* air is touched, so nothing outdoors changes and no
 *   landscape silhouette moves;
 * - a room that already has a light in it is left completely alone, so any
 *   lighting in the source build is the author's and stays the author's;
 * - it runs on the source's own coordinates before the offset, and it writes
 *   nothing outside the region the transplant already owns. Nothing else in
 *   the Underworld is in scope.
 *
 * The office beacon
 * -----------------
 * Purgatory is seven identical storeys of a tower with no exterior at all, so
 * "put a beacon on the office so I can find it" cannot be answered the way it is
 * answered everywhere else in the Underworld - there is no sky to hang a mast in
 * until you are already on the top floor, and the whole point is to find the
 * *room*. So this one is built inside the transplant, in source coordinates,
 * and it does two things: a banded glass mast standing in the middle of the
 * office rotunda from its floor up, and a continuation of it up through the
 * storeys above and out into the open air on the roof - which is the top of the
 * island at y282, and the only thing on Purgatory you can see from the
 * Underworld.
 *
 * The screenshot the request came from reads `Position: -623, 270, 23`, which
 * is source-local (273, 254, 279) - four blocks off the rotunda's centre, which
 * is (274, 283). The mast goes in the centre.
 */

import { join } from "node:path";
import nbt from "prismarine-nbt";
import { readLevelDbDirectory } from "../bedrock/leveldb-reader.ts";
import { decodeSubChunk, type PaletteEntry } from "../bedrock/subchunk-reader.ts";
import { serializeSubChunk } from "../bedrock/subchunk.ts";
import { P, stabilize, type BlockState } from "./blocks.ts";
import { BEACON_TIERS } from "./beacons.ts";
import { hash2 } from "./noise.ts";
import { planEscapeWing, type OverlayBlock } from "./purgatory_escape.ts";

export const PURGATORY = {
  /** Vendored source tables, relative to the project root. */
  sourceDir: join("assets", "purgatory", "db"),
  /** Block-space translation applied to every source block. */
  offsetX: -896,
  offsetZ: -256,
  offsetY: 16,
} as const;

const CHUNK = 16;
/** Subchunk content tag in a chunk key. */
const SUBCHUNK_TAG = 0x2f;
/** Block-entity tag in a chunk key (beds, chests, signs, ...). */
const BLOCK_ENTITY_TAG = 0x31;

/**
 * Block entities that are *not* carried over. The source world's command
 * blocks and structure blocks drove its own mechanics in its own coordinates,
 * so copied verbatim they would teleport players to the wrong places or load
 * structures over the Underworld; moving-block entities are pistons caught
 * mid-push. Everything else (bed colours, chest contents, sign text, item
 * frames, pots, lecterns, ...) is the build's own furnishing and comes along.
 */
const SKIPPED_BLOCK_ENTITIES = new Set(["CommandBlock", "StructureBlock", "MovingBlock", "PistonArm"]);

/**
 * How the Purgatory's own storeys are lit.
 *
 * `spacing` is in blocks between lamps, so a storey gets one lamp per
 * `spacing * spacing` of floor. Glowstone reaches 15, so 8 leaves no dark
 * patch in the middle of a room and does not turn the tower into a chandelier.
 */
export const PURGATORY_LIGHTING = {
  /** One lamp per this many blocks along X and Z. */
  spacing: 8,
  /** A room shorter than this is a doorway or a crawlspace, not a room. */
  minRoomHeight: 4,
  /** Chance a given lamp is a sea lantern rather than glowstone. */
  lanternChance: 0.25,
} as const;

/** Block names that count as "this room is already lit". */
const SOURCE_LIGHTS = [

  "glowstone",
  "sea_lantern",
  "shroomlight",
  "beacon",
  "lantern",
  "torch",
  "soul_torch",
  "soul_lantern",
  "redstone_torch",
  "fire",
  "campfire",
  "magma",
  "end_rod",
  "chorus_flower",
  "chorus_plant",
  "jack_o_lantern",
  "sea_pickle",
  "glow_lichen",
];

const isSourceLight = (name: string): boolean => SOURCE_LIGHTS.some((l) => name.includes(l));

/**
 * The office beacon, in *source* coordinates.
 *
 * `baseY` is the office floor (the polished tuff the rotunda is laid on) and
 * `topY` is the roof of the tower, which is the highest block anywhere in the
 * source. A mast that stops at the office ceiling would be invisible from
 * outside; one that goes to 282 is the only thing on Purgatory with a
 * silhouette.
 */
export const PURGATORY_OFFICE_BEACON = {
  x: 274,
  z: 283,
  baseY: 251,
  topY: 282,
  /** Purgatory's own colour, so it reads as part of the build and not as an import. */
  main: P.greenGlass,
  accent: P.limeGlass,
  /** How many courses of glass between two dark netherite bands. */
  band: 7,
} as const;

/** One column's occupancy, as a bit per Y (0..255). */
export interface ColumnMask {
  solid: Uint32Array;
  lit: Uint32Array;
}

const MASK_WORDS = 8;
const maskWord = (y: number): number => (y >>> 5) as number;
const maskBit = (y: number): number => 1 << (y % 32);
const isSolidAt = (mask: Uint32Array, y: number): boolean => (mask[maskWord(y)]! & maskBit(y)) !== 0;
const isLitAt = (mask: Uint32Array, y: number): boolean => (mask[maskWord(y)]! & maskBit(y)) !== 0;

/**
 * A lamp position in *source* coordinates, packed so the transplant can look
 * it up per subchunk without allocating a string per block.
 */
export type LightingPlan = Map<number, BlockState>;

/** Column key. Z is the low 12 bits (biased), X above it. */
const columnKey = (x: number, z: number): number => (x + 1024) * 4096 + (z + 1024);

/**
 * Block key. Y is the low 8 bits, Z the next 12, X above that.
 *
 * The bias matters: the source's own coordinates are negative in the low
 * chunks, and an unbiased Z term overflows into X and silently aliases one
 * column's room onto another's.
 */
const blockKey = (x: number, y: number, z: number): number =>
  (x + 1024) * 1048576 + (z + 1024) * 256 + y;

/**
 * The office beacon's blocks, keyed exactly like the lamp plan.
 *
 * Split out from the transplant loop so it can be asserted directly, and
 * written as a pure function of the beacon's constants: a mast that is
 * accidentally the wrong colour, or that stops four blocks short of the roof,
 * still produces a column of *something* and would pass a "is there glass here"
 * check.
 *
 * The crown is the same real beacon *pyramid* and *lit* beacon block the
 * Underworld masts use, because a beacon that is switched off is not the thing
 * that was asked for. The tiers are imported rather than re-declared so the two
 * cannot drift apart: a 3x3 collar here and a 5x5 there would mean one of the
 * two masts silently never fires, and only one of them would look wrong.
 *
 * The pyramid is the whole trick. A beacon's power is recomputed by the game
 * from the blocks below it on every chunk load, and level 1 needs a complete
 * **5x5** of base material - a 3x3 collar scores zero no matter what
 * `power_level` says in the file. So the courses under the beacon are drawn
 * from `BEACON_TIERS`, and the shaft stops short of them rather than running up
 * through the middle of the base and putting a pane of glass in the one layer
 * that has to be solid. The course above the beacon is left empty, because a
 * beam with a block on top of it is a beam one block long.
 */
export function planOfficeBeacon(into: LightingPlan): LightingPlan {
  const { x, z, baseY, topY, main, accent, band } = PURGATORY_OFFICE_BEACON;
  const shaftTop = topY - BEACON_TIERS.length;
  for (let y = baseY; y <= shaftTop; y++) {
    const course = y - baseY;
    let block: BlockState;
    if (course % band === 0) block = P.netheriteBlock;
    else if (course % band === 3) block = accent;
    else block = main;
    into.set(blockKey(x, y, z), block);
  }
  // The pyramid, tier by tier. The two load-bearing tiers are solid squares of
  // base material; the two courses below them carry the mast's colour and the
  // game never looks at them, so the accent is kept strictly off the base.
  for (const [i, half] of BEACON_TIERS.entries()) {
    const y = topY - i;
    for (let dx = -half; dx <= half; dx++) {
      for (let dz = -half; dz <= half; dz++) {
        const decorative = i >= 3;
        const edge = Math.max(Math.abs(dx), Math.abs(dz)) === half;
        into.set(
          blockKey(x + dx, y, z + dz),
          decorative && edge ? accent : i === 1 ? P.ironBlock : P.netheriteBlock,
        );
      }
    }
  }
  // The beacon's own course, ringed by sea lanterns on the corners and accent
  // panes on the edge midpoints. `middle` is never painted over: that cell is
  // the beacon, and a hat on top of it is how a mast stops working.
  for (let dx = -1; dx <= 1; dx++) {
    for (let dz = -1; dz <= 1; dz++) {
      const middle = dx === 0 && dz === 0;
      const corner = Math.abs(dx) + Math.abs(dz) === 2;
      into.set(
        blockKey(x + dx, topY, z + dz),
        middle ? P.litBeacon : corner ? P.seaLantern : accent,
      );
    }
  }
  // The beam's colour: stained glass stacked ON the beacon (glass beside it does
  // nothing). Purgatory's own green under its lime: a mix no other beacon uses.
  into.set(blockKey(x, topY + 1, z), main);
  into.set(blockKey(x, topY + 2, z), accent);
  return into;
}

/**
 * Work out where a single column needs a lamp.
 *
 * Split out from the scan so it can be tested against synthetic columns: the
 * real pass is a 300,000-column walk of somebody else's world, and the logic
 * that decides "this is a room, it is dark, it needs a lamp" is three
 * conditions that are much cheaper to pin down directly.
 *
 * A room is an air run with solid below it and solid above it. Anything else -
 * a doorway, a ledge, an overhang, the sky - is not a room and is left alone.
 * A room with a light in it is left alone too, so authored lighting survives.
 */
export function planColumn(
  x: number,
  z: number,
  mask: ColumnMask,
  into: LightingPlan,
  opts: { spacing?: number; minRoomHeight?: number; lanternChance?: number; seed?: number } = {},
): void {
  const spacing = opts.spacing ?? PURGATORY_LIGHTING.spacing;
  const minHeight = opts.minRoomHeight ?? PURGATORY_LIGHTING.minRoomHeight;
  const lanternChance = opts.lanternChance ?? PURGATORY_LIGHTING.lanternChance;
  const seed = opts.seed ?? 0x9a71;

  // one lamp per spacing x spacing patch, snapped to a global grid so the
  // lamps in neighbouring columns line up instead of forming a diagonal weave
  if (((x % spacing) + spacing) % spacing !== 0) return;
  if (((z % spacing) + spacing) % spacing !== 0) return;

  let airStart = -1;
  for (let y = 1; y <= 255; y++) {
    if (isSolidAt(mask.solid, y)) {
      if (airStart >= 0) {
        const ceiling = y - 1; // last air block in the run
        const height = ceiling - airStart + 1;
        const enclosed = isSolidAt(mask.solid, airStart - 1);
        if (enclosed && height >= minHeight) {
          let alreadyLit = false;
          for (let i = airStart; i <= ceiling; i++) {
            if (isLitAt(mask.lit, i)) {
              alreadyLit = true;
              break;
            }
          }
          if (!alreadyLit) {
            const lampY = ceiling; // hung flat against the ceiling
            into.set(
              blockKey(x, lampY, z),
              hash2(x, z, seed) < lanternChance ? P.seaLantern : P.glowstone,
            );
          }
        }
      }
      airStart = -1;
    } else if (airStart < 0) {
      airStart = y;
    }
  }
}

export interface PurgatorySubChunk {
  subY: number;
  value: Buffer;
}

export interface PurgatoryChunk {
  cx: number;
  cz: number;
  subChunks: PurgatorySubChunk[];
  /** 256 surface heights (index `x + z*16`), world Y; 0 where the chunk is empty. */
  heights: Int16Array;
}

export interface PurgatoryBlockEntities {
  cx: number;
  cz: number;
  /** Concatenated little-endian NBT compounds, already moved to world coordinates. */
  value: Buffer;
  count: number;
}

export interface PurgatoryRegion {
  chunks: PurgatoryChunk[];
  /** The source's block entities per destination chunk, moved by the transplant offset. */
  blockEntities: PurgatoryBlockEntities[];
  minCx: number;
  maxCx: number;
  minCz: number;
  maxCz: number;
  /** Total solid subchunks emitted, for the build log. */
  subChunkCount: number;
  /** Lamps hung in unlit enclosed rooms, for the build log. */
  lampsPlaced: number;
  /** Courses of glass in the office beacon, for the build log. */
  beaconCourses: number;
  /** Blocks of the escape wing written, for the build log. */
  escapePlaced: number;
}

/** Translate one block's palette entry, dropping any gravity block. */
function transplantBlock(entry: PaletteEntry): BlockState {
  // The source's own block-state version travels with the block. Without it
  // the writer stamps this project's older default, and the game then
  // "upgrades" states that are already new - the doors were the visible case.
  const block: BlockState = { name: entry.name, states: entry.states, version: entry.version };
  return stabilize(block);
}

/** True for a 10-byte Overworld subchunk key inside the source's own box. */
function readSubChunkKey(key: Buffer): { cx: number; cz: number; subY: number } | null {
  if (key.length !== 10 || key[8] !== SUBCHUNK_TAG) return null;
  const cx = key.readInt32LE(0);
  const cz = key.readInt32LE(4);
  const subY = key.readInt8(9);
  // Reject the handful of 10-byte named keys whose 9th byte happens to be
  // 0x2f ('/'); a real build never leaves this box.
  if (Math.abs(cx) > 4096 || Math.abs(cz) > 4096 || subY < -8 || subY > 24) return null;
  return { cx, cz, subY };
}

/**
 * Walk the source once, building a bit per Y per column, and plan the lamps.
 *
 * This is a separate pass over the raw tables rather than something folded
 * into the transplant loop, because the transplant loop cannot know whether a
 * column's air run is enclosed until it has seen the whole column - and it
 * would have to keep every decoded subchunk alive to find out, which for a
 * 300,000-column world is hundreds of megabytes of index arrays. Two passes
 * over buffers that are already in memory costs seconds and nothing else.
 */
export function planPurgatoryLighting(db: Map<string, Buffer>): LightingPlan {
  const plan: LightingPlan = new Map();
  const masks = new Map<number, ColumnMask>();

  for (const [hex, value] of db) {
    const where = readSubChunkKey(Buffer.from(hex, "hex"));
    if (!where) continue;
    const layer = decodeSubChunk(value).layers[0];
    if (!layer || layer.palette.length === 0) continue;
    const baseY = where.subY * CHUNK;
    for (let i = 0; i < 4096; i++) {
      const name = layer.palette[layer.ids[i]!]!.name;
      if (name === "minecraft:air") continue;
      const x = where.cx * CHUNK + ((i >> 8) & 15);
      const z = where.cz * CHUNK + ((i >> 4) & 15);
      const y = baseY + (i & 15);
      if (y < 0 || y > 255) continue;
      const key = columnKey(x, z);
      let mask = masks.get(key);
      if (!mask) {
        mask = { solid: new Uint32Array(MASK_WORDS), lit: new Uint32Array(MASK_WORDS) };
        masks.set(key, mask);
      }
      mask.solid[maskWord(y)]! |= maskBit(y);
      if (isSourceLight(name)) mask.lit[maskWord(y)]! |= maskBit(y);
    }
  }

  for (const [key, mask] of masks) {
    const x = Math.floor(key / 4096) - 1024;
    const z = (key % 4096) - 1024;
    planColumn(x, z, mask, plan);
  }

  return plan;
}

/**
 * Read the whole Purgatory region from disk. Every returned subchunk is ready
 * to hand straight to `BedrockWorldDb.putSubChunk` for its `cx, cz, subY`.
 */
export function loadPurgatoryRegion(projectRoot = process.cwd()): PurgatoryRegion {
  const db = readLevelDbDirectory(join(projectRoot, PURGATORY.sourceDir));

  const lighting = planPurgatoryLighting(db);
  const beacons = planOfficeBeacon(new Map());
  const beaconCourses = beacons.size;

  const byChunk = new Map<string, PurgatoryChunk>();
  let subChunkCount = 0;
  let lampsPlaced = 0;
  let beaconsPlaced = 0;
  let minCx = Infinity, maxCx = -Infinity, minCz = Infinity, maxCz = -Infinity;

  const dxChunks = PURGATORY.offsetX / CHUNK; // -56
  const dzChunks = PURGATORY.offsetZ / CHUNK; // -16
  const dyChunks = PURGATORY.offsetY / CHUNK; // +1

  // The escape wing (purgatory_escape.ts), grouped by the source subchunk
  // that owns each block. Some of it sits in subchunks the source never
  // saved (all air), so those are made up empty after the main pass.
  const escape = planEscapeWing();
  const escapeBySub = new Map<string, Array<[number, OverlayBlock]>>();
  for (const [key, entry] of escape) {
    const y = key % 256;
    const rest = Math.floor(key / 256);
    const z = (rest % 4096) - 1024;
    const x = Math.floor(rest / 4096) - 1024;
    const subKey = `${Math.floor(x / CHUNK)},${Math.floor(z / CHUNK)},${Math.floor(y / CHUNK)}`;
    let list = escapeBySub.get(subKey);
    if (!list) escapeBySub.set(subKey, (list = []));
    list.push([key, entry]);
  }
  const replaced = new Set<number>();
  let escapePlaced = 0;

  const sources: Array<{ cx: number; cz: number; subY: number; value: Buffer | null }> = [];
  for (const [hex, value] of db) {
    // Overworld subchunk key: x i32, z i32, 0x2f tag, subchunk index. The
    // dimension-tagged (13/14 byte) nether/end subchunks are ignored on
    // purpose - only the source Overworld is transplanted.
    const where = readSubChunkKey(Buffer.from(hex, "hex"));
    if (!where) continue;
    sources.push({ ...where, value });
  }
  const present = new Set(sources.map((s) => `${s.cx},${s.cz},${s.subY}`));
  for (const subKey of escapeBySub.keys()) {
    if (present.has(subKey)) continue;
    const [scx, scz, ssy] = subKey.split(",").map(Number) as [number, number, number];
    sources.push({ cx: scx, cz: scz, subY: ssy, value: null });
  }

  for (const where of sources) {
    const localCx = where.cx;
    const localCz = where.cz;
    const localSubY = where.subY;

    const cx = localCx + dxChunks;
    const cz = localCz + dzChunks;
    const subY = localSubY + dyChunks;

    const layer = where.value
      ? decodeSubChunk(where.value).layers[0]
      : { palette: [{ name: "minecraft:air", states: {} }], ids: new Uint16Array(4096) };
    if (!layer || layer.palette.length === 0) continue;

    const palette: BlockState[] = layer.palette.map(transplantBlock);
    const ids = layer.ids;
    const paletteIndexOf = (block: BlockState): number => {
      const want = JSON.stringify(block.states ?? {});
      let i = palette.findIndex((b) => b.name === block.name && b.version === block.version && JSON.stringify(b.states ?? {}) === want);
      if (i < 0) {
        palette.push(block);
        i = palette.length - 1;
      }
      return i;
    };

    // The escape wing goes in first, and the lamps and beacon below never
    // land on top of it (they only fill air the wing has not claimed).
    for (const [key, { block, force }] of escapeBySub.get(`${localCx},${localCz},${localSubY}`) ?? []) {
      const y = key % 256;
      const rest = Math.floor(key / 256);
      const z = (rest % 4096) - 1024;
      const x = Math.floor(rest / 4096) - 1024;
      const index = ((x - localCx * CHUNK) << 8) | ((z - localCz * CHUNK) << 4) | (y - localSubY * CHUNK);
      if (!force) {
        const current = palette[ids[index]!]!.name;
        if (current !== "minecraft:air" && !current.includes("lava")) continue;
      }
      ids[index] = paletteIndexOf(block);
      replaced.add(key);
      escapePlaced++;
    }

    // Hang the planned lamps. They are placed in source coordinates and this
    // subchunk is the one that owns them, so no cross-subchunk bookkeeping is
    // needed: a lamp is always inside the same subchunk as the room it lights.
    const baseY = localSubY * CHUNK;
    for (let lz = 0; lz < CHUNK; lz++) {
      for (let lx = 0; lx < CHUNK; lx++) {
        const x = localCx * CHUNK + lx;
        const z = localCz * CHUNK + lz;
        for (let y = 0; y < CHUNK; y++) {
          const index = (lx << 8) | (lz << 4) | y;
          // The beacon is the one thing that is allowed to *replace* a block:
          // it has to punch up through the storey floors above the office, and
          // a rule that only filled air would stop it dead at the ceiling.
          const beacon = beacons.get(blockKey(x, baseY + y, z));
          const lamp = beacon ?? lighting.get(blockKey(x, baseY + y, z));
          if (!lamp) continue;
          if (replaced.has(blockKey(x, baseY + y, z))) continue;
          if (!beacon && palette[ids[index]!]!.name !== "minecraft:air") continue;
          let paletteIndex = palette.findIndex((b) => b.name === lamp.name);
          if (paletteIndex < 0) {
            palette.push(lamp);
            paletteIndex = palette.length - 1;
          }
          ids[index] = paletteIndex;
          if (beacon) beaconsPlaced++;
          else lampsPlaced++;
        }
      }
    }

    const payload = serializeSubChunk(ids, palette, { version: 9, subChunkIndex: subY });

    minCx = Math.min(minCx, cx); maxCx = Math.max(maxCx, cx);
    minCz = Math.min(minCz, cz); maxCz = Math.max(maxCz, cz);
    let chunk = byChunk.get(`${cx},${cz}`);
    if (!chunk) {
      chunk = { cx, cz, subChunks: [], heights: new Int16Array(256) };
      byChunk.set(`${cx},${cz}`, chunk);
    }
    chunk.subChunks.push({ subY, value: payload });
    subChunkCount++;

    // Surface heightmap: highest solid block per column, in world Y. The
    // lamps are read here too, so a storey that is otherwise open air still
    // reports the right height to the client.
    const worldBaseY = subY * CHUNK;
    for (let i = 0; i < 4096; i++) {
      if (palette[ids[i]!]!.name === "minecraft:air") continue;
      const column = ((i >> 8) & 15) + (((i >> 4) & 15) << 4);
      const worldY = worldBaseY + (i & 15);
      if (worldY > chunk.heights[column]!) chunk.heights[column] = worldY;
    }
  }

  const chunks = [...byChunk.values()].sort((a, b) => a.cz - b.cz || a.cx - b.cx);
  if (beaconsPlaced !== beaconCourses) {
    throw new Error(
      `purgatory office beacon: planned ${beaconCourses} courses but only ${beaconsPlaced} landed in a subchunk`,
    );
  }
  const blockEntities = transplantBlockEntities(db, replaced);
  return { chunks, blockEntities, minCx, maxCx, minCz, maxCz, subChunkCount, lampsPlaced, beaconCourses, escapePlaced };
}

/**
 * Re-read every block-entity record in the source, move its x/y/z by the
 * transplant offset and re-encode it under the destination chunk's key.
 *
 * Without this the beds have no colour record and the chests, signs and pots
 * import empty; Bedrock does not rebuild them from the block alone. A record
 * whose block was overwritten by something this project put there (the
 * beacon, the escape wing) is dropped, because a chest record on top of a
 * wall is just junk the game logs about.
 */
export function transplantBlockEntities(
  db: Map<string, Buffer>,
  replaced: ReadonlySet<number> = new Set(),
): PurgatoryBlockEntities[] {
  const out: PurgatoryBlockEntities[] = [];
  const { offsetX, offsetY, offsetZ } = PURGATORY;
  for (const [hex, value] of db) {
    const key = Buffer.from(hex, "hex");
    if (key.length !== 9 || key[8] !== BLOCK_ENTITY_TAG) continue;
    const cx = key.readInt32LE(0);
    const cz = key.readInt32LE(4);
    if (Math.abs(cx) > 4096 || Math.abs(cz) > 4096) continue;
    const kept: Buffer[] = [];
    let offset = 0;
    while (offset < value.length) {
      const { data: parsed, metadata } = nbt.protos.little.parsePacketBuffer("nbt", value, offset) as unknown as {
        data: nbt.NBT;
        metadata: { size: number };
      };
      offset += metadata.size;
      const fields = parsed.value as Record<string, { type: string; value: unknown }>;
      const id = String(fields.id?.value ?? "");
      if (SKIPPED_BLOCK_ENTITIES.has(id)) continue;
      const x = Number(fields.x?.value), y = Number(fields.y?.value), z = Number(fields.z?.value);
      if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
      if (replaced.has(blockKey(x, y, z))) continue;
      fields.x = { type: "int", value: x + offsetX };
      fields.y = { type: "int", value: y + offsetY };
      fields.z = { type: "int", value: z + offsetZ };
      kept.push(nbt.writeUncompressed(parsed, "little"));
    }
    if (kept.length === 0) continue;
    out.push({ cx: cx + offsetX / CHUNK, cz: cz + offsetZ / CHUNK, value: Buffer.concat(kept), count: kept.length });
  }
  return out;
}
