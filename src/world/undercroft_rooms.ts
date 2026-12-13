/**
 * The Undercroft's rooms (Dec 2026).
 *
 * Joshua: "I don't like the portal chamber and redo the rooms. Fill them up."
 * Each of the three halls is split by its two carpet axes into four rooms, and
 * every room gets a job and is filled with the things that job needs. The
 * carpet axes stay open as corridors, every room has a wide lit doorway onto
 * both of them, and nothing is placed where a flight of stairs runs.
 *
 *   y33  Keepers' Quarters: Armory, Mess Hall, Barracks, Stores
 *   y19  The Arcane Floor:  Alchemy Lab, Map Room, Sunken Garden, Crypt
 *   y5   The Treasury:      Treasure Vault, Forge, Hall of Eyes, Training Yard
 */
import { AIR, P, stairs, type BlockState } from "./blocks.ts";
import type { ContainerItem } from "../bedrock/block-entity.ts";
import type { World } from "./world.ts";
import { machineReserved } from "./castle_machines.ts";

export interface RoomRect {
  x1: number;
  x2: number;
  z1: number;
  z2: number;
}

type Theme = (world: World, r: RoomRect, y: number, put: Put) => void;
type Put = (x: number, h: number, z: number, b: BlockState) => boolean;

// Dec 10 restyle: Joshua found the rooms "random" (one rug pattern, blackstone
// walls, banner strips and sea lanterns everywhere). From his reference photos:
// stone-brick walls timbered in dark oak, warm lantern light, and every room
// its own floor and its own one big idea.
const WALL = P.stoneBrick;
const TRIM = P.chiseledStoneBrick;
const ROOM_FLOOR: Record<string, BlockState> = {
  Armory: P.polishedAndesite,
  Stores: P.sprucePlanks,
  "Mess Hall": P.oakPlanks,
  Barracks: P.sprucePlanks,
  "Alchemy Lab": P.deepslateTiles,
  "Map Room": P.darkOakPlanks,
  "Sunken Garden": P.mossBlock,
  Crypt: P.cobbledDeepslate,
  "Hall of Eyes": P.polishedDeepslate,
  Forge: P.blackstoneBricks,
  "Training Yard": P.packedMud,
  "Treasure Vault": P.blackstoneBricks,
};

function chest(world: World, put: Put, x: number, y: number, z: number, name: string, items: ContainerItem[]): void {
  if (put(x, 1, z, P.chest)) world.chests.push({ x, y: y + 1, z, items, customName: name });
}

const item = (name: string, count: number, slot: number): ContainerItem => ({ name: `minecraft:${name}`, count, slot }) as ContainerItem;

// --- the themes -----------------------------------------------------------------

const armory: Theme = (world, r, y, put) => {
  // Weapon racks down the walls (iron bars over stone), anvils and grindstones
  // in a row, a smithing corner, and an arms chest.
  for (let x = r.x1 + 1; x <= r.x2 - 1; x += 2) {
    for (const z of [r.z1 + 1, r.z2 - 1]) {
      put(x, 1, z, P.polishedBlackstone);
      put(x, 2, z, P.ironBars);
      put(x, 3, z, P.ironBars);
    }
  }
  for (let x = r.x1 + 4; x <= r.x2 - 4; x += 4) {
    put(x, 1, r.z1 + 5, P.anvil);
    put(x + 1, 1, r.z1 + 5, P.grindstone);
    put(x, 1, r.z2 - 5, P.smithingTable);
    put(x + 1, 1, r.z2 - 5, P.ironBlock);
  }
  chest(world, put, r.x1 + 2, y, r.z1 + 3, "Keeper Armory", [item("iron_sword", 1, 0), item("bow", 1, 1), item("arrow", 32, 2), item("iron_helmet", 1, 3), item("shield", 1, 4)]);
};

const messHall: Theme = (world, r, y, put) => {
  // Long tables (slabs on fences) with stair benches either side.
  for (let z = r.z1 + 3; z <= r.z2 - 3; z += 6) {
    for (let x = r.x1 + 3; x <= r.x2 - 3; x++) {
      put(x, 1, z, P.darkOakFence);
      put(x, 2, z, P.darkOakSlab);
      put(x, 1, z - 1, stairs("minecraft:dark_oak_stairs", 2));
      put(x, 1, z + 1, stairs("minecraft:dark_oak_stairs", 3));
      if ((x - r.x1) % 4 === 0) put(x, 3, z, P.lantern);
    }
  }
  for (let z = r.z1 + 1; z <= r.z2 - 1; z += 3) put(r.x2 - 1, 1, z, P.barrel);
  chest(world, put, r.x1 + 1, y, r.z1 + 1, "Mess Hall Pantry", [item("bread", 16, 0), item("cooked_beef", 12, 1), item("golden_carrot", 8, 2), item("baked_potato", 12, 3)]);
};

