// Launch sequence + payloads for the themed weapon facilities.
import { BlockPermutation, Player, system, world } from "@minecraft/server";
import { Swapper, at, dimOf } from "../apocalypse/facility.js";
import { boardCells, discCells, firingSolution, linePoints, stripeCells } from "../apocalypse/geometry.js";
import { applyField, dropPods, particle, shake, warnPlayers } from "../apocalypse/strike.js";
import { QUICK_TIMELINE, WEAPON_DEFS, WEAPON_TIMELINE as TL, aim, scatter } from "./defs.js";
import { WEAPONS } from "./markers.js";
import { riftPayload } from "./rift.js";

const RB = "minecraft:redstone_block";

function safe(fn) {
  try {
    return fn();
  } catch {
    return undefined;
  }
}

/** facility id -> running director */
const running = new Map();

export function isRunning(facility) {
  return running.has(facility.id);
}

export function abortWeapon(facility, reason) {
  const d = running.get(facility.id);
  return d ? d.abort(reason) : false;
}

export class WeaponDirector {
  constructor(facility, target, firer, opts = {}) {
    this.f = facility;
    this.kind = facility.kind;
    this.def = WEAPON_DEFS[this.kind];
    this.M = WEAPONS[this.kind].markers;
    this.theme = WEAPONS[this.kind].theme;
    this.dim = dimOf(facility);
    this.target = target;
    this.targetDim = world.getDimension(target.dim);
    this.firer = firer;
    /** who the orbital pearl delivers */
    this.traveler = opts.traveler ?? firer;
    /** an entity to re-aim at when the payload lands (going to a player who moves) */
    this.follow = opts.follow;
    /** Fired from the detonator or the target computer: fire in a second, no chat. */
    this.quick = !!opts.quick;
    this.TL = this.quick ? QUICK_TIMELINE : TL;
    this.waited = 0;
    this.sw = new Swapper(this.dim);
    this.t = 0;
    this.loops = [];
    this.fired = false;
    this.done = false;
    this.events = [];
    this.digitCache = -1;
    this.main = 0;
  }

  W(local) {
    return at(this.f, local);
  }

  log(e) {
    this.events.push(`${this.t}:${e}`);
  }

  start() {
    running.set(this.f.id, this);
    this.main = system.runInterval(() => this.step(), 1);
    return this;
  }

  every(period, fn) {
    this.loops.push({ period, fn, n: 0 });
  }

  step() {
    const t = this.t;
    const T = this.TL;
    // A quick shot lands as soon as the target's chunk has loaded (up to 15 s).
    if (t === T.payload && !this.targetLoaded() && this.waited++ < 300) return;
    if (t === T.acquire) this.acquire();
    if (t === T.drain) this.drain();
    if (t === T.align) this.align();
    if (t === T.open) this.open();
    if (t === T.fire) this.fire();
    if (t === T.payload) this.payload();
    for (const l of this.loops) if (t % l.period === 0) l.fn(l.n++);
    this.digits(Math.ceil(Math.max(0, T.fire - t) / 20));
    this.t++;
  }

  targetLoaded() {
    return safe(() => this.targetDim.getBlock({ x: this.target.x, y: this.target.y, z: this.target.z })) !== undefined;
  }

  announce(title, sub) {
    if (this.quick) return; // the detonator says "FIRING" once; no countdown chatter
    warnPlayers(this.dim, this.W(this.M.core.center), 140, title, sub);
    if (this.firer?.isValid) {
      safe(() => this.firer.onScreenDisplay.setTitle(title, { subtitle: sub, fadeInDuration: 0, stayDuration: 50, fadeOutDuration: 10 }));
    }
    world.sendMessage(`§5[§d${this.def.label}§5]§r ${title}§r §7${sub}`);
  }

  status(lines) {
    safe(() => this.dim.getBlock(this.W(this.M.statusSign))?.getComponent("minecraft:sign")?.setText(["STATUS", ...lines].slice(0, 4).join("\n")));
  }

  taps(list, on) {
    for (const p of list ?? []) {
      if (on) this.sw.set(this.W(p), RB);
      else this.sw.restore(this.W(p));
    }
  }

