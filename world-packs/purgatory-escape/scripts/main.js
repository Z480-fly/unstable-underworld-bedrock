// Purgatory escape.
//
// A death inside the Underworld (the realm and Purgatory itself) sends the
// player to Purgatory; deaths anywhere else respawn as normal. The Underworld
// Settings clock can turn Purgatory-on-death off for the whole world. They wake in an
// intake cell, win three Soul Keys (Switchboard, Lava Leap, Mob Yard), beat the
// Jailer, and walk out of the east gate, where everything they dropped when
// they died is handed back. Keys and the Jailer stay won, so after the first
// escape a death only costs the walk from the cell to the gate.
//
// Anyone can also walk in through the east gate to farm the two mob pits.
//
// Mobs are spawned here rather than by the game, because the map may have mob
// spawning turned off, and loot is dropped here when the map turns mob loot
// off. Places come from layout.js, which the build generates from the same
// plan that builds the blocks.
import { world, system, GameMode, ItemStack, EquipmentSlot } from "@minecraft/server";
import { ActionFormData } from "@minecraft/server-ui";
import { LAYOUT } from "./layout.js";

const TAG = {
  prisoner: "uw_prisoner",
  died: "uw_died",
  key1: "uw_key1",
  key2: "uw_key2",
  key3: "uw_key3",
  jailer: "uw_jailer",
  mob: "uw_purg_mob",
  boss: "uw_jailer_boss",
};
const AREA_TAG = "uw_area:"; // + area name, on every mob this script spawns

const overworld = () => world.getDimension("overworld");

// ---------------------------------------------------------------- helpers

function inBox(loc, b) {
  return loc.x >= b.x1 && loc.x < b.x2 + 1 && loc.y >= b.y1 && loc.y < b.y2 + 1 && loc.z >= b.z1 && loc.z < b.z2 + 1;
}

function centreOf(b) {
  return { x: (b.x1 + b.x2 + 1) / 2, y: LAYOUT.floorY, z: (b.z1 + b.z2 + 1) / 2 };
}

function playersIn(b) {
  return world.getAllPlayers().filter((p) => p.dimension.id === "minecraft:overworld" && inBox(p.location, b));
}

function keyCount(player) {
  return [TAG.key1, TAG.key2, TAG.key3].filter((t) => player.hasTag(t)).length;
}

// Joshua (Dec 10): the escape was too hard. Any 2 of the 3 Soul Keys open the
// Court now, and the Jailer fights alone.
const KEYS_NEEDED = 2;

function canLeave(player) {
  return keyCount(player) >= KEYS_NEEDED && player.hasTag(TAG.jailer);
}

function rand(lo, hi) {
  return lo + Math.floor(Math.random() * (hi - lo + 1));
}

function title(player, text, subtitle) {
  try {
    player.onScreenDisplay.setTitle(text, { subtitle, fadeInDuration: 10, stayDuration: 70, fadeOutDuration: 20 });
  } catch {}
}

function actionbar(player, text) {
  try {
    player.onScreenDisplay.setActionBar(text);
  } catch {}
}

function gameRule(name, fallback) {
  try {
    const v = world.gameRules[name];
    return typeof v === "boolean" ? v : fallback;
  } catch {
    return fallback;
  }
}

function progressText(player) {
  const keys = keyCount(player);
  if (canLeave(player)) return "§aYou're free to go: walk out through the east gate.";
  const jailer = player.hasTag(TAG.jailer) ? "beaten" : keys >= KEYS_NEEDED ? "§ewaiting in the Court (south)" : "locked";
  return `§bSoul Keys: ${keys}/${KEYS_NEEDED} §7(any ${KEYS_NEEDED} of 3) | §cJailer: ${jailer}`;
}

// ---------------------------------------------------------------- lockers
// What a player drops when they die is put in their locker: two chests sealed
// under the Evidence Room. The chests are placed by this script (so the game
// gives them their inventories) and emptied back into the player at the gate.

const pendingItems = new Map(); // player id -> ItemStack[] waiting to go into the locker

