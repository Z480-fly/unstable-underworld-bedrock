// PROJECT APOCALYPSE controls: the detonator rod, the command center's
// buttons and levers, arming checks, the defense grid and self-destruct.
import { EquipmentSlot, ItemStack, Player, system, world } from "@minecraft/server";
import { lockTarget, PREFIX, protectedReason } from "../strike.js";
import { MARKERS, at, dimOf, findFacility } from "./facility.js";
import { Director, abort, isBusy } from "./sequence.js";
import { defenseSweep, shake, warnPlayers } from "./strike.js";
import { isWeaponKind, latestAuthorizedWeapon, launchWeapon, weaponFacilities } from "../weapons/control.js";
import { WEAPON_DEFS } from "../weapons/defs.js";
import { FACILITY } from "./markers.js";
import { getCannons } from "../store.js";
import { fireStrike, strikeLabel } from "../strikes.js";

export const DETONATOR_NAME = "§r§c§lAPOCALYPSE DETONATOR";
const AUTH_WINDOW_TICKS = 20 * 120;
const MIN_TARGET_DISTANCE = 96;
const COOLDOWN_TICKS = 20 * 30;

/** facility id -> tick authorization expires */
const authorized = new Map();
/** facility id -> tick cooldown ends */
const cooldown = new Map();
/** player id -> designated target */
const designations = new Map();
/** fishing hook entity id -> { owner player id, spawn tick } */
const hooks = new Map();

function safe(fn) {
  try {
    return fn();
  } catch {
    return undefined;
  }
}

export function isDetonator(item) {
  return item?.typeId === "minecraft:fishing_rod" && (item.nameTag ?? "").includes("APOCALYPSE DETONATOR");
}

export function makeDetonator() {
  const rod = new ItemStack("minecraft:fishing_rod", 1);
  rod.nameTag = DETONATOR_NAME;
  rod.setLore(["§7Cast: designate target", "§7Reel in: FIRE", "§8Property of Project Apocalypse"]);
  return rod;
}

// -- reading the facility's real redstone -------------------------------------------

function blockAt(facility, local) {
  return safe(() => dimOf(facility).getBlock(at(facility, local)));
}

/** The ARMED lamp is lit only when both launch keys are on (a real AND gate). */
export function isArmed(facility) {
  return blockAt(facility, MARKERS.armedLamp)?.typeId === "minecraft:lit_redstone_lamp";
}

function leverOn(facility, local) {
  return safe(() => blockAt(facility, local)?.permutation.getState("open_bit")) === true;
}

/** First mode lever that's on (the lamp under it is lit by real redstone). */
export function selectedMode(facility) {
  for (const m of MARKERS.modeLevers) if (leverOn(facility, m)) return m.mode;
  return undefined;
}

export function isAuthorized(facility) {
  return (authorized.get(facility.id) ?? -1) > system.currentTick;
}

/** Everything that must be true before a launch, as a list of problems. `quick`: no keys or AUTHORIZE needed. */
export function launchProblems(facility, target, mode, quick = false) {
  const out = [];
  if (!quick && !isArmed(facility)) out.push("turn BOTH launch keys (ARMED lamp off)");
  if (!quick && !isAuthorized(facility)) out.push("press AUTHORIZE in the command center");
  if (!mode) out.push("select a MODE lever");
  else if (mode === "defense") out.push("DEFENSE GRID is automatic: pick a strike mode to fire");
  if (!target) out.push("cast the detonator at a target first");
  else if (protectedReason(target)) out.push(protectedReason(target));
  if (isBusy(facility)) out.push("a launch is already in progress");
  const cd = (cooldown.get(facility.id) ?? 0) - system.currentTick;
  if (cd > 0) out.push(`cannon cooling down (${Math.ceil(cd / 20)}s)`);
  if (target) {
    const c = at(facility, MARKERS.core.center);
    if (target.dim === facility.dim && Math.hypot(target.x - c.x, target.z - c.z) < MIN_TARGET_DISTANCE) {
      out.push(`target is danger close to the facility (min ${MIN_TARGET_DISTANCE} blocks)`);
    }
  }
  return out;
}

/** Try to launch. Returns the Director, or a list of problems. */
export function tryLaunch(player, facility, quick = false, quickMode = undefined) {
  const target = designations.get(player.id);
  if (!quick && leverOn(facility, MARKERS.selfDestructLever)) return selfDestruct(player, facility);
  let mode = selectedMode(facility);
  if (quick && (quickMode || !mode || mode === "defense")) mode = quickMode ?? "apocalypse";
  const problems = launchProblems(facility, target, mode, quick);
  if (problems.length) return problems;
  authorized.delete(facility.id);
  cooldown.set(facility.id, system.currentTick + 600 + COOLDOWN_TICKS);
  lockTarget(world.getDimension(target.dim), target);   // keep the target's chunks loaded
  return new Director(facility, target, mode, player).start();
}

