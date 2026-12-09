# Keeps a trader in each stall of the Veil Castle's trading hall.
# Runs every tick from tick.json. Stall positions come from TRADER_SPOTS in
# src/world/veil_castle_grounds.ts.
#
# Each stall's trader carries its own tag (uw_stall_N). A stall is restocked only
# while a player is within 48 blocks (so the chunk is loaded) and no entity with
# that tag exists, so a trader that dies is replaced but one that somehow got
# out is never duplicated.
#
# Curtain-wall stalls hold vanilla villagers, given the job that matches the
# workstation in the stall. They are summoned as minecraft:villager, which is
# the villager_v2 entity (`summon minecraft:villager_v2` does not parse).
# Hall-side stalls hold Soul Keeper traders.

# Stall 1: librarian
execute positioned -168.5 47 166.5 if entity @p[r=48] unless entity @e[type=minecraft:villager,tag=uw_stall_1] run summon minecraft:villager -168.5 47 166.5
execute positioned -168.5 47 166.5 as @e[type=minecraft:villager,r=1.5,tag=!uw_castle_stall,c=1] run event entity @s minecraft:become_librarian
execute positioned -168.5 47 166.5 as @e[type=minecraft:villager,r=1.5,tag=!uw_castle_stall,c=1] run tag @s add uw_stall_1
execute positioned -168.5 47 166.5 as @e[type=minecraft:villager,r=1.5,tag=uw_stall_1] run tag @s add uw_castle_stall

# Stall 2: toolsmith
execute positioned -165.5 47 166.5 if entity @p[r=48] unless entity @e[type=minecraft:villager,tag=uw_stall_2] run summon minecraft:villager -165.5 47 166.5
execute positioned -165.5 47 166.5 as @e[type=minecraft:villager,r=1.5,tag=!uw_castle_stall,c=1] run event entity @s minecraft:become_toolsmith
execute positioned -165.5 47 166.5 as @e[type=minecraft:villager,r=1.5,tag=!uw_castle_stall,c=1] run tag @s add uw_stall_2
execute positioned -165.5 47 166.5 as @e[type=minecraft:villager,r=1.5,tag=uw_stall_2] run tag @s add uw_castle_stall

# Stall 3: cleric
execute positioned -162.5 47 166.5 if entity @p[r=48] unless entity @e[type=minecraft:villager,tag=uw_stall_3] run summon minecraft:villager -162.5 47 166.5
execute positioned -162.5 47 166.5 as @e[type=minecraft:villager,r=1.5,tag=!uw_castle_stall,c=1] run event entity @s minecraft:become_cleric
execute positioned -162.5 47 166.5 as @e[type=minecraft:villager,r=1.5,tag=!uw_castle_stall,c=1] run tag @s add uw_stall_3
execute positioned -162.5 47 166.5 as @e[type=minecraft:villager,r=1.5,tag=uw_stall_3] run tag @s add uw_castle_stall

# Stall 4: cartographer
execute positioned -159.5 47 166.5 if entity @p[r=48] unless entity @e[type=minecraft:villager,tag=uw_stall_4] run summon minecraft:villager -159.5 47 166.5
execute positioned -159.5 47 166.5 as @e[type=minecraft:villager,r=1.5,tag=!uw_castle_stall,c=1] run event entity @s minecraft:become_cartographer
execute positioned -159.5 47 166.5 as @e[type=minecraft:villager,r=1.5,tag=!uw_castle_stall,c=1] run tag @s add uw_stall_4
execute positioned -159.5 47 166.5 as @e[type=minecraft:villager,r=1.5,tag=uw_stall_4] run tag @s add uw_castle_stall

# Stall 5: soul keeper
execute positioned -167.5 47 155.5 if entity @p[r=48] unless entity @e[type=soulkeepers:soul_keeper_trader,tag=uw_stall_5] run summon soulkeepers:soul_keeper_trader -167.5 47 155.5 0 0 soulkeepers:become_stall_keeper
execute positioned -167.5 47 155.5 as @e[type=soulkeepers:soul_keeper_trader,r=1.5,tag=!uw_castle_stall,c=1] run tag @s add uw_stall_5
execute positioned -167.5 47 155.5 as @e[type=soulkeepers:soul_keeper_trader,r=1.5,tag=uw_stall_5] run tag @s add uw_castle_stall

# Stall 6: soul keeper
execute positioned -157.5 47 155.5 if entity @p[r=48] unless entity @e[type=soulkeepers:soul_keeper_trader,tag=uw_stall_6] run summon soulkeepers:soul_keeper_trader -157.5 47 155.5 0 0 soulkeepers:become_stall_keeper
execute positioned -157.5 47 155.5 as @e[type=soulkeepers:soul_keeper_trader,r=1.5,tag=!uw_castle_stall,c=1] run tag @s add uw_stall_6
execute positioned -157.5 47 155.5 as @e[type=soulkeepers:soul_keeper_trader,r=1.5,tag=uw_stall_6] run tag @s add uw_castle_stall
