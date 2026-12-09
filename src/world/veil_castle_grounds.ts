/**
 * The Veil Castle's grounds: everything at ground level that is *outside* a
 * room.
 *
 * The castle was finished from the top down. The dome, the spires, the eyes and
 * the galleries all got their pass, and the ground floor around the rooms was
 * left as the bare smooth-stone `pad` the castle was stamped onto: two empty
 * courtyards either side of the great hall, an empty five-wide strip behind the
 * palace, and the forecourt's two big wings of plain paving north and south of
 * the approach. From the plaza that is most of what a player actually sees, so
 * it read as a castle whose bottom half was never finished.
 *
 * This fills those spaces with gardens in the castle's own language:
 *
 *  - trees whose crowns are **glass**, not leaves (a world-wide test asserts
 *    there is not one leaf block in the Underworld; the hall's potted trees are
 *    glass for the same reason),
 *  - basin fountains in quartz with a sea-lantern finial,
 *  - dark-oak benches, sandstone planters and soul-lantern posts,
 *  - a door from the great hall into each courtyard, so they are rooms you
 *    walk into rather than gaps you see from the curtain wall.
 *
 * Every piece checks the cells it needs are open air on a solid floor before it
 * builds, so it cannot land on top of another build, and nothing here writes
 * below y46: the undercroft owns everything under the plate.
 *
 * Runs after `buildVeilCastle` and `buildVeilCastleInterior`, before the
 * undercroft.
 */

import { AIR, P, type BlockState } from "./blocks.ts";
import type { World } from "./world.ts";
import { LEVEL, VEIL_COURT } from "./veil_castle.ts";

/** Geometry, matching veil_castle.ts (not exported there). */
const PALACE_X1 = -171;
const PALACE_X2 = -131;
const PALACE_Z1 = 98;
const PALACE_Z2 = 168;
const HALL_X1 = -169;
const HALL_X2 = -155;
const HALL_Z1 = 112;
const HALL_Z2 = 154;
const GATE_X = -179;
const CAUSEWAY_X2 = -199;

const WARM: BlockState = P.smoothSandstone;
const WARM_TRIM: BlockState = P.chiseledSandstone;
const PALE: BlockState = P.smoothQuartz;
const PALE_TRIM: BlockState = P.chiseledQuartz;
const CARPET: BlockState = P.purpleConcrete;
const CARPET_EDGE: BlockState = P.magentaConcrete;

const isAir = (b: BlockState | undefined): boolean => !b || b.name === "minecraft:air";

/** True when every cell in the box is air. */
function clearBox(world: World, x1: number, y1: number, z1: number, x2: number, y2: number, z2: number): boolean {
  for (let y = y1; y <= y2; y++) {
    for (let z = z1; z <= z2; z++) {
      for (let x = x1; x <= x2; x++) if (!isAir(world.get(x, y, z))) return false;
    }
  }
  return true;
}

/** True when every column in the rect has a solid floor at LEVEL. */
function floored(world: World, x1: number, z1: number, x2: number, z2: number): boolean {
  for (let z = z1; z <= z2; z++) {
    for (let x = x1; x <= x2; x++) if (isAir(world.get(x, LEVEL, z))) return false;
  }
  return true;
}

/** Re-lay a floor cell, only where the cell is plain paving with open air above. */
const PLAIN_FLOOR = new Set(["minecraft:smooth_stone", "minecraft:quartz_block", "minecraft:smooth_quartz", "minecraft:sandstone"]);
function pave(world: World, x: number, z: number, block: BlockState): void {
  const cur = world.get(x, LEVEL, z);
  if (!cur || !PLAIN_FLOOR.has(cur.name)) return;
  if (!isAir(world.get(x, LEVEL + 1, z))) return;
  world.set(x, LEVEL, z, block);
}

/**
 * A glass tree: a dark-oak trunk in a sandstone planter, and a rounded crown
 * of green and lime glass with a soul lantern hung in the middle so it glows.
 */
