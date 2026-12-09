# Keeps one Soul Keeper trader in each stall of the Veil Castle's trading hall.
# Runs every tick from tick.json. A stall is only restocked while a player is
# within 48 blocks (so the chunk is loaded) and the stall is empty.
# Stall positions come from TRADER_SPOTS in src/world/veil_castle_grounds.ts.
execute positioned -168.5 47 166.5 if entity @p[r=48] unless entity @e[type=soulkeepers:soul_keeper_trader,r=1.5] run summon soulkeepers:soul_keeper_trader -168.5 47 166.5
execute positioned -165.5 47 166.5 if entity @p[r=48] unless entity @e[type=soulkeepers:soul_keeper_trader,r=1.5] run summon soulkeepers:soul_keeper_trader -165.5 47 166.5
execute positioned -162.5 47 166.5 if entity @p[r=48] unless entity @e[type=soulkeepers:soul_keeper_trader,r=1.5] run summon soulkeepers:soul_keeper_trader -162.5 47 166.5
execute positioned -159.5 47 166.5 if entity @p[r=48] unless entity @e[type=soulkeepers:soul_keeper_trader,r=1.5] run summon soulkeepers:soul_keeper_trader -159.5 47 166.5
execute positioned -167.5 47 155.5 if entity @p[r=48] unless entity @e[type=soulkeepers:soul_keeper_trader,r=1.5] run summon soulkeepers:soul_keeper_trader -167.5 47 155.5
execute positioned -157.5 47 155.5 if entity @p[r=48] unless entity @e[type=soulkeepers:soul_keeper_trader,r=1.5] run summon soulkeepers:soul_keeper_trader -157.5 47 155.5
