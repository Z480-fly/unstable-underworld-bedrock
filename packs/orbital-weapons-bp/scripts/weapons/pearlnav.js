// ORBITAL PEARL NAVIGATION: the Pearl Cannon as a long-range travel system.
// Opened from the console in the Pearl Cannon's command room, or the remote.
//   - launch to a saved destination (any distance, any dimension)
//   - save the spot you're standing on
//   - launch to typed coordinates
//   - go to a player (aimed where they are when the pearl lands)
//   - bring a player to you (they must accept)
import { Player, system, world } from "@minecraft/server";
import { ActionFormData, MessageFormData, ModalFormData } from "@minecraft/server-ui";
import { at } from "../apocalypse/facility.js";
import { PREFIX } from "../strike.js";
import { launchWeapon, weaponFacilities } from "./control.js";
import { WEAPONS } from "./markers.js";

const STORE = "orbital:pearl_dests";
const MAX_DESTS = 40;
const DIMS = [
  { id: "minecraft:overworld", label: "Overworld" },
  { id: "minecraft:nether", label: "Nether" },
  { id: "minecraft:the_end", label: "The End" },
];
const dimLabel = (id) => DIMS.find((d) => d.id === id)?.label ?? id;

function safe(fn) {
  try {
    return fn();
  } catch {
    return undefined;
  }
}

// -- saved destinations (shared by everyone in the world) ---------------------------

