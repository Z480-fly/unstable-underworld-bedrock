// Underworld checkpoints and the Underworld Map.
//
// - Every new player gets the Underworld Map: a locked map of the whole realm
//   with the checkpoints numbered on it. The master copy sits in a sealed chest
//   (the "map vault") whose chunk this script keeps loaded; players get copies.
// - Walking up to a checkpoint shrine marks it found (a player tag) and gives a
//   fresh map to anyone who lost theirs. The map is not kept on death: it goes
//   to the Purgatory locker with everything else (and the Purgatory pack only
//   hands out its prison kit to an empty inventory).
// - Using the map (tap and hold on a phone, right-click on PC) opens the
//   checkpoint list: how far and which way each one is, and travel to any found
//   one. No travelling out of Purgatory: that has to be escaped.
//
// Where everything is comes from checkpoints.js, generated at build time from
// the same plan that builds the shrines (src/world/checkpoints.ts).
import { world, system, ItemStack, BlockPermutation } from "@minecraft/server";
import { ActionFormData } from "@minecraft/server-ui";
import { CHECKPOINTS, MAP_VAULT, MAP_NAME } from "./checkpoints.js";

const FOUND = "uw_cp:"; // + checkpoint id
const GOT_MAP = "uw_map_given";
const PRISONER = "uw_prisoner"; // set by the Purgatory escape pack
const overworld = () => world.getDimension("overworld");

// ---------------------------------------------------------------- the map

let template; // ItemStack copied from the vault chest

function ensureVaultLoaded() {
  if (world.getDynamicProperty("uw_vault_area")) return;
  try {
    const { x, y, z } = MAP_VAULT;
    overworld().runCommand(`tickingarea add ${x} ${y} ${z} ${x} ${y} ${z} uw_map_vault true`);
    world.setDynamicProperty("uw_vault_area", true);
  } catch {}
}

function mapTemplate() {
  if (template) return template;
  try {
    const block = overworld().getBlock(MAP_VAULT);
    const item = block?.getComponent("minecraft:inventory")?.container?.getItem(0);
    if (item && item.typeId === "minecraft:filled_map") template = item.clone();
  } catch {}
  return template;
}

function isOurMap(item) {
  return !!item && item.typeId === "minecraft:filled_map" && item.nameTag === MAP_NAME;
}

function hasMap(player) {
  const inv = player.getComponent("minecraft:inventory")?.container;
  if (!inv) return true;
  for (let i = 0; i < inv.size; i++) if (isOurMap(inv.getItem(i))) return true;
  try {
    if (isOurMap(player.getComponent("minecraft:equippable")?.getEquipment("Offhand"))) return true;
  } catch {}
  return false;
}

function giveMap(player) {
  const t = mapTemplate();
  if (!t) return false;
  const copy = t.clone();
  copy.setLore(["§7Hold it to see where you are.", "§7Use it to open the checkpoint list."]);
  const inv = player.getComponent("minecraft:inventory")?.container;
  if (!inv) return false;
  const left = inv.addItem(copy);
  if (left) player.dimension.spawnItem(left, player.location);
  return true;
}

// ---------------------------------------------------------------- directions

function bearing(from, to) {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const dist = Math.round(Math.hypot(dx, dz));
  if (dist < 6) return { dist, dir: "here" };
  // 0 = north (-z), clockwise.
  const deg = (Math.atan2(dx, -dz) * 180) / Math.PI;
  const names = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"];
  return { dist, dir: names[(Math.round(deg / 45) + 8) % 8] };
}

const found = (player, cp) => cp.id === "spawn" || player.hasTag(FOUND + cp.id);

// ---------------------------------------------------------------- reaching a checkpoint

function reach(player, cp) {
  if (!found(player, cp)) {
    player.addTag(FOUND + cp.id);
    player.onScreenDisplay.setTitle(`§bCheckpoint ${cp.label}`, {
      subtitle: `§f${cp.name}`,
      fadeInDuration: 5,
      stayDuration: 50,
      fadeOutDuration: 15,
    });
    try {
      player.playSound("random.levelup");
    } catch {}
    const n = CHECKPOINTS.filter((c) => found(player, c)).length;
    player.sendMessage(
      `§b[Map] §fCheckpoint ${cp.label} found: §e${cp.name}§f (${n}/${CHECKPOINTS.length}). Use your map to travel back here any time.`,
    );
  }
  if (!player.hasTag(PRISONER) && player.hasTag(GOT_MAP) && !hasMap(player) && giveMap(player)) {
    player.sendMessage("§b[Map] §fLost your map? Here's a new one.");
  }
}

