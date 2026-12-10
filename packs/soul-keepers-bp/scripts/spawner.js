// Soul Keepers natural spawner.
// Every 10 seconds, around each player, try to place one hostile Soul Keeper on a dark
// Underworld floor block 20-40 blocks away. Done in script because the map's own
// level.dat turns doMobSpawning off and its biome (soulsand_valley in the Overworld)
// gives vanilla spawning nothing to work with.
import { world, system } from "@minecraft/server";
import "./landmarks.js"; // v1.0.7: fixed Soul Keeper posts at the landmarks
import "./combat.js"; // v1.1.0: fire and wither on hit

// No random keepers in the friendly places: the Overworld meadow and bridge, the
// Breach, the Veil Castle and its Portal Lobby, the Glassworks and the Abandoned Village.
// [x1, z1, x2, z2]
const SAFE_ZONES = [
  [-128, 182, 16, 460],   // spawn meadow, bridge and the Breach's south edge
  [-34, 118, 34, 182],    // The Breach
  [-235, 88, -125, 178],  // Veil Castle + Portal Lobby
  [150, 188, 226, 264],   // Glassworks
  [84, -192, 154, -150],  // Abandoned Village
];
function inSafeZone(x, z) {
  return SAFE_ZONES.some(([x1, z1, x2, z2]) => x >= x1 - 8 && x <= x2 + 8 && z >= z1 - 8 && z <= z2 + 8);
}

const FLOOR = new Set([
  "minecraft:deepslate", "minecraft:cobbled_deepslate", "minecraft:polished_deepslate",
  "minecraft:deepslate_bricks", "minecraft:deepslate_tiles", "minecraft:blackstone",
  "minecraft:polished_blackstone", "minecraft:polished_blackstone_bricks", "minecraft:basalt",
  "minecraft:smooth_basalt", "minecraft:soul_soil", "minecraft:soul_sand", "minecraft:sculk",
  "minecraft:obsidian",
]);
const MOBS = [
  { id: "soulkeepers:soul_keeper_zombie", weight: 40, height: 3 },
  { id: "soulkeepers:soul_keeper_skeleton", weight: 40, height: 3 },
  { id: "soulkeepers:ashen_blaze", weight: 20, height: 3 },
];
const INTERVAL_TICKS = 200;   // 10 s
const MAX_NEARBY = 6;         // hostile keepers within 48 blocks of the player
const MIN_DIST = 20, MAX_DIST = 40;
const MAX_LIGHT = 7;

function pickMob() {
  let r = Math.random() * MOBS.reduce((s, m) => s + m.weight, 0);
  for (const m of MOBS) { if ((r -= m.weight) < 0) return m; }
  return MOBS[0];
}

function isAir(dim, x, y, z) {
  try { const b = dim.getBlock({ x, y, z }); return !!b && b.isAir; } catch { return false; }
}

function lightAt(dim, loc) {
  try { if (typeof dim.getLightLevel === "function") return dim.getLightLevel(loc); } catch {}
  return 0; // API not available: the Underworld is permanently night, so assume dark
}

function findSpot(dim, px, py, pz, height) {
  const a = Math.random() * Math.PI * 2;
  const d = MIN_DIST + Math.random() * (MAX_DIST - MIN_DIST);
  const x = Math.floor(px + Math.cos(a) * d), z = Math.floor(pz + Math.sin(a) * d);
  if (inSafeZone(x, z)) return undefined;
  // scan from 16 above the player down to 24 below for floor + headroom
  for (let y = Math.floor(py) + 16; y >= Math.floor(py) - 24; y--) {
    let floor;
    try { floor = dim.getBlock({ x, y, z }); } catch { return undefined; }
    if (!floor || !FLOOR.has(floor.typeId)) continue;
    let clear = true;
    for (let h = 1; h <= height; h++) if (!isAir(dim, x, y + h, z)) { clear = false; break; }
    if (!clear) continue;
    const loc = { x: x + 0.5, y: y + 1, z: z + 0.5 };
    if (lightAt(dim, loc) > MAX_LIGHT) return undefined;
    return loc;
  }
  return undefined;
}

system.runInterval(() => {
  if (world.getDifficulty && String(world.getDifficulty()).toLowerCase() === "peaceful") return;
  for (const player of world.getAllPlayers()) {
    try {
      const dim = player.dimension;
      const p = player.location;
      const nearby = dim.getEntities({ location: p, maxDistance: 48, families: ["soul_keeper", "monster"] })
        .filter((e) => e.typeId !== "soulkeepers:soul_keeper_trader").length;
      if (nearby >= MAX_NEARBY) continue;
      const mob = pickMob();
      const spot = findSpot(dim, p.x, p.y, p.z, mob.height);
      if (spot) dim.spawnEntity(mob.id, spot);
    } catch { /* chunk not loaded or player leaving: try again next round */ }
  }
}, INTERVAL_TICKS);