function lockerIndex(player) {
  let i = player.getDynamicProperty("uw_locker");
  if (typeof i !== "number") {
    i = world.getDynamicProperty("uw_locker_next");
    if (typeof i !== "number") i = 0;
    world.setDynamicProperty("uw_locker_next", i + 1);
    player.setDynamicProperty("uw_locker", i);
  }
  return i;
}

function lockerChests(player) {
  const L = LAYOUT.lockers;
  const i = lockerIndex(player) % (L.perRow * L.rows);
  const x = L.x + (i % L.perRow) * L.step;
  const z = L.z + Math.floor(i / L.perRow) * L.step;
  return [
    { x, y: L.yLow, z },
    { x, y: L.yHigh, z },
  ];
}

/** The container of a locker chest, placing the chest if needed. Throws if the chunk is not loaded. */
function lockerContainer(loc) {
  const dim = overworld();
  let block = dim.getBlock(loc);
  if (!block) throw new Error("locker not loaded");
  if (block.typeId !== "minecraft:chest") {
    dim.setBlockType(loc, "minecraft:chest");
    block = dim.getBlock(loc);
  }
  return block.getComponent("minecraft:inventory").container;
}

function flushPending(player) {
  const items = pendingItems.get(player.id);
  if (!items || items.length === 0) return true;
  try {
    const left = [];
    const containers = lockerChests(player).map(lockerContainer);
    for (const stack of items) {
      let rest = stack;
      for (const c of containers) {
        if (!rest) break;
        rest = c.addItem(rest);
      }
      if (rest) left.push(rest);
    }
    if (left.length) pendingItems.set(player.id, left);
    else pendingItems.delete(player.id);
    return true;
  } catch {
    return false; // locker chunk not loaded yet; try again shortly
  }
}

function returnLocker(player) {
  const inv = player.getComponent("minecraft:inventory")?.container;
  const give = (stack) => {
    const rest = inv ? inv.addItem(stack) : stack;
    if (rest) player.dimension.spawnItem(rest, player.location);
  };
  let returned = 0;
  try {
    for (const loc of lockerChests(player)) {
      const c = lockerContainer(loc);
      for (let s = 0; s < c.size; s++) {
        const stack = c.getItem(s);
        if (!stack) continue;
        c.setItem(s, undefined);
        give(stack);
        returned++;
      }
    }
  } catch {}
  for (const stack of pendingItems.get(player.id) ?? []) {
    give(stack);
    returned++;
  }
  pendingItems.delete(player.id);
  return returned;
}

// ---------------------------------------------------------------- death and arrival

let nextCell = 0;

world.afterEvents.entityDie.subscribe((ev) => {
  const dead = ev.deadEntity;
  try {
    if (dead.typeId === "minecraft:player") {
      onPlayerDeath(dead);
      return;
    }
    if (dead.isValid && dead.hasTag(TAG.mob)) onMobDeath(dead);
  } catch {}
});

// The Underworld: the generated realm (x,z -352..351) plus Purgatory to its
// west (x down to -896). The overworld spawn meadow (z >= 352), the Farlands
// (x 50000) and other dimensions are outside it.
const UNDERWORLD = { x1: -900, x2: 352, z1: -352, z2: 352 };
function inUnderworld(dimId, loc) {
  return dimId === "minecraft:overworld" && loc.x >= UNDERWORLD.x1 && loc.x < UNDERWORLD.x2 && loc.z >= UNDERWORLD.z1 && loc.z < UNDERWORLD.z2;
}

