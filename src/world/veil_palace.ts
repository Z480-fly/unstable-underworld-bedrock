/**
 * The Veil Castle, rebuilt (Dec 2026) from Joshua's concept art.
 *
 * Joshua's verdict on the previous castle: confusing, paths hard to find, walls
 * where doors should be. The concept shots (the Veil Company's palace from the
 * series) show a white fairy-tale palace: a long pale causeway with a purple
 * and gold runner, a wide open central arch, two huge green eyes flanking it,
 * blue cone-roofed spires everywhere and a dome over the middle.
 *
 * The plan is built for a seven-year-old to find their way round:
 *
 *   causeway (x -210..-200)  ->  forecourt (x -199..-180)  ->  THE GATE (x -179)
 *   -> entrance hall (x -178..-172) -> GRAND HALL (x -171..-141, under the dome)
 *        north door -> LIBRARY     (x -170..-132, z 100..114)
 *        south door -> TRADING HALL (x -170..-132, z 152..166)
 *        east door  -> THRONE ROOM  (x -140..-130, z 118..148)
 *        NW corner  -> stair down to the Undercroft
 *
 * Every room opens straight off the grand hall through a wide, lit arch with a
 * coloured runner leading to it, so there is one hub and nothing is more than
 * one door from it. Every room is lit with hidden light blocks as well as
 * lamps, so nothing is dark.
 *
 * Coordinates: LEVEL (y46) is the floor course; people stand at y47.
 */
import { AIR, P, stairs, type BlockState } from "./blocks.ts";
import { LANDMARKS } from "./layout.ts";
import { pad } from "./structures.ts";
import { eyeMosaic, LEVEL, VEIL_COURT } from "./veil_castle.ts";
import type { World } from "./world.ts";

const L = LEVEL;
const MID = VEIL_COURT.z; // 133, the axis everything is symmetric about

// --- palette, straight from the concept art -----------------------------------
const WALL = P.quartzBricks;
const WALL_SMOOTH = P.smoothQuartz;
const TRIM = P.chiseledQuartz;
const PILLAR = P.quartzPillar;
const BASE = P.calcite;
const ROOF = P.blueConcrete;
const ROOF_LIGHT = P.lightBlueConcrete;
const ROOF_TRIM = P.lightBlueTerracotta;
const GOLD = P.goldBlock;
const WINDOW = P.lightBlueGlassPane;
const RUNNER = P.purpleConcrete;
const RUNNER_EDGE = P.goldBlock;

/** Exported so tests, the map and the trader function agree with the build. */
export const PALACE = {
  causeway: { x1: -210, x2: -200, z1: MID - 5, z2: MID + 5 },
  forecourt: { x1: -199, x2: -180, z1: MID - 20, z2: MID + 20 },
  gateX: -179,
  gate: { z1: MID - 4, z2: MID + 4, top: L + 15 },
  front: { x1: -179, x2: -171 },
  entry: { x1: -178, x2: -172, z1: MID - 9, z2: MID + 9 },
  hall: { x1: -171, x2: -141, z1: 116, z2: 150, ceiling: L + 21 },
  library: { x1: -171, x2: -131, z1: 99, z2: 116, ceiling: L + 14 },
  trading: { x1: -171, x2: -131, z1: 150, z2: 167, ceiling: L + 14 },
  throne: { x1: -141, x2: -129, z1: 117, z2: 149, ceiling: L + 17 },
  dome: { x: -156, z: MID, radius: 10 },
  /** Doors off the grand hall: [x1, x2] along the wall, all 5 wide, 7 tall. */
  libraryDoor: { x1: -150, x2: -146, z: 116 },
  tradingDoor: { x1: -150, x2: -146, z: 150 },
  throneDoor: { x: -141, z1: MID - 3, z2: MID + 3 },
  /** Where the hall's undercroft stair starts (see veil_undercroft.ts). */
  undercroft: { x: -169, z: 117 },
  /** Where the beacon stands: on the gatehouse roof, above the arch. */
  beacon: { x: -175, z: MID },
} as const;

// --- small helpers ------------------------------------------------------------

function box(world: World, x1: number, y1: number, z1: number, x2: number, y2: number, z2: number, b: BlockState): void {
  world.fill(Math.min(x1, x2), Math.min(y1, y2), Math.min(z1, z2), Math.max(x1, x2), Math.max(y1, y2), Math.max(z1, z2), b);
}

function clear(world: World, x1: number, y1: number, z1: number, x2: number, y2: number, z2: number): void {
  box(world, x1, y1, z1, x2, y2, z2, AIR);
}

/** A hollow room: walls, floor, flat ceiling, air inside. */
function shell(world: World, r: { x1: number; x2: number; z1: number; z2: number }, top: number, wall = WALL): void {
  box(world, r.x1, L + 1, r.z1, r.x2, top, r.z2, wall);
  clear(world, r.x1 + 1, L + 1, r.z1 + 1, r.x2 - 1, top - 1, r.z2 - 1);
  // A plinth course and a cornice course so walls read as built, not extruded.
  for (let x = r.x1; x <= r.x2; x++) {
    for (const z of [r.z1, r.z2]) {
      world.set(x, L + 1, z, BASE);
      world.set(x, top, z, TRIM);
    }
  }
  for (let z = r.z1; z <= r.z2; z++) {
    for (const x of [r.x1, r.x2]) {
      world.set(x, L + 1, z, BASE);
      world.set(x, top, z, TRIM);
    }
  }
}

