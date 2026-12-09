# Purgatory Escape (world pack)

Embedded in the world by `src/build.ts`, so it is on as soon as the world opens.

- **Every death sends you to Purgatory.** You wake in one of the intake cells on
  the east side of the hall. Press the button by the door.
- **Three Soul Keys:** the Switchboard (pull all 3 levers), the Lava Leap (easy
  parkour; you land in water) and the Mob Yard (two small waves).
- **The Jailer** waits in the Court for players with all three keys: an evoker
  with two skeleton guards, no vexes. Beating him opens the east gate for you.
- **Your things:** what you dropped when you died goes into your locker under the
  Evidence Room and comes back to you at the gate. (Nothing drops when
  `keepInventory` is on.)
- Keys and the Jailer stay won, so later deaths are just the walk out.
- While a prisoner you are in Adventure mode (no breaking or placing blocks);
  your old game mode comes back when you escape.
- **Mob pits** north (blazes, wither skeletons, magma cubes) and south
  (vindicators, pillagers, witches, evokers). Anyone can walk in through the east
  gate to farm them. Mobs are spawned by the script, so they work with mob
  spawning off; loot is dropped by the script when mob loot is off, plus a
  Purgatory bonus (emeralds, gold, the odd diamond).

`scripts/layout.js` is generated from `src/world/purgatory_escape.ts`
(`bun run src/tools/write-escape-layout.ts`); a test keeps it in sync.
