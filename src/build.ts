/**
 * Build entry: generate the Underworld map, write a Bedrock LevelDB, and
 * pack it into an importable `.mcworld`.
 *
 *   bun run src/build.ts [--subchunk-version=9] [--no-zip] [--name="World Name"]
 */

import { mkdir, rm, writeFile, stat, readdir, readFile, cp } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { CONFIG, REALM, CHUNKS_X, CHUNKS_Z } from "./world/config.ts";
import { buildSceneWorld } from "./world/scene.ts";
import { checkpointsModule, type PlacedCheckpoint } from "./world/checkpoints.ts";
import { mapKey, mapRecord, paintUnderworldMap } from "./world/underworld_map.ts";
import { renderMapImage } from "./world/icon.ts";
import { buildLevelDat } from "./bedrock/leveldat.ts";
import { BedrockWorldDb, CHUNK_TAG, chunkKey } from "./bedrock/world-writer.ts";
import { serializeSubChunk } from "./bedrock/subchunk.ts";
import { collectChunkHeights, serializeData3D } from "./bedrock/data3d.ts";
import {
  ACTOR_DIGEST_VERSION,
  buildChunkMetaData,
  hashChunkMetaData,
  serializeBlendingData,
  serializeMetaDataDictionary,
} from "./bedrock/chunk-metadata.ts";
import { ZipWriter } from "./bedrock/zip.ts";
import { serializeBlockEntitiesByChunk } from "./bedrock/block-entity.ts";
import { loadPurgatoryRegion } from "./world/purgatory.ts";
import { buildMeadow, MEADOW_BIOME_ID, OVERWORLD_SPAWN } from "./world/overworld_gate.ts";
import { findStarterChestSpot, starterChestFunction, type BlockPos } from "./world/starter_chest.ts";
import { escapeLayoutModule } from "./world/purgatory_escape_layout.ts";
import type { World } from "./world/world.ts";
import { buildFarlandsGate, type FarlandsGate } from "./world/farlands_gate.ts";
import { LANDMARKS } from "./world/layout.ts";

interface BuildOptions {
  worldName: string;
  subChunkVersion: 8 | 9;
  zip: boolean;
}

/** One entry in world_behavior_packs.json / world_resource_packs.json. */
interface WorldPackReference {
  pack_id: string;
  version: number[];
  dependencies?: Record<string, number[]>;
}

/**
 * Copy the Soul Keepers packs (`packs/soul-keepers-bp` and `-rp`) into the
 * world, under `behavior_packs/soul_keepers_bp` and `resource_packs/soul_keepers_rp`,
 * and return the two references for `world_behavior_packs.json` and
 * `world_resource_packs.json`.
 *
 * Built in like this, the Keepers are simply there when the world opens: nobody
 * has to import the add-on first, and an older Soul Keepers in the player's
 * profile cannot stand in for the version the world was built for.
 *
 * Returns nulls when the pack folders are not present, because a world with no
 * add-ons in it is still a perfectly good world.
 */
async function embedSoulKeepers(
  worldDir: string,
): Promise<{ behaviour: WorldPackReference | null; resource: WorldPackReference | null }> {
  const embed = async (source: string, kind: string, folder: string): Promise<WorldPackReference | null> => {
    const from = join(process.cwd(), "packs", source);
    let header: { uuid: string; version: number[] };
    try {
      header = (JSON.parse(readFileSync(join(from, "manifest.json"), "utf8")) as { header: typeof header }).header;
    } catch {
      return null;
    }
    await cp(from, join(worldDir, kind, folder), { recursive: true, filter: (path) => !path.endsWith(".md") });
    return { pack_id: header.uuid, version: header.version };
  };
  const resource = await embed("soul-keepers-rp", "resource_packs", "soul_keepers_rp");
  const behaviour = await embed("soul-keepers-bp", "behavior_packs", "soul_keepers_bp");
  return { behaviour, resource };
}

/**
 * Behaviour packs that ship *inside* the world, under `behavior_packs/<folder>`.
 *
 * Like the Soul Keepers packs, these are not imported separately: Bedrock
 * loads a pack embedded in the world as long as `world_behavior_packs.json`
 * names it, so they are simply on when the world opens. Source lives in
 * `world-packs/<source>`.
 */
