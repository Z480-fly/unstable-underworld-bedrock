/**
 * Block entities (LevelDB chunk tag 0x31).
 *
 * A chunk's BlockEntity record is every block entity in that chunk written
 * back to back, each one a little-endian NBT root compound with an empty name.
 * A chest placed as a bare block gets an *empty* block entity from the game the
 * first time it is opened, so any chest that is meant to hold something has to
 * ship its own record with an `Items` list.
 *
 * Only chests are needed so far, so this writes exactly the fields Bedrock
 * itself stores for a single (unpaired) chest.
 */

import { ByteWriter, TAG } from "./nbt-le.ts";

export interface ContainerItem {
  /** 0-26 for a single chest. */
  slot: number;
  /** Namespaced item id, e.g. `minecraft:emerald`. */
  name: string;
  /** 1-64. */
  count: number;
  /** Aux value; 0 for everything placed here. */
  damage?: number;
  /**
   * For `minecraft:filled_map`: the map it shows, i.e. the id in its
   * `map_<id>` LevelDB key. Bedrock stores it on the item as `map_uuid`.
   */
  mapUuid?: bigint;
  /** Custom display name (what an anvil rename writes). */
  displayName?: string;
}

export interface ChestBlockEntity {
  x: number;
  y: number;
  z: number;
  items: ContainerItem[];
  /** Shown as the chest's title when it is opened. */
  customName?: string;
  /** A vanilla loot table (e.g. loot_tables/chests/ancient_city.json), rolled when first opened. */
  lootTable?: string;
}

function tagHeader(w: ByteWriter, type: number, name: string): void {
  w.u8(type);
  w.str(name);
}

function writeItem(w: ByteWriter, item: ContainerItem): void {
  tagHeader(w, TAG.Byte, "Count");
  w.i8(item.count);
  tagHeader(w, TAG.Short, "Damage");
  w.i16le(item.damage ?? 0);
  tagHeader(w, TAG.String, "Name");
  w.str(item.name);
  tagHeader(w, TAG.Byte, "Slot");
  w.i8(item.slot);
  tagHeader(w, TAG.Byte, "WasPickedUp");
  w.i8(0);
  if (item.mapUuid !== undefined || item.displayName !== undefined) {
    // Same fields, same order, as a map BDS 1.26 made itself and saved in a chest.
    tagHeader(w, TAG.Compound, "tag");
    if (item.displayName !== undefined) {
      tagHeader(w, TAG.Compound, "display");
      tagHeader(w, TAG.String, "Name");
      w.str(item.displayName);
      w.u8(TAG.End);
    }
    if (item.mapUuid !== undefined) {
      tagHeader(w, TAG.Int, "map_name_index");
      w.i32le(1);
      tagHeader(w, TAG.Long, "map_uuid");
      w.i64le(item.mapUuid);
    }
    w.u8(TAG.End);
  }
  w.u8(TAG.End);
}

/** Writes one chest as a named-root ("") little-endian NBT compound. */
export function writeChestBlockEntity(w: ByteWriter, chest: ChestBlockEntity): void {
  if (chest.items.length > 27) throw new Error(`chest at ${chest.x},${chest.y},${chest.z} has more than 27 stacks`);
  const slots = new Set<number>();
  for (const item of chest.items) {
    if (item.slot < 0 || item.slot > 26) throw new Error(`bad chest slot ${item.slot}`);
    if (item.count < 1 || item.count > 64) throw new Error(`bad stack size ${item.count} for ${item.name}`);
    if (slots.has(item.slot)) throw new Error(`chest slot ${item.slot} used twice`);
    slots.add(item.slot);
  }

  tagHeader(w, TAG.Compound, "");
  if (chest.customName) {
    tagHeader(w, TAG.String, "CustomName");
    w.str(chest.customName);
  }
  tagHeader(w, TAG.Byte, "Findable");
  w.i8(0);
  tagHeader(w, TAG.String, "id");
  w.str("Chest");
  if (chest.lootTable) {
    tagHeader(w, TAG.String, "LootTable");
    w.str(chest.lootTable);
    tagHeader(w, TAG.Int, "LootTableSeed");
    w.i32le(0);
  }
  tagHeader(w, TAG.Byte, "isMovable");
  w.i8(1);
  tagHeader(w, TAG.List, "Items");
  w.u8(TAG.Compound);
  w.i32le(chest.items.length);
  for (const item of chest.items) writeItem(w, item);
  tagHeader(w, TAG.Int, "x");
  w.i32le(chest.x);
  tagHeader(w, TAG.Int, "y");
  w.i32le(chest.y);
  tagHeader(w, TAG.Int, "z");
  w.i32le(chest.z);
  w.u8(TAG.End);
}

/** Groups block entities by chunk and serialises each chunk's record. */
export function serializeBlockEntitiesByChunk(chests: readonly ChestBlockEntity[]): Map<string, { cx: number; cz: number; value: Buffer }> {
  const grouped = new Map<string, { cx: number; cz: number; list: ChestBlockEntity[] }>();
  for (const chest of chests) {
    const cx = chest.x >> 4;
    const cz = chest.z >> 4;
    const key = `${cx},${cz}`;
    let entry = grouped.get(key);
    if (!entry) grouped.set(key, (entry = { cx, cz, list: [] }));
    entry.list.push(chest);
  }
  const out = new Map<string, { cx: number; cz: number; value: Buffer }>();
  for (const [key, { cx, cz, list }] of grouped) {
    const w = new ByteWriter(256);
    for (const chest of list) writeChestBlockEntity(w, chest);
    out.set(key, { cx, cz, value: w.toBuffer() });
  }
  return out;
}
