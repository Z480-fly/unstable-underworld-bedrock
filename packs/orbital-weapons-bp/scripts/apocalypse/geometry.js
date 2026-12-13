// Pure geometry for the facility animations (unit-tested).

/** 7-segment font: which segments (a..g) are on for each digit. */
const SEGMENTS = {
  0: "abcdef", 1: "bc", 2: "abdeg", 3: "abcdg", 4: "bcfg", 5: "acdfg", 6: "acdefg", 7: "abc", 8: "abcdefg", 9: "abcdfg",
};

/** Cells (dx to the viewer's right, dy up) of one segment in a 5x9 digit. */
function segmentCells(seg) {
  const span = [1, 2, 3];
  switch (seg) {
    case "a": return span.map((x) => [x, 8]);
    case "b": return [5, 6, 7].map((y) => [4, y]);
    case "c": return span.map((y) => [4, y]);
    case "d": return span.map((x) => [x, 0]);
    case "e": return span.map((y) => [0, y]);
    case "f": return [5, 6, 7].map((y) => [0, y]);
    case "g": return span.map((x) => [x, 4]);
    default: return [];
  }
}

/** All cells of a 5x9 digit area, and the lit ones for `digit`. */
export function digitCells(digit) {
  const lit = new Set();
  for (const seg of SEGMENTS[digit] ?? "") for (const [x, y] of segmentCells(seg)) lit.add(`${x},${y}`);
  const all = [];
  for (const seg of "abcdefg") for (const [x, y] of segmentCells(seg)) all.push({ x, y, on: lit.has(`${x},${y}`) });
  return all;
}

/** World cells for a two-digit number on a board {origin, right}. */
export function boardCells(board, value) {
  const v = Math.max(0, Math.min(99, Math.floor(value)));
  const digits = [Math.floor(v / 10), v % 10];
  const out = [];
  digits.forEach((d, i) => {
    for (const c of digitCells(d)) {
      out.push({ x: board.origin.x + (i * 7 + c.x) * board.right, y: board.origin.y + c.y, z: board.origin.z, on: c.on });
    }
  });
  return out;
}

/** Cells of a horizontal radar arm at `angle` (radians) around a hub. */
export function armCells(hub, r, angle) {
  const out = [];
  for (let k = 1; k <= r; k++) {
    out.push({ x: hub.x + Math.round(k * Math.cos(angle)), y: hub.y, z: hub.z + Math.round(k * Math.sin(angle)), tip: k === r });
  }
  return dedupe(out);
}

/** Spoke cells of a gear in the y/z plane. */
export function gearCells(center, r, angle, spokes = 4) {
  const out = [];
  for (let s = 0; s < spokes; s++) {
    const a = angle + (s * 2 * Math.PI) / spokes;
    for (let k = 1; k <= r; k++) out.push({ x: center.x, y: center.y + Math.round(k * Math.sin(a)), z: center.z + Math.round(k * Math.cos(a)) });
  }
  return dedupe(out);
}

/** Stripe cells on the barrel skin: `count` stripes, 3 blocks tall, at each ring height. */
export function stripeCells(barrel, angle, count = 4) {
  const out = [];
  for (const y of barrel.stripeRings) {
    for (let s = 0; s < count; s++) {
      const a = angle + (s * 2 * Math.PI) / count;
      const x = barrel.cx + Math.round(barrel.r * Math.cos(a));
      const z = barrel.cz + Math.round(barrel.r * Math.sin(a));
      for (const dy of [-1, 0, 1]) out.push({ x, y: y + dy, z });
    }
  }
  return dedupe(out);
}

/** Disc cells ordered from the centre outwards (iris/breech opening order). */
export function discCells(center, r) {
  const out = [];
  for (let dx = -r; dx <= r; dx++) {
    for (let dz = -r; dz <= r; dz++) {
      const d = Math.hypot(dx, dz);
      if (d <= r + 0.5) out.push({ x: center.x + dx, y: center.y, z: center.z + dz, d });
    }
  }
  return out.sort((a, b) => a.d - b.d);
}

/** Points on a straight line from a to b, `step` blocks apart. */
export function linePoints(a, b, step = 1) {
  const len = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
  const n = Math.max(1, Math.ceil(len / step));
  const out = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t });
  }
  return out;
}

/** Fake but plausible fire-control numbers for the HUD. */
export function firingSolution(from, to) {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const range = Math.hypot(dx, dz);
  const azimuth = ((Math.atan2(dx, -dz) * 180) / Math.PI + 360) % 360;
  const elevation = (Math.atan2(4000, Math.max(range, 1)) * 180) / Math.PI;
  return { range: Math.round(range), azimuth: azimuth.toFixed(1), elevation: elevation.toFixed(1) };
}

function dedupe(cells) {
  const seen = new Set();
  return cells.filter((c) => {
    const k = `${c.x},${c.y},${c.z}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}
