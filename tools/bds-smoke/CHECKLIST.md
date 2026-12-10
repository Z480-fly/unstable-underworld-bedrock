# Underworld build checklist

Run `bun run smoke` before handing out **any** build of the world or the Soul
Keepers pack. It builds the world, loads it on a real Bedrock Dedicated Server
with a simulated Survival player, and runs every check below. It fails on any
FAIL line and on any content-log error (a bad JSON field, a script exception).

Server setup, once per machine: `cat server/bedrock-server-*.zip.part* > bds.zip`
from the private `Z480-fly/bedrock-toolkit` repo, unzip it to `/tmp/bds` (or set
`BDS_DIR`). Add `SMOKE_ONLY=archer,purgatory` to run only the named checks and
`SMOKE_VERBOSE=1` to see the whole server log.

## What it checks

**World rules.** doMobLoot, doTileDrops, doMobSpawning on; keepInventory off;
difficulty Normal (the server runs at the world's own level.dat difficulty).
Rain is cleared first: it puts fire out and hides the fire-on-hit checks.

**First join.** Survival, at the meadow spawn, not sent to Purgatory, starter
kit in the inventory, starter chest beside spawn filled, a Keeper's Cache chest
has emeralds.

**Blocks.** A Survival player can break a block, the block drops an item, and
the player can place a block.

**Each hostile Keeper (Bruiser, Archer, Ashen Blaze).** Moves toward the player
or shoots; hurts the player; dies to the starter stone sword in 20 hits or
fewer; drops loot and XP. The player gets 10 extra hearts (Health Boost) in
the fight checks so Normal-difficulty hits can be measured without dying.

- **Fight (45 s, sidestepping):** keeps hitting in every 15 s window; average
  hit Bruiser/Archer/Blaze at least 6/4/4; Bruiser and Archer set you on fire,
  blaze skulls wither you.
- **Chase (real Underworld terrain at the ruins_floor post):** the player walks
  18 blocks away; the Keeper follows and lands hits in the next 20 s.
- **Gear tiers:** hits to kill with wooden..netherite swords; stone at most 16,
  netherite at least 4 (Keepers wear Protection IV netherite).
- **Diamond armor:** 30 s next to each Keeper in full diamond still costs at
  least 10 damage (fire and wither go through armor).

**Traders.** A Keeper trader accepts a tap. The simulated player cannot see
screens, so **open a trade on a phone once per pack change**. The pack test
(`src/tools/pack.test.ts`) checks the trader has what the trade screen needs. Every trade's item is
rolled once from a loot table built from the trade file; all gear and books
must come out enchanted.

**Landmark posts.** A post fills with its Keeper and the Keeper comes at a
player.

**Underworld Map and checkpoints.** The map is in the inventory on first
join; walking up to a shrine marks it found and writes its sign; travel works
to a found checkpoint and not to an unfound one; the master map is in its vault;
a lost map comes back at a shrine; no map travel out of Purgatory.

**Purgatory.** Dying sends you to a cell in Adventure mode; leaving without the
gate puts you back in Survival; 3 keys and the Jailer let you out the gate in
Survival, outside the wing.

**Content log.** No errors from any pack while all of that runs.

## Still check by hand on a phone

- The trade screen opens on a Keeper trader and the trades are there.
- Models and textures look right (the server has no renderer).
- Sounds, particles, the glow layer.
- The map picture itself and the checkpoint list screen (tap and hold the map).

## When you add something

Add a check to `tools/bds-smoke/pack/scripts/smoke.js` for every new thing a
player is meant to be able to do. Run the check against the old build first and
watch it fail, so you know it can.

**Farlands base (Orbital Weapons).** The base builds itself within 6 minutes
of the world opening (deck, sky cannons, all 7 facilities); the Gate Field pad
is there and sends you to the base; the target computer button and the
detonator chest are there; falling off the base is caught; ORBITAL TNT and the
Wither Cannon fired from the base land on an Underworld landmark 50,000 blocks
away; a strike at the spawn meadow is refused; the pad home returns you to the
Gate Field. The target computer's menus are screens, so **fire one weapon from
the computer on a phone once per pack change**.
