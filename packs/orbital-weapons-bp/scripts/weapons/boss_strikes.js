// The three boss cannons' payloads. Each one has its own attack and its own
// way of wrecking the ground, so none of them is "an explosion with a
// different particle":
//
//  - WARDEN, SONIC APOCALYPSE: a sonic beam bores straight down through
//    whatever is in the way, then each pulse sends an expanding shockwave
//    that hurts (sonic boom damage ignores armour), throws everything
//    outward and up, blinds survivors with Darkness, and shatters the ground
//    in rings. The bore and the rings are carved out block by block; the
//    rim is left scarred with sculk.
//  - WITHER, APOCALYPSE BOMBARDMENT: 50 to 100 real wither skull projectiles,
//    in waves, each from its own spot in the sky on its own path. Each skull
//    gets its own real explosion where it really hits, then
//    crumbles a random handful of blocks around its hole so the craters come
//    out ragged, and withers whoever is caught near it.
//  - ELDER GUARDIAN, ANCIENT OCEANIC STRIKE: waves of guardian laser beams,
//    each locking on to its own spot (living things first). A beam warms up,
//    fires, works out its own damage for everyone near its impact, bursts
//    in blue energy, burns a small hole and turns the ground around it to
//    prismarine. Survivors get Mining Fatigue and the elder guardian's curse.
//
// Every number (radius, damage, count, timing) comes from the weapon's
// payload in defs.js. Work is spread over ticks and capped per tick.
import { system, world } from "@minecraft/server";

function safe(fn) {
  try {
    return fn();
  } catch {
    return undefined;
  }
}

function particle(dim, id, p) {
  safe(() => dim.spawnParticle(id, p));
}

function sound(dim, id, p, volume = 6, pitch = 1) {
  safe(() => dim.playSound(id, p, { volume, pitch }));
}

/** Blocks no strike may break. */
const UNBREAKABLE = new Set([
  "minecraft:bedrock", "minecraft:barrier", "minecraft:command_block", "minecraft:chain_command_block",
  "minecraft:repeating_command_block", "minecraft:structure_block", "minecraft:structure_void", "minecraft:jigsaw",
  "minecraft:end_portal_frame", "minecraft:end_portal", "minecraft:portal", "minecraft:reinforced_deepslate",
  "minecraft:border_block", "minecraft:allow", "minecraft:deny", "minecraft:light_block",
]);

function solid(b) {
  return !!b && !b.isAir && !b.isLiquid && b.typeId !== "minecraft:air";
}

/** Turn a block to air (if it can be broken). Returns true if something was there. */
function carve(dim, p) {
  const b = safe(() => dim.getBlock(p));
  if (!solid(b) || UNBREAKABLE.has(b.typeId) || b.typeId.startsWith("orbital:")) return false;
  return safe(() => (b.setType("minecraft:air"), true)) === true;
}

/** Living things near `c` (no items, orbs or projectiles). */
function living(dim, c, r) {
  return (safe(() => dim.getEntities({ location: c, maxDistance: r, excludeTypes: ["minecraft:item", "minecraft:xp_orb"], excludeFamilies: ["projectile", "inanimate"] })) ?? [])
    .filter((e) => safe(() => e.getComponent("minecraft:health")) !== undefined);
}

/**
 * The highest y a payload can come down from at (x, z): `height` above the
 * ground, or just under whatever covers it (the Underworld's glass sky).
 */
export function openSkyY(dim, x, z, groundY, height) {
  for (let y = Math.floor(groundY) + 3; y <= groundY + height; y++) {
    if (solid(safe(() => dim.getBlock({ x: Math.floor(x), y, z: Math.floor(z) })))) return Math.max(groundY + 2, y - 2);
  }
  return groundY + height;
}

/** The first solid block at (x, z) going down from `fromY` (up to `depth`), or undefined. */
function surfaceAt(dim, x, z, fromY, depth = 40) {
  for (let y = Math.floor(fromY); y > fromY - depth; y--) {
    const b = safe(() => dim.getBlock({ x: Math.floor(x), y, z: Math.floor(z) }));
    if (b === undefined) return undefined; // unloaded
    if (solid(b)) return y;
  }
  return undefined;
}

function pushOut(e, from, strength, lift) {
  const dx = e.location.x - from.x;
  const dz = e.location.z - from.z;
  const len = Math.hypot(dx, dz) || 1;
  safe(() => e.applyKnockback({ x: (dx / len) * strength, z: (dz / len) * strength }, lift));
}

