/**
 * Checkpoints: numbered stops at the landmarks so new players don't get lost.
 *
 * Every landmark gets a small shrine beside the gate its footpath reaches: a
 * 3x3 pad of polished blackstone bricks with a lodestone in the middle, a soul
 * lantern on it and lantern posts on the corners, so it glows blue from far off.
 * Standing on a shrine marks that checkpoint as found (the `checkpoints`
 * world pack does that), and found checkpoints can be travelled to from the
 * Underworld Map.
 *
 * The numbers here are the numbers painted on the map (see underworld_map.ts),
 * so the list order is the map's legend. They run roughly in the order a new
 * player meets them: spawn, over the bridge, the middle of the realm, then out.
 *
 * Two checkpoints have no shrine: the spawn plaza (always found) and the
 * Purgatory gate (found when you escape, or when you walk up to it).
 */
import { CONFIG, gridIndex } from "./config.ts";
import { LANDMARKS, type LandmarkId } from "./layout.ts";
import { OVERWORLD_SPAWN } from "./overworld_gate.ts";
import { AIR, bs, P } from "./blocks.ts";
import type { PathReport } from "./roads.ts";
import type { World } from "./world.ts";
import { UNDERWORLD_MAP_NAME } from "./underworld_map.ts";

export interface CheckpointDef {
  /** Label painted on the map: "1".."23", or "P". */
  label: string;
  id: string;
  name: string;
  /** Map marker colour. */
  rgb: [number, number, number];
  /** Landmark the shrine stands at; absent for the two fixed checkpoints. */
  landmark?: LandmarkId;
  /** Build the shrine near here instead of near the landmark's footpath gate. */
  near?: { x: number; z: number };
}

export const CHECKPOINT_DEFS: readonly CheckpointDef[] = [
  { label: "1", id: "spawn", name: "Overworld Gate (spawn)", rgb: [120, 220, 90] },
  { label: "2", id: "breach", name: "The Breach", rgb: [230, 70, 60], landmark: "breach" },
  { label: "3", id: "ruinedCastle", name: "The Ruined Castle", rgb: [240, 150, 50], landmark: "ruinedCastle" },
  { label: "4", id: "center", name: "The Center (gold block)", rgb: [250, 215, 60], landmark: "center" },
  { label: "5", id: "frostPocket", name: "The Frost Pocket", rgb: [160, 210, 245], landmark: "frostPocket" },
  { label: "6", id: "ashenReaches", name: "The Ashen Reaches", rgb: [255, 110, 40], landmark: "ashenReaches" },
  { label: "7", id: "fields", name: "The Fields & Brewing Tower", rgb: [240, 230, 110], landmark: "fields" },
  { label: "8", id: "ruins", name: "The Ruins", rgb: [200, 200, 205], landmark: "ruins" },
  { label: "9", id: "graveyard", name: "The Graveyard", rgb: [140, 140, 150], landmark: "graveyard" },
  { label: "10", id: "mazeValley", name: "Maze Valley", rgb: [170, 90, 220], landmark: "mazeValley" },
  { label: "11", id: "village", name: "The Abandoned Village", rgb: [170, 120, 80], landmark: "village" },
  { label: "12", id: "dungeonChain", name: "The Void Castles", rgb: [230, 100, 220], landmark: "dungeonChain",
    // The footpath gate is on the Citadel side, next to checkpoint 13; this is
    // the east end of the glass bridges, where you'd start across.
    near: { x: -64, z: 40 } },
  { label: "13", id: "citadel", name: "The Citadel", rgb: [150, 230, 90], landmark: "citadel" },
  { label: "14", id: "veilCastle", name: "The Veil Castle", rgb: [245, 245, 250], landmark: "veilCastle" },
  { label: "15", id: "tomb", name: "Tomb of the Mage", rgb: [60, 50, 70], landmark: "tomb" },
  { label: "16", id: "cathedral", name: "The Glass Cathedral", rgb: [80, 110, 230], landmark: "cathedral" },
  { label: "17", id: "glassGrove", name: "The Glass Grove", rgb: [110, 220, 120], landmark: "glassGrove" },
  { label: "18", id: "splice", name: "The Splice", rgb: [70, 200, 215], landmark: "splice" },
  { label: "19", id: "portalField", name: "The Gate Field", rgb: [90, 120, 240], landmark: "portalField" },
  { label: "20", id: "glassworks", name: "The Glassworks", rgb: [60, 170, 80], landmark: "glassworks" },
  { label: "21", id: "ancientCity", name: "The Sunken City", rgb: [40, 150, 170], landmark: "ancientCity" },
  { label: "22", id: "wardenArena", name: "The Ancient City", rgb: [30, 60, 70], landmark: "wardenArena" },
  { label: "23", id: "endRuin", name: "The End Ruin", rgb: [200, 80, 210], landmark: "endRuin" },
  { label: "P", id: "purgatory", name: "Purgatory Gate", rgb: [200, 40, 40] },
];

