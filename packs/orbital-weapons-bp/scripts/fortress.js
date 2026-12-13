// THE WAR FORTRESS: a real redstone flying machine (no script moves it).
//
// Each row is an 8-block engine designed and proven on a real Bedrock server:
//   back half:  observer (watching backwards) -> piston (pushing forward), two slime blocks
//   front half: sticky piston (pulling backward) <- observer (watching forwards), two slime blocks
// The piston pushes the front half one block; the front observer was moved, so it
// fires the sticky piston, which pulls the back half after it by its slime; that moves
// the back observer, which fires the piston again. One block every 12 ticks, forever.
//
// Rows sit side by side, slime / honey / slime / honey, because slime and honey
// don't stick to each other: every row is its own engine and they all run in step.
// Each row carries a battlement tower, a ram, and (every other row) a bomb bay:
// an observer that fires a dispenser of TNT straight down every step.
//
// The script only builds it, kicks it off with a redstone block, and stops it by
// putting obsidian in front of the ram (pistons can't push obsidian).
import { BlockPermutation, ItemStack, system, world } from "@minecraft/server";
import { ActionFormData } from "@minecraft/server-ui";
import { PREFIX } from "./strike.js";

export const FORTRESS = { width: 12, tnt: 16, height: 22 };
const STORE = "orbital:fortress";

function safe(fn) {
  try {
    return fn();
  } catch {
    return undefined;
  }
}

// Directions: forward vector, sideways vector, and how Bedrock names them.
// Bedrock pistons store their direction mirrored from other blocks (checked on a real server):
// east 4, west 5, south 2, north 3.
export const DIRS = {
  east: { f: { x: 1, z: 0 }, s: { x: 0, z: 1 }, piston: 4, back: "west" },
  west: { f: { x: -1, z: 0 }, s: { x: 0, z: -1 }, piston: 5, back: "east" },
  south: { f: { x: 0, z: 1 }, s: { x: -1, z: 0 }, piston: 2, back: "north" },
  north: { f: { x: 0, z: -1 }, s: { x: 1, z: 0 }, piston: 3, back: "south" },
};
const PISTON_BACK = { 4: 5, 5: 4, 2: 3, 3: 2 };

/** Which way a player is looking, as a compass direction. */
export function dirOfYaw(yaw) {
  const y = ((yaw % 360) + 360) % 360;
  if (y >= 45 && y < 135) return "west";
  if (y >= 135 && y < 225) return "north";
  if (y >= 225 && y < 315) return "east";
  return "south";
}

/**
 * The fortress in local coordinates: f forward, s sideways (row), y up.
 * @returns {{f:number,s:number,y:number,block:string,states?:object,bomb?:boolean}[]}
 */
export function layout(dir, width = FORTRESS.width) {
  const d = DIRS[dir];
  const cells = [];
  const add = (f, s, y, block, states) => cells.push({ f, s, y, block, ...(states ? { states } : {}) });
  for (let s = 0; s < width; s++) {
    const st = s % 2 === 0 ? "minecraft:slime" : "minecraft:honey_block";
    // back half
    add(0, s, 0, "minecraft:observer", { "minecraft:facing_direction": d.back });
    add(1, s, 0, "minecraft:piston", { facing_direction: d.piston });
    add(0, s, 1, st);
    add(1, s, 1, st);
    // front half
    add(2, s, 0, st);
    add(3, s, 0, st);
    add(2, s, 1, "minecraft:sticky_piston", { facing_direction: PISTON_BACK[d.piston] });
    add(3, s, 1, "minecraft:observer", { "minecraft:facing_direction": dir });
    // battlement tower on the back half, ram on the front
    add(0, s, 2, st);
    add(1, s, 2, st);
    const edge = s === 0 || s === width - 1;
    add(0, s, 3, s % 3 === 1 ? "minecraft:sea_lantern" : "minecraft:polished_blackstone_bricks");
    add(1, s, 3, edge || s % 2 === 0 ? "minecraft:polished_blackstone_bricks" : "minecraft:chiseled_polished_blackstone");
    add(4, s, 0, "minecraft:polished_blackstone");
    // keel: a bomb bay on every other row
    if (s % 2 === 0) {
      cells.push({ f: 2, s, y: -1, block: "minecraft:dispenser", states: { facing_direction: 0 }, bomb: true });
      add(3, s, -1, "minecraft:observer", { "minecraft:facing_direction": dir });
    } else {
      add(2, s, -1, "minecraft:deepslate_tiles");
      add(3, s, -1, "minecraft:deepslate_tiles");
    }
  }
  return cells;
}

