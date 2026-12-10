import { beforeAll, describe, expect, test } from "bun:test";
import { UNDERCROFT_BOUNDS } from "./veil_undercroft.ts";
import { AIR } from "./blocks.ts";
import { CACHES } from "./emeralds.ts";
import { buildSceneWorld, type Scene } from "./scene.ts";
import type { World } from "./world.ts";

let scene: Scene;
beforeAll(() => {
  scene = buildSceneWorld();
});

const solid = (world: World, x: number, y: number, z: number): boolean => {
  const name = world.get(x, y, z)?.name;
  return !!name && name !== AIR.name;
};
const standable = (world: World, x: number, y: number, z: number): boolean =>
  !solid(world, x, y, z) && !solid(world, x, y + 1, z) && solid(world, x, y - 1, z);

/** On foot from `from` to `to`: step up one block, drop up to three, within `radius`. */
function walkable(world: World, from: { x: number; y: number; z: number }, to: { x: number; y: number; z: number }, radius = 40): boolean {
  const key = (x: number, y: number, z: number) => `${x},${y},${z}`;
  const seen = new Set<string>([key(from.x, from.y, from.z)]);
  const queue = [from];
  while (queue.length) {
    const c = queue.shift()!;
    if (Math.abs(c.x - to.x) + Math.abs(c.z - to.z) <= 1 && Math.abs(c.y - to.y) <= 1) return true;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const x = c.x + dx;
      const z = c.z + dz;
      if (Math.abs(x - from.x) > radius || Math.abs(z - from.z) > radius) continue;
      for (let dy = 1; dy >= -3; dy--) {
        const y = c.y + dy;
        if (!standable(world, x, y, z)) continue;
        if (dy === 1 && solid(world, c.x, c.y + 2, c.z)) continue;
        const k = key(x, y, z);
        if (!seen.has(k)) {
          seen.add(k);
          queue.push({ x, y, z });
        }
        break;
      }
    }
  }
  return false;
}

describe("emeralds", () => {
  test("every keeper's cache finds a site", () => {
    expect(scene.emeralds.missing).toEqual([]);
    expect(scene.emeralds.caches.length).toBe(CACHES.length);
  });

  test("each cache chest is a chest block holding its emeralds", () => {
    const { world } = scene;
    // Every filled chest is a cache, apart from the Underworld Map's vault, the
    // Ancient City's loot-table chests and the Veil Castle undercroft's room
    // chests (undercroft_rooms.ts).
    const U = UNDERCROFT_BOUNDS;
    const inUndercroft = (c: { x: number; z: number }) => c.x >= U.x1 && c.x <= U.x2 && c.z >= U.z1 && c.z <= U.z2;
    expect(world.chests.filter((c) => !c.lootTable && !c.items.some((i) => i.mapUuid !== undefined) && !inUndercroft(c)).length).toBe(CACHES.length);
    for (const cache of scene.emeralds.caches) {
      expect(world.get(cache.chest.x, cache.chest.y, cache.chest.z)?.name).toBe("minecraft:chest");
      const entity = world.chests.find((c) => c.x === cache.chest.x && c.y === cache.chest.y && c.z === cache.chest.z);
      expect(entity).toBeDefined();
      const emeralds = entity!.items.filter((i) => i.name === "minecraft:emerald").reduce((s, i) => s + i.count, 0);
      expect(emeralds).toBe(cache.emeralds);
    }
  });

  test("chests hold enough for the first trades but not the whole shop", () => {
    // 8 + 16 + 24 + 32 + 48 = 128 to buy each Soul Keeper trade once.
    const total = scene.emeralds.chestEmeralds;
    expect(total).toBeGreaterThanOrEqual(48);
    expect(total).toBeLessThan(128);
    const near = scene.emeralds.caches.filter((c) => c.tier === "near").reduce((s, c) => s + c.emeralds, 0);
    expect(near).toBeGreaterThanOrEqual(8);
  });

  test("every chest can be walked to from its entrance", () => {
    for (const cache of scene.emeralds.caches) {
      expect({ id: cache.id, ok: walkable(scene.world, cache.entrance, cache.chest) }).toEqual({ id: cache.id, ok: true });
    }
  });

  test("ore is placed in grottos, seams and deep rock", () => {
    const { grottoOre, seamOre, buriedOre } = scene.emeralds;
    expect(grottoOre).toBeGreaterThanOrEqual(60);
    expect(seamOre).toBeGreaterThan(50);
    expect(seamOre).toBeLessThan(250);
    expect(buriedOre).toBeGreaterThan(20);
  });
});