/** An arched opening through a wall. `axis` is the wall's own direction. */
function arch(world: World, axis: "x" | "z", at: number, from: number, to: number, height: number, trim = true): void {
  const mid = (from + to) / 2;
  const half = (to - from) / 2 + 0.5;
  for (let i = from; i <= to; i++) {
    // Round the top two courses off so it reads as an arch, not a slot.
    const off = Math.abs(i - mid) / half;
    const h = height - (off > 0.75 ? 2 : off > 0.45 ? 1 : 0);
    for (let y = L + 1; y <= L + h; y++) {
      if (axis === "z") world.set(at, y, i, AIR);
      else world.set(i, y, at, AIR);
    }
    if (trim) {
      if (axis === "z") world.set(at, L + h + 1, i, TRIM);
      else world.set(i, L + h + 1, at, TRIM);
    }
  }
  // Lamps either side of every doorway, so a door is the brightest thing on a wall.
  for (const i of [from - 1, to + 1]) {
    if (axis === "z") world.set(at, L + 4, i, P.seaLantern);
    else world.set(i, L + 4, at, P.seaLantern);
  }
}

/** Tall arched windows along a wall, every `step` blocks. */
function windows(world: World, axis: "x" | "z", at: number, from: number, to: number, y1: number, h: number, step = 4): void {
  for (let i = from; i <= to; i += step) {
    for (let y = y1; y < y1 + h; y++) {
      if (axis === "z") world.set(at, y, i, WINDOW);
      else world.set(i, y, at, WINDOW);
    }
    if (axis === "z") world.set(at, y1 + h, i, TRIM);
    else world.set(i, y1 + h, at, TRIM);
  }
}

/** A stepped cone roof, light-blue rings over a blue core, gold finial. */
function cone(world: World, cx: number, cz: number, r: number, baseY: number): number {
  let y = baseY;
  for (let rr = r; rr >= 0; rr--) {
    for (let k = 0; k < 2; k++) {
      for (let dx = -rr; dx <= rr; dx++) {
        for (let dz = -rr; dz <= rr; dz++) {
          const d = Math.hypot(dx, dz);
          if (d > rr + 0.4) continue;
          world.set(cx + dx, y, cz + dz, d > rr - 0.6 ? (y % 3 === 0 ? ROOF_TRIM : ROOF_LIGHT) : ROOF);
        }
      }
      y++;
    }
  }
  world.set(cx, y, cz, GOLD);
  world.set(cx, y + 1, cz, P.endRod);
  return y + 1;
}

/** A round tower with windows, a gold band and a cone roof. */
function roundTower(world: World, cx: number, cz: number, r: number, top: number, bottom = L + 1): void {
  for (let y = bottom; y <= top; y++) {
    for (let dx = -r; dx <= r; dx++) {
      for (let dz = -r; dz <= r; dz++) {
        const d = Math.hypot(dx, dz);
        if (d > r + 0.4) continue;
        const edge = d > r - 0.6;
        let b: BlockState = edge ? (y === bottom ? BASE : y === top ? TRIM : WALL_SMOOTH) : WALL;
        if (edge && (y - L) % 6 === 3 && y < top - 2 && (dx === 0 || dz === 0)) b = WINDOW;
        if (edge && y === top - 1) b = GOLD;
        world.set(cx + dx, y, cz + dz, b);
      }
    }
  }
  cone(world, cx, cz, r + 1, top + 1);
}

/** A square tower (used beside the gate), crenellated, with a cone. */
function squareTower(world: World, x1: number, z1: number, size: number, top: number): void {
  box(world, x1, L + 1, z1, x1 + size - 1, top, z1 + size - 1, WALL_SMOOTH);
  for (let y = L + 1; y <= top; y++) {
    for (const [x, z] of [[x1, z1], [x1 + size - 1, z1], [x1, z1 + size - 1], [x1 + size - 1, z1 + size - 1]] as const) {
      world.set(x, y, z, PILLAR);
    }
  }
  const c = Math.floor(size / 2);
  for (let y = L + 6; y < top - 2; y += 6) {
    world.set(x1, y, z1 + c, WINDOW);
    world.set(x1, y + 1, z1 + c, WINDOW);
  }
  box(world, x1, top, z1, x1 + size - 1, top, z1 + size - 1, TRIM);
  world.set(x1, top - 1, z1 + c, GOLD);
  cone(world, x1 + c, z1 + c, c + 1, top + 1);
}