// ---------------------------------------------------------------- settings
const SETTING_PRISON = "uw_setting_prison_on_death";
const SETTINGS_NAME = "§6Underworld Settings";
const GOT_SETTINGS = "uw_settings_given";
function prisonOnDeath() {
  return world.getDynamicProperty(SETTING_PRISON) !== false;
}
function hasSettings(player) {
  const inv = player.getComponent("minecraft:inventory")?.container;
  if (!inv) return true;
  for (let i = 0; i < inv.size; i++) {
    const it = inv.getItem(i);
    if (it?.typeId === "minecraft:clock" && it.nameTag === SETTINGS_NAME) return true;
  }
  return false;
}
function giveSettings(player) {
  const item = new ItemStack("minecraft:clock", 1);
  item.nameTag = SETTINGS_NAME;
  item.setLore(["§7Use it to change the map's settings", "§7(Purgatory when you die, and more)."]);
  const inv = player.getComponent("minecraft:inventory")?.container;
  if (!inv) return false;
  const left = inv.addItem(item);
  if (left) player.dimension.spawnItem(left, player.location);
  return true;
}
async function openSettings(player) {
  const on = prisonOnDeath();
  const form = new ActionFormData()
    .title("Underworld Settings")
    .body(
      `Purgatory when you die in the Underworld: ${on ? "§aON" : "§cOFF"}§r\n\n` +
        (on
          ? "Dying in the Underworld locks you in Purgatory until you escape."
          : "Dying respawns you as normal. You can still walk into Purgatory to farm the pits."),
    )
    .button(on ? "§cTurn Purgatory OFF" : "§aTurn Purgatory ON")
    .button("Close");
  const r = await form.show(player);
  if (r.canceled || r.selection !== 0) return;
  world.setDynamicProperty(SETTING_PRISON, !on);
  world.sendMessage(`§7[Settings] §f${player.name} turned Purgatory-on-death ${!on ? "§aON" : "§cOFF"}§f.`);
}
// Same switch for commands (operators, the smoke test): /scriptevent uw:settings prison off
system.afterEvents.scriptEventReceive.subscribe((ev) => {
  if (ev.id !== "uw:settings") return;
  const [what, value] = ev.message.trim().split(/\s+/);
  if (what === "prison" && (value === "on" || value === "off")) world.setDynamicProperty(SETTING_PRISON, value === "on");
});
world.afterEvents.itemUse.subscribe((ev) => {
  if (ev.itemStack?.typeId !== "minecraft:clock" || ev.itemStack.nameTag !== SETTINGS_NAME) return;
  const player = ev.source;
  if (player?.typeId !== "minecraft:player") return;
  system.run(() => openSettings(player).catch(() => {}));
});

function onPlayerDeath(player) {
  let where;
  try {
    where = { dim: player.dimension.id, loc: player.location };
  } catch {
    return;
  }
  // Only deaths inside the Underworld lead to Purgatory, and only while the
  // setting is on. Anything else: a normal respawn with normal drops.
  if (!prisonOnDeath() || !inUnderworld(where.dim, where.loc)) return;
  try {
    player.addTag(TAG.died);
  } catch {}
  if (gameRule("keepInventory", false)) return;
  // Pick up what the death dropped, a tick later once the items exist.
  let dim, loc;
  try {
    dim = player.dimension;
    loc = player.location;
  } catch {
    return;
  }
  system.runTimeout(() => {
    try {
      const stacks = [];
      for (const item of dim.getEntities({ type: "minecraft:item", location: loc, maxDistance: 4 })) {
        const stack = item.getComponent("minecraft:item")?.itemStack;
        if (!stack) continue;
        stacks.push(stack);
        item.remove();
      }
      if (stacks.length) pendingItems.set(player.id, [...(pendingItems.get(player.id) ?? []), ...stacks]);
    } catch {}
  }, 1);
}

world.afterEvents.playerSpawn.subscribe((ev) => {
  const player = ev.player;
  // The settings clock: on every spawn outside prison, if it was lost (it drops
  // on death like anything else). Not in prison: the prison kit only comes to
  // an empty inventory.
  if (!player.hasTag(TAG.died) && !player.hasTag(TAG.prisoner)) system.runTimeout(() => { if (player.isValid && !hasSettings(player) && giveSettings(player)) player.addTag(GOT_SETTINGS); }, 10);
  if (player.hasTag(TAG.died)) {
    system.runTimeout(() => sendToPurgatory(player), 2);
  }
});

/** When each prisoner was last put in a cell, so the safety net gives the teleport time to land. */
const jailedAt = new Map();