const barracks: Theme = (world, r, y, put) => {
  // Bunk beds: wool mattresses in dark oak frames, two high, in rows.
  for (let x = r.x1 + 2; x <= r.x2 - 2; x += 3) {
    for (const z of [r.z1 + 1, r.z2 - 2]) {
      for (const dz of [0, 1]) {
        const pillow = (z === r.z1 + 1) === (dz === 0);
        put(x, 1, z + dz, pillow ? P.whiteWool : P.redWool);
        put(x, 2, z + dz, P.darkOakFence);
        put(x, 3, z + dz, pillow ? P.whiteWool : P.redWool);
      }
    }
    put(x, 1, r.z1 + 4, P.barrel);
    put(x, 1, r.z2 - 5, P.barrel);
  }
  chest(world, put, r.x2 - 2, y, Math.round((r.z1 + r.z2) / 2), "Footlocker", [item("iron_ingot", 12, 0), item("torch", 32, 1), item("leather_boots", 1, 2)]);
};

const stores: Theme = (world, r, y, put) => {
  // Crates and sacks stacked in blocks, with walk lanes between them.
  const goods = [P.barrel, P.hayBlock, P.barrel, P.craftingTable, P.barrel, P.composter];
  for (let x = r.x1 + 2; x <= r.x2 - 2; x += 4) {
    for (let z = r.z1 + 2; z <= r.z2 - 2; z += 4) {
      const g = goods[(Math.abs(x * 3 + z)) % goods.length]!;
      put(x, 1, z, g);
      put(x + 1, 1, z, P.barrel);
      put(x, 2, z, P.barrel);
    }
  }
  chest(world, put, r.x1 + 1, y, r.z2 - 1, "Stores", [item("coal", 24, 0), item("oak_log", 32, 1), item("cobblestone", 64, 2)]);
};

const alchemy: Theme = (world, r, y, put) => {
  for (let x = r.x1 + 1; x <= r.x2 - 1; x++) {
    for (const z of [r.z1 + 1, r.z2 - 1]) {
      put(x, 1, z, P.bookshelf);
      put(x, 2, z, (x % 3 === 0) ? P.brewingStand : P.bookshelf);
    }
  }
  for (let x = r.x1 + 4; x <= r.x2 - 4; x += 5) {
    for (let z = r.z1 + 4; z <= r.z2 - 4; z += 5) {
      put(x, 1, z, P.cauldron);
      put(x + 1, 1, z, P.brewingStand);
      put(x, 1, z + 1, P.soulCampfire);
    }
  }
  put(Math.round((r.x1 + r.x2) / 2), 1, Math.round((r.z1 + r.z2) / 2), P.enchantingTable);
  chest(world, put, r.x2 - 2, y, r.z1 + 2, "Alchemist's Shelf", [item("blaze_powder", 8, 0), item("nether_wart", 12, 1), item("glass_bottle", 8, 2), item("experience_bottle", 16, 3)]);
};

const mapRoom: Theme = (world, r, y, put) => {
  // A big map table in the middle, cartography desks and lecterns round it.
  const cx = Math.round((r.x1 + r.x2) / 2);
  const cz = Math.round((r.z1 + r.z2) / 2);
  for (let dx = -4; dx <= 4; dx++) {
    for (let dz = -3; dz <= 3; dz++) {
      const edge = Math.abs(dx) === 4 || Math.abs(dz) === 3;
      put(cx + dx, 1, cz + dz, edge ? P.darkOakPlanks : P.cartographyTable);
    }
  }
  for (let x = r.x1 + 2; x <= r.x2 - 2; x += 4) {
    put(x, 1, r.z1 + 1, P.lectern);
    put(x, 1, r.z2 - 1, P.cartographyTable);
  }
  for (let z = r.z1 + 2; z <= r.z2 - 2; z += 3) {
    put(r.x1 + 1, 1, z, P.bookshelf);
    put(r.x1 + 1, 2, z, P.bookshelf);
  }
  chest(world, put, r.x2 - 1, y, cz, "Cartographer's Chest", [item("map", 4, 0), item("compass", 1, 1), item("spyglass", 1, 2)]);
};

