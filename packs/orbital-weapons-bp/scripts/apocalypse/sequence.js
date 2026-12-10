// PROJECT APOCALYPSE launch director: the cinematic seven-stage sequence.
//
// What is REAL Bedrock redstone here (the script only energises it):
//   countdown bar, sirens, blast doors, hydraulic rams, firework battery.
// What the script animates by swapping blocks (the "visual tricks"):
//   core charge, conduit pulses, radar arm rotation, gear rotation, barrel
//   stripe rotation, iris/breech opening, shell loading, countdown digits,
//   strobes and beacon colour. Every swapped block is restored afterwards.
import { system, world } from "@minecraft/server";
import { MARKERS, Swapper, at, dimOf } from "./facility.js";
import { armCells, boardCells, discCells, firingSolution, gearCells, linePoints, stripeCells } from "./geometry.js";
import { MODES } from "./payloads.js";
import { orbitalStrike, particle, shake, warnPlayers } from "./strike.js";

const RB = "minecraft:redstone_block";
const TPS = 20;

/** Stage start ticks (the timeline the HUD and the digits count down to). */
export const STAGES = [
  { at: 0, name: "TARGET ACQUISITION" },
  { at: 80, name: "POWER UP: ENERGY CORE CHARGING" },
  { at: 200, name: "ORBITAL ALIGNMENT" },
  { at: 300, name: "BLAST DOORS OPEN / PAYLOAD LOADING" },
  { at: 400, name: "FIRE: ATMOSPHERIC DEPLOYMENT" },
  { at: 440, name: "ORBITAL DESCENT" },
  { at: 520, name: "DEBUFF BOMBARDMENT" },
];
export const FIRE_TICK = 400;
const FULL = { stage2: 80, stage3: 200, stage4: 300, fire: FIRE_TICK, descent: 440 };
const QUICK = { stage2: 2, stage3: 4, stage4: 6, fire: 10, descent: 20 };

/** facility.id -> running Director */
const active = new Map();

export function isBusy(facility) {
  return active.has(facility.id);
}

export function abort(facility, reason) {
  const d = active.get(facility.id);
  return d ? d.abort(reason) : false;
}

export class Director {
  constructor(facility, target, mode, firer, quick = false) {
    /** Fired from the detonator or the target computer: the same show in about a second, no chat. */
    this.quick = quick;
    this.T = quick ? QUICK : FULL;
    this.waited = 0;
    this.f = facility;
    this.dim = dimOf(facility);
    this.target = target;
    this.targetDim = world.getDimension(target.dim);
    this.mode = mode;
    this.m = MODES[mode];
    this.firer = firer;
    this.sw = new Swapper(this.dim);
    this.t = 0;
    this.loops = [];
    this.fired = false;
    this.done = false;
    this.events = [];
    /** @type {Record<string, {x:number,y:number,z:number}[]>} */
    this.prevGear = {};
    /** @type {Record<string, number>} */
    this.digitCache = {};
    this.main = 0;
  }

  W(local) {
    return at(this.f, local);
  }

  log(e) {
    this.events.push(`${this.t}:${e}`);
  }

  start() {
    active.set(this.f.id, this);
    this.main = system.runInterval(() => this.step(), 1);
    this.log("start");
    return this;
  }

  every(period, fn) {
    this.loops.push({ period, fn, n: 0 });
  }

  stopLoops() {
    this.loops = [];
  }

  // -- the timeline -----------------------------------------------------------
  step() {
    const t = this.t;
    const T = this.T;
    // Land only once the target's chunk has loaded (up to 15 s).
    if (t === T.descent && !this.targetLoaded() && this.waited++ < 300) return;
    if (t === 0) this.stage1();
    if (t === T.stage2) this.stage2();
    if (t === T.stage3) this.stage3();
    if (t === T.stage4) this.stage4();
    if (t === T.fire) this.fire();
    if (t === T.descent) this.descent();
    for (const l of this.loops) if (t % l.period === 0) l.fn(l.n++);
    this.digits(Math.ceil(Math.max(0, T.fire - t) / TPS));
    this.t++;
  }

