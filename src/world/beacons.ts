/**
 * Ground-level colour beacons.
 *
 * One real working beacon per landmark, on open ground beside it - never on
 * the landmark's own floor or centrepiece (see `findBeaconSite`). The beam
 * must be visible from the air, so a clear column is cut upward through the
 * glass canopy above it.
 *
 * Beam colour comes from stained glass stacked ON TOP of the beacon - that is
 * how the game tints a beam (glass beside a beacon does nothing). A second,
 * different pane above the first mixes the two colours, which is how landmarks
 * that would otherwise share one of the 16 dye colours get a beam of their own.
 * Everything above the glass is cleared to the top of the world, canopy
 * included, because every stained pane the beam passes through mixes in.
 * The pyramid itself is solid netherite so the game actually activates it
 * (power is recomputed from the blocks below on every chunk load; a 3x3 is
 * not enough — level 1 needs a complete 5x5).
 */
import { P, AIR, type BlockState } from "./blocks.ts";
import { CONFIG } from "./config.ts";
import { LANDMARKS, type LandmarkId } from "./layout.ts";
import type { World } from "./world.ts";
import { PALACE } from "./veil_palace.ts";
import { LEVEL } from "./veil_castle.ts";

/**
 * Half-widths used by the Purgatory office beacon (tall internal mast).
 * Index 0 = beacon course neighbours, then downward.
 * Kept exported so purgatory.ts and tests stay in sync.
 */
export const BEACON_TIERS = [1, 1, 2, 3, 2] as const;

export const BEACON_CROWN_Y = 121;
export const BEACON_COLLAR = 5;

export interface BeaconColours {
  /** Stained glass directly on top of the beacon: sets the beam colour. */
  glass: BlockState;
  /** Optional second pane above the first; the beam becomes a mix of both. */
  glass2?: BlockState;
  /** Plain-language name for logs and docs. */
  label: string;
}

/**
 * One colour per landmark. Hand-assigned so neighbouring landmarks stay
 * distinguishable from the air.
 */
export const BEACON_COLOURS: Record<LandmarkId, BeaconColours> = {
  breach: { glass: P.redGlass, label: "red" },
  ruinedCastle: { glass: P.orangeGlass, label: "orange" },
  fields: { glass: P.yellowGlass, label: "yellow" },
  ashenReaches: { glass: P.redGlass, glass2: P.orangeGlass, label: "ember red" },
  center: { glass: P.yellowGlass, glass2: P.orangeGlass, label: "gold" },
  graveyard: { glass: P.grayGlass, label: "grey" },
  ruins: { glass: P.lightGrayGlass, label: "pale grey" },
  mazeValley: { glass: P.purpleGlass, label: "purple" },
  village: { glass: P.brownGlass, label: "brown" },
  frostPocket: { glass: P.lightBlueGlass, label: "ice blue" },
  tomb: { glass: P.grayGlass, glass2: P.purpleGlass, label: "dusk violet" },
  dungeonChain: { glass: P.magentaGlass, label: "magenta" },
  citadel: { glass: P.limeGlass, label: "lime" },
  portalLobby: { glass: P.purpleGlass, glass2: P.magentaGlass, label: "violet" },
  veilCastle: { glass: P.whiteGlass, label: "white" },
  glassworks: { glass: P.greenGlass, label: "green" },
  portalField: { glass: P.blueGlass, label: "blue" },
  splice: { glass: P.cyanGlass, glass2: P.whiteGlass, label: "pale cyan" },
  cathedral: { glass: P.blueGlass, glass2: P.lightBlueGlass, label: "sky blue" },
  glassGrove: { glass: P.limeGlass, glass2: P.yellowGlass, label: "spring yellow-green" },
  ancientCity: { glass: P.cyanGlass, label: "cyan" },
  wardenArena: { glass: P.cyanGlass, glass2: P.blackGlass, label: "deep teal" },
  endRuin: { glass: P.pinkGlass, label: "pink" },
};

export interface BeaconPlacement {
  id: LandmarkId;
  x: number;
  z: number;
  /** Surface Y where the 5x5 netherite base sits. */
  baseY: number;
  /** Y of the beacon block itself. */
  beaconY: number;
  /** Alias used by older tests that still say crownY. */
  crownY: number;
  colours: BeaconColours;
}

const BUILT = new WeakMap<World, Map<LandmarkId, BeaconPlacement>>();

/** Where a landmark's ground-level beacon sits. */
export function beaconMast(world: World, id: LandmarkId): BeaconPlacement {
  const built = BUILT.get(world)?.get(id);
  if (built) return built;
  return measureBeacon(world, id);
}

/**
 * Beacons that do not stand on the landmark's centre. The Veil Castle's centre
 * is its gate, and a beacon there stood in the doorway (Joshua: "walls blocked
 * off from doors"), so it sits on the gatehouse roof right above the arch.
 */
const BEACON_SITES: Partial<Record<LandmarkId, { x: number; z: number; baseY: number }>> = {
  veilCastle: { x: PALACE.beacon.x, z: PALACE.beacon.z, baseY: LEVEL + 25 },
  // The Sunken City's centre is the Warden's old pit (shrieker at the bottom);
  // a beacon there buried it. It stands on the city's north plaza instead.
  ancientCity: { x: 280, z: 258, baseY: 44 },
};

