/**
 * level.dat construction.
 *
 * `level.dat` is an 8 byte header (u32 LE storage version = 10, u32 LE payload
 * length) followed by uncompressed little-endian NBT. `Generator: 1` is
 * Bedrock's *infinite* generator, so the game grows ordinary Overworld terrain
 * in every chunk the build does not write (the air-only flat layer is only
 * used by the flat generator). The realm's own chunks are all written, so the
 * Underworld still floats over its void; the Overworld spawn meadow sits just
 * south of it with the bridge across (see world/overworld_gate.ts).
 *
 * Game rules are normal survival (Survival mode, drops, mobs, day and night):
 * chosen for regular gameplay at the Overworld spawn, and world-wide.
 *
 * Version stamps (InventoryVersion, MinimumCompatibleClientVersion,
 * NetworkVersion, lastOpenedWithVersion) mirror an iPhone Bedrock 1.26.51
 * export so the packaged world imports without an "older world" prompt.
 */

import nbt from "prismarine-nbt";
import { CONFIG } from "../world/config.ts";

export interface LevelDatOptions {
  levelName: string;
  spawn: { x: number; y: number; z: number };
  seed: string;
  /** Unix seconds. */
  lastPlayed?: number;
  /** void = the air-only superflat preset (matches "fractures to void"). */
  flatWorld?: boolean;
}

/** Game rules written to level.dat; Bedrock stores each rule as a root Int tag. */
const GAME_RULES: Record<string, number> = {
  commandblockoutput: 0,
  dodaylightcycle: 1, // normal days and nights (Joshua chose survival rules, Dec 2026)
  doentitydrops: 1,
  dofiretick: 1,
  dolimitedcrafting: 0,
  domobloot: 1,
  domobspawning: 1, // regular survival: mobs spawn, at the meadow and in the Underworld
  dotiledrops: 1, // broken blocks drop items, so survival works
  doweathercycle: 1,
  drowningdamage: 1,
  falldamage: 1,
  firedamage: 1,
  keepinventory: 0,
  mobgriefing: 1,
  naturalregeneration: 1,
  playerssleepingpercentage: 100,
  pvp: 1,
  randomtickspeed: 3,
  sendcommandfeedback: 1,
  showcoordinates: 0, // canon: "in the Underworld coordinates are broken"
  showdeathmessages: 1,
  showtags: 1,
  spawnradius: 2,
  tntexplodes: 1,
};

/** Game rules that hold a number; every other rule is an on/off Byte. */
const NUMERIC_GAME_RULES = new Set(["randomtickspeed", "spawnradius", "playerssleepingpercentage", "functioncommandlimit", "maxcommandchainlength"]);

type NbtTag = { type: string; value: unknown };