function sendToPurgatory(player) {
  if (!player.isValid) return;
  player.removeTag(TAG.died);
  if (!player.hasTag(TAG.prisoner)) {
    player.addTag(TAG.prisoner);
    const mode = player.getGameMode();
    player.setDynamicProperty("uw_prev_mode", mode);
    // Adventure while inside: nothing can be broken or placed, so the way out
    // is the way that was built. Creative players are left as they are.
    if (mode === GameMode.Survival) player.setGameMode(GameMode.Adventure);
  }
  jailedAt.set(player.id, system.currentTick);
  const cell = LAYOUT.cells[nextCell++ % LAYOUT.cells.length];
  player.teleport(cell, { dimension: overworld(), rotation: { x: 0, y: -90 } });
  system.runTimeout(() => {
    if (!player.isValid) return;
    if (canLeave(player)) {
      title(player, "§4Purgatory", "§7You know the way out. Press the button and head for the east gate.");
    } else {
      title(player, "§4Purgatory", "§7Win any 2 Soul Keys and beat the Jailer to escape");
      player.sendMessage(
        "§7[Purgatory] §fPress the button by your cell door. Win any 2 Soul Keys: §bSwitchboard§f and §bLava Leap§f (north), " +
          "§bMob Yard§f (south). Then beat §cthe Jailer§f in the Court. Your things are safe in the Evidence Room.",
      );
    }
    giveKitIfEmpty(player);
  }, 20);
  // Put what they dropped into their locker once the area has loaded.
  let tries = 0;
  const id = system.runInterval(() => {
    if (!player.isValid || flushPending(player) || ++tries > 30) system.clearRun(id);
  }, 20);
}

function giveKitIfEmpty(player) {
  const inv = player.getComponent("minecraft:inventory")?.container;
  if (!inv || inv.emptySlotsCount < inv.size) return;
  inv.addItem(new ItemStack("minecraft:stone_sword", 1));
  inv.addItem(new ItemStack("minecraft:bread", 6));
  try {
    const eq = player.getComponent("minecraft:equippable");
    eq.setEquipment(EquipmentSlot.Offhand, new ItemStack("minecraft:shield", 1));
    eq.setEquipment(EquipmentSlot.Chest, new ItemStack("minecraft:leather_chestplate", 1));
    eq.setEquipment(EquipmentSlot.Head, new ItemStack("minecraft:leather_helmet", 1));
  } catch {}
  player.sendMessage("§7[Purgatory] §fThe guards left you a prison kit: a stone sword, a shield and some bread.");
}

/** Put a prisoner back in the game mode they had before Purgatory. */
function releaseMode(player) {
  const prev = player.getDynamicProperty("uw_prev_mode");
  if (player.getGameMode() === GameMode.Adventure) player.setGameMode(prev && prev !== GameMode.Adventure ? prev : GameMode.Survival);
}

function escape(player) {
  player.teleport(LAYOUT.outside, { dimension: overworld(), rotation: { x: 0, y: -90 } });
  player.removeTag(TAG.prisoner);
  releaseMode(player);
  const n = returnLocker(player);
  if (!hasSettings(player)) giveSettings(player);
  title(player, "§aYou escaped Purgatory!", n ? "§7Your things are back in your inventory." : "§7Follow the road east to the Underworld.");
  world.sendMessage(`§7[Purgatory] §a${player.name} escaped Purgatory!`);
}

// ---------------------------------------------------------------- the trials

function award(player, tag, name) {
  if (player.hasTag(tag)) return;
  player.addTag(tag);
  const keys = keyCount(player);
  title(player, `§bSoul Key ${Math.min(keys, KEYS_NEEDED)}/${KEYS_NEEDED}`, `§7${name} done!${keys >= KEYS_NEEDED ? " Now face the Jailer in the Court (south)." : ""}`);
  player.playSound?.("random.levelup");
}

// Switchboard: pull all three levers.
let leversResetAt = 0;
function tickSwitchboard(now) {
  const dim = overworld();
  let on = 0;
  try {
    for (const l of LAYOUT.levers) {
      const b = dim.getBlock(l);
      if (b && b.typeId === "minecraft:lever" && b.permutation.getState("open_bit")) on++;
    }
  } catch {
    return;
  }
  if (on === 3 && leversResetAt === 0) {
    for (const p of playersIn(LAYOUT.switchboard)) award(p, TAG.key1, "Switchboard");
    leversResetAt = now + 100;
  }
  if (leversResetAt && now >= leversResetAt) {
    leversResetAt = 0;
    try {
      for (const l of LAYOUT.levers) {
        const b = dim.getBlock(l);
        if (b && b.typeId === "minecraft:lever") b.setPermutation(b.permutation.withState("open_bit", false));
      }
    } catch {}
  }
}

