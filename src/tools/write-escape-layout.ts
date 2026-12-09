/** Rewrite the escape pack's generated layout file from the wing's plan. */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { escapeLayoutModule } from "../world/purgatory_escape_layout.ts";

const out = join(process.cwd(), "world-packs", "purgatory-escape", "scripts", "layout.js");
writeFileSync(out, escapeLayoutModule(), "utf8");
console.log(`wrote ${out}`);
