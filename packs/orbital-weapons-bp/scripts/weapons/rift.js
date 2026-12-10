// OMEGA RIFT CANNON payload: the target is turned into the Nether.
//
// A sphere 41 blocks across is rewritten from the centre outwards, block by
// block, by what each block is: grass becomes nylium, dirt soul soil, stone
// netherrack, trees become crimson and warped stems with wart-block crowns,
// ores become nether gold, quartz and (diamonds) ancient debris, water boils
// away, houses become nether brick. Then a real nether portal tears open in
// the middle and the Nether's mobs come through it. Everything is backed up
// first: Remote → Orbital strikes → Repair puts it all back.
import { BlockPermutation, system } from "@minecraft/server";
import { PROTECTED, inBox, saveArea } from "../strikes.js";
import { getCannons } from "../store.js";

export const RIFT = { r: 20, perTick: 320, mobEvery: 12 };

/** What comes through the breach, in order. */
export const BREACH_MOBS = [
  "minecraft:blaze", "minecraft:zombie_pigman", "minecraft:magma_cube", "minecraft:wither_skeleton",
  "minecraft:ghast", "minecraft:blaze", "minecraft:piglin_brute", "minecraft:hoglin", "minecraft:zombie_pigman",
  "minecraft:magma_cube", "minecraft:wither_skeleton", "minecraft:blaze", "minecraft:ghast", "minecraft:piglin_brute",
  "minecraft:hoglin", "minecraft:wither_skeleton", "minecraft:magma_cube", "minecraft:blaze",
];

function safe(fn) {
  try {
    return fn();
  } catch {
    return undefined;
  }
}

const TWO_TALL = /^(tall_grass|large_fern|sunflower|lilac|rose_bush|peony|tall_seagrass|pitcher_plant|double_plant)$/;
const FLOWER = /^(short_grass|grass|fern|dandelion|poppy|blue_orchid|allium|azure_bluet|.*_tulip|oxeye_daisy|cornflower|lily_of_the_valley|red_flower|yellow_flower|pink_petals|torchflower|deadbush|dead_bush|sweet_berry_bush)$/;

/**
 * The Nether version of a block (undefined = leave it). `side` picks crimson
 * (true) or warped (false); `roll` is a random number for ores and specks.
 */
export function netherOf(id, side, roll = Math.random()) {
  const n = id.replace("minecraft:", "");
  const c = (crimson, warped) => `minecraft:${side ? crimson : warped}`;
  if (/^(water|flowing_water|ice|packed_ice|blue_ice|frosted_ice|snow|snow_layer|powder_snow|kelp|seagrass|.*coral.*|lily_pad|waterlily|bubble_column)$/.test(n))
    return "minecraft:air";
  if (TWO_TALL.test(n)) return "minecraft:air";
  if (/(^|_)(log|wood)$/.test(n) && !/crimson|warped/.test(n)) return c("crimson_stem", "warped_stem");
  if (/leaves$/.test(n)) return roll < 0.08 ? "minecraft:shroomlight" : c("nether_wart_block", "warped_wart_block");
  if (/^(grass_block|mycelium|podzol|moss_block|grass_path|dirt_path)$/.test(n)) return c("crimson_nylium", "warped_nylium");
  if (/^(dirt|coarse_dirt|rooted_dirt|dirt_with_roots|farmland|mud|clay|muddy_mangrove_roots|moss_carpet)$/.test(n))
    return n === "moss_carpet" ? "minecraft:air" : "minecraft:soul_soil";
  if (/^(sand|red_sand|suspicious_sand)$/.test(n)) return "minecraft:soul_sand";
  if (/^(sandstone|red_sandstone|smooth_sandstone|cut_sandstone)$/.test(n)) return "minecraft:basalt";
  if (/diamond_ore$/.test(n)) return "minecraft:ancient_debris";
  if (/gold_ore$/.test(n)) return "minecraft:nether_gold_ore";
  if (/_ore$/.test(n) && n !== "quartz_ore" && n !== "nether_gold_ore") return "minecraft:quartz_ore";
  if (/^(stone|granite|diorite|andesite|tuff|calcite|dripstone_block|terracotta|.*_terracotta|hardened_clay|stained_hardened_clay)$/.test(n))
    return roll < 0.025 ? "minecraft:glowstone" : roll < 0.06 ? "minecraft:magma" : "minecraft:netherrack";
  if (/^(cobblestone|mossy_cobblestone|deepslate|cobbled_deepslate|polished_deepslate|gravel)$/.test(n)) return "minecraft:blackstone";
  if (/^(stone_bricks|mossy_stone_bricks|cracked_stone_bricks|chiseled_stone_bricks|stonebrick|deepslate_bricks|deepslate_tiles)$/.test(n))
    return "minecraft:nether_brick";
  if (n === "brick_block" || n === "bricks") return "minecraft:red_nether_brick";
  if (/_planks$/.test(n) && !/crimson|warped/.test(n)) return c("crimson_planks", "warped_planks");
  if (/sapling$/.test(n)) return c("crimson_fungus", "warped_fungus");
  if (FLOWER.test(n)) return c("crimson_roots", "warped_roots");
  return undefined;
}