/** World position of a local cell. */
export function place(rec, f, s, y) {
  const d = DIRS[rec.dir];
  return { x: rec.o.x + d.f.x * f + d.s.x * s, y: rec.o.y + y, z: rec.o.z + d.f.z * f + d.s.z * s };
}

export function getFortress() {
  try {
    const raw = world.getDynamicProperty(STORE);
    return typeof raw === "string" ? JSON.parse(raw) : undefined;
  } catch {
    return undefined;
  }
}

function setFortress(rec) {
  world.setDynamicProperty(STORE, rec ? JSON.stringify(rec) : undefined);
}

/** Where the fortress's first piston is now (how far it has travelled), searching ahead of where it was. */
export function locate(rec) {
  const dim = world.getDimension(rec.dim);
  for (let k = (rec.at ?? 0) - 2; k <= (rec.at ?? 0) + 400; k++) {
    const p = place(rec, 1 + k, 0, 0);
    const b = safe(() => dim.getBlock(p));
    if (b === undefined) return undefined; // unloaded
    if (b.typeId === "minecraft:piston" || b.typeId === "minecraft:moving_block") {
      rec.at = k;
      return k;
    }
  }
  return undefined;
}

/**
 * Build the fortress with its back-left corner at `o`, flying `dir`.
 * @returns {string[]} problems (empty = built)
 */
export function buildFortress(dim, o, dir, width = FORTRESS.width) {
  if (getFortress()) return ["a WAR FORTRESS already exists: dismantle it first"];
  const rec = { dim: dim.id, o: { x: Math.floor(o.x), y: Math.floor(o.y), z: Math.floor(o.z) }, dir, width, at: 0, state: "parked", bombs: true };
  const cells = layout(dir, width);
  // It needs open air: count what's in the way (it may not replace anything).
  let blocked = 0;
  for (let f = -1; f <= 6; f++)
    for (let s = -1; s <= width; s++)
      for (let y = -2; y <= 4; y++) {
        const b = safe(() => dim.getBlock(place(rec, f, s, y)));
        if (b === undefined) return ["that spot isn't loaded"];
        if (!b.isAir) blocked++;
      }
  if (blocked) return [`it needs open sky: ${blocked} blocks are in the way (go higher, or somewhere open)`];
  for (const c of cells) {
    const b = dim.getBlock(place(rec, c.f, c.s, c.y));
    b?.setPermutation(BlockPermutation.resolve(c.block, c.states ?? {}));
  }
  setFortress(rec);
  loadBombs(rec, true);
  return [];
}

/** Fill (or empty) the bomb bays. */
export function loadBombs(rec, on) {
  const dim = world.getDimension(rec.dim);
  let n = 0;
  for (let s = 0; s < rec.width; s += 2) {
    const inv = safe(() => dim.getBlock(place(rec, 2 + (rec.at ?? 0), s, -1))?.getComponent("minecraft:inventory")?.container);
    if (!inv) continue;
    for (let i = 0; i < inv.size; i++) safe(() => inv.setItem(i, undefined));
    if (on) safe(() => inv.addItem(new ItemStack("minecraft:tnt", FORTRESS.tnt)));
    n++;
  }
  rec.bombs = on;
  return n;
}

