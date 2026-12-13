/**
 * The Purgatory escape wing.
 *
 * Purgatory is a transplanted build (see `purgatory.ts`): a closed hall over a
 * lava floor with eight cell towers and cells round the walls, and nothing to
 * *do* in it. This adds the game to it. Every death in the world sends the
 * player here (the `purgatory-escape` world pack does that part), and they
 * have to break out:
 *
 *   wake in an intake cell  ->  win three Soul Keys  ->  beat the Jailer
 *   ->  walk out through the east gate and get their things back.
 *
 * It is pitched so a seven-year-old can finish it: the wing is a flat,
 * brightly lit deck with railings, nothing falls into lava, the parkour lands
 * in water, keys are never lost, and once a player has escaped once, later
 * deaths only need the walk from the cell to the gate.
 *
 * Where it goes
 * -------------
 * The open strip of lava between the east cell tower and the east wall
 * (source x 472..502, z 63..501) is the only long run of the hall with nothing
 * standing in it below the galleries, so the whole wing is a deck laid over
 * it, north to south:
 *
 *   North pit (farm)  ->  Switchboard (key 1)  ->  Lava Leap (key 2)
 *   ->  Hub: intake cells, Soul Fountain, Evidence Room, east gate
 *   ->  Mob Yard (key 3)  ->  Jailer's Court (boss)  ->  South pit (farm)
 *
 * The east gate is cut through the wall on the row the Underworld's Purgatory
 * avenue already arrives on (world z 40), so it is also the way in for
 * players who just want to farm the pits.
 *
 * Everything here is written in the source build's coordinates and applied by
 * the transplant as a block overlay; `ESCAPE_LAYOUT` gives the script the same
 * places in world coordinates.
 */

import { AIR, P, bs, stairs, type BlockState } from "./blocks.ts";
import { PURGATORY } from "./purgatory.ts";

/** One planned block. `force` replaces whatever is there; otherwise only air and lava are filled. */
export interface OverlayBlock {
  block: BlockState;
  force: boolean;
}

/** Keyed exactly like the transplant's lighting plan: `(x+1024)*2^20 + (z+1024)*256 + y`. */
export type EscapeOverlay = Map<number, OverlayBlock>;

export const overlayKey = (x: number, y: number, z: number): number =>
  (x + 1024) * 1048576 + (z + 1024) * 256 + y;

export interface Box {
  x1: number;
  x2: number;
  y1: number;
  y2: number;
  z1: number;
  z2: number;
}

/** Deck surface: the top of the deck is source y 29, so players stand at 30. */
export const DECK_TOP = 29;
const FLOOR = DECK_TOP + 1;

/** The strip the wing occupies. x 472 and 502 are the railings. */
export const WING = { x1: 472, x2: 502, z1: 63, z2: 501, cx: 487 } as const;

/** Section bounds along z (inclusive interiors); partition walls sit between them. */
export const SECTIONS = {
  northPit: { z1: 64, z2: 150 },
  switchboard: { z1: 152, z2: 200 },
  lavaLeap: { z1: 202, z2: 262 },
  hub: { z1: 264, z2: 330 },
  mobYard: { z1: 332, z2: 380 },
  court: { z1: 382, z2: 440 },
  southPit: { z1: 442, z2: 500 },
} as const;

/** The gate row, centred on the avenue (world z 40 = source z 296). */
export const GATE = { z1: 293, z2: 299, x1: 502, x2: 543 } as const;

const CELL_COUNT = 4;
const cellZ = (k: number): number => 267 + 6 * k; // north wall of cell k

/** The three switchboard levers (source coordinates, lever block itself). */
export const LEVERS = [
  { x: 481, y: FLOOR + 1, z: 165 }, // out in the open
  { x: 500, y: FLOOR + 1, z: 168 }, // inside an open cell on the east side
  { x: 497, y: FLOOR + 4, z: 193 }, // up on the balcony
] as const;

