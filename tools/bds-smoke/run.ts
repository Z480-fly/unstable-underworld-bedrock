/**
 * Survival smoke test for the built Underworld world, on a real Bedrock
 * Dedicated Server with a simulated player. Run before handing out any build:
 *
 *   bun run smoke                       # build the world, then test it
 *   bun run smoke -- --skip-build       # test build/world as it is
 *   BDS_DIR=/tmp/bds bun run smoke      # where the server is unpacked
 *
 * The server comes from the private Z480-fly/bedrock-toolkit repo
 * (`cat server/bedrock-server-*.zip.part* > bds.zip`, unzip to $BDS_DIR).
 * What it checks is in tools/bds-smoke/CHECKLIST.md; the checks themselves are
 * tools/bds-smoke/pack/scripts/smoke.js. Exit code 1 on any FAIL or on a
 * content-log error.
 */
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import nbt from "prismarine-nbt";
import { OVERWORLD_SPAWN } from "../../src/world/overworld_gate.ts";
import { escapeLayout } from "../../src/world/purgatory_escape.ts";
import { buildSceneWorld } from "../../src/world/scene.ts";
import { CITY, cityReport } from "../../src/world/deep_dark_city.ts";

const ROOT = join(import.meta.dir, "..", "..");
const BDS = process.env.BDS_DIR ?? "/tmp/bds";
const LEVEL = "smoke";
const skipBuild = process.argv.includes("--skip-build");
const TIMEOUT_MS = 20 * 60 * 1000;

if (!existsSync(join(BDS, "bedrock_server"))) {
  console.error(`no Bedrock server in ${BDS}: unpack bedrock-toolkit's server zip there, or set BDS_DIR`);
  process.exit(2);
}

if (!skipBuild) {
  const b = Bun.spawnSync({ cmd: ["bun", "run", "src/build.ts", "--no-zip"], cwd: ROOT, stdout: "inherit", stderr: "inherit" });
  if (b.exitCode !== 0) process.exit(b.exitCode ?? 1);
}

// --- what the checks need to know about the map -------------------------------
const scene = buildSceneWorld();
const cache = scene.world.chests.find((c) => c.customName === "Keeper's Cache");
const layout = escapeLayout();
const landmarks = readFileSync(join(ROOT, "packs/soul-keepers-bp/scripts/landmarks.js"), "utf8");
const posts = [...landmarks.matchAll(/\{ id: "([^"]+)", kind: "(\w)", x: (-?\d+), y: (-?\d+), z: (-?\d+) \}/g)].map((m) => ({
  id: m[1], kind: m[2], x: Number(m[3]), y: Number(m[4]), z: Number(m[5]),
}));
// The Farlands base: where its gate, hub and pads are (generated config + the pack's layout).
const farlandsConfig = readFileSync(join(ROOT, "build", "world", "behavior_packs", "orbital_weapons_bp", "scripts", "farlands_config.js"), "utf8");
const constOf = (name: string) => JSON.parse(farlandsConfig.match(new RegExp(`export const ${name} = ([\\s\\S]*?);\\n`))![1]);
const fl = await import(join(ROOT, "packs", "orbital-weapons-bp", "scripts", "farlands_layout.js"));
const flLandmarks = constOf("LANDMARKS") as Array<{ name: string; x: number; y: number; z: number }>;
const farlands = {
  steps: 3 + fl.FACILITIES.length,
  pad: constOf("UNDERWORLD_PAD"),
  back: constOf("UNDERWORLD_RETURN"),
  hub: fl.HUB,
  arrive: fl.HUB_ARRIVE,
  console: fl.CONSOLE,
  chest: fl.CHEST,
  homePad: fl.HOME_PAD,
  target: flLandmarks.find((l) => l.name === "The Ruins") ?? flLandmarks[0],
};
// Joshua's redstone machines in the Undercroft: every block, and the lever or button that runs each one.
import MACHINE_DATA from "../../src/world/machines.json" with { type: "json" };
import { MACHINE_PLACEMENTS, machineBox } from "../../src/world/castle_machines.ts";
const machines = MACHINE_PLACEMENTS.map((p) => {
  const m = (MACHINE_DATA as Array<{ id: string; blocks: Array<{ dx: number; dy: number; dz: number; name: string }> }>).find((d) => d.id === p.id)!;
  const b = machineBox(p);
  const at = (k: { dx: number; dy: number; dz: number }) => ({ x: p.x + k.dx, y: b.y + k.dy, z: p.z + k.dz });
  const trig = m.blocks.find((k) => /lever|button/.test(k.name));
  return { id: p.id, box: b, blocks: m.blocks.map((k) => [p.x + k.dx, b.y + k.dy, p.z + k.dz, k.name]), trigger: trig ? at(trig) : null };
});
const config = {
  spawn: { x: OVERWORLD_SPAWN.x + 0.5, y: OVERWORLD_SPAWN.y, z: OVERWORLD_SPAWN.z + 0.5 },
  cacheChest: cache ? { x: cache.x, y: cache.y, z: cache.z } : null,
  wing: layout.wing,
  gateCheck: layout.gateCheck,
  leap: layout.leap,
  floorY: layout.floorY,
  outside: layout.outside,
  posts,
  farlands,
  city: { ...cityReport(scene.world), plaza: CITY.plaza },
  machines,
  only: process.env.SMOKE_ONLY ? process.env.SMOKE_ONLY.split(",") : null,
};

