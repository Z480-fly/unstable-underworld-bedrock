// Where everything in the Farlands launch base goes (pure data).

/** Centre of the hub deck. Players arrive standing at HUB_ARRIVE. */
export const HUB = { x: 50000, y: 100, z: 0 };
export const HUB_ARRIVE = { x: HUB.x + 0.5, y: HUB.y, z: HUB.z + 4.5 };
/** The deck runs east-west between the two rows of facilities. */
export const DECK = { minX: HUB.x - 330, maxX: HUB.x + 330, minZ: HUB.z - 23, maxZ: HUB.z + 23, y: HUB.y - 1 };

/**
 * The facilities, placed as if a builder stood at `stand` looking `facing`.
 * The six themed cannons stand in a row north of the deck, Project Apocalypse south of it.
 */
export const FACILITIES = [
  { kind: "wither", stand: { x: HUB.x - 310, z: HUB.z - 20 }, facing: "north" },
  { kind: "guardian", stand: { x: HUB.x - 186, z: HUB.z - 20 }, facing: "north" },
  { kind: "dragon", stand: { x: HUB.x - 62, z: HUB.z - 20 }, facing: "north" },
  { kind: "warden", stand: { x: HUB.x + 62, z: HUB.z - 20 }, facing: "north" },
  { kind: "pearl", stand: { x: HUB.x + 186, z: HUB.z - 20 }, facing: "north" },
  { kind: "rift", stand: { x: HUB.x + 310, z: HUB.z - 20 }, facing: "north" },
  { kind: "apocalypse", stand: { x: HUB.x, z: HUB.z + 20 }, facing: "south" },
];

/** The sky cannons hanging over the deck: one per orbital strike. */
export const SKY_CANNONS = [
  { strike: "tnt", x: HUB.x - 150, z: HUB.z + 8 },
  { strike: "creeper", x: HUB.x - 50, z: HUB.z + 8 },
  { strike: "arrows", x: HUB.x + 50, z: HUB.z + 8 },
  { strike: "blackhole", x: HUB.x + 150, z: HUB.z + 8 },
];
export const SKY_Y = HUB.y + 34;

/** The target computer's button, the detonator chest and the pad home. */
export const CONSOLE = { x: HUB.x, y: HUB.y, z: HUB.z - 3 };
export const CHEST = { x: HUB.x + 3, y: HUB.y, z: HUB.z - 3 };
export const HOME_PAD = { x: HUB.x, y: HUB.y - 1, z: HUB.z + 12 };

/** Anywhere in here counts as being at the base (for falling and protection). */
export const BASE_ZONE = { name: "The Farlands base", box: { minX: HUB.x - 420, maxX: HUB.x + 420, minZ: HUB.z - 260, maxZ: HUB.z + 260 }, margin: 40 };