const garden: Theme = (world, r, y, put) => {
  // A sunken garden under lamps: moss beds, trees of glass, a pond.
  for (let x = r.x1 + 1; x <= r.x2 - 1; x++) {
    for (let z = r.z1 + 1; z <= r.z2 - 1; z++) {
      if ((x + z) % 5 === 0) world.set(x, y, z, P.grassBlock);
    }
  }
  const cx = Math.round((r.x1 + r.x2) / 2);
  const cz = Math.round((r.z1 + r.z2) / 2);
  for (let dx = -3; dx <= 3; dx++) {
    for (let dz = -3; dz <= 3; dz++) {
      const d = Math.hypot(dx, dz);
      if (d <= 3.3) world.set(cx + dx, y, cz + dz, d > 2.3 ? TRIM : P.water);
    }
  }
  const flowers = [P.poppy, P.dandelion, P.cornflower, P.oxeyeDaisy];
  let i = 0;
  for (let x = r.x1 + 2; x <= r.x2 - 2; x += 3) {
    for (let z = r.z1 + 2; z <= r.z2 - 2; z += 3) {
      if (Math.hypot(x - cx, z - cz) < 5) continue;
      if (((x + z) & 7) === 0) {
        // A little glass tree, like the ones up top: log, green-glass crown.
        for (let h = 1; h <= 3; h++) put(x, h, z, P.oakLog);
        for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) put(x + dx, 4, z + dz, P.greenGlass);
      } else {
        world.set(x, y, z, P.grassBlock);
        put(x, 1, z, flowers[i++ % flowers.length]!);
      }
    }
  }
};

const crypt: Theme = (world, r, y, put) => {
  // Rows of stone tombs with soul lanterns, and an ossuary wall.
  for (let x = r.x1 + 3; x <= r.x2 - 3; x += 4) {
    for (let z = r.z1 + 3; z <= r.z2 - 4; z += 5) {
      for (const dz of [0, 1, 2]) {
        put(x, 1, z + dz, P.polishedBlackstone);
        put(x + 1, 1, z + dz, P.polishedBlackstone);
      }
      put(x, 2, z, P.soulLantern);
    }
  }
  for (let x = r.x1 + 1; x <= r.x2 - 1; x++) {
    put(x, 1, r.z2 - 1, P.bone);
    put(x, 2, r.z2 - 1, (x % 3) ? P.bone : P.soulLantern);
  }
  chest(world, put, r.x1 + 1, y, r.z1 + 1, "Forgotten Tomb", [item("gold_ingot", 8, 0), item("diamond", 2, 1), item("name_tag", 1, 2), item("golden_apple", 1, 3)]);
};

const treasury: Theme = (world, r, y, put) => {
  // Piles of gold round a raised vault, chests of loot, emeralds on show.
  const cx = Math.round((r.x1 + r.x2) / 2);
  const cz = Math.round((r.z1 + r.z2) / 2);
  for (let dx = -5; dx <= 5; dx++) {
    for (let dz = -5; dz <= 5; dz++) {
      const d = Math.abs(dx) + Math.abs(dz);
      if (d <= 5) {
        put(cx + dx, 1, cz + dz, d === 5 ? TRIM : P.goldBlock);
        if (d <= 2) put(cx + dx, 2, cz + dz, P.goldBlock);
        if (d === 0) put(cx, 3, cz, P.emeraldBlock);
      }
    }
  }
  for (let x = r.x1 + 2; x <= r.x2 - 2; x += 5) {
    for (const z of [r.z1 + 1, r.z2 - 1]) {
      put(x, 1, z, P.rawGoldBlock);
      put(x + 1, 1, z, P.goldBlock);
      put(x + 2, 1, z, P.ironBlock);
    }
  }
  chest(world, put, r.x1 + 2, y, cz, "Veil Treasury", [item("diamond", 5, 0), item("gold_ingot", 20, 1), item("emerald", 16, 2), item("enchanted_golden_apple", 1, 3)]);
  chest(world, put, r.x2 - 2, y, cz, "Veil Treasury", [item("netherite_scrap", 2, 0), item("diamond", 3, 1), item("golden_apple", 4, 2)]);
};