function near(loc, cp) {
  const dy = loc.y - cp.stand.y;
  if (dy < -6 || dy > 8) return false;
  const c = cp.shrine ?? cp.stand;
  return Math.hypot(loc.x - (c.x + (cp.shrine ? 0.5 : 0)), loc.z - (c.z + (cp.shrine ? 0.5 : 0))) <= cp.radius;
}

// Signs are placed by the script the first time someone comes near, because a
// sign's words live in a block entity the game should make itself.
const SIGN_FACING = { "0,1": 0, "-1,0": 4, "0,-1": 8, "1,0": 12 };
function placeSign(cp) {
  const key = "uw_sign:" + cp.id;
  if (!cp.sign || world.getDynamicProperty(key)) return;
  try {
    const block = overworld().getBlock(cp.sign);
    if (!block) return; // not loaded yet
    if (block.typeId !== "minecraft:air" && block.typeId !== "minecraft:standing_sign") {
      world.setDynamicProperty(key, true);
      return;
    }
    const out = `${Math.sign(cp.sign.x - cp.shrine.x)},${Math.sign(cp.sign.z - cp.shrine.z)}`;
    block.setPermutation(
      BlockPermutation.resolve("minecraft:standing_sign", { ground_sign_direction: SIGN_FACING[out] ?? 0 }),
    );
    const sign = block.getComponent("minecraft:sign");
    sign?.setText(`§lCheckpoint ${cp.label}§r\n${cp.name}\n§oUse your map\n§oto travel`);
    sign?.setWaxed(true);
    world.setDynamicProperty(key, true);
  } catch {}
}

// The signpost beside each shrine: which way to go for the Veil Castle and the
// three nearest other landmarks, as arrows for the person reading it (Joshua
// could not find the Veil Castle at all). "^" is straight past the sign, "v"
// is back the way you came, "<" and ">" are your left and right.
const SHORT = (name) => name.replace(/^The /, "").replace(/ \(.*\)$/, "").replace(/ & .*$/, "").replace("Tomb of the Mage", "Mage's Tomb").replace("Abandoned ", "").replace("Warden's ", "").replace("Glass Cathedral", "Cathedral");
function arrow(cp, to) {
  const fx = Math.sign(cp.shrine.x - cp.sign.x); // reader looks from the sign to the shrine
  const fz = Math.sign(cp.shrine.z - cp.sign.z);
  const dx = to.x - cp.sign.x;
  const dz = to.z - cp.sign.z;
  const ahead = dx * fx + dz * fz;
  const right = -dx * fz + dz * fx;
  if (Math.abs(ahead) >= Math.abs(right)) return ahead >= 0 ? "^" : "v";
  return right >= 0 ? ">" : "<";
}
function postLines(cp) {
  const others = CHECKPOINTS.filter((o) => o.shrine && o.id !== cp.id);
  const d = (o) => Math.hypot(o.shrine.x - cp.shrine.x, o.shrine.z - cp.shrine.z);
  const castle = others.find((o) => o.id === "veilCastle");
  const pick = others.filter((o) => o !== castle).sort((a, b) => d(a) - d(b)).slice(0, castle ? 3 : 4);
  if (castle) pick.unshift(castle);
  return pick.map((o) => {
    const a = arrow(cp, o.shrine);
    // Short enough to fit a sign line on a phone screen; the map has distances.
    const label = SHORT(o.name);
    return a === ">" ? `${label} >` : `${a} ${label}`;
  });
}
function placePost(cp) {
  const key = "uw_post:" + cp.id;
  if (!cp.post || world.getDynamicProperty(key)) return;
  try {
    const block = overworld().getBlock(cp.post);
    if (!block) return;
    if (block.typeId !== "minecraft:air" && block.typeId !== "minecraft:standing_sign") {
      world.setDynamicProperty(key, true);
      return;
    }
    const out = `${Math.sign(cp.sign.x - cp.shrine.x)},${Math.sign(cp.sign.z - cp.shrine.z)}`;
    block.setPermutation(
      BlockPermutation.resolve("minecraft:standing_sign", { ground_sign_direction: SIGN_FACING[out] ?? 0 }),
    );
    const sign = block.getComponent("minecraft:sign");
    sign?.setText(postLines(cp).join("\n"));
    sign?.setWaxed(true);
    world.setDynamicProperty(key, true);
  } catch {}
}

