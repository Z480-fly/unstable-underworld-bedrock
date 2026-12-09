import { world, system, GameMode, ItemStack } from "@minecraft/server";
import * as gt from "@minecraft/server-gametest";
const log = (...a) => console.log("[uwtest] " + a.join(" "));
let pass = 0, fail = 0;
const check = (name, ok, extra = "") => { ok ? pass++ : fail++; log(ok ? "PASS" : "FAIL", name, extra); };
const W = (x, y, z) => ({ x: x - 896, y: y + 16, z: z - 256 });
const d = () => world.getDimension("overworld");
const blk = (loc) => d().getBlock(loc);
const wait = (t) => new Promise((r) => system.runTimeout(r, t));
const invCount = (p, id) => { const c = p.getComponent("inventory").container; let n = 0; for (let i = 0; i < c.size; i++) { const s = c.getItem(i); if (s && (!id || s.typeId === id)) n += s.amount; } return n; };
const at = (p) => `${p.location.x.toFixed(1)},${p.location.y.toFixed(1)},${p.location.z.toFixed(1)}`;

system.runTimeout(() => {
  for (const c of [
    "tickingarea add -425 40 -110 -380 60 -60 t4", "tickingarea add -425 40 -60 -380 60 0 t3a", "tickingarea add -425 40 0 -380 60 60 t3",
    "tickingarea add -425 40 60 -380 60 130 t6", "tickingarea add -425 40 130 -380 60 190 t7", "tickingarea add -425 40 -190 -380 60 -110 t8",
    "tickingarea add -380 40 30 -352 60 50 t5",
  ]) { try { d().runCommand(c); } catch (e) { log(c, e); } }
}, 20);