  digits(v) {
    if (v === this.digitCache || !this.M.digitsCC) return;
    this.digitCache = v;
    const b = this.M.digitsCC;
    for (const c of boardCells({ origin: this.W(b.origin), right: b.right }, v)) {
      if (c.on) this.sw.set(c, "minecraft:shroomlight");
      else this.sw.restore(c);
    }
  }

  // 1. Acquisition: real redstone on (countdown, sirens, pumps, lockdown doors).
  acquire() {
    this.log("acquire");
    const sol = firingSolution(this.W(this.M.muzzle), this.target);
    this.announce(`§c§l${this.def.label}`, `TARGET ACQUISITION • range ${sol.range} • az ${sol.azimuth}°`);
    this.status([this.def.label.split(" ")[0], "ACQUIRING", "TARGET"]);
    this.taps(this.M.busTaps, true);
    this.taps(this.M.doorTaps, true);
    for (const g of this.M.beaconGlass ?? []) this.sw.set(this.W(g), "minecraft:red_stained_glass");
    this.every(10, (n) => {
      for (const s of this.M.strobes ?? []) {
        if (n % 2 === 0) this.sw.set(this.W(s), this.theme.glow);
        else this.sw.restore(this.W(s));
      }
    });
    this.every(4, () => {
      for (const p of linePoints({ ...this.target, y: this.target.y + 50 }, { ...this.target, y: this.target.y + 1 }, 3)) {
        particle(this.targetDim, "minecraft:redstone_wire_dust_particle", { x: p.x + 0.5, y: p.y, z: p.z + 0.5 });
      }
    });
  }

  // 2. Drain the specimens: beams from every cell into the core, core lights up.
  drain() {
    this.log("drain");
    this.announce("§d§lDRAINING SPECIMENS", "harvesting power from the captives");
    this.status([this.def.label.split(" ")[0], "DRAINING", "SPECIMENS"]);
    const core = this.W(this.M.core.center);
    this.every(4, (n) => {
      for (const cell of this.M.cells) {
        const c = this.W(cell.center);
        for (const p of linePoints({ x: c.x + 0.5, y: c.y + 1.5, z: c.z + 0.5 }, { x: core.x + 0.5, y: core.y + 0.5, z: core.z + 0.5 }, 1.5)) {
          particle(this.dim, this.def.beamParticle, p);
        }
      }
      if (n % 5 === 0) safe(() => this.dim.playSound(this.def.chargeSound, core, { volume: 6, pitch: 0.6 + n / 40 }));
    });
    // The captives are lifted off their feet while they're drained. Real mobs
    // get levitation; the paralyzed ones have no gravity, so they're hoisted
    // and shaken by hand and put back exactly where they were.
    this.captives = [];
    for (const cell of this.M.cells) {
      if (!cell.type) continue;
      const c = this.W(cell.center);
      for (const e of safe(() => this.dim.getEntities({ location: { x: c.x + 0.5, y: c.y + 1, z: c.z + 0.5 }, maxDistance: 3, type: cell.type })) ?? []) {
        if (isParalyzed(e)) this.captives.push({ e, base: { ...e.location }, yaw: safe(() => e.getRotation().y) ?? 0, big: !!cell.big });
        else safe(() => e.addEffect("minecraft:levitation", 80, { amplifier: 0, showParticles: true }));
      }
    }
    this.every(2, (n) => {
      if (n <= 40) this.struggle(n === 40 ? -1 : n);
    });
    const layers = this.M.coreLayers;
    this.every(Math.max(1, Math.floor(90 / layers.length)), (n) => {
      if (n < layers.length) for (const c of layers[n]) this.sw.set(this.W(c), this.theme.core_lit);
    });
    this.every(10, (n) => this.taps(this.M.hydraulicTaps, n % 2 === 0));
  }

