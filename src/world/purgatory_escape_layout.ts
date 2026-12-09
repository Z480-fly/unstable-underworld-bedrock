/**
 * The escape script's view of the wing, as the JavaScript module the world
 * pack imports (`world-packs/purgatory-escape/scripts/layout.js`).
 *
 * The build writes it into the world it packs; the copy in the repository is
 * kept identical by a test, so the pack also works when loaded on its own.
 */
import { escapeLayout } from "./purgatory_escape.ts";

export function escapeLayoutModule(): string {
  return (
    "// Generated from src/world/purgatory_escape.ts - do not edit by hand.\n" +
    "// Regenerate with: bun run src/tools/write-escape-layout.ts\n" +
    `export const LAYOUT = ${JSON.stringify(escapeLayout(), null, 2)};\n`
  );
}