class Plan {
  readonly blocks: EscapeOverlay = new Map();
  set(x: number, y: number, z: number, block: BlockState, force = true): void {
    this.blocks.set(overlayKey(x, y, z), { block, force });
  }
  fill(b: Box, block: BlockState, force = true): void {
    for (let x = b.x1; x <= b.x2; x++)
      for (let z = b.z1; z <= b.z2; z++)
        for (let y = b.y1; y <= b.y2; y++) this.set(x, y, z, block, force);
  }
  /** Hollow walls of a box (no floor or roof). */
  walls(b: Box, block: BlockState): void {
    for (let y = b.y1; y <= b.y2; y++) {
      for (let x = b.x1; x <= b.x2; x++) {
        this.set(x, y, b.z1, block);
        this.set(x, y, b.z2, block);
      }
      for (let z = b.z1; z <= b.z2; z++) {
        this.set(b.x1, y, z, block);
        this.set(b.x2, y, z, block);
      }
    }
  }
}

/**
 * Railing pieces. Bedrock saves a wall's look (which sides connect, whether
 * it has a post) in its state and does not always recompute it on load, so a
 * bare wall with no connections can show up as nothing. These are spelled out
 * for a railing running north-south: the lower course is "tall" because
 * another wall sits on it.
 */
const railNS = (height: "short" | "tall", post: boolean): BlockState =>
  bs("minecraft:deepslate_tile_wall", {
    wall_connection_type_north: height,
    wall_connection_type_east: "none",
    wall_connection_type_south: height,
    wall_connection_type_west: "none",
    wall_post_bit: post,
  });
const railEW = (height: "short" | "tall", post: boolean): BlockState =>
  bs("minecraft:deepslate_tile_wall", {
    wall_connection_type_north: "none",
    wall_connection_type_east: height,
    wall_connection_type_south: "none",
    wall_connection_type_west: height,
    wall_post_bit: post,
  });
const RAIL_POST = railNS("short", true);

/** Deck, clearance above it, railings, partition walls with archways, floor lights. */
function buildDeck(p: Plan): void {
  // Solid from just below the lava surface up to the deck top, so nothing
  // under the deck is open lava and no mob can spawn in a gap beneath it.
  p.fill({ x1: WING.x1, x2: WING.x2, y1: 27, y2: DECK_TOP, z1: WING.z1, z2: WING.z2 }, P.polishedDeepslate);
  // Headroom: clear the strip up to y 37. Below that the source only has
  // rocks at the tower's foot and two wall buttress tips in this strip.
  p.fill({ x1: WING.x1, x2: WING.x2, y1: FLOOR, y2: FLOOR + 7, z1: WING.z1, z2: WING.z2 }, AIR);
  // A deepslate-tile border down both edges of the walkway.
  for (let z = WING.z1; z <= WING.z2; z++) {
    p.set(WING.x1 + 1, DECK_TOP, z, P.deepslateTiles);
    p.set(WING.x2 - 1, DECK_TOP, z, P.deepslateTiles);
    p.set(WING.cx, DECK_TOP, z, P.deepslateTiles);
  }
  // Railings: two wall blocks high (taller than anyone can jump), a post with a
  // lantern every 6 blocks so the edge is always lit.
  for (let z = WING.z1; z <= WING.z2; z++) {
    for (const x of [WING.x1, WING.x2]) {
      const post = (z - WING.z1) % 6 === 0;
      p.set(x, FLOOR, z, post ? railNS("tall", true) : railNS("tall", false));
      p.set(x, FLOOR + 1, z, post ? RAIL_POST : railNS("short", false));
      if (post) p.set(x, FLOOR + 2, z, P.soulLantern);
    }
  }
  // End walls and partitions, each with a 3-wide archway on the centre line.
  const partitions = [WING.z1, 151, 201, 263, 331, 381, 441, WING.z2];
  for (const z of partitions) {
    const end = z === WING.z1 || z === WING.z2;
    for (let x = WING.x1; x <= WING.x2; x++) {
      for (let y = FLOOR; y <= FLOOR + 4; y++) {
        const arch = !end && Math.abs(x - WING.cx) <= 1 && y <= FLOOR + 2;
        p.set(x, y, z, arch ? AIR : y === FLOOR + 4 ? P.chiseledDeepslate : P.deepslateBricks);
      }
    }
    if (!end) {
      p.set(WING.cx - 2, FLOOR + 2, z - 1, P.soulLantern);
      p.set(WING.cx + 2, FLOOR + 2, z - 1, P.soulLantern);
      p.set(WING.cx - 2, FLOOR + 2, z + 1, P.soulLantern);
      p.set(WING.cx + 2, FLOOR + 2, z + 1, P.soulLantern);
    }
  }
  // Floor lights: a sea lantern set into the deck on a 6-block grid.
  for (let z = WING.z1 + 3; z <= WING.z2; z += 6) {
    for (let x = WING.x1 + 4; x < WING.x2 - 1; x += 6) p.set(x, DECK_TOP, z, P.seaLantern);
  }
}

