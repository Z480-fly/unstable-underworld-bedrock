/**
 * Tests for the Purgatory escape wing and the transplant fixes that came with it.
 *
 * The escape itself (dying, the cells, keys, the Jailer, the gate, the
 * lockers, the pits and their loot) was checked on a real Bedrock Dedicated
 * Server with a simulated player; what is pinned down here is the part that
 * can silently drift: the blocks the script relies on, and the two ways the
 * transplant used to break the source build's blocks.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import nbt from "prismarine-nbt";
import {
  DECK_TOP,
  GATE,
  LEAP,
  LEVERS,
  WING,
  overlayKey,
  planEscapeWing,
  type EscapeOverlay,
} from "./purgatory_escape.ts";
import { escapeLayoutModule } from "./purgatory_escape_layout.ts";
import { transplantBlockEntities, PURGATORY } from "./purgatory.ts";
import { serializeSubChunk } from "../bedrock/subchunk.ts";
import { decodeSubChunk } from "../bedrock/subchunk-reader.ts";

const plan: EscapeOverlay = planEscapeWing();
const at = (x: number, y: number, z: number): string | undefined => plan.get(overlayKey(x, y, z))?.block.name;
const FLOOR = DECK_TOP + 1;

describe("the escape wing", () => {
  test("the pack's layout.js is the one the plan generates", () => {
    const committed = readFileSync(join(process.cwd(), "world-packs", "purgatory-escape", "scripts", "layout.js"), "utf8");
    expect(committed, "run: bun run src/tools/write-escape-layout.ts").toBe(escapeLayoutModule());
  });

  test("NEGATIVE: places no lava, fire or magma anywhere", () => {
    const bad = [...plan.values()].filter(({ block }) => /lava|fire|magma/.test(block.name));
    expect(bad).toEqual([]);
  });

  test("the deck has a railing on both sides the whole way, except at the gate", () => {
    const gaps: string[] = [];
    for (let z = WING.z1; z <= WING.z2; z++) {
      for (const x of [WING.x1, WING.x2]) {
        if (x === WING.x2 && z >= GATE.z1 && z <= GATE.z2) continue;
        for (const y of [FLOOR, FLOOR + 1]) {
          const name = at(x, y, z) ?? "";
          if (!/wall|bricks|chiseled/.test(name)) gaps.push(`${x},${y},${z}=${name}`);
        }
      }
    }
    expect(gaps).toEqual([]);
  });

  test("every intake cell has an iron door with a button inside beside it", () => {
    for (let k = 0; k < 4; k++) {
      const n = 267 + 6 * k;
      expect(at(478, FLOOR, n + 3)).toBe("minecraft:iron_door");
      expect(at(478, FLOOR + 1, n + 3)).toBe("minecraft:iron_door");
      expect(at(477, FLOOR, n + 4)).toBe("minecraft:polished_blackstone_button");
      // the button powers the solid wall block it is on, which is next to the door
      expect(at(478, FLOOR, n + 4)).toBe("minecraft:deepslate_bricks");
    }
  });

  test("the three switchboard levers stand on pedestals", () => {
    for (const l of LEVERS) {
      expect(at(l.x, l.y, l.z)).toBe("minecraft:lever");
      expect(at(l.x, l.y - 1, l.z)).toBe("minecraft:chiseled_deepslate");
    }
  });

  test("NEGATIVE: the Lava Leap's key cannot be walked up to", () => {
    // The gold is on a platform two above the deck, and nothing one block high
    // stands beside the platform for anyone to step up on.
    const top = DECK_TOP + 2;
    for (let x = LEAP.goal.x1; x <= LEAP.goal.x2; x++)
      for (let z = LEAP.goal.z1; z <= LEAP.goal.z2; z++) expect(at(x, top, z)).toBe("minecraft:gold_block");
    const steps: string[] = [];
    for (let x = 483; x <= 491; x++) {
      for (const z of [249, 257]) {
        // a step is a block at deck-plus-one with nothing on top of it (a
        // pillar that runs on up to the platform's height is not one)
        const name = at(x, FLOOR, z);
        const above = at(x, FLOOR + 1, z);
        const isStep = name && name !== "minecraft:air" && name !== "minecraft:iron_bars" && (!above || above === "minecraft:air");
        if (isStep) steps.push(`${x},${z}=${name}`);
      }
    }
    expect(steps).toEqual([]);
  });

  test("the gate tunnel is open from the hub to the outside steps", () => {
    for (let x = WING.x2; x <= 536; x++) {
      for (let y = FLOOR; y <= FLOOR + 1; y++) {
        expect(at(x, y, 296), `${x},${y}`).toBe("minecraft:air");
      }
      expect(at(x, DECK_TOP, 296), `floor at ${x}`).not.toBe("minecraft:air");
    }
  });
});

describe("transplanted blocks keep their states", () => {
  test("bit states come back as booleans and the source version is kept", () => {
    const door = {
      name: "minecraft:iron_door",
      states: { door_hinge_bit: true, "minecraft:cardinal_direction": "south", open_bit: false, upper_block_bit: true },
      version: 18168865,
    };
    const ids = new Uint16Array(4096).fill(1);
    const payload = serializeSubChunk(ids, [{ name: "minecraft:air" }, door], { version: 9, subChunkIndex: 3 });
    const back = decodeSubChunk(payload).layers[0]!.palette[1]!;
    expect(back.name).toBe(door.name);
    expect(back.states).toEqual(door.states);
    expect(back.version).toBe(door.version);
  });
});

describe("transplanted block entities", () => {
  const record = (id: string, x: number, y: number, z: number): Buffer =>
    nbt.writeUncompressed(
      {
        type: "compound",
        name: "",
        value: {
          id: { type: "string", value: id },
          x: { type: "int", value: x },
          y: { type: "int", value: y },
          z: { type: "int", value: z },
        },
      } as nbt.NBT,
      "little",
    );
  const key = (cx: number, cz: number): string => {
    const k = Buffer.alloc(9);
    k.writeInt32LE(cx, 0);
    k.writeInt32LE(cz, 4);
    k.writeUInt8(0x31, 8);
    return k.toString("hex");
  };

  test("are moved by the transplant offset, into the destination chunk", () => {
    const db = new Map([[key(2, 3), Buffer.concat([record("Bed", 33, 40, 50), record("Chest", 34, 41, 51)])]]);
    const [out] = transplantBlockEntities(db);
    expect(out!.cx).toBe(2 + PURGATORY.offsetX / 16);
    expect(out!.cz).toBe(3 + PURGATORY.offsetZ / 16);
    expect(out!.count).toBe(2);
    const first = nbt.protos.little.parsePacketBuffer("nbt", out!.value, 0) as unknown as { data: nbt.NBT };
    const v = nbt.simplify(first.data) as { id: string; x: number; y: number; z: number };
    expect(v).toEqual({ id: "Bed", x: 33 + PURGATORY.offsetX, y: 40 + PURGATORY.offsetY, z: 50 + PURGATORY.offsetZ });
  });

  test("NEGATIVE: the source's command blocks and structure blocks are left behind", () => {
    const db = new Map([[key(0, 0), Buffer.concat([record("CommandBlock", 1, 40, 1), record("StructureBlock", 2, 40, 2)])]]);
    expect(transplantBlockEntities(db)).toEqual([]);
  });
});