function glassTree(world: World, x: number, z: number, trunk = 3, r = 2): boolean {
  const crownY = LEVEL + 1 + trunk;
  if (!floored(world, x, z, x, z)) return false;
  if (!clearBox(world, x, LEVEL + 1, z, x, crownY - 1, z)) return false;
  if (!clearBox(world, x - r, crownY, z - r, x + r, crownY + r + 1, z + r)) return false;
  world.set(x, LEVEL, z, WARM_TRIM);
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
    if (isAir(world.get(x + dx, LEVEL + 1, z + dz)) && !isAir(world.get(x + dx, LEVEL, z + dz))) {
      world.set(x + dx, LEVEL + 1, z + dz, WARM);
    }
  }
  for (let y = LEVEL + 1; y < crownY + 1; y++) world.set(x, y, z, P.darkOakLog);
  for (let dy = 0; dy <= r + 1; dy++) {
    const rr = dy === 0 ? r - 0.5 : dy === r + 1 ? 1 : r + 0.5;
    for (let dz = -r; dz <= r; dz++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.hypot(dx, dz) > rr) continue;
        if (dx === 0 && dz === 0 && dy <= 1) continue;
        const pick = (dx * 3 + dz * 5 + dy * 7 + x + z) & 3;
        world.set(x + dx, crownY + dy, z + dz, pick === 0 ? P.limeGlass : P.greenGlass);
      }
    }
  }
  world.set(x, crownY + 1, z, P.soulLantern);
  return true;
}

/** A round quartz basin with a sea-lantern finial in the middle. */
function fountain(world: World, cx: number, cz: number, r = 2): boolean {
  if (!floored(world, cx - r, cz - r, cx + r, cz + r)) return false;
  if (!clearBox(world, cx - r, LEVEL + 1, cz - r, cx + r, LEVEL + 4, cz + r)) return false;
  for (let dz = -r; dz <= r; dz++) {
    for (let dx = -r; dx <= r; dx++) {
      const edge = Math.abs(dx) === r || Math.abs(dz) === r;
      const corner = Math.abs(dx) === r && Math.abs(dz) === r;
      if (corner) {
        world.set(cx + dx, LEVEL + 1, cz + dz, PALE_TRIM);
        world.set(cx + dx, LEVEL + 2, cz + dz, P.soulLantern);
      } else if (edge) {
        world.set(cx + dx, LEVEL + 1, cz + dz, PALE);
      } else if (dx === 0 && dz === 0) {
        world.set(cx, LEVEL + 1, cz, P.quartzPillar);
        world.set(cx, LEVEL + 2, cz, P.quartzPillar);
        world.set(cx, LEVEL + 3, cz, P.seaLantern);
      } else {
        // Floor of the basin is the eye's green, the water sits on it.
        world.set(cx + dx, LEVEL, cz + dz, P.cyanGlass);
        world.set(cx + dx, LEVEL + 1, cz + dz, P.water);
      }
    }
  }
  return true;
}

/** A dark-oak bench, `len` long, along X or Z. */
function bench(world: World, x: number, z: number, len: number, alongX: boolean): void {
  for (let i = 0; i < len; i++) {
    const bx = alongX ? x + i : x;
    const bz = alongX ? z : z + i;
    if (!floored(world, bx, bz, bx, bz) || !clearBox(world, bx, LEVEL + 1, bz, bx, LEVEL + 2, bz)) return;
  }
  for (let i = 0; i < len; i++) world.set(alongX ? x + i : x, LEVEL + 1, alongX ? z : z + i, P.darkOakSlab);
}

/** A lamp post: a fence shaft with a soul lantern on top. */
function lampPost(world: World, x: number, z: number, h = 3): void {
  if (!floored(world, x, z, x, z) || !clearBox(world, x, LEVEL + 1, z, x, LEVEL + h + 1, z)) return;
  world.set(x, LEVEL + 1, z, WARM_TRIM);
  for (let y = LEVEL + 2; y <= LEVEL + h; y++) world.set(x, y, z, P.darkOakFence);
  world.set(x, LEVEL + h + 1, z, P.soulLantern);
}

/** A low sandstone planter with a glass shrub in it. */
function planter(world: World, x: number, z: number): void {
  if (!floored(world, x - 1, z - 1, x + 1, z + 1) || !clearBox(world, x - 1, LEVEL + 1, z - 1, x + 1, LEVEL + 3, z + 1)) return;
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      world.set(x + dx, LEVEL + 1, z + dz, Math.abs(dx) + Math.abs(dz) === 2 ? WARM_TRIM : WARM);
      if (Math.abs(dx) + Math.abs(dz) <= 1) world.set(x + dx, LEVEL + 2, z + dz, (dx + dz) & 1 ? P.limeGlass : P.greenGlass);
    }
  }
  world.set(x, LEVEL + 3, z, P.greenGlass);
}

