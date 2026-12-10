// Target side of PROJECT APOCALYPSE: orbital descent, impact, and the
// debuff bombardment (real lingering potions + effect field).
import { BlockPermutation, Potions, system } from "@minecraft/server";
import { DEFENSE, MODES, impactPoints } from "./payloads.js";
import { linePoints } from "./geometry.js";

const RB = "minecraft:redstone_block";

function safe(fn) {
  try {
    return fn();
  } catch {
    return undefined;
  }
}

export function particle(dimension, id, p) {
  safe(() => dimension.spawnParticle(id, p));
}

function sound(dimension, id, p, volume = 4, pitch = 1) {
  safe(() => dimension.playSound(id, p, { volume, pitch }));
}

/** Players near a point get a title / actionbar / camera shake. */
export function warnPlayers(dimension, p, radius, title, subtitle) {
  for (const pl of safe(() => dimension.getPlayers({ location: p, maxDistance: radius })) ?? []) {
    safe(() => pl.onScreenDisplay.setTitle(title, { subtitle, fadeInDuration: 0, stayDuration: 40, fadeOutDuration: 10 }));
  }
}

export function shake(dimension, p, radius, intensity, seconds) {
  safe(() =>
    dimension.runCommand(
      `camerashake add @a[x=${Math.floor(p.x)},y=${Math.floor(p.y)},z=${Math.floor(p.z)},r=${radius}] ${intensity} ${seconds} positional`
    )
  );
}

/** Highest ground block under (x, z) that is not above `maxY` (ignores roofs above the target). */
function groundY(dimension, x, z, targetY) {
  const top = safe(() => dimension.getTopmostBlock({ x, z }));
  if (top && top.y <= targetY + 20) return top.y;
  return targetY;
}

/**
 * Descent: a burning projectile falls from the sky onto each impact point,
 * then the bombardment starts. Calls onDone when the last field ends.
 */
export function orbitalStrike(dimension, target, mode, onDone) {
  const m = MODES[mode];
  const points = impactPoints(mode, target);
  let remaining = points.length;
  for (const pt of points) {
    system.runTimeout(() => {
      descend(dimension, pt, () => {
        impact(dimension, pt, m);
        bombard(dimension, pt, m, () => {
          if (--remaining === 0) onDone?.();
        });
      });
    }, Math.max(1, pt.delay));
  }
  return points;
}

function descend(dimension, pt, then) {
  const ground = { x: pt.x + 0.5, y: groundY(dimension, Math.floor(pt.x), Math.floor(pt.z), pt.y) + 1, z: pt.z + 0.5 };
  const top = { ...ground, y: Math.min(ground.y + 120, dimension.heightRange.max - 2) };
  const path = linePoints(top, ground, 2);
  warnPlayers(dimension, ground, 96, "§c§l⚠ INCOMING ⚠", "§eorbital payload inbound");
  sound(dimension, "mob.wither.spawn", ground, 8, 0.6);
  let i = 0;
  const run = system.runInterval(() => {
    for (let k = 0; k < 2 && i < path.length; k++, i++) {
      const p = path[i];
      particle(dimension, "minecraft:huge_explosion_emitter", p);
      particle(dimension, "minecraft:basic_flame_particle", p);
      particle(dimension, "minecraft:lava_particle", p);
      // A targeting cone that tightens as it falls.
      const r = 6 * (1 - i / path.length) + 1;
      for (let a = 0; a < 6; a++) {
        const ang = (a / 6) * Math.PI * 2 + i * 0.3;
        particle(dimension, "minecraft:redstone_wire_dust_particle", { x: ground.x + r * Math.cos(ang), y: ground.y + 0.2, z: ground.z + r * Math.sin(ang) });
      }
    }
    if (i % 10 === 0) sound(dimension, "random.fuse", path[Math.min(i, path.length - 1)], 6, 0.5);
    if (i >= path.length) {
      system.clearRun(run);
      then();
    }
  }, 1);
}

function impact(dimension, pt, m) {
  const p = { x: pt.x + 0.5, y: groundY(dimension, Math.floor(pt.x), Math.floor(pt.z), pt.y) + 1, z: pt.z + 0.5 };
  // A non-destructive blast: hurts and throws entities, keeps the terrain.
  safe(() => dimension.createExplosion(p, 4, { breaksBlocks: false, causesFire: false }));
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    particle(dimension, "minecraft:huge_explosion_emitter", { x: p.x + 4 * Math.cos(a), y: p.y + 1, z: p.z + 4 * Math.sin(a) });
  }
  particle(dimension, "minecraft:sonic_explosion", p);
  sound(dimension, "mob.warden.sonic_boom", p, 10, 0.6);
  sound(dimension, "random.explode", p, 10, 0.5);
  shake(dimension, p, 120, 0.8, 2);
  warnPlayers(dimension, p, 120, "§4§lIMPACT", `§c${m.label} payload released`);
}