/** Launch Project Apocalypse straight at `target` (the Farlands target computer): no keys or AUTHORIZE. */
export function tryLaunchAt(player, facility, target, mode = "apocalypse") {
  designations.set(player.id, target);
  return tryLaunch(player, facility, true, mode);
}

// -- the detonator rod ----------------------------------------------------------------

/** Cast: designate the block you're looking at. */
function designate(player) {
  const hit = safe(() => player.getBlockFromViewDirection({ maxDistance: 512 }));
  if (!hit) {
    player.sendMessage(PREFIX + "§cNo target in sight (512 blocks).");
    return;
  }
  const t = { dim: player.dimension.id, x: hit.block.location.x, y: hit.block.location.y, z: hit.block.location.z };
  designations.set(player.id, t);
  const f = pickFacility(player);
  const s = chosen.get(player.id)?.strike;
  player.onScreenDisplay.setActionBar(
    s ? `§c⌖ TARGET §f${t.x} ${t.y} ${t.z} §7— reel in to fire §e${strikeLabel(s, chosen.get(player.id)?.opts)}`
      : f ? `§c⌖ TARGET §f${t.x} ${t.y} ${t.z} §7— reel in to fire §e${facilityLabel(f, chosen.get(player.id)?.mode)}`
      : `§c⌖ TARGET §f${t.x} ${t.y} ${t.z} §7— §cno weapon placed yet (use the ORBITAL REMOTE)`
  );
  safe(() => player.playSound("note.pling", { pitch: 2 }));
  for (let y = 0; y < 40; y += 2) safe(() => player.dimension.spawnParticle("minecraft:redstone_wire_dust_particle", { x: t.x + 0.5, y: t.y + 1 + y, z: t.z + 0.5 }));
}

/** When the most recent still-valid Apocalypse authorization started (-1 if none). */
function latestApocalypseAuth() {
  let best = -1;
  for (const [, until] of authorized) if (until > system.currentTick) best = Math.max(best, until - AUTH_WINDOW_TICKS);
  return best;
}

// -- which weapon the detonator fires ------------------------------------------------

/** player id -> { id: facility id, mode?: Apocalypse mode } or { strike, opts } chosen on the remote */
const chosen = new Map();

/** Every placed facility the detonator can fire (Project Apocalypse and the themed weapons). */
export function firingFacilities() {
  return getCannons().filter((c) => c.box && (c.kind === "apocalypse" || isWeaponKind(c.kind)));
}

export function facilityLabel(f, mode) {
  if (f.kind === "apocalypse") {
    const m = FACILITY.modes.find((x) => x.id === mode);
    return `PROJECT APOCALYPSE${m ? `: ${m.label}` : ""}`;
  }
  return WEAPON_DEFS[f.kind]?.label ?? f.kind;
}

/** Strike modes of Project Apocalypse (the defense grid isn't fired at a target). */
export function strikeModes() {
  return FACILITY.modes.filter((m) => m.id !== "defense");
}

export function chooseWeapon(player, facilityId, mode) {
  chosen.set(player.id, { id: facilityId, mode });
}

/** Make the detonator fire an orbital strike (CREEPER RAIN, ARROW STORM, BLACK HOLE). */
export function chooseStrike(player, strike, opts = {}) {
  chosen.set(player.id, { strike, opts });
}

export function chosenFor(player) {
  return chosen.get(player.id);
}

/** The facility this player's detonator fires: their choice, else the nearest one. */
export function pickFacility(player) {
  const all = firingFacilities();
  const pick = chosen.get(player.id);
  const mine = pick && all.find((f) => f.id === pick.id);
  if (mine) return mine;
  let best;
  let bestD = Infinity;
  for (const f of all) {
    const cx = (f.box.min.x + f.box.max.x) / 2;
    const cz = (f.box.min.z + f.box.max.z) / 2;
    const d = (f.dim === player.dimension.id ? 0 : 1e9) + Math.hypot(cx - player.location.x, cz - player.location.z);
    if (d < bestD) {
      best = f;
      bestD = d;
    }
  }
  return best;
}

function refused(player, r) {
  player.sendMessage(PREFIX + "§cCAN'T FIRE YET:\n§e- " + r.join("\n§e- "));
  safe(() => player.playSound("note.bass", { pitch: 0.5 }));
}