/** Sides of an arena raised to 5 high so mobs and players stay in. */
function arenaSides(p: Plan, z1: number, z2: number): void {
  for (let z = z1; z <= z2; z++) {
    for (const x of [WING.x1, WING.x2]) {
      for (let y = FLOOR; y <= FLOOR + 4; y++) p.set(x, y, z, y === FLOOR + 4 ? P.chiseledDeepslate : P.deepslateBricks);
      if ((z - z1) % 6 === 3) p.set(x === WING.x1 ? x + 1 : x - 1, FLOOR + 3, z, P.seaLantern);
    }
  }
}

function buildHub(p: Plan): void {
  const { z1, z2 } = SECTIONS.hub;
  // Polished floor with a tile border.
  p.fill({ x1: WING.x1 + 2, x2: WING.x2 - 2, y1: DECK_TOP, y2: DECK_TOP, z1, z2 }, P.polishedBlackstone);
  for (let z = z1 + 3; z <= z2; z += 6) for (let x = WING.x1 + 4; x < WING.x2 - 1; x += 6) p.set(x, DECK_TOP, z, P.seaLantern);

  // Intake cells along the west side.
  for (let k = 0; k < CELL_COUNT; k++) {
    const n = cellZ(k);
    const box = { x1: 473, x2: 478, y1: FLOOR, y2: FLOOR + 3, z1: n, z2: n + 5 };
    p.walls(box, P.deepslateBricks);
    p.fill({ x1: 473, x2: 478, y1: FLOOR + 4, y2: FLOOR + 4, z1: n, z2: n + 5 }, P.deepslateTiles); // roof
    p.fill({ x1: 474, x2: 477, y1: DECK_TOP, y2: DECK_TOP, z1: n + 1, z2: n + 4 }, P.deepslateTiles); // cell floor
    // Door in the east wall, a button inside beside it, barred windows.
    p.set(478, FLOOR, n + 3, P.ironDoorLower);
    p.set(478, FLOOR + 1, n + 3, P.ironDoorUpper);
    p.set(477, FLOOR, n + 4, P.cellButtonWest);
    p.set(478, FLOOR + 1, n + 1, P.ironBars);
    p.set(478, FLOOR + 2, n + 1, P.ironBars);
    p.set(478, FLOOR + 1, n + 2, P.ironBars);
    p.set(478, FLOOR + 2, n + 2, P.ironBars);
    // A cot, a bucket and a lamp.
    p.set(474, FLOOR, n + 1, P.darkOakSlab);
    p.set(474, FLOOR, n + 2, P.darkOakSlab);
    p.set(475, FLOOR, n + 1, P.redCarpet);
    p.set(474, FLOOR, n + 4, P.cauldron);
    p.set(476, FLOOR + 3, n + 2, P.hangingSoulLantern);
  }

  // Soul Fountain: a raised basin of water ringed by lanterns. Standing at it
  // heals (the script gives regeneration within 3 blocks of its centre).
  const f = { x: WING.cx, z: 300 };
  for (let dx = -2; dx <= 2; dx++) {
    for (let dz = -2; dz <= 2; dz++) {
      const rim = Math.max(Math.abs(dx), Math.abs(dz)) === 2;
      p.set(f.x + dx, FLOOR, f.z + dz, rim ? P.blackstoneBricks : P.water);
      if (!rim) p.set(f.x + dx, DECK_TOP, f.z + dz, P.blackstoneBricks);
    }
  }
  p.set(f.x, FLOOR, f.z, P.chiseledDeepslate);
  p.set(f.x, FLOOR + 1, f.z, P.seaLantern);
  p.set(f.x, FLOOR + 2, f.z, P.soulLantern);
  for (const [dx, dz] of [[-2, -2], [2, -2], [-2, 2], [2, 2]] as const) p.set(f.x + dx, FLOOR + 1, f.z + dz, P.soulLantern);

  // The Evidence Room, south-east of the hub: where the prison keeps your
  // things. The lockers the script fills are sealed in the deck under it;
  // what you see is the shelving.
  const room = { x1: 491, x2: 501, y1: FLOOR, y2: FLOOR + 4, z1: 309, z2: 327 };
  p.walls(room, P.deepslateBricks);
  p.fill({ ...room, y1: FLOOR + 5, y2: FLOOR + 5 }, P.deepslateTiles);
  for (let y = FLOOR; y <= FLOOR + 2; y++) for (let x = 494; x <= 496; x++) p.set(x, y, room.z1, AIR); // doorway from the hub
  for (let z = room.z1 + 2; z <= room.z2 - 2; z += 2) {
    p.set(room.x2 - 1, FLOOR, z, P.barrel);
    p.set(room.x2 - 1, FLOOR + 1, z, P.barrel);
    p.set(room.x1 + 1, FLOOR, z, P.barrel);
  }
  p.set(496, FLOOR + 4, 318, P.hangingLantern);
  p.set(496, FLOOR, 325, P.lectern);
}

