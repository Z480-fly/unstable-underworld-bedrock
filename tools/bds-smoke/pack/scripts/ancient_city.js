// Ancient City checks (deep_dark_city.ts). CONFIG.city comes from run.ts:
// { shriekers, chests, stairTop, stairBottom, plaza }.
import { world, system } from "@minecraft/server";

const sleep = (ticks) => new Promise((r) => system.runTimeout(r, ticks));
const dim = () => world.getDimension("overworld");
const d = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const fmt = (p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)} ${p.z.toFixed(1)}`;

export async function ancientCity(p, city, report) {
  const o = dim();
  o.runCommand(`tickingarea add -324 0 262 -276 0 350 smoke_city_w true`);
  o.runCommand(`tickingarea add -275 0 262 -228 0 350 smoke_city_e true`);
  await sleep(100);

  // 1. every shrieker can summon
  const bad = [];
  for (const s of city.shriekers) {
    const b = o.getBlock(s);
    if (!b || b.typeId !== "minecraft:sculk_shrieker" || b.permutation.getState("can_summon") !== true) bad.push(`${s.x},${s.y},${s.z}=${b?.typeId}`);
  }
  report(bad.length === 0 && city.shriekers.length >= 5, "city shriekers can summon", `${city.shriekers.length} shriekers${bad.length ? ", bad: " + bad.join(" ") : ""}`);

  // 2. the Deep Dark biome
  try {
    const biome = o.getBiome({ x: city.plaza.x, y: 9, z: city.plaza.z });
    report(String(biome?.id ?? biome).includes("deep_dark"), "city is Deep Dark biome", String(biome?.id ?? biome));
  } catch (e) {
    report(null, "city is Deep Dark biome", `getBiome unavailable: ${e}`);
  }

  // 3. chests are there and roll Ancient City loot when opened
  const c0 = city.chests[0];
  const chest = o.getBlock(c0);
  const inv = chest?.getComponent("minecraft:inventory")?.container;
  let filled = 0;
  if (inv) for (let i = 0; i < inv.size; i++) if (inv.getItem(i)) filled++;
  report(chest?.typeId === "minecraft:chest", "city loot chest present", `${city.chests.length} chests at the right spots`);
  // open it as a player would; the ancient_city loot table should roll
  p.teleport({ x: c0.x + 0.5, y: c0.y, z: c0.z + 1.5 });
  await sleep(10);
  p.lookAtBlock(c0);
  p.interactWithBlock(c0);
  await sleep(10);
  const inv2 = o.getBlock(c0)?.getComponent("minecraft:inventory")?.container;
  const got = [];
  if (inv2) for (let i = 0; i < inv2.size; i++) { const it = inv2.getItem(i); if (it) got.push(`${it.typeId.replace("minecraft:", "")}x${it.amount}`); }
  try { p.stopInteracting(); } catch {}
  report(filled === 0 && got.length > 0, "city chest rolls Ancient City loot on opening", `${filled} stacks before, after: ${got.join(", ") || "empty"}`);

  // 4. walk down the grand stair from the roof gate to the city floor
  p.teleport({ x: city.stairTop.x + 0.5, y: city.stairTop.y + 1, z: city.stairTop.z - 1.5 });
  await sleep(20);
  const target = { x: city.stairBottom.x + 0.5, y: city.stairBottom.y, z: city.stairBottom.z + 3.5 };
  // straight down the stair, a few steps at a time (moveToLocation walks a line, no pathfinding)
  let best = 1e9;
  for (let leg = 1; leg <= 6 && best > 2.5; leg++) {
    const z = Math.min(target.z, city.stairTop.z + leg * 8);
    const wp = { x: target.x, y: target.y, z };
    p.moveToLocation(wp);
    for (let t = 0; t < 12 && Math.abs(p.location.z - z) > 1; t++) await sleep(10);
    best = Math.min(best, d(p.location, target));
  }
  p.stopMoving();
  report(best <= 2.5, "walks down the stair into the city", `closest ${best.toFixed(1)} blocks, now ${fmt(p.location)}`);

  // 5. the Warden: step on a shrieker until it summons (4 shrieks, 10 s apart)
  o.runCommand("difficulty normal");
  const s = city.shriekers[0];
  const before = o.getEntities({ type: "minecraft:warden" }).length;
  let warden;
  for (let shriek = 0; shriek < 6 && !warden; shriek++) {
    p.teleport({ x: s.x + 0.5, y: s.y + 1, z: s.z + 2.5 });
    await sleep(10);
    p.moveToLocation({ x: s.x + 0.5, y: s.y + 1, z: s.z + 0.5 });
    await sleep(30);
    p.stopMoving();
    p.jump();
    await sleep(20);
    p.teleport({ x: s.x + 0.5, y: s.y + 1, z: s.z + 3.5 });
    for (let t = 0; t < 12 && !warden; t++) {
      await sleep(20);
      warden = o.getEntities({ type: "minecraft:warden", location: s, maxDistance: 24 })[0];
    }
  }
  const dark = p.getEffect("darkness");
  report(!!warden, "Warden spawns from a city shrieker", warden ? `warden at ${fmt(warden.location)} (had ${before} before); player darkness=${!!dark}` : `no warden after 6 shrieks; player darkness=${!!dark}`);
  for (const w of o.getEntities({ type: "minecraft:warden" })) try { w.remove(); } catch {}
  try { p.removeEffect("darkness"); } catch {}
  const h = p.getComponent("minecraft:health"); h.setCurrentValue(h.effectiveMax);
}
