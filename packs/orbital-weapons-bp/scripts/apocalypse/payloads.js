// PROJECT APOCALYPSE payload definitions. Pure data (unit-tested).
//
// Two delivery systems, both REAL game mechanics:
//  - potions: real lingering potions, made with Potions.resolve(type, "ThrownLingering")
//    and fired straight down by real dispensers in drop pods built above the target.
//  - field:   effects with no potion form (blindness, darkness, nausea, hunger,
//    mining fatigue, levitation, fatal poison, omens...) applied with
//    Entity.addEffect to everything in the strike zone, every second.

export const MODES = {
  apocalypse: {
    label: "APOCALYPSE",
    blurb: "Every debuff Bedrock has, all at once.",
    potions: ["minecraft:strong_poison", "minecraft:wither", "minecraft:strong_slowness", "minecraft:long_weakness",
      "minecraft:strong_harming", "minecraft:infested", "minecraft:oozing", "minecraft:weaving", "minecraft:wind_charged", "minecraft:freezing"],
    field: [
      ["minecraft:blindness", 0], ["minecraft:darkness", 0], ["minecraft:nausea", 0], ["minecraft:hunger", 2],
      ["minecraft:mining_fatigue", 2], ["minecraft:poison", 1], ["minecraft:wither", 1], ["minecraft:slowness", 2],
      ["minecraft:weakness", 1], ["minecraft:fatal_poison", 0], ["minecraft:infested", 0], ["minecraft:oozing", 0],
      ["minecraft:weaving", 0], ["minecraft:wind_charged", 0], ["minecraft:freezing", 0], ["minecraft:levitation", 1],
    ],
    impacts: "single",
    radius: 16,
    seconds: 25,
    color: "minecraft:red_concrete",
  },
  plague: {
    label: "PLAGUE",
    blurb: "Poison and wither bombardment.",
    potions: ["minecraft:strong_poison", "minecraft:wither", "minecraft:long_poison"],
    field: [["minecraft:poison", 2], ["minecraft:wither", 1], ["minecraft:hunger", 2], ["minecraft:fatal_poison", 0], ["minecraft:nausea", 0]],
    impacts: "single", radius: 14, seconds: 25, color: "minecraft:lime_concrete",
  },
  blackout: {
    label: "BLACKOUT",
    blurb: "Total darkness: blindness, darkness, nausea.",
    potions: ["minecraft:long_slowness"],
    field: [["minecraft:blindness", 0], ["minecraft:darkness", 0], ["minecraft:nausea", 0], ["minecraft:slowness", 0]],
    impacts: "single", radius: 18, seconds: 30, color: "minecraft:black_concrete",
  },
  gravity: {
    label: "GRAVITY FAILURE",
    blurb: "Levitation lifts everything, then drops it.",
    potions: ["minecraft:wind_charged"],
    field: [["minecraft:levitation", 3], ["minecraft:mining_fatigue", 1]],
    fieldSeconds: 6,
    impacts: "single", radius: 16, seconds: 6, color: "minecraft:white_concrete",
  },
  slowmo: {
    label: "SLOW-MO",
    blurb: "Slowness, weakness and mining fatigue.",
    potions: ["minecraft:strong_slowness", "minecraft:long_weakness"],
    field: [["minecraft:slowness", 3], ["minecraft:weakness", 1], ["minecraft:mining_fatigue", 2]],
    impacts: "single", radius: 16, seconds: 30, color: "minecraft:light_gray_concrete",
  },
  famine: {
    label: "FAMINE",
    blurb: "Starvation: hunger and weakness.",
    potions: ["minecraft:long_weakness", "minecraft:oozing"],
    field: [["minecraft:hunger", 4], ["minecraft:weakness", 1]],
    impacts: "single", radius: 16, seconds: 30, color: "minecraft:brown_concrete",
  },
  hex: {
    label: "HEX",
    blurb: "Curses: omens, infestation, oozing, weaving, wind.",
    potions: ["minecraft:infested", "minecraft:oozing", "minecraft:weaving", "minecraft:wind_charged"],
    field: [["minecraft:bad_omen", 0], ["minecraft:infested", 0], ["minecraft:oozing", 0], ["minecraft:weaving", 0], ["minecraft:wind_charged", 0]],
    impacts: "single", radius: 14, seconds: 20, color: "minecraft:purple_concrete",
  },
  airstrike: {
    label: "AIRSTRIKE",
    blurb: "Three consecutive bombardments walking across the target.",
    potions: ["minecraft:strong_harming", "minecraft:strong_poison", "minecraft:strong_slowness"],
    field: [["minecraft:slowness", 2], ["minecraft:weakness", 1], ["minecraft:poison", 1], ["minecraft:nausea", 0]],
    impacts: "airstrike", radius: 10, seconds: 15, color: "minecraft:orange_concrete",
  },
  carpet: {
    label: "CARPET BOMB",
    blurb: "Nine payloads in a 3x3 grid across a wide area.",
    potions: ["minecraft:strong_poison", "minecraft:strong_slowness", "minecraft:wither"],
    field: [["minecraft:poison", 1], ["minecraft:slowness", 2], ["minecraft:weakness", 1], ["minecraft:hunger", 1]],
    impacts: "carpet", radius: 9, seconds: 20, color: "minecraft:yellow_concrete",
  },
};

/** Defense grid: automated perimeter turrets (not fired by the rod). */
export const DEFENSE = {
  radius: 64,
  periodTicks: 40,
  maxTargets: 4,
  effects: [["minecraft:slowness", 3], ["minecraft:weakness", 2], ["minecraft:wither", 0]],
  families: ["monster"],
};

/** Impact points for a strike centred on `t` (x/z offsets in blocks, plus a delay in ticks). */
export function impactPoints(mode, t) {
  const kind = MODES[mode]?.impacts ?? "single";
  if (kind === "carpet") {
    const pts = [];
    for (const dx of [-24, 0, 24]) for (const dz of [-24, 0, 24]) pts.push({ x: t.x + dx, y: t.y, z: t.z + dz, delay: (Math.abs(dx) + Math.abs(dz)) / 2 });
    return pts;
  }
  if (kind === "airstrike") {
    return [-16, 0, 16].map((dx, i) => ({ x: t.x + dx, y: t.y, z: t.z, delay: i * 100 }));
  }
  return [{ x: t.x, y: t.y, z: t.z, delay: 0 }];
}

/** Every effect id a mode uses (potions resolve to these effects too). */
export function allEffectIds() {
  const ids = new Set();
  for (const m of Object.values(MODES)) for (const [e] of m.field) ids.add(e);
  for (const [e] of DEFENSE.effects) ids.add(e);
  return [...ids].sort();
}