/** A pitched roof over a rectangle, ridge along x. */
function roofAlongX(world: World, x1: number, x2: number, z1: number, z2: number, baseY: number): void {
  const half = Math.ceil((z2 - z1) / 2);
  for (let i = 0; i <= half; i++) {
    const y = baseY + i;
    for (let x = x1; x <= x2; x++) {
      for (const z of [z1 + i, z2 - i]) {
        world.set(x, y, z, i === half ? ROOF_TRIM : (x - x1) % 4 === 0 ? ROOF_LIGHT : ROOF);
        // Fill the gable under the slope so there is no hollow showing.
        for (let yy = baseY; yy < y; yy++) world.set(x, yy, z, ROOF);
      }
    }
  }
}

/** A pitched roof, ridge along z. */
function roofAlongZ(world: World, x1: number, x2: number, z1: number, z2: number, baseY: number): void {
  const half = Math.ceil((x2 - x1) / 2);
  for (let i = 0; i <= half; i++) {
    const y = baseY + i;
    for (let z = z1; z <= z2; z++) {
      for (const x of [x1 + i, x2 - i]) {
        world.set(x, y, z, i === half ? ROOF_TRIM : (z - z1) % 4 === 0 ? ROOF_LIGHT : ROOF);
        for (let yy = baseY; yy < y; yy++) world.set(x, yy, z, ROOF);
      }
    }
  }
}

/** Invisible light blocks on a grid at head height, so a room is never dark. */
function lightRoom(world: World, x1: number, z1: number, x2: number, z2: number, y = L + 4, step = 5): void {
  for (let x = x1; x <= x2; x += step) {
    for (let z = z1; z <= z2; z += step) {
      if (world.get(x, y, z)?.name === AIR.name || world.get(x, y, z) === undefined) world.set(x, y, z, P.lightBlock);
    }
  }
}

/** A chandelier: chain from the ceiling, a ring of lanterns. */
function chandelier(world: World, x: number, z: number, ceiling: number, drop: number): void {
  for (let y = ceiling - 1; y > ceiling - drop; y--) world.set(x, y, z, P.chain);
  const y = ceiling - drop;
  world.set(x, y, z, GOLD);
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) world.set(x + dx, y, z + dz, P.hangingLantern);
  world.set(x, y - 1, z, P.hangingLantern);
}

/** A runner on the floor between two points (axis-aligned), 3 wide with gold edges. */
function runner(world: World, axis: "x" | "z", at: number, from: number, to: number, colour: BlockState, half = 1): void {
  for (let i = Math.min(from, to); i <= Math.max(from, to); i++) {
    for (let d = -half - 1; d <= half + 1; d++) {
      const b = Math.abs(d) === half + 1 ? RUNNER_EDGE : colour;
      if (axis === "x") world.set(i, L, at + d, b);
      else world.set(at + d, L, i, b);
    }
  }
}

// --- the pieces -----------------------------------------------------------------

function ground(world: World): void {
  const lm = LANDMARKS.veilCastle;
  pad(world, { kind: "rect", x1: lm.footprint.x1, z1: lm.footprint.z1, x2: lm.footprint.x2, z2: lm.footprint.z2 }, L, BASE, P.sandstone);
  // Wipe whatever stood here before, up to just under the sky canopy.
  clear(world, lm.footprint.x1, L + 1, lm.footprint.z1, lm.footprint.x2, 91, lm.footprint.z2);
  box(world, lm.footprint.x1, L, lm.footprint.z1, lm.footprint.x2, L, lm.footprint.z2, BASE);
}

