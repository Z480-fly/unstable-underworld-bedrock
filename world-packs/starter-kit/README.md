# Underworld Starter Kit

A tiny behaviour pack that is **built into the `.mcworld`** (under
`behavior_packs/` inside the world), so there is nothing extra to import: open
the world and it is already on.

The first time each player spawns they get:

| Item | Count |
| --- | --- |
| Stone sword | 1 |
| Stone pickaxe | 1 |
| Stone axe | 1 |
| Stone shovel | 1 |
| Torch | 16 |
| Bread | 8 |

It works by running `functions/starter_kit.mcfunction` every tick: any player
without the `uw_starter_kit` tag gets the kit and is tagged. The tag survives
death, so respawning does not hand out a second kit. To give someone the kit
again, run `/tag <player> remove uw_starter_kit`.

## Starter chest (backup)

As a backup, a chest is also placed beside the world spawn once per world,
with two sets of stone tools, 32 torches, 16 bread and 16 oak logs. Its
function (`starter_chest.mcfunction`) is generated at build time by
`src/world/starter_chest.ts`, so it follows the spawn and finds a spot where a
chest fits. A `uw_chest_done` score on the `uw_starter` objective marks it as done,
so an emptied or broken chest is not refilled.

No cheats, experiments or scripting are needed: functions run from `tick.json`
work in any world. It is separate from the Soul Keepers packs and does not
depend on them.

To change the kit, edit the `give` lines in `functions/starter_kit.mcfunction`
and rebuild the world (`bun run build:map`). If you change it after people
have already imported the world, bump `header.version` in `manifest.json` too.