  /** One frame of the paralyzed captives' struggle; frame -1 puts them back. */
  struggle(n) {
    for (const c of this.captives ?? []) {
      if (!c.e.isValid) continue;
      const back = n < 0;
      const lift = back ? 0 : Math.min(1, n / 20) * (c.big ? 2 : 0.8);
      const j = back ? 0 : c.big ? 0.25 : 0.1;
      const loc = { x: c.base.x + (Math.random() - 0.5) * j, y: c.base.y + lift + (Math.random() - 0.5) * j, z: c.base.z + (Math.random() - 0.5) * j };
      safe(() => c.e.teleport(loc, { rotation: { x: back ? 0 : (Math.random() - 0.5) * 20, y: c.yaw + (back ? 0 : (Math.random() - 0.5) * 16) } }));
      if (!back && n % 4 === 0) particle(this.dim, this.def.beamParticle, { x: loc.x, y: loc.y + (c.big ? 2 : 1), z: loc.z });
    }
  }

  // 3. Alignment: rotating stripes on the tower.
  align() {
    this.log("align");
    const sol = firingSolution(this.W(this.M.muzzle), this.target);
    this.announce("§b§lORBITAL ALIGNMENT", `azimuth ${sol.azimuth}° • elevation ${sol.elevation}° • locked`);
    this.status([this.def.label.split(" ")[0], "ALIGNING", `AZ ${sol.azimuth}`]);
    const b = this.M.barrel;
    const barrel = { cx: this.W({ x: b.cx, y: 0, z: 0 }).x, cz: this.W({ x: 0, y: 0, z: b.cz }).z, r: b.r,
      stripeRings: b.stripeRings.map((y) => this.W({ x: 0, y, z: 0 }).y) };
    let prev = [];
    this.every(3, (n) => {
      for (const p of prev) this.sw.restore(p);
      prev = stripeCells(barrel, n * 0.3, 3);
      for (const c of prev) this.sw.set(c, this.theme.glow);
    });
  }

  // 4. Open the iris and breech.
  open() {
    this.log("open");
    this.announce("§e§lBLAST DOORS OPENING", "muzzle iris retracting");
    const iris = discCells(this.W(this.M.iris.center), this.M.iris.r);
    const breech = discCells(this.W(this.M.breech.center), this.M.breech.r);
    this.every(2, (n) => {
      for (const c of iris.slice(n * 5, n * 5 + 5)) this.sw.set(c, "minecraft:air");
      for (const c of breech.slice(n * 5, n * 5 + 5)) this.sw.set(c, "minecraft:air");
    });
    if (this.M.riftIgniter) this.igniteGate();
  }

  /**
   * THE RIFT GATE: a redstone block under the igniter dispenser makes it use its
   * flint and steel on the obsidian frame, which lights a real nether portal.
   * If it didn't light (dispenser emptied, frame broken), the script lights it.
   */
  igniteGate() {
    const ig = this.M.riftIgniter;
    this.sw.set(this.W(ig.tap), RB);
    this.announce("§4§lRIFT GATE IGNITION", "flint and steel, obsidian, and a hole in the world");
    system.runTimeout(() => {
      if (this.done) return;
      const portal = this.M.riftPortal.map((p) => this.W(p));
      const lit = safe(() => this.dim.getBlock(portal[0])?.typeId) === "minecraft:portal";
      if (!lit) {
        for (const p of portal) safe(() => this.dim.getBlock(p)?.setPermutation(BlockPermutation.resolve("minecraft:portal", { portal_axis: "x" })));
      }
      this.log(lit ? "gate:redstone" : "gate:script");
      const mid = portal[Math.floor(portal.length / 2)];
      safe(() => this.dim.playSound("mob.ghast.scream", mid, { volume: 12, pitch: 0.5 }));
      for (let i = 0; i < 30; i++) particle(this.dim, "minecraft:portal_reverse_particle", { x: mid.x + (Math.random() - 0.5) * 6, y: mid.y + (Math.random() - 0.5) * 8, z: mid.z + 0.5 });
    }, 10);
  }

  /** Close the Rift Gate (a real portal stays lit until its blocks are removed). */
  closeGate() {
    if (!this.M.riftPortal) return;
    for (const p of this.M.riftPortal) {
      const b = safe(() => this.dim.getBlock(this.W(p)));
      if (b && /portal|fire/.test(b.typeId)) safe(() => b.setType("minecraft:air"));
    }
  }

