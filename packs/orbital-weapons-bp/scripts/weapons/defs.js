// Weapon definitions (pure data, unit-tested). Every payload uses REAL game
// mechanics: real projectiles (summonable copies of the vanilla wither skull,
// dragon fireball and ender pearl, with Mojang's own on-hit behaviour, because
// the vanilla ones can't be spawned by scripts) shot with the projectile component, real lingering potions from drop pods,
// real damage (applyDamage) and real status effects (addEffect).

export const WEAPON_DEFS = {
  wither: {
    label: "WITHER CANNON",
    blurb: "APOCALYPSE BOMBARDMENT: waves of real wither skulls, each blasting its own crater.",
    particle: "minecraft:soul_particle",
    muzzleParticle: "minecraft:soul_particle",
    beamParticle: "minecraft:soul_particle",
    chargeSound: "mob.wither.ambient",
    fireSound: "mob.wither.shoot",
    minDistance: 96,
    cooldownSeconds: 10,
    // waves x perWave skulls (80); power = each skull's explosion (TNT is 4).
    payload: {
      kind: "wither", entity: "orbital:wither_skull", waves: 8, perWave: 10, every: 12, height: 44, spread: 10, speed: 1.4,
      radius: 24, power: 3, crumble: 0.5, crumbleRadius: 3, witherRadius: 5, witherSeconds: 12, witherLevel: 1,
    },
    field: null,
    potions: [],
  },
  guardian: {
    label: "ELDER GUARDIAN CANNON",
    blurb: "ANCIENT OCEANIC STRIKE: waves of guardian lasers, the elder guardian's curse.",
    particle: "minecraft:blue_flame_particle",
    muzzleParticle: "minecraft:blue_flame_particle",
    beamParticle: "minecraft:blue_flame_particle",
    chargeSound: "mob.guardian.ambient",
    fireSound: "mob.elderguardian.curse",
    minDistance: 96,
    cooldownSeconds: 10,
    payload: {
      kind: "guardian", waves: 5, beamsPerWave: 5, every: 26, charge: 14, radius: 22, beamRadius: 4, damage: 10, knock: 0.8,
      fatigueLevel: 2, fatigueSeconds: 60, stainRadius: 3,
    },
    field: null,
    potions: [],
  },
  dragon: {
    label: "ENDER DRAGON CANNON",
    blurb: "Real dragon fireballs fall from the sky and leave real dragon's breath.",
    particle: "minecraft:dragon_breath_trail",
    muzzleParticle: "minecraft:portal_reverse_particle",
    beamParticle: "minecraft:dragon_breath_trail",
    chargeSound: "mob.enderdragon.growl",
    fireSound: "mob.enderdragon.growl",
    minDistance: 96,
    payload: {
      kind: "projectiles", entity: "orbital:dragon_fireball", volleys: 4, perVolley: 4, every: 15, height: 45, speed: 1.2,
      radius: 12, sound: "mob.enderdragon.flap", gust: true, label: "dragon fireballs",
    },
    field: { field: [["minecraft:levitation", 0], ["minecraft:weakness", 0]], radius: 12, seconds: 6, fieldSeconds: 2 },
    potions: ["minecraft:strong_harming", "minecraft:strong_harming"],
  },
  warden: {
    label: "WARDEN SONIC CANNON",
    blurb: "SONIC APOCALYPSE: a sonic beam through the ground, shockwaves, total darkness.",
    particle: "minecraft:sculk_soul_particle",
    muzzleParticle: "minecraft:sonic_explosion",
    beamParticle: "minecraft:sonic_explosion",
    chargeSound: "mob.warden.heartbeat",
    fireSound: "mob.warden.sonic_boom",
    minDistance: 96,
    cooldownSeconds: 10,
    payload: {
      kind: "warden", pulses: 3, charge: 40, pulseEvery: 24, waveTicks: 12, radius: 18, damage: 20, knockback: 2.6, lift: 0.9,
      darknessSeconds: 20, beamRadius: 2.5, boreHeight: 8, boreDepth: 12, shatterReach: 0.7, shatterChance: 0.6, sculkChance: 0.25,
    },
    field: null,
    potions: [],
  },
  pearl: {
    label: "ORBITAL PEARL CANNON",
    blurb: "Fires a real ender pearl from orbit onto the target: you land where it lands.",
    particle: "minecraft:portal_reverse_particle",
    muzzleParticle: "minecraft:portal_reverse_particle",
    beamParticle: "minecraft:portal_reverse_particle",
    chargeSound: "mob.endermen.portal",
    fireSound: "mob.endermen.portal",
    minDistance: 16,
    payload: { kind: "pearl", height: 40, speed: 1.5 },
    field: null,
    potions: [],
  },
  rift: {
    label: "OMEGA RIFT CANNON",
    blurb: "Tears reality open: the target becomes the Nether, and the Nether's mobs come through.",
    particle: "minecraft:basic_flame_particle",
    muzzleParticle: "minecraft:lava_particle",
    beamParticle: "minecraft:basic_flame_particle",
    chargeSound: "mob.ghast.moan",
    fireSound: "mob.ghast.scream",
    minDistance: 96,
    payload: { kind: "rift" },
    field: null,
    potions: [],
  },
};

/** Sequence timeline for the weapon facilities (ticks). */
export const WEAPON_TIMELINE = { acquire: 0, drain: 60, align: 160, open: 240, fire: 280, payload: 320 };
/** Fired from the detonator or the target computer: the same show, squeezed into about a second. */
export const QUICK_TIMELINE = { acquire: 0, drain: 2, align: 4, open: 6, fire: 10, payload: 20 };

/** Random points in a disc (deterministic when `rand` is given). */
export function scatter(center, radius, n, rand = Math.random) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const a = rand() * Math.PI * 2;
    const d = Math.sqrt(rand()) * radius;
    out.push({ x: center.x + d * Math.cos(a), y: center.y, z: center.z + d * Math.sin(a) });
  }
  return out;
}

/** Velocity that sends a projectile from `from` towards `to` at `speed` blocks/tick. */
export function aim(from, to, speed) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dz = to.z - from.z;
  const len = Math.hypot(dx, dy, dz) || 1;
  return { x: (dx / len) * speed, y: (dy / len) * speed, z: (dz / len) * speed };
}
