/**
 * The Veil Castle's ground level: courtyards, trading hall, back walk and
 * forecourt gardens. These pin the claims a screenshot cannot check: that the
 * trading stalls actually hold a trader, and that the furniture pass lands.
 */
import { describe, expect, test } from "bun:test";
import { buildSceneWorld } from "./scene.ts";
import { TRADER_SPOTS } from "./veil_castle_grounds.ts";
import { LEVEL } from "./veil_castle.ts";

const world = buildSceneWorld().world;
const name = (x: number, y: number, z: number): string => world.get(x, y, z)?.name ?? "minecraft:air";
const count = (x1: number, z1: number, x2: number, z2: number, y1: number, y2: number, block: string): number => {
  let n = 0;
  for (let y = y1; y <= y2; y++) for (let z = z1; z <= z2; z++) for (let x = x1; x <= x2; x++) if (name(x, y, z) === block) n++;
  return n;
};

describe("the Veil Castle's grounds", () => {
  test("the trading hall has six stalls, each with room for a trader and a counter in front", () => {
    expect(TRADER_SPOTS.length).toBe(6);
    for (const { x, y, z } of TRADER_SPOTS) {
      // Two blocks of air to stand in, on a solid floor.
      expect(name(x, y, z)).toBe("minecraft:air");
      expect(name(x, y + 1, z)).toBe("minecraft:air");
      expect(name(x, y - 1, z)).not.toBe("minecraft:air");
      // Penned: a fence counter on one side of the cell along Z.
      const fences = [name(x, y, z - 1), name(x, y, z + 1)].filter((n) => n === "minecraft:dark_oak_fence");
      expect(fences.length).toBe(1);
      // Nothing in reach is a step: every neighbour that is not the counter or
      // open air has a solid block over it, so a villager cannot climb out.
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const n = name(x + dx, y, z + dz);
        if (n === "minecraft:air" || n === "minecraft:dark_oak_fence") continue;
        expect(name(x + dx, y + 1, z + dz)).not.toBe("minecraft:air");
      }
    }
  });

  test("both courtyards and the forecourt have glass trees, and not one leaf", () => {
    // North courtyard, south of the forecourt axis, north of it.
    expect(count(-170, 99, -157, 111, LEVEL + 1, LEVEL + 7, "minecraft:dark_oak_log")).toBeGreaterThan(0);
    expect(count(-199, 92, -172, 117, LEVEL + 1, LEVEL + 7, "minecraft:dark_oak_log")).toBeGreaterThan(4);
    expect(count(-199, 149, -172, 174, LEVEL + 1, LEVEL + 7, "minecraft:dark_oak_log")).toBeGreaterThan(4);
    for (const leaf of ["minecraft:oak_leaves", "minecraft:dark_oak_leaves", "minecraft:spruce_leaves"]) {
      expect(count(-200, 92, -127, 174, LEVEL, LEVEL + 10, leaf)).toBe(0);
    }
  });

  test("NEGATIVE: the doors from the hall into the courtyards are open", () => {
    for (const [x, z] of [
      [-159, 112],
      [-162, 154],
    ] as const) {
      for (let y = LEVEL + 1; y <= LEVEL + 2; y++) expect(name(x, y, z)).toBe("minecraft:air");
    }
  });
});