  // 5. Fire.
  fire() {
    this.fired = true;
    this.log("fire");
    this.announce(`§4§l>>> ${this.def.label} FIRES <<<`, this.def.blurb);
    this.status([this.def.label.split(" ")[0], "FIRED", ""]);
    let k = 0;
    const pins = system.runInterval(() => {
      this.taps(this.M.fireworkTaps, k % 2 === 0);
      if (++k >= 6) {
        system.clearRun(pins);
        this.taps(this.M.fireworkTaps, false);
      }
    }, 5);
    const muzzle = this.W(this.M.muzzle);
    for (let i = 0; i < 20; i++) particle(this.dim, this.def.muzzleParticle, { x: muzzle.x + 0.5, y: muzzle.y + i * 2, z: muzzle.z + 0.5 });
    particle(this.dim, "minecraft:huge_explosion_emitter", muzzle);
    safe(() => this.dim.playSound(this.def.fireSound, muzzle, { volume: 12, pitch: 0.6 }));
    shake(this.dim, muzzle, 160, 1.2, 2);
  }

  // 6. The payload at the target.
  payload() {
    this.log("payload");
    const done = () => this.finish();
    if (this.follow?.isValid) {
      const l = this.follow.location;
      this.target = { dim: this.follow.dimension.id, x: Math.floor(l.x), y: Math.floor(l.y), z: Math.floor(l.z) };
      this.targetDim = this.follow.dimension;
    }
    const t = this.target;
    const td = this.targetDim;
    const ground = t.surface ? standOn(td, t) : groundOf(td, t);
    warnPlayers(td, ground, 96, "§c§l⚠ INCOMING ⚠", `§e${this.def.label}`);
    const p = this.def.payload;
    if (p.kind === "pearl") return pearlStrike(this, ground, done);
    if (p.kind === "rift") return riftPayload(td, ground, (msg) => this.report(msg), done);
    if (this.def.potions.length) dropPods(td, ground, { potions: this.def.potions });
    let ends = 1 + (this.def.field ? 1 : 0);
    const end = () => {
      if (--ends === 0) done();
    };
    if (this.def.field) fieldFor(td, ground, this.def, end);
    if (p.kind === "projectiles") projectileRain(td, ground, p, end, (msg) => this.report(msg));
    else if (p.kind === "beams") guardianBeams(td, ground, p, this.def, end);
    else if (p.kind === "sonic") sonicBarrage(td, ground, p, end);
    else end();
  }

  /** Tell the firer what the payload really did (so nothing fails silently). */
  report(msg) {
    this.log(`report:${msg}`);
    const text = `§5[§d${this.def.label}§5]§r ${msg}`;
    if (this.quick && this.firer?.isValid) return void safe(() => this.firer.onScreenDisplay.setActionBar(text));
    if (this.firer?.isValid) safe(() => this.firer.sendMessage(text));
    else world.sendMessage(text);
  }

  cleanup() {
    this.closeGate();
    this.struggle(-1);
    this.captives = [];
    system.clearRun(this.main);
    this.loops = [];
    this.sw.restoreAll();
    running.delete(this.f.id);
  }

  finish() {
    if (this.done) return;
    this.done = true;
    this.log("finish");
    this.cleanup();
    this.status([this.def.label.split(" ")[0], "COMPLETE", "STANDING DOWN"]);
    if (!this.quick) world.sendMessage(`§5[§d${this.def.label}§5]§r Strike complete.`);
  }

  abort(reason = "ABORTED") {
    if (this.fired || this.done) return false;
    this.done = true;
    this.log("abort");
    this.cleanup();
    this.status([this.def.label.split(" ")[0], reason, ""]);
    world.sendMessage(`§5[§d${this.def.label}§5]§r §e${reason}§r: launch cancelled.`);
    return true;
  }
}

/** Our AI-less captive mobs (orbital:captive_*). */
export function isParalyzed(e) {
  return typeof e?.typeId === "string" && e.typeId.startsWith("orbital:captive_");
}

/**
 * A safe place to stand at column t.x, t.z: the highest solid block with two
 * free blocks above it, searched down from the top (below the roof in the Nether).
 */
