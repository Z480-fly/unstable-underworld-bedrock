# Orbital Weapons 3.9.0 (built into the Underworld map)

Vendored from Z480-fly/jarvis-glasses (branch `claude/friendly-franklin-y5xh4h`,
`orbital-weapons/` at cb7b929, v3.8.0) and changed for the map:

- **The Farlands launch base** (`scripts/farlands.js`, `scripts/farlands_layout.js`).
  A crying-obsidian pad at the Gate Field (built by `src/world/farlands_gate.ts`)
  sends you to x=50000, where a deck runs between all seven facilities, four sky
  cannons hang over it (one per orbital strike), and a TARGET COMPUTER button lets
  anyone (no operator needed) fire any weapon at a landmark, a player or typed
  coordinates. The base builds itself in the background a minute after the world
  first opens (about 2 minutes on a server) and saves its progress.
- **ORBITAL TNT**, a new orbital strike: 69 TNT in five rings.
- **Protected zones**: no strike may hit the spawn meadow, the Veil Castle,
  Purgatory, the map vault, the Farlands gate or the base. The map's build writes
  them into `scripts/farlands_config.js`.
- **Players' homes are protected**: no strike lands within 64 blocks of any bed a
  player has slept in (their spawn point, remembered in the world).
- **Far-away shots fixed.** Bedrock silently adds no ticking area when one is
  removed and one with the same name added in the same tick. The old single
  `orbital_target` name hit that on every second shot, so the payload landed in
  unloaded chunks (the "iffy" wither, warden and guardian shots). Targets now use
  a pool of names, and building tiles load with fresh names that are removed a
  little later (a shared chunk was being unloaded under the next tile).
- **Under the glass sky.** Targets from the computer search for ground below the
  Underworld's glass canopy, so payloads land on the ground and not on the glass.

`structures.zip` holds the facility structures (110 MB unpacked); `src/build.ts`
unpacks it into the world. Tests: the add-on's own 112 tests pass against these
scripts; `bun run smoke` covers the base on a real server.