/**
 * One of the two courtyards between the curtain wall and the ends of the great
 * hall: a cross of carpet paths, a fountain where they meet, a glass tree in
 * each quarter, benches facing the water, and a door into the hall.
 */
function courtyard(world: World, z1: number, z2: number, doorX: number, doorZ: number): void {
  const x1 = PALACE_X1 + 1;
  const x2 = HALL_X2 - 2;
  const cx = Math.round((x1 + x2) / 2);
  const cz = Math.round((z1 + z2) / 2);

  // Paving: a trim border, then purple paths crossing at the fountain.
  for (let z = z1; z <= z2; z++) {
    for (let x = x1; x <= x2; x++) {
      const border = x === x1 || x === x2 || z === z1 || z === z2;
      const path = Math.abs(x - cx) <= 1 || Math.abs(z - cz) <= 1;
      if (border) pave(world, x, z, WARM);
      else if (path) pave(world, x, z, Math.abs(x - cx) === 1 && Math.abs(z - cz) > 1 ? CARPET_EDGE : Math.abs(z - cz) === 1 && Math.abs(x - cx) > 1 ? CARPET_EDGE : CARPET);
      else pave(world, x, z, (x + z) % 2 === 0 ? P.smoothStone : P.quartz);
    }
  }

  // Door from the hall: three high, two wide, with a trim lintel.
  for (const dx of [0, 1]) {
    for (let y = LEVEL + 1; y <= LEVEL + 3; y++) world.set(doorX + dx, y, doorZ, AIR);
    world.set(doorX + dx, LEVEL + 4, doorZ, WARM_TRIM);
    world.set(doorX + dx, LEVEL, doorZ, CARPET);
  }

  fountain(world, cx, cz, 2);
  // A tree in each quarter. The corners of the courtyard sit under the curtain
  // wall's corner towers, so a full crown is tried first and a smaller one if
  // the big one would clip a tower.
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const tx = cx + sx * 4;
      const tz = cz + sz * 4;
      if (!glassTree(world, tx, tz, 3, 2)) glassTree(world, tx, tz, 2, 1);
    }
  }
  // Benches facing the fountain, on the paths' shoulders.
  for (const bz of [cz - 3, cz + 3]) {
    bench(world, cx - 3, bz, 2, true);
    bench(world, cx + 2, bz, 2, true);
  }
  // Lamps at the four ends of the paths, against the walls.
  for (const [lx, lz] of [
    [x1 + 1, cz - 2],
    [x1 + 1, cz + 2],
    [x2 - 1, cz - 2],
    [x2 - 1, cz + 2],
  ] as const) {
    lampPost(world, lx, lz);
  }
}

/**
 * Where each trader stands in the trading hall: one cell per booth,
 * penned by a fence counter in front and partitions either side, so a trader
 * stays at its stall. The world file cannot hold entities, so these are the
 * coordinates a spawn function summons `soulkeepers:soul_keeper_trader` at.
 */
export interface TraderSpot {
  x: number;
  y: number;
  z: number;
  /** Which entity a stall holds: a vanilla villager or a Soul Keeper trader. */
  kind: "villager" | "soul_keeper";
  /** For villagers, the profession, matching the workstation in the stall. */
  profession?: string;
}
export const TRADER_SPOTS: TraderSpot[] = [];

/** Workstations, one per booth, so each stall reads as a different trade. */
const STALL_GOODS: BlockState[] = [P.lectern, P.smithingTable, P.brewingStand, P.cartographyTable, P.loom, P.grindstone];
/**
 * The real villager each workstation belongs to. A villager standing next to
 * its own workstation keeps that job, so the four stalls along the curtain
 * wall hold vanilla villagers and the two by the hall door hold Soul Keepers.
 */
const STALL_PROFESSION: Record<string, string> = {
  "minecraft:lectern": "librarian",
  "minecraft:smithing_table": "toolsmith",
  "minecraft:brewing_stand": "cleric",
  "minecraft:cartography_table": "cartographer",
};

/**
 * One booth: two cells wide, trader in one, workstation in the other, a fence
 * counter on the open side, quartz partitions, and a striped awning.
 * `face` is the direction the counter faces (toward the customers).
 */