export function standOn(dim, t) {
  const range = safe(() => dim.heightRange) ?? { min: -64, max: 320 };
  // `t.cap`: search down from here instead (under the Underworld's glass sky canopy).
  const start = typeof t.cap === "number" ? Math.min(t.cap, range.max - 2) : dim.id === "minecraft:nether" ? 120 : range.max - 2;
  const free = (y) => {
    const b = safe(() => dim.getBlock({ x: t.x, y, z: t.z }));
    return b !== undefined && (b.isAir || b.typeId === "minecraft:air");
  };
  for (let y = start; y > range.min; y--) {
    const b = safe(() => dim.getBlock({ x: t.x, y, z: t.z }));
    if (!b || b.isAir || b.typeId === "minecraft:air" || b.isLiquid) continue;
    if (free(y + 1) && free(y + 2)) return { x: t.x + 0.5, y: y + 1, z: t.z + 0.5 };
  }
  return { x: t.x + 0.5, y: dim.id === "minecraft:nether" ? 64 : 100, z: t.z + 0.5 };
}

function groundOf(dim, t) {
  if (typeof t.cap === "number") return standOn(dim, t);
  const top = safe(() => dim.getTopmostBlock({ x: t.x, z: t.z }));
  const y = top && top.y <= t.y + 20 ? top.y + 1 : t.y + 1;
  return { x: t.x + 0.5, y, z: t.z + 0.5 };
}

function fieldFor(dim, ground, def, end) {
  const m = { ...def.field };
  let s = 0;
  const run = system.runInterval(() => {
    applyField(dim, ground, m);
    for (let k = 0; k < 12; k++) {
      const p = scatter(ground, m.radius, 1)[0];
      particle(dim, def.particle, { ...p, y: ground.y + 1 + Math.random() * 6 });
    }
    if (++s >= m.seconds) {
      system.clearRun(run);
      end();
    }
  }, 20);
}

/** Real projectiles (wither skulls, dragon fireballs) shot down at the zone. */
/** @param {(msg: string) => void} [report] */
function projectileRain(dim, ground, p, end, report = (msg) => {}) {
  let v = 0;
  const stats = { spawned: 0, shot: 0, error: "" };
  const run = system.runInterval(() => {
    for (const aimAt of scatter(ground, p.radius, p.perVolley)) {
      const from = { x: aimAt.x + (Math.random() - 0.5) * 6, y: ground.y + p.height, z: aimAt.z + (Math.random() - 0.5) * 6 };
      let e;
      try {
        e = dim.spawnEntity(/** @type {any} */ (p.entity), from);
        stats.spawned++;
      } catch (err) {
        stats.error ||= String(err);
      }
      if (e) {
        const vel = aim(from, aimAt, p.speed);
        try {
          e.getComponent("minecraft:projectile").shoot(vel);
          stats.shot++;
        } catch (err) {
          // No projectile component to shoot with: push it instead, so it still falls on the zone.
          stats.error ||= `shoot: ${err}`;
          safe(() => e.applyImpulse(vel));
        }
      }
      particle(dim, "minecraft:large_explosion", from);
    }
    safe(() => dim.playSound(p.sound, { ...ground, y: ground.y + 10 }, { volume: 8 }));
    if (p.gust && v % 2 === 1) {
      // The dragon's wings: everything in the zone is thrown outward.
      for (const ent of safe(() => dim.getEntities({ location: ground, maxDistance: p.radius })) ?? []) {
        const dx = ent.location.x - ground.x;
        const dz = ent.location.z - ground.z;
        const len = Math.hypot(dx, dz) || 1;
        safe(() => ent.applyKnockback({ x: (dx / len) * 1.5, z: (dz / len) * 1.5 }, 0.6));
      }
    }
    if (++v >= p.volleys) {
      system.clearRun(run);
      const total = p.volleys * p.perVolley;
      report(
        stats.shot === total
          ? `§a${stats.shot}/${total} ${p.label ?? "projectiles"} fired.`
          : `§c${stats.shot}/${total} ${p.label ?? "projectiles"} fired.§r${stats.error ? ` §7Game said: ${stats.error}` : ""}`
      );
      end();
    }
  }, p.every);
}

