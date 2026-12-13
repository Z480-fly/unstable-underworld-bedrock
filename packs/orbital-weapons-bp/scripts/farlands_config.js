// Default Farlands settings for the stand-alone add-on. The Underworld map's
// build (src/build.ts) overwrites this file with the map's real places.

/** Where the Underworld's Farlands pad is (its centre block, feet level), or null. */
export const UNDERWORLD_PAD = null;
/** Where you stand when you come back from the Farlands. */
export const UNDERWORLD_RETURN = null;
/** Places the target computer can aim at: { name, x, y, z }. */
export const LANDMARKS = [];
/** Zones no strike may hit: { name, x, z, radius } or { name, box: {minX,maxX,minZ,maxZ}, margin }. */
export const PROTECTED_ZONES = [];
