/**
 * The scene: the exact order the realm is generated in.
 *
 * This lives in one place so that the builder (`src/build.ts`), the ASCII map,
 * the landmark audit and the inspector all produce - and therefore verify -
 * byte-for-byte the same world. The inspector in particular regenerates the
 * scene to prove that what came back out of the written LevelDB is what the
 * generator intended, which is the check that catches an axis/index ordering
 * mistake in the subchunk serializer.
 */

import { buildAllAreas } from "./areas.ts";
import { buildBeacons } from "./beacons.ts";
import { buildCheckpoints, buildMapVault, type PlacedCheckpoint } from "./checkpoints.ts";
import { decorate } from "./decorate.ts";
import { UNDERWORLD_MAP_NAME, UNDERWORLD_MAP_UUID } from "./underworld_map.ts";
import { placeEmeralds, type EmeraldStats } from "./emeralds.ts";
import { buildOverworldBridge } from "./overworld_bridge.ts";
import { buildPurgatoryApproach } from "./purgatory_approach.ts";
import { buildLandmarkPaths, buildPurgatoryAvenue, buildRoadNetwork } from "./roads.ts";
import { carveChasmWalls, generateTerrain, type TerrainStats } from "./terrain.ts";
import { World } from "./world.ts";

export interface Scene {
  world: World;
  terrain: TerrainStats;
  emeralds: EmeraldStats;
  /** Every checkpoint in map order (see checkpoints.ts). */
  checkpoints: PlacedCheckpoint[];
}

/**
 * Generates the whole realm in memory.
 *
 * Order matters: the terrain heightfield comes first, the chasm walls are
 * carved into it, the fourteen landmarks are placed on top of that, the road
 * network is painted between them, and decoration only ever fills air.
 */
export function buildSceneWorld(log: (message: string) => void = () => {}): Scene {
  const world = new World();
  log("generating terrain...");
  const terrain = generateTerrain(world);
  log(
    `terrain done: ${terrain.landColumns} land columns, ${terrain.voidColumns} void columns, ` +
      `surface y ${terrain.minY}..${terrain.maxY}`,
  );
  carveChasmWalls(world);
  log("building landmarks...");
  buildAllAreas(world);
  const approach = buildPurgatoryApproach(world);
  log(`bridging to purgatory: ${approach.columns} columns (x ${approach.minX}..${approach.maxX})`);
  log("painting roads...");
  buildRoadNetwork(world);
  log("scattering detail...");
  decorate(world);
  // The paths are laid *after* the detail pass on purpose. Detail scatters
  // masonry and terrain debris on unprotected columns, and it was dropping
  // blocks back onto the Purgatory avenue in two places, punching holes in a
  // route that is meant to be walkable end to end. Paths are infrastructure:
  // nothing should be able to break them after the fact.
  const paths = buildLandmarkPaths(world);
  const pathColumns = paths.reduce((sum, p) => sum + p.painted, 0);
  log(
    `landmark paths: ${paths.length} footpaths, ${pathColumns} paved columns ` +
      `(${paths.map((p) => p.id).join(", ") || "none"})`,
  );
  const avenue = buildPurgatoryAvenue(world);
  log(
    avenue
      ? `purgatory avenue: ${avenue.painted} lit glass columns, x ${avenue.from.x}..${avenue.to.x} at z ${avenue.from.z}`
      : "purgatory avenue: NOT BUILT",
  );
  // Emeralds go in before the bridge, so no other landmark pass can bury a cache entrance.
  const emeralds = placeEmeralds(world);
  log(
    `emeralds: ${emeralds.caches.length} keeper's caches (${emeralds.chestEmeralds} emeralds in chests), ` +
      `ore ${emeralds.grottoOre} in grottos + ${emeralds.seamOre} seams + ${emeralds.buriedOre} buried` +
      (emeralds.missing.length ? `; NO SITE for ${emeralds.missing.join(", ")}` : ""),
  );
  // Checkpoint shrines stand beside each landmark's gate, after everything
  // that paints the ground there, and protect their pads from the bridge.
  const checkpoints = buildCheckpoints(world, paths);
  log(`checkpoints: ${checkpoints.filter((c) => c.shrine).length} shrines (${checkpoints.length} on the map)`);
  buildMapVault(world, UNDERWORLD_MAP_UUID, UNDERWORLD_MAP_NAME);
  // The landmark beacons go in after every pass that lays ground - landmarks,
  // canopy, roads, paths, avenue and emeralds - so they can stand on open
  // ground beside what is built, and nothing afterwards can pave over them.
  // The bridge below skips their protected columns.
  const beacons = buildBeacons(world);
  log(`beacons: ${beacons.length} built`);
  // The bridge from the Overworld spawn meadow comes last of all, for the same
  // reason as the paths: it is the way in, and nothing may land on its deck.
  const bridge = buildOverworldBridge(world);
  log(
    `overworld bridge: ${bridge.samples.length} blocks long, lands on the coast at z ${bridge.samples[bridge.landing]!.z}, ` +
      `${bridge.columns} columns (${bridge.skippedProtected} protected columns left alone)`,
  );
  return { world, terrain, emeralds, checkpoints };
}
