/**
 * The Overworld Gate: the spawn meadow and the bridge into the Underworld.
 *
 * What matters is that a new player lands on solid ground at the plaza and can
 * walk the whole bridge into the Underworld without a gap, a wall in the way or
 * a step taller than a slab - none of which a top-down render shows.
 */
import { beforeAll, describe, expect, test } from "bun:test";
import { CONFIG, REALM } from "./config.ts";
import { buildMeadow, GATE_EDGE_Z, GATE_ROUTE_X, GATE_WALK_Y, MEADOW, MEADOW_GROUND_Y, OVERWORLD_SPAWN, SPAWN_PLAZA, type MeadowRegion } from "./overworld_gate.ts";
import { BRIDGE_HALF, BRIDGE_ROUTE } from "./overworld_bridge.ts";
import { PURGATORY } from "./purgatory.ts";
import { buildSceneWorld } from "./scene.ts";
import type { World } from "./world.ts";

let world: World;
let meadow: MeadowRegion;

beforeAll(() => {
  world = buildSceneWorld().world;
  meadow = buildMeadow();
});

const isAir = (name: string | undefined) => name === undefined || name === "minecraft:air";

describe("overworld spawn meadow", () => {
  test("sits wholly outside the Underworld realm and the Purgatory transplant", () => {
    expect(MEADOW.minCz).toBeGreaterThan(REALM.maxChunkZ);
    // Purgatory spans cz -16..18 at cx <= -23; the meadow is south of it and east of it.
    expect(MEADOW.minCz).toBeGreaterThan(18);
    expect(MEADOW.minCx).toBeGreaterThan(PURGATORY.offsetX / 16 + 33);
  });

  test("the spawn is on the plaza, on solid ground with headroom", () => {
    const x = Math.floor(OVERWORLD_SPAWN.x);
    const z = Math.floor(OVERWORLD_SPAWN.z);
    expect(x).toBe(SPAWN_PLAZA.x);
    expect(z).toBe(SPAWN_PLAZA.z);
    expect(isAir(meadow.get(x, OVERWORLD_SPAWN.y - 1, z).name)).toBe(false);
    expect(isAir(meadow.get(x, OVERWORLD_SPAWN.y, z).name)).toBe(true);
    expect(isAir(meadow.get(x, OVERWORLD_SPAWN.y + 1, z).name)).toBe(true);
    expect(OVERWORLD_SPAWN.y).toBeLessThanOrEqual(CONFIG.maxY);
  });

  test("is real Overworld ground: grass, dirt, stone, ores and bedrock at the floor", () => {
    const names = new Set<string>();
    for (let y = -64; y <= MEADOW_GROUND_Y; y++) names.add(meadow.get(-90, y, 430).name);
    expect(names.has("minecraft:bedrock")).toBe(true);
    expect(names.has("minecraft:deepslate")).toBe(true);
    expect(names.has("minecraft:stone")).toBe(true);
    expect(meadow.ores).toBeGreaterThan(500);
    expect(meadow.trees).toBeGreaterThan(20);
    expect(meadow.chunks.length).toBe((MEADOW.maxCx - MEADOW.minCx + 1) * (MEADOW.maxCz - MEADOW.minCz + 1));
    expect(meadow.chunks.every((c) => c.subChunks.some((s) => s.subY < 0))).toBe(true);
  });

  test("the path from the bridgehead to the plaza is clear", () => {
    for (let z = GATE_EDGE_Z; z <= SPAWN_PLAZA.z; z++) {
      for (let dx = -BRIDGE_HALF; dx <= BRIDGE_HALF; dx++) {
        const x = GATE_ROUTE_X + dx;
        expect(isAir(meadow.get(x, MEADOW_GROUND_Y, z).name)).toBe(false);
        expect(isAir(meadow.get(x, GATE_WALK_Y, z).name)).toBe(true);
        expect(isAir(meadow.get(x, GATE_WALK_Y + 1, z).name)).toBe(true);
      }
    }
  });
});

describe("bridge into the Underworld", () => {
  /** Walk level (feet) at a column: on top of the highest solid block under the clear space. */
  function walkAt(x: number, z: number, from: number): number {
    let y = from;
    while (y > 0 && isAir(world.get(x, y, z)?.name)) y--;
    const b = world.get(x, y, z)!;
    const slab = b.name.endsWith("_slab") && b.states?.top_slot_bit === false;
    return slab ? y + 0.5 : y + 1;
  }

  function routePoints(): Array<{ x: number; z: number }> {
    const out: Array<{ x: number; z: number }> = [];
    for (let i = 0; i < BRIDGE_ROUTE.length - 1; i++) {
      const a = BRIDGE_ROUTE[i]!;
      const b = BRIDGE_ROUTE[i + 1]!;
      const steps = Math.max(Math.abs(b.x - a.x), Math.abs(b.z - a.z));
      for (let s = i === 0 ? 0 : 1; s <= steps; s++) {
        out.push({ x: Math.round(a.x + ((b.x - a.x) * s) / steps), z: Math.round(a.z + ((b.z - a.z) * s) / steps) });
      }
    }
    return out;
  }

  test("meets the meadow level at the cliff edge", () => {
    expect(walkAt(GATE_ROUTE_X, GATE_EDGE_Z - 1, 100)).toBe(GATE_WALK_Y);
    expect(meadow.get(GATE_ROUTE_X, MEADOW_GROUND_Y, GATE_EDGE_Z).name).not.toBe("minecraft:air");
  });

  test("is walkable end to end: no gaps, two blocks of headroom, no step over half a block", () => {
    const pts = routePoints();
    let prev = GATE_WALK_Y;
    let maxStep = 0;
    for (const { x, z } of pts) {
      for (let w = -BRIDGE_HALF; w <= BRIDGE_HALF; w++) {
        // Scan from just above head height: the arches hang lanterns at +4.
        const walk = walkAt(x + w, z, Math.ceil(prev) + 2);
        expect(Math.abs(walk - prev)).toBeLessThanOrEqual(w === 0 ? 0.5 : 1);
        expect(isAir(world.get(x + w, Math.ceil(walk), z)?.name)).toBe(true);
        expect(isAir(world.get(x + w, Math.ceil(walk) + 1, z)?.name)).toBe(true);
        if (w === 0) {
          maxStep = Math.max(maxStep, Math.abs(walk - prev));
          prev = walk;
        }
      }
    }
    expect(maxStep).toBeLessThanOrEqual(0.5);
  });

  test("ends at The Breach", () => {
    const end = BRIDGE_ROUTE[BRIDGE_ROUTE.length - 1]!;
    // The Breach footprint is z 118..182: the causeway stops on its south edge.
    expect(end.z).toBe(183);
    expect(Math.abs(end.x)).toBeLessThanOrEqual(34);
  });
});
