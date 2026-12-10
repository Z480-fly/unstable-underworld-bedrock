// Weapon definitions (pure data, unit-tested). Every payload uses REAL game
// mechanics: real projectiles (summonable copies of the vanilla wither skull,
// dragon fireball and ender pearl, with Mojang's own on-hit behaviour, because
// the vanilla ones can't be spawned by scripts) shot with the projectile component, real lingering potions from drop pods,
// real damage (applyDamage) and real status effects (addEffect).

export const WEAPON_DEFS = {
  wither: {
    label: "WITHER CANNON",
    blurb: "Rains real blue wither skulls from orbit, then a wither field.",
    particle: "minecraft:soul_particle",
    muzzleParticle: "minecraft:soul_particle",
    beamParticle: "minecraft:soul_particle",
    chargeSound: "mob.wither.ambient",
    fireSound: "mob.wither.shoot",
    minDistance: 96,
    payload: {
      kind: "projectiles", entity: "orbital:wither_skull", volleys: 8, perVolley: 6, every: 10, height: 38, speed: 1.6,
      radius: 14, sound: "mob.wither.shoot", label: "wither skulls",
    },
    field: { field: [["minecraft:wither", 1], ["minecraft:weakness", 0], ["minecraft:slowness", 0]], radius: 14, seconds: 15, fieldSeconds: 6 },
    potions: ["minecraft:wither", "minecraft:wither", "minecraft:long_weakness"],
  },
  guardian: {
    label: "ELDER GUARDIAN CANNON",
    blurb: "Calls down the elder guardian's curse: mining fatigue, guardian beams, slowness.",
    particle: "minecraft:blue_flame_particle",
    muzzleParticle: "minecraft:blue_flame_particle",
    beamParticle: "minecraft:blue_flame_particle",
    chargeSound: "mob.guardian.ambient",
    fireSound: "mob.elderguardian.curse",
    minDistance: 96,
    payload: { kind: "beams", shots: 24, every: 10, damage: 3, cause: "magic", radius: 16, sound: "mob.guardian.attack" },
    field: {
      field: [["minecraft:mining_fatigue", 2], ["minecraft:slowness", 1], ["minecraft:weakness", 0]],
      radius: 16, seconds: 20, fieldSeconds: 300,
    },
    potions: ["minecraft:strong_slowness", "minecraft:long_weakness"],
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
    blurb: "A barrage of sonic booms that ignore cover, in total darkness.",
    particle: "minecraft:sculk_soul_particle",
    muzzleParticle: "minecraft:sonic_explosion",
    beamParticle: "minecraft:sonic_explosion",
    chargeSound: "mob.warden.heartbeat",
    fireSound: "mob.warden.sonic_boom",
    minDistance: 96,
    payload: { kind: "sonic", shots: 12, every: 10, damage: 10, cause: "sonicBoom", radius: 16, sound: "mob.warden.sonic_boom" },
    field: { field: [["minecraft:darkness", 0], ["minecraft:slowness", 1], ["minecraft:nausea", 0]], radius: 16, seconds: 15, fieldSeconds: 6 },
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