function causewayAndForecourt(world: World): void {
  const c = PALACE.causeway;
  // The causeway: a pale deck on piers, a purple runner, low walls and lamps.
  clear(world, c.x1, L + 1, c.z1, c.x2, 70, c.z2);
  box(world, c.x1, L, c.z1, c.x2, L, c.z2, WALL_SMOOTH);
  for (const px of [-208, -201]) box(world, px, 20, c.z1 + 1, px + 1, L - 1, c.z2 - 1, WALL);
  for (let x = c.x1; x <= c.x2; x++) {
    for (const z of [c.z1, c.z2]) {
      world.set(x, L + 1, z, (x - c.x1) % 4 === 0 ? PILLAR : P.quartzSlab);
      if ((x - c.x1) % 4 === 0) world.set(x, L + 2, z, P.lantern);
    }
  }
  runner(world, "x", MID, c.x1, c.x2, RUNNER);

  // The forecourt: white paving, the runner up the middle, two diamond
  // medallions in purple and gold, balustrades, lamp posts and fountains.
  const f = PALACE.forecourt;
  clear(world, f.x1, L + 1, f.z1, f.x2, 91, f.z2);
  box(world, f.x1, L - 3, f.z1, f.x2, L - 1, f.z2, BASE);
  box(world, f.x1, L, f.z1, f.x2, L, f.z2, WALL_SMOOTH);
  for (let x = f.x1; x <= f.x2; x++) {
    for (let z = f.z1; z <= f.z2; z++) {
      if ((x + z) % 2 === 0 && Math.abs(z - MID) > 4) world.set(x, L, z, P.polishedDiorite);
    }
  }
  for (const mx of [-194, -185]) {
    for (let dx = -5; dx <= 5; dx++) {
      for (let dz = -5; dz <= 5; dz++) {
        const d = Math.abs(dx) + Math.abs(dz);
        if (d <= 5) world.set(mx + dx, L, MID + dz, d === 5 ? GOLD : d >= 3 ? P.magentaConcrete : RUNNER);
      }
    }
  }
  runner(world, "x", MID, f.x1, PALACE.gateX - 1, RUNNER);
  // Balustrades on the long sides, with an opening in the middle of each.
  for (let x = f.x1; x <= f.x2; x++) {
    for (const z of [f.z1, f.z2]) {
      if (Math.abs(x - (f.x1 + f.x2) / 2) < 2) continue;
      world.set(x, L + 1, z, (x - f.x1) % 4 === 0 ? PILLAR : P.quartzSlab);
    }
  }
  // Lamp posts along the runner.
  for (let x = f.x1 + 2; x <= f.x2 - 2; x += 5) {
    for (const dz of [-6, 6]) {
      for (let y = L + 1; y <= L + 3; y++) world.set(x, y, MID + dz, PILLAR);
      world.set(x, L + 4, MID + dz, P.seaLantern);
      world.set(x, L + 5, MID + dz, P.endRod);
    }
  }
  // Two fountains.
  for (const fz of [MID - 13, MID + 13]) {
    const fx = -190;
    for (let dx = -3; dx <= 3; dx++) {
      for (let dz = -3; dz <= 3; dz++) {
        const d = Math.hypot(dx, dz);
        if (d > 3.4) continue;
        world.set(fx + dx, L + 1, fz + dz, d > 2.4 ? TRIM : P.water);
      }
    }
    for (let y = L + 1; y <= L + 4; y++) world.set(fx, y, fz, PILLAR);
    world.set(fx, L + 5, fz, P.seaLantern);
  }
  lightRoom(world, f.x1, f.z1, f.x2, f.z2, L + 3, 7);
}

function frontFacade(world: World): void {
  const { x1, x2 } = PALACE.front;
  const z1 = 99;
  const z2 = 167;
  const top = L + 24;
  box(world, x1, L + 1, z1, x2, top, z2, WALL);
  // Pilasters and a gold band every few courses on the west face.
  for (let z = z1; z <= z2; z++) {
    for (let y = L + 1; y <= top; y++) {
      if ((z - z1) % 6 === 0) world.set(x1, y, z, PILLAR);
      if (y === L + 1) world.set(x1, y, z, BASE);
      if (y === L + 13 || y === top) world.set(x1, y, z, TRIM);
    }
    // Crenellations and little pinnacles along the top.
    if ((z - z1) % 2 === 0) world.set(x1, top + 1, z, WALL_SMOOTH);
    if ((z - z1) % 12 === 6) {
      world.set(x1, top + 2, z, PILLAR);
      world.set(x1, top + 3, z, GOLD);
    }
  }
  // Two rows of windows.
  windows(world, "z", x1, z1 + 3, z2 - 3, L + 4, 4, 6);
  windows(world, "z", x1, z1 + 3, z2 - 3, L + 16, 4, 6);
  // The roof behind the parapet.
  roofAlongZ(world, x1 + 1, x2, z1, z2, top + 1);

  // The great eyes, one each side of the gate, the way the concept has them.
  eyeMosaic(world, x1 - 1, L + 12, MID - 20, 7, 5, "zy", 0x7e11);
  eyeMosaic(world, x1 - 1, L + 12, MID + 20, 7, 5, "zy", 0x7e12);

  // The gate towers and the two corner towers.
  squareTower(world, x1 - 2, MID - 9, 5, L + 34);
  squareTower(world, x1 - 2, MID + 5, 5, L + 34);
  roundTower(world, x1 + 2, z1 + 2, 4, L + 36);
  roundTower(world, x1 + 2, z2 - 2, 4, L + 36);

  // The gate: wide, tall and OPEN. Nothing stands in it.
  const g = PALACE.gate;
  for (let x = x1 - 2; x <= x2; x++) arch(world, "z", x, g.z1, g.z2, g.top - L, x === x1 - 2);
  // Floodlights: invisible light blocks a few blocks out from the facade, so
  // the white front glows at night the way it does in the concept shots.
  for (let z = z1; z <= z2; z += 4) {
    for (const y of [L + 3, L + 10, L + 17, L + 24]) {
      const x = x1 - 3;
      if (world.get(x, y, z)?.name === AIR.name) world.set(x, y, z, P.lightBlock);
    }
  }
  // An eye over the arch, smaller, so the gate itself is watched.
  eyeMosaic(world, x1 - 1, L + 21, MID, 3, 2, "zy", 0x7e13);

  // The entrance hall behind the gate: a bright vaulted passage into the hub.
  const e = PALACE.entry;
  clear(world, e.x1, L + 1, e.z1, e.x2, L + 14, e.z2);
  for (let x = e.x1; x <= e.x2; x++) {
    for (const z of [e.z1, e.z2]) for (let y = L + 1; y <= L + 14; y++) world.set(x, y, z, y % 4 === 0 ? TRIM : WALL);
  }
  for (let x = e.x1; x <= e.x2; x += 3) chandelier(world, x, MID, L + 15, 4);
  runner(world, "x", MID, PALACE.gateX, PALACE.hall.x1, RUNNER);
  lightRoom(world, e.x1, e.z1 + 1, e.x2, e.z2 - 1);
}

