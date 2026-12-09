import nbt from "prismarine-nbt"; import { readFileSync, writeFileSync } from "node:fs";
const p = process.argv[2]; const buf = readFileSync(p);
const len = buf.readUInt32LE(4); const { parsed } = await nbt.parse(buf.subarray(8, 8 + len), "little");
(parsed.value as any).experiments = nbt.comp({ gametest: nbt.byte(1), experiments_ever_used: nbt.byte(1), saved_with_toggled_experiments: nbt.byte(1) });
(parsed.value as any).commandsEnabled = nbt.byte(1);
const out = nbt.writeUncompressed(parsed, "little"); const head = Buffer.alloc(8); head.writeUInt32LE(buf.readUInt32LE(0), 0); head.writeUInt32LE(out.length, 4);
writeFileSync(p, Buffer.concat([head, out])); console.log("patched", Object.keys(parsed.value).length);