function buildGate(p: Plan): void {
  const { z1, z2, x1, x2 } = GATE;
  // Tunnel floor over the lava and outside ground, walls, roof, and clear air
  // through the east wall's buttress and outer face.
  p.fill({ x1, x2, y1: 27, y2: DECK_TOP, z1, z2 }, P.polishedDeepslate);
  p.fill({ x1, x2: 531, y1: FLOOR, y2: FLOOR + 4, z1, z2 }, AIR);
  for (let x = x1; x <= 531; x++) {
    for (let y = FLOOR; y <= FLOOR + 4; y++) {
      p.set(x, y, z1 - 1, P.deepslateBricks);
      p.set(x, y, z2 + 1, P.deepslateBricks);
    }
    for (let z = z1 - 1; z <= z2 + 1; z++) p.set(x, FLOOR + 5, z, P.deepslateTiles);
    if ((x - x1) % 5 === 2) {
      p.set(x, FLOOR + 2, z1, P.soulLantern);
      p.set(x, FLOOR + 2, z2, P.soulLantern);
    }
  }
  // The opening in the east railing.
  for (let z = z1; z <= z2; z++) for (let y = FLOOR; y <= FLOOR + 2; y++) p.set(WING.x2, y, z, AIR);
  // Gate frame on the hall side.
  for (let y = FLOOR; y <= FLOOR + 5; y++) {
    p.set(x1, y, z1 - 1, P.chiseledDeepslate);
    p.set(x1, y, z2 + 1, P.chiseledDeepslate);
  }
  // Outside: the platform steps down to the ground at y 26 (world 42), where
  // the Underworld's approach and avenue arrive.
  for (let x = 532; x <= x2; x++) for (let z = z1; z <= z2; z++) for (let y = FLOOR; y <= FLOOR + 5; y++) p.set(x, y, z, AIR);
  // Three one-block steps: deck top 29 -> 28 -> 27 -> ground 26.
  for (let z = z1; z <= z2; z++) {
    p.set(537, DECK_TOP, z, AIR);
    p.set(537, DECK_TOP - 1, z, stairs("minecraft:polished_blackstone_brick_stairs", 1));
    p.set(538, DECK_TOP, z, AIR);
    p.set(538, DECK_TOP - 1, z, AIR);
    p.set(538, DECK_TOP - 2, z, stairs("minecraft:polished_blackstone_brick_stairs", 1));
    for (let x = 539; x <= x2; x++) {
      for (let y = DECK_TOP - 2; y <= DECK_TOP; y++) p.set(x, y, z, AIR);
      p.set(x, DECK_TOP - 3, z, P.polishedBlackstone);
    }
  }
  for (const z of [z1 - 1, z2 + 1]) {
    p.set(532, FLOOR, z, P.chiseledDeepslate);
    p.set(532, FLOOR + 1, z, P.soulLantern);
  }
  // Railings down both sides of the outside platform, and the lava strip that
  // runs along the foot of the east wall paved over for a stretch either side
  // of the gate, so stepping off the platform the wrong way is never into lava.
  for (let x = 533; x <= 536; x++) {
    for (const z of [z1 - 1, z2 + 1]) {
      for (let y = DECK_TOP - 3; y <= DECK_TOP; y++) p.set(x, y, z, P.polishedDeepslate);
      p.set(x, FLOOR, z, railEW("tall", x === 536));
      p.set(x, FLOOR + 1, z, railEW("short", x === 536));
    }
  }
  p.fill({ x1: 518, x2: 535, y1: 26, y2: 27, z1: z1 - 24, z2: z2 + 24 }, P.polishedDeepslate, false);
}