  status(lines) {
    const p = MARKERS.statusSign && this.W(MARKERS.statusSign);
    try {
      this.dim.getBlock(p)?.getComponent("minecraft:sign")?.setText(["STATUS", ...lines].slice(0, 4).join("\n"));
    } catch {
      // cosmetic
    }
  }

  targetLoaded() {
    try {
      return this.targetDim.getBlock({ x: this.target.x, y: this.target.y, z: this.target.z }) !== undefined;
    } catch {
      return false;
    }
  }

  announce(title, sub) {
    if (this.quick) return; // the detonator says "FIRING" once; no countdown chatter
    const c = this.W(MARKERS.core.center);
    warnPlayers(this.dim, c, 160, title, sub);
    if (this.firer?.isValid) {
      try {
        this.firer.onScreenDisplay.setTitle(title, { subtitle: sub, fadeInDuration: 0, stayDuration: 50, fadeOutDuration: 10 });
      } catch {
        // ignore
      }
    }
    world.sendMessage(`§4[§cAPOCALYPSE§4]§r ${title}§r §7${sub}`);
  }

  taps(list, on) {
    for (const t of list) {
      const p = this.W(t);
      if (on) this.sw.set(p, RB);
      else this.sw.restore(p);
    }
  }

  // Stage 1: target acquisition, alarms, lockdown.
  stage1() {
    this.log("stage1");
    const sol = firingSolution(this.W(MARKERS.muzzle), this.target);
    this.announce("§c§lTARGET ACQUISITION", `${this.m.label} • range ${sol.range} • az ${sol.azimuth}° • el ${sol.elevation}°`);
    this.status([this.m.label, "ACQUIRING", "TARGET"]);
    this.taps(MARKERS.busTaps, true);           // real: countdown bar + sirens
    this.taps(MARKERS.doorTaps, true);          // real: piston blast doors close (lockdown)
    for (const g of MARKERS.beaconGlass) this.sw.set(this.W(g), "minecraft:red_stained_glass");
    this.every(10, (n) => {
      for (const s of MARKERS.strobes) {
        const p = this.W(s);
        if (n % 2 === 0) this.sw.set(p, "minecraft:shroomlight");
        else this.sw.restore(p);
      }
    });
    // Targeting laser from the sky onto the target.
    this.every(4, () => {
      const td = this.targetDim;
      for (const p of linePoints({ ...this.target, y: this.target.y + 60 }, { ...this.target, y: this.target.y + 1 }, 3)) {
        particle(td, "minecraft:redstone_wire_dust_particle", { x: p.x + 0.5, y: p.y, z: p.z + 0.5 });
      }
    });
  }

  // Stage 2: core charges, conduits pulse, hydraulics pump, gears spin.
  stage2() {
    this.log("stage2");
    this.announce("§6§lPOWER UP", "energy core charging");
    this.status([this.m.label, "CORE", "CHARGING"]);
    const layers = MARKERS.coreLayers;
    this.every(Math.max(1, Math.floor(110 / layers.length)), (n) => {
      if (n < layers.length) for (const c of layers[n]) this.sw.set(this.W(c), "minecraft:sea_lantern");
      const core = this.W(MARKERS.core.center);
      for (let k = 0; k < 6; k++) {
        const a = n * 0.5 + (k * Math.PI) / 3;
        particle(this.dim, "minecraft:electric_spark_particle", { x: core.x + 10 * Math.cos(a), y: core.y + (n % 18) - 9, z: core.z + 10 * Math.sin(a) });
      }
      try {
        this.dim.playSound("beacon.ambient", core, { volume: 6, pitch: 0.5 + Math.min(1.5, n / 30) });
      } catch {
        // ignore
      }
    });
    this.every(2, (n) => {
      for (const path of MARKERS.conduits) {
        const i = n % (path.length + 8);
        if (i < path.length) this.sw.set(this.W(path[i]), "minecraft:sea_lantern");
        if (i >= 6 && i - 6 < path.length) this.sw.restore(this.W(path[i - 6]));
      }
    });
    this.every(10, (n) => this.taps(MARKERS.hydraulicTaps, n % 2 === 0));   // real pistons pump
    this.every(3, (n) => this.spinGears(n * 0.2));
  }