// Lava Leap: stand on the gold at the end.
function tickLeap() {
  for (const p of playersIn(LAYOUT.leapGoal)) award(p, TAG.key2, "Lava Leap");
}

// Mob Yard: survive two waves.
const WAVES = [
  ["minecraft:zombie", "minecraft:zombie", "minecraft:zombie"],
  ["minecraft:skeleton", "minecraft:skeleton", "minecraft:husk"],
];
const yard = { wave: -1, mobs: [], startAt: 0, emptySince: 0 };

function spawnMob(type, loc, area) {
  const e = overworld().spawnEntity(type, loc);
  e.addTag(TAG.mob);
  e.addTag(AREA_TAG + area);
  return e;
}

function tickMobYard(now) {
  const inside = playersIn(LAYOUT.mobYard);
  const wanting = inside.filter((p) => !p.hasTag(TAG.key3));
  if (yard.wave < 0) {
    if (wanting.length === 0) return;
    if (!yard.startAt) {
      yard.startAt = now + 60;
      for (const p of wanting) title(p, "§cMob Yard", "§7Beat 2 waves to win a Soul Key. Stay near the pillars!");
      return;
    }
    if (now < yard.startAt) return;
    yard.wave = 0;
    yard.startAt = 0;
    yard.mobs = WAVES[0].map((t, i) => spawnMob(t, LAYOUT.mobYardSpawns[i % LAYOUT.mobYardSpawns.length], "mobYard"));
    return;
  }
  // A wave is running.
  if (inside.length === 0) {
    if (!yard.emptySince) yard.emptySince = now;
    if (now - yard.emptySince > 200) {
      for (const m of yard.mobs) if (m.isValid) m.remove();
      Object.assign(yard, { wave: -1, mobs: [], startAt: 0, emptySince: 0 });
    }
    return;
  }
  yard.emptySince = 0;
  yard.mobs = yard.mobs.filter((m) => m.isValid);
  if (yard.mobs.length > 0) return;
  yard.wave++;
  if (yard.wave < WAVES.length) {
    for (const p of inside) actionbar(p, `§cWave ${yard.wave + 1} of ${WAVES.length}!`);
    yard.mobs = WAVES[yard.wave].map((t, i) => spawnMob(t, LAYOUT.mobYardSpawns[i % LAYOUT.mobYardSpawns.length], "mobYard"));
  } else {
    for (const p of inside) award(p, TAG.key3, "Mob Yard");
    Object.assign(yard, { wave: -1, mobs: [], startAt: 0, emptySince: 0 });
  }
}

// The Jailer: an evoker with two skeleton guards, for players holding all
// three keys. His vexes are taken away (too much for little ones).
const court = { boss: null, guards: [], startAt: 0, emptySince: 0 };

function tickCourt(now) {
  const inside = playersIn(LAYOUT.court);
  const ready = inside.filter((p) => keyCount(p) >= KEYS_NEEDED && !p.hasTag(TAG.jailer));
  if (!court.boss) {
    if (ready.length === 0) {
      court.startAt = 0;
      return;
    }
    if (!court.startAt) {
      court.startAt = now + 60;
      for (const p of ready) title(p, "§4The Jailer", "§7He won't let you leave without a fight");
      return;
    }
    if (now < court.startAt) return;
    court.startAt = 0;
    const boss = spawnMob("minecraft:evocation_illager", LAYOUT.boss, "court");
    boss.nameTag = "§4The Jailer";
    boss.addTag(TAG.boss);
    court.boss = boss;
    court.guards = [];
    return;
  }
  if (!court.boss.isValid) {
    court.boss = null;
    return;
  }
  if (ready.length === 0) {
    if (!court.emptySince) court.emptySince = now;
    if (now - court.emptySince > 400) {
      court.boss.remove();
      for (const g of court.guards) if (g.isValid) g.remove();
      Object.assign(court, { boss: null, guards: [], startAt: 0, emptySince: 0 });
    }
  } else court.emptySince = 0;
}