function grandHall(world: World): void {
  const h = PALACE.hall;
  shell(world, h, h.ceiling);
  // Floor: a checker of calcite and polished deepslate, like the concept's dark
  // hall floor, with the runner straight through to the throne.
  for (let x = h.x1 + 1; x < h.x2; x++) {
    for (let z = h.z1 + 1; z < h.z2; z++) world.set(x, L, z, (x + z) % 2 ? BASE : P.polishedDeepslate);
  }
  runner(world, "x", MID, h.x1, h.x2, RUNNER);
  // Runners to the side doors, so the floor itself shows the way.
  runner(world, "z", -148, h.z1, MID - 3, P.lightBlueConcrete); // library: blue
  runner(world, "z", -148, MID + 3, h.z2, P.greenConcrete); // trading hall: green

  // The way in from the entrance hall.
  arch(world, "z", h.x1, MID - 4, MID + 4, 11);

  // Columns down both sides.
  for (let x = h.x1 + 6; x <= h.x2 - 4; x += 6) {
    for (const z of [h.z1 + 8, h.z2 - 8]) {
      for (let y = L + 1; y < h.ceiling; y++) world.set(x, y, z, y === L + 1 ? BASE : y >= h.ceiling - 2 ? TRIM : PILLAR);
      world.set(x, L + 6, z + (z < MID ? 1 : -1), P.lantern);
    }
  }

  // Galleries along the north and south walls at y56, with a stair up to each.
  const gy = L + 10;
  for (const [gz1, gz2, stairZ, dir] of [
    [h.z1 + 1, h.z1 + 4, h.z1 + 5, -1],
    [h.z2 - 4, h.z2 - 1, h.z2 - 5, 1],
  ] as const) {
    box(world, h.x1 + 1, gy, gz1, h.x2 - 1, gy, gz2, WALL_SMOOTH);
    const edge = dir < 0 ? gz2 : gz1;
    for (let x = h.x1 + 1; x < h.x2; x++) world.set(x, gy + 1, edge, (x - h.x1) % 3 === 0 ? PILLAR : P.quartzSlab);
    // Corbels under the gallery edge.
    for (let x = h.x1 + 3; x < h.x2; x += 3) world.set(x, gy - 1, edge, TRIM);
    // The stair: nine steps rising west, from the hall floor to the gallery.
    const sx2 = h.x2 - 2; // bottom step
    for (let i = 0; i < gy - L; i++) {
      const x = sx2 - i;
      for (let w = 0; w < 3; w++) {
        const z = stairZ + w * (dir < 0 ? 1 : -1);
        world.set(x, L + 1 + i, z, stairs("minecraft:quartz_stairs", 1));
        for (let y = L + 1; y < L + 1 + i; y++) world.set(x, y, z, WALL_SMOOTH);
        for (let y = L + 2 + i; y < L + 5 + i && y < gy; y++) world.set(x, y, z, AIR);
      }
    }
    // Open the gallery rail where the stair arrives.
    const top = sx2 - (gy - L) + 1;
    for (let x = top - 2; x <= top; x++) world.set(x, gy + 1, edge, AIR);
    box(world, top - 2, gy, Math.min(edge, stairZ), top, gy, Math.max(edge, stairZ + 2 * (dir < 0 ? 1 : -1)), WALL_SMOOTH);
  }

  // Tall windows high on the walls, above the galleries.
  windows(world, "x", h.z1, h.x1 + 3, h.x2 - 3, gy + 3, 6, 4);
  windows(world, "x", h.z2, h.x1 + 3, h.x2 - 3, gy + 3, 6, 4);

  // The ceiling: a red and white pattern like the concept, with a round
  // opening into the dome.
  const d = PALACE.dome;
  for (let x = h.x1 + 1; x < h.x2; x++) {
    for (let z = h.z1 + 1; z < h.z2; z++) {
      const r = Math.hypot(x - d.x, z - d.z);
      if (r < d.radius - 1) world.set(x, h.ceiling, z, AIR);
      else {
        const ring = Math.floor(r) % 4 === 0;
        const diag = (Math.abs(x - d.x) === Math.abs(z - d.z));
        world.set(x, h.ceiling, z, ring || diag ? P.redNetherBricks : (x + z) % 3 === 0 ? TRIM : WALL_SMOOTH);
      }
    }
  }
  for (const [cx, cz] of [[h.x1 + 6, MID], [h.x2 - 4, MID - 9], [h.x2 - 4, MID + 9]] as const) chandelier(world, cx, cz, h.ceiling, 5);

  // The doors off the hub. Wide, tall, lit, and each with its own runner.
  arch(world, "x", PALACE.libraryDoor.z, PALACE.libraryDoor.x1, PALACE.libraryDoor.x2, 7);
  arch(world, "x", PALACE.tradingDoor.z, PALACE.tradingDoor.x1, PALACE.tradingDoor.x2, 7);
  arch(world, "z", PALACE.throneDoor.x, PALACE.throneDoor.z1, PALACE.throneDoor.z2, 9);

  lightRoom(world, h.x1 + 1, h.z1 + 1, h.x2 - 1, h.z2 - 1);
  lightRoom(world, h.x1 + 2, h.z1 + 2, h.x2 - 1, h.z2 - 1, gy + 4, 6);
}

