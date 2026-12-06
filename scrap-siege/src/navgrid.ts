import type { Box } from './geometry';

const SQRT2 = Math.SQRT2;
const NEIGHBOURS: ReadonlyArray<[number, number, number]> = [
  [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
  [1, 1, SQRT2], [1, -1, SQRT2], [-1, 1, SQRT2], [-1, -1, SQRT2],
];

/**
 * 1 m grid over the arena floor. A cell is blocked when its centre lies inside
 * an obstacle footprint grown by `inflate`, so enemies path around corners
 * instead of grinding into them.
 */
export class NavGrid {
  readonly n: number;
  readonly blocked: Uint8Array;

  constructor(readonly half: number, boxes: readonly Box[], inflate = 0.5) {
    this.n = Math.round(half * 2);
    this.blocked = new Uint8Array(this.n * this.n);
    for (let iz = 0; iz < this.n; iz++) {
      for (let ix = 0; ix < this.n; ix++) {
        const x = ix - half + 0.5;
        const z = iz - half + 0.5;
        for (const b of boxes) {
          if (x > b.minX - inflate && x < b.maxX + inflate && z > b.minZ - inflate && z < b.maxZ + inflate) {
            this.blocked[iz * this.n + ix] = 1;
            break;
          }
        }
      }
    }
  }

  cellOf(x: number, z: number): number {
    const ix = Math.min(this.n - 1, Math.max(0, Math.floor(x + this.half)));
    const iz = Math.min(this.n - 1, Math.max(0, Math.floor(z + this.half)));
    return iz * this.n + ix;
  }

  centerX(cell: number): number {
    return (cell % this.n) - this.half + 0.5;
  }

  centerZ(cell: number): number {
    return Math.floor(cell / this.n) - this.half + 0.5;
  }

  /** Neighbour cells with their step cost; diagonals only when both sides are open (no corner cutting). */
  forEachNeighbour(cell: number, fn: (next: number, cost: number) => void): void {
    const ix = cell % this.n;
    const iz = Math.floor(cell / this.n);
    for (const [dx, dz, cost] of NEIGHBOURS) {
      const nx = ix + dx;
      const nz = iz + dz;
      if (nx < 0 || nz < 0 || nx >= this.n || nz >= this.n) continue;
      const next = nz * this.n + nx;
      if (this.blocked[next]) continue;
      if (dx && dz && (this.blocked[iz * this.n + nx] || this.blocked[nz * this.n + ix])) continue;
      fn(next, cost);
    }
  }
}

/** Distance-to-player field. Enemies roll downhill on it to reach the player around cover. */
export class FlowField {
  readonly dist: Float32Array;
  private heap: Int32Array;
  private heapKeys: Float32Array;

  constructor(readonly grid: NavGrid) {
    this.dist = new Float32Array(grid.n * grid.n);
    this.heap = new Int32Array(grid.n * grid.n * 8);
    this.heapKeys = new Float32Array(grid.n * grid.n * 8);
  }

  /** Dijkstra from the target's cell. Unreachable cells stay at Infinity. */
  compute(targetX: number, targetZ: number): void {
    const { dist, heap, heapKeys, grid } = this;
    dist.fill(Infinity);
    const start = grid.cellOf(targetX, targetZ);
    dist[start] = 0;
    let size = 0;
    const push = (cell: number, key: number) => {
      let i = size++;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (heapKeys[p] <= key) break;
        heap[i] = heap[p];
        heapKeys[i] = heapKeys[p];
        i = p;
      }
      heap[i] = cell;
      heapKeys[i] = key;
    };
    const pop = (): number => {
      const top = heap[0];
      const lastCell = heap[--size];
      const lastKey = heapKeys[size];
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= size) break;
        if (c + 1 < size && heapKeys[c + 1] < heapKeys[c]) c++;
        if (heapKeys[c] >= lastKey) break;
        heap[i] = heap[c];
        heapKeys[i] = heapKeys[c];
        i = c;
      }
      heap[i] = lastCell;
      heapKeys[i] = lastKey;
      return top;
    };

    push(start, 0);
    while (size > 0 && size < heap.length - 8) {
      const key = heapKeys[0];
      const cell = pop();
      if (key > dist[cell]) continue;
      grid.forEachNeighbour(cell, (next, cost) => {
        const d = key + cost;
        if (d < dist[next]) {
          dist[next] = d;
          push(next, d);
        }
      });
    }
  }

  /**
   * Unit XZ direction downhill from (x, z), written into `out`.
   * Returns false when there is no path (caller should steer straight at the player).
   */
  direction(x: number, z: number, out: { x: number; z: number }): boolean {
    const { grid, dist } = this;
    const cell = grid.cellOf(x, z);
    let best = -1;
    let bestD = dist[cell];
    grid.forEachNeighbour(cell, (next) => {
      if (dist[next] < bestD) {
        bestD = dist[next];
        best = next;
      }
    });
    if (best < 0) return false;
    const dx = grid.centerX(best) - x;
    const dz = grid.centerZ(best) - z;
    const len = Math.hypot(dx, dz) || 1;
    out.x = dx / len;
    out.z = dz / len;
    return true;
  }
}
