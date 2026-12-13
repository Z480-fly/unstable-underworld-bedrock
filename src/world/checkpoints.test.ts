import { beforeAll, describe, expect, test } from "bun:test";
import { CHECKPOINT_DEFS, checkpointsModule, MAP_VAULT } from "./checkpoints.ts";
import { buildSceneWorld, type Scene } from "./scene.ts";
import { mapPixel, mapRecord, paintUnderworldMap, UNDERWORLD_MAP_UUID } from "./underworld_map.ts";

let scene: Scene;
beforeAll(() => {
  scene = buildSceneWorld();
});

describe("checkpoints", () => {
  test("every checkpoint is placed, in map order, with unique labels", () => {
    expect(scene.checkpoints.map((c) => c.label)).toEqual(CHECKPOINT_DEFS.map((d) => d.label));
    expect(new Set(scene.checkpoints.map((c) => c.label)).size).toBe(scene.checkpoints.length);
  });

  test("each shrine is built and its arrival spot is clear, standing on the pad", () => {
    const w = scene.world;
    for (const c of scene.checkpoints) {
      if (!c.shrine) continue;
      const at = (x: number, y: number, z: number) => w.get(x, y, z)?.name ?? "minecraft:air";
      expect(`${c.label} ${at(c.shrine.x, c.shrine.y, c.shrine.z)}`).toBe(`${c.label} minecraft:lodestone`);
      const fx = Math.floor(c.stand.x);
      const fz = Math.floor(c.stand.z);
      expect(`${c.label} ${at(fx, c.stand.y, fz)} ${at(fx, c.stand.y + 1, fz)}`).toBe(`${c.label} minecraft:air minecraft:air`);
      expect(`${c.label} ${at(fx, c.stand.y - 1, fz)}`).toBe(`${c.label} minecraft:polished_blackstone_bricks`);
      expect(at(c.sign!.x, c.sign!.y, c.sign!.z)).toBe("minecraft:air");
    }
  });

  test("shrines are spread out (no two within 12 blocks)", () => {
    const s = scene.checkpoints.filter((c) => c.shrine);
    for (const a of s) for (const b of s) if (a !== b) expect(Math.hypot(a.stand.x - b.stand.x, a.stand.z - b.stand.z)).toBeGreaterThan(12);
  });

  test("the map vault holds the map item, sealed in bedrock", () => {
    const vault = scene.world.chests.find((c) => c.x === MAP_VAULT.x && c.y === MAP_VAULT.y && c.z === MAP_VAULT.z);
    expect(vault?.items[0]?.mapUuid).toBe(UNDERWORLD_MAP_UUID);
    expect(scene.world.get(MAP_VAULT.x, MAP_VAULT.y + 1, MAP_VAULT.z)?.name).toBe("minecraft:bedrock");
  });

  test("the generated script module lists every checkpoint", () => {
    const js = checkpointsModule(scene.checkpoints);
    for (const d of CHECKPOINT_DEFS) expect(js).toContain(JSON.stringify(d.name));
  });
});

describe("underworld map", () => {
  test("every checkpoint is on the map", () => {
    for (const c of scene.checkpoints) {
      const p = mapPixel(c.stand.x, c.stand.z);
      expect(p.px >= 0 && p.px < 128 && p.py >= 0 && p.py < 128).toBe(true);
    }
  });

  test("paints a full 128x128 RGBA record", () => {
    const colors = paintUnderworldMap(scene.world, scene.checkpoints);
    expect(colors.length).toBe(128 * 128 * 4);
    const rec = mapRecord(colors);
    expect(rec.includes(Buffer.from("mapLocked"))).toBe(true);
  });
});