export function getDestinations() {
  try {
    const raw = world.getDynamicProperty(STORE);
    return typeof raw === "string" ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function setDestinations(list) {
  world.setDynamicProperty(STORE, JSON.stringify(list.slice(0, MAX_DESTS)));
}

export function saveDestination(player, name) {
  const l = player.location;
  const d = { name: name.trim().slice(0, 32) || "Unnamed", dim: player.dimension.id, x: Math.floor(l.x), y: Math.floor(l.y), z: Math.floor(l.z), by: player.name };
  const list = getDestinations().filter((x) => x.name.toLowerCase() !== d.name.toLowerCase());
  if (list.length >= MAX_DESTS) return undefined;
  setDestinations([...list, d]);
  return d;
}

export function deleteDestination(name) {
  setDestinations(getDestinations().filter((x) => x.name !== name));
}

// -- launching ------------------------------------------------------------------------

/** The Pearl Cannon to fire: nearest one in the player's dimension, else any. */
export function pearlCannon(player) {
  let best;
  let bestD = Infinity;
  for (const f of weaponFacilities()) {
    if (f.kind !== "pearl") continue;
    const c = at(f, WEAPONS.pearl.markers.core.center);
    const d = (f.dim === player.dimension.id ? 0 : 1e9) + Math.hypot(c.x - player.location.x, c.z - player.location.z);
    if (d < bestD) {
      best = f;
      bestD = d;
    }
  }
  return best;
}

/**
 * Fire the Pearl Cannon. `target` {dim,x,y,z,surface?}; `traveler` is who gets
 * delivered; `follow` re-aims at an entity when the pearl lands.
 * @param {{ traveler?: any, follow?: any }} [opts]
 * @returns {boolean} whether it launched
 */
export function pearlLaunch(player, target, label, opts = {}) {
  const traveler = opts.traveler ?? player;
  const follow = opts.follow;
  const f = pearlCannon(player);
  if (!f) {
    player.sendMessage(PREFIX + "§cNo ORBITAL PEARL CANNON is placed. Place one with the ORBITAL REMOTE first.");
    return false;
  }
  const r = launchWeapon(player, f, target, true, { traveler, follow });
  if (Array.isArray(r)) {
    player.sendMessage(PREFIX + "§cCAN'T LAUNCH YET:\n§e- " + r.join("\n§e- "));
    return false;
  }
  const who = traveler === player ? "You" : traveler.name;
  const msg = `§aPEARL LAUNCH:§r ${who} → §e${label}§r §7(about 16 s, keep still and enjoy the show)`;
  player.sendMessage(PREFIX + msg);
  if (traveler !== player) safe(() => traveler.sendMessage(PREFIX + msg));
  return true;
}

// -- the menu -------------------------------------------------------------------------

export async function openNav(player) {
  const f = pearlCannon(player);
  const dests = getDestinations();
  const form = new ActionFormData()
    .title("ORBITAL PEARL NAVIGATION")
    .body(
      (f ? "§aPearl Cannon online.§r" : "§cNo Pearl Cannon placed yet: place one with the ORBITAL REMOTE.§r") +
        "\nPick where to go. The cannon fires a real ender pearl at the destination and it teleports you there."
    );
  const actions = [];
  const add = (text, fn) => {
    form.button(text);
    actions.push(fn);
  };
  add(`Launch to a saved spot\n§8${dests.length} saved`, () => destinationMenu(player));
  add("Save this spot\n§8name where you're standing", () => saveMenu(player));
  add("Launch to coordinates\n§8type X Y Z", () => coordsMenu(player));
  add("Go to a player", () => playerMenu(player, "go"));
  add("Bring a player to me\n§8they must accept", () => playerMenu(player, "bring"));
  if (dests.length) add("§cDelete a saved spot", () => deleteMenu(player));
  const r = await form.show(player);
  if (r.canceled || r.selection === undefined) return;
  await actions[r.selection]();
}

function describe(d, player) {
  const here = d.dim === player.dimension.id ? ` · ${Math.round(Math.hypot(d.x - player.location.x, d.z - player.location.z))} blocks` : "";
  return `${d.name}\n§8${dimLabel(d.dim)} ${d.x} ${d.y} ${d.z}${here}`;
}

async function destinationMenu(player) {
  const dests = getDestinations();
  if (!dests.length) {
    player.sendMessage(PREFIX + "§eNo saved spots yet. Stand somewhere and use §aSave this spot§e.");
    return;
  }
  const form = new ActionFormData().title("Launch to a saved spot").body("Where to?");
  for (const d of dests) form.button(describe(d, player));
  const r = await form.show(player);
  if (r.canceled || r.selection === undefined) return;
  const d = dests[r.selection];
  pearlLaunch(player, { dim: d.dim, x: d.x, y: d.y, z: d.z }, d.name);
}

async function saveMenu(player) {
  const n = getDestinations().length + 1;
  const r = await new ModalFormData()
    .title("Save this spot")
    .textField("Name", "e.g. Bunker, Hidden Valley", { defaultValue: `Spot ${n}` })
    .submitButton("Save")
    .show(player);
  if (r.canceled || !r.formValues) return;
  const d = saveDestination(player, String(r.formValues[0] ?? ""));
  if (!d) {
    player.sendMessage(PREFIX + `§cYou can save up to ${MAX_DESTS} spots. Delete one first.`);
    return;
  }
  player.sendMessage(PREFIX + `§aSaved §e${d.name}§a: ${dimLabel(d.dim)} ${d.x} ${d.y} ${d.z}.`);
}

/** Parse a typed coordinate; "~" or blank means "the player's own" (or `fallback`). */
export function parseCoord(text, own, fallback) {
  const s = String(text ?? "").trim();
  if (s === "" || s === "~") return fallback ?? Math.floor(own);
  if (s.startsWith("~")) {
    const off = Number(s.slice(1));
    return Number.isFinite(off) ? Math.floor(own + off) : undefined;
  }
  const v = Number(s);
  return Number.isFinite(v) ? Math.floor(v) : undefined;
}

/**
 * Ask for X, Y, Z and a dimension. Empty Y means "on the ground".
 * @returns {Promise<{dim:string,x:number,y:number,z:number,surface?:boolean,label:string}|undefined>}
 */
export async function askCoords(player, title = "Coordinates", submit = "Go") {
  const here = DIMS.findIndex((d) => d.id === player.dimension.id);
  const r = await new ModalFormData()
    .title(title)
    .textField("X", "e.g. 1200 or ~500", { defaultValue: "" })
    .textField("Y (leave empty for the ground)", "empty = ground", { defaultValue: "" })
    .textField("Z", "e.g. -340 or ~-200", { defaultValue: "" })
    .dropdown("Dimension", DIMS.map((d) => d.label), { defaultValueIndex: Math.max(0, here) })
    .submitButton(submit)
    .show(player);
  if (r.canceled || !r.formValues) return undefined;
  const [tx, ty, tz, di] = r.formValues;
  const l = player.location;
  const x = parseCoord(tx, l.x);
  const z = parseCoord(tz, l.z);
  const surface = String(ty ?? "").trim() === "";
  const y = surface ? 64 : parseCoord(ty, l.y);
  if (x === undefined || y === undefined || z === undefined) {
    player.sendMessage(PREFIX + "§cThose aren't numbers. Use whole numbers like 1200, or ~ for where you are.");
    return undefined;
  }
  const dim = DIMS[Number(di) || 0]?.id ?? player.dimension.id;
  return { dim, x, y, z, ...(surface ? { surface: true } : {}), label: `${dimLabel(dim)} ${x} ${surface ? "ground" : y} ${z}` };
}

/** Pick another online player (undefined if cancelled or nobody's on). */
export async function askPlayer(player, title, body = "", includeSelf = false) {
  const others = world.getAllPlayers().filter((p) => includeSelf || p.id !== player.id);
  if (!others.length) {
    player.sendMessage(PREFIX + "§eNobody else is online.");
    return undefined;
  }
  const form = new ActionFormData().title(title).body(body);
  for (const p of others) form.button(`${p.name}\n§8${dimLabel(p.dimension.id)}`);
  const r = await form.show(player);
  if (r.canceled || r.selection === undefined) return undefined;
  const other = others[r.selection];
  return other.isValid ? other : undefined;
}

async function coordsMenu(player) {
  const t = await askCoords(player, "Launch to coordinates", "Launch");
  if (!t) return;
  const { label, ...target } = t;
  pearlLaunch(player, target, label);
}

async function playerMenu(player, mode) {
  const other = await askPlayer(
    player,
    mode === "go" ? "Go to a player" : "Bring a player to me",
    mode === "go" ? "The pearl lands wherever they are when it arrives." : "They'll be asked first."
  );
  if (!other) return;
  if (mode === "go") {
    const l = other.location;
    pearlLaunch(player, { dim: other.dimension.id, x: Math.floor(l.x), y: Math.floor(l.y), z: Math.floor(l.z) }, other.name, { follow: other });
    return;
  }
  player.sendMessage(PREFIX + `Asking §e${other.name}§r...`);
  const ok = await new MessageFormData()
    .title("Orbital pearl request")
    .body(`§e${player.name}§r wants to pull you to them with the ORBITAL PEARL CANNON.\n\nA pearl falls on them and you're teleported there in about 16 seconds.`)
    .button1("§cNo thanks")
    .button2("§aTake me there")
    .show(other);
  if (ok.canceled || ok.selection !== 1) {
    player.sendMessage(PREFIX + `§e${other.name} said no${ok.canceled ? " (or was busy)" : ""}.`);
    return;
  }
  const l = player.location;
  pearlLaunch(player, { dim: player.dimension.id, x: Math.floor(l.x), y: Math.floor(l.y), z: Math.floor(l.z) }, player.name, {
    traveler: other,
    follow: player,
  });
}

async function deleteMenu(player) {
  const dests = getDestinations();
  const form = new ActionFormData().title("Delete a saved spot").body("Pick one to delete.");
  for (const d of dests) form.button(describe(d, player));
  const r = await form.show(player);
  if (r.canceled || r.selection === undefined) return;
  const d = dests[r.selection];
  deleteDestination(d.name);
  player.sendMessage(PREFIX + `Deleted §e${d.name}§r.`);
}

// -- the console button in the Pearl Cannon's command room ------------------------------

/** Handle a button press; true if it was a navigation console's button. */
export function onNavButton(block, source) {
  const nav = WEAPONS.pearl?.markers.navButton;
  if (!nav) return false;
  for (const f of weaponFacilities()) {
    if (f.kind !== "pearl" || f.dim !== block.dimension.id) continue;
    const p = at(f, nav);
    if (p.x === block.location.x && p.y === block.location.y && p.z === block.location.z) {
      if (source instanceof Player) system.run(() => openNav(source).catch(() => {}));
      return true;
    }
  }
  return false;
}
