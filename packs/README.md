# Soul Keepers

Behaviour + resource pack that populates the Underworld with mobs. This is the
**addon half** of the mob request — the map half is the Sunken City and the
Warden's Deep Dark, already in the `.mcworld`.

**Version 1.0.8.** Mobs walk, fight and drop loot, traders trade (1.0.8 fixes). The custom models and hand-painted textures from 1.0.6,
plus Keepers posted at 19 landmarks: Bruisers guard gates, yards and halls,
Archers stand on towers and walls, Ashen Blazes haunt the Ashen Reaches, the
Splice and the End Ruin, and Keeper traders keep shop at the Glassworks, the
Abandoned Village and the Portal Lobby. Each post holds one Keeper; a killed
one comes back after about 3 minutes (traders after 30 seconds), and one that
wanders off is sent back when no player is near. The posts are in
`soul-keepers-bp/scripts/landmarks.js`, which `scripts/spawner.js` imports.
Random Keepers do not spawn at the meadow, the bridge, the Breach, the castle,
the Portal Lobby, the Glassworks or the Abandoned Village.

## Built into the world

`bun run build:map` copies both packs into the world, under
`behavior_packs/soul_keepers_bp` and `resource_packs/soul_keepers_rp`, and names
them in `world_behavior_packs.json` / `world_resource_packs.json`. Importing
`dist/Underworld-Simulator-Remastered.mcworld` is all a player has to do: the
Keepers are on when the world opens, with nothing to import or tick first.

`bun run build:packs` still writes `dist/soul-keepers-rp.mcpack` and
`dist/soul-keepers-bp.mcpack`, for putting the Keepers into other worlds.

## Testing the mobs

The packs do not spawn anything on their own until a mob actually spawns in a
sculk area — the Warden's Deep Dark and the Sunken City are the only places in
the world with enough sculk. For a quick check, run:

```
/function spawn_keeper_party
```

That summons one of everything at your feet: the archer, the bruiser, the ashen
blaze, the trader and a warden. Cheats must be on.

## What each mob is

| Mob | What it does |
| --- | --- |
| `soulkeepers:soul_keeper_trader` | Wandering-trader behaviour with a trade table selling gold, gold blocks, netherite scrap, netherite ingots and the two Keeper items. Takes damage at half rate from players. |
| `soulkeepers:soul_keeper_skeleton` | Archer. Flame + Infinity + Unbreaking III bow, full Protection IV netherite. |
| `soulkeepers:soul_keeper_zombie` | Bruiser. Sharpness V + Fire Aspect II netherite sword, full Protection IV netherite. |
| `soulkeepers:ashen_blaze` | Fires the `soulkeepers:wither_skull` projectile, which deals impact damage and triggers the wither effect. Full Protection IV netherite. |
| `soulkeepers:wither_skull` | The projectile. Not spawnable. |

The mob **behaviour, health, AI and loot are in the entity JSON**, and their
**enchanted gear comes from the equipment loot tables** in
`loot_tables/equipment/`. The only script is the spawner (`scripts/spawner.js`
with `scripts/landmarks.js`), which keeps the landmark posts filled.

The **models and textures are hand-made** (1.0.6): custom geometry
`geometry.soulkeepers.{bruiser,archer,blaze,trader}` with 128-wide textures in
`textures/entity/soulkeepers/`, plus `*_glow` overlays drawn with the vanilla
`warden_bioluminescent_layer` material so the green parts glow in the dark.

## Known gaps — read before assuming it works

The 1.0.7 posts were all checked on a Bedrock Dedicated Server. The notes
below are older and were written before the pack was loaded in a game.

- **The Ashen Blaze's wither skulls need the Custom Projectiles experimental
  toggle.** A custom projectile *entity* is gated behind that toggle, and a pack
  imported on a phone is exactly the situation where it is not switched on. The
  blaze has a melee attack as a fallback for that reason: without the toggle it
  is still a threat, it just does not throw skulls. Turn the toggle on in world
  settings to see it work as intended.
- **The trade screen has not been seen opening on a custom entity.** The
  component shape is now the documented one (`table` pointing at a trade table
  file, `interactions` wrapping the interact fields), but whether the UI opens
  on a bespoke entity rather than an override of `minecraft:wandering_trader` is
  the part most likely to still need adjusting.

## What was wrong, and how it was found

Every one of these was a component or property that **does not exist**, so the
game silently ignored it. The pack parsed, the pack validated, and the mobs did
nothing:

- `minecraft:behavior.shoot` — not a component in any version. This is why the
  archer and the blaze never shot anything. A Bedrock mob fires via the
  `minecraft:shooter` **component**, which `minecraft:behavior.ranged_attack`
  then reads to learn what to fire.
- `minecraft:trade_table.table_id` / `.new_trades` — neither is a property of
  that component. There is no inline trade list; `table` is a *path* to a trade
  table file.
- `minecraft:interact` with `interact_text` / `use_item` / `interact_event` set
  directly on the component — all three belong inside an entry in
  `interactions`, and on the component itself they are dropped, which left the
  trader with no way to be interacted with at all.
- `minecraft:behavior.look_at_player.look_frequency`, `behavior.melee_attack.can_leap`,
  `equipment.reset_on_spawn` — properties that do not exist; the real one is
  `look_time`.
- `minecraft:behavior.walk_in_water` and `behavior.jump_avoiding_block` — not
  components.
- `minecraft:repairable` takes a `repair_items` array of
  `{ items, repair_amount }`, not a map of item id to `{ durability, repair_cost }`.
- `minecraft:equipment.table` pointed at `equipment/keeper_skeleton.json` and
  `equipment/keeper_zombie.json`, **which did not exist**.
- The trader's client entity declared a cloak geometry, material and texture
  that its single render controller never bound, so the cloak was never drawn.
- `minecraft:icon` pointed at texture keys that were not registered in
  `textures/item_texture.json` (which did not exist either).
- The wither skull projectile had a behaviour-pack entity and **no
  resource-pack one at all**.

These were found by auditing the pack against the community Bedrock JSON schema
(`Blockception/Minecraft-bedrock-json-schemas`) rather than by reading it, which
is why they are worth writing down: nothing about any of them is visible from
the file itself.

## What `validate:pack` checks now

`bun run validate:pack` — and it runs in `bun test` as well, via
`src/tools/pack.test.ts`, so a pack regression fails the normal test suite:

- every file parses, and every identifier obeys Bedrock's namespace rules;
- every `minecraft:` reference resolves in the real 1.26.51 dataset (this is
  what caught `minecraft:dark` being Java-only during development);
- **every `textures/...` path is a PNG that actually ships**;
- **every item icon is registered in `textures/item_texture.json`**;
- **every loot table, equipment table and trade table a component points at
  exists on disk**;
- **every render controller, animation, geometry, material and texture an entity
  names exists** — and, in the direction that actually bit this pack, **every
  geometry, material and texture an entity declares is bound by one of its
  render controllers**, so nothing can be declared and then silently never
  drawn;
- **every `soulkeepers:` reference resolves to something the pack declares**;
