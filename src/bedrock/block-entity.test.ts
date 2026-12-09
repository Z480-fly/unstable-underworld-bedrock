import { describe, expect, test } from "bun:test";
import nbt from "prismarine-nbt";
import { serializeBlockEntitiesByChunk } from "./block-entity.ts";

type Parsed = { data: nbt.NBT; metadata: { size: number } };
const little = (nbt as unknown as { protos: { little: { parsePacketBuffer: (t: string, b: Buffer, o: number) => Parsed } } }).protos.little;

function readAll(buffer: Buffer): unknown[] {
  const out: unknown[] = [];
  let offset = 0;
  while (offset < buffer.length) {
    const parsed = little.parsePacketBuffer("nbt", buffer, offset);
    out.push(nbt.simplify(parsed.data));
    offset += parsed.metadata.size;
  }
  return out;
}

describe("chest block entities", () => {
  test("round-trip through the reference NBT parser, grouped by chunk", () => {
    const records = serializeBlockEntitiesByChunk([
      { x: 1, y: 40, z: 2, items: [{ slot: 4, name: "minecraft:emerald", count: 6 }], customName: "Keeper's Cache" },
      { x: 3, y: 40, z: 5, items: [] },
      { x: -20, y: 30, z: 17, items: [{ slot: 0, name: "minecraft:bread", count: 4 }] },
    ]);
    expect([...records.keys()].sort()).toEqual(["-2,1", "0,0"]);
    const chunk0 = readAll(records.get("0,0")!.value);
    expect(chunk0).toEqual([
      {
        CustomName: "Keeper's Cache",
        Findable: 0,
        id: "Chest",
        isMovable: 1,
        Items: [{ Count: 6, Damage: 0, Name: "minecraft:emerald", Slot: 4, WasPickedUp: 0 }],
        x: 1,
        y: 40,
        z: 2,
      },
      { Findable: 0, id: "Chest", isMovable: 1, Items: [], x: 3, y: 40, z: 5 },
    ]);
  });

  test("rejects impossible stacks", () => {
    expect(() => serializeBlockEntitiesByChunk([{ x: 0, y: 0, z: 0, items: [{ slot: 27, name: "minecraft:emerald", count: 1 }] }])).toThrow();
    expect(() => serializeBlockEntitiesByChunk([{ x: 0, y: 0, z: 0, items: [{ slot: 0, name: "minecraft:emerald", count: 65 }] }])).toThrow();
  });
});
