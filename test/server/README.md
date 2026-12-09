# Server test for the Purgatory escape

A behaviour pack that drives a simulated player through the whole escape on a
Bedrock Dedicated Server (the one in the `bedrock-toolkit` repo).

1. Build the world (`bun run build:map`) and unzip `dist/*.mcworld` into the
   server's `worlds/<name>/`; set `level-name=<name>` and
   `content-log-console-output-enabled=true` in `server.properties`.
2. Copy `purgatory-escape-gametest/` into the world's `behavior_packs/` and add
   `{"pack_id":"5b0a1e0c-1111-4a1a-9a9a-000000000001","version":[1,0,0]}` to its
   `world_behavior_packs.json`.
3. Turn on the gametest experiment in that copy only:
   `bun test/server/enable-gametest.ts worlds/<name>/level.dat`.
4. Start the server and type `gametest run uwtest:escape` in its console.
   It logs `PASS`/`FAIL` lines and `DONE pass=N fail=M`.

`uwtest:walk` tries the routes with the test bot's pathfinding, which only
manages short hops; reachability is better judged by the block-level walk check.
Never ship a world with the gametest experiment on.
