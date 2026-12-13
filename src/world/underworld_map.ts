/**
 * The Underworld Map: a real, locked Bedrock map item painted at build time.
 *
 * Bedrock stores a map as `map_<id>` in the world's LevelDB: 128x128 pixels of
 * raw RGBA plus where in the world it is centred and at what scale. A map the
 * game made fills itself in as you walk; this one is written fully painted and
 * `mapLocked`, so it never redraws, but the game still draws the holder's
 * arrow on it. It shows the whole realm at 1:8 (scale 3, 1024 blocks across,
 * centred on 0,0): the land, the roads, the spawn meadow and the bridge, and a
 * numbered tag for every checkpoint (numbers match checkpoints.ts and the
 * checkpoint list the map opens in game).
 *
 * The item that points at it sits in the map vault chest (checkpoints.ts);
 * the checkpoints pack copies it into each player's inventory.
 */
import { ByteWriter, TAG } from "../bedrock/nbt-le.ts";
import type { PlacedCheckpoint } from "./checkpoints.ts";
import { colorAt } from "./decorate.ts";
import { ROADS } from "./layout.ts";
import { GATE_ROUTE_X, MEADOW, SPAWN_PLAZA } from "./overworld_gate.ts";
import type { World } from "./world.ts";

/**
 * Item id of the map (the number in its `map_<id>` key). Any id the game won't
 * pick, and long enough that the key can't be the length of a chunk key
 * (9, 10, 13 or 14 bytes), which tools that scan every key go by.
 */
export const UNDERWORLD_MAP_UUID = 4242420001001n;
/** The map item's name; the checkpoints script recognises it by this. */
export const UNDERWORLD_MAP_NAME = "Underworld Map";

export const MAP_SIZE = 128;
export const MAP_SCALE = 3;
const BLOCKS_PER_PX = 1 << MAP_SCALE;
export const MAP_CENTER = { x: 0, z: 0 } as const;
const ORIGIN_X = MAP_CENTER.x - (MAP_SIZE / 2) * BLOCKS_PER_PX;
const ORIGIN_Z = MAP_CENTER.z - (MAP_SIZE / 2) * BLOCKS_PER_PX;

type RGB = [number, number, number];

/** Map pixel for a block position (may fall outside 0..127). */
export function mapPixel(x: number, z: number): { px: number; py: number } {
  return { px: Math.floor((x - ORIGIN_X) / BLOCKS_PER_PX), py: Math.floor((z - ORIGIN_Z) / BLOCKS_PER_PX) };
}

const FONT: Record<string, string[]> = {
  "0": ["111", "101", "101", "101", "111"],
  "1": ["010", "110", "010", "010", "111"],
  "2": ["111", "001", "111", "100", "111"],
  "3": ["111", "001", "011", "001", "111"],
  "4": ["101", "101", "111", "001", "001"],
  "5": ["111", "100", "111", "001", "111"],
  "6": ["111", "100", "111", "101", "111"],
  "7": ["111", "001", "010", "010", "010"],
  "8": ["111", "101", "111", "101", "111"],
  "9": ["111", "101", "111", "001", "111"],
  P: ["110", "101", "110", "100", "100"],
};

