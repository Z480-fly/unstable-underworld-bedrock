/**
 * The starter kit is a pack embedded in the world, so a mistake in it is as
 * invisible as one in Soul Keepers: a misspelt item id in a `give` line makes
 * that one command fail silently in game and the player just gets less.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import mcDataLoader from "minecraft-data";
import { STARTER_CHEST_ITEMS, findStarterChestSpot, starterChestFunction, starterChestSpot } from "../world/starter_chest.ts";

const dir = join(process.cwd(), "world-packs", "starter-kit");
const read = (path: string) => readFileSync(join(dir, path), "utf8");

function bedrockItems(): Record<string, unknown> {
  const versions = (mcDataLoader as unknown as { supportedVersions: { bedrock: string[] } }).supportedVersions;
  for (const version of [...new Set([...versions.bedrock].reverse())]) {
    try {
      const data = mcDataLoader(`bedrock_${version}` as never) as unknown as { itemsByName?: Record<string, unknown> };
      if (data?.itemsByName) return data.itemsByName;
    } catch {
      // try the next version
    }
  }
  throw new Error("no bedrock item data in minecraft-data");
}

const commands = read("functions/starter_kit.mcfunction")
  .split("\n")
  .map((line) => line.trim())
  .filter((line) => line && !line.startsWith("#"));

describe("the starter kit", () => {
  test("runs every tick", () => {
    expect(JSON.parse(read("functions/tick.json")).values).toEqual(["starter_kit", "starter_chest"]);
  });

  test("gives basic tools, and only to players who have not had it", () => {
    const gives = commands.filter((c) => c.startsWith("give "));
    const items = gives.map((c) => c.split(/\s+/)[2]);
    for (const tool of ["stone_sword", "stone_pickaxe", "stone_axe", "stone_shovel"]) expect(items).toContain(tool);
    for (const c of gives) expect(c.startsWith("give @a[tag=!uw_starter_kit] ")).toBe(true);
  });

  test("every item it gives exists in Bedrock", () => {
    const known = bedrockItems();
    for (const c of commands.filter((c) => c.startsWith("give "))) {
      expect(known[c.split(/\s+/)[2]!], c).toBeDefined();
    }
  });

  test("tags the player last, so the gives run first", () => {
    expect(commands.at(-1)).toBe("tag @a[tag=!uw_starter_kit] add uw_starter_kit");
    expect(commands.filter((c) => c.startsWith("tag "))).toHaveLength(1);
  });

  test("has a valid manifest of its own, unlinked from Soul Keepers", () => {
    const manifest = JSON.parse(read("manifest.json"));
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
    expect(manifest.header.uuid).toMatch(uuid);
    expect(manifest.modules[0].uuid).toMatch(uuid);
    expect(manifest.modules[0].type).toBe("data");
    expect(manifest.dependencies ?? []).toEqual([]);
  });
});

describe("the starter chest", () => {
  const pos = starterChestSpot({ x: -40, z: 392 }, 67);
  const fn = starterChestFunction(pos)
    .split("\n")
    .filter((l) => l && !l.startsWith("#"));

  test("sits beside the spawn, clear of the plaza's crafting table", () => {
    expect(pos).toEqual({ x: -43, y: 67, z: 395 });
    expect([pos.x + 40, pos.z - 392]).not.toEqual([3, 3]);
  });

  test("is placed and filled only once per world", () => {
    expect(fn[0]).toBe("scoreboard objectives add uw_starter dummy");
    for (const line of fn.slice(1)) expect(line.startsWith("execute unless score uw_chest_done uw_starter matches 1 ")).toBe(true);
    expect(fn.at(-1)).toBe("execute unless score uw_chest_done uw_starter matches 1 if block -43 67 395 chest run scoreboard players set uw_chest_done uw_starter 1");
    expect(fn.filter((l) => l.includes(" setblock "))).toHaveLength(1);
  });

  test("fills one slot per item, inside a 27-slot chest, with real items", () => {
    const known = bedrockItems();
    const fills = fn.filter((l) => l.includes(" replaceitem "));
    expect(fills).toHaveLength(STARTER_CHEST_ITEMS.length);
    expect(STARTER_CHEST_ITEMS.length).toBeLessThanOrEqual(27);
    fills.forEach((l, slot) => {
      expect(l).toContain(`slot.container ${slot} `);
      expect(known[l.split(/\s+/).at(-2)!], l).toBeDefined();
    });
    for (const tool of ["stone_sword", "stone_pickaxe", "stone_axe", "stone_shovel"]) {
      expect(STARTER_CHEST_ITEMS.some(([item]) => item === tool)).toBe(true);
    }
  });
});

describe("finding the starter chest's spot", () => {
  // A flat floor at y 47 with a wall along z 155, spawn standing at y 48.
  const flat = (x: number, y: number, z: number) =>
    y === 47 ? "minecraft:stone" : z === 155 && y >= 48 && y <= 60 ? "minecraft:stone" : y < 47 ? "minecraft:stone" : "minecraft:air";

  test("stands on the floor, not in the air above the spawn point", () => {
    expect(findStarterChestSpot({ x: 0.5, y: 49, z: 150.5 }, flat)).toEqual({ x: -3, y: 48, z: 153 });
  });

  test("moves out of a wall instead of replacing it", () => {
    const spot = findStarterChestSpot({ x: 0.5, y: 49, z: 152.5 }, flat);
    expect(spot.y).toBe(48);
    expect(spot.z).not.toBe(155);
    expect(flat(spot.x, spot.y, spot.z)).toBe("minecraft:air");
    expect([spot.x, spot.z]).not.toEqual([0, 152]);
  });

  test("uses the preferred offset where the generator wrote nothing", () => {
    expect(findStarterChestSpot({ x: -40, y: 67, z: 392 }, () => undefined)).toEqual({ x: -43, y: 67, z: 395 });
  });
});