function domeOverHall(world: World): void {
  const d = PALACE.dome;
  const base = PALACE.hall.ceiling;
  const drumTop = base + 9;
  // The drum: a ring wall with windows.
  for (let y = base; y <= drumTop; y++) {
    for (let dx = -d.radius; dx <= d.radius; dx++) {
      for (let dz = -d.radius; dz <= d.radius; dz++) {
        const r = Math.hypot(dx, dz);
        if (r > d.radius + 0.4) continue;
        if (r > d.radius - 0.6) {
          const win = y > base + 2 && y < drumTop - 1 && (Math.abs(dx) <= 1 || Math.abs(dz) <= 1 || Math.abs(Math.abs(dx) - Math.abs(dz)) <= 1);
          world.set(d.x + dx, y, d.z + dz, y === drumTop ? GOLD : win ? P.lightBlueGlass : WALL_SMOOTH);
        } else world.set(d.x + dx, y, d.z + dz, AIR);
      }
    }
  }
  // The dome: a light-blue shell with blue ribs, gold lantern on top.
  const R = d.radius;
  for (let dy = 0; dy <= R; dy++) {
    const rr = Math.sqrt(Math.max(0, R * R - dy * dy));
    for (let dx = -R; dx <= R; dx++) {
      for (let dz = -R; dz <= R; dz++) {
        const r = Math.hypot(dx, dz);
        if (r <= rr + 0.5 && r > rr - 0.9) {
          const rib = dx === 0 || dz === 0 || Math.abs(dx) === Math.abs(dz);
          world.set(d.x + dx, drumTop + 1 + dy, d.z + dz, rib ? ROOF : ROOF_LIGHT);
        }
      }
    }
  }
  const lanternY = drumTop + 1 + R;
  for (let y = lanternY; y <= lanternY + 2; y++) world.set(d.x, y, d.z, y === lanternY + 1 ? P.seaLantern : GOLD);
  world.set(d.x, lanternY + 3, d.z, P.endRod);
  // Inside the dome, a big chandelier hanging into the hall.
  chandelier(world, d.x, d.z, drumTop + R, 24);
  lightRoom(world, d.x - 6, d.z - 6, d.x + 6, d.z + 6, base + 4, 6);
  // Hall roof around the drum, flat with a parapet.
  const h = PALACE.hall;
  for (let x = h.x1; x <= h.x2; x++) {
    for (let z = h.z1; z <= h.z2; z++) {
      if (Math.hypot(x - d.x, z - d.z) > d.radius + 0.4) world.set(x, h.ceiling + 1, z, ROOF);
      if ((x === h.x1 || x === h.x2 || z === h.z1 || z === h.z2) && (x + z) % 2 === 0) world.set(x, h.ceiling + 2, z, WALL_SMOOTH);
    }
  }
  for (const [x, z] of [[h.x1 + 1, h.z1 + 1], [h.x1 + 1, h.z2 - 1], [h.x2 - 1, h.z1 + 1], [h.x2 - 1, h.z2 - 1]] as const) {
    roundTower(world, x, z, 2, h.ceiling + 8, h.ceiling + 1);
  }
}

function library(world: World): void {
  const r = PALACE.library;
  shell(world, r, r.ceiling);
  // Dark floor and a purple aisle down the middle.
  box(world, r.x1 + 1, L, r.z1 + 1, r.x2 - 1, L, r.z2 - 1, P.deepslateTiles);
  const aisle = Math.round((r.z1 + r.z2) / 2) + 1; // z 108
  runner(world, "x", aisle, r.x1 + 1, r.x2 - 1, RUNNER);
  // The way in from the hall arrives on the blue runner.
  runner(world, "z", -148, aisle, r.z2, P.lightBlueConcrete);
  // Quartz columns with bookshelf bays between them along both long walls.
  for (let x = r.x1 + 1; x < r.x2; x++) {
    const column = (x - r.x1) % 5 === 0;
    for (const z of [r.z1 + 1, r.z2 - 1]) {
      if (z === r.z2 - 1 && x >= PALACE.libraryDoor.x1 - 1 && x <= PALACE.libraryDoor.x2 + 1) continue;
      for (let y = L + 1; y < r.ceiling; y++) {
        world.set(x, y, z, column ? PILLAR : y < L + 8 ? P.bookshelf : y === L + 8 ? TRIM : WALL_SMOOTH);
      }
    }
  }
  // Free-standing shelf stacks with reading tables between them.
  for (let x = r.x1 + 4; x < r.x2 - 3; x += 7) {
    if (x >= PALACE.libraryDoor.x1 - 3 && x <= PALACE.libraryDoor.x2 + 3) continue;
    for (const z of [r.z1 + 3, r.z2 - 3]) {
      for (let dx = 0; dx < 3; dx++) for (let y = L + 1; y <= L + 3; y++) world.set(x + dx, y, z, P.bookshelf);
      world.set(x + 1, L + 4, z, P.lantern);
    }
    world.set(x + 1, L + 1, aisle - 3, P.lectern);
    world.set(x + 1, L + 1, aisle + 3, P.lectern);
  }
  // An enchanting nook at the far east end, ringed by shelves.
  const ex = r.x2 - 4;
  world.set(ex, L + 1, aisle, P.enchantingTable);
  for (let dz = -2; dz <= 2; dz++) for (let y = L + 1; y <= L + 2; y++) world.set(r.x2 - 1, y, aisle + dz, P.bookshelf);
  // Windows high on the outside (north) wall, chandeliers down the aisle.
  windows(world, "x", r.z1, r.x1 + 3, r.x2 - 3, L + 9, 3, 5);
  for (let x = r.x1 + 5; x < r.x2; x += 8) chandelier(world, x, aisle, r.ceiling, 4);
  roofAlongX(world, r.x1, r.x2, r.z1, r.z2, r.ceiling + 1);
  lightRoom(world, r.x1 + 2, r.z1 + 2, r.x2 - 2, r.z2 - 2);
}