function measureBeacon(world: World, id: LandmarkId): BeaconPlacement {
  const site = BEACON_SITES[id];
  const { x, z } = site ?? LANDMARKS[id].center;
  const surface = world.surfaceAt(x, z);
  const baseY = site?.baseY ?? Math.max(surface, 8);
  const beaconY = baseY + 1;
  return {
    id,
    x,
    z,
    baseY,
    beaconY,
    crownY: beaconY,
    colours: BEACON_COLOURS[id],
  };
}

/** Headroom a site needs above its beacon before the build ceiling. */
const BEAM_CLEARANCE = 40;
/** The sky canopy starts here; anything at or above it is glass the beam may cut. */
const CANOPY_FLOOR_Y = 91;
/** How far outside a landmark's footprint a beacon may stand. */
const SITE_MARGIN = 14;
/** Raw terrain: ground that no landmark, road or path has built on. */
const NATURAL_GROUND = new Set([
  "minecraft:deepslate",
  "minecraft:cobbled_deepslate",
  "minecraft:tuff",
  "minecraft:blackstone",
  "minecraft:basalt",
  "minecraft:soul_sand",
  "minecraft:soul_soil",
  "minecraft:netherrack",
  "minecraft:gold_ore",
  "minecraft:deepslate_gold_ore",
]);

/** Y of the highest solid block below the canopy, or -1 if the column is open void. */
function groundTop(world: World, x: number, z: number): number {
  for (let y = CANOPY_FLOOR_Y - 1; y >= 0; y--) {
    const b = world.get(x, y, z);
    if (b && b.name !== "minecraft:air") return y;
  }
  return -1;
}

function isAirAt(world: World, x: number, y: number, z: number): boolean {
  const b = world.get(x, y, z);
  return b === undefined || b.name === "minecraft:air";
}

function insideFootprint(id: LandmarkId, x: number, z: number, margin = 0): boolean {
  const f = LANDMARKS[id].footprint;
  return x >= f.x1 - margin && x <= f.x2 + margin && z >= f.z1 - margin && z <= f.z2 + margin;
}

/**
 * Scores a 5x5 site centred on (x, z), or returns null if a beacon cannot go
 * there without landing on something. A site is usable when every column is
 * unprotected land, none of it is inside another landmark, the ground is flat
 * to within one block, nothing is built in the four courses above it, and the
 * beam has open air up to the canopy.
 */
function siteAt(
  world: World,
  id: LandmarkId,
  x: number,
  z: number,
  taken: BeaconPlacement[],
  requireNatural: boolean,
  ownGroundOnly = false,
): number | null {
  for (const t of taken) if (Math.abs(t.x - x) < 9 && Math.abs(t.z - z) < 9) return null;
  let top = -1;
  let low = Infinity;
  for (let dx = -2; dx <= 2; dx++) {
    for (let dz = -2; dz <= 2; dz++) {
      const cx = x + dx;
      const cz = z + dz;
      if (!world.inRealm(cx, cz) || !world.isLand(cx, cz)) return null;
      if (ownGroundOnly ? !insideFootprint(id, cx, cz) : world.isProtected(cx, cz)) return null;
      for (const other of Object.keys(LANDMARKS) as LandmarkId[]) {
        if (other !== id && insideFootprint(other, cx, cz)) return null;
      }
      const y = groundTop(world, cx, cz);
      if (y < 8) return null;
      if (requireNatural && !NATURAL_GROUND.has(world.get(cx, y, cz)!.name)) return null;
      top = Math.max(top, y);
      low = Math.min(low, y);
    }
  }
  if (top - low > 1) return null;
  if (top + 2 + BEAM_CLEARANCE >= CONFIG.maxY) return null;
  // Nothing built where the beacon, its ring, or a player standing on it would be.
  for (let dx = -2; dx <= 2; dx++) {
    for (let dz = -2; dz <= 2; dz++) {
      for (let y = top + 1; y <= top + 4; y++) if (!isAirAt(world, x + dx, y, z + dz)) return null;
    }
  }
  // The beam column must be open sky all the way to the canopy.
  for (let y = top + 5; y < CANOPY_FLOOR_Y; y++) if (!isAirAt(world, x, y, z)) return null;
  return top;
}

/**
 * Finds open ground for a landmark's beacon: the nearest usable site to the
 * landmark's centre, inside its footprint or just outside it. Raw terrain is
 * preferred so a beacon never paves over a landmark's own floor; if a landmark
 * has none, any open, unprotected ground of its own will do.
 */