const forge: Theme = (world, r, y, put) => {
  // Blast furnaces along the walls, a lava channel behind glass, anvils.
  for (let x = r.x1 + 1; x <= r.x2 - 1; x++) {
    put(x, 1, r.z1 + 1, x % 2 ? P.blastFurnace : P.furnace);
    put(x, 2, r.z1 + 1, P.polishedBlackstone);
  }
  for (let x = r.x1 + 3; x <= r.x2 - 3; x++) {
    const z = r.z1 + 4;
    // Only where the glass lid can go (never under a redstone machine).
    if (put(x, 1, z, P.glass)) world.set(x, y, z, P.lava);
  }
  for (let x = r.x1 + 3; x <= r.x2 - 3; x += 4) {
    put(x, 1, r.z2 - 4, P.anvil);
    put(x + 1, 1, r.z2 - 4, P.smithingTable);
    put(x, 1, r.z2 - 1, P.ironBlock);
    put(x + 1, 1, r.z2 - 1, P.campfire);
  }
};

const hallOfEyes: Theme = (world, r, y, put) => {
  // Ender-eye shrines on plinths: end-portal frames with eyes, end rods.
  for (let x = r.x1 + 3; x <= r.x2 - 3; x += 5) {
    for (let z = r.z1 + 3; z <= r.z2 - 3; z += 5) {
      put(x, 1, z, P.chiseledQuartz);
      put(x, 2, z, P.endPortalFrameEye);
      put(x, 3, z, P.endRod);
    }
  }
  for (let x = r.x1 + 1; x <= r.x2 - 1; x += 2) {
    put(x, 1, r.z1 + 1, P.purpurPillar);
    put(x, 1, r.z2 - 1, P.purpurPillar);
  }
};

const trainingYard: Theme = (world, r, y, put) => {
  // Target dummies (hay + fence), archery butts, a sparring ring.
  for (let x = r.x1 + 3; x <= r.x2 - 3; x += 4) {
    put(x, 1, r.z1 + 2, P.oakFence);
    put(x, 2, r.z1 + 2, P.hayBlock);
    put(x, 3, r.z1 + 2, P.hayBlock);
  }
  const cx = Math.round((r.x1 + r.x2) / 2);
  const cz = Math.round((r.z1 + r.z2) / 2) + 3;
  for (let dx = -5; dx <= 5; dx++) {
    for (let dz = -5; dz <= 5; dz++) {
      const d = Math.hypot(dx, dz);
      if (d > 4.5 && d <= 5.5 && !(Math.abs(dz) <= 1 && dx < 0)) put(cx + dx, 1, cz + dz, P.oakFence);
      else if (d <= 4.5) world.set(cx + dx, y, cz + dz, P.coarseDirt);
    }
  }
  chest(world, put, r.x2 - 1, y, r.z2 - 1, "Training Gear", [item("bow", 1, 0), item("arrow", 64, 1), item("crossbow", 1, 2), item("shield", 1, 3)]);
};

/** Rooms per floor, in NW, NE, SW, SE order. */
export const FLOOR_THEMES: Array<{ name: string; rooms: Array<[string, Theme]> }> = [
  { name: "Keepers' Quarters", rooms: [["Armory", armory], ["Stores", stores], ["Mess Hall", messHall], ["Barracks", barracks]] },
  { name: "The Arcane Floor", rooms: [["Alchemy Lab", alchemy], ["Map Room", mapRoom], ["Sunken Garden", garden], ["Crypt", crypt]] },
  // Forge and Training Yard swapped (Dec 10): the Forge holds the 22-wide Auto
  // Smelter, and the NE room has the stair flight running through it.
  { name: "The Treasury", rooms: [["Hall of Eyes", hallOfEyes], ["Training Yard", trainingYard], ["Forge", forge], ["Treasure Vault", treasury]] },
];

/**
 * Splits a hall into four rooms along its carpet axes and fills each one.
 *
 * `keepClear(x, z)` marks columns a flight of stairs runs through: no wall or
 * furniture is ever put there. `axisHalf` is the corridor's half-width.
 */