function buildSwitchboard(p: Plan): void {
  const { z1, z2 } = SECTIONS.switchboard;
  // Prison cells along both sides as set dressing (barred fronts). They stop
  // short of the balcony in the south-east corner.
  for (let z = z1 + 2; z <= z2 - 20; z += 6) {
    for (const [xa, xb, face] of [[473, 476, 476], [498, 501, 498]] as const) {
      p.walls({ x1: xa, x2: xb, y1: FLOOR, y2: FLOOR + 3, z1: z, z2: z + 4 }, P.deepslateBricks);
      for (let y = FLOOR; y <= FLOOR + 2; y++) for (let dz = 1; dz <= 3; dz++) p.set(face, y, z + dz, P.ironBars);
      p.fill({ x1: xa, x2: xb, y1: FLOOR + 4, y2: FLOOR + 4, z1: z, z2: z + 4 }, P.deepslateTiles);
    }
  }
  // Lever 1 stands on a pedestal in the open. Lever 2 is inside one of the
  // east cells, whose bars are taken out at floor level so you can walk in.
  for (let z = 167; z <= 169; z++) for (let y = FLOOR; y <= FLOOR + 1; y++) p.set(498, y, z, AIR);
  for (const l of LEVERS.slice(0, 2)) {
    p.set(l.x, FLOOR, l.z, P.chiseledDeepslate);
    p.set(l.x, l.y, l.z, P.floorLever);
  }
  // Lever 3: up on a balcony reached by a staircase.
  const b = LEVERS[2];
  p.fill({ x1: 494, x2: 501, y1: FLOOR, y2: b.y - 1, z1: 189, z2: 197 }, P.deepslateBricks);
  p.fill({ x1: 494, x2: 501, y1: b.y, y2: b.y + 2, z1: 189, z2: 197 }, AIR);
  for (let i = 0; i < 3; i++) {
    for (let z = 191; z <= 193; z++) {
      p.set(491 + i, FLOOR + i, z, stairs("minecraft:polished_blackstone_brick_stairs", 0));
      for (let y = FLOOR; y < FLOOR + i; y++) p.set(491 + i, y, z, P.deepslateBricks);
    }
  }
  for (let z = 189; z <= 197; z++) p.set(494, b.y, z, z >= 191 && z <= 193 ? AIR : railNS("short", z === 190 || z === 194));
  for (let x = 494; x <= 501; x++) {
    p.set(x, b.y, 189, railEW("short", x === 494));
    p.set(x, b.y, 197, railEW("short", x === 494));
  }
  p.set(b.x, b.y - 1, b.z, P.chiseledDeepslate);
  p.set(b.x, b.y, b.z, P.floorLever);
  p.set(499, b.y, 195, P.soulLantern);
  // Lamps for the room.
  for (const [x, z] of [[482, 160], [492, 160], [482, 180], [492, 180], [487, 195]] as const) {
    p.set(x, FLOOR, z, P.blackstoneBricks);
    p.set(x, FLOOR + 1, z, P.soulLantern);
  }
}

/** Parkour pillar tops are 2 above the deck; everything below them is water. */
const LEAP_TOP = DECK_TOP + 2;
export const LEAP = {
  pit: { x1: 477, x2: 501, z1: 208, z2: 257 },
  /** Standing on this square (on the last platform) gives key 2. */
  goal: { x1: 486, x2: 488, z1: 252, z2: 254 },
} as const;

