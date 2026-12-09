# Unstable SMP — The Underworld, rebuilt for Minecraft Bedrock

A **procedural reconstruction of the physical Underworld map** (the *Underworld Simulator* /
*Underworld Simulator Remastered* arena from the Unstable SMP), built from scratch as an
importable **Minecraft Bedrock `.mcworld`** and optimised for iPhone / mobile.

> **Map only.** No simulator, no lobby, no simulator UI, no bots or NPCs, no combat systems,
> no extra gameplay mechanics and no addons, apart from a small starter kit
> (basic stone tools, torches and bread on each player's first spawn; see
> `world-packs/starter-kit/`). Just the world: terrain, elevation,
> buildings, landmarks, roads and atmosphere.
>
> No original map files are redistributed. Everything in `src/` is generated from the public
> references listed below.

---

## Get the world

The generated world ships with the repository:

| File | Description |
| --- | --- |
| `dist/Underworld-Simulator-Remastered.mcworld` | Importable Bedrock world (~1.7 MB) |
| `docs/map-preview.jpg` | Top-down render of the realm (also used as the world icon) |

**Importing on iPhone / iPad**

1. Download `dist/Underworld-Simulator-Remastered.mcworld` (for example from GitHub, or AirDrop
   it to the device).
2. Tap the file in **Files**. iOS hands `.mcworld` to Minecraft, which imports it and shows it in
   the world list as *Underworld Simulator Remastered*.
3. Open the world. You spawn in Survival on the **Overworld Gate** — a grassy plains meadow just
   south of the Underworld. Walk off into the normal Overworld for regular survival, or take the
   bridge north across the void and straight into the Underworld, where it ends at **The Breach** —
   the crater Wemmbu and Boosfer fell into.

Manual install (Android / Windows / console paths) works too: the `.mcworld` is an ordinary ZIP,
so it can also be extracted into `minecraftWorlds/<folder>/` with `level.dat` and `db/` at the root.

Reproducing it from source: `bun install && bun run build:map`.

---

## References used

The request named four references. They were used like this:

