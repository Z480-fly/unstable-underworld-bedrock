/**
 * Joshua's redstone machines, copied block for block (states and block
 * entities included) out of his "Redstone World V2" into the Undercroft rooms
 * (Dec 10). Source data: machines.json, made by src/tools/extract-machines.ts.
 * Each machine keeps its own orientation; its ground layer sits on the room
 * floor. Room furniture keeps out of each machine's box plus one block
 * (machineReserved), so nothing clips into a machine.
 */
import nbt from "prismarine-nbt";
import { AIR } from "./blocks.ts";
import MACHINES from "./machines.json" with { type: "json" };
import type { MachineData } from "../tools/extract-machines.ts";
import type { World } from "./world.ts";

/** Undercroft floor y by floor index (veil_undercroft.ts UNDERCROFT.floors). */
const FLOORS = [33, 19, 5];

/** Where each machine goes: floor index and the room-space min corner (x, z). */
export const MACHINE_PLACEMENTS: Array<{ id: string; floor: number; x: number; z: number; room: string }> = [
  { id: "swappers", floor: 0, x: -190, z: 102, room: "Armory" },
  { id: "door_3x3", floor: 0, x: -190, z: 113, room: "Armory" },
  { id: "item_sorter", floor: 0, x: -140, z: 102, room: "Stores" },
  { id: "shulker_loader", floor: 0, x: -140, z: 108, room: "Stores" },
  { id: "shulker_unloader", floor: 0, x: -140, z: 116, room: "Stores" },
  { id: "slot_machine", floor: 0, x: -190, z: 160, room: "Mess Hall" },
  { id: "auto_brewer", floor: 1, x: -190, z: 102, room: "Alchemy Lab" },
  { id: "berry_farm", floor: 1, x: -190, z: 158, room: "Sunken Garden" },
  { id: "auto_crafters", floor: 2, x: -190, z: 138, room: "Forge" },
  { id: "auto_smelter", floor: 2, x: -190, z: 155, room: "Forge" },
  { id: "hidden_door", floor: 2, x: -145, z: 156, room: "Treasure Vault" },
  { id: "code_door", floor: 2, x: -157, z: 156, room: "Treasure Vault" },
  { id: "key_card_reader", floor: 2, x: -140, z: 138, room: "Treasure Vault" },
];

const DATA = new Map((MACHINES as unknown as MachineData[]).map((m) => [m.id, m]));

export function machineBox(p: (typeof MACHINE_PLACEMENTS)[number]): { x1: number; x2: number; z1: number; z2: number; y: number; top: number } {
  const m = DATA.get(p.id)!;
  const y = FLOORS[p.floor]!;
  return { x1: p.x, x2: p.x + m.size[0] - 1, z1: p.z, z2: p.z + m.size[2] - 1, y, top: y + m.size[1] - 1 };
}

/** True where room furniture must not go on this floor (a machine plus a one-block margin). */
export function machineReserved(floor: number, x: number, z: number): boolean {
  for (const p of MACHINE_PLACEMENTS) {
    if (p.floor !== floor) continue;
    const b = machineBox(p);
    if (x >= b.x1 - 1 && x <= b.x2 + 1 && z >= b.z1 - 1 && z <= b.z2 + 1) return true;
  }
  return false;
}

export function buildCastleMachines(world: World): number {
  let n = 0;
  for (const p of MACHINE_PLACEMENTS) {
    const m = DATA.get(p.id);
    if (!m) throw new Error(`no machine data for ${p.id}`);
    const b = machineBox(p);
    // Clear the machine's air above the floor (room light blocks included).
    for (let x = b.x1; x <= b.x2; x++) for (let z = b.z1; z <= b.z2; z++) for (let y = b.y + 1; y <= b.top + 1; y++) world.set(x, y, z, AIR);
    for (const k of m.blocks) {
      world.set(p.x + k.dx, b.y + k.dy, p.z + k.dz, { name: k.name, states: k.states, ...(k.version ? { version: k.version } : {}) });
      n++;
    }
    for (const e of m.blockEntities) {
      const parsed = nbt.protos.little.parsePacketBuffer("nbt", Buffer.from(e.nbt, "base64"), 0) as unknown as { data: nbt.NBT };
      const f = parsed.data.value as Record<string, { type: string; value: unknown }>;
      const x = p.x + e.dx, y = b.y + e.dy, z = p.z + e.dz;
      f.x = { type: "int", value: x };
      f.y = { type: "int", value: y };
      f.z = { type: "int", value: z };
      world.rawBlockEntities.push({ x, y, z, nbt: nbt.writeUncompressed(parsed.data, "little") });
    }
    world.protect(Math.round((b.x1 + b.x2) / 2), Math.round((b.z1 + b.z2) / 2), 0);
  }
  return n;
}