const EMBEDDED_BEHAVIOUR_PACKS: Array<{ source: string; folder: string }> = [
  // Basic tools for every player on their first spawn.
  { source: "starter-kit", folder: "underworld_starter_kit" },
  // Every death sends you to Purgatory; the escape, its mobs and loot.
  { source: "purgatory-escape", folder: "underworld_purgatory_escape" },
  // The Underworld Map, checkpoint shrines and travel between them.
  { source: "checkpoints", folder: "underworld_checkpoints" },
];

function embeddedPackReference(source: string): WorldPackReference {
  const raw = readFileSync(join(process.cwd(), "world-packs", source, "manifest.json"), "utf8");
  const parsed = JSON.parse(raw) as { header: { uuid: string; version: number[] } };
  return { pack_id: parsed.header.uuid, version: parsed.header.version };
}

/**
 * Copy the Orbital Weapons packs into the world. Its facility structures are
 * kept zipped in the repo (110 MB unzipped) and unpacked here.
 */
async function embedOrbitalWeapons(
  worldDir: string,
): Promise<{ behaviour: WorldPackReference | null; resource: WorldPackReference | null }> {
  const bp = join(process.cwd(), "packs", "orbital-weapons-bp");
  const rp = join(process.cwd(), "packs", "orbital-weapons-rp");
  const header = (dir: string) => (JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8")) as { header: { uuid: string; version: number[] } }).header;
  let b: { uuid: string; version: number[] };
  let r: { uuid: string; version: number[] };
  try {
    b = header(bp);
    r = header(rp);
  } catch {
    return { behaviour: null, resource: null };
  }
  const bpTo = join(worldDir, "behavior_packs", "orbital_weapons_bp");
  await cp(bp, bpTo, { recursive: true, filter: (path) => !path.endsWith(".md") && !path.endsWith("structures.zip") });
  await mkdir(join(bpTo, "structures"), { recursive: true });
  const unzip = Bun.spawnSync({ cmd: ["unzip", "-q", "-o", join(bp, "structures.zip"), "-d", join(bpTo, "structures")] });
  if (unzip.exitCode !== 0) throw new Error(`unzipping the orbital structures failed: ${unzip.stderr.toString()}`);
  await cp(rp, join(worldDir, "resource_packs", "orbital_weapons_rp"), { recursive: true, filter: (path) => !path.endsWith(".md") });
  return { behaviour: { pack_id: b.uuid, version: b.version }, resource: { pack_id: r.uuid, version: r.version } };
}

/** The Farlands base's view of the map: the gate, where to aim, and what never to hit. */
export function farlandsConfigModule(
  gate: FarlandsGate,
  checkpoints: readonly PlacedCheckpoint[],
  purgatoryBox: { minX: number; maxX: number; minZ: number; maxZ: number },
): string {
  const landmarks = checkpoints
    .filter((c) => c.id !== "spawn" && c.id !== "purgatory")
    .map((c) => ({ name: c.name, x: Math.floor(c.stand.x), y: Math.floor(c.stand.y), z: Math.floor(c.stand.z) }));
  const zones = [
    { name: "The spawn meadow", x: OVERWORLD_SPAWN.x, z: OVERWORLD_SPAWN.z, radius: 60 },
    { name: "The Veil Castle", x: LANDMARKS.veilCastle.center.x, z: LANDMARKS.veilCastle.center.z, radius: 110 },
    { name: "Purgatory", box: purgatoryBox, margin: 40 },
    { name: "The map vault", x: -344, z: -344, radius: 24 },
    { name: "The Farlands gate", x: gate.pad.x, z: gate.pad.z, radius: 24 },
  ];
  return (
    "// Generated by src/build.ts - do not edit.\n" +
    `export const UNDERWORLD_PAD = ${JSON.stringify(gate.pad)};\n` +
    `export const UNDERWORLD_RETURN = ${JSON.stringify(gate.back)};\n` +
    `export const LANDMARKS = ${JSON.stringify(landmarks, null, 1)};\n` +
    `export const PROTECTED_ZONES = ${JSON.stringify(zones, null, 1)};\n`
  );
}

/**
 * Copy the embedded packs into the world folder and return their references.
 * The starter kit also gets its generated starter-chest function, placed at
 * `chest` (see `src/world/starter_chest.ts`).
 */
async function embedBehaviourPacks(
  worldDir: string,
  chest: BlockPos,
  checkpoints: readonly PlacedCheckpoint[],
): Promise<WorldPackReference[]> {
  const refs: WorldPackReference[] = [];
  for (const pack of EMBEDDED_BEHAVIOUR_PACKS) {
    const from = join(process.cwd(), "world-packs", pack.source);
    const to = join(worldDir, "behavior_packs", pack.folder);
    await cp(from, to, {
      recursive: true,
      filter: (path) => !path.endsWith(".md"),
    });
    if (pack.source === "starter-kit") {
      await writeFile(join(to, "functions", "starter_chest.mcfunction"), starterChestFunction(chest), "utf8");
    }
    refs.push(embeddedPackReference(pack.source));
  }
  // The escape script reads the wing's places from a generated file, so the
  // blocks and the script can never disagree about where anything is.
  await writeFile(
    join(worldDir, "behavior_packs", "underworld_purgatory_escape", "scripts", "layout.js"),
    escapeLayoutModule(),
    "utf8",
  );
  // Same for the checkpoints: the shrines and the script share one plan.
  await writeFile(
    join(worldDir, "behavior_packs", "underworld_checkpoints", "scripts", "checkpoints.js"),
    checkpointsModule(checkpoints),
    "utf8",
  );
  return refs;
}

function parseArgs(argv: string[]): BuildOptions {
  const options: BuildOptions = {
    worldName: "Underworld Simulator Remastered",
    subChunkVersion: CONFIG.subChunkVersion,
    zip: true,
  };
  for (const arg of argv) {
    if (arg.startsWith("--subchunk-version=")) {
      const value = Number(arg.slice("--subchunk-version=".length));
      options.subChunkVersion = value === 8 ? 8 : 9;
    } else if (arg === "--no-zip") {
      options.zip = false;
    } else if (arg.startsWith("--name=")) {
      options.worldName = arg.slice("--name=".length);
    }
  }
  return options;
}

/**
 * The Breach, a little above its surface: where the Underworld used to put new
 * players. They now start in the Overworld meadow (see `OVERWORLD_SPAWN`) and
 * cross the bridge to get here; this is kept for tools that want the Breach.
 */
export function breachSpawn(world: World): { x: number; y: number; z: number } {
  const x = 0;
  const z = 152;
  const surface = world.surfaceAt(x, z);
  return { x: x + 0.5, y: surface + 2, z: z + 0.5 };
}

async function listFilesRecursive(root: string): Promise<Array<{ path: string; data: Buffer }>> {
  const out: Array<{ path: string; data: Buffer }> = [];
  async function walk(dir: string): Promise<void> {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(full);
      } else {
        out.push({ path: relative(root, full).replace(/\\/g, "/"), data: await readFile(full) });
      }
    }
  }
  await walk(root);
  return out;
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  const started = performance.now();
  const log = (message: string) => {
    const seconds = ((performance.now() - started) / 1000).toFixed(1);
    console.log(`[${seconds}s] ${message}`);
  };

  const buildDir = join(process.cwd(), "build");
  const worldDir = join(buildDir, "world");
  const distDir = join(process.cwd(), "dist");
  // Start the world dir from scratch: the LevelDB writer opens an existing
  // database rather than recreating it, so a rebuild without clearing it would
  // merge stale subchunks into the new world. This dir is also the one
  // `inspect-world.ts` reads back and `.gitignore` ignores (`build/`).
  await rm(worldDir, { recursive: true, force: true });
  await mkdir(worldDir, { recursive: true });
  await mkdir(distDir, { recursive: true });
  await mkdir(join(process.cwd(), "docs"), { recursive: true });

  const { world, checkpoints } = buildSceneWorld(log);
  const farlandsGate = buildFarlandsGate(world);
  log(`Farlands gate at ${farlandsGate.pad.x} ${farlandsGate.pad.y} ${farlandsGate.pad.z}`);

  log("rendering map image...");
  const icon = renderMapImage(world, 768);
  await writeFile(join(process.cwd(), "docs", "map-preview.jpg"), icon);

  // New players start on the Overworld meadow's plaza: from there they choose
  // regular survival or the bridge straight into the Underworld.
  const spawn = { ...OVERWORLD_SPAWN };
  const levelDat = buildLevelDat({
    levelName: options.worldName,
    spawn,
    seed: String(CONFIG.seed),
  });
  await writeFile(join(worldDir, "level.dat"), levelDat);
  await writeFile(join(worldDir, "levelname.txt"), options.worldName, "utf8");
  await writeFile(join(worldDir, "world_icon.jpeg"), icon);
  // iOS Bedrock expects these files to exist; missing them can cause some
  // devices to reject the import outright. Every pack the world uses is built
  // into it (see `embedSoulKeepers` and `embedBehaviourPacks`), and these files
  // name them, so the Soul Keepers, the starter kit and Purgatory are all on
  // the moment the world opens.
  // The starter chest stands on the floor beside the spawn, in a spot it fits.
  const chest = findStarterChestSpot(spawn, (x, y, z) => world.get(x, y, z)?.name);
  log(`starter chest at ${chest.x} ${chest.y} ${chest.z}`);
  const soulKeepers = await embedSoulKeepers(worldDir);
  const behaviourPacks = [
    ...(soulKeepers.behaviour ? [soulKeepers.behaviour] : []),
    ...(await embedBehaviourPacks(worldDir, chest, checkpoints)),
  ];
  const orbital = await embedOrbitalWeapons(worldDir);
  if (orbital.behaviour) behaviourPacks.push(orbital.behaviour);
  const resourcePacks = [
    ...(soulKeepers.resource ? [soulKeepers.resource] : []),
    ...(orbital.resource ? [orbital.resource] : []),
  ];
  log(`world embeds ${behaviourPacks.length} behaviour / ${resourcePacks.length} resource pack(s)`);
  await writeFile(join(worldDir, "world_behavior_packs.json"), JSON.stringify(behaviourPacks), "utf8");
  await writeFile(join(worldDir, "world_resource_packs.json"), JSON.stringify(resourcePacks), "utf8");

  log("writing chunks to LevelDB...");
  const db = await BedrockWorldDb.open(join(worldDir, "db"));
  let chunkCount = 0;
  let subChunkCount = 0;
  const subChunkLevels = CONFIG.maxY >> 4;

  // Chunk metadata is identical for every chunk we write (one generated seed,
  // one base game version, nothing left to migrate), so the dictionary holds a
  // single entry that every chunk's MetaDataHash points at - which is exactly
  // how a real world de-duplicates it.
  const metaData = buildChunkMetaData({
    baseGameVersion: CONFIG.inventoryVersion,
    generationSeed: BigInt(CONFIG.seed),
    generatorType: 1,
    dimensionName: "Overworld",
    dimensionRange: { min: -64, max: 320 },
  });
  const metaDataHash = hashChunkMetaData(metaData);
  const blendingData = serializeBlendingData();
  await db.putMetaDataDictionary(serializeMetaDataDictionary([{ hash: metaDataHash, meta: metaData }]));

  let data3dCount = 0;
  for (const chunk of world.allChunks()) {
    chunkCount++;
    await db.putChunkVersion(chunk.cx, chunk.cz, CONFIG.chunkVersion);
    await db.putFinalizedState(chunk.cx, chunk.cz, 2);
    const heights = collectChunkHeights(
      (x, z) => world.surfaceAt(x, z),
      (x, z) => world.isLand(x, z),
      chunk.cx,
      chunk.cz,
    );
    await db.putData3D(chunk.cx, chunk.cz, serializeData3D(heights, world.chunkBiomes.get(`${chunk.cx},${chunk.cz}`)));
    await db.putMetaDataHash(chunk.cx, chunk.cz, metaDataHash);
    await db.putBlendingData(chunk.cx, chunk.cz, blendingData);
    await db.putActorDigestVersion(chunk.cx, chunk.cz, ACTOR_DIGEST_VERSION);
    data3dCount++;
    for (let subY = 0; subY <= subChunkLevels; subY++) {
      if (chunk.isSubChunkEmpty(subY)) continue;
      const slice = chunk.subChunkSlice(subY);
      const value = serializeSubChunk(slice.ids, slice.palette, {
        version: options.subChunkVersion,
        subChunkIndex: subY,
      });
      await db.putSubChunk(chunk.cx, chunk.cz, subY, value);
      subChunkCount++;
    }
  }

  for (let cx = REALM.minChunkX; cx <= REALM.maxChunkX; cx++) {
    for (let cz = REALM.minChunkZ; cz <= REALM.maxChunkZ; cz++) {
      if (world.chunk(cx, cz)) continue;
      await db.putChunkVersion(cx, cz, CONFIG.chunkVersion);
      await db.putFinalizedState(cx, cz, 2);
      const heights = collectChunkHeights(
        (x, z) => world.surfaceAt(x, z),
        (x, z) => world.isLand(x, z),
        cx,
        cz,
      );
      await db.putData3D(cx, cz, serializeData3D(heights));
      await db.putMetaDataHash(cx, cz, metaDataHash);
      await db.putBlendingData(cx, cz, blendingData);
      await db.putActorDigestVersion(cx, cz, ACTOR_DIGEST_VERSION);
      data3dCount++;
    }
  }
  log(`wrote Data3D + chunk metadata for ${data3dCount} chunks`);

  // Chests that ship full (the keeper's caches) need their block entity
  // written alongside the block, or the game hands the player an empty chest.
  const blockEntities = serializeBlockEntitiesByChunk(world.chests);
  // Joshua's redstone machines' block entities (hoppers, pistons, signs...).
  for (const e of world.rawBlockEntities) {
    const key = `${e.x >> 4},${e.z >> 4}`;
    const cur = blockEntities.get(key);
    blockEntities.set(key, { cx: e.x >> 4, cz: e.z >> 4, value: cur ? Buffer.concat([cur.value, e.nbt]) : e.nbt });
  }
  for (const { cx, cz, value } of blockEntities.values()) {
    await db.put(chunkKey(cx, cz, 0, CHUNK_TAG.BlockEntity), value);
  }
  log(`wrote ${world.chests.length} filled chest(s) in ${blockEntities.size} chunk(s)`);

  // The Underworld Map: painted, locked, and stored under its own map_<id> key.
  // Its item waits in the map vault chest (one of the chests above).
  await db.put(mapKey(), mapRecord(paintUnderworldMap(world, checkpoints)));
  log(`painted the Underworld Map (${checkpoints.length} checkpoints)`);

  // -- Purgatory: transplant the user's region east of nothing, west of the
  // realm, so the world reads OVERWORLD -> UNDERWORLD -> PURGATORY as one
  // continuous place. The Underworld generator is not involved here; the source
  // world's own subchunks are re-emitted at an offset (see world/purgatory.ts).
  log("transplanting purgatory...");
  const purgatory = loadPurgatoryRegion();
  const purgatoryByChunk = new Map(purgatory.chunks.map((chunk) => [`${chunk.cx},${chunk.cz}`, chunk] as const));
  let purgatoryChunks = 0;
  let purgatorySubChunks = 0;
  const emptyHeights = new Int16Array(256);
  for (let cx = purgatory.minCx; cx <= purgatory.maxCx; cx++) {
    for (let cz = purgatory.minCz; cz <= purgatory.maxCz; cz++) {
      const chunk = purgatoryByChunk.get(`${cx},${cz}`);
      await db.putChunkVersion(cx, cz, CONFIG.chunkVersion);
      await db.putFinalizedState(cx, cz, 2);
      await db.putData3D(cx, cz, serializeData3D(chunk ? chunk.heights : emptyHeights));
      await db.putMetaDataHash(cx, cz, metaDataHash);
      await db.putBlendingData(cx, cz, blendingData);
      await db.putActorDigestVersion(cx, cz, ACTOR_DIGEST_VERSION);
      data3dCount++;
      purgatoryChunks++;
      if (!chunk) continue;
      for (const subChunk of chunk.subChunks) {
        await db.putSubChunk(chunk.cx, chunk.cz, subChunk.subY, subChunk.value);
        purgatorySubChunks++;
      }
    }
  }
  log(
    `transplanted purgatory: ${purgatoryChunks} chunks, ${purgatorySubChunks} subchunks ` +
      `(cx ${purgatory.minCx}..${purgatory.maxCx}, cz ${purgatory.minCz}..${purgatory.maxCz})`,
  );
  // The source's own block entities: bed colours, chest contents, sign text.
  let blockEntityCount = 0;
  for (const entry of purgatory.blockEntities) {
    const key = Buffer.alloc(9);
    key.writeInt32LE(entry.cx, 0);
    key.writeInt32LE(entry.cz, 4);
    key.writeUInt8(0x31, 8);
    await db.put(key, entry.value);
    blockEntityCount += entry.count;
  }
  log(`carried over ${blockEntityCount} purgatory block entities (beds, chests, signs, ...)`);
  log(`built the purgatory escape wing: ${purgatory.escapePlaced} blocks`);
  const purgatoryBox = {
    minX: purgatory.minCx * 16,
    maxX: purgatory.maxCx * 16 + 15,
    minZ: purgatory.minCz * 16,
    maxZ: purgatory.maxCz * 16 + 15,
  };
  if (orbital.behaviour) {
    await writeFile(
      join(worldDir, "behavior_packs", "orbital_weapons_bp", "scripts", "farlands_config.js"),
      farlandsConfigModule(farlandsGate, checkpoints, purgatoryBox),
      "utf8",
    );
    log(`orbital weapons: Farlands config written (Purgatory protected ${JSON.stringify(purgatoryBox)})`);
  }
  log(`lit the purgatory's unlit rooms: ${purgatory.lampsPlaced} ceiling lamps`);
  log(`raised the purgatory office beacon: ${purgatory.beaconCourses} courses of glass`);

  // -- The Overworld Gate meadow: hand-built plains chunks south of the realm,
  // with the spawn plaza and the bridgehead. Natural terrain generates round it.
  log("building the overworld spawn meadow...");
  const meadow = buildMeadow();
  let meadowSubChunks = 0;
  for (const chunk of meadow.chunks) {
    await db.putChunkVersion(chunk.cx, chunk.cz, CONFIG.chunkVersion);
    await db.putFinalizedState(chunk.cx, chunk.cz, 2);
    await db.putData3D(chunk.cx, chunk.cz, serializeData3D(chunk.heights, MEADOW_BIOME_ID));
    await db.putMetaDataHash(chunk.cx, chunk.cz, metaDataHash);
    await db.putBlendingData(chunk.cx, chunk.cz, blendingData);
    await db.putActorDigestVersion(chunk.cx, chunk.cz, ACTOR_DIGEST_VERSION);
    for (const sub of chunk.subChunks) {
      await db.putSubChunk(chunk.cx, chunk.cz, sub.subY, sub.value);
      meadowSubChunks++;
    }
  }
  log(`overworld meadow: ${meadow.chunks.length} chunks, ${meadowSubChunks} subchunks, ${meadow.trees} trees, ${meadow.ores} ore blocks`);

  await db.put(Buffer.from("game_flatworldlayers", "utf8"), Buffer.from("[]", "utf8"));
  await db.compactAll();
  await db.close();
  log(`wrote ${chunkCount} chunks (${subChunkCount} subchunks) over ${CHUNKS_X}x${CHUNKS_Z} chunks`);

  if (!options.zip) {
    log("done (no zip requested)");
    return;
  }

  log("packing .mcworld...");
  const files = await listFilesRecursive(worldDir);
  const zip = new ZipWriter();
  for (const file of files) zip.addFile(file.path, file.data);
  const archive = zip.finish();
  const outPath = join(distDir, `${options.worldName.replace(/\s+/g, "-")}.mcworld`);
  await writeFile(outPath, archive);

  const dbSize = (await listFilesRecursive(join(worldDir, "db"))).reduce((sum, f) => sum + f.data.length, 0);
  const archiveStats = await stat(outPath);
  log(
    `wrote ${outPath}\n           db ${(dbSize / 1024 / 1024).toFixed(2)} MB -> ` +
      `${(archiveStats.size / 1024 / 1024).toFixed(2)} MB .mcworld`,
  );
  log("build complete");
}

await main();