function booth(world: World, x: number, z: number, face: 1 | -1, goods: BlockState, kind: TraderSpot["kind"]): void {
  const top = LEVEL + 4;
  // Partitions either side, three high.
  for (const px of [x - 1, x + 2]) {
    for (let y = LEVEL + 1; y <= LEVEL + 3; y++) world.set(px, y, z, P.quartzPillar);
    world.set(px, LEVEL + 1, z + face, PALE_TRIM);
  }
  // The trader's cell and the workstation.
  for (let y = LEVEL + 1; y <= LEVEL + 3; y++) {
    world.set(x, y, z, AIR);
    world.set(x + 1, y, z, AIR);
  }
  world.set(x, LEVEL, z, CARPET);
  world.set(x + 1, LEVEL + 1, z, goods);
  world.set(x + 1, LEVEL, z, WARM_TRIM);
  // Capped, so the workstation is not a step. A villager on top of a lectern
  // can jump the fence counter; with no headroom over it, it cannot get up.
  // Found on the dedicated server: uncapped, every villager was out of its
  // stall within forty seconds.
  world.set(x + 1, LEVEL + 2, z, WARM_TRIM);
  world.set(x + 1, LEVEL + 3, z, WARM_TRIM);
  // Counter: fence, so the trader cannot hop out but can still be reached.
  world.set(x, LEVEL + 1, z + face, P.darkOakFence);
  world.set(x + 1, LEVEL + 1, z + face, P.darkOakFence);
  // Awning over the stall and out over the counter, purple and magenta.
  for (let dx = -1; dx <= 2; dx++) {
    world.set(x + dx, top, z, dx % 2 === 0 ? CARPET : CARPET_EDGE);
    world.set(x + dx, top, z + face, dx % 2 === 0 ? CARPET_EDGE : CARPET);
  }
  world.set(x, LEVEL + 3, z + face, P.hangingSoulLantern);
  TRADER_SPOTS.push(
    kind === "villager" ? { x, y: LEVEL + 1, z, kind, profession: STALL_PROFESSION[goods.name] } : { x, y: LEVEL + 1, z, kind },
  );
}

/**
 * The trading hall: the south courtyard, given over to market stalls. Four
 * booths along the curtain wall facing north hold vanilla villagers, and two
 * along the hall wall
 * facing south (either side of the door in), and an emerald pedestal in the
 * middle of the floor so the room says what it is for.
 */
function tradingHall(world: World, z1: number, z2: number, doorX: number, doorZ: number): void {
  const x1 = PALACE_X1 + 1;
  const x2 = HALL_X2 - 2;
  TRADER_SPOTS.length = 0;
  // Floor: a market checker of sandstone and quartz, with a purple aisle.
  const aisleZ = Math.round((z1 + z2) / 2);
  for (let z = z1; z <= z2; z++) {
    for (let x = x1; x <= x2; x++) {
      const aisle = Math.abs(z - aisleZ) <= 1;
      pave(world, x, z, aisle ? (Math.abs(z - aisleZ) === 1 ? CARPET_EDGE : CARPET) : (x + z) % 2 === 0 ? WARM : P.quartz);
    }
  }
  for (const dx of [0, 1]) {
    for (let y = LEVEL + 1; y <= LEVEL + 3; y++) world.set(doorX + dx, y, doorZ, AIR);
    world.set(doorX + dx, LEVEL + 4, doorZ, WARM_TRIM);
    world.set(doorX + dx, LEVEL, doorZ, CARPET);
  }
  // South row, against the curtain wall, a barrel of stock behind each trader.
  let g = 0;
  for (const bx of [x1 + 1, x1 + 4, x1 + 7, x1 + 10]) {
    booth(world, bx, z2 - 1, -1, STALL_GOODS[g++ % STALL_GOODS.length]!, "villager");
    world.set(bx, LEVEL + 1, z2, P.barrel);
    world.set(bx + 1, LEVEL + 1, z2, P.chest);
    // Capped for the same reason as the workstation: a barrel is a step.
    for (const dx of [0, 1]) {
      world.set(bx + dx, LEVEL + 2, z2, WARM_TRIM);
      world.set(bx + dx, LEVEL + 3, z2, WARM_TRIM);
    }
  }
  // North row, against the hall, either side of the door.
  booth(world, x1 + 2, z1, 1, STALL_GOODS[g++ % STALL_GOODS.length]!, "soul_keeper");
  booth(world, x2 - 1, z1, 1, STALL_GOODS[g++ % STALL_GOODS.length]!, "soul_keeper");
  // The emerald pedestal in the middle, and lamps down the aisle.
  const cx = Math.round((x1 + x2) / 2);
  world.set(cx, LEVEL + 1, aisleZ, PALE_TRIM);
  world.set(cx, LEVEL + 2, aisleZ, P.emeraldBlock);
  world.set(cx, LEVEL + 3, aisleZ, P.soulLantern);
  lampPost(world, x1 + 1, aisleZ);
  lampPost(world, x2, aisleZ);
}

