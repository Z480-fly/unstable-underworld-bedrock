// The ORBITAL REMOTE: a named carrot-on-a-stick that opens a menu to place
// and remove every machine in the pack (works on touch, controller and PC).
import { CommandPermissionLevel, GameMode, ItemStack } from "@minecraft/server";
import { ActionFormData, MessageFormData, ModalFormData } from "@minecraft/server-ui";
import { MACHINES, buildsNear, labelOf, machine, placeMachine, removeBuild } from "./actions.js";
import { chooseStrike, chooseWeapon, chosenFor, facilityLabel, firingFacilities, giveDetonator, pickFacility, strikeModes } from "./apocalypse/control.js";
import { isWeaponKind, stockSpecimens } from "./weapons/control.js";
import { PREFIX } from "./strike.js";
import { planBuild, roofCover, showOutline } from "./builds/place.js";
import { askCoords, askPlayer, openNav } from "./weapons/pearlnav.js";
import { fortressMenu } from "./fortress.js";
import { CREEPER_COUNTS, STRIKES, blackHoleBackups, fireStrike, repairBlackHole, strikeLabel } from "./strikes.js";

export const REMOTE_NAME = "§r§b§lORBITAL REMOTE";

/** The remote item (in the creative inventory under Equipment), or an old named carrot-on-a-stick remote. */
export function isRemote(item) {
  if (item?.typeId === "orbital:remote") return true;
  return item?.typeId === "minecraft:carrot_on_a_stick" && (item.nameTag ?? "").includes("ORBITAL REMOTE");
}

export function makeRemote() {
  const item = new ItemStack("orbital:remote", 1);
  item.setLore(["§7Use: open the build menu", "§7Place or remove any machine"]);
  return item;
}

export function giveRemote(player) {
  const inv = player.getComponent("minecraft:inventory")?.container;
  const left = inv ? inv.addItem(makeRemote()) : makeRemote();
  if (left) player.dimension.spawnItem(left, player.location);
  player.sendMessage(PREFIX + "§bORBITAL REMOTE§r issued. §7Use it to place or remove machines.");
}

/** Only operators or creative-mode players may use the remote (it rewrites huge areas of the world). */
function allowed(player) {
  try {
    if (player.getGameMode() === GameMode.Creative) return true;
  } catch {
    // fall through to the operator check
  }
  try {
    return player.commandPermissionLevel >= CommandPermissionLevel.GameDirectors;
  } catch {
    return false;
  }
}

/** Main menu. Returns a promise so tests can wait for the whole flow. */
export async function openRemote(player) {
  if (!allowed(player)) {
    player.sendMessage(PREFIX + "§cOnly operators or creative-mode players can use the ORBITAL REMOTE.");
    return;
  }
  const near = buildsNear(player);
  const form = new ActionFormData()
    .title("ORBITAL REMOTE")
    .body(near.length ? `Nearest build: ${labelOf(near[0].build)} (${near[0].distance} blocks)` : "No builds nearby.");
  const actions = [];
  for (const m of MACHINES) {
    form.button(`Place: ${m.label}\n§8${m.area}`);
    actions.push(() => confirmPlace(player, m.id));
  }
  form.button("§6WAR FORTRESS\n§8a real redstone flying fortress");
  actions.push(() => fortressMenu(player));
  form.button("§4Orbital strikes\n§8creeper rain, arrow storm, black hole");
  actions.push(() => strikeMenu(player));
  const firing = pickFacility(player);
  const pickedStrike = chosenFor(player)?.strike;
  form.button(`§2Detonator fires: ${pickedStrike ? strikeLabel(pickedStrike, chosenFor(player)?.opts) : firing ? facilityLabel(firing, chosenFor(player)?.id === firing.id ? chosenFor(player)?.mode ?? "apocalypse" : firing.kind === "apocalypse" ? "apocalypse" : undefined) : "nothing yet"}\n§8tap to change`);
  actions.push(() => chooseMenu(player));
  form.button("§aPearl navigation\n§8travel anywhere with the Pearl Cannon");
  actions.push(() => openNav(player));
  form.button("§cRemove a build...");
  actions.push(() => removeMenu(player));
  form.button("Get APOCALYPSE DETONATOR");
  actions.push(() => giveDetonator(player));
  form.button("Restock specimens\n§8nearest weapon facility");
  actions.push(() => {
    const w = near.find((n) => isWeaponKind(n.build.kind));
    if (!w) return player.sendMessage(PREFIX + "§cNo weapon facility nearby.");
    const n = stockSpecimens(w.build);
    player.sendMessage(PREFIX + `${labelOf(w.build)}: ${n ? `${n} specimens restocked.` : "all cells already occupied."}`);
  });
  const r = await form.show(player);
  if (r.canceled || r.selection === undefined) return;
  await actions[r.selection]();
}

