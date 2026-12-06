/** Small allocation-free geometry helpers used by hitscan and collision. */

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** Axis-aligned box. Arena pieces only rotate in 90° steps, so every obstacle is one of these. */
export interface Box {
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
}

/**
 * Distance along a normalised ray to the first hit on the box, or Infinity.
 * Rays that start inside the box return 0.
 */
export function rayBox(o: Vec3, d: Vec3, b: Box): number {
  let tmin = 0;
  let tmax = Infinity;
  const axes: Array<[number, number, number, number]> = [
    [o.x, d.x, b.minX, b.maxX],
    [o.y, d.y, b.minY, b.maxY],
    [o.z, d.z, b.minZ, b.maxZ],
  ];
  for (const [oa, da, lo, hi] of axes) {
    if (Math.abs(da) < 1e-9) {
      if (oa < lo || oa > hi) return Infinity;
      continue;
    }
    let t1 = (lo - oa) / da;
    let t2 = (hi - oa) / da;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return Infinity;
  }
  return tmin;
}

/** Distance along a normalised ray to a sphere, or Infinity. */
export function raySphere(o: Vec3, d: Vec3, c: Vec3, r: number): number {
  const ox = o.x - c.x;
  const oy = o.y - c.y;
  const oz = o.z - c.z;
  const b = ox * d.x + oy * d.y + oz * d.z;
  const cc = ox * ox + oy * oy + oz * oz - r * r;
  const disc = b * b - cc;
  if (disc < 0) return Infinity;
  const s = Math.sqrt(disc);
  const t0 = -b - s;
  if (t0 >= 0) return t0;
  const t1 = -b + s;
  return t1 >= 0 ? 0 : Infinity;
}

/**
 * Pushes a circle (in the XZ plane) out of a box footprint.
 * Mutates `p` and returns true when there was an overlap.
 */
export function pushCircleOutOfBox(p: { x: number; z: number }, r: number, b: Box): boolean {
  const cx = Math.max(b.minX, Math.min(p.x, b.maxX));
  const cz = Math.max(b.minZ, Math.min(p.z, b.maxZ));
  const dx = p.x - cx;
  const dz = p.z - cz;
  const d2 = dx * dx + dz * dz;
  if (d2 >= r * r) return false;
  if (d2 > 1e-12) {
    const d = Math.sqrt(d2);
    p.x = cx + (dx / d) * r;
    p.z = cz + (dz / d) * r;
    return true;
  }
  // Centre is inside the box: leave by the nearest face.
  const left = p.x - b.minX;
  const right = b.maxX - p.x;
  const back = p.z - b.minZ;
  const front = b.maxZ - p.z;
  const m = Math.min(left, right, back, front);
  if (m === left) p.x = b.minX - r;
  else if (m === right) p.x = b.maxX + r;
  else if (m === back) p.z = b.minZ - r;
  else p.z = b.maxZ + r;
  return true;
}

export function boxesOverlapXZ(a: Box, b: Box, margin = 0): boolean {
  return a.minX - margin < b.maxX && a.maxX + margin > b.minX && a.minZ - margin < b.maxZ && a.maxZ + margin > b.minZ;
}
