/**
 * Copies Joshua's redstone machines out of his "Redstone World V2" world into
 * src/world/machines.json, which src/world/castle_machines.ts builds into the
 * Veil Castle Undercroft.
 *
 *   bun run src/tools/extract-machines.ts "<path to Redstone World V2>/db"
 *
 * The boxes below were found by segmenting the world's top-down plan and
 * matching each machine to its own label sign (Dec 10). Copied exactly:
 * block states, block-state versions and block entities (hoppers, droppers,
 * comparators, pistons, chests, signs...). Left out: the flat world's grass,
 * dirt and bedrock, plus the coloured display frames at ground level (y -61).
 * The machine's ground layer becomes the room's floor level.
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import nbt from "prismarine-nbt";
import { readLevelDbDirectory } from "../bedrock/leveldb-reader.ts";
import { decodeSubChunk } from "../bedrock/subchunk-reader.ts";

/** Source boxes, inclusive, in the source world's coordinates. */
export const SOURCE_MACHINES = [
  { id: "hidden_door", name: "Hidden Door", x1: 5, x2: 16, z1: -21, z2: -13 },
  { id: "key_card_reader", name: "Key-Card Reader", x1: 26, x2: 32, z1: 10, z2: 15 },
  { id: "code_door", name: "Simple Code Door", x1: 45, x2: 53, z1: 24, z2: 32 },
  { id: "door_3x3", name: "3x3 Door", x1: 11, x2: 15, z1: 33, z2: 43 },
  { id: "item_sorter", name: "Multi-Item Sorter", x1: -9, x2: -2, z1: -21, z2: -19 },
  { id: "shulker_loader", name: "Shulker Loader", x1: 10, x2: 15, z1: 56, z2: 60 },
  { id: "shulker_unloader", name: "Shulker Unloader", x1: 17, x2: 22, z1: 56, z2: 60 },
  { id: "auto_brewer", name: "Auto-Brewer", x1: -11, x2: -9, z1: 10, z2: 19 },
  { id: "auto_smelter", name: "Auto Smelter", x1: 64, x2: 85, z1: -30, z2: -21 },
  { id: "auto_crafters", name: "Auto Crafters", x1: 37, x2: 46, z1: -24, z2: -11 },
  { id: "swappers", name: "Armor Stand + Block Swappers", x1: 47, x2: 58, z1: -43, z2: -36 },
  { id: "berry_farm", name: "Glow Berry + Lichen Farms", x1: 12, x2: 22, z1: 15, z2: 21 },
  { id: "slot_machine", name: "Slot Machine", x1: 53, x2: 61, z1: -5, z2: -1 },
] as const;

const GROUND = -61;
const BOTTOM = -63;
const STRIP = new Set(["minecraft:grass_block", "minecraft:dirt", "minecraft:bedrock", "minecraft:short_grass", "minecraft:tall_grass"]);
const FRAME = /concrete$|terracotta$|_wool$/;

export interface MachineBlock {
  /** Offset from the machine's ground-level minimum corner. */
  dx: number;
  dy: number;
  dz: number;
  name: string;
  states: Record<string, string | number | boolean>;
  version?: number;
}
export interface MachineData {
  id: string;
  name: string;
  size: [number, number, number];
  /** dy of the source ground layer (always 0: dy can be negative below it). */
  blocks: MachineBlock[];
  /** Block entities, NBT (little endian) base64, with x/y/z as offsets. */
  blockEntities: Array<{ dx: number; dy: number; dz: number; nbt: string }>;
}

function main(dbDir: string): void {
  const db = readLevelDbDirectory(dbDir);
  const at = new Map<string, { name: string; states: Record<string, string | number | boolean>; version?: number }>();
  for (const [hex, value] of db) {
    const k = Buffer.from(hex, "hex");
    if (k.length !== 10 || k[8] !== 0x2f) continue;
    const cx = k.readInt32LE(0), cz = k.readInt32LE(4), sy = k.readInt8(9);
    const layer = decodeSubChunk(value).layers[0];
    if (!layer) continue;
    for (let i = 0; i < 4096; i++) {
      const e = layer.palette[layer.ids[i]!]!;
      if (e.name === "minecraft:air") continue;
      const x = cx * 16 + ((i >> 8) & 15), z = cz * 16 + ((i >> 4) & 15), y = sy * 16 + (i & 15);
      at.set(`${x},${y},${z}`, e);
    }
  }
  const bes: Array<{ x: number; y: number; z: number; parsed: nbt.NBT }> = [];
  for (const [hex, value] of db) {
    const k = Buffer.from(hex, "hex");
    if (k.length !== 9 || k[8] !== 0x31) continue;
    let off = 0;
    while (off < value.length) {
      const { data, metadata } = nbt.protos.little.parsePacketBuffer("nbt", value, off) as unknown as { data: nbt.NBT; metadata: { size: number } };
      off += metadata.size;
      const f = data.value as Record<string, { value: unknown }>;
      bes.push({ x: Number(f.x?.value), y: Number(f.y?.value), z: Number(f.z?.value), parsed: data });
    }
  }
  const out: MachineData[] = [];
  for (const m of SOURCE_MACHINES) {
    const blocks: MachineBlock[] = [];
    let top = GROUND;
    for (let y = BOTTOM; y <= 0; y++) {
      for (let z = m.z1; z <= m.z2; z++) {
        for (let x = m.x1; x <= m.x2; x++) {
          const e = at.get(`${x},${y},${z}`);
          if (!e || STRIP.has(e.name)) continue;
          if (y === GROUND && FRAME.test(e.name)) continue;
          blocks.push({ dx: x - m.x1, dy: y - GROUND, dz: z - m.z1, name: e.name, states: e.states, ...(e.version ? { version: e.version } : {}) });
          top = Math.max(top, y);
        }
      }
    }
    const blockEntities = bes
      .filter((b) => b.x >= m.x1 && b.x <= m.x2 && b.z >= m.z1 && b.z <= m.z2 && b.y >= BOTTOM && b.y <= top)
      .filter((b) => blocks.some((k) => k.dx === b.x - m.x1 && k.dy === b.y - GROUND && k.dz === b.z - m.z1))
      .map((b) => {
        const f = b.parsed.value as Record<string, { type: string; value: unknown }>;
        const dx = b.x - m.x1, dy = b.y - GROUND, dz = b.z - m.z1;
        f.x = { type: "int", value: dx };
        f.y = { type: "int", value: dy };
        f.z = { type: "int", value: dz };
        return { dx, dy, dz, nbt: nbt.writeUncompressed(b.parsed, "little").toString("base64") };
      });
    out.push({ id: m.id, name: m.name, size: [m.x2 - m.x1 + 1, top - GROUND + 1, m.z2 - m.z1 + 1], blocks, blockEntities });
    console.log(`${m.id}: ${blocks.length} blocks, ${blockEntities.length} block entities, ${m.x2 - m.x1 + 1}x${top - GROUND + 1}x${m.z2 - m.z1 + 1}, lowest dy ${Math.min(...blocks.map((b) => b.dy))}`);
  }
  writeFileSync(join(process.cwd(), "src", "world", "machines.json"), JSON.stringify(out));
}

main(process.argv[2] ?? "");