// ==================================================================================
// WARDEN: SONIC APOCALYPSE
// ==================================================================================

export function sonicApocalypse(dim, ground, p, report, end) {
  const stats = { carved: 0, hits: 0, sculk: 0 };
  const c = { x: Math.floor(ground.x), y: Math.floor(ground.y), z: Math.floor(ground.z) };
  const top = c.y + 48;
  // Charge: a thin sonic line finds the target, the Warden's heartbeat and charge.
  sound(dim, "mob.warden.roar", c, 10, 0.7);
  let k = 0;
  const charge = system.runInterval(() => {
    for (let y = top; y > c.y; y -= 3) particle(dim, "minecraft:sculk_soul_particle", { x: c.x + 0.5, y, z: c.z + 0.5 });
    if (k % 10 === 0) sound(dim, "mob.warden.heartbeat", c, 10, 0.6 + k / 60);
    if (k === p.charge - 15) sound(dim, "mob.warden.sonic_charge", c, 12, 0.8);
    if (++k >= p.charge) {
      system.clearRun(charge);
      pulse(0);
    }
  }, 1);

  function pulse(n) {
    // The beam: sonic rings all the way down, through anything.
    for (let y = top; y >= c.y - p.boreDepth; y -= 2) particle(dim, "minecraft:sonic_explosion", { x: c.x + 0.5, y, z: c.z + 0.5 });
    sound(dim, "mob.warden.sonic_boom", c, 16, 0.7);
    safe(() => dim.runCommand(`camerashake add @a[x=${c.x},y=${c.y},z=${c.z},r=${p.radius * 3}] 1.5 1.5 positional`));
    // Bore: the beam goes through terrain, deeper with every pulse.
    const depth = Math.round((p.boreDepth * (n + 1)) / p.pulses);
    const r = p.beamRadius;
    for (let dx = -Math.ceil(r); dx <= r; dx++) {
      for (let dz = -Math.ceil(r); dz <= r; dz++) {
        if (dx * dx + dz * dz > r * r) continue;
        for (let y = c.y + p.boreHeight; y >= c.y - depth; y--) if (carve(dim, { x: c.x + dx, y, z: c.z + dz })) stats.carved++;
      }
    }
    // Shockwave: a ring that grows to the full radius over `p.waveTicks`.
    const hit = new Set();
    let step = 0;
    let prev = 0;
    const wave = system.runInterval(() => {
      const rad = (p.radius * ++step) / p.waveTicks;
      // Rings of sonic rings, flat on the ground.
      const around = Math.max(8, Math.floor(rad * 1.5));
      for (let i = 0; i < around; i++) {
        const a = (i / around) * Math.PI * 2;
        particle(dim, i % 2 ? "minecraft:sonic_explosion" : "minecraft:sculk_soul_particle", { x: c.x + 0.5 + Math.cos(a) * rad, y: c.y + 1, z: c.z + 0.5 + Math.sin(a) * rad });
      }
      // Everyone the ring passes: damage (less further out), thrown away and up, Darkness.
      for (const e of living(dim, c, rad + 1)) {
        if (hit.has(e.id)) continue;
        hit.add(e.id);
        const d = Math.hypot(e.location.x - c.x, e.location.z - c.z);
        const fall = Math.max(0.25, 1 - d / (p.radius + 1));
        safe(() => e.applyDamage(Math.round(p.damage * fall), { cause: "sonicBoom" }));
        pushOut(e, c, p.knockback * fall + 0.4, p.lift * fall + 0.2);
        safe(() => e.addEffect("minecraft:darkness", p.darknessSeconds * 20, { amplifier: 0, showParticles: true }));
        stats.hits++;
      }
      // Shatter the ground the ring crosses (most near the middle).
      const shatterTo = p.radius * p.shatterReach;
      if (rad <= shatterTo) {
        for (let x = -Math.ceil(rad); x <= rad; x++) {
          for (let z = -Math.ceil(rad); z <= rad; z++) {
            const d = Math.hypot(x, z);
            if (d <= prev || d > rad) continue;
            const chance = p.shatterChance * (1 - d / (shatterTo + 1));
            if (Math.random() > chance) continue;
            const sy = surfaceAt(dim, c.x + x, c.z + z, c.y + 6, 14);
            if (sy === undefined) continue;
            const layers = 1 + (Math.random() < chance ? 1 : 0) + (d < shatterTo / 2 ? 1 : 0);
            for (let l = 0; l < layers; l++) if (carve(dim, { x: c.x + x, y: sy - l, z: c.z + z })) stats.carved++;
            // The rim of the hole is left scarred with sculk.
            if (Math.random() < p.sculkChance) {
              const below = safe(() => dim.getBlock({ x: c.x + x, y: sy - layers, z: c.z + z }));
              if (solid(below) && !UNBREAKABLE.has(below.typeId) && safe(() => (below.setType("minecraft:sculk"), true))) stats.sculk++;
            }
          }
        }
      }
      prev = rad;
      if (step >= p.waveTicks) {
        system.clearRun(wave);
        if (n + 1 < p.pulses) system.runTimeout(() => pulse(n + 1), p.pulseEvery);
        else {
          report(`§b${p.pulses} sonic pulses: ${stats.hits} hits, ${stats.carved} blocks shattered.`);
          lastResult.warden = { ...stats };
          end();
        }
      }
    }, 1);
  }
}