/** Kick it off: a redstone block under every row's piston for 2 ticks. */
export function launchFortress(rec) {
  const dim = world.getDimension(rec.dim);
  clearBrake(rec);
  const k = locate(rec) ?? rec.at ?? 0;
  const kicks = [];
  for (let s = 0; s < rec.width; s++) {
    const p = place(rec, 1 + k, s, -1);
    const b = safe(() => dim.getBlock(p));
    if (b?.isAir) {
      b.setPermutation(BlockPermutation.resolve("minecraft:redstone_block"));
      kicks.push(b);
    }
  }
  system.runTimeout(() => {
    for (const b of kicks) safe(() => b.setPermutation(BlockPermutation.resolve("minecraft:air")));
  }, 2);
  rec.state = "flying";
  setFortress(rec);
  return kicks.length;
}

/** The brake: a wall of obsidian in front of the ram. Pistons can't push obsidian, so it stalls. */
function brakeCells(rec) {
  const k = rec.at ?? 0;
  const out = [];
  for (let s = 0; s < rec.width; s++) out.push(place(rec, 6 + k, s, 0));
  return out;
}

export function stopFortress(rec) {
  const dim = world.getDimension(rec.dim);
  const k = locate(rec);
  if (k === undefined) return false;
  rec.brake = brakeCells(rec);
  for (const p of rec.brake) {
    const b = safe(() => dim.getBlock(p));
    if (b?.isAir) safe(() => b.setPermutation(BlockPermutation.resolve("minecraft:obsidian")));
  }
  rec.state = "stopped";
  setFortress(rec);
  return true;
}

function clearBrake(rec) {
  const dim = world.getDimension(rec.dim);
  for (const p of rec.brake ?? []) {
    const b = safe(() => dim.getBlock(p));
    if (b?.typeId === "minecraft:obsidian") safe(() => b.setPermutation(BlockPermutation.resolve("minecraft:air")));
  }
  rec.brake = [];
}

/** Remove every block of it (wherever it has got to) and forget it. */
export function dismantleFortress(rec) {
  const dim = world.getDimension(rec.dim);
  locate(rec);
  clearBrake(rec);
  const k = rec.at ?? 0;
  const ours = /slime|honey_block|piston|observer|dispenser|deepslate_tiles|polished_blackstone|sea_lantern|moving_block|redstone_block|obsidian/;
  let n = 0;
  for (let f = k - 2; f <= k + 7; f++)
    for (let s = 0; s < rec.width; s++)
      for (let y = -1; y <= 3; y++) {
        const b = safe(() => dim.getBlock(place(rec, f, s, y)));
        if (b && ours.test(b.typeId)) {
          safe(() => b.setPermutation(BlockPermutation.resolve("minecraft:air")));
          n++;
        }
      }
  setFortress(undefined);
  return n;
}

/** Build in front of a player, high in the sky, facing where they look. */
export function buildForPlayer(player) {
  const dir = dirOfYaw(player.getRotation().y);
  const d = DIRS[dir];
  const l = player.location;
  const w = FORTRESS.width;
  // Centred on the player, 4 blocks ahead, FORTRESS.height blocks up.
  const o = {
    x: Math.floor(l.x) + d.f.x * 4 - d.s.x * Math.floor(w / 2),
    y: Math.floor(l.y) + FORTRESS.height,
    z: Math.floor(l.z) + d.f.z * 4 - d.s.z * Math.floor(w / 2),
  };
  const problems = buildFortress(player.dimension, o, dir, w);
  if (problems.length) player.sendMessage(PREFIX + "§cCan't build the WAR FORTRESS: " + problems.join("; "));
  else player.sendMessage(PREFIX + `§6WAR FORTRESS built§r ${FORTRESS.height} blocks up, facing §e${dir}§r. Launch it from the remote.`);
  return problems;
}