export function fillUndercroftFloor(
  world: World,
  floorIndex: number,
  y: number,
  bounds: RoomRect,
  cx: number,
  cz: number,
  wallTop: number,
  keepClear: (x: number, z: number) => boolean,
  axisHalf = 3,
): void {
  const rooms: RoomRect[] = [
    { x1: bounds.x1, x2: cx - axisHalf, z1: bounds.z1, z2: cz - axisHalf },
    { x1: cx + axisHalf, x2: bounds.x2, z1: bounds.z1, z2: cz - axisHalf },
    { x1: bounds.x1, x2: cx - axisHalf, z1: cz + axisHalf, z2: bounds.z2 },
    { x1: cx + axisHalf, x2: bounds.x2, z1: cz + axisHalf, z2: bounds.z2 },
  ];
  const floor = FLOOR_THEMES[floorIndex]!;
  rooms.forEach((r, i) => {
    // Partition walls on the two sides that face the corridors, with a wide
    // lit doorway in the middle of each.
    const facesX = i % 2 === 0 ? r.x2 : r.x1; // wall on the CX corridor
    const facesZ = i < 2 ? r.z2 : r.z1; // wall on the CZ corridor
    const midZ = Math.round((r.z1 + r.z2) / 2);
    const midX = Math.round((r.x1 + r.x2) / 2);
    const top = wallTop - y;
    const wallBlock = (h: number, along: number): BlockState =>
      h === top ? TRIM : along % 6 === 0 ? P.darkOakLog : WALL;
    for (let z = r.z1; z <= r.z2; z++) {
      if (Math.abs(z - midZ) <= 2 || keepClear(facesX, z)) continue;
      for (let h = 1; h <= top; h++) world.set(facesX, y + h, z, wallBlock(h, z));
    }
    for (let x = r.x1; x <= r.x2; x++) {
      if (Math.abs(x - midX) <= 2 || keepClear(x, facesZ)) continue;
      for (let h = 1; h <= top; h++) world.set(x, y + h, facesZ, wallBlock(h, x));
    }
    // Doorways: dark-oak posts and lintel, a lantern hanging in the middle.
    const doorway = (alongX: boolean, fixed: number, mid: number) => {
      for (const d of [-3, 3]) {
        const [x, z] = alongX ? [mid + d, fixed] : [fixed, mid + d];
        if (keepClear(x, z)) continue;
        for (let h = 1; h <= top; h++) world.set(x, y + h, z, P.darkOakLog);
      }
      for (let d = -2; d <= 2; d++) {
        const [x, z] = alongX ? [mid + d, fixed] : [fixed, mid + d];
        if (keepClear(x, z)) continue;
        for (let h = 5; h <= top; h++) world.set(x, y + h, z, P.darkOakPlanks);
      }
      const [x, z] = alongX ? [mid, fixed] : [fixed, mid];
      if (!keepClear(x, z)) world.set(x, y + 4, z, P.hangingLantern);
    };
    doorway(false, facesX, midZ);
    doorway(true, facesZ, midX);
    // The room's interior, one in from its walls.
    const inner: RoomRect = { x1: r.x1 + 1, x2: r.x2 - 1, z1: r.z1 + 1, z2: r.z2 - 1 };
    // Keep a 3-wide lane from each doorway into the room clear of furniture.
    const lane = (x: number, z: number) =>
      (Math.abs(z - midZ) <= 1 && Math.abs(x - facesX) <= 6) || (Math.abs(x - midX) <= 1 && Math.abs(z - facesZ) <= 6);
    const put: Put = (x, h, z, b) => {
      if (x < inner.x1 || x > inner.x2 || z < inner.z1 || z > inner.z2) return false;
      if (machineReserved(floorIndex, x, z)) return false;
      if (keepClear(x, z) || keepClear(x + 1, z) || keepClear(x - 1, z) || keepClear(x, z + 1) || keepClear(x, z - 1)) return false;
      if (lane(x, z)) return false;
      const cur = world.get(x, y + h, z);
      if (cur && cur.name !== AIR.name && cur.name !== P.lightBlock.name) return false;
      world.set(x, y + h, z, b);
      return true;
    };
    const [roomName, theme] = floor.rooms[i]!;
    const paving = ROOM_FLOOR[roomName];
    if (paving) {
      for (let x = r.x1; x <= r.x2; x++) for (let z = r.z1; z <= r.z2; z++) if (!keepClear(x, z)) world.set(x, y, z, paving);
    }
    theme(world, inner, y, put);
    // Lanterns on posts in the room's corners, so the light is warm and
    // visible (the invisible light blocks below do the real lighting).
    for (const [x, z] of [[inner.x1, inner.z1], [inner.x2, inner.z1], [inner.x1, inner.z2], [inner.x2, inner.z2]] as const) {
      if (put(x, 1, z, P.darkOakFence)) put(x, 2, z, P.lantern);
    }
    // Every room lit, without a lamp in the way.
    for (let x = inner.x1 + 2; x <= inner.x2; x += 5) {
      for (let z = inner.z1 + 2; z <= inner.z2; z += 5) {
        const cur = world.get(x, y + 5, z);
        if (!cur || cur.name === AIR.name) world.set(x, y + 5, z, P.lightBlock);
      }
    }
  });
}

/** Room names for each floor, for signs and the report. */
export function roomNames(floorIndex: number): string[] {
  return FLOOR_THEMES[floorIndex]!.rooms.map(([n]) => n);
}