/** Pillars of the Lava Leap: [x, z] of each 2x2 top, in jump order. */
const LEAP_PILLARS: Array<[number, number]> = [
  [487, 210], [487, 213], [490, 215], [493, 217], [493, 220], [490, 222], [487, 224], [484, 226],
  [481, 228], [481, 231], [484, 233], [487, 235], [490, 237], [493, 239], [493, 242], [490, 244],
  [487, 246], [484, 248],
];

function buildLavaLeap(p: Plan): void {
  const { pit, goal } = LEAP;
  // Walkway down the west side, behind bars, so the rooms north of here never
  // depend on finishing the parkour.
  for (let z = pit.z1; z <= pit.z2; z++) for (let y = FLOOR; y <= FLOOR + 2; y++) p.set(476, y, z, P.ironBars);
  // The pit: two deep of still water, the deck surface cut away.
  // It runs right up to the east railing, so there is no ledge to walk round on.
  p.fill({ x1: pit.x1, x2: pit.x2, y1: 27, y2: 28, z1: pit.z1, z2: pit.z2 }, P.water);
  p.fill({ x1: pit.x1, x2: pit.x2, y1: DECK_TOP, y2: DECK_TOP, z1: pit.z1, z2: pit.z2 }, AIR);
  p.fill({ x1: pit.x1, x2: pit.x2, y1: 26, y2: 26, z1: pit.z1, z2: pit.z2 }, P.polishedDeepslate);
  // Lava-coloured glow under the water, so it reads as "the lava leap" without
  // any lava anywhere near the jumps.
  for (let x = pit.x1 + 1; x < pit.x2; x += 4) for (let z = pit.z1 + 1; z <= pit.z2; z += 4) p.set(x, 26, z, P.shroomlight);
  // Start: steps up from the deck to pillar height.
  for (let x = 486; x <= 488; x++) {
    p.set(x, FLOOR, 205, P.blackstoneBricks);
    p.fill({ x1: x, x2: x, y1: FLOOR, y2: FLOOR + 1, z1: 206, z2: 207 }, P.blackstoneBricks);
  }
  const pillar = (x: number, z: number): void => {
    p.fill({ x1: x, x2: x + 1, y1: 27, y2: LEAP_TOP, z1: z, z2: z + 1 }, P.blackstoneBricks);
    p.set(x, LEAP_TOP, z, P.chiseledDeepslate);
  };
  for (const [x, z] of LEAP_PILLARS) pillar(x, z);
  // Finish platform with the key pedestal.
  p.fill({ x1: 484, x2: 490, y1: 27, y2: LEAP_TOP, z1: 250, z2: 256 }, P.blackstoneBricks);
  p.fill({ x1: goal.x1, x2: goal.x2, y1: LEAP_TOP, y2: LEAP_TOP, z1: goal.z1, z2: goal.z2 }, P.goldBlock);
  p.set(487, LEAP_TOP + 1, 256, P.soulLantern);
  p.set(484, LEAP_TOP + 1, 250, P.soulLantern);
  p.set(490, LEAP_TOP + 1, 250, P.soulLantern);
  // No steps off the finish on purpose: you drop two blocks to the south
  // deck (or into the water). A step would let people walk *up* to the key.
}

export const MOB_YARD = { x1: 473, x2: 501, z1: 332, z2: 380 } as const;
export const COURT = { x1: 473, x2: 501, z1: 382, z2: 440, boss: { x: 487, z: 428 } } as const;
export const NORTH_PIT = { x1: 473, x2: 501, z1: 64, z2: 150 } as const;
export const SOUTH_PIT = { x1: 473, x2: 501, z1: 442, z2: 500 } as const;

