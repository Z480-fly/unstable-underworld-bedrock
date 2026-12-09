/**
 * The starter kit is a pack embedded in the world, so a mistake in it is as
 * invisible as one in Soul Keepers: a misspelt item id in a `give` line makes
 * that one command fail silently in game and the player just gets less.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import mcDataLoader from "minecraft-data";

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
    expect(JSON.parse(read("functions/tick.json")).values).toEqual(["starter_kit"]);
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