/**
 * Reel in: FIRE. If someone used the command room's keys and AUTHORIZE, that
 * facility fires (the old way still works). Otherwise the detonator just
 * fires the weapon picked on the remote, or the nearest one: no keys, no buttons.
 */
function reel(player) {
  const target = designations.get(player.id);
  const w = latestAuthorizedWeapon();
  const apocAuth = latestApocalypseAuth();
  if (w && w.at > apocAuth) {
    const r = launchWeapon(player, w.facility, target);
    if (Array.isArray(r)) refused(player, r);
    return;
  }
  if (apocAuth >= 0) {
    const facility = findFacility(player.dimension, player.location) ?? anyFacility();
    if (facility && isAuthorized(facility)) {
      const r = tryLaunch(player, facility);
      if (Array.isArray(r)) refused(player, r);
      return;
    }
  }
  const pick = chosen.get(player.id);
  if (pick?.strike) {
    const r = fireStrike(player, pick.strike, target, pick.opts);
    if (r.length) refused(player, r);
    return;
  }
  const f = pickFacility(player);
  if (!f) {
    player.sendMessage(PREFIX + "§cNo weapon is placed yet. Use the ORBITAL REMOTE to place one, then cast and reel again.");
    return;
  }
  const mode = chosen.get(player.id)?.id === f.id ? chosen.get(player.id)?.mode : undefined;
  const r = f.kind === "apocalypse" ? tryLaunch(player, f, true, mode) : launchWeapon(player, f, target, true);
  if (Array.isArray(r)) refused(player, r);
  else player.sendMessage(PREFIX + `§aFIRING ${facilityLabel(f, f.kind === "apocalypse" ? mode ?? "apocalypse" : undefined)}§r §7at ${target.x} ${target.y} ${target.z}`);
}

function anyFacility() {
  for (const d of ["minecraft:overworld", "minecraft:nether", "minecraft:the_end"]) {
    const f = findFacility(world.getDimension(d), { x: 0, y: 0, z: 0 });
    if (f) return f;
  }
  return undefined;
}

/** Whether `player` currently has a fishing hook out. */
function hasHook(player) {
  for (const [hookId, { owner }] of hooks) {
    if (owner !== player.id) continue;
    const e = safe(() => world.getEntity(hookId));
    if (e?.isValid) return true;
    hooks.delete(hookId);
  }
  return false;
}

export function onItemUse(player, item) {
  if (!isDetonator(item)) return;
  if (hasHook(player)) {
    for (const [k, v] of hooks) if (v.owner === player.id) hooks.delete(k);
    reel(player);
  } else {
    designate(player);
  }
}

export function onHookSpawn(hook) {
  const owner = safe(() => hook.getComponent("minecraft:projectile")?.owner);
  let player = owner instanceof Player ? owner : undefined;
  if (!player) {
    // Fall back to the nearest player: a hook spawns at its caster.
    player = safe(() => hook.dimension.getPlayers({ location: hook.location, maxDistance: 4, closest: 1 }))?.[0];
  }
  if (player) hooks.set(hook.id, { owner: player.id, at: system.currentTick });
}

/**
 * Fallback reel detection: if the game doesn't report an item use when the
 * rod is reeled in, the detonator's hook disappearing (while its owner still
 * holds the detonator, within 5 minutes of the cast) counts as the reel.
 * A hook already handled by onItemUse is no longer tracked, so this never
 * double-fires.
 */
export function onHookRemoved(hookId) {
  const h = hooks.get(hookId);
  if (!h) return;
  hooks.delete(hookId);
  if (system.currentTick - h.at > 20 * 300) return;
  const player = safe(() => world.getEntity(h.owner));
  if (!(player instanceof Player) || !player.isValid) return;
  const held = safe(() => player.getComponent("minecraft:equippable")?.getEquipment(EquipmentSlot.Mainhand));
  if (isDetonator(held)) reel(player);
}

// -- buttons --------------------------------------------------------------------------------

function samePos(a, b) {
  return a.x === b.x && a.y === b.y && a.z === b.z;
}

export function onButton(block, source) {
  const c = findFacility(block.dimension, block.location);
  if (!c) return;
  if (samePos(block.location, at(c, MARKERS.authorizeButton))) {
    authorized.set(c.id, system.currentTick + AUTH_WINDOW_TICKS);
    if (source instanceof Player) source.onScreenDisplay.setActionBar("§aLAUNCH AUTHORIZED §7(2 minutes). Reel in the detonator to fire.");
    safe(() => block.dimension.playSound("random.levelup", block.location));
  } else if (samePos(block.location, at(c, MARKERS.abortButton))) {
    const ok = abort(c, "EMERGENCY ABORT");
    authorized.delete(c.id);
    if (source instanceof Player) source.onScreenDisplay.setActionBar(ok ? "§eABORTED." : "§7Nothing to abort (or already fired).");
  }
}