/**
 * The bombardment at one point: real dispenser drop pods fire real lingering
 * potions down onto the zone, while the effect field applies the debuffs that
 * have no potion form. Calls done() when the field ends.
 */
function bombard(dimension, pt, m, done) {
  const ground = groundY(dimension, Math.floor(pt.x), Math.floor(pt.z), pt.y) + 1;
  const center = { x: pt.x + 0.5, y: ground, z: pt.z + 0.5 };
  dropPods(dimension, center, m);
  const seconds = m.seconds;
  let s = 0;
  const run = system.runInterval(() => {
    applyField(dimension, center, m);
    rainParticles(dimension, center, m.radius);
    if (++s >= seconds) {
      system.clearRun(run);
      done();
    }
  }, 20);
}

/** Apply a mode's field effects to every living thing in range. Returns how many were hit. */
export function applyField(dimension, center, m) {
  let hit = 0;
  const duration = (m.fieldSeconds ?? 6) * 20;
  for (const e of safe(() => dimension.getEntities({ location: center, maxDistance: m.radius, excludeTypes: ["minecraft:item", "minecraft:xp_orb"] })) ?? []) {
    let any = false;
    for (const [id, amp] of m.field) {
      if (safe(() => e.addEffect(id, duration, { amplifier: amp, showParticles: true })) !== undefined) any = true;
    }
    if (any) hit++;
  }
  return hit;
}

function rainParticles(dimension, c, r) {
  for (let k = 0; k < 24; k++) {
    const a = Math.random() * Math.PI * 2;
    const d = Math.sqrt(Math.random()) * r;
    const p = { x: c.x + d * Math.cos(a), y: c.y + 8 + Math.random() * 10, z: c.z + d * Math.sin(a) };
    particle(dimension, k % 3 ? "minecraft:dragon_breath_trail" : "minecraft:soul_particle", p);
  }
}

/**
 * Drop pods: a 3x3 grid of dispensers facing down, 24 blocks above the zone,
 * each loaded with real lingering potions and fired by real redstone blocks.
 * Removed again afterwards. Returns the number of dispensers placed.
 */
export function dropPods(dimension, center, m) {
  const y = Math.min(center.y + 24, dimension.heightRange.max - 3);
  const placed = [];
  for (const dx of [-4, 0, 4]) {
    for (const dz of [-4, 0, 4]) {
      const p = { x: Math.floor(center.x) + dx, y, z: Math.floor(center.z) + dz };
      const above = { ...p, y: y + 1 };
      const block = safe(() => dimension.getBlock(p));
      const top = safe(() => dimension.getBlock(above));
      if (!block || !top || !block.isAir || !top.isAir) continue;
      safe(() => block.setPermutation(BlockPermutation.resolve("minecraft:dispenser", { facing_direction: 0 })));
      const inv = safe(() => block.getComponent("minecraft:inventory"))?.container;
      m.potions.forEach((type, i) => {
        const item = safe(() => Potions.resolve(type, "ThrownLingering"));
        if (item && inv) safe(() => inv.setItem(i % inv.size, item));
      });
      placed.push({ p, above });
    }
  }
  // Fire: pulse a redstone block on top of each pod 4 times.
  let pulse = 0;
  const run = system.runInterval(() => {
    const on = pulse % 2 === 0;
    for (const { above } of placed) safe(() => dimension.getBlock(above)?.setType(on ? RB : "minecraft:air"));
    if (++pulse >= 8) {
      system.clearRun(run);
      system.runTimeout(() => {
        for (const { p, above } of placed) {
          safe(() => dimension.getBlock(above)?.setType("minecraft:air"));
          safe(() => dimension.getBlock(p)?.setType("minecraft:air"));
          particle(dimension, "minecraft:large_explosion", p);
        }
      }, 10);
    }
  }, 6);
  return placed.length;
}

/** One sweep of the defense grid around a facility. Returns targets engaged. */
export function defenseSweep(dimension, center, hubs) {
  const mobs = safe(() => dimension.getEntities({ location: center, maxDistance: DEFENSE.radius, families: DEFENSE.families })) ?? [];
  let n = 0;
  for (const mob of mobs.slice(0, DEFENSE.maxTargets)) {
    const hub = hubs.reduce((a, b) => (dist(a, mob.location) < dist(b, mob.location) ? a : b), hubs[0]);
    for (const p of linePoints({ ...hub, y: hub.y + 1 }, mob.location, 1.5)) particle(dimension, "minecraft:electric_spark_particle", p);
    for (const [id, amp] of DEFENSE.effects) safe(() => mob.addEffect(id, 100, { amplifier: amp }));
    sound(dimension, "beacon.deactivate", mob.location, 2, 2);
    n++;
  }
  return n;
}

function dist(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}