  spinGears(angle) {
    this.prevGear ??= {};
    for (const g of MARKERS.gears) {
      const key = `${g.center.x},${g.center.y},${g.center.z}`;
      for (const p of this.prevGear[key] ?? []) this.sw.restore(p);
      const hub = this.W(g.center);
      const cells = gearCells(hub, g.r, angle).filter((c) => !(c.y === hub.y && c.z === hub.z));
      for (const c of cells) this.sw.set(c, "minecraft:iron_block");
      this.prevGear[key] = cells;
    }
  }

  // Stage 3: arrays and barrel rotate and align.
  stage3() {
    this.log("stage3");
    const sol = firingSolution(this.W(MARKERS.muzzle), this.target);
    this.announce("§b§lORBITAL ALIGNMENT", `azimuth ${sol.azimuth}° • elevation ${sol.elevation}° • uplink locked`);
    this.status([this.m.label, "ALIGNING", `AZ ${sol.azimuth}`]);
    const goal = (Math.atan2(this.target.z - this.W(MARKERS.muzzle).z, this.target.x - this.W(MARKERS.muzzle).x));
    let prevArms = [];
    this.every(2, (n) => {
      for (const p of prevArms) this.sw.restore(p);
      prevArms = [];
      const sweeping = this.t < 280;
      MARKERS.radars.forEach((r, i) => {
        const angle = sweeping ? n * 0.25 + i : goal;
        for (const c of armCells(this.W(r.hub), r.r, angle)) {
          this.sw.set(c, c.tip ? "minecraft:sea_lantern" : "minecraft:iron_block");
          prevArms.push(c);
        }
        if (!sweeping && n % 4 === 0) {
          const hub = this.W(r.hub);
          for (const p of linePoints({ ...hub, y: hub.y + 2 }, { ...hub, y: hub.y + 60 }, 3)) particle(this.dim, "minecraft:blue_flame_particle", p);
        }
      });
    });
    let prevStripes = [];
    const barrel = { ...MARKERS.barrel, cx: this.W({ x: MARKERS.barrel.cx, y: 0, z: 0 }).x, cz: this.W({ x: 0, y: 0, z: MARKERS.barrel.cz }).z,
      stripeRings: MARKERS.barrel.stripeRings.map((y) => this.W({ x: 0, y, z: 0 }).y) };
    this.every(3, (n) => {
      for (const p of prevStripes) this.sw.restore(p);
      prevStripes = stripeCells(barrel, n * 0.26);
      for (const c of prevStripes) this.sw.set(c, "minecraft:sea_lantern");
    });
  }

  // Stage 4: iris and breech open, the shell rides the rail into the breech.
  stage4() {
    this.log("stage4");
    this.announce("§e§lBLAST DOORS OPENING", "payload loading");
    this.status([this.m.label, "LOADING", "PAYLOAD"]);
    const iris = discCells(this.W(MARKERS.iris.center), MARKERS.iris.r);
    const breech = discCells(this.W(MARKERS.breech.center), MARKERS.breech.r);
    this.every(2, (n) => {
      for (const c of iris.slice(n * 6, n * 6 + 6)) this.sw.set(c, "minecraft:air");
      for (const c of breech.slice(n * 6, n * 6 + 6)) this.sw.set(c, "minecraft:air");
    });
    this.dim.playSound?.("random.anvil_land", this.W(MARKERS.muzzle), { volume: 8, pitch: 0.5 });
    const sp = MARKERS.shellPaths.find((s) => s.mode === this.mode) ?? MARKERS.shellPaths[0];
    const color = this.m.color ?? sp.color;
    let prev = [];
    let i = 0;
    const path = sp.path;
    const step = Math.max(1, Math.ceil(path.length / 90));
    this.every(1, () => {
      if (i >= path.length) return;
      for (const p of prev) this.sw.restore(p);
      const p = this.W(path[i]);
      const up = { ...p, y: p.y + 1 };
      this.sw.set(p, color);
      this.sw.set(up, "minecraft:iron_block");
      prev = [p, up];
      i += step;
      if (i >= path.length) {
        for (const q of prev) this.sw.restore(q);
        particle(this.dim, "minecraft:large_explosion", p);
        this.log("shellLoaded");
      }
    });
  }

