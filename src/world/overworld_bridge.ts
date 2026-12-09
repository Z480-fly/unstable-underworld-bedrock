/**
 * The Overworld Bridge: the way in from the spawn meadow to the Underworld.
 *
 * It leaves the meadow's cliff edge (`GATE_EDGE_Z`) at meadow level, crosses
 * the void south of the plate, lands on the south coast west of the southern
 * range, and runs on as a causeway north to The Breach. It is one route with
 * one smoothed height profile, so it is walkable end to end: the deck never
 * rises or falls more than half a block per block, and every half step is a
 * slab, so nobody has to jump.
 *
 * The first half of the void span is Overworld stone brick with lanterns; at
 * the threshold arch in the middle of the void it turns to polished blackstone
 * with soul lanterns, and stays that way into the Underworld.
 *
 * It runs last in the scene, after the detail pass and the landmark paths, so
 * nothing can drop rubble on the deck afterwards. It never writes into a
 * column some other landmark has protected.
 */

import { AIR, P, type BlockState } from "./blocks.ts";
import { hash2 } from "./noise.ts";
import { GATE_EDGE_Z, GATE_ROUTE_X, GATE_WALK_Y } from "./overworld_gate.ts";
import type { World } from "./world.ts";

/** The route, from the meadow edge (just outside the realm) to The Breach's south edge. */
export const BRIDGE_ROUTE: ReadonlyArray<{ x: number; z: number }> = [
  { x: GATE_ROUTE_X, z: GATE_EDGE_Z - 1 },
  { x: GATE_ROUTE_X, z: 216 },
  { x: -20, z: 196 },
  { x: -20, z: 183 },
];

/** Half-width of the walkway; the rails stand one further out. */
export const BRIDGE_HALF = 2;
/** Steepest the deck may climb or fall per block along the route. */
const MAX_SLOPE = 0.4;

export interface BridgeSample {
  x: number;
  z: number;
  /** Ground walk level here (top block + 1), or NaN over the void. */
  ground: number;
  /** Deck walk level, in half blocks. */
  walk: number;
  overVoid: boolean;
}

export interface BridgeReport {
  samples: BridgeSample[];
  /** Index of the first sample over land (the south coast). */
  landing: number;
  /** Index of the threshold arch, where the stone turns to blackstone. */
  threshold: number;
  columns: number;
  skippedProtected: number;
}

function routeSamples(): Array<{ x: number; z: number }> {
  const out: Array<{ x: number; z: number }> = [];
  for (let i = 0; i < BRIDGE_ROUTE.length - 1; i++) {
    const a = BRIDGE_ROUTE[i]!;
    const b = BRIDGE_ROUTE[i + 1]!;
    const steps = Math.max(Math.abs(b.x - a.x), Math.abs(b.z - a.z));
    for (let s = i === 0 ? 0 : 1; s <= steps; s++) {
      out.push({ x: Math.round(a.x + ((b.x - a.x) * s) / steps), z: Math.round(a.z + ((b.z - a.z) * s) / steps) });
    }
  }
  return out;
}

/** Plans the deck profile against the terrain as it stands. */
export function planBridge(world: World): { samples: BridgeSample[]; landing: number; threshold: number } {
  const pts = routeSamples();
  const ground = pts.map(({ x, z }) => (world.isLand(x, z) ? world.surfaceAt(x, z) + 1 : NaN));
  // "Landing" = first point of a run of solid ground, not a floating shard of rim.
  let landing = pts.length - 1;
  for (let i = 0; i < pts.length - 6; i++) {
    if (ground.slice(i, i + 6).every((g) => !Number.isNaN(g))) {
      landing = i;
      break;
    }
  }
  // Fill any cracks in the land part by carrying the last known level.
  const desired = ground.map((g, i) => (i < landing ? NaN : g));
  for (let i = landing + 1; i < desired.length; i++) if (Number.isNaN(desired[i]!)) desired[i] = desired[i - 1]!;
  // Smooth the land part with a moving average so the causeway doesn't follow every bump.
  const smooth = desired.slice();
  for (let i = landing; i < desired.length; i++) {
    let sum = 0;
    let n = 0;
    for (let k = -6; k <= 6; k++) {
      const j = i + k;
      if (j < landing || j >= desired.length) continue;
      sum += desired[j]!;
      n++;
    }
    smooth[i] = sum / n;
  }
  // Over the void, aim straight from the meadow to the landing.
  for (let i = 0; i < landing; i++) smooth[i] = GATE_WALK_Y + ((smooth[landing]! - GATE_WALK_Y) * i) / landing;
  // Slope limit, anchored at both ends: the meadow and The Breach.
  const walk = smooth.slice();
  walk[0] = GATE_WALK_Y;
  for (let i = 1; i < walk.length; i++) walk[i] = Math.min(walk[i - 1]! + MAX_SLOPE, Math.max(walk[i - 1]! - MAX_SLOPE, walk[i]!));
  const end = walk.length - 1;
  walk[end] = ground[end]!;
  for (let i = end - 1; i >= 1; i--) walk[i] = Math.min(walk[i + 1]! + MAX_SLOPE, Math.max(walk[i + 1]! - MAX_SLOPE, walk[i]!));
  // Half-block steps.
  const samples = pts.map((p, i) => ({
    ...p,
    ground: ground[i]!,
    walk: Math.round(walk[i]! * 2) / 2,
    overVoid: i < landing,
  }));
  return { samples, landing, threshold: Math.round(landing / 2) };
}