// ==================================================================================
// WITHER: APOCALYPSE BOMBARDMENT
// ==================================================================================

/** skull entity id -> what its strike needs when it lands */
const skulls = new Map();

function onSkullHit(projectile, location, dim) {
  const id = safe(() => projectile.id);
  const s = id && skulls.get(id);
  if (!s) return;
  skulls.delete(id);
  s.stats.impacts++;
  const at = { x: Math.floor(location.x), y: Math.floor(location.y), z: Math.floor(location.z) };
  // This skull's own blast, where it really hit. (The vanilla skull's built-in
  // explosion barely scratches the ground, so each one gets a real explosion.)
  if (safe(() => dim.createExplosion(location, s.p.power, { breaksBlocks: true, causesFire: false, allowUnderwater: true }))) s.stats.blasts++;
  // After the skull's own explosion: crumble a ragged ring so no two craters match.
  system.runTimeout(() => {
    const p = s.p;
    const r = p.crumbleRadius;
    for (let x = -r; x <= r; x++) {
      for (let y = -r; y <= 1; y++) {
        for (let z = -r; z <= r; z++) {
          const d = Math.hypot(x, y * 1.4, z);
          if (d > r + 0.5 || Math.random() > p.crumble * (1 - d / (r + 1.5))) continue;
          if (carve(dim, { x: at.x + x, y: at.y + y, z: at.z + z })) s.stats.crumbled++;
        }
      }
    }
    // Withered: everyone caught near the blast.
    for (const e of living(dim, at, p.witherRadius)) {
      safe(() => e.addEffect("minecraft:wither", p.witherSeconds * 20, { amplifier: p.witherLevel, showParticles: true }));
      s.stats.withered++;
    }
    for (let i = 0; i < 6; i++) {
      particle(dim, "minecraft:large_explosion", { x: at.x + Math.random() * 2 - 1, y: at.y + 1 + Math.random() * 2, z: at.z + Math.random() * 2 - 1 });
      particle(dim, "minecraft:soul_particle", { x: at.x + Math.random() * 3 - 1.5, y: at.y + 1 + Math.random() * 3, z: at.z + Math.random() * 3 - 1.5 });
    }
    particle(dim, "minecraft:campfire_tall_smoke_particle", { x: at.x + 0.5, y: at.y + 1, z: at.z + 0.5 });
    if (Math.random() < 0.3) sound(dim, "mob.wither.hurt", at, 4, 0.6);
  }, 1);
}

world.afterEvents.projectileHitBlock.subscribe((ev) => {
  if (!skulls.size) return;
  onSkullHit(ev.projectile, ev.location, ev.dimension);
});
world.afterEvents.projectileHitEntity.subscribe((ev) => {
  if (!skulls.size) return;
  onSkullHit(ev.projectile, ev.location, ev.dimension);
});

