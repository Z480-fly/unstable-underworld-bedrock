import { describe, expect, test } from "bun:test";
import { CITY, cityReport, DEEP_DARK_BIOME_ID } from "./deep_dark_city.ts";
import { buildSceneWorld } from "./scene.ts";

const scene = buildSceneWorld();
const world = scene.world;
const report = cityReport(world)!;

describe("the Ancient City (Warden area)", () => {
  test("is built and reported", () => {
    expect(report).toBeDefined();
    expect(report.buildings).toBeGreaterThanOrEqual(12);
  });

  test("every shrieker is armed, so the Warden can come", () => {
    expect(report.shriekers.length).toBeGreaterThanOrEqual(5);
    for (const s of report.shriekers) {
      const b = world.get(s.x, s.y, s.z);
      expect(b?.name).toBe("minecraft:sculk_shrieker");
      expect(b?.states?.can_summon).toBe(true);
      // the Warden needs room to dig out: 3 blocks of air above some floor near it
      expect(world.get(s.x, s.y + 1, s.z)?.name ?? "minecraft:air").toBe("minecraft:air");
    }
  });

  test("still has a shrieker after every later build pass (nothing seals it)", () => {
    // the scene runs roads, decoration, emeralds, checkpoints and the bridge after the areas
    const left = report.shriekers.filter((s) => world.get(s.x, s.y, s.z)?.name === "minecraft:sculk_shrieker");
    expect(left.length).toBe(report.shriekers.length);
  });

  test("chests roll the vanilla Ancient City loot tables", () => {
    expect(report.chests.length).toBeGreaterThanOrEqual(10);
    for (const c of report.chests) {
      expect(world.get(c.x, c.y, c.z)?.name).toBe("minecraft:chest");
      const be = world.chests.find((e) => e.x === c.x && e.y === c.y && e.z === c.z);
      expect(be?.lootTable).toMatch(/^loot_tables\/chests\/ancient_city(_ice_box)?\.json$/);
    }
  });

  test("the stair is a clear walk from the roof to the city floor", () => {
    const blocked: string[] = [];
    for (let i = 0; i < CITY.roof - CITY.floor; i++) {
      const y = CITY.roof - 1 - i;
      const z = CITY.stairTopZ + i;
      for (let x = CITY.stairX1; x <= CITY.stairX2; x++) {
        if (!world.get(x, y, z)) blocked.push(`no step at ${x},${y},${z}`);
        for (let h = 1; h <= 3; h++) {
          const b = world.get(x, y + h, z);
          if (b && b.name !== "minecraft:air") blocked.push(`${b.name} over step at ${x},${y + h},${z}`);
        }
      }
    }
    expect(blocked.slice(0, 5)).toEqual([]);
    expect(report.stairBottom.y).toBe(CITY.floor + 1);
  });

  test("the city chunks are the Deep Dark biome", () => {
    expect(world.chunkBiomes.get(`${CITY.plaza.x >> 4},${CITY.plaza.z >> 4}`)).toBe(DEEP_DARK_BIOME_ID);
    expect(world.chunkBiomes.get(`${CITY.x1 >> 4},${CITY.z1 >> 4}`)).toBe(DEEP_DARK_BIOME_ID);
  });

  test("the cavern is enclosed: the roof covers the city", () => {
    let open = 0;
    for (let z = CITY.z1 + 10; z <= CITY.z2 - 10; z += 3) {
      for (let x = CITY.x1 + 10; x <= CITY.x2 - 10; x += 3) {
        if (x >= CITY.stairX1 - 1 && x <= CITY.stairX2 + 1 && z <= CITY.stairTopZ + 8) continue;
        if ((world.get(x, CITY.roof, z)?.name ?? "minecraft:air") === "minecraft:air" && (world.get(x, CITY.roofBottom, z)?.name ?? "minecraft:air") === "minecraft:air") open++;
      }
    }
    expect(open).toBe(0);
  });
});