/** The trader stalls, at the exact spots the Soul Keepers pack's trader function uses. */
export const STALLS = {
  villagers: [-169, -166, -163, -160], // x of each villager cell, at z 166
  keepers: [-168, -158], // x of each Keeper trader, at z 155
} as const;

function tradingHall(world: World): void {
  const r = PALACE.trading;
  shell(world, r, r.ceiling);
  box(world, r.x1 + 1, L, r.z1 + 1, r.x2 - 1, L, r.z2 - 1, P.smoothSandstone);
  const aisle = 159;
  runner(world, "x", aisle, r.x1 + 1, r.x2 - 1, P.greenConcrete);
  runner(world, "z", -148, r.z1, aisle, P.greenConcrete);

  // Villager stalls on the back (south) wall: trader cell, workstation, a
  // partition; a fence counter in front and an awning that keeps them in.
  const goods = [P.lectern, P.smithingTable, P.brewingStand, P.cartographyTable];
  STALLS.villagers.forEach((x, i) => {
    const zBack = r.z2 - 1; // 166
    world.set(x + 1, L + 1, zBack, goods[i]!);
    for (let y = L + 1; y <= L + 2; y++) world.set(x + 2, y, zBack, WALL_SMOOTH);
    for (let y = L + 1; y <= L + 2; y++) world.set(x - 1, y, zBack, WALL_SMOOTH);
    world.set(x, L + 1, zBack - 1, P.darkOakFence);
    world.set(x + 1, L + 1, zBack - 1, P.darkOakFence);
    for (let dx = -1; dx <= 2; dx++) world.set(x + dx, L + 3, zBack - 1, i % 2 ? P.purpleConcrete : P.whiteConcrete);
    for (let dx = -1; dx <= 2; dx++) world.set(x + dx, L + 3, zBack, P.whiteConcrete);
  });
  // Soul Keeper stalls by the hall door: green-canopied booths, open to the aisle.
  for (const x of STALLS.keepers) {
    const z = 155;
    for (let dx = -2; dx <= 2; dx++) {
      world.set(x + dx, L + 1, z - 2, WALL_SMOOTH);
      world.set(x + dx, L + 5, z - 2, P.greenConcrete);
      world.set(x + dx, L + 5, z - 1, P.greenConcrete);
      world.set(x + dx, L + 5, z, P.limeGlass);
    }
    for (const dx of [-2, 2]) for (let y = L + 1; y <= L + 4; y++) for (const zz of [z - 1, z]) world.set(x + dx, y, zz, PILLAR);
    for (const dx of [-1, 0, 1]) world.set(x + dx, L + 1, z + 1, P.darkOakFence);
    world.set(x, L + 4, z + 1, P.lantern);
  }
  // Market dressing down the middle: barrels and crates, out of the aisle.
  for (let x = r.x1 + 4; x < r.x2 - 2; x += 6) {
    if (x >= PALACE.tradingDoor.x1 - 2 && x <= PALACE.tradingDoor.x2 + 2) continue;
    if (STALLS.keepers.some((k) => Math.abs(k - x) <= 3)) continue;
    world.set(x, L + 1, aisle - 3, P.barrel);
    world.set(x + 1, L + 1, aisle - 3, P.chest);
  }
  windows(world, "x", r.z2, r.x1 + 3, r.x2 - 3, L + 7, 3, 5);
  for (let x = r.x1 + 5; x < r.x2; x += 8) chandelier(world, x, aisle, r.ceiling, 4);
  roofAlongX(world, r.x1, r.x2, r.z1, r.z2, r.ceiling + 1);
  lightRoom(world, r.x1 + 2, r.z1 + 2, r.x2 - 2, r.z2 - 2);
}