/** Every new block id netherOf can produce (checked against the game's block list by the tests). */
export const NETHER_BLOCKS = [
  "minecraft:air", "minecraft:crimson_stem", "minecraft:warped_stem", "minecraft:shroomlight", "minecraft:nether_wart_block",
  "minecraft:warped_wart_block", "minecraft:crimson_nylium", "minecraft:warped_nylium", "minecraft:soul_soil", "minecraft:soul_sand",
  "minecraft:basalt", "minecraft:ancient_debris", "minecraft:nether_gold_ore", "minecraft:quartz_ore", "minecraft:glowstone",
  "minecraft:magma", "minecraft:netherrack", "minecraft:blackstone", "minecraft:nether_brick", "minecraft:red_nether_brick",
  "minecraft:crimson_planks", "minecraft:warped_planks", "minecraft:crimson_fungus", "minecraft:warped_fungus",
  "minecraft:crimson_roots", "minecraft:warped_roots", "minecraft:fire", "minecraft:soul_fire", "minecraft:obsidian", "minecraft:portal",
];

/** Set a block, keeping its log direction when it becomes a stem. */
function convert(b, to) {
  if (/_stem$/.test(to)) {
    const axis = safe(() => b.permutation.getState("pillar_axis"));
    if (axis !== undefined && safe(() => (b.setPermutation(BlockPermutation.resolve(to, { pillar_axis: axis })), true))) return true;
  }
  return safe(() => (b.setType(to), true)) ?? false;
}

/**
 * Open the rift at `g` (the ground at the target).
 * @param {(msg: string) => void} report
 * @param {() => void} end called when the breach is fully open
 */