async function confirmPlace(player, id) {
  const m = machine(id);
  if (m.preview) return previewPlace(player, m);
  const r = await new MessageFormData()
    .title(`Place ${m.label}?`)
    .body(
      `This builds in front of you, facing where you look, and REPLACES everything in its area:\n\n§e${m.area}§r\n\n` +
        (m.big ? "§cThis is huge. Back up your world first (Edit World > Copy World).§r\n\n" : "") +
        "Face the direction you want it, then confirm."
    )
    .button1("§cCancel")
    .button2("§aPlace it")
    .show(player);
  if (r.canceled || r.selection !== 1) return;
  placeMachine(player, id);
}

/** Show the outline of where it would go, warn about the surface, then ask. */
async function previewPlace(player, m) {
  const plan = planBuild(player, m.id);
  const stop = showOutline(player.dimension, plan.box, 60);
  const cover = roofCover(player.dimension, plan.box);
  const roof =
    cover === undefined
      ? ""
      : cover <= 0
        ? `§cWARNING: its sky would break through the surface above you (by ${1 - cover} blocks). Go deeper first.§r\n\n`
        : cover < 4
          ? `§eOnly ${cover} blocks of ground would be left above its sky.§r\n\n`
          : `§7${cover} blocks of ground stay above it.§r\n\n`;
  const r = await new MessageFormData()
    .title(`Place ${m.label}?`)
    .body(
      `The §agreen sparkles§r outline exactly what gets replaced: §e${m.area}§r. Everything behind you is untouched.\n\n` +
          roof +
          (m.undo ? "Before it builds, the pack saves a copy of the area. §aRemove a build§r puts it all back.\n\n" : "") +
          "Close this to look around the outline first, then use the remote again."
      )
      .button1("§cCancel")
      .button2("§aPlace it")
      .show(player);
  // On cancel the outline stays up for a minute so they can walk around it.
  if (r.canceled || r.selection !== 1) return;
  stop();
  placeMachine(player, m.id);
}

/** Pick what the detonator fires. Cast and reel then fires it, no keys or buttons. */
async function chooseMenu(player) {
  /** @type {{ strike?: string, f?: any, mode?: string }[]} */
  const options = Object.keys(STRIKES).map((strike) => ({ strike }));
  for (const f of firingFacilities()) {
    if (f.dim !== player.dimension.id) continue;
    if (f.kind === "apocalypse") for (const m of strikeModes()) options.push({ f, mode: m.id });
    else options.push({ f });
  }
  const form = new ActionFormData()
    .title("What should the detonator fire?")
    .body("Pick one. Then cast the detonator at a target and reel in. That's it: no launch keys or buttons.");
  for (const o of options) form.button(o.strike ? `§4${STRIKES[o.strike].label}\n§8orbital strike: ${STRIKES[o.strike].blurb}` : facilityLabel(o.f, o.mode));
  const r = await form.show(player);
  if (r.canceled || r.selection === undefined) return;
  const o = options[r.selection];
  if (o.strike) {
    const opts = o.strike === "creeper" ? await creeperOptions(player) : {};
    if (!opts) return;
    chooseStrike(player, o.strike, opts);
    player.sendMessage(PREFIX + `§aDetonator set to ${strikeLabel(o.strike, opts)}.§r Cast at a target, then reel in to fire.`);
    return;
  }
  chooseWeapon(player, o.f.id, o.mode);
  player.sendMessage(PREFIX + `§aDetonator set to ${facilityLabel(o.f, o.mode)}.§r Cast at a target, then reel in to fire.`);
}