function findBeaconSite(world: World, id: LandmarkId, taken: BeaconPlacement[]): BeaconPlacement | null {
  const { x: cx, z: cz } = LANDMARKS[id].center;
  const f = LANDMARKS[id].footprint;
  const maxR = Math.max(cx - f.x1, f.x2 - cx, cz - f.z1, f.z2 - cz) + SITE_MARGIN;
  for (const requireNatural of [true, false]) {
    for (let r = 0; r <= maxR; r++) {
      let best: { x: number; z: number; top: number; d: number } | null = null;
      for (let dx = -r; dx <= r; dx++) {
        for (let dz = -r; dz <= r; dz++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
          const x = cx + dx;
          const z = cz + dz;
          if (!insideFootprint(id, x, z, SITE_MARGIN)) continue;
          const top = siteAt(world, id, x, z, taken, requireNatural);
          if (top === null) continue;
          const d = dx * dx + dz * dz;
          if (!best || d < best.d) best = { x, z, top, d };
        }
      }
      if (best) return placementAt(id, best.x, best.z, best.top);
    }
  }
  // Last resort, for landmarks with no open ground around them at all (the
  // Warden's island, the sunken Ancient City): stand on the landmark's own
  // ground, as far from its centrepiece as possible - on the rim, not the heart.
  let rim: { x: number; z: number; top: number; d: number } | null = null;
  for (let x = f.x1 + 2; x <= f.x2 - 2; x++) {
    for (let z = f.z1 + 2; z <= f.z2 - 2; z++) {
      const top = siteAt(world, id, x, z, taken, false, true);
      if (top === null) continue;
      const d = (x - cx) ** 2 + (z - cz) ** 2;
      if (!rim || d > rim.d) rim = { x, z, top, d };
    }
  }
  return rim ? placementAt(id, rim.x, rim.z, rim.top) : null;
}

function placementAt(id: LandmarkId, x: number, z: number, top: number): BeaconPlacement {
  const baseY = top + 1;
  return { id, x, z, baseY, beaconY: baseY + 1, crownY: baseY + 1, colours: BEACON_COLOURS[id] };
}

/**
 * Builds every ground-level beacon.
 *
 * Runs after everything that lays ground - landmarks, the canopy, roads, paths
 * and the avenue - so that nothing can pave over a beacon afterwards, and so a
 * beacon can see what is already built and stand beside it rather than on it.
 * Each beacon sits on a full 5x5 netherite pad laid on top of open ground near
 * its landmark, never on the landmark's centrepiece.
 */
export function buildBeacons(world: World): BeaconPlacement[] {
  const built: BeaconPlacement[] = [];
  const record = new Map<LandmarkId, BeaconPlacement>();
  BUILT.set(world, record);

  for (const id of Object.keys(LANDMARKS) as LandmarkId[]) {
    // Hand-picked sites (from the user's own feedback) win over the search.
    const placement = BEACON_SITES[id] ? measureBeacon(world, id) : findBeaconSite(world, id, built);
    if (!placement) continue;
    buildOneBeacon(world, placement);
    record.set(id, placement);
    built.push(placement);
  }
  return built;
}

/**
 * One ground-level beacon:
 *
 *   baseY     solid 5x5 netherite (powers level 1)
 *   beaconY   the beacon, coloured glass on edges, sea lanterns on corners
 *   above     clear air column so the beam is never blocked
 */
function buildOneBeacon(world: World, p: BeaconPlacement): void {
  const { x, z, baseY, beaconY, colours } = p;

  for (let dx = -2; dx <= 2; dx++) {
    for (let dz = -2; dz <= 2; dz++) {
      world.set(x + dx, baseY, z + dz, P.netheriteBlock);
      // Ground may be one block lower under part of the pad: fill the gap so
      // the pad never overhangs.
      if (isAirAt(world, x + dx, baseY - 1, z + dz)) world.set(x + dx, baseY - 1, z + dz, P.deepslate);
    }
  }

  for (let dx = -1; dx <= 1; dx++) {
    for (let dz = -1; dz <= 1; dz++) {
      const middle = dx === 0 && dz === 0;
      const corner = Math.abs(dx) + Math.abs(dz) === 2;
      world.set(
        x + dx,
        beaconY,
        z + dz,
        middle ? P.litBeacon : corner ? P.seaLantern : colours.glass,
      );
    }
  }

  // The colour: stained glass stacked on the beacon itself, then a clear shaft
  // all the way up so no other pane (the sky canopy above all) tints the beam.
  world.set(x, beaconY + 1, z, colours.glass);
  if (colours.glass2) world.set(x, beaconY + 2, z, colours.glass2);
  for (let y = beaconY + (colours.glass2 ? 3 : 2); y <= CONFIG.maxY; y++) {
    world.set(x, y, z, AIR);
  }

  world.protect(x, z, 3);
}

/**
 * Lays every beacon again, exactly where `buildBeacons` first put it. The
 * landmark footpaths end on each landmark's centre and repaint it, which wiped
 * out 11 of the 23 beacons (Joshua saw almost no coloured beams). Running this
 * as the very last pass of the scene means nothing can do that again.
 */
export function restoreBeacons(world: World): number {
  const record = BUILT.get(world);
  if (!record) return 0;
  for (const placement of record.values()) buildOneBeacon(world, placement);
  return record.size;
}

/** Compatibility stub for older banding helpers. */
export function beaconCourse(_colours: BeaconColours, _course: number): BlockState {
  return P.netheriteBlock;
}