function buildMobYard(p: Plan): void {
  const { z1, z2 } = MOB_YARD;
  arenaSides(p, z1, z2);
  p.fill({ x1: WING.x1 + 2, x2: WING.x2 - 2, y1: DECK_TOP, y2: DECK_TOP, z1, z2 }, P.cobbledDeepslate);
  // Four pillars to duck behind.
  for (const [x, z] of [[480, 344], [494, 344], [480, 368], [494, 368]] as const) {
    p.fill({ x1: x, x2: x + 1, y1: FLOOR, y2: FLOOR + 3, z1: z, z2: z + 1 }, P.deepslateBricks);
    p.set(x, FLOOR + 4, z, P.soulLantern);
  }
  for (let z = z1 + 3; z <= z2; z += 6) for (let x = WING.x1 + 4; x < WING.x2 - 1; x += 6) p.set(x, DECK_TOP, z, P.seaLantern);
}

function buildCourt(p: Plan): void {
  const { z1, z2, boss } = COURT;
  arenaSides(p, z1, z2);
  p.fill({ x1: WING.x1 + 2, x2: WING.x2 - 2, y1: DECK_TOP, y2: DECK_TOP, z1, z2 }, P.deepslateTiles);
  // A ring of polished blackstone round the Jailer's dais.
  for (let x = WING.x1 + 1; x < WING.x2; x++) {
    for (let z = z1; z <= z2; z++) {
      const d = Math.hypot(x - boss.x, z - boss.z);
      if (d <= 9 && d > 7.5) p.set(x, DECK_TOP, z, P.polishedBlackstone);
    }
  }
  p.fill({ x1: boss.x - 2, x2: boss.x + 2, y1: FLOOR, y2: FLOOR, z1: boss.z + 4, z2: boss.z + 6 }, P.blackstoneBricks);
  p.set(boss.x, FLOOR + 1, boss.z + 6, P.chiseledDeepslate);
  p.set(boss.x - 2, FLOOR + 1, boss.z + 6, P.soulLantern);
  p.set(boss.x + 2, FLOOR + 1, boss.z + 6, P.soulLantern);
  for (const [x, z] of [[478, 392], [496, 392], [478, 410], [496, 410]] as const) {
    p.fill({ x1: x, x2: x, y1: FLOOR, y2: FLOOR + 2, z1: z, z2: z }, P.blackstoneBricks);
    p.set(x, FLOOR + 3, z, P.seaLantern);
  }
}

function buildPit(p: Plan, b: { z1: number; z2: number }, kind: "blaze" | "raider"): void {
  arenaSides(p, b.z1, b.z2);
  const floor = kind === "blaze" ? P.blackstone : P.cobbledDeepslate;
  const accent = kind === "blaze" ? P.netherrack : P.darkOakPlanks;
  p.fill({ x1: WING.x1 + 2, x2: WING.x2 - 2, y1: DECK_TOP, y2: DECK_TOP, z1: b.z1, z2: b.z2 }, floor);
  for (let z = b.z1 + 2; z <= b.z2; z += 7) {
    for (let x = WING.x1 + 3; x < WING.x2 - 2; x += 7) {
      p.set(x, DECK_TOP, z, accent);
      p.set(x + 1, DECK_TOP, z, accent);
      p.set(x, DECK_TOP, z + 1, accent);
    }
  }
  // Dimmer than the trials, but you can see what is coming.
  for (let z = b.z1 + 5; z <= b.z2; z += 10) for (let x = WING.x1 + 5; x < WING.x2 - 2; x += 10) p.set(x, DECK_TOP, z, P.seaLantern);
  // Cover: a few broken wall stubs.
  for (let z = b.z1 + 10; z <= b.z2 - 6; z += 16) {
    p.fill({ x1: 479, x2: 481, y1: FLOOR, y2: FLOOR + 1, z1: z, z2: z }, P.crackedDeepslateBricks);
    p.fill({ x1: 493, x2: 495, y1: FLOOR, y2: FLOOR + 1, z1: z + 8, z2: z + 8 }, P.crackedDeepslateBricks);
  }
}

/**
 * Plan the whole wing, in source coordinates. Order matters: the deck and
 * its clearance first, every room on top of it, the gate last because it cuts
 * through the railing and the east wall.
 */
export function planEscapeWing(): EscapeOverlay {
  const p = new Plan();
  buildDeck(p);
  buildPit(p, SECTIONS.northPit, "blaze");
  buildSwitchboard(p);
  buildLavaLeap(p);
  buildHub(p);
  buildMobYard(p);
  buildCourt(p);
  buildPit(p, SECTIONS.southPit, "raider");
  buildGate(p);
  return p.blocks;
}