// -- orbital strikes: no facility needed, fired at where you look, coordinates or a player --

/** How many creepers, and charged or not. */
async function creeperOptions(player) {
  const r = await new ModalFormData()
    .title("CREEPER RAIN")
    .dropdown("How many creepers?", CREEPER_COUNTS.map(String), { defaultValueIndex: CREEPER_COUNTS.length - 1 })
    .toggle("Charged creepers (much bigger blasts)", { defaultValue: false })
    .submitButton("Set")
    .show(player);
  if (r.canceled || !r.formValues) return undefined;
  return { count: CREEPER_COUNTS[Number(r.formValues[0]) || 0] ?? 200, charged: !!r.formValues[1] };
}

async function strikeMenu(player) {
  const kinds = Object.keys(STRIKES);
  const form = new ActionFormData()
    .title("ORBITAL STRIKES")
    .body("Pick a strike, then where it lands. No facility needed.\nTip: you can also set one as the detonator's weapon (§2Detonator fires§r).");
  for (const k of kinds) form.button(`§4${STRIKES[k].label}\n§8${STRIKES[k].blurb}`);
  const craters = blackHoleBackups().filter((b) => b.dim === player.dimension.id).length;
  if (craters) form.button(`§aRepair last crater\n§8undo a black hole or a rift (${craters} saved)`);
  const r = await form.show(player);
  if (r.canceled || r.selection === undefined) return;
  if (r.selection === kinds.length) return void repairBlackHole(player);
  const kind = kinds[r.selection];
  const opts = kind === "creeper" ? await creeperOptions(player) : {};
  if (!opts) return;
  const where = await new ActionFormData()
    .title(strikeLabel(kind, opts))
    .body("Where should it land?")
    .button("Where I'm looking\n§8up to 512 blocks")
    .button("Coordinates\n§8type X Y Z")
    .button("On a player")
    .show(player);
  if (where.canceled || where.selection === undefined) return;
  let target;
  if (where.selection === 0) {
    let hit;
    try {
      hit = player.getBlockFromViewDirection({ maxDistance: 512 });
    } catch {
      hit = undefined;
    }
    if (!hit) return player.sendMessage(PREFIX + "§cNothing in sight (512 blocks). Look at the ground and try again.");
    const l = hit.block.location;
    target = { dim: player.dimension.id, x: l.x, y: l.y, z: l.z };
  } else if (where.selection === 1) {
    const t = await askCoords(player, strikeLabel(kind, opts), "FIRE");
    if (!t) return;
    const { label, ...rest } = t;
    void label;
    target = rest;
  } else {
    const other = await askPlayer(player, "Strike on a player", "It lands where they're standing.", true);
    if (!other) return;
    const l = other.location;
    target = { dim: other.dimension.id, x: Math.floor(l.x), y: Math.floor(l.y), z: Math.floor(l.z), surface: true };
  }
  const problems = fireStrike(player, kind, target, opts);
  if (problems.length) player.sendMessage(PREFIX + "§cCAN'T FIRE YET:\n§e- " + problems.join("\n§e- "));
}

async function removeMenu(player) {
  const near = buildsNear(player).filter((n) => n.distance <= 256);
  if (!near.length) {
    player.sendMessage(PREFIX + "§cNo builds within 256 blocks.");
    return;
  }
  const form = new ActionFormData().title("Remove a build").body("Pick one. It's cleared to air.");
  for (const n of near) form.button(`${labelOf(n.build)}\n§8${n.distance} blocks away`);
  const r = await form.show(player);
  if (r.canceled || r.selection === undefined) return;
  const target = near[r.selection];
  const ok = await new MessageFormData()
    .title(`Remove ${labelOf(target.build)}?`)
    .body(`Everything inside its box (${target.distance} blocks away) is replaced with air. This can't be undone.`)
    .button1("§aKeep it")
    .button2("§cRemove")
    .show(player);
  if (ok.canceled || ok.selection !== 1) return;
  removeBuild(player, target.build);
}