function onJailerBeaten() {
  for (const g of court.guards) if (g.isValid) g.remove();
  Object.assign(court, { boss: null, guards: [], startAt: 0, emptySince: 0 });
  for (const p of playersIn(LAYOUT.court)) {
    if (keyCount(p) < KEYS_NEEDED || p.hasTag(TAG.jailer)) continue;
    p.addTag(TAG.jailer);
    title(p, "§aThe Jailer is beaten!", "§7The east gate will let you out now.");
  }
}

// ---------------------------------------------------------------- mob pits

const PITS = {
  northPit: {
    name: "the Blaze Pit",
    mobs: [
      ["minecraft:blaze", 30],
      ["minecraft:wither_skeleton", 45],
      ["minecraft:magma_cube", 25],
    ],
  },
  southPit: {
    name: "the Raider Pit",
    mobs: [
      ["minecraft:vindicator", 35],
      ["minecraft:pillager", 25],
      ["minecraft:witch", 25],
      ["minecraft:evocation_illager", 15],
    ],
  },
};
const PIT_CAP = 5;
const pitEmptySince = {};

function pickWeighted(list) {
  let r = Math.random() * list.reduce((s, [, w]) => s + w, 0);
  for (const [t, w] of list) if ((r -= w) < 0) return t;
  return list[0][0];
}

function tickPits(now) {
  if (String(world.getDifficulty?.() ?? "").toLowerCase() === "peaceful") return;
  const dim = overworld();
  for (const [area, pit] of Object.entries(PITS)) {
    const box = LAYOUT[area];
    const inside = playersIn(box);
    const mobs = dim.getEntities({ tags: [AREA_TAG + area] });
    if (inside.length === 0) {
      pitEmptySince[area] ??= now;
      if (now - pitEmptySince[area] > 600) for (const m of mobs) m.remove();
      continue;
    }
    if (pitEmptySince[area] !== undefined) {
      delete pitEmptySince[area];
      for (const p of inside) actionbar(p, `§6You entered ${pit.name}. Tough mobs, good loot!`);
    }
    if (mobs.length >= PIT_CAP) continue;
    const loc = { x: rand(box.x1 + 3, box.x2 - 3) + 0.5, y: LAYOUT.floorY, z: rand(box.z1 + 3, box.z2 - 3) + 0.5 };
    if (inside.some((p) => Math.hypot(p.location.x - loc.x, p.location.z - loc.z) < 8)) continue; // never on top of you
    try {
      spawnMob(pickWeighted(pit.mobs), loc, area);
    } catch {}
  }
}

// ---------------------------------------------------------------- loot
// Drops are handed out here: in full when the map has mob loot off, and only
// the Purgatory bonus when the game is already dropping the normal loot.

const LOOT = {
  "minecraft:blaze": [["minecraft:blaze_rod", 1, 2]],
  "minecraft:wither_skeleton": [["minecraft:coal", 0, 1], ["minecraft:bone", 0, 2], ["minecraft:wither_skeleton_skull", 1, 1, 0.1]],
  "minecraft:magma_cube": [["minecraft:magma_cream", 0, 2]],
  "minecraft:vindicator": [["minecraft:emerald", 0, 1], ["minecraft:iron_axe", 1, 1, 0.1]],
  "minecraft:pillager": [["minecraft:arrow", 0, 2], ["minecraft:crossbow", 1, 1, 0.1]],
  "minecraft:witch": [["minecraft:redstone", 0, 2], ["minecraft:glowstone_dust", 0, 2], ["minecraft:sugar", 0, 2], ["minecraft:gunpowder", 0, 2]],
  "minecraft:evocation_illager": [["minecraft:totem_of_undying", 1, 1], ["minecraft:emerald", 0, 1]],
  "minecraft:zombie": [["minecraft:rotten_flesh", 0, 2], ["minecraft:iron_ingot", 1, 1, 0.05]],
  "minecraft:husk": [["minecraft:rotten_flesh", 0, 2]],
  "minecraft:skeleton": [["minecraft:bone", 0, 2], ["minecraft:arrow", 0, 2]],
};
const BONUS = [
  ["minecraft:emerald", 1, 2, 0.3],
  ["minecraft:gold_ingot", 1, 2, 0.15],
  ["minecraft:diamond", 1, 1, 0.04],
];

