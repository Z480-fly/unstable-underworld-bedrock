// Soul Keepers on-hit effects (v1.1.0).
// Bedrock does not apply a custom mob's weapon enchantments: a Bruiser's Fire Aspect
// sword and an Archer's Flame bow never set anyone alight, and a projectile's
// definition_event cannot wither its target. So the effects are applied here.
import { world, system } from "@minecraft/server";

const BRUISER = "soulkeepers:soul_keeper_zombie";
const ARCHER = "soulkeepers:soul_keeper_skeleton";
const BLAZE = "soulkeepers:ashen_blaze";
const SKULL = "soulkeepers:wither_skull";

const FIRE_ASPECT_SECONDS = 8; // Fire Aspect II
const FLAME_SECONDS = 5;       // Flame
const WITHER_TICKS = 120;      // 6 s of Wither II: gets through armor, like a real wither skull

// Set alight on the next tick: a fire set inside the hurt event does not stick.
function burn(target, seconds) {
  system.run(() => { try { if (target?.isValid) target.setOnFire(seconds, true); } catch { /* fire-immune or gone */ } });
}
function wither(target) {
  try { if (target?.isValid) target.addEffect("wither", WITHER_TICKS, { amplifier: 1 }); } catch {}
}
const isKeeper = (e) => e?.isValid && e.typeId.startsWith("soulkeepers:");

// Every Keeper hit, melee or projectile, arrives here with the shooter named.
world.afterEvents.entityHurt.subscribe(({ hurtEntity, damageSource, damage }) => {
  if (damage <= 0 || isKeeper(hurtEntity)) return;
  const attacker = damageSource.damagingEntity;
  if (!attacker?.isValid) return;
  const cause = String(damageSource.cause);
  if (cause === "fireTick" || cause === "fire" || cause === "wither") return;
  let projectile;
  try { projectile = damageSource.damagingProjectile?.typeId; } catch {}
  switch (attacker.typeId) {
    case BRUISER: burn(hurtEntity, FIRE_ASPECT_SECONDS); break;      // Fire Aspect II
    case ARCHER: burn(hurtEntity, FLAME_SECONDS); break;             // Flame
    case BLAZE:
      if (projectile === SKULL || cause === "projectile") { wither(hurtEntity); burn(hurtEntity, 3); }
      else burn(hurtEntity, 4);
      break;
  }
});

// A skull that names no shooter still withers.
world.afterEvents.projectileHitEntity.subscribe((ev) => {
  let projectile;
  try { projectile = ev.projectile?.typeId; } catch {}
  if (projectile !== SKULL) return;
  const target = ev.getEntityHit()?.entity;
  if (target && !isKeeper(target)) wither(target);
});

// Flame bow look: an Archer's arrows leave the bow burning.
world.afterEvents.entitySpawn.subscribe(({ entity }) => {
  if (entity?.typeId !== "minecraft:arrow") return;
  system.run(() => {
    try {
      if (!entity.isValid) return;
      const shooter = entity.getComponent("minecraft:projectile")?.owner;
      const archer = shooter?.typeId === ARCHER ||
        entity.dimension.getEntities({ type: ARCHER, location: entity.location, maxDistance: 3 }).length > 0;
      if (archer) entity.setOnFire(20, false);
    } catch {}
  });
});

// A Sharpness V netherite sword hits for 7.5 hearts on Normal: two swings would kill a
// player in no armor. Weakness II takes the edge off so a kid in the starter kit
// survives three, while the sword itself stays the real Sharpness V / Fire Aspect II.
const BRUISER_WEAKNESS = 1; // amplifier: Weakness II
function soften(e) {
  try { if (e?.isValid && e.typeId === BRUISER) e.addEffect("weakness", 20 * 40, { amplifier: BRUISER_WEAKNESS, showParticles: false }); } catch {}
}
world.afterEvents.entitySpawn.subscribe(({ entity }) => soften(entity));
system.runInterval(() => {
  for (const name of ["overworld", "nether", "the_end"]) {
    try { for (const e of world.getDimension(name).getEntities({ type: BRUISER })) soften(e); } catch {}
  }
}, 20 * 20);