/** Small deterministic hash for the star dust in the void. */
function hash(x: number, y: number): number {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Paints the map. Returns 128*128*4 RGBA bytes, row by row from the north-west. */
export function paintUnderworldMap(world: World, checkpoints: readonly PlacedCheckpoint[]): Buffer {
  const N = MAP_SIZE;
  const S = BLOCKS_PER_PX;
  const col = new Float32Array(N * N * 3);
  const height = new Float32Array(N * N);
  const land = new Uint8Array(N * N);

  // Average each 8x8 block cell.
  for (let py = 0; py < N; py++) {
    for (let px = 0; px < N; px++) {
      let n = 0;
      let r = 0;
      let g = 0;
      let b = 0;
      let h = 0;
      for (let dz = 0; dz < S; dz++) {
        for (let dx = 0; dx < S; dx++) {
          const x = ORIGIN_X + px * S + dx;
          const z = ORIGIN_Z + py * S + dz;
          if (!world.inRealm(x, z) || !world.isLand(x, z)) continue;
          const c = colorAt(world, x, z);
          r += c[0];
          g += c[1];
          b += c[2];
          h += world.surfaceAt(x, z);
          n++;
        }
      }
      const i = py * N + px;
      if (n > S * S * 0.35) {
        land[i] = 1;
        col[i * 3] = r / n;
        col[i * 3 + 1] = g / n;
        col[i * 3 + 2] = b / n;
        height[i] = h / n;
      }
    }
  }

  const img = new Float32Array(N * N * 3);
  const put = (px: number, py: number, c: RGB) => {
    if (px < 0 || py < 0 || px >= N || py >= N) return;
    const i = (py * N + px) * 3;
    img[i] = c[0];
    img[i + 1] = c[1];
    img[i + 2] = c[2];
  };
  const isLand = (px: number, py: number) => px >= 0 && py >= 0 && px < N && py < N && land[py * N + px] === 1;

  const base: RGB = [92, 90, 104];
  for (let py = 0; py < N; py++) {
    for (let px = 0; px < N; px++) {
      const i = py * N + px;
      if (!land[i]) {
        put(px, py, hash(px, py) < 0.012 ? [70, 66, 96] : [14, 12, 24]);
        continue;
      }
      const c: RGB = [col[i * 3]!, col[i * 3 + 1]!, col[i * 3 + 2]!];
      const mean = (c[0] + c[1] + c[2]) / 3;
      const hereH = height[i]!;
      const east = px + 1 < N && land[i + 1] ? height[i + 1]! : hereH;
      const south = py + 1 < N && land[i + N] ? height[i + N]! : hereH;
      const slope = Math.max(-6, Math.min(6, hereH - east + (hereH - south)));
      const shade = 1 + slope * 0.04;
      const out = [0, 1, 2].map((k) => (base[k]! * 0.55 + c[k]! * 0.45 + (c[k]! - mean) * 1.2) * shade) as RGB;
      const coast = !(isLand(px - 1, py) && isLand(px + 1, py) && isLand(px, py - 1) && isLand(px, py + 1));
      put(px, py, coast ? (out.map((v, k) => v * 0.6 + [150, 120, 200][k]! * 0.4) as RGB) : out);
    }
  }

  // The Overworld meadow (built outside the realm grid) and the bridge path.
  const m0 = mapPixel(MEADOW.minCx * 16, MEADOW.minCz * 16);
  const m1 = mapPixel(MEADOW.maxCx * 16 + 15, MEADOW.maxCz * 16 + 15);
  for (let py = m0.py; py <= m1.py; py++) for (let px = m0.px; px <= m1.px; px++) put(px, py, [88, 150, 64]);
  const tan: RGB = [214, 178, 110];
  for (let z = 296; z <= SPAWN_PLAZA.z; z += 4) {
    const p = mapPixel(GATE_ROUTE_X, z);
    put(p.px, p.py, tan);
  }

  // Roads: tan, trails a shade darker, glass bridges dashed pale blue.
  for (const road of ROADS) {
    const pts = [road.from, ...(road.via ?? []), road.to];
    const c: RGB = road.style === "main" ? tan : road.style === "path" ? [176, 146, 96] : [150, 200, 220];
    for (let k = 0; k + 1 < pts.length; k++) {
      const a = pts[k]!;
      const b = pts[k + 1]!;
      const steps = Math.floor(Math.max(Math.abs(b.x - a.x), Math.abs(b.z - a.z)) / 2) + 1;
      for (let t = 0; t <= steps; t++) {
        if (road.style === "broken" && Math.floor(t / 3) % 2 === 1) continue;
        const p = mapPixel(a.x + ((b.x - a.x) * t) / steps, a.z + ((b.z - a.z) * t) / steps);
        put(p.px, p.py, c);
      }
    }
  }

  // Checkpoint tags: a filled box in the checkpoint's colour, its number in
  // white (dark on light colours), a 1px black drop shadow. Each tag tries a
  // few spots around its checkpoint and takes the first that overlaps nothing.
  const taken = new Uint8Array(N * N);
  for (const cp of checkpoints) {
    const at = mapPixel(cp.stand.x, cp.stand.z);
    const w = 4 * cp.label.length + 1;
    const h = 7;
    // Centred on the checkpoint if that's free, else the nearest free spot.
    const tries: Array<[number, number]> = [];
    for (let dy = -12; dy <= 12; dy++) for (let dx = -12; dx <= 12; dx++) tries.push([dx - (w >> 1), dy - (h >> 1)]);
    tries.sort((a, b) => Math.hypot(a[0] + (w >> 1), a[1] + (h >> 1)) - Math.hypot(b[0] + (w >> 1), b[1] + (h >> 1)));
    const clampX = (v: number) => Math.max(0, Math.min(N - w - 1, v));
    const clampY = (v: number) => Math.max(0, Math.min(N - h - 1, v));
    let spot: [number, number] | undefined;
    for (const [dx, dy] of tries) {
      const x0 = at.px + dx;
      const y0 = at.py + dy;
      if (x0 < 0 || y0 < 0 || x0 + w >= N || y0 + h >= N) continue;
      let free = true;
      for (let y = y0; y <= y0 + h && free; y++) for (let x = x0; x <= x0 + w; x++) if (taken[y * N + x]) free = false;
      if (free) {
        spot = [x0, y0];
        break;
      }
    }
    const [x0, y0] = spot ?? [clampX(at.px - (w >> 1)), clampY(at.py - (h >> 1))];
    for (let y = y0; y <= y0 + h; y++) for (let x = x0; x <= x0 + w; x++) taken[y * N + x] = 1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) put(x0 + 1 + x, y0 + 1 + y, [0, 0, 0]);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) put(x0 + x, y0 + y, cp.rgb);
    const ink: RGB = cp.rgb[0] + cp.rgb[1] + cp.rgb[2] < 450 ? [255, 255, 255] : [20, 20, 28];
    [...cp.label].forEach((ch, k) => {
      const glyph = FONT[ch];
      if (!glyph) throw new Error(`no map glyph for ${ch}`);
      glyph.forEach((row, ry) => {
        for (let rx = 0; rx < 3; rx++) if (row[rx] === "1") put(x0 + 1 + k * 4 + rx, y0 + 1 + ry, ink);
      });
    });
  }

  const rgba = Buffer.alloc(N * N * 4);
  for (let i = 0; i < N * N; i++) {
    for (let k = 0; k < 3; k++) rgba[i * 4 + k] = Math.max(0, Math.min(255, Math.round(img[i * 3 + k]!)));
    rgba[i * 4 + 3] = 255;
  }
  return rgba;
}