// ---------------------------------------------------------------- the checkpoint list

function openList(player) {
  const here = player.location;
  const form = new ActionFormData().title("Underworld Map");
  const n = CHECKPOINTS.filter((c) => found(player, c)).length;
  const jailed = player.hasTag(PRISONER);
  form.body(
    (jailed ? "§cYou can't travel out of Purgatory. Escape first!\n\n" : "") +
      `§fYou've found §e${n}/${CHECKPOINTS.length}§f checkpoints. ` +
      "Tap a §agreen§f one to travel there. Grey ones: walk there first, " +
      "the number matches the map.",
  );
  for (const cp of CHECKPOINTS) {
    const { dist, dir } = bearing(here, cp.stand);
    const where = dir === "here" ? "you're here" : `${dist} blocks ${dir}`;
    form.button(found(player, cp) ? `§2${cp.label}. ${cp.name}\n§8${where}` : `§8${cp.label}. ${cp.name}\n§8not found yet - ${where}`);
  }
  form.show(player).then((res) => {
    if (res.canceled || res.selection === undefined) return;
    travel(player, CHECKPOINTS[res.selection]);
  }).catch(() => {});
}

function travel(player, cp) {
  if (!cp || !player.isValid) return;
  if (player.hasTag(PRISONER)) {
    player.sendMessage("§c[Map] You can't travel out of Purgatory. Win the Soul Keys and beat the Jailer to escape!");
    return;
  }
  if (!found(player, cp)) {
    const { dist, dir } = bearing(player.location, cp.stand);
    player.sendMessage(`§b[Map] §f${cp.name} isn't found yet. Walk there first: it's §e${dist} blocks ${dir}§f, number §e${cp.label}§f on your map.`);
    return;
  }
  player.teleport(cp.stand, { dimension: overworld() });
  try {
    player.playSound("mob.endermen.portal");
  } catch {}
  player.onScreenDisplay.setTitle(`§b${cp.name}`, { subtitle: `§7Checkpoint ${cp.label}`, fadeInDuration: 5, stayDuration: 30, fadeOutDuration: 10 });
}

// The same travel as the list, from a command, for operators and testing:
//   /scriptevent uw:travel 13      (the person running it)
//   /execute as <player> run scriptevent uw:travel 13
system.afterEvents.scriptEventReceive.subscribe((ev) => {
  if (ev.id !== "uw:travel" || ev.sourceEntity?.typeId !== "minecraft:player") return;
  travel(ev.sourceEntity, CHECKPOINTS.find((c) => c.label === ev.message.trim().toUpperCase()));
});

world.afterEvents.itemUse.subscribe((ev) => {
  if (!isOurMap(ev.itemStack)) return;
  const player = ev.source;
  if (player?.typeId !== "minecraft:player") return;
  system.run(() => openList(player));
});

// ---------------------------------------------------------------- the loop

system.runInterval(() => {
  ensureVaultLoaded();
  for (const player of world.getAllPlayers()) {
    try {
      if (player.dimension.id !== "minecraft:overworld") continue;
      if (!player.hasTag(GOT_MAP) && giveMap(player)) {
        player.addTag(GOT_MAP);
        player.sendMessage(
          "§b[Map] §fYou got the §eUnderworld Map§f! Hold it to see where you are. " +
            "Use it to see the checkpoints and travel to ones you've found.",
        );
      }
      const loc = player.location;
      for (const cp of CHECKPOINTS) {
        if (near(loc, cp)) reach(player, cp);
        if (cp.sign && Math.abs(loc.x - cp.sign.x) < 40 && Math.abs(loc.z - cp.sign.z) < 40) {
          placeSign(cp);
          placePost(cp);
        }
      }
    } catch {}
  }
}, 10);