function throneRoom(world: World): void {
  const r = PALACE.throne;
  shell(world, r, r.ceiling);
  box(world, r.x1 + 1, L, r.z1 + 1, r.x2 - 1, L, r.z2 - 1, P.polishedDeepslate);
  // The red carpet from the door to the dais.
  for (let x = r.x1 + 1; x <= r.x2 - 5; x++) for (let dz = -2; dz <= 2; dz++) world.set(x, L + 1, MID + dz, P.redCarpet);
  for (let x = r.x1; x <= r.x2 - 5; x++) for (const dz of [-3, 3]) world.set(x, L, MID + dz, GOLD);
  // The dais: three steps up, a throne of quartz and gold facing the door.
  for (let step = 0; step < 3; step++) {
    box(world, r.x2 - 4 + step, L + 1, MID - 4 + step, r.x2 - 1, L + 1 + step, MID + 4 - step, WALL_SMOOTH);
  }
  const tx = r.x2 - 2;
  const ty = L + 4;
  world.set(tx, ty, MID, stairs("minecraft:quartz_stairs", 1));
  for (let y = ty; y <= ty + 4; y++) world.set(tx + 1, y, MID, y === ty + 4 ? GOLD : P.greenConcrete);
  for (const dz of [-1, 1]) {
    world.set(tx, ty, MID + dz, P.quartzSlab);
    for (let y = ty; y <= ty + 2; y++) world.set(tx + 1, y, MID + dz, GOLD);
  }
  // A great eye behind the throne.
  eyeMosaic(world, r.x2, L + 11, MID, 6, 4, "zy", 0x7e21);
  // Cross windows down both long walls, like the concept's throne room.
  for (let x = r.x1 + 3; x < r.x2 - 2; x += 4) {
    for (const z of [r.z1, r.z2]) {
      for (let y = L + 4; y <= L + 11; y++) world.set(x, y, z, P.lightBlueGlass);
      world.set(x - 1, L + 9, z, P.lightBlueGlass);
      world.set(x + 1, L + 9, z, P.lightBlueGlass);
    }
  }
  // Banners of colour between the windows: purple and gold hangings.
  for (let x = r.x1 + 5; x < r.x2 - 2; x += 4) {
    for (const z of [r.z1 + 1, r.z2 - 1]) for (let y = L + 6; y <= L + 11; y++) world.set(x, y, z, y === L + 6 ? GOLD : P.purpleConcrete);
  }
  chandelier(world, r.x1 + 5, MID, r.ceiling, 5);
  roofAlongZ(world, r.x1, r.x2, r.z1, r.z2, r.ceiling + 1);
  // Two spires on the east corners.
  roundTower(world, r.x2 - 1, r.z1 + 1, 3, L + 28);
  roundTower(world, r.x2 - 1, r.z2 - 1, 3, L + 28);
  lightRoom(world, r.x1 + 1, r.z1 + 2, r.x2 - 2, r.z2 - 2);
}

function outerSpires(world: World): void {
  // Corner spires on the far corners of both wings, the skyline the concept has.
  for (const [x, z] of [
    [-133, 101],
    [-133, 165],
    [-169, 101],
    [-169, 165],
  ] as const) {
    // Turrets standing on the wing roofs, not on the floor: at ground level
    // they filled the rooms' corners and walled up two trader stalls.
    roundTower(world, x, z, 3, L + 30, PALACE.library.ceiling + 1);
  }
  // Little pinnacles along the wing ridges.
  for (const z of [108, 159]) {
    for (let x = -165; x <= -137; x += 7) {
      const ridge = L + 14 + 1 + 9;
      for (let y = ridge; y <= ridge + 2; y++) world.set(x, y, z, WALL_SMOOTH);
      world.set(x, ridge + 3, z, GOLD);
    }
  }
}

/**
 * Builds the whole Veil Castle. Replaces the old veil_castle / interior /
 * grounds trio in `buildAllAreas`; the undercroft still runs straight after.
 */
export function buildVeilPalace(world: World): void {
  ground(world);
  causewayAndForecourt(world);
  library(world);
  tradingHall(world);
  throneRoom(world);
  grandHall(world);
  domeOverHall(world);
  frontFacade(world);
  outerSpires(world);
  // The doors are cut last of all, so no room built after another can wall one up.
  const h = PALACE.hall;
  arch(world, "x", PALACE.libraryDoor.z, PALACE.libraryDoor.x1, PALACE.libraryDoor.x2, 7);
  arch(world, "x", PALACE.tradingDoor.z, PALACE.tradingDoor.x1, PALACE.tradingDoor.x2, 7);
  arch(world, "z", PALACE.throneDoor.x, PALACE.throneDoor.z1, PALACE.throneDoor.z2, 9);
  arch(world, "z", h.x1, MID - 4, MID + 4, 11);
  for (let x = PALACE.front.x1 - 2; x <= PALACE.front.x2; x++) arch(world, "z", x, PALACE.gate.z1, PALACE.gate.z2, PALACE.gate.top - L, false);
  world.protect(PALACE.gateX - 10, MID, 26);
  world.protect(-150, MID, 44);
}