function drop(dim, loc, entries) {
  for (const [id, lo, hi, chance = 1] of entries) {
    if (Math.random() >= chance) continue;
    const n = rand(lo, hi);
    if (n > 0) dim.spawnItem(new ItemStack(id, n), loc);
  }
}

function onMobDeath(mob) {
  let dim, loc;
  try {
    dim = mob.dimension;
    loc = mob.location;
  } catch {
    return;
  }
  const vanillaLoot = gameRule("doMobLoot", true);
  const isBoss = mob.hasTag(TAG.boss);
  try {
    if (!vanillaLoot) {
      drop(dim, loc, LOOT[mob.typeId] ?? []);
      for (let i = 0; i < 3; i++) dim.spawnEntity("minecraft:xp_orb", loc);
    }
    drop(dim, loc, BONUS);
    if (isBoss) drop(dim, loc, [["minecraft:emerald", 3, 5], ["minecraft:diamond", 1, 2]]);
  } catch {}
  if (isBoss) onJailerBeaten();
}

// ---------------------------------------------------------------- the loop

system.run(() => console.log("[purgatory] escape script running"));

let tick = 0;
system.runInterval(() => {
  tick += 5;
  const now = tick;
  try {
    const dim = overworld();
    // The gate: prisoners who have earned it walk out, others are turned back.
    for (const p of playersIn(LAYOUT.gateCheck)) {
      if (!p.hasTag(TAG.prisoner)) continue;
      if (canLeave(p)) escape(p);
      else {
        p.teleport(LAYOUT.gateTurnBack, { dimension: dim, rotation: { x: 0, y: 90 } });
        actionbar(p, `§cThe gate won't open yet. ${progressText(p)}`);
      }
    }
    // No vexes anywhere in the wing.
    for (const v of dim.getEntities({ type: "minecraft:vex", location: centreOf(LAYOUT.wing), maxDistance: 260 })) {
      if (inBox(v.location, LAYOUT.wing)) v.remove();
    }
    tickLeap();
    if (now % 10 === 0) {
      tickSwitchboard(now);
      tickMobYard(now);
      tickCourt(now);
    }
    if (now % 20 === 0) {
      // Soul Fountain heals; mobs that wander out of their area are put back.
      const f = LAYOUT.fountain;
      for (const p of world.getAllPlayers()) {
        if (p.dimension.id !== "minecraft:overworld") continue;
        if (Math.hypot(p.location.x - f.x, p.location.z - f.z) <= f.radius && Math.abs(p.location.y - f.y) < 3) {
          p.addEffect("regeneration", 60, { amplifier: 1, showParticles: false });
          p.addEffect("saturation", 2, { amplifier: 0, showParticles: false });
        }
      }
      for (const m of dim.getEntities({ tags: [TAG.mob] })) {
        const area = m.getTags().find((t) => t.startsWith(AREA_TAG))?.slice(AREA_TAG.length);
        const box = area && LAYOUT[area];
        if (box && !inBox(m.location, box)) m.teleport(centreOf(box));
      }
    }
    if (now % 40 === 0) {
      for (const p of playersIn(LAYOUT.wing)) if (p.hasTag(TAG.prisoner)) actionbar(p, progressText(p));
      // Safety net: a prisoner who got out some other way (creative flight, a
      // teleport, a crash) must not stay in Adventure mode, where no block can
      // be broken or placed. Outside the wing they are simply free.
      for (const p of world.getAllPlayers()) {
        if (!p.hasTag(TAG.prisoner) || inBox(p.location, LAYOUT.wing)) continue;
        if (system.currentTick - (jailedAt.get(p.id) ?? -1e9) < 200) continue;
        releaseMode(p);
        p.removeTag(TAG.prisoner);
        p.sendMessage("§7[Purgatory] §fYou're out of Purgatory, so you can break and place blocks again.");
      }
    }
    if (now % 160 === 0) tickPits(now);
  } catch (e) {
    console.warn(`[purgatory] ${e}`);
  }
}, 5);