interface Style {
  deck: BlockState;
  centre: BlockState;
  slab: BlockState;
  rail: BlockState;
  light: BlockState;
  hangingLight: BlockState;
  pillar: BlockState;
  trim: BlockState;
}

const OVERWORLD: Style = {
  deck: P.stoneBrick,
  centre: P.mossyStoneBrick,
  slab: P.stoneBrickSlab,
  rail: P.stoneBrickWall,
  light: P.lantern,
  hangingLight: P.hangingLantern,
  pillar: P.stoneBrick,
  trim: P.chiseledStoneBrick,
};

const UNDERWORLD: Style = {
  deck: P.blackstoneBricks,
  centre: P.deepslateTiles,
  slab: P.blackstoneBrickSlab,
  rail: P.polishedBlackstoneWall,
  light: P.soulLantern,
  hangingLight: P.hangingSoulLantern,
  pillar: P.blackstoneBricks,
  trim: P.chiseledBlackstone,
};

export function buildOverworldBridge(world: World): BridgeReport {
  const { samples, landing, threshold } = planBridge(world);
  let columns = 0;
  let skippedProtected = 0;
  const ours = new Set<string>();
  const claim = (x: number, z: number): boolean => {
    const key = `${x},${z}`;
    if (ours.has(key)) return true;
    if (world.isProtected(x, z)) {
      skippedProtected++;
      return false;
    }
    ours.add(key);
    return true;
  };

  samples.forEach((s, i) => {
    const style = i < threshold ? OVERWORLD : UNDERWORLD;
    const half = s.walk % 1 !== 0;
    const base = Math.floor(s.walk) - 1; // the full deck block under the walk level
    const top = Math.ceil(s.walk); // first fully clear block above the deck
    for (let w = -BRIDGE_HALF - 1; w <= BRIDGE_HALF + 1; w++) {
      const x = s.x + w;
      const z = s.z;
      if (!claim(x, z)) continue;
      const rail = Math.abs(w) === BRIDGE_HALF + 1;
      const groundTop = world.isLand(x, z) ? world.surfaceAt(x, z) : -1;
      // Embankment under the deck on land: fill down to the ground.
      if (!s.overVoid && groundTop >= 0) {
        for (let y = groundTop + 1; y < base; y++) world.set(x, y, z, P.deepslate);
      }
      // Deck.
      let deck = w === 0 ? style.centre : style.deck;
      if (i >= threshold && w !== 0 && hash2(x, z, 77) < 0.12) deck = P.crackedBlackstoneBricks;
      world.set(x, base, z, deck);
      if (half) world.set(x, base + 1, z, rail ? deck : style.slab);
      // Clear the way above (a cutting through any hill or floating rock).
      for (let y = top; y <= top + 4; y++) world.set(x, y, z, AIR);
      if (rail) world.set(x, top, z, i % 8 === 4 ? style.trim : style.rail);
      if (rail && i % 8 === 4) world.set(x, top + 1, z, style.light);
      const surface = half ? base + 1 : base;
      world.setSurface(x, z, surface);
      world.setLand(x, z, true);
      columns++;
    }
    // Piers under the void span, every 12 blocks, hanging down into the dark.
    if (s.overVoid && i % 12 === 6) {
      for (const w of [-BRIDGE_HALF, BRIDGE_HALF]) {
        const depth = 10 + Math.floor(hash2(s.x + w, s.z, 91) * 8);
        for (let k = 1; k <= depth; k++) world.set(s.x + w, base - k, s.z, k > depth - 3 ? style.rail : style.pillar);
        world.set(s.x + w, base - depth - 1, s.z, P.chain);
        world.set(s.x + w, base - depth - 2, s.z, style.hangingLight);
      }
    }
  });

  // Arches: the threshold in the middle of the void, and the landing on the coast.
  for (const [i, style] of [[threshold, UNDERWORLD], [landing, UNDERWORLD]] as const) {
    const s = samples[i]!;
    const floor = Math.ceil(s.walk);
    for (const w of [-(BRIDGE_HALF + 1), BRIDGE_HALF + 1]) {
      for (let y = floor; y < floor + 6; y++) world.set(s.x + w, y, s.z, style.pillar);
      world.set(s.x + w, floor + 6, s.z, style.light);
    }
    for (let w = -(BRIDGE_HALF + 1); w <= BRIDGE_HALF + 1; w++) {
      world.set(s.x + w, floor + 5, s.z, w === 0 ? P.cryingObsidian : style.pillar);
    }
    for (const w of [-1, 1]) world.set(s.x + w, floor + 4, s.z, style.hangingLight);
  }

  return { samples, landing, threshold, columns, skippedProtected };
}