export function witherBombardment(dim, ground, p, report, end) {
  const stats = { spawned: 0, shot: 0, impacts: 0, blasts: 0, crumbled: 0, withered: 0, error: "" };
  sound(dim, "mob.wither.spawn", ground, 12, 0.8);
  let w = 0;
  const run = system.runInterval(() => {
    // A wave: every skull from its own point in the sky, on its own path.
    for (let i = 0; i < p.perWave; i++) {
      const a = Math.random() * Math.PI * 2;
      const dist = Math.sqrt(Math.random()) * p.radius;
      const aimAt = { x: ground.x + Math.cos(a) * dist, y: ground.y, z: ground.z + Math.sin(a) * dist };
      const sx = aimAt.x + (Math.random() - 0.5) * p.spread;
      const sz = aimAt.z + (Math.random() - 0.5) * p.spread;
      const from = { x: sx, y: openSkyY(dim, sx, sz, ground.y, p.height + Math.random() * 8), z: sz };
      let e;
      try {
        e = dim.spawnEntity(/** @type {any} */ (p.entity), from);
        stats.spawned++;
      } catch (err) {
        stats.error ||= String(err);
      }
      if (!e) continue;
      skulls.set(e.id, { p, stats });
      const dx = aimAt.x - from.x;
      const dy = aimAt.y - from.y;
      const dz = aimAt.z - from.z;
      const len = Math.hypot(dx, dy, dz) || 1;
      const speed = p.speed * (0.85 + Math.random() * 0.3);
      try {
        e.getComponent("minecraft:projectile").shoot({ x: (dx / len) * speed, y: (dy / len) * speed, z: (dz / len) * speed });
        stats.shot++;
      } catch (err) {
        stats.error ||= `shoot: ${err}`;
        safe(() => e.applyImpulse({ x: (dx / len) * speed, y: (dy / len) * speed, z: (dz / len) * speed }));
      }
      particle(dim, "minecraft:soul_particle", from);
    }
    sound(dim, "mob.wither.shoot", { ...ground, y: ground.y + 12 }, 10, 0.7 + Math.random() * 0.3);
    if (++w >= p.waves) {
      system.clearRun(run);
      // Give the last skulls time to land before reporting.
      system.runTimeout(() => {
        const total = p.waves * p.perWave;
        report(
          stats.shot === total
            ? `§a${stats.shot} skulls fired, ${stats.impacts} hit and exploded.`
            : `§c${stats.shot}/${total} skulls fired.§r${stats.error ? ` §7Game said: ${stats.error}` : ""}`
        );
        lastResult.wither = { ...stats };
        end();
      }, 80);
    }
  }, p.every);
}

// ==================================================================================
// ELDER GUARDIAN: ANCIENT OCEANIC STRIKE
// ==================================================================================

const PRISMARINE = ["minecraft:prismarine", "minecraft:dark_prismarine", "minecraft:prismarine_bricks"];