// ---------------------------------------------------------------------------
// Layout for the script, in *world* coordinates.

const wx = (x: number): number => x + PURGATORY.offsetX;
const wy = (y: number): number => y + PURGATORY.offsetY;
const wz = (z: number): number => z + PURGATORY.offsetZ;
const wbox = (b: { x1: number; x2: number; z1: number; z2: number }, y1 = FLOOR - 1, y2 = FLOOR + 8) => ({
  x1: wx(b.x1),
  x2: wx(b.x2),
  y1: wy(y1),
  y2: wy(y2),
  z1: wz(b.z1),
  z2: wz(b.z2),
});

/**
 * Everything the escape script needs to know about the wing, in world
 * coordinates. Written into the world pack as `scripts/layout.js` by the build,
 * so the script and the blocks cannot disagree.
 */
export function escapeLayout() {
  const floorY = wy(FLOOR);
  return {
    floorY,
    // Down to the bottom of the Lava Leap water (y27): from FLOOR - 1, falling
    // in the water counted as leaving the wing ("you're out", Joshua Dec 10).
    wing: wbox({ x1: WING.x1, x2: WING.x2, z1: WING.z1, z2: WING.z2 }, DECK_TOP - 4, FLOOR + 40),
    cells: Array.from({ length: CELL_COUNT }, (_, k) => ({ x: wx(476) + 0.5, y: floorY, z: wz(cellZ(k) + 2) + 0.5 })),
    hubCentre: { x: wx(WING.cx) + 0.5, y: floorY, z: wz(288) + 0.5 },
    fountain: { x: wx(WING.cx) + 0.5, y: floorY, z: wz(300) + 0.5, radius: 3.5 },
    hub: wbox({ x1: WING.x1, x2: WING.x2, z1: SECTIONS.hub.z1, z2: SECTIONS.hub.z2 }),
    switchboard: wbox({ x1: WING.x1, x2: WING.x2, z1: SECTIONS.switchboard.z1, z2: SECTIONS.switchboard.z2 }),
    levers: LEVERS.map((l) => ({ x: wx(l.x), y: wy(l.y), z: wz(l.z) })),
    leap: wbox({ x1: WING.x1, x2: WING.x2, z1: SECTIONS.lavaLeap.z1, z2: SECTIONS.lavaLeap.z2 }),
    leapGoal: wbox(LEAP.goal, LEAP_TOP + 1, LEAP_TOP + 3),
    leapStart: { x: wx(487) + 0.5, y: wy(FLOOR), z: wz(203) + 0.5 },
    mobYard: wbox(MOB_YARD),
    mobYardSpawns: [
      [478, 372], [496, 372], [487, 376], [478, 360], [496, 360],
    ].map(([x, z]) => ({ x: wx(x!) + 0.5, y: floorY, z: wz(z!) + 0.5 })),
    court: wbox(COURT),
    boss: { x: wx(COURT.boss.x) + 0.5, y: floorY, z: wz(COURT.boss.z) + 0.5 },
    northPit: wbox(NORTH_PIT),
    southPit: wbox(SOUTH_PIT),
    /** Standing in here, a prisoner who has not earned it is turned back. */
    gateCheck: wbox({ x1: WING.x2 - 1, x2: 512, z1: GATE.z1, z2: GATE.z2 }),
    /** Where an escaped prisoner is put: outside, at the top of the steps. */
    outside: { x: wx(535) + 0.5, y: floorY, z: wz(296) + 0.5 },
    /** Where a turned-back prisoner is put. */
    gateTurnBack: { x: wx(495) + 0.5, y: floorY, z: wz(296) + 0.5 },
    /** Sealed locker chests under the Evidence Room: two chests per player. */
    // Spaced two apart so no two chests ever join into a double chest.
    lockers: { x: wx(492), z: wz(310), yLow: wy(27), yHigh: wy(28), perRow: 5, rows: 8, step: 2 },
  };
}

export type EscapeLayout = ReturnType<typeof escapeLayout>;