export function riftPayload(dim, g, report, end) {
  const R = RIFT.r;
  const c = { x: Math.floor(g.x), y: Math.floor(g.y), z: Math.floor(g.z) };
  const boxes = safe(() => getCannons().filter((f) => f.box && f.dim === dim.id).map((f) => f.box)) ?? [];
  const isProtected = (p) => boxes.some((b) => inBox(p, b));
  const P = (id, q) => safe(() => dim.spawnParticle(id, q));
  const S = (id, opts) => safe(() => dim.playSound(id, c, opts));

  const saved = saveArea(dim, { x: c.x - R - 1, y: c.y - R - 1, z: c.z - R - 1 }, { x: c.x + R + 1, y: c.y + R + 1, z: c.z + R + 1 }, "Rift", c);
  if (!saved) report("§eRIFT: couldn't save a backup first, so this one can't be repaired.");

  // Every block in the sphere, nearest first: the Nether spreads outwards.
  const cells = [];
  for (let dx = -R; dx <= R; dx++)
    for (let dy = -R; dy <= R; dy++)
      for (let dz = -R; dz <= R; dz++) {
        const d = Math.hypot(dx, dy, dz);
        if (d <= R) cells.push({ d, x: c.x + dx, y: c.y + dy, z: c.z + dz });
      }
  cells.sort((a, b) => a.d - b.d);

  let next = 0;
  let changed = 0;
  let t = 0;
  S("ambient.weather.thunder", { volume: 16, pitch: 0.4 });
  S("mob.ghast.scream", { volume: 16, pitch: 0.5 });
  const spread = system.runInterval(() => {
    t++;
    const front = [];
    for (let k = 0; k < RIFT.perTick && next < cells.length; k++) {
      const cell = cells[next++];
      if (isProtected(cell)) continue;
      const b = safe(() => dim.getBlock(cell));
      if (!b || b.isAir || PROTECTED.test(b.typeId.replace(/water|lava/, ""))) continue;
      if (safe(() => b.getComponent("minecraft:inventory"))) continue;
      // Crimson on one side, warped on the other, with a ragged border.
      const side = Math.sin(Math.atan2(cell.z - c.z, cell.x - c.x) * 2 + cell.d * 0.35) > 0;
      const roll = Math.random();
      const to = netherOf(b.typeId, side, roll);
      if (!to || to === b.typeId || !convert(b, to)) continue;
      changed++;
      if (front.length < 10 && Math.random() < 0.2) front.push(cell);
      // Dress the new surface: roots and fungi on nylium, fire on netherrack.
      if (/nylium|netherrack|soul_s/.test(to)) {
        const up = safe(() => dim.getBlock({ x: cell.x, y: cell.y + 1, z: cell.z }));
        if (up?.isAir) {
          const r2 = Math.random();
          const deco = /nylium/.test(to)
            ? r2 < 0.1 ? (side ? "minecraft:crimson_roots" : "minecraft:warped_roots") : r2 < 0.14 ? (side ? "minecraft:crimson_fungus" : "minecraft:warped_fungus") : undefined
            : /netherrack/.test(to) ? (r2 < 0.05 ? "minecraft:fire" : undefined)
              : r2 < 0.05 ? "minecraft:soul_fire" : undefined;
          if (deco) safe(() => up.setType(deco));
        }
      }
    }
    for (const f of front) {
      P("minecraft:lava_particle", { x: f.x + 0.5, y: f.y + 1, z: f.z + 0.5 });
      P("minecraft:basic_flame_particle", { x: f.x + 0.5, y: f.y + 1, z: f.z + 0.5 });
    }
    if (t % 10 === 0) S("mob.ghast.moan", { volume: 12, pitch: 0.5 + Math.random() * 0.3 });
    if (next >= cells.length) {
      system.clearRun(spread);
      breach();
    }
  }, 1);

  // A real nether portal tears open in the middle, and the Nether comes through.
  const breach = () => {
    const fx = c.x - 1; // interior x fx..fx+1, y c.y..c.y+2, plane z = c.z
    for (let x = fx - 1; x <= fx + 2; x++)
      for (let y = c.y - 1; y <= c.y + 3; y++) {
        const inside = x >= fx && x <= fx + 1 && y >= c.y && y <= c.y + 2;
        if (!inside) safe(() => dim.getBlock({ x, y, z: c.z })?.setType("minecraft:obsidian"));
      }
    // Clear a doorway either side so things can come out.
    for (const dz of [-1, 1])
      for (let x = fx; x <= fx + 1; x++)
        for (let y = c.y; y <= c.y + 2; y++) {
          const b = safe(() => dim.getBlock({ x, y, z: c.z + dz }));
          if (b && !b.isAir && !PROTECTED.test(b.typeId)) safe(() => b.setType("minecraft:air"));
        }
    let lit = 0;
    for (let x = fx; x <= fx + 1; x++)
      for (let y = c.y; y <= c.y + 2; y++) {
        const b = safe(() => dim.getBlock({ x, y, z: c.z }));
        if (b && safe(() => (b.setPermutation(BlockPermutation.resolve("minecraft:portal", { portal_axis: "x" })), true))) lit++;
      }
    const door = { x: c.x, y: c.y + 1, z: c.z + 0.5 };
    for (let i = 0; i < 30; i++) P("minecraft:portal_reverse_particle", { x: door.x + (Math.random() - 0.5) * 3, y: door.y + Math.random() * 3, z: door.z + (Math.random() - 0.5) * 3 });
    P("minecraft:huge_explosion_emitter", door);
    S("mob.ghast.scream", { volume: 16, pitch: 0.4 });
    S("ambient.weather.thunder", { volume: 16, pitch: 0.6 });

    let i = 0;
    let spawned = 0;
    const army = system.runInterval(() => {
      const type = BREACH_MOBS[i++];
      const out = Math.random() < 0.5 ? 2 : -2;
      const at = type === "minecraft:ghast" ? { x: door.x, y: door.y + 12, z: door.z + out * 3 } : { x: door.x, y: c.y, z: door.z + out };
      const e = safe(() => dim.spawnEntity(type, at));
      if (e) {
        spawned++;
        safe(() => e.addTag("orbital_rift_mob"));
      }
      for (let k = 0; k < 8; k++) P("minecraft:portal_reverse_particle", { x: at.x + (Math.random() - 0.5), y: at.y + Math.random() * 2, z: at.z + (Math.random() - 0.5) });
      S("mob.endermen.portal", { volume: 8, pitch: 0.5 });
      if (i >= BREACH_MOBS.length) {
        system.clearRun(army);
        report(
          `§4THE NETHER HAS ARRIVED.§r §e${changed}§r blocks turned to Nether, ${lit ? "a §creal nether portal§r is open in the middle" : "§cthe breach portal didn't light§r"}, and §e${spawned}§r Nether mobs came through it.` +
            (saved ? " §7To undo it: Remote → Orbital strikes → Repair last crater." : "")
        );
        end();
      }
    }, RIFT.mobEvery);
  };
}
