import type { Box } from './geometry';
import { FlowField, NavGrid } from './navgrid';
import { Rng } from './rng';

export const ARENA_HALF = 30;
export const WALL_HEIGHT = 4;

export type PieceKind = 'container' | 'car' | 'wall' | 'crates' | 'sandbags';

const PIECES: Record<PieceKind, { w: number; d: number; h: number; weight: number }> = {
  container: { w: 6, d: 2.5, h: 2.6, weight: 3 },
  car: { w: 4.2, d: 2, h: 1.4, weight: 4 },
  wall: { w: 5, d: 0.5, h: 2.4, weight: 4 },
  crates: { w: 1.6, d: 1.6, h: 1.6, weight: 3 },
  sandbags: { w: 3, d: 0.9, h: 1.0, weight: 3 },
};

export interface ArenaPiece {
  kind: PieceKind;
  box: Box;
  /** Rotated 90° (footprint width/depth swapped). */
  rotated: boolean;
  /** 0..1 value the renderer uses to vary colour. */
  tint: number;
}

export interface Arena {
  seed: number;
  half: number;
  pieces: ArenaPiece[];
  barrels: Array<{ x: number; z: number }>;
  gates: Array<{ x: number; z: number }>;
  grid: NavGrid;
}

const CLEAR_CENTER = 7;
const CLEAR_GATE = 5;
const GAP = 2.2; // minimum space between pieces so even big enemies can squeeze through

export function gatePositions(half = ARENA_HALF): Array<{ x: number; z: number }> {
  const g = half - 1.5;
  return [
    { x: 0, z: -g },
    { x: g, z: 0 },
    { x: 0, z: g },
    { x: -g, z: 0 },
  ];
}

function tryLayout(rng: Rng, half: number): Omit<Arena, 'seed'> {
  const gates = gatePositions(half);
  const pieces: ArenaPiece[] = [];
  const kinds = Object.keys(PIECES) as PieceKind[];
  const target = rng.int(16, 24);
  for (let attempt = 0; attempt < 400 && pieces.length < target; attempt++) {
    const kind = rng.weighted(kinds, (k) => PIECES[k].weight);
    const def = PIECES[kind];
    const rotated = rng.chance(0.5);
    const w = rotated ? def.d : def.w;
    const d = rotated ? def.w : def.d;
    const x = rng.range(-half + 2 + w / 2, half - 2 - w / 2);
    const z = rng.range(-half + 2 + d / 2, half - 2 - d / 2);
    const box: Box = { minX: x - w / 2, maxX: x + w / 2, minY: 0, maxY: def.h, minZ: z - d / 2, maxZ: z + d / 2 };
    const near = (p: { x: number; z: number }, r: number) =>
      Math.max(box.minX - p.x, 0, p.x - box.maxX) ** 2 + Math.max(box.minZ - p.z, 0, p.z - box.maxZ) ** 2 < r * r;
    if (near({ x: 0, z: 0 }, CLEAR_CENTER)) continue;
    if (gates.some((g) => near(g, CLEAR_GATE))) continue;
    if (pieces.some((p) => box.minX - GAP < p.box.maxX && box.maxX + GAP > p.box.minX && box.minZ - GAP < p.box.maxZ && box.maxZ + GAP > p.box.minZ)) continue;
    pieces.push({ kind, box, rotated, tint: rng.next() });
  }

  const barrels: Array<{ x: number; z: number }> = [];
  const barrelTarget = rng.int(6, 10);
  for (let attempt = 0; attempt < 300 && barrels.length < barrelTarget; attempt++) {
    const x = rng.range(-half + 3, half - 3);
    const z = rng.range(-half + 3, half - 3);
    if (Math.hypot(x, z) < 5) continue;
    if (gates.some((g) => Math.hypot(g.x - x, g.z - z) < 3)) continue;
    if (pieces.some((p) => x > p.box.minX - 1 && x < p.box.maxX + 1 && z > p.box.minZ - 1 && z < p.box.maxZ + 1)) continue;
    if (barrels.some((b) => Math.hypot(b.x - x, b.z - z) < 4)) continue;
    barrels.push({ x, z });
  }

  const grid = new NavGrid(half, pieces.map((p) => p.box));
  return { half, pieces, barrels, gates, grid };
}

/** True when every gate and nearly all open floor can reach the centre. */
export function isConnected(arena: Omit<Arena, 'seed'>): boolean {
  const field = new FlowField(arena.grid);
  field.compute(0, 0);
  if (arena.gates.some((g) => !Number.isFinite(field.dist[arena.grid.cellOf(g.x, g.z)]))) return false;
  let open = 0;
  let reached = 0;
  for (let i = 0; i < field.dist.length; i++) {
    if (arena.grid.blocked[i]) continue;
    open++;
    if (Number.isFinite(field.dist[i])) reached++;
  }
  return reached / open > 0.97;
}

/** Random scrapyard layout for a run. Same seed, same arena. */
export function generateArena(seed: number, half = ARENA_HALF): Arena {
  const rng = new Rng(seed);
  for (let i = 0; i < 20; i++) {
    const layout = tryLayout(rng, half);
    if (isConnected(layout)) return { seed, ...layout };
  }
  // Practically unreachable; fall back to an open arena rather than a broken one.
  const grid = new NavGrid(half, []);
  return { seed, half, pieces: [], barrels: [], gates: gatePositions(half), grid };
}