/** Where the Purgatory escape drops you (LAYOUT.outside in the escape pack). */
export const PURGATORY_GATE = { x: -360.5, y: 46, z: 40.5 } as const;

export interface PlacedCheckpoint {
  label: string;
  id: string;
  name: string;
  rgb: [number, number, number];
  /** Where a player arriving by map stands (feet), block-centred. */
  stand: { x: number; y: number; z: number };
  /** The lodestone in the middle of the pad; absent for spawn / Purgatory. */
  shrine?: { x: number; y: number; z: number };
  /** Where the sign goes (the script writes it), in front of the lodestone. */
  sign?: { x: number; y: number; z: number };
  /**
   * The signpost beside the shrine (the script writes it): which way the
   * nearest landmarks and the Veil Castle are, as seen by someone reading it.
   */
  post?: { x: number; y: number; z: number };
  /** Radius (blocks) in which standing counts as reaching it. */
  radius: number;
}

const PAD = bs("minecraft:polished_blackstone_bricks");
const POST = P.darkOakFence;

/** Is a 3x3 pad centred here buildable: land, unprotected, near-flat, clear above? */
function padFits(world: World, cx: number, cz: number, strict: boolean): number | undefined {
  let lo = Infinity;
  let hi = -Infinity;
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      const x = cx + dx;
      const z = cz + dz;
      if (!world.inRealm(x, z) || !world.isLand(x, z)) return undefined;
      if (strict && world.protected_[gridIndex(x, z)]) return undefined;
      const s = world.surfaceAt(x, z);
      lo = Math.min(lo, s);
      hi = Math.max(hi, s);
    }
  }
  if (hi - lo > 1) return undefined;
  const deck = hi;
  if (deck + 4 > CONFIG.maxY) return undefined;
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      for (let y = deck + 1; y <= deck + 3; y++) {
        const b = world.get(cx + dx, y, cz + dz);
        if (b && b.name !== "minecraft:air") return undefined;
      }
    }
  }
  return deck;
}

/** Nearest spot to `near` where a pad fits, searching outwards ring by ring. */
export function findShrineSpot(world: World, near: { x: number; z: number }): { x: number; z: number; deck: number } | undefined {
  for (const strict of [true, false]) {
    for (let r = 3; r <= 18; r++) {
      let best: { x: number; z: number; deck: number; d: number } | undefined;
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
          const x = near.x + dx;
          const z = near.z + dz;
          const deck = padFits(world, x, z, strict);
          if (deck === undefined) continue;
          const d = dx * dx + dz * dz;
          if (!best || d < best.d) best = { x, z, deck, d };
        }
      }
      if (best) return best;
    }
  }
  return undefined;
}

function buildShrine(world: World, x: number, z: number, deck: number): void {
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      world.set(x + dx, deck, z + dz, PAD);
      world.set(x + dx, deck - 1, z + dz, P.polishedBlackstone);
      world.setSurface(x + dx, z + dz, deck);
    }
  }
  world.set(x, deck + 1, z, P.lodestone);
  world.set(x, deck + 2, z, P.soulLantern);
  for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
    world.set(x + dx, deck + 1, z + dz, POST);
    world.set(x + dx, deck + 2, z + dz, P.soulLantern);
  }
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx !== 0 && dz !== 0) continue;
      if (dx === 0 && dz === 0) continue;
      world.set(x + dx, deck + 1, z + dz, AIR);
      world.set(x + dx, deck + 2, z + dz, AIR);
    }
  }
  world.protect(x, z, 2);
}

