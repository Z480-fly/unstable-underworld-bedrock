// Underworld survival smoke test. Run by tools/bds-smoke/run.ts on a Bedrock
// Dedicated Server; prints one "[smoke] PASS|FAIL|INFO <name> - <detail>" line per
// check and "[smoke] DONE" at the end. scripts/config.js is written by run.ts.
import { world, system, GameMode, ItemStack, Direction, EnchantmentType } from "@minecraft/server";
import { spawnSimulatedPlayer } from "@minecraft/server-gametest";
import { CONFIG } from "./config.js";
import { CHECKPOINTS, MAP_VAULT, MAP_NAME } from "./checkpoints.js";
import { ancientCity } from "./ancient_city.js";

const sleep = (ticks) => new Promise((r) => system.runTimeout(r, ticks));
const dim = () => world.getDimension("overworld");
let failures = 0;
function report(ok, name, detail = "") {
  if (ok === null) console.warn(`[smoke] INFO ${name} - ${detail}`);
  else {
    if (!ok) failures++;
    console.warn(`[smoke] ${ok ? "PASS" : "FAIL"} ${name} - ${detail}`);
  }
}
const d = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const fmt = (p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)} ${p.z.toFixed(1)}`;
const inBox = (l, b) => l.x >= b.x1 && l.x < b.x2 + 1 && l.y >= b.y1 && l.y < b.y2 + 1 && l.z >= b.z1 && l.z < b.z2 + 1;
const health = (e) => e.getComponent("minecraft:health");
function heal(p) { const h = health(p); h.setCurrentValue(h.effectiveMax); }
// Normal-difficulty Keepers can two-shot a bare player, and a dead sim player fails
// every check after it. Extra hearts keep it alive while hits are still measured.
function toughen(p) {
  if (!p.isValid) return;
  try { if (health(p).currentValue <= 0) p.respawn(); } catch {}
  p.addEffect("health_boost", 20 * 120, { amplifier: 9, showParticles: false });
  heal(p);
}
function clearMobs() {
  for (const e of dim().getEntities({ location: CONFIG.spawn, maxDistance: 40 })) {
    if (e.typeId !== "minecraft:player") try { e.remove(); } catch {}
  }
}
function itemsNear(loc, r = 5) {
  return dim().getEntities({ type: "minecraft:item", location: loc, maxDistance: r })
    .map((e) => { const s = e.getComponent("minecraft:item")?.itemStack; return s ? `${s.typeId.replace("minecraft:", "")}x${s.amount}` : "?"; });
}
function invHas(p, id) {
  const c = p.getComponent("minecraft:inventory").container;
  for (let i = 0; i < c.size; i++) if (c.getItem(i)?.typeId === id) return true;
  return false;
}
function invCounts(p) {
  const c = p.getComponent("minecraft:inventory").container, out = {};
  for (let i = 0; i < c.size; i++) { const it = c.getItem(i); if (it) out[it.typeId] = (out[it.typeId] ?? 0) + it.amount; }
  return out;
}
function gained(before, after) {
  return Object.entries(after).filter(([k, v]) => v > (before[k] ?? 0)).map(([k, v]) => `${k.replace("minecraft:", "")}x${v - (before[k] ?? 0)}`);
}
function hold(p, id) {
  const c = p.getComponent("minecraft:inventory").container;
  c.setItem(0, new ItemStack(id, id.includes("sword") ? 1 : 16));
  p.selectedSlotIndex = 0;
}
function groundBelow(x, z, fromY) {
  for (let y = fromY; y > fromY - 12; y--) {
    const b = dim().getBlock({ x, y, z });
    if (b && !b.isAir && !b.isLiquid) return y;
  }
  return undefined;
}
async function guard(name, fn) {
  if (CONFIG.only && !CONFIG.only.some((o) => name.includes(o))) return;
  try { await fn(); } catch (e) { report(false, name, `threw ${e}`); }
}

// --- the checks ---------------------------------------------------------------

async function rules() {
  const g = world.gameRules;
  report(g.doMobLoot === true, "rule doMobLoot", String(g.doMobLoot));
  report(g.doTileDrops === true, "rule doTileDrops", String(g.doTileDrops));
  report(g.keepInventory === false, "rule keepInventory off", String(g.keepInventory));
  report(g.doMobSpawning === true, "rule doMobSpawning", String(g.doMobSpawning));
  report(String(world.getDifficulty()).toLowerCase() === "normal", "difficulty is Normal", String(world.getDifficulty()));
}

async function join(p) {
  await sleep(60);
  report(p.getGameMode() === GameMode.Survival, "joins in Survival", String(p.getGameMode()));
  report(d(p.location, CONFIG.spawn) < 6, "joins at the meadow spawn", fmt(p.location));
  report(!p.hasTag("uw_prisoner"), "first join is not Purgatory", p.getTags().join(","));
  report(invHas(p, "minecraft:stone_sword"), "starter kit given", "stone sword in inventory");
  report(hasMap(p), "Underworld Map given on join", "filled_map named Underworld Map");
}

function invHasNamed(p, type, name) {
  const c = p.getComponent("minecraft:inventory").container;
  for (let i = 0; i < c.size; i++) { const it = c.getItem(i); if (it?.typeId === type && (it.nameTag ?? "").includes(name)) return true; }
  return false;
}

function hasMap(p) {
  const c = p.getComponent("minecraft:inventory").container;
  for (let i = 0; i < c.size; i++) { const it = c.getItem(i); if (it?.typeId === "minecraft:filled_map" && it.nameTag === MAP_NAME) return true; }
  return false;
}

async function checkpoints(p) {
  const br = CHECKPOINTS.find((c) => c.id === "breach");
  const st = br.stand;
  dim().runCommand(`tickingarea add ${Math.floor(st.x) - 8} 0 ${Math.floor(st.z) - 8} ${Math.floor(st.x) + 8} 0 ${Math.floor(st.z) + 8} smoke_cp true`);
  dim().runCommand(`tickingarea add circle ${MAP_VAULT.x} ${MAP_VAULT.y} ${MAP_VAULT.z} 1 smoke_vault true`);
  await sleep(100);
  p.teleport({ x: st.x + 3, y: st.y + 1, z: st.z });
  await sleep(15);
  p.teleport(st);
  await sleep(30);
  report(p.hasTag("uw_cp:breach"), "checkpoint found by walking up", p.getTags().join(","));
  const sign = dim().getBlock(br.sign);
  const text = sign?.getComponent("minecraft:sign")?.getText() ?? "";
  report(text.includes("The Breach"), "checkpoint sign written", `${sign?.typeId}: ${text.replace(/\n/g, " / ")}`);
  const post = br.post && dim().getBlock(br.post);
  const ptext = post?.getComponent("minecraft:sign")?.getText() ?? "";
  report(ptext.includes("Veil Castle") && /[<>^v]/.test(ptext) && ptext.split("\n").length === 4,
    "signpost points the way to the Veil Castle and 3 nearby landmarks", `${post?.typeId}: ${ptext.replace(/\n/g, " / ")}`);
  p.teleport(CONFIG.spawn);
  await sleep(20);
  p.runCommand(`scriptevent uw:travel ${br.label}`);
  await sleep(15);
  report(Math.hypot(p.location.x - st.x, p.location.z - st.z) < 1.5, "travel to a found checkpoint", fmt(p.location));
  const unfound = CHECKPOINTS.find((c) => c.shrine && !p.hasTag(`uw_cp:${c.id}`));
  p.runCommand(`scriptevent uw:travel ${unfound.label}`);
  await sleep(15);
  report(Math.hypot(p.location.x - st.x, p.location.z - st.z) < 1.5, "no travel to an unfound checkpoint", `${unfound.name}: at ${fmt(p.location)}`);
  const vault = dim().getBlock(MAP_VAULT)?.getComponent("minecraft:inventory")?.container?.getItem(0);
  report(vault?.nameTag === MAP_NAME, "map vault holds the master map", `${vault?.typeId} ${vault?.nameTag}`);
  // Lose the map, walk up to a shrine: a fresh copy comes back.
  const c = p.getComponent("minecraft:inventory").container;
  for (let i = 0; i < c.size; i++) if (c.getItem(i)?.typeId === "minecraft:filled_map") c.setItem(i);
  p.teleport({ x: st.x + 3, y: st.y + 1, z: st.z }); await sleep(15);
  p.teleport(st); await sleep(40);
  report(hasMap(p), "lost map replaced at a shrine", hasMap(p) ? "map back" : "no map");
  p.teleport(CONFIG.spawn);
  await sleep(20);
}

async function starterChest() {
  let found;
  const s = CONFIG.spawn;
  for (let x = -8; x <= 8 && !found; x++) for (let z = -8; z <= 8 && !found; z++) for (let y = -3; y <= 3; y++) {
    const b = dim().getBlock({ x: Math.floor(s.x) + x, y: Math.floor(s.y) + y, z: Math.floor(s.z) + z });
    if (b?.typeId === "minecraft:chest") { found = b; break; }
  }
  if (!found) return report(false, "starter chest", "no chest within 8 blocks of spawn");
  const c = found.getComponent("minecraft:inventory").container;
  report(c.emptySlotsCount < c.size, "starter chest filled", `${c.size - c.emptySlotsCount} stacks at ${fmt(found.location)}`);
}

async function cacheChest() {
  const ch = CONFIG.cacheChest;
  dim().runCommand(`tickingarea add circle ${ch.x} ${ch.y} ${ch.z} 1 smoke_cache true`);
  await sleep(100);
  const b = dim().getBlock(ch);
  const c = b?.getComponent("minecraft:inventory")?.container;
  let emeralds = 0;
  if (c) for (let i = 0; i < c.size; i++) { const it = c.getItem(i); if (it?.typeId === "minecraft:emerald") emeralds += it.amount; }
  report(emeralds > 0, "Keeper's Cache chest has emeralds", `${b?.typeId} at ${fmt(ch)}: ${emeralds} emeralds`);
}

async function breakAndPlace(p) {
  const x = Math.floor(p.location.x) + 2, z = Math.floor(p.location.z);
  const y = groundBelow(x, z, Math.floor(p.location.y) + 1);
  if (y === undefined) return report(false, "break block", "no ground found");
  const before = dim().getBlock({ x, y, z }).typeId;
  hold(p, "minecraft:stone_pickaxe");
  p.lookAtBlock({ x, y, z });
  p.breakBlock({ x, y, z }, Direction.Up);
  let after = before;
  for (let i = 0; i < 40 && after === before; i++) { await sleep(5); after = dim().getBlock({ x, y, z }).typeId; }
  p.stopBreakingBlock?.();
  report(after !== before, "break block in Survival", `${before} -> ${after}`);
  await sleep(10);
  report(itemsNear({ x, y, z }, 3).length > 0, "broken block drops an item", itemsNear({ x, y, z }, 3).join(","));
  // place: put dirt back on top of the block below the hole
  hold(p, "minecraft:dirt");
  const ok = p.useItemInSlotOnBlock(0, { x, y: y - 1, z }, Direction.Up);
  await sleep(5);
  const placed = dim().getBlock({ x, y, z }).typeId;
  report(placed === "minecraft:dirt", "place block in Survival", `use=${ok}, now ${placed}`);
}

function spawnNear(p, id, dx, dz) {
  const x = Math.floor(p.location.x) + dx, z = Math.floor(p.location.z) + dz;
  const y = groundBelow(x, z, Math.floor(p.location.y) + 4) ?? Math.floor(p.location.y) - 1;
  return dim().spawnEntity(id, { x: x + 0.5, y: y + 1, z: z + 0.5 });
}

async function mobMoves(p, id, name) {
  p.teleport(CONFIG.spawn); await sleep(10);
  clearMobs(); toughen(p);
  const m = spawnNear(p, id, 10, 0);
  const start = { ...m.location };
  const hp0 = health(p).currentValue;
  let moved = 0, hurt = false, projectiles = 0, hits = 0;
  // Count every hit the mob lands, directly or with a projectile. Arrows miss a
  // lot on Easy, so shooters get up to 24 s to land one.
  const onHurt = world.afterEvents.entityHurt.subscribe((ev) => {
    // Only this mob is near (clearMobs), so any hit that isn't the player's own
    // doing counts: skull explosions and fire don't always name the shooter.
    if (ev.hurtEntity.id === p.id && ev.damage > 0 && ev.damageSource.damagingEntity?.id !== p.id) hits++;
  });
  for (let t = 0; t < 24 && !(hurt && t >= 12); t++) {
    await sleep(20);
    if (!m.isValid) break;
    moved = Math.max(moved, Math.hypot(m.location.x - start.x, m.location.z - start.z));
    if (health(p).currentValue < hp0 || hits > 0) hurt = true;
    projectiles += dim().getEntities({ location: p.location, maxDistance: 20 })
      .filter((e) => e.typeId === "minecraft:arrow" || e.typeId === "soulkeepers:wither_skull").length;
    heal(p);
  }
  let tgt = "none";
  try { tgt = m.isValid ? (m.target?.typeId ?? "none") : "gone"; } catch {}
  world.afterEvents.entityHurt.unsubscribe(onHurt);
  report(null, `${name} state`, `target=${tgt} dist=${m.isValid ? d(m.location, p.location).toFixed(1) : "-"} hp=${health(p).currentValue}`);
  // A shooter that holds its ground and fires is behaving too.
  report(moved >= 2 || projectiles > 0, `${name} moves or shoots`, `moved ${moved.toFixed(1)} blocks, projectiles ${projectiles}`);
  report(hurt, `${name} hurts the player`, `${hits} hits, projectiles seen ${projectiles}`);
  if (m.isValid) m.remove();
}


// Joshua (Dec 9): "they stop hitting me after a while", zombies "don't do anything",
// blazes "suck", skeletons lost their fire bows. A 45 s fight against one Keeper:
// the player sidesteps every 5 s like a real player would, and is healed each
// half-second so the fight never ends early. Counts real hits (not fire ticks),
// the damage per hit, and whether the hit sets you on fire / withers you.
async function combat(p, id, name, want) {
  p.teleport(CONFIG.spawn); await sleep(10); // knockback from the last check moves the player
  clearMobs(); toughen(p);
  for (const e of p.getEffects()) p.removeEffect(e.typeId);
  p.extinguishFire?.();
  const base = { ...p.location };
  const m = spawnNear(p, id, 8, 0);
  report(null, `${name} fight setup`, `player ${fmt(p.location)}, ${name} at ${fmt(m.location)}`);
  const hits = [];
  let fire = 0, wither = 0;
  const t0 = system.currentTick;
  const onHurt = world.afterEvents.entityHurt.subscribe((ev) => {
    if (ev.hurtEntity.id !== p.id || ev.damage <= 0) return;
    const c = String(ev.damageSource.cause);
    if (c === "fireTick" || c === "fire" || c === "wither" || c === "magic") return;
    hits.push({ t: system.currentTick - t0, dmg: ev.damage, cause: c });
  });
  let lasted = 0;
  for (let i = 0; i < 90; i++) {
    await sleep(10);
    if (!m.isValid) break;
    lasted = i + 1;
    if (p.getComponent("minecraft:onfire")) { fire++; p.extinguishFire?.(); }
    if (p.getEffect("wither")) { wither++; p.removeEffect("wither"); }
    heal(p);
    if (i % 10 === 9) p.teleport({ x: base.x + ((i / 10) % 2 ? 3 : -3), y: base.y, z: base.z + ((i / 10) % 3) - 1 });
  }
  world.afterEvents.entityHurt.unsubscribe(onHurt);
  const win = [0, 0, 0];
  for (const h of hits) win[Math.min(2, Math.floor(h.t / 300))]++;
  const avg = hits.length ? hits.reduce((a, h) => a + h.dmg, 0) / hits.length : 0;
  report(null, `${name} fight`, `lasted ${lasted / 2} s, hits per 15 s ${win.join("/")}, avg ${avg.toFixed(1)} dmg, causes ${[...new Set(hits.map((h) => h.cause))].join(",")}, fire ${fire}, wither ${wither}`);
  report(win[2] > 0 && win[1] > 0, `${name} keeps attacking for 45 s`, `hits per 15 s ${win.join("/")}`);
  report(avg >= want.dmg, `${name} hits hard enough`, `avg ${avg.toFixed(1)} >= ${want.dmg}`);
  if (want.fire) report(fire > 0, `${name} sets you on fire`, `${fire} half-seconds burning`);
  if (want.wither) report(wither > 0, `${name} withers you`, `${wither} half-seconds withered`);
  if (m.isValid) m.remove();
  p.teleport(base);
}


// Joshua (Dec 10): "they stop hitting me after a while". Out in real Underworld
// terrain (not the flat meadow), the player backs off 18 blocks at a walk and
// waits. The Keeper has to keep its target, follow, and land hits again.
async function chase(p, id, name, at) {
  const o = dim();
  o.runCommand(`tickingarea add circle ${at.x} ${at.y} ${at.z} 3 smoke_chase true`);
  await sleep(60);
  const tidy = (keep) => { for (const e of o.getEntities({ location: at, maxDistance: 60 })) if (e.typeId !== "minecraft:player" && e.id !== keep && e.typeId !== "minecraft:xp_orb") try { e.remove(); } catch {} };
  const groundAt = (x, z, y) => { const g = groundBelow(Math.floor(x), Math.floor(z), Math.floor(y) + 6); return g === undefined ? undefined : g + 1; };
  const y0 = groundAt(at.x, at.z, at.y) ?? at.y;
  const path = [];
  { let x = at.x + 0.5, z = at.z + 0.5, y = y0, last = [0, 0];
    const dirs = [[-1, 0], [0, 1], [0, -1], [1, 0]];
    for (let step = 0; step < 18; step++) {
      for (const [dx, dz] of dirs) {
        if (dx === -last[0] && dz === -last[1]) continue;
        const ny = groundAt(x + dx, z + dz, y);
        if (ny !== undefined && Math.abs(ny - y) <= 1) { x += dx; z += dz; y = ny; last = [dx, dz]; break; }
      }
      path.push({ x, y, z });
    } }
  p.teleport({ x: at.x + 0.5, y: y0, z: at.z + 0.5 });
  toughen(p);
  await sleep(20);
  tidy();
  const m = spawnNear(p, id, 6, 0);
  let hitsNear = 0, hitsAfter = 0, phase = 0;
  const onHurt = world.afterEvents.entityHurt.subscribe((ev) => {
    if (ev.hurtEntity.id !== p.id || ev.damage <= 0) return;
    const c = String(ev.damageSource.cause);
    if (c === "fireTick" || c === "fire" || c === "wither") return;
    if (phase === 0) hitsNear++; else if (phase === 2) hitsAfter++;
  });
  for (let i = 0; i < 16; i++) { await sleep(10); tidy(m.id); heal(p); }
  // walk away 18 blocks at 2 blocks a second, along the ground (path planned up front)
  phase = 1;
  for (const step of path) { p.teleport(step); await sleep(10); tidy(m.id); heal(p); }
  const away = { ...p.location };
  phase = 2;
  let closest = 99, tgt = "none";
  for (let i = 0; i < 40; i++) {
    await sleep(10); tidy(m.id); heal(p);
    if (!m.isValid) break;
    closest = Math.min(closest, d(m.location, p.location));
    try { if (m.target) tgt = m.target.typeId; } catch {}
  }
  world.afterEvents.entityHurt.unsubscribe(onHurt);
  report(null, `${name} chase`, `at ${fmt(at)}, walked to ${fmt(away)}; hits before ${hitsNear}, after ${hitsAfter}; closest ${closest.toFixed(1)}; target ${tgt}`);
  report(hitsAfter > 0, `${name} follows and keeps attacking`, `${hitsAfter} hits in 20 s after you back off 18 blocks`);
  if (m.isValid) m.remove();
  o.runCommand("tickingarea remove smoke_chase");
  p.teleport(CONFIG.spawn);
  await sleep(40);
}


// Joshua (Dec 10): "what if they are not using stone?" Hits to kill each Keeper with
// every sword tier. They must stay beatable with the starter stone sword and still
// take a real fight with netherite (Keepers wear Protection IV netherite).
// Joshua (Dec 10): "try hitting mobs with different level weapons, the ones we made".
// [label, item, enchantments]
const WEAPONS = [
  ["fist", null],
  ["wooden", "minecraft:wooden_sword"], ["stone", "minecraft:stone_sword"], ["iron", "minecraft:iron_sword"],
  ["diamond", "minecraft:diamond_sword"], ["netherite", "minecraft:netherite_sword"],
  ["iron axe", "minecraft:iron_axe"], ["netherite axe", "minecraft:netherite_axe"],
  ["Keeper Blade", "soulkeepers:keeper_blade"],
  ["diamond Sharp III", "minecraft:diamond_sword", { sharpness: 3 }],
  ["netherite Sharp V", "minecraft:netherite_sword", { sharpness: 5 }],
  ["netherite Smite V", "minecraft:netherite_sword", { smite: 5 }],
  ["Keeper Blade Sharp V", "soulkeepers:keeper_blade", { sharpness: 5 }],
];
const TIERS = WEAPONS.map((w) => w[0]);
function weapon(label) {
  const [, id, ench] = WEAPONS.find((w) => w[0] === label);
  if (!id) return undefined;
  const stack = new ItemStack(id, 1);
  for (const [e, level] of Object.entries(ench ?? {})) stack.getComponent("minecraft:enchantable").addEnchantment({ type: new EnchantmentType(e), level });
  return stack;
}
async function hitsToKill(p, id, sword) {
  p.teleport(CONFIG.spawn); await sleep(5);
  clearMobs(); toughen(p);
  const c = p.getComponent("minecraft:inventory").container;
  c.setItem(0, weapon(sword));
  p.selectedSlotIndex = 0;
  const m = spawnNear(p, id, 2, 0);
  let hits = 0;
  for (; hits < 60 && m.isValid && health(m)?.currentValue > 0; hits++) {
    p.lookAtEntity(m);
    if (d(p.location, m.location) > 3) p.teleport({ x: m.location.x - 1.5, y: m.location.y, z: m.location.z });
    p.attackEntity(m);
    await sleep(13);
    heal(p);
  }
  const dead = !m.isValid || health(m).currentValue <= 0;
  if (m.isValid) m.remove();
  return dead ? hits : ">60";
}
async function gearTiers(p, id, name) {
  const out = {};
  p.addEffect("resistance", 20 * 120, { amplifier: 4, showParticles: false });
  for (const t of TIERS) out[t] = await hitsToKill(p, id, t);
  p.removeEffect("resistance");
  for (const e of dim().getEntities({ type: "minecraft:item", location: p.location, maxDistance: 12 })) e.remove();
  const line = TIERS.map((t) => `${t} ${out[t]}`).join(", ");
  report(null, `${name} hits to kill`, line);
  report(out.stone <= 16 && out.wooden <= 24, `${name} beatable with starter gear`, line);
  report(out.netherite >= 4, `${name} still a fight with netherite`, line);
}

// The same fight in full diamond armor: hits hurt less, but fire and wither get
// through armor, so 30 s next to a Keeper must still cost real hearts.
async function armoredFight(p, id, name) {
  const eq = p.getComponent("minecraft:equippable");
  const slots = { Head: "helmet", Chest: "chestplate", Legs: "leggings", Feet: "boots" };
  for (const [slot, piece] of Object.entries(slots)) eq.setEquipment(slot, new ItemStack(`minecraft:diamond_${piece}`, 1));
  p.teleport(CONFIG.spawn); await sleep(5);
  clearMobs(); toughen(p);
  const m = spawnNear(p, id, 8, 0);
  const dmg = [];
  let total = 0;
  const onHurt = world.afterEvents.entityHurt.subscribe((ev) => {
    if (ev.hurtEntity.id !== p.id || ev.damage <= 0) return;
    total += ev.damage;
    const c = String(ev.damageSource.cause);
    if (c !== "fireTick" && c !== "fire" && c !== "wither") dmg.push(ev.damage);
  });
  for (let i = 0; i < 60; i++) { await sleep(10); heal(p); if (i % 10 === 9) p.teleport({ x: CONFIG.spawn.x + ((i / 10) % 2 ? 2 : -2), y: CONFIG.spawn.y, z: CONFIG.spawn.z }); }
  world.afterEvents.entityHurt.unsubscribe(onHurt);
  if (m.isValid) m.remove();
  for (const slot of Object.keys(slots)) eq.setEquipment(slot, undefined);
  const avg = dmg.length ? dmg.reduce((a, b) => a + b, 0) / dmg.length : 0;
  report(dmg.length > 0 && total >= 10, `${name} still hurts in diamond armor`, `${dmg.length} hits, avg ${avg.toFixed(1)} per hit, ${total.toFixed(0)} damage in 30 s with fire/wither`);
}

async function killAndLoot(p, id, name) {
  clearMobs(); heal(p);
  hold(p, "minecraft:stone_sword");
  const m = spawnNear(p, id, 2, 0);
  const hp = health(m).effectiveMax;
  let hits = 0, where = m.location;
  const inv0 = invCounts(p);
  p.addEffect("resistance", 20 * 60, { amplifier: 4, showParticles: false });
  for (; hits < 60 && m.isValid && health(m)?.currentValue > 0; hits++) {
    where = { ...m.location };
    p.lookAtEntity(m);
    if (d(p.location, m.location) > 3) p.teleport({ x: m.location.x - 1.5, y: m.location.y, z: m.location.z });
    p.attackEntity(m);
    await sleep(13); // full sword cooldown
  }
  const dead = !m.isValid || health(m).currentValue <= 0;
  report(dead && hits <= 20, `${name} killable with the starter stone sword`, `${hp} hp, ${hits} hits, dead=${dead}`);
  await sleep(30);
  const drops = [...itemsNear(where, 8), ...gained(inv0, invCounts(p)).map((g) => `${g}(picked up)`)];
  if (!drops.length) report(null, `${name} death area`, `${fmt(where)}: ` + dim().getEntities({ location: where, maxDistance: 10 }).map((e) => e.typeId).join(","));
  const xp = dim().getEntities({ type: "minecraft:xp_orb", location: where, maxDistance: 5 }).length;
  report(drops.length > 0, `${name} drops loot`, `${drops.join(",") || "nothing"}; xp orbs ${xp}`);
  for (const e of dim().getEntities({ type: "minecraft:item", location: where, maxDistance: 6 })) e.remove();
  p.removeEffect("resistance");
}


// Joshua (Dec 10): traders should sell armor, weapons, enchanted books and rare books.
// Roll every trade's item once and check that the enchanted ones really carry enchantments.
async function tradeGoods(p) {
  clearMobs();
  const at = { x: CONFIG.spawn.x + 4, y: CONFIG.spawn.y + 1, z: CONFIG.spawn.z };
  dim().runCommand(`loot spawn ${at.x} ${at.y} ${at.z} loot "smoke/trades"`);
  await sleep(10);
  const items = dim().getEntities({ type: "minecraft:item", location: at, maxDistance: 4 }).map((e) => e.getComponent("minecraft:item").itemStack);
  const want = items.filter((s) => /enchanted_book|helmet|chestplate|leggings|boots|sword|axe|bow|pickaxe/.test(s.typeId) && !/keeper_/.test(s.typeId));
  const enchanted = want.filter((s) => { try { return s.getComponent("minecraft:enchantable")?.getEnchantments().length > 0; } catch { return false; } });
  const sample = enchanted.slice(0, 6).map((s) => `${s.typeId.replace("minecraft:", "")}(${s.getComponent("minecraft:enchantable").getEnchantments().map((e) => `${e.type.id}${e.level}`).join("+")})`);
  report(items.length === CONFIG.tradeCount, "every Keeper trade item exists", `${items.length}/${CONFIG.tradeCount}`);
  report(want.length > 0 && enchanted.length === want.length, "trade gear and books come enchanted", `${enchanted.length}/${want.length}: ${sample.join(", ")}`);
  for (const e of dim().getEntities({ type: "minecraft:item", location: at, maxDistance: 6 })) e.remove();
}

async function trader(p) {
  clearMobs();
  for (const [id, name] of [["minecraft:wandering_trader", "vanilla wandering trader"], ["soulkeepers:soul_keeper_trader", "Keeper trader"]]) {
    const t = spawnNear(p, id, 2, 0);
    await sleep(10);
    p.lookAtEntity(t);
    const ok = p.interactWithEntity(t);
    const tt = t.getComponent("minecraft:trade_table") ?? t.getComponent("minecraft:economy_trade_table");
    report(id.startsWith("minecraft:") ? null : ok, `${name} accepts a tap`, `interact=${ok}`);
    await sleep(10);
    t.remove();
  }
  if (CONFIG.posts.length) {
    // The Keeper trader that the landmark script puts on a trader post.
    const post = CONFIG.posts.find((q) => q.kind === "t");
    if (post) report(null, "trader post", `${post.id} at ${post.x} ${post.y} ${post.z}`);
  }
}

async function landmarkPost(p) {
  const post = CONFIG.posts.find((q) => q.kind === "z");
  dim().runCommand(`tickingarea add circle ${post.x} ${post.y} ${post.z} 2 smoke_post true`);
  await sleep(80);
  p.teleport({ x: post.x + 6.5, y: post.y + 1, z: post.z + 0.5 });
  let guard;
  for (let i = 0; i < 10 && !guard; i++) {
    await sleep(20);
    guard = dim().getEntities({ tags: [`sk_post_${post.id}`] })[0];
  }
  report(!!guard, "landmark post fills", guard ? `${guard.typeId} at ${fmt(guard.location)}` : `nothing at ${post.id}`);
  if (guard) {
    const start = { ...guard.location };
    let moved = 0;
    for (let i = 0; i < 8; i++) { await sleep(20); if (guard.isValid) moved = Math.max(moved, d(guard.location, start)); heal(p); }
    report(moved >= 1.5, "posted guard comes at the player", `moved ${moved.toFixed(1)}`);
  }
  p.teleport(CONFIG.spawn);
  await sleep(40);
}

async function purgatory(p) {
  clearMobs();
  // Joshua (Dec 10): only deaths INSIDE the Underworld go to Purgatory.
  p.teleport(CONFIG.spawn);
  await sleep(20);
  p.kill(); await sleep(40); p.respawn(); await sleep(100);
  report(!inBox(p.location, CONFIG.wing) && !p.hasTag("uw_prisoner"), "dying outside the Underworld (spawn meadow) respawns normally", fmt(p.location));
  report(invHasNamed(p, "minecraft:clock", "Underworld Settings"), "Underworld Settings clock given", "clock in inventory");
  const uw = CHECKPOINTS.find((c) => c.id === "breach").stand;
  dim().runCommand(`tickingarea add circle ${Math.floor(uw.x)} ${Math.floor(uw.y)} ${Math.floor(uw.z)} 1 smoke_uw true`);
  await sleep(40);
  // Prison switched off in settings: an Underworld death respawns normally too.
  p.runCommand("scriptevent uw:settings prison off");
  p.teleport(uw); await sleep(20);
  p.kill(); await sleep(40); p.respawn(); await sleep(100);
  report(!inBox(p.location, CONFIG.wing) && !p.hasTag("uw_prisoner"), "settings OFF: Underworld death respawns normally", fmt(p.location));
  p.runCommand("scriptevent uw:settings prison on");
  p.teleport(uw); await sleep(20);
  p.kill(); await sleep(40); p.respawn(); await sleep(100);
  report(inBox(p.location, CONFIG.wing), "death in the Underworld sends you to Purgatory", fmt(p.location));
  // Falling into the Lava Leap water is still inside Purgatory ("you're out" bug).
  const lp = CONFIG.leap;
  p.teleport({ x: (lp.x1 + lp.x2 + 1) / 2, y: CONFIG.floorY - 1, z: (lp.z1 + lp.z2 + 1) / 2 });
  await sleep(20 * 12);
  report(p.hasTag("uw_prisoner") && p.getGameMode() === GameMode.Adventure, "falling in the Lava Leap water does not count as escaping", `${fmt(p.location)} ${p.getGameMode()} inWater=${p.isInWater}`);
  report(p.getGameMode() === GameMode.Adventure, "Adventure inside Purgatory", String(p.getGameMode()));
  // Out some other way: the safety net puts them back in Survival.
  p.teleport(CONFIG.spawn);
  await sleep(20 * 14);
  report(p.getGameMode() === GameMode.Survival && !p.hasTag("uw_prisoner"), "leaving Purgatory without the gate restores Survival", `${p.getGameMode()} tags=${p.getTags().join(",")}`);
  // The real way out: any 2 keys and the Jailer, then the gate.
  p.teleport(uw); await sleep(20);
  p.kill(); await sleep(40); p.respawn(); await sleep(100);
  for (const t of ["uw_key1", "uw_key3", "uw_jailer"]) p.addTag(t);
  const g = CONFIG.gateCheck;
  p.teleport({ x: (g.x1 + g.x2 + 1) / 2, y: g.y1 + 1, z: (g.z1 + g.z2 + 1) / 2 });
  await sleep(40);
  report(!p.hasTag("uw_prisoner") && p.getGameMode() === GameMode.Survival, "escape through the gate", `${fmt(p.location)} ${p.getGameMode()}`);
  report(d(p.location, CONFIG.outside) < 4, "escape puts you outside", fmt(p.location));
  // No map travel out of Purgatory.
  p.teleport(uw); await sleep(20);
  p.kill(); await sleep(40); p.respawn(); await sleep(100);
  const jail = { ...p.location };
  p.runCommand("scriptevent uw:travel 1");
  await sleep(15);
  report(p.hasTag("uw_prisoner") && d(p.location, jail) < 1.5, "no map travel out of Purgatory", fmt(p.location));
}


// --- Joshua's redstone machines in the Undercroft ---------------------------------
function snapshot(b) {
  const out = [];
  for (let y = b.y - 2; y <= b.top + 1; y++) for (let z = b.z1; z <= b.z2; z++) for (let x = b.x1; x <= b.x2; x++) {
    const bl = dim().getBlock({ x, y, z });
    out.push(bl ? bl.typeId + JSON.stringify(bl.permutation.getAllStates()) : "?");
  }
  return out;
}
async function machines(p) {
  for (const a of ["smoke_cp", "smoke_vault", "smoke_cache", "smoke_post", "smoke_uw"]) try { dim().runCommand(`tickingarea remove ${a}`); } catch {}
  dim().runCommand("tickingarea add -193 0 99 -129 45 167 smoke_machines true");
  await sleep(160);
  for (const m of CONFIG.machines) {
    let ok = 0;
    const missing = [];
    for (const [x, y, z, name] of m.blocks) {
      const t = dim().getBlock({ x, y, z })?.typeId;
      if (t === name) ok++; else if (missing.length < 3) missing.push(`${name}@${x},${y},${z}=${t}`);
    }
    report(ok === m.blocks.length, `machine ${m.id}: every block is there`, `${ok}/${m.blocks.length} ${missing.join(" ")}`);
    // These two only move with items in them (a full shulker, a key card).
    if (!m.trigger || ["shulker_unloader", "key_card_reader"].includes(m.id)) continue;
    const before = snapshot(m.box);
    const t = m.trigger;
    p.teleport({ x: t.x + 0.5, y: t.y, z: t.z + 0.5 });
    await sleep(10);
    let used = false;
    try { used = p.interactWithBlock({ x: t.x, y: t.y, z: t.z }) ?? true; } catch (e) { used = String(e); }
    await sleep(60);
    const after = snapshot(m.box);
    let changed = 0;
    for (let i = 0; i < before.length; i++) if (before[i] !== after[i]) changed++;
    report(changed > 1, `machine ${m.id}: its lever/button makes it move`, `${changed} blocks changed (interact ${used})`);
  }
}

// --- Farlands base (orbital weapons) ---------------------------------------------

function farlandsProgress() {
  try { return world.scoreboard.getObjective("farlands")?.getScore("progress") ?? 0; } catch { return 0; }
}
function countNear(type, at, r) {
  try { return dim().getEntities({ type, location: at, maxDistance: r }).length; } catch { return -1; }
}
// The three boss cannons, each fired at its own spot with test mobs standing there:
// real terrain destroyed (blocks counted before and after), damage, their effects.
async function bossStrikes(p) {
  const sites = [
    { kind: "warden", x: 112, z: -197, effect: "darkness", left: "minecraft:sculk" },
    { kind: "wither", x: 207, z: -115, effect: "wither" },
    { kind: "guardian", x: 199, z: 173, effect: "mining_fatigue", left: "minecraft:sea_lantern|minecraft:prismarine|minecraft:dark_prismarine|minecraft:prismarine_bricks" },
  ];
  for (const s of sites) {
    await sleep(20 * 12); // past the last strike's cooldown
    dim().runCommand(`tickingarea add circle ${s.x} 60 ${s.z} 3 smoke_boss true`);
    let gy;
    const corners = [[-26, -26], [26, -26], [-26, 26], [26, 26], [0, 0]];
    for (let i = 0; i < 80 && gy === undefined; i++) {
      await sleep(5);
      try {
        if (corners.some(([x, z]) => !dim().getBlock({ x: s.x + x, y: 40, z: s.z + z }))) continue;
        for (let y = 91; y > 0; y--) { const b = dim().getBlock({ x: s.x, y, z: s.z }); if (b && !b.isAir) { gy = y; break; } }
      } catch {}
    }
    if (gy === undefined) { report(false, `${s.kind} strike`, "target area never loaded"); continue; }
    const R = 26;
    const count = (pred) => {
      let n = 0;
      for (let x = -R; x <= R; x++) for (let z = -R; z <= R; z++) for (let y = gy - 14; y <= gy + 10; y++) {
        try { const b = dim().getBlock({ x: s.x + x, y, z: s.z + z }); if (b && pred(b)) n++; } catch {}
      }
      return n;
    };
    const left = s.left ? new RegExp(`^(${s.left})$`) : null;
    const solidBefore = count((b) => !b.isAir && !b.isLiquid);
    const leftBefore = left ? count((b) => left.test(b.typeId)) : 0;
    // Test mobs: a golem near the middle (tough enough to live), pigs further out.
    const golem = dim().spawnEntity("minecraft:iron_golem", { x: s.x + 4.5, y: gy + 1, z: s.z + 0.5 });
    const pigs = [6, 10, 14].map((d) => dim().spawnEntity("minecraft:pig", { x: s.x + 0.5, y: gy + 1, z: s.z + d + 0.5 }));
    const start = pigs.map((e) => ({ ...e.location }));
    await sleep(10);
    p.runCommand(`scriptevent orbital:farlands fire ${s.kind} ${s.x} ${s.z}`);
    let skulls = 0, effect = false, golemHp = 100;
    for (let i = 0; i < 18 * 4; i++) {
      await sleep(5);
      if (s.kind === "wither") skulls = Math.max(skulls, countNear("orbital:wither_skull", { x: s.x, y: gy + 30, z: s.z }, 70));
      try { if (golem.isValid && golem.getEffect(s.effect)) effect = true; golemHp = golem.isValid ? golem.getComponent("minecraft:health").currentValue : 0; } catch {}
      for (const e of pigs) try { if (e.isValid && e.getEffect(s.effect)) effect = true; } catch {}
    }
    const solidAfter = count((b) => !b.isAir && !b.isLiquid);
    const leftAfter = left ? count((b) => left.test(b.typeId)) : 0;
    const dead = pigs.filter((e) => !e.isValid).length + (golem.isValid ? 0 : 1);
    const moved = pigs.filter((e, i) => e.isValid && Math.hypot(e.location.x - start[i].x, e.location.z - start[i].z) > 2).length;
    const destroyed = solidBefore - solidAfter;
    const hurt = golemHp < 100 || dead > 0;
    let ok = destroyed >= (s.kind === "guardian" ? 20 : 300) && hurt && (effect || dead === 4);
    let detail = `${destroyed} blocks destroyed, golem hp ${golemHp}, ${dead}/4 test mobs killed, ${moved} pigs thrown, ${s.effect} ${effect ? "applied" : "missing"}`;
    if (left) { detail += `, ${leftAfter - leftBefore} ${s.kind === "warden" ? "sculk" : "prismarine"} left`; ok &&= leftAfter > leftBefore; }
    if (s.kind === "wither") { detail += `, ${skulls} skulls in the air at once`; ok &&= skulls >= 20; }
    report(ok, `${s.kind} strike destroys terrain and hurts`, detail);
    for (const e of [golem, ...pigs]) try { if (e.isValid) e.remove(); } catch {}
    try { dim().runCommand("tickingarea remove smoke_boss"); } catch {}
  }
}
async function farlands(p) {
  const F = CONFIG.farlands;
  // Free the earlier checks' ticking areas: the base builder and the strikes need some.
  for (const a of ["smoke_cp", "smoke_vault", "smoke_cache", "smoke_post"]) try { dim().runCommand(`tickingarea remove ${a}`); } catch {}
  // Nothing is built until someone uses the gate (building costs heavy ticks).
  report(farlandsProgress() === 0, "Farlands base not built in the background", `progress ${farlandsProgress()} before anyone used the gate`);
  dim().runCommand(`tickingarea add circle ${F.hub.x} ${F.hub.y} ${F.hub.z} 2 smoke_hub true`);
  dim().runCommand(`tickingarea add circle ${F.pad.x} ${F.pad.y} ${F.pad.z} 1 smoke_gate true`);
  await sleep(100);
  const pad = dim().getBlock(F.pad);
  const sheet = dim().getBlock({ x: F.pad.x, y: F.pad.y + 1, z: F.pad.z });
  const eye = dim().getBlock({ x: F.pad.x + 2, y: F.pad.y + 1, z: F.pad.z });
  report(pad?.typeId === "minecraft:obsidian" && sheet?.typeId === "orbital:farlands_portal" && eye?.typeId === "orbital:farlands_frame_eye",
    "Farlands portal (red-eye frame + red portal) under the castle", `${pad?.typeId} / ${sheet?.typeId} / ${eye?.typeId} at ${F.pad.x} ${F.pad.y} ${F.pad.z}`);
  // Stand on the gate: it starts the build and sends you over once the deck is down.
  p.teleport({ x: F.pad.x + 3.5, y: F.pad.y + 1, z: F.pad.z + 0.5 });
  await sleep(20);
  let last = Date.now(), worst = 0, ticks = 0, slow = 0;
  const timer = system.runInterval(() => { const now = Date.now(); const dt = now - last; last = now; ticks++; worst = Math.max(worst, dt); if (dt > 250) slow++; }, 1);
  let waited = 0;
  while (d(p.location, F.arrive) >= 3 && waited < 20 * 90) {
    if (d(p.location, F.arrive) >= 3) p.teleport({ x: F.pad.x + 0.5, y: F.pad.y + 1, z: F.pad.z + 0.5 });
    await sleep(20); waited += 20;
  }
  report(d(p.location, F.arrive) < 3, "gate builds the base and sends you to the Farlands", `${fmt(p.location)} after ${Math.round(waited / 20)} s`);
  waited = 0;
  while (farlandsProgress() < F.steps && waited < 20 * 360) { await sleep(100); waited += 100; }
  system.clearRun(timer);
  report(farlandsProgress() >= F.steps, "Farlands base finishes building", `progress ${farlandsProgress()}/${F.steps}, ${Math.round(waited / 20)} s after arriving`);
  report(null, "Farlands build cost", `${ticks} ticks, worst ${worst} ms, ${slow} ticks over 250 ms`);
  const button = dim().getBlock({ x: F.console.x, y: F.console.y + 1, z: F.console.z });
  report(button?.typeId === "minecraft:polished_blackstone_button", "target computer button", String(button?.typeId));
  const chest = dim().getBlock(F.chest)?.getComponent("minecraft:inventory")?.container;
  let rods = 0;
  for (let i = 0; i < (chest?.size ?? 0); i++) if ((chest.getItem(i)?.nameTag ?? "").includes("DETONATOR")) rods++;
  report(rods >= 1, "detonators in the chest", `${rods} detonators`);
  // Fall off: caught and put back on the deck.
  await sleep(60); // past the gate's 3-second cooldown
  p.teleport({ x: F.hub.x + 0.5, y: F.hub.y - 60, z: F.hub.z + 40.5 });
  await sleep(20);
  report(d(p.location, F.arrive) < 3, "falling off the base is caught", fmt(p.location));
  // Fire ORBITAL TNT from the Farlands at an Underworld landmark, 50,000 blocks away.
  const t = F.target;
  p.runCommand(`scriptevent orbital:farlands fire tnt ${t.x} ${t.z}`);
  let tnt = 0;
  for (let i = 0; i < 30 && tnt < 30; i++) { await sleep(10); tnt = Math.max(tnt, countNear("minecraft:tnt", { x: t.x, y: t.y, z: t.z }, 40)); }
  report(tnt >= 30, "ORBITAL TNT lands 50,000 blocks away", `${tnt} TNT seen at ${t.name}`);
  // A facility weapon: the Wither Cannon's real skulls, with no 15-second countdown.
  p.runCommand(`scriptevent orbital:farlands fire wither ${t.x} ${t.z}`);
  let skulls = 0, firstSkull = -1;
  for (let i = 0; i < 60 && skulls < 5; i++) {
    await sleep(10);
    skulls = Math.max(skulls, countNear("orbital:wither_skull", { x: t.x, y: t.y + 30, z: t.z }, 60));
    if (skulls > 0 && firstSkull < 0) firstSkull = (i + 1) * 10;
  }
  report(skulls >= 5 && firstSkull >= 0 && firstSkull <= 20 * 8, "Wither Cannon fires from the Farlands within seconds", `${skulls} skulls seen, first after ${(firstSkull / 20).toFixed(1)} s`);
  // The facilities stand on ground joined to the deck, and the entrance tunnel has walls.
  const wc = { x: F.hub.x - 310 - 56, y: F.hub.y - 40, z: F.hub.z - 20 - 4 - 112 + 1 }; // the Wither Cannon's corner
  dim().runCommand(`tickingarea add ${wc.x} 0 ${wc.z} ${wc.x + 111} 0 ${wc.z + 111} smoke_wc true`);
  await sleep(60);
  const floor = dim().getBlock({ x: wc.x + 20, y: wc.y + 39, z: wc.z + 50 })?.typeId;
  const wall = dim().getBlock({ x: wc.x + 52, y: wc.y + 30, z: wc.z + 13 })?.typeId; // beside the command-room door
  const edge = dim().getBlock({ x: wc.x + 56, y: wc.y + 39, z: wc.z + 111 })?.typeId;
  report(floor === "minecraft:polished_blackstone" && edge === "minecraft:polished_blackstone" && wall === "minecraft:blackstone",
    "facility has ground to walk to its entrance", `floor ${floor}, deck edge ${edge}, tunnel wall ${wall}`);
  try { dim().runCommand("tickingarea remove smoke_wc"); } catch {}
  // Casting a detonator fires at once (here the Wither Cannon the computer last fired), no keys, no reel.
  await sleep(20 * 15); // the last shot finishes
  p.teleport({ x: t.x + 0.5, y: t.y, z: t.z + 0.5 });
  p.addEffect("resistance", 600, { amplifier: 4, showParticles: false });
  await sleep(40);
  const rod = new ItemStack("minecraft:fishing_rod", 1);
  rod.nameTag = "§r§c§lAPOCALYPSE DETONATOR";
  p.lookAtBlock({ x: t.x + 24, y: t.y - 1, z: t.z });
  await sleep(2);
  const uses = [];
  const sub = world.afterEvents.itemUse.subscribe((e) => uses.push(e.itemStack?.nameTag ?? e.itemStack?.typeId));
  p.getComponent("minecraft:inventory").container.setItem(p.selectedSlotIndex, rod);
  await sleep(2);
  p.useItemInSlot(p.selectedSlotIndex);
  let cast = 0;
  for (let i = 0; i < 20 && cast < 3; i++) { await sleep(10); cast = Math.max(cast, countNear("orbital:wither_skull", { x: t.x + 24, y: t.y + 30, z: t.z }, 60)); }
  world.afterEvents.itemUse.unsubscribe(sub);
  report(cast >= 3, "casting the detonator fires straight away", `${cast} skulls within 10 s (item uses seen: ${uses.length})`);
  p.teleport({ x: F.hub.x + 0.5, y: F.hub.y, z: F.hub.z + 4.5 });
  await sleep(20);
  await bossStrikes(p);
  // A protected zone is refused: nothing drops on the spawn meadow.
  await sleep(20 * 9);
  p.runCommand(`scriptevent orbital:farlands fire tnt ${Math.floor(CONFIG.spawn.x)} ${Math.floor(CONFIG.spawn.z)}`);
  await sleep(20 * 6);
  const atSpawn = countNear("minecraft:tnt", CONFIG.spawn, 40);
  report(atSpawn === 0, "spawn is protected from strikes", `${atSpawn} TNT at spawn`);
  // A player's home (their bed / spawn point) is protected too.
  const home = { x: t.x + 30, y: t.y, z: t.z + 30 };
  p.setSpawnPoint({ dimension: dim(), ...home });
  await sleep(20 * 9);
  p.runCommand(`scriptevent orbital:farlands fire tnt ${home.x} ${home.z}`);
  await sleep(20 * 6);
  const atHome = countNear("minecraft:tnt", home, 40);
  report(atHome === 0, "a player's home is protected from strikes", `${atHome} TNT at the home`);
  p.setSpawnPoint(undefined);
  // Home again.
  p.teleport({ x: F.homePad.x + 0.5, y: F.homePad.y + 1, z: F.homePad.z + 0.5 });
  await sleep(30);
  report(d(p.location, F.back) < 3, "pad home returns you to the portal under the castle", fmt(p.location));
  await sleep(40);
  const gs = dim().getBlock({ x: F.pad.x - 2, y: F.pad.y + 1, z: F.pad.z + 4 });
  report(gs?.typeId === "minecraft:standing_sign", "sign by the Farlands portal says it is not the End", `${gs?.typeId}`);
  for (const a of ["smoke_hub", "smoke_gate"]) try { dim().runCommand(`tickingarea remove ${a}`); } catch {}
  p.teleport(CONFIG.spawn);
  await sleep(20);
}

// --- run ---------------------------------------------------------------------

async function run() {
  const o = dim();
  const s = CONFIG.spawn;
  report(null, "weather", world.getDimension("overworld").getWeather?.() ?? "?");
  o.runCommand("weather clear"); // rain puts out fire, which hides the fire-on-hit checks
  o.runCommand(`tickingarea add circle ${s.x} ${s.y} ${s.z} 4 smoke_spawn true`);
  const w = CONFIG.wing;
  o.runCommand(`tickingarea add ${w.x1} 0 ${w.z1} ${w.x2} 0 ${w.z2} smoke_wing true`);
  await sleep(200);
  const p = spawnSimulatedPlayer({ dimension: o, x: s.x, y: s.y, z: s.z }, "Smoke", GameMode.Survival);
  await guard("rules", rules);
  await guard("join", () => join(p));
  await guard("starter chest", starterChest);
  await guard("cache chest", cacheChest);
  await guard("break and place", () => breakAndPlace(p));
  await guard("bruiser moves", () => mobMoves(p, "soulkeepers:soul_keeper_zombie", "Bruiser"));
  await guard("archer moves", () => mobMoves(p, "soulkeepers:soul_keeper_skeleton", "Archer"));
  await guard("blaze moves", () => mobMoves(p, "soulkeepers:ashen_blaze", "Ashen Blaze"));
  await guard("bruiser fight", () => combat(p, "soulkeepers:soul_keeper_zombie", "Bruiser", { dmg: 6, fire: true }));
  await guard("archer fight", () => combat(p, "soulkeepers:soul_keeper_skeleton", "Archer", { dmg: 4, fire: true }));
  await guard("blaze fight", () => combat(p, "soulkeepers:ashen_blaze", "Ashen Blaze", { dmg: 4, wither: true }));
  const arena = CONFIG.posts.find((q) => q.id === "ruins_floor") ?? CONFIG.posts.find((q) => q.kind === "z");
  await guard("bruiser chase", () => chase(p, "soulkeepers:soul_keeper_zombie", "Bruiser", arena));
  await guard("archer chase", () => chase(p, "soulkeepers:soul_keeper_skeleton", "Archer", arena));
  await guard("blaze chase", () => chase(p, "soulkeepers:ashen_blaze", "Ashen Blaze", arena));
  await guard("bruiser tiers", () => gearTiers(p, "soulkeepers:soul_keeper_zombie", "Bruiser"));
  await guard("archer tiers", () => gearTiers(p, "soulkeepers:soul_keeper_skeleton", "Archer"));
  await guard("blaze tiers", () => gearTiers(p, "soulkeepers:ashen_blaze", "Ashen Blaze"));
  await guard("bruiser armor", () => armoredFight(p, "soulkeepers:soul_keeper_zombie", "Bruiser"));
  await guard("archer armor", () => armoredFight(p, "soulkeepers:soul_keeper_skeleton", "Archer"));
  await guard("blaze armor", () => armoredFight(p, "soulkeepers:ashen_blaze", "Ashen Blaze"));
  await guard("bruiser loot", () => killAndLoot(p, "soulkeepers:soul_keeper_zombie", "Bruiser"));
  await guard("archer loot", () => killAndLoot(p, "soulkeepers:soul_keeper_skeleton", "Archer"));
  await guard("blaze loot", () => killAndLoot(p, "soulkeepers:ashen_blaze", "Ashen Blaze"));
  await guard("trader", () => trader(p));
  await guard("trade goods", () => tradeGoods(p));
  await guard("landmark post", () => landmarkPost(p));
  await guard("checkpoints", () => checkpoints(p));
  // The city runs before the Farlands: the Farlands check fills the
  // ticking-area budget (10 per dimension) and the city then never loads.
  await guard("machines", () => machines(p));
  await guard("ancient city", () => ancientCity(p, CONFIG.city, report));
  await guard("farlands", () => farlands(p));
  await guard("purgatory", () => purgatory(p));
  console.warn(`[smoke] DONE failures=${failures}`);
}

world.afterEvents.worldLoad.subscribe(() => system.runTimeout(() => run().catch((e) => console.warn(`[smoke] FAIL runner - ${e}`)), 40));