/** Text commands (scriptevent / command blocks). Returns what happened. */
export function fortressCommand(text, source) {
  const [cmd, ...a] = String(text ?? "").trim().split(/\s+/);
  const rec = getFortress();
  if (cmd === "build") {
    if (a.length >= 4) {
      const dim = source?.dimension ?? world.getDimension("minecraft:overworld");
      const p = buildFortress(dim, { x: Number(a[0]), y: Number(a[1]), z: Number(a[2]) }, a[3] in DIRS ? a[3] : "east", Number(a[4]) || FORTRESS.width);
      return p.length ? "can't build: " + p.join("; ") : "built";
    }
    if (source?.getRotation) return buildForPlayer(source).length ? "can't build" : "built";
    return "usage: build x y z east|west|north|south [width]";
  }
  if (!rec) return "no WAR FORTRESS built";
  if (cmd === "launch") return `launched (${launchFortress(rec)} engines kicked)`;
  if (cmd === "stop") return stopFortress(rec) ? "brake set: it stops within a block" : "can't find it (is it loaded?)";
  if (cmd === "bombs") return `bomb bays ${a[0] === "off" ? "emptied" : "loaded"} (${loadBombs(rec, a[0] !== "off")})`;
  if (cmd === "dismantle") return `dismantled (${dismantleFortress(rec)} blocks)`;
  if (cmd === "where") {
    const k = locate(rec);
    if (k === undefined) return "not found (unloaded or broken)";
    setFortress(rec);
    const p = place(rec, 1 + k, 0, 0);
    return `at ${p.x} ${p.y} ${p.z}, ${k} blocks from where it was built, ${rec.state}`;
  }
  return "unknown command " + cmd;
}

/** The remote's fortress menu. */
export async function fortressMenu(player) {
  const rec = getFortress();
  const form = new ActionFormData().title("WAR FORTRESS");
  const acts = [];
  const add = (t, fn) => {
    form.button(t);
    acts.push(fn);
  };
  if (!rec) {
    form.body(
      "A real redstone flying fortress: " + FORTRESS.width + " piston engines side by side, slime and honey, with battlements, a ram and TNT bomb bays. " +
        "No script moves it: the pistons and observers do.\n\nIt's built " + FORTRESS.height + " blocks above you, facing where you look, and flies that way until it hits something or you stop it."
    );
    add("§6Build it here\n§8facing where you look", () => buildForPlayer(player));
  } else {
    const k = locate(rec);
    const where = k === undefined ? "§cnot found (too far away to be loaded?)" : (() => {
      const p = place(rec, 1 + k, 0, 0);
      return `${p.x} ${p.y} ${p.z}, ${k} blocks travelled`;
    })();
    form.body(`State: §e${rec.state}§r\nWhere: ${where}\nBomb bays: ${rec.bombs ? "§cloaded" : "§aempty"}`);
    if (rec.state !== "flying") add("§aLaunch\n§8start the engines", () => player.sendMessage(PREFIX + `§aWAR FORTRESS launched§r (${launchFortress(rec)} engines).`));
    else add("§cStop\n§8obsidian brake in front of the ram", () => player.sendMessage(PREFIX + (stopFortress(rec) ? "Brake set: it stops within a block." : "§cCan't find it. Go closer.")));
    add(rec.bombs ? "Empty the bomb bays" : "§cLoad the bomb bays (TNT)", () => {
      loadBombs(rec, !rec.bombs);
      setFortress(rec);
      player.sendMessage(PREFIX + `Bomb bays ${rec.bombs ? "§cloaded" : "§aemptied"}§r.`);
    });
    add("§4Dismantle\n§8remove every block of it", () => player.sendMessage(PREFIX + `WAR FORTRESS dismantled (${dismantleFortress(rec)} blocks).`));
  }
  const r = await form.show(player);
  if (r.canceled || r.selection === undefined) return;
  acts[r.selection]();
}