export function buildLevelDatNbt(opts: LevelDatOptions): nbt.NBT {
  const lastPlayed = opts.lastPlayed ?? Math.floor(Date.now() / 1000);
  const flatLayers = JSON.stringify({
    biome_id: 1,
    block_layers:
      opts.flatWorld === false
        ? [{ block_name: "minecraft:deepslate", count: 1 }]
        : [{ block_name: "minecraft:air", count: 1 }],
    encoding_version: 6,
    structure_options: null,
  });

  const entries: Record<string, NbtTag> = {
    StorageVersion: nbt.int(10),
    LevelName: nbt.string(opts.levelName),
    GameType: nbt.int(0), // Survival: players start at the Overworld meadow
    Generator: nbt.int(1), // infinite / superflat base; flat layers stay air-only
    FlatWorldLayers: nbt.string(flatLayers),
    RandomSeed: nbt.long(BigInt(CONFIG.seed)),
    LevelSeed: nbt.string(opts.seed),
    LastPlayed: nbt.long(BigInt(lastPlayed)),
    Time: nbt.long(1000n), // morning at the spawn meadow; the day cycle runs from here
    DayCycleStopTime: nbt.int(-1), // -1 = the cycle is not stopped
    currentTick: nbt.long(0n),
    SpawnX: nbt.int(opts.spawn.x),
    SpawnY: nbt.int(opts.spawn.y),
    SpawnZ: nbt.int(opts.spawn.z),
    spawnMobs: nbt.byte(1), // a fresh 1.26 world carries this beside the domobspawning rule
    Difficulty: nbt.int(2), // capital D: the key the game actually reads (Normal: Joshua found Easy mobs harmless)
    spawnV1: nbt.int(1),
    hasBeenLoadedInCreative: nbt.byte(1),
    commandsEnabled: nbt.byte(1),
    immutableWorld: nbt.byte(0),
    startWithMapEnabled: nbt.byte(0),
    texturePacksRequired: nbt.byte(0),
    isFromLockedTemplate: nbt.byte(0),
    isFromWorldTemplate: nbt.byte(0),
    isWorldTemplateOptionLocked: nbt.byte(0),
    ConfirmedPlatformLockedContent: nbt.byte(0),
    EducationFeaturesEnabled: nbt.int(0),
    lanternLevel: nbt.int(0),
    lightningLevel: nbt.float(0),
    rainLevel: nbt.float(0),
    NetherScale: nbt.int(8),
    limitedWorldOriginX: nbt.int(opts.spawn.x),
    limitedWorldOriginY: nbt.int(80),
    limitedWorldOriginZ: nbt.int(opts.spawn.z),
    NetherWorldType: nbt.int(0),
    MultiplayerGame: nbt.byte(1),
    MultiplayerGameIntent: nbt.byte(1),
    LANBroadcast: nbt.byte(1),
    LANBroadcastIntent: nbt.byte(1),
    PlatformBroadcastIntent: nbt.int(1),
    XBLBroadcastIntent: nbt.int(1),
    worldStartCount: nbt.long(0n),
    MinimumCompatibleClientVersion: nbt.list(nbt.int(CONFIG.minimumClientVersion)),
    // Matches the iPhone export: [1, 26, 51, 1, 0].
    lastOpenedWithVersion: nbt.list(nbt.int([1, 26, 51, 1, 0])),
    InventoryVersion: nbt.string(CONFIG.inventoryVersion),
    NetworkVersion: nbt.int(CONFIG.networkVersion),
    WorldVersion: nbt.int(1),
    Platform: nbt.int(2),
    prid: nbt.string(""),
    world_policies: nbt.comp({}),
    experiments: nbt.comp({ experiments_ever_used: nbt.byte(0), saved_with_toggled_experiments: nbt.byte(0) }),
    abilities: nbt.comp({
      attackmobs: nbt.byte(1),
      attackplayers: nbt.byte(1),
      build: nbt.byte(1),
      doorsandswitches: nbt.byte(1),
      flying: nbt.byte(0),
      flySpeed: nbt.float(0.05),
      instabuild: nbt.byte(0),
      invulnerable: nbt.byte(0),
      lightning: nbt.byte(0),
      mayfly: nbt.byte(0),
      mine: nbt.byte(1),
      op: nbt.byte(1),
      opencontainers: nbt.byte(1),
      permissionsLevel: nbt.int(2),
      playerPermissionsLevel: nbt.int(1),
      teleport: nbt.byte(1),
      walkSpeed: nbt.float(0.1),
    }),
  };

  // Bedrock stores on/off game rules as Byte tags and numeric ones as Int.
  // Written as Int, an on/off rule is not read at all and the game treats it as
  // off - which is how every rule in this world (drops, mob loot, fall damage,
  // pvp...) came out false on a 1.26 server whatever this table said.
  for (const [rule, value] of Object.entries(GAME_RULES)) {
    entries[rule] = NUMERIC_GAME_RULES.has(rule) ? nbt.int(value) : nbt.byte(value);
  }

  return { type: "compound", name: "", value: entries as unknown as nbt.NBT["value"] } as nbt.NBT;
}

export function buildLevelDat(opts: LevelDatOptions): Buffer {
  const payload = nbt.writeUncompressed(buildLevelDatNbt(opts), "little");
  const header = Buffer.alloc(8);
  header.writeUInt32LE(10, 0); // storage version
  header.writeUInt32LE(payload.length, 4);
  return Buffer.concat([header, payload]);
}

/** Parse a level.dat back into NBT (used by the verifier). */
export async function parseLevelDat(
  buffer: Buffer,
): Promise<{ storageVersion: number; length: number; data: nbt.NBT }> {
  const storageVersion = buffer.readUInt32LE(0);
  const length = buffer.readUInt32LE(4);
  const parsed = await nbt.parse(buffer.subarray(8, 8 + length), "little");
  return { storageVersion, length, data: parsed.parsed };
}
