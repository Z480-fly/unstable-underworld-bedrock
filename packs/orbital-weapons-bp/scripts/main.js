import { CommandPermissionLevel, CustomCommandStatus, Player, system, world } from "@minecraft/server";
import { placeMachine, removeNearest } from "./actions.js";
import {
  ambience,
  giveDetonator,
  isDetonator,
  onButton,
  onHookRemoved,
  onHookSpawn,
  onItemUse,
  runDefense,
} from "./apocalypse/control.js";
import { DEFENSE } from "./apocalypse/payloads.js";
import { onWeaponButton, weaponAmbience } from "./weapons/control.js";
import { giveRemote, isRemote, openRemote } from "./remote.js";
import { onNavButton } from "./weapons/pearlnav.js";
import { getCannons } from "./store.js";
import { PREFIX } from "./strike.js";
import { fortressCommand } from "./fortress.js";
import { farlandsCommand, onComputerButton } from "./farlands.js";

// --- Detonator rod, remote, buttons -------------------------------------------------

// /scriptevent orbital:fortress <build x y z dir | launch | stop | bombs on|off | dismantle | where>
// (for command blocks, and for testing on a real server)
system.afterEvents.scriptEventReceive.subscribe((ev) => {
  if (ev.id === "orbital:farlands") {
    const msg = farlandsCommand(ev.message, ev.sourceEntity);
    console.log("[orbital:farlands] " + msg);
    return;
  }
  if (ev.id !== "orbital:fortress") return;
  const msg = fortressCommand(ev.message, ev.sourceEntity);
  console.log("[orbital:fortress] " + msg);
  if (ev.sourceEntity instanceof Player) ev.sourceEntity.sendMessage(PREFIX + msg);
});

world.afterEvents.itemUse.subscribe(({ itemStack, source }) => {
  if (isDetonator(itemStack)) onItemUse(source, itemStack);
  else if (isRemote(itemStack)) openRemote(source).catch((e) => console.warn("[orbital] remote: " + e));
});

world.afterEvents.entitySpawn.subscribe(({ entity }) => {
  try {
    if (entity.typeId === "minecraft:fishing_hook") onHookSpawn(entity);
  } catch {
    // entity may already be gone
  }
});

world.beforeEvents.entityRemove.subscribe(({ removedEntity }) => {
  try {
    if (removedEntity.typeId !== "minecraft:fishing_hook") return;
    const id = removedEntity.id;
    system.run(() => onHookRemoved(id)); // before-events are read-only
  } catch {
    // ignore
  }
});

world.afterEvents.buttonPush.subscribe(({ block, source }) => {
  if (onComputerButton(block, source)) return;
  if (onNavButton(block, source)) return;
  if (!onWeaponButton(block, source)) onButton(block, source);
});

// --- Facility background loops ---------------------------------------------------------

const facilities = () => getCannons().filter((c) => c.kind === "apocalypse");

system.runInterval(() => {
  const f = facilities();
  if (f.length) runDefense(f);
}, DEFENSE.periodTicks);

let ambienceTick = 0;
system.runInterval(() => {
  const f = facilities();
  if (f.length) ambience(f, ambienceTick++);
}, 10);

system.runInterval(() => weaponAmbience(), 20);

// --- Commands ----------------------------------------------------------------------------

/** player id -> tick their /orbital:apocalypse confirmation expires */
const pendingConfirm = new Map();

function ok(message) {
  return { status: CustomCommandStatus.Success, message };
}
function fail(message) {
  return { status: CustomCommandStatus.Failure, message };
}
function playerOf(origin) {
  const e = origin.sourceEntity ?? origin.initiator;
  return e instanceof Player ? e : undefined;
}

function playerCommand(reg, name, description, run) {
  reg.registerCommand(
    { name, description, permissionLevel: CommandPermissionLevel.GameDirectors, cheatsRequired: false },
    (origin) => {
      const player = playerOf(origin);
      if (!player) return fail("Run this as a player.");
      system.run(() => run(player));
      return ok();
    }
  );
}

system.beforeEvents.startup.subscribe(({ customCommandRegistry: reg }) => {
  playerCommand(reg, "orbital:apocalypse", "Build PROJECT APOCALYPSE, the debuff orbital cannon facility (160x176x160; run twice to confirm).",
    (player) => {
      const now = system.currentTick;
      if ((pendingConfirm.get(player.id) ?? 0) < now) {
        pendingConfirm.set(player.id, now + 20 * 30);
        player.sendMessage(
          PREFIX + "§e§lWARNING:§r§e PROJECT APOCALYPSE replaces a 160 x 160 area in front of you, from 48 blocks below " +
            "your feet to 127 above. §cBack up your world first.§e Run §f/orbital:apocalypse§e again within 30 s to confirm."
        );
        return;
      }
      pendingConfirm.delete(player.id);
      placeMachine(player, "apocalypse");
    });

  playerCommand(reg, "orbital:detonator", "Get the DETONATOR fishing rod (cast = designate target, reel in = fire).", giveDetonator);
  playerCommand(reg, "orbital:remote", "Get the ORBITAL REMOTE: a menu to place and remove every machine.", giveRemote);
  playerCommand(reg, "orbital:remove", "Remove the nearest machine (within 64 blocks).", removeNearest);
});