/** Guardian beams: lasers from the sky lock onto living things and hurt them. */
function guardianBeams(dim, ground, p, def, end) {
  safe(() => dim.playSound("mob.elderguardian.curse", ground, { volume: 10 }));
  let n = 0;
  const run = system.runInterval(() => {
    const victims = (safe(() => dim.getEntities({ location: ground, maxDistance: p.radius, excludeTypes: ["minecraft:item", "minecraft:xp_orb"] })) ?? []).slice(0, 6);
    for (const e of victims) {
      const from = { x: e.location.x + 8, y: e.location.y + 30, z: e.location.z };
      for (const q of linePoints(from, { ...e.location, y: e.location.y + 1 }, 1.5)) particle(dim, def.beamParticle, q);
      safe(() => e.applyDamage(p.damage, { cause: p.cause }));
    }
    if (victims.length) safe(() => dim.playSound(p.sound, ground, { volume: 6 }));
    if (++n >= p.shots) {
      system.clearRun(run);
      end();
    }
  }, p.every);
}

/** Sonic booms from the sky: real damage that ignores armour-style cover. */
function sonicBarrage(dim, ground, p, end) {
  let n = 0;
  const run = system.runInterval(() => {
    const victims = (safe(() => dim.getEntities({ location: ground, maxDistance: p.radius, excludeTypes: ["minecraft:item", "minecraft:xp_orb"] })) ?? []);
    const e = victims.length ? victims[Math.floor(Math.random() * victims.length)] : undefined;
    const hit = e ? e.location : scatter(ground, p.radius, 1)[0];
    for (const q of linePoints({ x: hit.x, y: ground.y + 30, z: hit.z }, { ...hit, y: hit.y + 1 }, 2)) particle(dim, "minecraft:sonic_explosion", q);
    safe(() => dim.playSound(p.sound, hit, { volume: 8 }));
    if (e) {
      safe(() => e.applyDamage(p.damage, { cause: p.cause }));
      safe(() => e.applyKnockback({ x: (Math.random() - 0.5) * 2, z: (Math.random() - 0.5) * 2 }, 0.5));
    }
    if (++n >= p.shots) {
      system.clearRun(run);
      end();
    }
  }, p.every);
}

/**
 * Orbital pearl: a REAL ender pearl, owned by the firer, falls onto the
 * target. When it lands the game teleports the firer there. If the pearl
 * can't (different dimension, or it got lost), the firer is teleported anyway.
 */
function pearlStrike(director, ground, done) {
  const firer = director.traveler;
  const dim = director.targetDim;
  const from = { x: ground.x, y: ground.y + director.def.payload.height, z: ground.z };
  if (!(firer instanceof Player) || !firer.isValid) return done();
  const sameDim = firer.dimension.id === dim.id;
  if (sameDim) {
    const pearl = safe(() => dim.spawnEntity(/** @type {any} */ ("orbital:ender_pearl"), from));
    if (!pearl) director.report("§cThe pearl couldn't be spawned: you'll be teleported in 5 s instead.");
    const proj = pearl && safe(() => pearl.getComponent("minecraft:projectile"));
    if (proj) {
      safe(() => {
        proj.owner = firer;
      });
      safe(() => proj.shoot({ x: 0, y: -director.def.payload.speed, z: 0 }));
    }
  }
  // A soft landing however far they fall.
  safe(() => firer.addEffect("minecraft:slow_falling", 400, { amplifier: 0, showParticles: false }));
  safe(() => firer.addEffect("minecraft:resistance", 200, { amplifier: 4, showParticles: false }));
  let ticks = 0;
  const watch = system.runInterval(() => {
    for (let k = 0; k < 4; k++) particle(dim, "minecraft:portal_reverse_particle", { x: ground.x + (Math.random() - 0.5) * 2, y: ground.y + Math.random() * 3, z: ground.z + (Math.random() - 0.5) * 2 });
    const arrived = firer.isValid && firer.dimension.id === dim.id && Math.hypot(firer.location.x - ground.x, firer.location.z - ground.z) < 6;
    if (arrived || ++ticks > 100) {
      system.clearRun(watch);
      if (!arrived && firer.isValid) safe(() => firer.teleport(ground, { dimension: dim }));
      safe(() => dim.playSound("mob.endermen.portal", ground, { volume: 6 }));
      safe(() => firer.onScreenDisplay.setTitle("§a§lDELIVERED", { subtitle: "§7orbital pearl insertion complete", fadeInDuration: 0, stayDuration: 40, fadeOutDuration: 10 }));
      done();
    }
  }, 2);
}