function header(w: ByteWriter, type: number, name: string): void {
  w.u8(type);
  w.str(name);
}

/** The `map_<id>` LevelDB key. */
export function mapKey(uuid: bigint = UNDERWORLD_MAP_UUID): Buffer {
  return Buffer.from(`map_${uuid}`, "latin1");
}

/**
 * The map record, field for field as BDS 1.26 saves one, but locked and fully
 * explored so the game neither redraws it nor treats it as blank.
 */
export function mapRecord(colors: Buffer, uuid: bigint = UNDERWORLD_MAP_UUID): Buffer {
  if (colors.length !== MAP_SIZE * MAP_SIZE * 4) throw new Error("map colours must be 128x128 RGBA");
  const w = new ByteWriter(colors.length + 512);
  header(w, TAG.Compound, "");
  header(w, TAG.ByteArray, "colors");
  w.i32le(colors.length);
  w.raw(colors);
  header(w, TAG.List, "decorations");
  w.u8(TAG.End);
  w.i32le(0);
  header(w, TAG.Byte, "dimension");
  w.i8(0);
  header(w, TAG.Byte, "fullyExplored");
  w.i8(1);
  header(w, TAG.Short, "height");
  w.i16le(MAP_SIZE);
  header(w, TAG.Long, "mapId");
  w.i64le(uuid);
  header(w, TAG.Byte, "mapLocked");
  w.i8(1);
  header(w, TAG.Long, "parentMapId");
  w.i64le(-1n);
  header(w, TAG.Byte, "scale");
  w.i8(MAP_SCALE);
  header(w, TAG.Byte, "unlimitedTracking");
  w.i8(0);
  header(w, TAG.Short, "width");
  w.i16le(MAP_SIZE);
  header(w, TAG.Int, "xCenter");
  w.i32le(MAP_CENTER.x);
  header(w, TAG.Int, "zCenter");
  w.i32le(MAP_CENTER.z);
  w.u8(TAG.End);
  return w.toBuffer();
}