// -- self-destruct ----------------------------------------------------------------------

function selfDestruct(player, facility) {
  const problems = [];
  if (!isArmed(facility)) problems.push("SELF-DESTRUCT needs both launch keys");
  if (!isAuthorized(facility)) problems.push("SELF-DESTRUCT needs AUTHORIZE");
  if (isBusy(facility)) problems.push("a sequence is already running");
  if (problems.length) return problems;
  authorized.delete(facility.id);
  const dim = dimOf(facility);
  const c = at(facility, MARKERS.core.center);
  let s = 15;
  world.sendMessage(`${PREFIX}§4§lSELF-DESTRUCT ENGAGED. §cFacility destruction in ${s} seconds. Evacuate.`);
  const run = system.runInterval(() => {
    warnPlayers(dim, c, 200, `§4§lSELF-DESTRUCT ${s}`, "§cevacuate the facility");
    safe(() => dim.playSound("note.bass", c, { volume: 10, pitch: 0.5 }));
    if (!leverOn(facility, MARKERS.selfDestructLever)) {
      system.clearRun(run);
      world.sendMessage(`${PREFIX}§aSelf-destruct disarmed.`);
      return;
    }
    if (--s <= 0) {
      system.clearRun(run);
      detonate(facility);
    }
  }, 20);
  return { selfDestruct: true };
}

function detonate(facility) {
  const dim = dimOf(facility);
  const { min, max } = facility.box;
  let n = 0;
  const blasts = system.runInterval(() => {
    for (let k = 0; k < 3; k++) {
      const p = {
        x: min.x + 20 + Math.random() * (max.x - min.x - 40),
        y: min.y + 4 + Math.random() * 70,
        z: min.z + 20 + Math.random() * (max.z - min.z - 40),
      };
      safe(() => dim.createExplosion(p, 9, { breaksBlocks: true, causesFire: true }));
    }
    shake(dim, at(facility, MARKERS.core.center), 250, 2, 1);
    if (++n >= 20) {
      system.clearRun(blasts);
      world.sendMessage(`${PREFIX}§4Project Apocalypse has been destroyed.`);
    }
  }, 4);
}

// -- defense grid ------------------------------------------------------------------------

/** Run the turrets of every armed facility whose DEFENSE GRID lever is on. */
export function runDefense(facilities) {
  let engaged = 0;
  for (const f of facilities) {
    const lever = MARKERS.modeLevers.find((m) => m.mode === "defense");
    if (!lever || !leverOn(f, lever) || !isArmed(f)) continue;
    const dim = dimOf(f);
    const hubs = MARKERS.radars.map((r) => at(f, r.hub));
    engaged += defenseSweep(dim, at(f, MARKERS.core.center), hubs);
  }
  return engaged;
}

// -- commands -------------------------------------------------------------------------------

export function giveDetonator(player) {
  const inv = player.getComponent("minecraft:inventory")?.container;
  const left = inv ? inv.addItem(makeDetonator()) : makeDetonator();
  if (left) player.dimension.spawnItem(left, player.location);
  player.sendMessage(PREFIX + "§cAPOCALYPSE DETONATOR§r issued. §7Cast to designate, reel in to fire the facility you last AUTHORIZED.");
}

// -- idle ambience ---------------------------------------------------------------------

/** Steam from the cooling towers and sparks off the capacitors, while anyone is near. */
export function ambience(facilities, n) {
  for (const f of facilities) {
    const dim = dimOf(f);
    const c = at(f, MARKERS.core.center);
    if (!safe(() => dim.getPlayers({ location: c, maxDistance: 200 }))?.length) continue;
    for (const v of MARKERS.steamVents ?? []) {
      const p = at(f, v);
      for (let k = 0; k < 4; k++) {
        safe(() => dim.spawnParticle("minecraft:campfire_tall_smoke_particle", { x: p.x + (Math.random() - 0.5) * 8, y: p.y, z: p.z + (Math.random() - 0.5) * 8 }));
      }
    }
    const caps = MARKERS.capacitorTops ?? [];
    if (caps.length) {
      const p = at(f, caps[n % caps.length]);
      safe(() => dim.spawnParticle("minecraft:electric_spark_particle", p));
    }
  }
}
