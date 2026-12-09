// Place / remove actions shared by the slash commands and the ORBITAL REMOTE.
import { clearBox, placeBuild, restoreBuild } from "./builds/place.js";
import { distanceToBox } from "./builds/tiles.js";
import { getCannons, setCannons } from "./store.js";
import { PREFIX } from "./strike.js";
import { WEAPON_DEFS } from "./weapons/defs.js";
import { stockSpecimens } from "./weapons/control.js";

const say = (player) => (msg) => player.sendMessage(PREFIX + msg);

function placeApocalypse(player) {
  placeBuild(player, "apocalypse", say(player), ({ box, dimension }) => {
    const cx = Math.floor((box.min.x + box.max.x) / 2);
    const cz = Math.floor((box.min.z + box.max.z) / 2) + 20;
    try {
      dimension.runCommand(`tickingarea add circle ${cx} ${box.min.y + 48} ${cz} 4 apocalypse_site true`);
    } catch {
      // ticking area limit reached: the facility then only animates while loaded
    }
    player.sendMessage(
      PREFIX + "§cPROJECT APOCALYPSE ONLINE.§r Go to the command center: turn BOTH launch keys, pick a MODE, press " +
        "AUTHORIZE, then cast the §cdetonator§r (in the locker, or /orbital:detonator) at a target and reel in."
    );
  });
}

/**
 * Every machine you can place. `area` is what it clears (for the warning),
 * `big` ones ask for confirmation first.
 */
export const MACHINES = [
  {
    id: "apocalypse", label: "PROJECT APOCALYPSE", area: "160 x 176 x 160 (48 below your feet)", big: true,
    place: placeApocalypse,
  },
];

// The themed weapon facilities (112 x 150 x 112, 40 below your feet).
for (const [kind, def] of Object.entries(WEAPON_DEFS)) {
  MACHINES.push({
    id: kind, label: def.label, area: "112 x 150 x 112 (40 below your feet)", big: true,
    place: (p) =>
      placeBuild(p, kind, say(p), ({ corner, dimension }) => {
        const f = getCannons().find((c) => c.kind === kind && c.dim === dimension.id && c.box.min.x === corner.x && c.box.min.z === corner.z);
        const n = f ? stockSpecimens(f) : 0;
        say(p)(`§d${def.label} ONLINE.§r ${n ? `${n} specimens contained. ` : ""}Turn BOTH launch keys, press AUTHORIZE, then cast and reel the detonator.`);
      }),
  });
}

// An underground world: grass, trees, a pond and a painted sky, turned to face you.
MACHINES.push({
  id: "valley", label: "HIDDEN VALLEY", area: "64 x 36 x 64, starting 2 blocks in front of you (6 below your feet)", big: false,
  preview: true, undo: true,
  place: (p) =>
    placeBuild(p, "valley", say(p), () =>
      say(p)(
        "§aHIDDEN VALLEY is ready.§r Mine the block in front of you to reach the tunnel. " +
          "§7Don't like it? Remote > Remove a build > HIDDEN VALLEY puts back exactly what was there."
      )
    ),
});

export function machine(id) {
  return MACHINES.find((m) => m.id === id);
}

/** Placing safely: report errors instead of throwing out of event handlers. */
export function placeMachine(player, id) {
  try {
    machine(id).place(player);
  } catch (e) {
    say(player)(`§cFailed: ${e}`);
  }
}

export function labelOf(build) {
  return machine(build.kind)?.label ?? build.kind ?? "unknown build";
}

/** The registered build nearest to the player in their dimension, within `range`. */
export function nearestBuild(player, range = 64) {
  let best;
  let bestDist = Infinity;
  for (const c of getCannons()) {
    if (c.dim !== player.dimension.id || !c.box) continue;
    const d = distanceToBox(player.location, c.box);
    if (d < bestDist) {
      best = c;
      bestDist = d;
    }
  }
  return best && bestDist <= range ? { build: best, distance: Math.round(bestDist) } : undefined;
}

/** All builds in the player's dimension, nearest first. */
export function buildsNear(player) {
  return getCannons()
    .filter((c) => c.dim === player.dimension.id && c.box)
    .map((c) => ({ build: c, distance: Math.round(distanceToBox(player.location, c.box)) }))
    .sort((a, b) => a.distance - b.distance);
}

/** Clear a build's box and forget it. */
export function removeBuild(player, build) {
  // Unregister first so the protection handlers let the clear through.
  setCannons(getCannons().filter((c) => c.id !== build.id));
  if (build.kind === "apocalypse") {
    try {
      player.dimension.runCommand("tickingarea remove apocalypse_site");
    } catch {
      // already gone
    }
  }
  say(player)(`Removing ${labelOf(build)}...`);
  releaseSpecimens(player.dimension, build.box);
  if (build.undo && restoreBuild(player.dimension, build, () => say(player)("Removed. Everything that was there before is back."))) return;
  clearBox(player.dimension, build.box, () => say(player)("Removed."));
}

/**
 * The paralyzed captives can't be hurt and never despawn, so take them (and
 * the other named specimens and end crystals) away with their facility.
 */
function releaseSpecimens(dimension, box) {
  let all = [];
  try {
    all = dimension.getEntities({ location: box.min, volume: { x: box.max.x - box.min.x + 1, y: box.max.y - box.min.y + 1, z: box.max.z - box.min.z + 1 } });
  } catch {
    return;
  }
  for (const e of all) {
    const specimen = e.typeId.startsWith("orbital:captive_") || e.typeId === "minecraft:ender_crystal" || /SPECIMEN/.test(e.nameTag ?? "");
    if (specimen) {
      try {
        e.remove();
      } catch {
        // already gone
      }
    }
  }
}

export function removeNearest(player) {
  const n = nearestBuild(player);
  if (!n) {
    say(player)("§cNo build within 64 blocks.");
    return;
  }
  removeBuild(player, n.build);
}