export function oceanicStrike(dim, ground, p, report, end) {
  const stats = { beams: 0, hits: 0, carved: 0, stained: 0, cursed: 0, ghosts: 0 };
  const c = { x: ground.x, y: ground.y, z: ground.z };
  // The elder guardian's curse: its ghost and its cry for everyone in the zone.
  sound(dim, "mob.elderguardian.curse", c, 16, 1);
  for (const pl of safe(() => dim.getPlayers({ location: c, maxDistance: p.radius * 2 })) ?? []) {
    safe(() => pl.playSound("mob.elderguardian.curse", { volume: 1 }));
    if (safe(() => pl.dimension.spawnEntity(/** @type {any} */ ("minecraft:elder_guardian_ghost"), { ...pl.location, y: pl.location.y + 1 }))) stats.ghosts++;
    stats.cursed++;
  }
  let w = 0;
  const waves = system.runInterval(() => {
    // Lock on: living things first, then open ground, each beam its own spot.
    const targets = living(dim, c, p.radius).sort(() => Math.random() - 0.5).slice(0, Math.ceil(p.beamsPerWave / 2)).map((e) => ({ x: e.location.x, z: e.location.z }));
    while (targets.length < p.beamsPerWave) {
      const a = Math.random() * Math.PI * 2;
      const d = Math.sqrt(Math.random()) * p.radius;
      targets.push({ x: c.x + Math.cos(a) * d, z: c.z + Math.sin(a) * d });
    }
    targets.forEach((t, i) => system.runTimeout(() => beam(t), i * 3));
    if (++w >= p.waves) {
      system.clearRun(waves);
      system.runTimeout(() => {
        report(`§3${stats.beams} guardian beams: ${stats.hits} hits, ${stats.carved + stats.stained} blocks scorched.`);
        lastResult.guardian = { ...stats };
        end();
      }, p.charge + p.beamsPerWave * 3 + 10);
    }
  }, p.every);

  function beam(t) {
    const fromY = openSkyY(dim, t.x, t.z, c.y, 40);
    const sy = surfaceAt(dim, t.x, t.z, fromY - 1, 50);
    if (sy === undefined) return;
    const hitAt = { x: Math.floor(t.x) + 0.5, y: sy + 1, z: Math.floor(t.z) + 0.5 };
    const sky = { x: hitAt.x, y: fromY + 30, z: hitAt.z };
    // Warm-up: a thin flickering line and the guardian's charging whine.
    sound(dim, "mob.guardian.attack", hitAt, 8, 0.8);
    let k = 0;
    const warm = system.runInterval(() => {
      if (k % 2 === 0) for (let y = sky.y; y > hitAt.y; y -= 2.5) particle(dim, "minecraft:blue_flame_particle", { x: hitAt.x, y, z: hitAt.z });
      if (++k >= p.charge) {
        system.clearRun(warm);
        fire();
      }
    }, 1);

    function fire() {
      stats.beams++;
      // The beam itself: a thick column of ocean light.
      for (let y = sky.y; y > hitAt.y; y -= 1.5) {
        particle(dim, "minecraft:conduit_particle", { x: hitAt.x, y, z: hitAt.z });
        particle(dim, "minecraft:blue_flame_particle", { x: hitAt.x + 0.6, y, z: hitAt.z });
        particle(dim, "minecraft:blue_flame_particle", { x: hitAt.x - 0.6, y, z: hitAt.z });
        particle(dim, "minecraft:blue_flame_particle", { x: hitAt.x, y, z: hitAt.z + 0.6 });
        particle(dim, "minecraft:blue_flame_particle", { x: hitAt.x, y, z: hitAt.z - 0.6 });
      }
      // The burst: a ring of blue energy and bubbles.
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2;
        particle(dim, "minecraft:blue_flame_particle", { x: hitAt.x + Math.cos(a) * p.beamRadius, y: hitAt.y + 0.3, z: hitAt.z + Math.sin(a) * p.beamRadius });
        particle(dim, "minecraft:bubble_column_up_particle", { x: hitAt.x + Math.cos(a) * 1.5, y: hitAt.y + 0.5, z: hitAt.z + Math.sin(a) * 1.5 });
      }
      particle(dim, "minecraft:conduit_attack_emitter", hitAt);
      sound(dim, "mob.elderguardian.hit", hitAt, 8, 0.6);
      sound(dim, "mob.guardian.flop", hitAt, 6, 0.5);
      // Its own damage: everyone near this impact, less further out.
      for (const e of living(dim, hitAt, p.beamRadius)) {
        const d = Math.hypot(e.location.x - hitAt.x, e.location.z - hitAt.z);
        const dmg = Math.max(2, Math.round(p.damage * (1 - d / (p.beamRadius + 1))));
        safe(() => e.applyDamage(dmg, { cause: "magic" }));
        pushOut(e, hitAt, p.knock, 0.3);
        stats.hits++;
      }
      for (const e of living(dim, hitAt, p.beamRadius * 2)) {
        safe(() => e.addEffect("minecraft:mining_fatigue", p.fatigueSeconds * 20, { amplifier: p.fatigueLevel, showParticles: true }));
      }
      // The ground: a small burnt hole, ringed with prismarine.
      const fx = Math.floor(hitAt.x);
      const fz = Math.floor(hitAt.z);
      for (let x = -1; x <= 1; x++) for (let z = -1; z <= 1; z++) if (Math.abs(x) + Math.abs(z) <= 1 && carve(dim, { x: fx + x, y: sy, z: fz + z })) stats.carved++;
      const ring = p.stainRadius;
      for (let x = -ring; x <= ring; x++) {
        for (let z = -ring; z <= ring; z++) {
          const d = Math.hypot(x, z);
          if (d > ring || Math.random() > 0.75 - d / (ring * 2)) continue;
          const y = surfaceAt(dim, fx + x, fz + z, sy + 2, 6);
          if (y === undefined) continue;
          const b = safe(() => dim.getBlock({ x: fx + x, y, z: fz + z }));
          if (!solid(b) || UNBREAKABLE.has(b.typeId) || b.typeId.startsWith("orbital:") || PRISMARINE.includes(b.typeId)) continue;
          const to = d < 1.5 ? "minecraft:sea_lantern" : PRISMARINE[Math.floor(Math.random() * PRISMARINE.length)];
          if (safe(() => (b.setType(to), true))) stats.stained++;
        }
      }
    }
  }
}

/** What each strike last did (for the /scriptevent status and the smoke test). */
export const lastResult = { warden: null, wither: null, guardian: null };