gt.registerAsync("uwtest", "escape", async (test) => {
  const sim = test.spawnSimulatedPlayer({ x: 1, y: 1, z: 1 }, "Tester", GameMode.Survival);
  await test.idle(20);
  sim.getComponent("inventory").container.addItem(new ItemStack("minecraft:diamond", 7));
  sim.getComponent("inventory").container.addItem(new ItemStack("minecraft:iron_pickaxe", 1));
  sim.teleport({ x: 0.5, y: 120, z: 0.5 }, { dimension: d() });
  await test.idle(20);
  log("before death at", at(sim), "diamonds", invCount(sim, "minecraft:diamond"));
  sim.kill();
  await test.idle(30);
  sim.respawn();
  await test.idle(80);
  log("after respawn at", at(sim), "tags", sim.getTags().join(","), "mode", sim.getGameMode());
  check("respawned in a Purgatory cell", sim.location.x < -417 && sim.location.x > -423 && sim.location.z > 10 && sim.location.z < 36 && Math.abs(sim.location.y - 46) < 2, at(sim));
  check("is a prisoner", sim.hasTag("uw_prisoner"));
  check("adventure mode", sim.getGameMode() === GameMode.Adventure, sim.getGameMode());
  check("got the prison kit", invCount(sim, "minecraft:stone_sword") === 1 && invCount(sim, "minecraft:bread") === 6, `items ${invCount(sim)}`);
  // locker 0 chests: src (492,27,310) and (492,28,310)
  const lk = [blk(W(492, 27, 310)), blk(W(492, 28, 310))];
  const lockerItems = lk.map((b) => b?.typeId === "minecraft:chest" ? (() => { const c = b.getComponent("inventory").container; let n=0; for (let i=0;i<c.size;i++){const s=c.getItem(i); if(s) n+=s.amount;} return n; })() : -1);
  check("dropped items went into the locker", lockerItems[0] >= 8 || lockerItems[1] >= 8, JSON.stringify(lockerItems));
  const loose = d().getEntities({ type: "minecraft:item", location: { x: 0.5, y: 100, z: 0.5 }, maxDistance: 40 }).length;
  check("no items left lying where they died", loose === 0, `${loose}`);

  // Cell door: press the button.
  const btn = W(477, 30, 271), door = W(478, 30, 270);
  sim.teleport({ x: btn.x + 0.5, y: 46, z: btn.z - 1 + 0.5 }, { dimension: d() });
  await test.idle(5);
  const okPress = sim.interactWithBlock(test.relativeBlockLocation(btn));
  await test.idle(4);
  check("button opens the cell door", blk(door).permutation.getState("open_bit") === true, `interact=${okPress} door=${JSON.stringify(blk(door).permutation.getAllStates())}`);

  // Gate turns back an unfinished prisoner.
  sim.teleport({ x: -393.5, y: 46, z: 40.5 }, { dimension: d() });
  await test.idle(10);
  check("gate turns back a prisoner without keys", sim.location.x < -398, at(sim));

  // Switchboard: pull the three levers.
  const levers = [W(481, 31, 165), W(500, 31, 168), W(497, 34, 193)];
  for (const l of levers) {
    sim.teleport({ x: l.x + 0.5, y: l.y, z: l.z - 1 + 0.5 }, { dimension: d() });
    await test.idle(4);
    const r = sim.interactWithBlock(test.relativeBlockLocation(l));
    await test.idle(4);
    log("lever", JSON.stringify(l), "interact", r, JSON.stringify(blk(l).permutation.getAllStates()));
  }
  await test.idle(20);
  check("switchboard gives key 1", sim.hasTag("uw_key1"));
  await test.idle(110);
  check("levers reset", levers.every((l) => blk(l).permutation.getState("open_bit") === false));

  // Lava Leap: stand on the gold.
  const g = W(487, 32, 253);
  sim.teleport({ x: g.x + 0.5, y: g.y, z: g.z + 0.5 }, { dimension: d() });
  await test.idle(10);
  check("lava leap gives key 2", sim.hasTag("uw_key2"), at(sim));

  // Mob Yard.
  sim.teleport({ ...W(487, 30, 345), x: W(487, 30, 345).x + 0.5 }, { dimension: d() });
  for (let wave = 0; wave < 2; wave++) {
    await test.idle(wave === 0 ? 90 : 30);
    const mobs = d().getEntities({ tags: ["uw_area:mobYard"] });
    log("wave", wave + 1, "mobs", mobs.map((m) => m.typeId).join(","));
    check(`mob yard wave ${wave + 1} spawned`, mobs.length === 3);
    for (const m of mobs) m.kill();
    await test.idle(20);
  }
  await test.idle(20);
  check("mob yard gives key 3", sim.hasTag("uw_key3"));
  const loot = d().getEntities({ type: "minecraft:item", location: W(487, 30, 370), maxDistance: 30 });
  check("mob yard mobs dropped loot (mob loot is off)", loot.length > 0, loot.map((e) => e.getComponent("item").itemStack.typeId).join(","));
  for (const e of loot) e.remove();

  // The Jailer.
  sim.teleport({ x: W(487, 30, 415).x + 0.5, y: 46, z: W(487, 30, 415).z + 0.5 }, { dimension: d() });
  await test.idle(90);
  const boss = d().getEntities({ tags: ["uw_jailer_boss"] });
  check("the Jailer appears", boss.length === 1, boss.map((b) => `${b.typeId} ${b.nameTag}`).join(","));
  const guards = d().getEntities({ tags: ["uw_area:court"] }).length;
  check("with two guards", guards === 3, `${guards}`);
  for (const b of boss) b.kill();
  await test.idle(10);
  check("beating him marks the player", sim.hasTag("uw_jailer"));
  const bossLoot = d().getEntities({ type: "minecraft:item", location: W(487, 30, 428), maxDistance: 12 }).map((e) => e.getComponent("item").itemStack.typeId);
  check("the Jailer drops a totem", bossLoot.includes("minecraft:totem_of_undying"), bossLoot.join(","));
  await test.idle(10);
  check("guards cleared", d().getEntities({ tags: ["uw_area:court"] }).length === 0);

  // Out of the gate.
  sim.teleport({ x: -393.5, y: 46, z: 40.5 }, { dimension: d() });
  await test.idle(10);
  check("escaped: outside the gate", sim.location.x > -364, at(sim));
  check("escaped: survival again", sim.getGameMode() === GameMode.Survival, sim.getGameMode());
  check("escaped: no longer a prisoner", !sim.hasTag("uw_prisoner"));
  check("escaped: diamonds back", invCount(sim, "minecraft:diamond") === 7, `${invCount(sim, "minecraft:diamond")}`);
  check("escaped: pickaxe back", invCount(sim, "minecraft:iron_pickaxe") === 1);

  // Second death: straight to the gate.
  sim.kill(); await test.idle(30); sim.respawn(); await test.idle(60);
  check("second death: back in a cell", sim.hasTag("uw_prisoner") && sim.location.x < -417, at(sim));
  sim.teleport({ x: -393.5, y: 46, z: 40.5 }, { dimension: d() });
  await test.idle(10);
  check("second death: walks straight out", sim.location.x > -364 && !sim.hasTag("uw_prisoner"), at(sim));

  // Farming the north pit from outside.
  sim.teleport({ x: W(487, 30, 100).x + 0.5, y: 46, z: W(487, 30, 100).z + 0.5 }, { dimension: d() });
  await test.idle(500);
  const pit = d().getEntities({ tags: ["uw_area:northPit"] });
  check("north pit spawns tough mobs", pit.length >= 2, pit.map((m) => m.typeId).join(","));
  for (const m of pit) m.kill();
  await test.idle(5);
  const pitLoot = d().getEntities({ type: "minecraft:item", location: W(487, 30, 100), maxDistance: 50 }).map((e) => e.getComponent("item").itemStack.typeId);
  check("pit mobs drop loot", pitLoot.length > 0, pitLoot.join(","));
  sim.teleport({ x: W(487, 30, 470).x + 0.5, y: 46, z: W(487, 30, 470).z + 0.5 }, { dimension: d() });
  await test.idle(500);
  const spit = d().getEntities({ tags: ["uw_area:southPit"] });
  check("south pit spawns raiders", spit.length >= 2, spit.map((m) => m.typeId).join(","));
  const vex = d().getEntities({ type: "minecraft:vex" }).length;
  check("no vexes", vex === 0, `${vex}`);

  log(`DONE pass=${pass} fail=${fail}`);
  test.succeed();
}).structureName("uwtest:empty").maxTicks(6000);