| Reference | What it contributed |
| --- | --- |
| [Unstable SMP Simulator modpack](https://modrinth.com/modpack/theunstablesmpsimulator) (Modrinth) | Confirms *Underworld simulator* / *Underworld simulator Remastered* exist as maps in the simulator pack (~6 GB of Java maps). Establishes the target: a famous, frequently-played arena, not a generic Nether. |
| [Wemmbu — Wemmbu Vs The Underworld Simulator](https://www.youtube.com/watch?v=r6CNba1D_EE) | The debut of the dimension: falling through a void trap in the Nether, the brewing tower, the giant castle with caged players in front, the laggy **gold block in the middle of the castle**, the Soul Keepers, the void-trap base, escaping back up through bedrock. |
| [Spoke — Exploring Minecraft's Forgotten Dimension](https://www.youtube.com/watch?v=lA1ohDqw8XA) | The west route: an endless plain of broken structures, terrain degenerating into void gaps, the gate that opens from a lectern, the escape-room dungeons, the **glass bridges**, the sky darkening toward the End, and the **Citadel** — the library far out west. |
| [Parrot — Escaping the Minecraft Underworld](https://www.youtube.com/watch?v=BWmWZTDxFrk) | The long overland route: the tower ringed by a **wheat field** and its activated wall, the cliff to the void, the ravine crossing, the valley between two mountains that opens into a labyrinth, the **abandoned village** with its castle, the cave gate and statue-lined pit, the **tomb of the Mage of the Deep**, a powder-snow pocket, the nether-like lava reach and its huge lava lake with an island of three striders, and finally the destroyed castle whose pressure plates open the way home. |

Video descriptions alone are thin, so the narrative details above were cross-checked against the
community wiki for the series (Unstable Universe wiki — `The Underworld`, `I Escaped Minecraft's
Forgotten Dimension`, `Exploring Minecraft's Forgotten Dimension`, `Escaping the Minecraft
Underworld`), which uses the maps' own footage as its source and names the areas exactly as the
request does: **The Castle, Center, The Fields, Citadel, Ruins, Dungeon, the Graveyard, the void
castles and glass bridges**.

Useful quotes the reconstruction leans on:

* *"The Underworld is a dark place filled with patches of soul sand and soil as well as several
  deep chasms. Almost everything is gray or black… It is home to several locations including a
  castle, a graveyard, and a series of partially destroyed bridges."*
* *"Sometimes these barren wastelands fracture to void."*
* *"The sky and void grow increasingly darker as the proximity to the end shortens."*
* *"In The Underworld coordinates are broken."*
* *"The Citadel is a massive library which houses the knowledge of almost everything that has
  ever happened on Unstable."*
* *"The gold block is located in (about) the middle of the castle."*

---

## The map

Realm footprint: **704 × 704 blocks** (44 × 44 chunks), centred on `0,0`, floating in the void —
316 764 of its 495 616 columns are land. Surface heights run from **y≈18 to y≈91**; the plate is
roughly 26 blocks thick and tapers into nothing at its edges. North is `-Z`, east is `+X`.

| Landmark | Centre (x, z) | What it is |
| --- | --- | --- |
| **The Breach** (spawn) | `0, 152` | The impact crater and shattered bedrock spire they fell through, with cages and a Soul Keeper outpost. |
| **The Ruined Castle** (exit) | `68, 146` | Parrot's destroyed castle: two pressure-plate platforms and a hidden Nether portal vault. |
| **The Ashen Reaches** | `120, 132` | Nether-like lava reach: a 42-block-radius lava lake, lava mountains, an island with a dock and three strider moorings. |
| **The Fields** | `112, 20` | Seven wheat terraces behind a ring wall, the brewing tower, cottages, silos, a well and hay. |
| **The Center** | `0, 40` | The Withered Castle — 100 × 88 curtain wall, four gates, four corner towers, cages in front — with the **Gold Block monument** on a gilded plinth at the exact middle. |
| **The Ruins** | `40, -60` | Broken viaduct, collapsed arches, fallen columns, a single intact obelisk. |
| **The Graveyard** | `-58, -78` | Grave rows, a ruined chapel, a crypt stair down to a lit burial chamber, dead trees. |
| **The Nether Portal Lobby** | `-221, 133` | The walled green-stone court of **twenty** obsidian portal frames set into its long walls, entered through a great dark-oak door in a polished-andesite frame, gold ore glinting in the tuff. Re-sited to the coordinates in the reference screenshot; the causeway east from its door is the Veil Castle's approach. |
| **The Veil Castle** | `-179, 133` | The one pale building in the Underworld: quartz and sandstone, blue and teal roofs, a drum and dome that push up into the canopy band, green stained-glass **eyes** over the great hall and flat in the plaza, and a purple carpet running the length of the causeway, through the gate and down the hall to the dais. Furnished throughout - pews, a throne, a library in each wing, a compass-rose rotunda under the dome. Sited on the paved plaza in the placement screenshot. Under it, cut into the rock: a three-hall **undercroft** with the same eyes, the same mandala vaults and a stair down out of the great hall, ending at a 3x3 of nether portal frame laid flat in the floor the way an end portal frame goes. |
| **The Citadel** | `-158, 40` | The great library: three floors of shelves around a domed atrium open to the dark sky, and the exit stairwell with its ladder and broken bedrock. |
| **The Pit / Tomb of the Mage of the Deep** | `-158, -70` | Statue-ringed pit with a spiral ramp, sculk tomb with sensors and shriekers, muffled corridors out, and the lava-trap corridor on the surface. |
| **The Void Castles** | `-78…-102, 36…42` | Three floating castle islands in the western gulf, each holding an escape room (redstone-lamp floor, flooded maze, copper-bulb and slime floor), linked only by **glass bridges**. |
| **Maze Valley** | `120, -128` | The valley between two mountains, a gatehouse, and a walled labyrinth with a hidden stair out. |
| **The Abandoned Village** | `118, -178` | Eight house plots (some ruined), a small keep, wells, gardens, hay, lamps, dead trees. |
| **The Frost Pocket** | `-64, 168` | A bowl of snow, powder snow, ice and blue ice with dead pines and the secret stair in from the tomb. |
| **The Glassworks** | `188, 226` | The Soul Keepers' glazing hall: a 30 × 60 stained-glass hall in blackstone frames, four full-height window bays a side, a rose window at each gable, a half-collapsed glass roof, a glass bridge and a green glass crystal - and 4 800-odd glass blocks in all. |
| **The Gate Field** *(cut portals)* | `252, -116` | Eighteen nether portals in three colonnades, each one failed differently: **whole** (frame and lit portal), **cut** (the frame sheared off above head height, only the lower portal left), **collapsed** (jambs and obsidian rubble), plus a ten-wide grand gate. |
| **The End Ruin** | `-246, -170` | The dark end of the realm: an end stone and purpur plaza on an obsidian rim, six obsidian pillars with end-rod crowns, **four broken end portals**, a shard of the End hanging overhead, and the only `end_portal` blocks in the world. |

### How the areas relate

* **The Long Walk West** (`z = 40`) is the spine: Fields → Center → through the west gate →
  across the **void gulf**, which can only be crossed by the void castles' glass bridges →
  the Citadel's east gate. The western landmass (Citadel, Pit/Tomb, Portal Lobby) is an island in
  its own right — you *must* pass the escape-room castles to reach the library, exactly as Spoke does.
* **The Breach Road** runs north from spawn into the Center's south gate; a road leaves the north
  gate for the Graveyard, with spurs to the Ruins and on to Maze Valley and the Village.
* **The southern ring** closes the loop: Breach → Ruined Castle → Ashen Reaches → Fields →
  village roads → Portal Lobby → (west island) → Frost Pocket → back to the Breach. Parrot's
  video route, clockwise.
* The eastern **void fracture** and the northern **fracture** cut the plate apart; roads crossing
  them are bridged, and the bridges are deliberately **broken**.
* **The west darkens toward the End.** The surface palette ramps from the grey plain just west of the
  Center through the void castles and the Citadel to black rock at the rim: blackstone, polished
  blackstone, basalt, crying obsidian and black concrete climb from ~17 % of the ground east of the
  Center, through ~27 % around the Citadel, to ~43 % in the far-west band (`darkEdgeStartX` /
  `darkEdgeX` in `config.ts`). The ruin
  masonry darkens with it, so the broken structures out west are built from the same black stone the
  ground there is made of. A test holds the gradient in place — the old ramp began *past* the Citadel
  and only ever tinted the empty rim.

Atmosphere is entirely block-built: soul lanterns and soul fire, crying obsidian, sculk, soul
sand/soil flats, obsidian cairns along the void rim, grave lanterns and the glass canopy. The world
now runs normal survival rules (see *The Overworld Gate* below), so the sky follows the day cycle.

### The outer ring

The realm was first built at 512 × 512 (radius 220) and every landmark sat inside ±200, so the map
had no land beyond the old rim. It is now **704 × 704** (radius 300): the plate carries an outer ring
of terrain of its own - a southern range, east highlands, a northern basin and a far-western spine,
plus a southern canyon, a second void fracture west of the Citadel and a dry ravine across the
east - and three new places stand in it:

* **The Glassworks** (`188, 226`) - the hall the Soul Keepers' glazing is made in. The map had
  stained glass only as two grey chapel windows, a ring of green on a handful of towers and the
  glass bridges; now **every tower and every house in the realm is glazed**, with two blocks of
  stained glass under a stone lintel per opening, and the Glassworks itself carries window bays,
  rose windows, a glazed roof, a glass bridge and a green glass crystal. The world went from a few
  hundred glass blocks to **4 789** (3 398 of them stained).
* **The Gate Field** (`252, -116`) - the "cut portals": nether portals that failed mid-frame.
  `portalFrame` grew a `broken` variant for it, and the field shows whole, sheared-off and collapsed
  gates side by side, with obsidian rubble and caged gates taken out of use.
* **The End Ruin** (`-246, -170`) - the end of the darkening west. `brokenEndPortal()` had been
  written and *never called*, so the map contained no end portal at all; it now has four shattered
  ones, end stone and purpur in an obsidian plaza, end-rod pillars and a shard of the End overhead.

These three places are **additions, not reconstructions**: the references describe the Soul Keepers'
green glazing and the twenty-portal lobby, but not a glazing hall, a gate field or an End ruin. They
extend what the sources imply rather than contradict them (same palette, same masonry, same
atmosphere), and everything else in the map is unchanged.

### The Veil Castle and the portal court

Two more places stand in the far west, on ground the old map left as open wasteland, and both come
straight from screenshots:

* **The Veil Castle** (`-179, 133`) - sited on the paved plaza in the placement screenshot
  (`Position: -179, 46, 133`), which is now its forecourt. It is the **only pale building in the
  Underworld**: quartz and sandstone where everything else is grey and black, blue and teal roofs, a
  drum and dome carried up to y104 so the spires push into the canopy band, and a purple carpet running
  the whole 55-block approach - causeway, gate, outer court, hall - to a dais at the back. The castle's
  west gate faces the portal court across the causeway.

  The building is **furnished**, which is the part a build like this gets wrong by
  default: every reference photograph was taken from outside, so nothing forces the inside to exist.
  The great hall has a colonnade, pews in rows either side of the aisle, banners, three chandeliers on
  chains, a tiered dais and a throne; both wings are library galleries with bookcases and refectory
  tables; the rotunda under the dome has a compass-rose floor in glass and stone, eight piers and a ring
  of chandeliers.

  The hall is **two storeys**, as the references are: a barrel vault with a mandala of concentric rings
  and twelve dark spokes laid in its own surface, and below it a **gallery running down both sides** -
  a three-wide dark-oak deck ten courses over the paving, on the line of the colonnade, with a rail,
  banners hung off it and corbels underneath, reached by two mirrored staircases at the ends of the hall.

  Every room is asserted **walkable**, which is the actual requirement and the one thing a screenshot
  cannot check. A BFS floods real standable cells from the middle of the hall - four-way, one step up or
  down - and 16 named cells must be in the set, including both stair feet, both stair tops and four
  points on each gallery. Counting doors does not work: a door cut before the room behind it is built
  gets paved over again. That check is what found the newel post standing in its own staircase, the
  colonnade piers standing in the staircases, the wall banners running up through the gallery deck, and
  the pews sitting in the nave - none of which is visible from outside the building.

  The green medallions on the facade are **eyes**, not roundels: an almond of white sclera with a
  green iris, a black pupil and a sea-lantern catchlight, in a chiselled sandstone socket. Nine of them -
  three across the great hall's west face, one over each gate, one in the tympanum over the rotunda
  door, and two laid flat, one in the forecourt paving and one on the rotunda dais looking up into the
  dome. A circle in a stone ring is a rose window; a circle with a pupil is a face, and a test pins the
  lid line shut at the corners so the difference cannot regress.
* **The undercroft** - "make an underground area for the castle, eye style, same style of castle, make
  it big, and make sure you hit no builds". Three halls, 64 x 69 of floor, cut into the rock *under* the
  castle and reached by a switchback stair opened out of the great hall's own paving: the same
  masonry, the same purple carpet, the same colonnades, the same barrel-vaulted mandalas and an eye on
  all four walls of every hall. The bottom of it carries the last thing the request asked for - a 3x3
  ring of **nether portal frame laid flat in the floor the way an end portal frame goes**, with a lit
  `minecraft:portal` standing in the middle of it, bedded into a compass of the castle's own glass
  under the great eye on the back wall. Bedrock 1.26.51 has no `minecraft:nether_portal_frame` block,
  so the ring is crying obsidian: what a nether portal is actually built from.

  "Hit no builds" is the constraint that shapes every number in it, and it is asserted rather than
  assumed. The undercroft is built *after* the surface castle and the portal lobby, so everything it
  writes is a subtraction from work that already exists. It is therefore inset inside the castle's own
  ground plate (so the castle's floor is its ceiling), stopped short of the causeway's arch piers at
  x -208 and -200 - the one piece of the castle that reaches *below* its own floor - and stopped short
  of the portal lobby at x -211, whose substructure reaches y18. It never writes a block above y45, and
  it never touches the height map: the first version cleared y5 to y54 over 97x97 and called
  `setSurface(x, z, 5)` on every cell, which took the castle's floor out from under itself, cut the
  lobby in half, and told the height map the castle was standing on air. A test now counts the holes in
  the castle's plate (41, all of them the stair), the columns whose surface moved, the arch piers, and
  the lobby's own paving.
* **The Nether Portal Lobby** (`-221, 133`) - re-sited from the old blackstone plaza at
  `-158, 140` to the coordinates in the reference screenshot (`Position: -219, 45, 125`) and re-faced
  to match it: a walled court of green deepslate and tuff with gold ore in the stone, the **twenty**
  portal frames set *into* its long walls rather than standing loose on a floor, and a great dark-oak
  door in a polished-andesite frame on the axis. Bedrock has no `black_andesite` block, so the frame
  is `polished_andesite`.

### The Overworld Gate (spawn) and the bridge in

New players start outside the Underworld, so they can choose: regular survival, or straight in.

* **The meadow** (`-40, 392`, chunks `cx -7..-1, cz 22..27`) is hand-built Overworld: plains biome,
  grass and dirt over stone with the usual ores at their usual heights, deepslate and a bedrock floor
  at y -64, oak and birch trees, flowers and a pond. The spawn plaza in the middle has lamp posts,
  benches and a crafting table. Everywhere around it the game generates normal terrain, except the
  north side, where the meadow ends at a cliff over the void.
* **The bridge** leaves the meadow through a stone arch at the cliff edge (`-40, 352`), crosses the
  void (stone brick and lanterns, then polished blackstone and soul lanterns after the threshold
  arch halfway over), lands on the south coast west of the southern range, and runs on as a causeway
  to The Breach's south edge (`-20, 183`). The deck never steps more than half a block (every half
  step is a slab), so it is walkable end to end without jumping; `overworld_gate.test.ts` walks it.
* The world spawn is the plaza. The Underworld's starter kit, if installed, still hands its tools
  to each new player on first spawn, which is now the meadow.

### Sky beacons

Every landmark has a **colour beacon**: a slender, banded mast of stained glass on a netherite spine
that stands **on the landmark's own roof** and carries a lit crown sixteen courses above it. The masts
are deliberately short - the crown is a mark on a roof, not a tower beside the building - and the beams
still have to be seen from the air, so every crown cuts a three-wide **skylight** up through the canopy
band above it. It is the one thing in the world that is never behind glass, which is the point - the
Underworld is a near-flat grey plate under a sheet of overlapping glass, and before this there was no
way to tell where you were from the air.

The crown is a real `minecraft:beacon` block on a real **beacon pyramid**: a solid 5x5 of netherite
with a 3x3 of iron above it, and two decorative accent rings below that. The pyramid is the whole trick.
A beacon's `power_level` is a *cache*, not a fact - the game recomputes the power from the blocks
underneath every time the chunk loads and overwrites whatever the file said - so a mast capped with a
3x3 collar, however it is written, is reset to unlit on load and shows no beam at all. 3x3 scores zero;
level 1 needs a complete 5x5 of base material. The accent is kept strictly off the two load-bearing
tiers for the same reason: a single pane of glass in the middle of the base voids it, and a test asserts
all 25 blocks of every base by name.

The crown stands on its own landmark's roof and not at a single flat y121, because an active beacon
draws its beam from its own block upward and anything above it - the glowstone flame that used to be
there - cuts the beam off one block long. A test fails if any crown has a block over it, and a second
one fails if any sheet of canopy is left across a beam. A third asserts no mast is anchored in the sky
at all, which is the failure the fronds cause: `glassSky` hangs green fronds as far down as y84, so a
mast anchored by "the highest block in this column" finds a frond in every landmark's centre column at
once and the whole world grows a mast hanging in the canopy with nothing under it.

There are sixteen stained glasses and twenty-three landmarks, so each beacon is a `main` colour with an
`accent` band and every *pair* is unique; `bun test` asserts that no two landmarks share one. The
beacons run **after** the canopy rather than before it - a mast drawn first would have a sheet of sky
glass land on top of it, and the skylight cut has to be cut *after* the sheet it goes through. They
anchor to the landmark's own structure rather than to the height map, which reports the ground a
landmark was *padded* to and misses every tower above it.

Purgatory gets its own, built inside the transplant rather than in `beacons.ts`: it is a 250-block
tower with no exterior, so a mast in the sky would be useless. Instead a green glass column stands in
the middle of the office rotunda at source-local (274, 283) - the room in the `Position: -623, 270, 23`
screenshot - runs from its floor at y251 up through the storeys above and out onto the roof at y282,
where it ends in the same pyramid and lit beacon block as the Underworld masts - imported from
`beacons.ts` rather than re-declared, because a 5x5 in one file and a 3x3 in the other means one mast
silently never fires and only one of the two looks wrong. It is the top of the island and the only
thing on Purgatory visible from the Underworld.

### Purgatory: the prison you have to escape

![Purgatory escape wing](docs/purgatory-escape-preview.png)

**Every death sends you to Purgatory.** You wake in one of four intake cells on
the east side of the prison hall (world x -424..-394, z -193..245). Press the
button by the door, then:

1. **Switchboard** (north): pull all three levers - one in the open, one inside an
   open cell, one up on the balcony - for Soul Key 1.
2. **Lava Leap** (north): easy jumps from pillar to pillar to the gold block. It
   looks like lava but you land in water. Soul Key 2.
3. **Mob Yard** (south): survive two small waves (zombies, then skeletons and a
   husk). Soul Key 3.
4. **The Jailer** (Court, south): an evoker with two skeleton guards, for players
   holding all three keys. No vexes. He drops a Totem of Undying.
5. Walk out through the **east gate** (on the Purgatory avenue, world z 40). What
   you dropped when you died was put in your locker under the Evidence Room and
   is handed back at the gate.

It is pitched so a seven-year-old can finish it: railings everywhere, no lava
you can reach, a Soul Fountain in the hub that heals, a prison kit (stone sword,
shield, leather, bread) if you arrive with nothing, and keys are never lost - after
your first escape, a death is just the walk from the cell to the gate. While a
prisoner you are in Adventure mode, so nothing can be broken; your old game mode
comes back at the gate.

Anyone can walk in through the gate to farm the two **mob pits**: the Blaze Pit
(north: blazes, wither skeletons, magma cubes) and the Raider Pit (south:
vindicators, pillagers, witches, evokers). The world pack
`world-packs/purgatory-escape` spawns them itself, so they work with mob spawning
off, and drops their loot itself when mob loot is off, plus a Purgatory bonus
(emeralds, gold, the odd diamond). The blocks are planned in
`src/world/purgatory_escape.ts` and laid over the transplant.

Two transplant bugs were fixed along the way, which is why Purgatory's iron doors
did not load properly: every block was re-stamped with this project's older
block-state version (so the game "upgraded" states that were already new), and
every on/off state (`open_bit`, `upper_block_bit`, ...) was written back as an Int
instead of a Byte. Blocks now keep their own version and types. The source's
block entities (bed colours, chest contents, sign text) are now carried over too;
its command blocks and structure blocks are left out.

### The wasteland between the set pieces

Two things the references describe as defining the place, and which the map therefore spends the
most effort on:

* **"An endless plain of broken structures."** The detail pass (`src/world/decorate.ts`) covers every
  stretch of wilderness with half-buried masonry - wall stubs eroded to nothing at both ends, ruined
  tower stumps tall on one side and collapsed on the other, fallen columns, rubble fields and broken
  gate frames with the span fallen in. **About 12 % of the plain now carries standing ruin**
  (`bun run audit` prints the figure). It is deliberately excluded from landmark footprints and from
  protected pads and roads, so it can never grow through a building or cut a path.

  The pass (and `bun run audit` with it) spans the **whole realm**. It did not always: every detail
  loop used to stop on a tidy ±190 square while the plate reaches ±300, so a band a hundred blocks
  deep around the entire edge carried no ruin, no boulders and no cracks at all, exactly where the
  references put the most broken ground. A test now holds detail coverage on the outer band, not just
  the middle.
* **"Cracks of void forming on the ground", "sometimes these barren wastelands fracture to void."**
  A second pass carves long, thin, wandering fractures into the plate. Half of them are shallow
  seams floored with magma and obsidian; the other half tear **clean through the plate and open onto
  the void** - 52 of the 704 × 704 columns are a hole you can drop through, 1-2 blocks across and
  edged with obsidian and crying obsidian so the break reads as torn rock rather than a clean cut.
  A crack is *walked* across the plate and then carved, skipping the cells it must not cut, so it
  crosses the map instead of stopping at the first paved road; whatever it opens is marked void and
  protected so no later pass tries to build on thin air.
* **The rim sheds.** The plate does not end in a clean cut. 5 225 columns just clear of the edge
  carry material the plate has torn loose: chunks of its own rock drift in the void (some of them
  still wearing a pane of Soul Keeper glazing), and teeth of obsidian with the odd crying-obsidian
  tip hang off the torn underside - the same "fracture to void" seen from the void side, so the
  realm reads as an island coming apart rather than a floating rectangle with a tidy border.

### No falling blocks, and where the green went

The palette splits the way the sources do - *"almost everything is gray or black, with really the
only vibrant color being the green visible on some structures"*:

* the **ground is gray and black**: deepslate (51 %), tuff (21 %, the old gravel shading), blackstone
  (6 %), basalt, cobbled deepslate, obsidian, soul sand/soil;
* the **green is stained glass, and it is on structures** - the Soul Keepers' tower windows at the
  Breach, the Withered Castle's corner towers, the Citadel, the void castles, the Portal Lobby guard
  posts, and the parkour course in the void castles' escape room.

  Glazing is a first-class material rather than a one-off: `tower()` and `house()` put two blocks of
  stained glass under a stone lintel in every opening on every building in the realm, the
  Glassworks is a long hall of it (bays, rose windows, a glazed roof, a glass bridge and a green
  glass crystal), and the void rim sheds shards that still carry a pane. The palette holds glass in
  plain, tinted, grey, light grey, white, black, light blue, cyan, purple, green and lime, plus
  panes in plain, grey, white, light blue, green and black - **4 789 glass blocks in all, 3 398 of
  them stained**.

Gravel, sand and concrete powder are Bedrock's *gravity* blocks: in a world placed block-by-block
they drop out of the terrain, leave holes in the plate and re-trigger the fall loop, which is what
makes a hand-built map glitch and stutter on a phone. `stabilize()` in `src/world/blocks.ts`
substitutes them at the single point every voxel write passes through - gravel becomes tuff (the
ash-grey ground), sand becomes the green glazing - so no builder can put one in the world by
accident, and `bun run inspect` fails the build if one ever reaches a subchunk palette.

### Emeralds: keeper's caches and ore

The Soul Keepers traders take emeralds (8, 16, 24, 32 and 48 a trade), so the world has to give
players a way to earn them. `src/world/emeralds.ts` runs last in the scene and adds three sources:

* **Eight keeper's caches.** Small domed grottos cut into the plate between the landmarks, reached
  by a two-wide stone stair from the surface. From above the only sign is a soul lantern on a
  chiseled deepslate block beside the stair mouth. Each grotto holds one chest titled
  *Keeper's Cache* and a ring of emerald ore in its walls. The two near spawn hold 5 and 6 emeralds
  (enough for the first gold trade); the three mid-range caches hold 8-10; the three far ones, out
  in the dark west, the far north and the south-east, hold 14-16 plus a golden apple and a diamond.
  83 emeralds in chests in all, about two-thirds of the price of every trade once.
* **Exposed seams.** About 115 single emerald ore blocks showing in chasm and ravine walls and on
  the plate's rim over the void.
* **Buried ore.** About 60 more deep inside the plate, for strip miners.

The chests ship with their contents: the builder writes each one's block entity (chunk tag `0x31`,
little-endian NBT) next to the chest block, and `bun run inspect` reads every one back and checks it
against the scene.

---

## What is deliberately not here

No simulator logic, no lobby world, no UI or menus, no NPC/bot entities, no combat mechanics, no
kits, no loot or resource packs, no behavior packs, no commands or functions, no *scripted* portal
logic and no scoreboards. The portal **blocks** are real (the twenty
frames of the Portal Lobby, the hidden vault in the Ruined Castle, the grand gate in the Gate Field
and the four shattered rings of the End Ruin), so they link and teleport exactly as the originals
do; nothing drives them from a script. Every block in the realm is placed by the
generator; the realm's chunks are all written, so it still floats over its own void. Outside them
the game's own Overworld generator fills in normal terrain (`Generator 1` is the infinite
generator), which is what the Overworld Gate meadow sits among.

---

## Bedrock format notes

Target: **Bedrock 1.26.51** (confirmed against Mojang's own block list as shipped in
`minecraft-data`).

* **`.mcworld`** — a ZIP containing `level.dat`, `levelname.txt`, `world_icon.jpeg` and `db/`.
* **`level.dat`** — 8-byte header (`u32` storage version 10, payload length) + uncompressed
  little-endian NBT: `Generator 1` (infinite; the air-only flat layer is unused by it), Survival
  `GameType 0` with normal survival rules (`dotiledrops 1`, `domobspawning 1`, `dodaylightcycle 1`,
  `keepinventory 0`), `showcoordinates 0` (canon: coordinates are broken), and the spawn point on
  the Overworld Gate plaza. The
  version stamps match an iPhone Bedrock 1.26.51 export — `InventoryVersion 1.26.51`,
  `MinimumCompatibleClientVersion [1,26,50,0,0]`, `NetworkVersion 2193`,
  `lastOpenedWithVersion [1,26,51,1,0]` — so importing does not raise an "older world" prompt.
  The flat layers stay air-only on purpose: that is safe whether or not `Generator 1` means
  "flat", whereas the export's `ClassicFlat` preset would carpet ungenerated space with grass.
* **`db/`** — real LevelDB (via `classic-level`, bytewise comparator) with Bedrock's key layout:
  `x: i32 LE | z: i32 LE | [dimension] | tag: u8 | [subchunk index: i8]`. Written per chunk:
  `Version 0x2C = 42` (the chunk version iPhone Bedrock 1.26.51 writes on export; 41 was used
  through ~1.21.x), `FinalizedState 0x36 = 2` (fully generated), `Data3D 0x2B` — a 512-byte
  heightmap plus the Overworld's **24** biome storages, bottom subchunk to top, written for
  **every** realm chunk so Bedrock treats the chunk as already generated instead of regenerating
  it — the three per-chunk metadata records a 1.26 export carries (`MetaDataHash 0x3F`,
  `BlendingData 0x40`, `ActorDigestVersion 0x41`), and `SubChunkPrefix 0x2F` records for the
  subchunks that actually contain blocks. Legacy `Data2D 0x2D` is deliberately **not** written:
  Bedrock stopped writing it in 1.18.0 and a native 1.26.51 chunk has none.
* **Chunk metadata** — every chunk stores an 8-byte `MetaDataHash`: the xxHash64 (seed 0) of its
  metadata NBT, serialized the way the game serializes it (keys recursively sorted, joint
  little-endian/varint "network" NBT order). The metadata itself lives once, in the world-level
  `LevelChunkMetaDataDictionary` record (`u32` entry count, then `u64` hash + NBT per entry), and
  describes the chunk as current and fully migrated — base game version 1.26.51, the extended
  Overworld height range, and every one-time terrain fix already applied. `BlendingData [0, 8]`
  says the chunk is not a seamless-blending source; `ActorDigestVersion 0` is the only entity
  digest format Bedrock has shipped.
* **Subchunks** — version **9** payload (1.18+): `version, layerCount, subChunkIndex`, then one
  NBT-paletted storage layer (`bitsPerBlock << 1`, packed 32-bit words, palette of
  `{name, states, version}` compounds). Block state names were checked against Bedrock 1.26.51 —
  including the flattened IDs (`stone_bricks`, `iron_chain`).
* **Subchunk index order** — Bedrock indexes a subchunk **XZY, Y fastest**: the block at
  `(x, y, z)` lives at `(x << 8) | (z << 4) | y`. The generator's own buffers are laid out Y-major
  so that a subchunk is 4096 consecutive entries, which is *not* the same order; `subChunkSlice()`
  transposes while it copies. This is worth calling out because writing the buffer order into the
  payload looks completely harmless — the payload still parses, the palette is still valid — and the
  only symptom is that the imported world is striped with the X and Y axes swapped. `bun run inspect`
  now compares all 4 808 subchunks against a freshly regenerated scene block by block, indexed
  Bedrock's way, so the two can never drift apart again.
* **Mobile performance** — 4 808 subchunks are stored, all 1 936 realm chunks carry their Data3D +
  metadata records, subchunks below/above the plate are omitted entirely, there are no block
  entities, no entities, no ticking systems and no mobs. The whole world is ~3.7 MB, which loads
  quickly and keeps memory low on a phone.

If a device ever renders the terrain incorrectly, the serializer has a documented escape hatch:
`bun run src/build.ts --subchunk-version=8` emits the legacy pre-1.18 paletted payload (modern
clients upgrade it on load) instead of version 9.

---

## Working on it

```bash
bun install

bun run build:map        # generate dist/*.mcworld + docs/map-preview.jpg  (~5 s)
bun run inspect          # read the world back: keys, subchunk round-trip, level.dat, zip
bun run typecheck        # tsc -b --noEmit
bun test                 # 117 tests: serializer, zip, metadata, palette, terrain, landmarks
bun run validate         # every block state vs Bedrock 1.26.51
bun run map              # ASCII map of the realm for layout checks
bun run audit            # per-landmark audit: did each one actually build something?
bun run check            # the whole gate: typecheck + test + validate + build + inspect
bun run preview:images   # render the world to preview/img/*.png + preview/index.html
bun run preview:serve    # serve that page on 0.0.0.0:$PORT (this is the preview command)
```

`.github/workflows/ci.yml` runs exactly `bun run check` on every push to `main` and every pull
request, so a change that breaks the palette, the serializers or the package layout fails before
it reaches a device.

Everything is deterministic: `CONFIG.seed` in `src/world/config.ts` reproduces the same map.

### Layout of the source

```
src/bedrock/    Bedrock file formats: NBT writer, chest block entities, subchunk serializer, Data3D biome writer,
                chunk metadata (hash + dictionary), LevelDB keys + writer, .mcworld ZIP packer,
                level.dat builder
src/world/      config.ts (seed, realm, versions)  layout.ts (landmark coordinates, roads,
                terrain regions)  terrain.ts (heightfield, chasms, lava lake)  structures.ts
                (towers, curtain walls, keeps, bridges, glass bridges, glazing panels, rose
                windows, mazes, terraces)
                areas.ts (the twenty-three landmarks)  roads.ts  decorate.ts  icon.ts
                beacons.ts (one coloured sky mast per landmark)  veil_castle.ts
                emeralds.ts (keeper's caches, emerald ore)
                scene.ts (the generation pipeline, in order)  world.ts (voxel buffer + painting
                primitives)
src/tools/      inspect-world.ts, map-ascii.ts, landmark-audit.ts, validate-palette.ts
src/build.ts    orchestrator
```

### Tuning

Almost everything worth changing is data, not code:

* `src/world/config.ts` — seed, realm size, vertical range, plate depth, relief amplitude, radius,
  void gulf, chunk/subchunk versions.
* `src/world/layout.ts` — landmark centres and footprints, terrain regions, the road network.
* `src/world/blocks.ts` — the palette; `P` is the single source of truth for materials.

---

## Verification status

Verified programmatically on every build:

* every block state in the palette exists in Bedrock 1.26.51 (checked against Mojang data);
* every written subchunk payload parses with the Minecraft-Wiki-referenced `mcbe-leveldb`
  implementation, returning the exact palette and block indices that were written;
* the `.mcworld` ZIP is well formed (magic, central directory, CRC32s) and contains
  `level.dat`, `levelname.txt`, `world_icon.jpeg` and the `db/` LevelDB files;
* `level.dat` parses back with the expected values, and the spawn point is on solid ground;
* the LevelDB contains `Version` + `FinalizedState` + `Data3D` + the three metadata records for
  all 1 936 realm chunks, the `LevelChunkMetaDataDictionary`, and only non-empty subchunks besides;
* every Data3D payload decodes as 24 uniform biome storages of 632 bytes, reads back through
  `mcbe-leveldb`, and its heightmap matches the regenerated scene column for column;
* every `MetaDataHash` equals the recomputed xxHash64 of the metadata, and the dictionary entry it
  points at is the one a 1.26 client would find;
* regenerating the scene reproduces every one of the 4 808 written subchunks block for block, with
  the payload read back in Bedrock's own XZY index order — so no written block is rotated, offset or
  dropped on the way from the generator into the file;
* not a single gravity block (gravel, sand, concrete powder) reached the world, checked in every
  subchunk palette;
* terrain generation is deterministic, every landmark lands on solid ground, and every one of the
  twenty-three landmarks places its signature geometry (`bun run audit` prints the counts);
* every landmark has a sky beacon, no two beacons share a colour pair, every crown stands on its own
  landmark's roof, and every one of them has cut a clear column up through the canopy band so no beam
  is drawn across a sheet;
* every beacon stands on a **complete 5x5 of valid base material** with three clear courses above it,
  by name rather than by counting solid blocks - `power_level` is only a cache, and a pyramid the game
  recomputes to zero is a grey block in a file that looks perfect;
* every room in the Veil Castle is reachable on foot from the middle of the great hall, both stairs and
  both galleries included;
* the Veil Castle's purple approach is one unbroken 55-block run from the causeway to the hall, and
  the castle's quartz never reaches into the portal court next door;
* the castle's **undercroft** is walked, not counted: a BFS from the middle of the great hall has to
  reach all three halls and a cell beside the portal frame, and a separate negative test asserts that
  the undercroft removed no block of the castle, the causeway or the portal lobby;
* the Warden's bowl is glazed on its slope and dark on its own ground - the inner disc carries no pane
  anywhere on its floor, and still has its sculk, its catalyst rim and its disarmed shrieker - the
  arena's plate is glazed, the hole is not;
* the plate is actually torn: 52 columns open through it into the void, the rim hangs masonry into
  the void beside it, and the outer band of the plate carries the same density of ruin as the middle
  (all three are asserted in `bun test`, because all three were quietly false before);
* the wasteland really does darken toward the End: the far-west ground is more than twice as black as
  the east, asserted in `bun test` because the darkening ramp used to start beyond every western
  building.

`bun run inspect` is a real gate, not a diagnostic: it collects every problem it finds and exits
non-zero if there was any (39 checks on a healthy build). CI runs it on each push.

Not verifiable here (no Minecraft client in this environment): the final in-game look, and
whether a specific device build accepts the modern subchunk payload. The Data3D layout now matches
a native export (24 biome storages, plus the `MetaDataHash` / `BlendingData` / `ActorDigestVersion`
records): the phone sample's payload was ~5 KB because its subchunks really hold two biomes each,
while this world is a single soul-sand-valley biome, so its native encoding is the 632-byte uniform
form. `docs/IOS-1.26-FINDINGS.md` records both the sample and the resolution. The
`--subchunk-version=8` fallback and `docs/map-preview.jpg` exist for the same reason.

### Known gaps versus the original

The original Java maps are proprietary and were not available; this is a reconstruction from
public footage, descriptions and the community wiki. Where the source material is vague — exact
distances, exact building geometry, interior layouts of the dungeons — the map makes a reasoned,
documented choice rather than a guess at pixel accuracy. The *layout*, *palette*, *elevation*,
*major buildings* and *relationships between areas* follow the references; individual block-level
detail of the originals will differ.