// --- the test world -----------------------------------------------------------
const worldDir = join(BDS, "worlds", LEVEL);
rmSync(worldDir, { recursive: true, force: true });
mkdirSync(join(BDS, "worlds"), { recursive: true });
cpSync(join(ROOT, "build", "world"), worldDir, { recursive: true });
const smokePack = join(worldDir, "behavior_packs", "underworld_smoke");
cpSync(join(import.meta.dir, "pack"), smokePack, { recursive: true });
// The checkpoint plan the build generated, so the checks know where shrines are.
cpSync(join(worldDir, "behavior_packs", "underworld_checkpoints", "scripts", "checkpoints.js"), join(smokePack, "scripts", "checkpoints.js"));
// Every Keeper trade as a loot pool, so the checks can roll each one and confirm its
// enchantments come out (the trade screen itself needs a phone).
const trades = JSON.parse(readFileSync(join(ROOT, "packs/soul-keepers-bp/trades/soulkeepers/keeper_trades.json"), "utf8"));
const allTrades = trades.tiers.flatMap((t: any) => t.trades ?? t.groups.flatMap((g: any) => g.trades));
mkdirSync(join(smokePack, "loot_tables", "smoke"), { recursive: true });
writeFileSync(join(smokePack, "loot_tables", "smoke", "trades.json"), JSON.stringify({
  pools: allTrades.map((t: any) => ({ rolls: 1, entries: [{ type: "item", name: t.gives[0].item, weight: 1, functions: t.gives[0].functions ?? [] }] })),
}));
(config as any).tradeCount = allTrades.length;
writeFileSync(join(smokePack, "scripts", "config.js"), `export const CONFIG = ${JSON.stringify(config, null, 2)};\n`);
const bpList = JSON.parse(readFileSync(join(worldDir, "world_behavior_packs.json"), "utf8"));
const smokeManifest = JSON.parse(readFileSync(join(smokePack, "manifest.json"), "utf8"));
bpList.push({ pack_id: smokeManifest.header.uuid, version: smokeManifest.header.version });
writeFileSync(join(worldDir, "world_behavior_packs.json"), JSON.stringify(bpList));

// Simulated players need the GameTest experiment on in level.dat.
const raw = readFileSync(join(worldDir, "level.dat"));
const { parsed } = await nbt.parse(raw.subarray(8), "little");
const byte = (value: number) => ({ type: "byte", value });
// BDS takes difficulty from server.properties, a phone from level.dat: mirror the world's.
const worldDifficulty = ["peaceful", "easy", "normal", "hard"][(parsed.value as any).Difficulty?.value ?? 1];
(parsed.value as any).experiments = {
  type: "compound",
  value: { gametest: byte(1), experiments_ever_used: byte(1), saved_with_toggled_experiments: byte(1) },
};
const body = nbt.writeUncompressed(parsed, "little");
const header = Buffer.alloc(8);
header.writeInt32LE(raw.readInt32LE(0), 0);
header.writeInt32LE(body.length, 4);
writeFileSync(join(worldDir, "level.dat"), Buffer.concat([header, body]));

// --- server settings ----------------------------------------------------------
const propsPath = join(BDS, "server.properties");
let props = readFileSync(propsPath, "utf8");
const set = (k: string, v: string) => {
  props = new RegExp(`^${k}=`, "m").test(props) ? props.replace(new RegExp(`^${k}=.*$`, "m"), `${k}=${v}`) : `${props}\n${k}=${v}`;
};
set("level-name", LEVEL);
set("difficulty", worldDifficulty);
set("allow-cheats", "true");
set("content-log-console-output-enabled", "true");
set("content-log-level", "info");
writeFileSync(propsPath, props);

// --- run ----------------------------------------------------------------------
const server = Bun.spawn({
  cmd: ["./bedrock_server"],
  cwd: BDS,
  env: { ...process.env, LD_LIBRARY_PATH: "." },
  stdin: "pipe",
  stdout: "pipe",
  stderr: "pipe",
});
const results: string[] = [];
const contentErrors: string[] = [];
let done = false;
const decoder = new TextDecoder();
const timer = setTimeout(() => { results.push("[smoke] FAIL timeout - no DONE within 20 minutes"); stop(); }, TIMEOUT_MS);
function stop() {
  done = true;
  clearTimeout(timer);
  try { server.stdin.write("stop\n"); server.stdin.flush(); } catch {}
  setTimeout(() => server.kill(), 20000);
}
async function pump(stream: ReadableStream<Uint8Array>) {
  let buf = "";
  for await (const chunk of stream) {
    buf += decoder.decode(chunk);
    let i: number;
    while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i).trimEnd();
      buf = buf.slice(i + 1);
      if (process.env.SMOKE_VERBOSE) console.log(line);
      const at = line.indexOf("[smoke]");
      if (at >= 0) {
        const msg = line.slice(at);
        results.push(msg);
        console.log(msg);
        if (msg.startsWith("[smoke] DONE") && !done) stop();
      } else if (/\bERROR\]|\[Scripting\].*(error|Error)|Unhandled promise|ReferenceError|TypeError|SyntaxError/.test(line)) {
        contentErrors.push(line);
        console.log(`  content log: ${line}`);
      }
    }
  }
}
await Promise.all([pump(server.stdout), pump(server.stderr), server.exited]);

const fails = results.filter((r) => r.includes(" FAIL "));
console.log(`\n${results.filter((r) => r.includes(" PASS ")).length} passed, ${fails.length} failed, ${contentErrors.length} content-log errors`);
for (const f of fails) console.log(`  ${f}`);
for (const e of contentErrors) console.log(`  ${e}`);
const finished = results.some((r) => r.startsWith("[smoke] DONE"));
process.exit(fails.length || contentErrors.length || !finished ? 1 : 0);
