// Soul Keepers landmark posts (v1.0.7).
// Every Soul Keeper type has fixed posts at the Underworld landmarks that suit it:
//   Bruisers guard gates and yards, Archers stand on towers and walls,
//   Ashen Blazes haunt the Ashen Reaches, the Splice forge and the End Ruin,
//   Keeper traders keep shop at the Glassworks, the Abandoned Village and the Portal Lobby
//   (the Veil Castle's stalls are run by functions/castle_traders.mcfunction).
// A post is only checked while a player is within ACTIVE_RANGE, so its chunk is loaded.
// A missing guard comes back RESPAWN_TICKS after it was last seen, so a cleared
// landmark stays clear for a while. Guards that wander off are walked back (teleported)
// when no player is close to them. Positions were measured on the built map
// (unstable-underworld-bedrock, scene.ts) and stand on a solid floor with head room.
import { world, system } from "@minecraft/server";

const KINDS = {
  z: { id: "soulkeepers:soul_keeper_zombie", respawn: 3600 },   // Bruiser, 3 min
  s: { id: "soulkeepers:soul_keeper_skeleton", respawn: 3600 }, // Archer, 3 min
  b: { id: "soulkeepers:ashen_blaze", respawn: 3600 },          // Ashen Blaze, 3 min
  t: { id: "soulkeepers:soul_keeper_trader", respawn: 600 },    // Keeper trader, 30 s
};

export const POSTS = [
  { id: "center_gate_w", kind: "z", x: -4, y: 47, z: -16 },
  { id: "center_gate_e", kind: "z", x: 4, y: 47, z: -16 },
  { id: "center_tower_nw", kind: "s", x: -17, y: 73, z: 22 },
  { id: "center_tower_ne", kind: "s", x: 17, y: 73, z: 21 },
  { id: "center_tower_sw", kind: "s", x: -17, y: 73, z: 57 },
  { id: "center_tower_se", kind: "s", x: 17, y: 73, z: 57 },
  { id: "ruined_gate", kind: "z", x: 63, y: 52, z: 120 },
  { id: "ruined_wall", kind: "s", x: 62, y: 65, z: 141 },
  { id: "fields_tower", kind: "s", x: 110, y: 62, z: 19 },
  { id: "fields_gate", kind: "z", x: 111, y: 48, z: -33 },
  { id: "ashen_1", kind: "b", x: 109, y: 61, z: 120 },
  { id: "ashen_2", kind: "b", x: 129, y: 63, z: 140 },
  { id: "ashen_island", kind: "b", x: 165, y: 70, z: 170 },
  { id: "grave_gate", kind: "z", x: -61, y: 54, z: -114 },
  { id: "grave_yard", kind: "z", x: -50, y: 53, z: -70 },
  { id: "grave_crypt", kind: "s", x: -60, y: 60, z: -80 },
  { id: "ruins_viaduct", kind: "s", x: 42, y: 66, z: -31 },
  { id: "ruins_floor", kind: "z", x: 39, y: 52, z: -59 },
  { id: "maze_cross", kind: "z", x: 122, y: 61, z: -128 },
  { id: "maze_mouth", kind: "z", x: 91, y: 61, z: -131 },
  { id: "maze_ridge", kind: "s", x: 82, y: 72, z: -127 },
  { id: "village_trader_1", kind: "t", x: 115, y: 52, z: -178 },
  { id: "village_trader_2", kind: "t", x: 123, y: 52, z: -174 },
  { id: "frost_1", kind: "s", x: -60, y: 44, z: 164 },
  { id: "frost_2", kind: "s", x: -70, y: 44, z: 174 },
  { id: "tomb_gate", kind: "z", x: -161, y: 39, z: -100 },
  { id: "tomb_pit", kind: "z", x: -152, y: 39, z: -76 },
  { id: "citadel_roof_w", kind: "s", x: -177, y: 87, z: 20 },
  { id: "citadel_roof_e", kind: "s", x: -139, y: 87, z: 59 },
  { id: "citadel_gate", kind: "z", x: -124, y: 56, z: 39 },
  { id: "lobby_trader", kind: "t", x: -221, y: 47, z: 140 },
  { id: "glassworks_trader_1", kind: "t", x: 184, y: 51, z: 222 },
  { id: "glassworks_trader_2", kind: "t", x: 192, y: 51, z: 230 },
  { id: "gates_1", kind: "z", x: 239, y: 47, z: -119 },
  { id: "gates_2", kind: "z", x: 264, y: 47, z: -110 },
  { id: "splice_forge", kind: "b", x: 193, y: 47, z: -16 },
  { id: "cathedral_tower_w", kind: "s", x: -154, y: 85, z: -203 },
  { id: "cathedral_tower_e", kind: "s", x: -129, y: 81, z: -202 },
  { id: "cathedral_nave", kind: "z", x: -134, y: 50, z: -174 },
  { id: "grove_tree", kind: "s", x: 56, y: 84, z: -230 },
  { id: "city_bridge", kind: "z", x: 238, y: 45, z: 254 },
  { id: "city_plate", kind: "z", x: 270, y: 47, z: 290 },
  { id: "end_gate", kind: "z", x: -247, y: 52, z: -214 },
  { id: "end_pillar", kind: "s", x: -253, y: 77, z: -171 },
  { id: "end_portal", kind: "b", x: -245, y: 51, z: -168 }
];