  // Stage 5: fire.
  fire() {
    this.fired = true;
    this.log("fire");
    this.announce("§4§l>>> FIRE <<<", `${this.m.label} payload away`);
    this.status([this.m.label, "FIRED", "PAYLOAD AWAY"]);
    const muzzle = this.W(MARKERS.muzzle);
    // Real fireworks up the barrel: pulse the firing pins three times.
    let k = 0;
    const pins = system.runInterval(() => {
      this.taps(MARKERS.fireworkTaps, k % 2 === 0);
      if (++k >= 6) {
        system.clearRun(pins);
        this.taps(MARKERS.fireworkTaps, false);
      }
    }, 5);
    for (let i = 0; i < 6; i++) particle(this.dim, "minecraft:huge_explosion_emitter", { ...muzzle, y: muzzle.y + i * 3 });
    particle(this.dim, "minecraft:sonic_explosion", muzzle);
    try {
      this.dim.playSound("mob.warden.sonic_boom", muzzle, { volume: 12, pitch: 0.5 });
      this.dim.playSound("ambient.weather.thunder", muzzle, { volume: 12 });
    } catch {
      // ignore
    }
    shake(this.dim, muzzle, 200, 1.5, 3);
    // A beam that climbs out of the muzzle for two seconds.
    this.every(1, (n) => {
      if (n > 40) return;
      for (let y = 0; y < 30; y += 3) particle(this.dim, "minecraft:endrod", { ...muzzle, y: muzzle.y + n * 4 + y });
    });
  }

  // Stage 6+7: descent and bombardment at the target.
  descent() {
    this.log("descent");
    this.status([this.m.label, "DESCENT", "IMPACT IMMINENT"]);
    orbitalStrike(this.targetDim, this.target, this.mode, () => this.finish());
    system.runTimeout(() => {
      if (!this.done) this.announce("§5§lDEBUFF BOMBARDMENT", `${this.m.label}: ${this.m.blurb}`);
    }, 80);
  }

  digits(value) {
    for (const key of ["digitsCC", "digitsSurface"]) {
      const b = MARKERS[key];
      if (!b) continue;
      const board = { origin: this.W(b.origin), right: b.right };
      const cache = (this.digitCache ??= {});
      if (cache[key] === value) continue;
      cache[key] = value;
      for (const c of boardCells(board, value)) {
        if (c.on) this.sw.set(c, "minecraft:shroomlight");
        else this.sw.restore(c);
      }
    }
  }

  // -- endings ------------------------------------------------------------------
  /** Shut everything down and put every block back. */
  cleanup() {
    system.clearRun(this.main);
    this.stopLoops();
    this.sw.restoreAll();
    active.delete(this.f.id);
  }

  finish() {
    if (this.done) return;
    this.done = true;
    this.log("finish");
    this.cleanup();
    this.status([this.m.label, "COMPLETE", "COOLING DOWN"]);
    if (!this.quick) world.sendMessage("§4[§cAPOCALYPSE§4]§r Strike complete. Facility standing down.");
  }

  abort(reason = "ABORTED") {
    if (this.fired || this.done) return false;
    this.done = true;
    this.log("abort");
    this.cleanup();
    this.status([this.m.label, reason, "STANDING DOWN"]);
    world.sendMessage(`§4[§cAPOCALYPSE§4]§r §e${reason}§r: launch sequence cancelled.`);
    return true;
  }
}