gt.registerAsync("uwtest", "walk", async (test) => {
  const sim = test.spawnSimulatedPlayer({ x: 1, y: 1, z: 1 }, "Walker", GameMode.Survival);
  await test.idle(10);
  const go = async (name, from, to, ticks) => {
    sim.teleport(from, { dimension: d() });
    await test.idle(10);
    const r = sim.navigateToLocation(to);
    await test.idle(ticks);
    const dist = Math.hypot(sim.location.x - to.x, sim.location.z - to.z);
    check(`walk: ${name}`, r.isFullPath && dist < 3, `fullPath=${r.isFullPath} pathLen=${r.path?.length} end=${at(sim)} dist=${dist.toFixed(1)}`);
    sim.stopNavigating?.();
  };
  const P = (x, z, y = 30) => { const w = W(x, y, z); return { x: w.x + 0.5, y: w.y, z: w.z + 0.5 }; };
  // open cell 0's door first
  { const btn = W(477, 30, 271); sim.teleport({ x: btn.x + 0.5, y: 46, z: btn.z - 1 + 0.5 }, { dimension: d() }); await test.idle(5); sim.interactWithBlock(test.relativeBlockLocation(btn)); await test.idle(3); }
  const dense = (pts) => { const out = [pts[0]]; for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i]; const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 6)); for (let k = 1; k <= n; k++) out.push({ x: a.x + (b.x - a.x) * k / n, y: k === n ? b.y : a.y, z: a.z + (b.z - a.z) * k / n }); } return out; };
  const route = async (name, raw) => { const pts = dense(raw);
    sim.teleport(pts[0], { dimension: d() });
    await test.idle(10);
    for (let i = 1; i < pts.length; i++) {
      const r = sim.navigateToLocation(pts[i]);
      let t = 0;
      while (t < 200 && Math.hypot(sim.location.x - pts[i].x, sim.location.z - pts[i].z) > 2) { await test.idle(5); t += 5; }
      const dist = Math.hypot(sim.location.x - pts[i].x, sim.location.z - pts[i].z);
      if (dist > 3.5) { check(`walk: ${name}`, false, `stuck before hop ${i} (${JSON.stringify(pts[i])}) at ${at(sim)} fullPath=${r.isFullPath}`); return; }
    }
    check(`walk: ${name}`, true, at(sim));
  };
  const line = (x, z1, z2, step = 10) => { const out = []; for (let z = z1; z2 > z1 ? z <= z2 : z >= z2; z += z2 > z1 ? step : -step) out.push(P(x, z)); out.push(P(x, z2)); return out; };
  await route("cell to hub", [P(477, 270), P(477, 270), P(480, 270), P(487, 275), P(487, 288)]);
  await route("hub north to switchboard (west walkway)", [P(487, 288), P(487, 266), P(487, 260), P(474, 259), P(474, 250), P(474, 235), P(474, 220), P(474, 205), P(487, 203), P(487, 195), P(487, 180)]);
  await route("hub south through mob yard and court", [P(487, 288), P(480, 296), P(480, 310), P(487, 325), P(487, 340), P(487, 355), P(487, 375), P(487, 390), P(487, 405)]);
  await route("hub out of the gate", [P(487, 288), P(495, 296), P(505, 296), P(515, 296), P(525, 296), P(533, 296), P(536, 296), P(541, 296, 27)]);
  await route("avenue back in", [P(541, 296, 27), P(536, 296), P(525, 296), P(510, 296), P(495, 296)]);
  // the parkour, by teleporting pillar to pillar is not a walk; check the start steps instead
  await route("onto the parkour start", [P(487, 203), P(487, 205, 31), P(487, 207, 32)]);
  log(`WALK DONE pass=${pass} fail=${fail}`);
  test.succeed();
}).structureName("uwtest:empty").maxTicks(4000);