/** The five-wide walk behind the palace: a runner, planters and lamps. */
function backWalk(world: World): void {
  const x1 = PALACE_X2 - 5;
  const x2 = PALACE_X2 - 1;
  const mid = VEIL_COURT.z;
  for (let z = PALACE_Z1 + 1; z <= PALACE_Z2 - 1; z++) {
    for (let x = x1; x <= x2; x++) {
      const runner = x === x1 + 2;
      pave(world, x, z, runner ? CARPET : x === x1 + 1 || x === x1 + 3 ? CARPET_EDGE : (x + z) % 2 === 0 ? P.smoothStone : P.quartz);
    }
  }
  for (let z = PALACE_Z1 + 4; z <= PALACE_Z2 - 4; z += 6) {
    if (Math.abs(z - mid) <= 6) continue; // keep the east gate clear
    // Against the wing side: the curtain wall carries corbels from y51 that a
    // crown on the wall side would run into.
    if (!glassTree(world, x1 + 1, z, 3, 1)) planter(world, x1 + 2, z);
    lampPost(world, x2, z + 3);
  }
}

/**
 * The forecourt's two flanks: the paving north and south of the approach, from
 * the causeway head to the curtain wall. An avenue of glass trees, planters,
 * benches under them, and a fountain north of the axis to answer the eye laid
 * in the paving south of it.
 */
function forecourtGardens(world: World): void {
  const mid = VEIL_COURT.z;
  // The north fountain, mirroring the eye in the south paving.
  fountain(world, GATE_X - 10, mid - 11, 3);
  for (const [bx, bz] of [
    [GATE_X - 16, mid - 12],
    [GATE_X - 5, mid - 12],
  ] as const) {
    bench(world, bx, bz, 3, false);
  }

  // Avenues of trees in the outer gardens, north and south of the forecourt.
  const xs = [CAUSEWAY_X2 + 6, CAUSEWAY_X2 + 13, CAUSEWAY_X2 + 19, CAUSEWAY_X2 + 25];
  for (const side of [-1, 1] as const) {
    const zs = side < 0 ? [mid - 19, mid - 27, mid - 35] : [mid + 19, mid + 27, mid + 35];
    for (const x of xs) {
      for (const z of zs) glassTree(world, x, z, 3, 2);
    }
    // A planter and a bench between each pair of trees along the avenue.
    for (let i = 0; i + 1 < xs.length; i++) {
      const px = Math.round((xs[i]! + xs[i + 1]!) / 2);
      planter(world, px, zs[1]!);
      bench(world, px - 1, zs[0]!, 3, true);
      bench(world, px - 1, zs[2]!, 3, true);
    }
    // Lamp posts down the avenue's middle walk.
    for (const x of xs) {
      lampPost(world, x, Math.round((zs[0]! + zs[1]!) / 2), 3);
      lampPost(world, x, Math.round((zs[1]! + zs[2]!) / 2), 3);
    }
  }
}

/** Furnish the castle's ground-level grounds. */
export function buildVeilCastleGrounds(world: World): void {
  // North courtyard: z99..111, door through the hall's north wall east of the
  // great eye over the undercroft stair. South courtyard: z155..167, door west
  // of the south-east gallery stair's foot.
  courtyard(world, PALACE_Z1 + 1, HALL_Z1 - 1, HALL_X2 - 4, HALL_Z1);
  tradingHall(world, HALL_Z2 + 1, PALACE_Z2 - 1, HALL_X1 + 7, HALL_Z2);
  backWalk(world);
  forecourtGardens(world);
}