const ACTIVE_RANGE = 48;   // a player this close wakes the post up
const LEASH = 18;          // guard further than this from its post...
const LEASH_CLEAR = 16;    // ...with no player this close to it is sent back
const CHECK_TICKS = 40;    // 2 s

const missingSince = new Map(); // post id -> tick the post was first seen empty
const filledOnce = new Set();   // posts filled at least once since the world loaded

function dist2(a, b) { const dx = a.x - b.x, dy = a.y - b.y, dz = a.z - b.z; return dx * dx + dy * dy + dz * dz; }

function tagFor(post) { return "sk_post_" + post.id; }

function chunkLoaded(dim, p) {
  try { return !!dim.getBlock({ x: p.x, y: p.y, z: p.z }); } catch { return false; }
}

function fill(dim, post) {
  const kind = KINDS[post.kind];
  const e = dim.spawnEntity(kind.id, { x: post.x + 0.5, y: post.y, z: post.z + 0.5 });
  e.addTag(tagFor(post));
  e.addTag("sk_landmark");
  if (post.kind === "t") { try { e.triggerEvent("soulkeepers:become_stall_keeper"); } catch {} }
  filledOnce.add(post.id);
}

function tick() {
  const dim = world.getDimension("overworld");
  const players = world.getAllPlayers().filter((p) => p.dimension.id === dim.id);
  if (!players.length) return;
  const peaceful = world.getDifficulty && String(world.getDifficulty()).toLowerCase() === "peaceful";
  const now = system.currentTick;
  for (const post of POSTS) {
    try {
      const home = { x: post.x + 0.5, y: post.y, z: post.z + 0.5 };
      if (!players.some((p) => dist2(p.location, home) <= ACTIVE_RANGE * ACTIVE_RANGE)) continue;
      if (!chunkLoaded(dim, home)) continue;
      const kind = KINDS[post.kind];
      const found = dim.getEntities({ type: kind.id, tags: [tagFor(post)] });
      if (found.length === 0) {
        if (peaceful && post.kind !== "t") continue;
        // First visit since load: fill straight away. Afterwards wait out the respawn delay.
        if (!filledOnce.has(post.id)) { fill(dim, post); continue; }
        if (!missingSince.has(post.id)) missingSince.set(post.id, now);
        if (now - missingSince.get(post.id) >= kind.respawn) { missingSince.delete(post.id); fill(dim, post); }
        continue;
      }
      missingSince.delete(post.id);
      filledOnce.add(post.id);
      for (let i = 1; i < found.length; i++) found[i].remove(); // never more than one per post
      const guard = found[0];
      if (dist2(guard.location, home) > LEASH * LEASH &&
          !players.some((p) => dist2(p.location, guard.location) <= LEASH_CLEAR * LEASH_CLEAR)) {
        guard.teleport(home);
      }
    } catch { /* chunk unloading or entity gone mid-check: try again next round */ }
  }
}

system.runInterval(tick, CHECK_TICKS);