/** Builds every shrine and returns all checkpoints, in map order. */
export function buildCheckpoints(world: World, paths: readonly PathReport[]): PlacedCheckpoint[] {
  const gates = new Map(paths.map((p) => [p.id, p.from] as const));
  const out: PlacedCheckpoint[] = [];
  for (const def of CHECKPOINT_DEFS) {
    const base = { label: def.label, id: def.id, name: def.name, rgb: def.rgb };
    if (def.id === "spawn") {
      out.push({ ...base, stand: { ...OVERWORLD_SPAWN, x: OVERWORLD_SPAWN.x + 0.5, z: OVERWORLD_SPAWN.z + 0.5 }, radius: 8 });
      continue;
    }
    if (def.id === "purgatory") {
      out.push({ ...base, stand: { ...PURGATORY_GATE }, radius: 6 });
      continue;
    }
    const lm = LANDMARKS[def.landmark!];
    const near = def.near ?? gates.get(def.landmark!) ?? lm.center;
    const spot = findShrineSpot(world, near);
    if (!spot) throw new Error(`no room for the ${def.name} checkpoint near ${near.x},${near.z}`);
    buildShrine(world, spot.x, spot.z, spot.deck);
    // Stand on the side of the pad facing the landmark's centre, so you arrive looking in.
    const toX = lm.center.x - spot.x;
    const toZ = lm.center.z - spot.z;
    const [sx, sz] = Math.abs(toX) > Math.abs(toZ) ? [Math.sign(toX) || 1, 0] : [0, Math.sign(toZ) || 1];
    // The sign stands on the opposite side, facing outwards. The signpost goes
    // two blocks to the reader's left of it, on a paving stone of its own.
    const post = { x: spot.x - sx + sz * 2, y: spot.deck + 1, z: spot.z - sz - sx * 2 };
    world.set(post.x, spot.deck, post.z, PAD);
    world.set(post.x, spot.deck - 1, post.z, P.polishedBlackstone);
    for (let y = spot.deck + 1; y <= spot.deck + 2; y++) world.set(post.x, y, post.z, AIR);
    out.push({
      post,
      ...base,
      shrine: { x: spot.x, y: spot.deck + 1, z: spot.z },
      stand: { x: spot.x + sx + 0.5, y: spot.deck + 1, z: spot.z + sz + 0.5 },
      sign: { x: spot.x - sx, y: spot.deck + 1, z: spot.z - sz },
      radius: 4,
    });
  }
  return out;
}

/**
 * The map vault: a sealed chest out in the void off the realm's north-west
 * corner, holding the master copy of the Underworld Map. The checkpoint script
 * keeps its chunk loaded with a ticking area and hands out copies of it.
 */
export const MAP_VAULT = { x: -344, y: 4, z: -344 } as const;

export function buildMapVault(world: World, mapUuid: bigint, displayName: string): void {
  const { x, y, z } = MAP_VAULT;
  if (world.isLand(x, z)) throw new Error("map vault column is not void");
  for (let dy = -1; dy <= 1; dy++)
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) world.set(x + dx, y + dy, z + dz, P.bedrock);
  world.set(x, y, z, P.chest);
  world.chests.push({ x, y, z, items: [{ slot: 0, name: "minecraft:filled_map", count: 1, mapUuid, displayName }] });
}

/** The generated `checkpoints.js` the checkpoints pack imports. */
export function checkpointsModule(checkpoints: readonly PlacedCheckpoint[]): string {
  const list = checkpoints.map(({ label, id, name, stand, shrine, sign, post, radius }) => ({ label, id, name, stand, shrine, sign, post, radius }));
  return (
    "// Generated by src/build.ts from src/world/checkpoints.ts - do not edit.\n" +
    `export const MAP_NAME = ${JSON.stringify(UNDERWORLD_MAP_NAME)};\n` +
    `export const MAP_VAULT = ${JSON.stringify(MAP_VAULT)};\n` +
    `export const CHECKPOINTS = ${JSON.stringify(list, null, 1)};\n`
  );
}
