import * as THREE from 'three';
import { ARENA_HALF, WALL_HEIGHT, type Arena, type ArenaPiece } from './arena';
import { bake, Kit, PAL, rng, shade, type Baked, type V3 } from './toon';

type Place = (o: THREE.Object3D, x: number, z: number, ry?: number, y?: number) => void;

function container(kit: Kit, color: string, len: number): THREE.Group {
  const g = new THREE.Group();
  const m = kit.mat(color);
  const half = len / 2;
  g.add(kit.mesh(new THREE.BoxGeometry(2.45, 2.6, len - 0.1), m, [0, 1.3, 0], 0.04));
  const frame = kit.mat(shade(color, -0.4));
  for (const z of [-half, half]) for (const x of [-1.2, 1.2]) g.add(kit.mesh(new THREE.BoxGeometry(0.12, 2.62, 0.12), frame, [x, 1.3, z], 0.02));
  for (const y of [0.04, 2.58]) for (const x of [-1.2, 1.2]) g.add(kit.mesh(new THREE.BoxGeometry(0.12, 0.12, len), frame, [x, y, 0], 0.02));
  // Corrugation ribs.
  const ribs = Math.floor(len / 0.75);
  for (let i = -ribs / 2; i <= ribs / 2; i++) g.add(kit.mesh(new THREE.BoxGeometry(2.5, 2.4, 0.05), m, [0, 1.3, i * 0.75], false));
  for (const x of [-0.5, 0.5]) g.add(kit.mesh(new THREE.CylinderGeometry(0.03, 0.03, 2.4, 5), frame, [x, 1.3, half + 0.03], 0.01));
  return g;
}

function car(kit: Kit, color: string): THREE.Group {
  const g = new THREE.Group();
  const paint = kit.mat(color);
  const dark = kit.mat('#2a2420');
  const glass = kit.mat('#8ecae6');
  g.add(kit.mesh(new THREE.BoxGeometry(1.9, 0.62, 4.1), paint, [0, 0.62, 0], 0.035));
  g.add(kit.mesh(new THREE.BoxGeometry(1.7, 0.58, 2.0), paint, [0, 1.12, -0.3], 0.03));
  for (const z of [0.72, -1.32]) g.add(kit.mesh(new THREE.PlaneGeometry(1.5, 0.46), glass, [0, 1.12, z], false).rotateY(z > 0 ? 0 : Math.PI));
  for (const x of [-0.86, 0.86]) g.add(kit.mesh(new THREE.PlaneGeometry(1.8, 0.42), glass, [x, 1.12, -0.3], false).rotateY(x > 0 ? Math.PI / 2 : -Math.PI / 2));
  for (const [x, z] of [[-0.9, 1.3], [0.9, 1.3], [-0.9, -1.35], [0.9, -1.35]] as Array<[number, number]>) {
    const w = kit.mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.26, 12), dark, [x, 0.36, z], 0.02);
    w.rotation.z = Math.PI / 2;
    g.add(w);
    const hub = kit.mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.28, 8), kit.mat('#d9d9d9'), [x, 0.36, z], false);
    hub.rotation.z = Math.PI / 2;
    g.add(hub);
  }
  g.add(kit.mesh(new THREE.BoxGeometry(1.95, 0.18, 0.2), kit.mat('#d9d9d9'), [0, 0.45, 2.08], 0.015));
  g.add(kit.mesh(new THREE.BoxGeometry(1.95, 0.18, 0.2), kit.mat('#d9d9d9'), [0, 0.45, -2.08], 0.015));
  for (const x of [-0.6, 0.6]) g.add(kit.mesh(new THREE.CircleGeometry(0.12, 10), kit.glow('#fff3b0'), [x, 0.7, 2.06], false));
  // Rust patch and a bent hood.
  const hood = kit.mesh(new THREE.BoxGeometry(1.7, 0.08, 1.1), kit.mat(PAL.rust), [0, 0.96, 1.4], 0.015);
  hood.rotation.x = -0.18;
  g.add(hood);
  return g;
}

function barrier(kit: Kit, seed: number): THREE.Group {
  const r = rng(seed);
  const g = new THREE.Group();
  const conc = kit.mat(PAL.concrete);
  g.add(kit.mesh(new THREE.BoxGeometry(5, 2.2, 0.5), conc, [0, 1.1, 0], 0.035));
  // Broken top edge.
  for (let i = 0; i < 4; i++) {
    const w = r.range(0.6, 1.3);
    const chunk = kit.mesh(new THREE.BoxGeometry(w, r.range(0.15, 0.35), 0.5), conc, [-2 + i * 1.3 + r.range(-0.2, 0.2), 2.28, 0], 0.025);
    chunk.rotation.z = r.range(-0.12, 0.12);
    g.add(chunk);
  }
  // Hazard band and a painted X on both faces.
  g.add(kit.mesh(new THREE.BoxGeometry(5.02, 0.3, 0.52), kit.mat(PAL.yellow), [0, 0.3, 0], false));
  for (let i = 0; i < 7; i++) {
    const s = kit.mesh(new THREE.BoxGeometry(0.14, 0.42, 0.54), kit.mat('#160d1c'), [-2.2 + i * 0.72, 0.3, 0], false);
    s.rotation.z = 0.7;
    s.scale.y = 0.72;
    g.add(s);
  }
  for (const z of [-0.26, 0.26]) {
    for (const a of [0.7, -0.7]) {
      const x = kit.mesh(new THREE.BoxGeometry(0.16, 1.1, 0.02), kit.mat('#e63946'), [1.2, 1.3, z], false);
      x.rotation.z = a;
      g.add(x);
    }
  }
  const rebar = kit.mat('#5a3a2a');
  for (let i = 0; i < 3; i++) {
    const x = r.range(-2, 2);
    g.add(kit.stick([x, 2.2, 0], [x + r.range(-0.3, 0.3), 2.2 + r.range(0.4, 0.8), r.range(-0.2, 0.2)], 0.025, rebar, 0.012, 0.6));
  }
  return g;
}

function crates(kit: Kit): THREE.Group {
  const g = new THREE.Group();
  const body = kit.mat('#d4a373');
  const plank = kit.mat(PAL.wood);
  const s = 1.6;
  g.add(kit.mesh(new THREE.BoxGeometry(s - 0.04, s - 0.04, s - 0.04), body, [0, s / 2, 0], 0.03));
  const h = s / 2;
  const e = 0.12;
  for (const y of [e / 2, s - e / 2]) {
    for (const z of [-h + e / 2, h - e / 2]) g.add(kit.mesh(new THREE.BoxGeometry(s, e, e), plank, [0, y, z], false));
    for (const x of [-h + e / 2, h - e / 2]) g.add(kit.mesh(new THREE.BoxGeometry(e, e, s), plank, [x, y, 0], false));
  }
  for (const x of [-h + e / 2, h - e / 2]) for (const z of [-h + e / 2, h - e / 2]) g.add(kit.mesh(new THREE.BoxGeometry(e, s, e), plank, [x, h, z], false));
  for (const side of [-1, 1]) {
    const d = kit.mesh(new THREE.BoxGeometry(0.1, s * 1.25, 0.03), plank, [0, h, side * (h + 0.01)], false);
    d.rotation.z = Math.PI / 4;
    g.add(d);
    const d2 = kit.mesh(new THREE.BoxGeometry(0.03, s * 1.25, 0.1), plank, [side * (h + 0.01), h, 0], false);
    d2.rotation.x = Math.PI / 4;
    g.add(d2);
  }
  // A smaller crate on top, skewed.
  const top = kit.mesh(new THREE.BoxGeometry(0.7, 0.5, 0.7), kit.mat('#e9c46a'), [0.25, s + 0.25, -0.2], 0.025);
  top.rotation.y = 0.4;
  g.add(top);
  return g;
}

function sandbags(kit: Kit, n: number): THREE.Group {
  const g = new THREE.Group();
  const m = kit.mat(PAL.sandbag);
  for (let row = 0; row < 3; row++) {
    for (let i = 0; i < n - row; i++) {
      const b = kit.mesh(new THREE.SphereGeometry(0.5, 8, 5), m, [(i - (n - row - 1) / 2) * 0.82, 0.16 + row * 0.27, 0], 0.03);
      b.scale.set(0.85, 0.42, 0.62);
      b.rotation.y = (i % 2) * 0.1;
      g.add(b);
    }
  }
  return g;
}

export function barrelModel(): Baked {
  const kit = new Kit();
  const g = new THREE.Group();
  g.add(kit.mesh(new THREE.CylinderGeometry(0.42, 0.42, 1.05, 14), kit.mat(PAL.barrel), [0, 0.525, 0], 0.03));
  for (const y of [0.3, 0.75]) {
    const ring = kit.mesh(new THREE.TorusGeometry(0.425, 0.022, 4, 16), kit.mat(shade(PAL.barrel, -0.35)), [0, y, 0], false);
    ring.rotation.x = Math.PI / 2;
    g.add(ring);
  }
  g.add(kit.mesh(new THREE.CylinderGeometry(0.43, 0.43, 0.2, 14), kit.mat(PAL.yellow), [0, 0.525, 0], false));
  // Skull-ish hazard mark: a black disc on the band.
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const d = kit.mesh(new THREE.CircleGeometry(0.07, 8), kit.mat('#160d1c'), [Math.sin(a) * 0.435, 0.525, Math.cos(a) * 0.435], false);
    d.rotation.y = a;
    g.add(d);
  }
  g.add(kit.mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.05, 8), kit.mat('#3d405b'), [0.2, 1.07, 0.1], false));
  return bake(g);
}

function fencePanel(kit: Kit, len: number, h: number, color: string, seed: number): THREE.Group {
  const r = rng(seed);
  const g = new THREE.Group();
  const m = kit.mat(color);
  g.add(kit.mesh(new THREE.BoxGeometry(len, h, 0.25), m, [0, h / 2, 0], 0.04));
  for (let x = -len / 2 + 0.5; x < len / 2 - 0.2; x += 1) g.add(kit.mesh(new THREE.BoxGeometry(0.14, h * 0.96, 0.33), kit.mat(shade(color, -0.12)), [x, h / 2, 0], false));
  g.add(kit.mesh(new THREE.BoxGeometry(0.25, h + 0.3, 0.45), kit.mat('#3d405b'), [len / 2, (h + 0.3) / 2, 0], 0.03));
  if (r.next() < 0.5) g.add(kit.mesh(new THREE.BoxGeometry(r.range(0.5, 1.2), r.range(0.4, 0.9), 0.36), kit.mat(PAL.rust), [r.range(-1, 1), r.range(0.6, h - 0.6), 0], 0.02));
  // Barbed wire on top.
  const coil = kit.mesh(new THREE.TorusGeometry(0.18, 0.02, 3, 6), kit.mat('#3d405b'), [r.range(-1, 1), h + 0.15, 0], 0.012);
  coil.rotation.y = Math.PI / 2;
  g.add(coil);
  return g;
}

function deadTree(kit: Kit, seed: number): THREE.Group {
  const g = new THREE.Group();
  const m = kit.mat('#5a3a2a');
  const r = rng(seed);
  const branch = (from: V3, dir: THREE.Vector3, len: number, rad: number, depth: number) => {
    const to: V3 = [from[0] + dir.x * len, from[1] + dir.y * len, from[2] + dir.z * len];
    g.add(kit.stick(from, to, rad, m, 0.04));
    if (depth <= 0) return;
    for (let i = 0; i < 2; i++) {
      const d = dir.clone().add(new THREE.Vector3(r.range(-0.8, 0.8), r.range(-0.1, 0.5), r.range(-0.8, 0.8))).normalize();
      branch(to, d, len * 0.65, rad * 0.62, depth - 1);
    }
  };
  branch([0, 0, 0], new THREE.Vector3(0.1, 1, 0).normalize(), 3.4, 0.2, 3);
  return g;
}

function tires(kit: Kit): THREE.Group {
  const g = new THREE.Group();
  const m = kit.mat('#2a2420');
  for (let i = 0; i < 4; i++) {
    const t = kit.mesh(new THREE.TorusGeometry(0.42, 0.16, 4, 10), m, [i * 0.04, 0.16 + i * 0.3, (i % 2) * 0.05], 0.025);
    t.rotation.x = Math.PI / 2;
    g.add(t);
  }
  return g;
}

function addPiece(kit: Kit, place: Place, p: ArenaPiece, i: number): void {
  const b = p.box;
  const cx = (b.minX + b.maxX) / 2;
  const cz = (b.minZ + b.maxZ) / 2;
  // Piece footprints are long along X unless rotated; the models are long along Z.
  const along = p.rotated ? 0 : Math.PI / 2;
  const pick = <T,>(arr: readonly T[]) => arr[Math.floor(p.tint * arr.length) % arr.length];
  switch (p.kind) {
    case 'container':
      place(container(kit, pick(PAL.containers), 6), cx, cz, along);
      break;
    case 'car': {
      const c = car(kit, pick(PAL.cars));
      c.rotation.z = (p.tint - 0.5) * 0.08;
      place(c, cx, cz, along + (p.tint > 0.5 ? Math.PI : 0));
      break;
    }
    case 'wall':
      place(barrier(kit, i + 3), cx, cz, along - Math.PI / 2);
      break;
    case 'crates':
      place(crates(kit), cx, cz, p.tint * 0.3);
      break;
    case 'sandbags':
      place(sandbags(kit, 4), cx, cz, along - Math.PI / 2);
      break;
  }
}

/** Every static prop inside and around the arena, baked into one model. */
export function arenaModel(arena: Arena): Baked {
  const kit = new Kit();
  const root = new THREE.Group();
  const place: Place = (o, x, z, ry = 0, y = 0) => {
    o.position.set(x, y, z);
    o.rotation.y = ry;
    root.add(o);
  };
  arena.pieces.forEach((p, i) => addPiece(kit, place, p, i));

  // Perimeter fence with a gap at each gate.
  const half = ARENA_HALF;
  const r = rng(arena.seed ^ 0x51ed27);
  const panel = 4;
  let n = 0;
  let colour: string = PAL.fence[0];
  for (let s = -half; s < half - 0.01; s += panel) {
    const mid = s + panel / 2;
    if (Math.abs(mid) < 1) continue;
    const sides: Array<[number, number, number]> = [[mid, -half, 0], [mid, half, Math.PI], [-half, mid, Math.PI / 2], [half, mid, -Math.PI / 2]];
    for (const [x, z, ry] of sides) {
      const h = WALL_HEIGHT * r.range(0.85, 1.1);
      // Runs of two or three panels share a colour.
      if (n++ % 3 === 0) colour = PAL.fence[Math.floor(r.next() * PAL.fence.length)];
      place(fencePanel(kit, panel, h, colour, n), x, z, ry);
    }
  }

  // Dark tunnels behind each gate, a hazard beam and a red warning lamp.
  for (const gate of arena.gates) {
    const alongX = Math.abs(gate.z) > Math.abs(gate.x);
    const sx = Math.sign(gate.x);
    const sz = Math.sign(gate.z);
    const g = new THREE.Group();
    g.add(kit.mesh(new THREE.BoxGeometry(5.6, 4.8, 4), kit.mat('#2a1f2e'), [0, 2.4, -2.2], 0.05));
    g.add(kit.mesh(new THREE.BoxGeometry(4.4, 4.2, 0.1), kit.mat('#0e0812'), [0, 2.1, -0.15], false));
    g.add(kit.mesh(new THREE.BoxGeometry(6, 0.5, 0.6), kit.mat(PAL.yellow), [0, 4.6, 0], 0.04));
    for (let i = 0; i < 6; i++) {
      const st = kit.mesh(new THREE.BoxGeometry(0.22, 0.7, 0.62), kit.mat('#160d1c'), [-2.5 + i, 4.6, 0], false);
      st.rotation.z = 0.7;
      st.scale.y = 0.75;
      g.add(st);
    }
    for (const x of [-2.6, 2.6]) g.add(kit.mesh(new THREE.BoxGeometry(0.4, 4.8, 0.6), kit.mat('#3d405b'), [x, 2.4, 0], 0.03));
    g.add(kit.mesh(new THREE.SphereGeometry(0.28, 6, 4), kit.glow('#ff4a2a'), [0, 5.15, 0], 0.03));
    const ry = alongX ? (sz < 0 ? 0 : Math.PI) : sx < 0 ? Math.PI / 2 : -Math.PI / 2;
    place(g, sx * (half + 0.1), sz * (half + 0.1), ry);
  }

  // Dead trees and tyre stacks just outside the fence, poking above it.
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + r.range(0, 0.6);
    const d = r.range(34, 40);
    place(deadTree(kit, i + 11), Math.cos(a) * d, Math.sin(a) * d, r.range(0, 6));
  }
  for (let i = 0; i < 5; i++) {
    const a = r.range(0, Math.PI * 2);
    const d = r.range(32, 36);
    place(tires(kit), Math.cos(a) * d, Math.sin(a) * d);
  }
  return bake(root);
}

/** Ruined city ring, collapsed overpass, pylons and a water tower. */
export function skylineModel(): Baked {
  const kit = new Kit();
  const g = new THREE.Group();
  const r = rng(99);
  const cols = ['#9a8c98', '#b8a89a', '#8d99ae', '#a5a58d', '#c9ada7'];
  const win = kit.mat('#3d405b');
  for (let i = 0; i < 44; i++) {
    const a = (i / 44) * Math.PI * 2 + r.range(-0.05, 0.05);
    const d = r.range(72, 125);
    const w = r.range(6, 16);
    const h = r.range(8, 38);
    const dd = r.range(6, 12);
    const bm = kit.mat(cols[i % cols.length]);
    const b = new THREE.Group();
    b.position.set(Math.sin(a) * d, 0, -Math.cos(a) * d);
    b.rotation.y = -a + r.range(-0.3, 0.3);
    b.rotation.z = r.next() < 0.2 ? r.range(-0.12, 0.12) : 0;
    b.add(kit.mesh(new THREE.BoxGeometry(w, h, dd), bm, [0, h / 2 - 1, 0], 0.3));
    for (let y = 3; y < h - 3; y += 4) b.add(kit.mesh(new THREE.PlaneGeometry(w * 0.8, 1.2), win, [0, y, dd / 2 + 0.03], false));
    const chunk = kit.mesh(new THREE.BoxGeometry(w * 0.5, r.range(2, 6), dd * 0.7), bm, [r.range(-2, 2), h - 1 + 1.5, 0], 0.25);
    chunk.rotation.set(r.range(-0.3, 0.3), r.next(), r.range(-0.4, 0.4));
    b.add(chunk);
    g.add(b);
  }
  const conc = kit.mat(shade(PAL.concrete, -0.1));
  const deck = kit.mesh(new THREE.BoxGeometry(46, 1.4, 9), conc, [-10, 9, -62], 0.2);
  deck.rotation.z = 0.04;
  g.add(deck);
  const broken = kit.mesh(new THREE.BoxGeometry(22, 1.4, 9), conc, [21, 4.8, -62], 0.2);
  broken.rotation.z = -0.38;
  g.add(broken);
  for (const x of [-28, -12, 4]) g.add(kit.mesh(new THREE.BoxGeometry(2, 9, 2.4), conc, [x, 4.2, -62], 0.12));
  const steel = kit.mat(PAL.steel);
  for (const [x, z] of [[-40, -48], [38, -55], [-60, 10], [55, 30]] as Array<[number, number]>) {
    for (const [dx, dz] of [[-1.5, -1.5], [1.5, -1.5], [-1.5, 1.5], [1.5, 1.5]]) g.add(kit.stick([x + dx, 0, z + dz], [x + dx * 0.25, 22, z + dz * 0.25], 0.16, steel, 0.08, 0.7));
    g.add(kit.mesh(new THREE.BoxGeometry(10, 0.35, 0.35), steel, [x, 18, z], 0.08));
    g.add(kit.mesh(new THREE.BoxGeometry(7, 0.35, 0.35), steel, [x, 21, z], 0.08));
  }
  g.add(kit.mesh(new THREE.CylinderGeometry(4, 4, 5, 14), kit.mat(PAL.rust), [30, 16, -40], 0.14));
  g.add(kit.mesh(new THREE.ConeGeometry(4.3, 2, 14), kit.mat('#e63946'), [30, 19.5, -40], 0.14));
  for (const [dx, dz] of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) g.add(kit.stick([30 + dx, 0, -40 + dz], [30 + dx * 0.7, 13.5, -40 + dz * 0.7], 0.25, steel, 0.08, 0.8));
  return bake(g);
}

/** Flat outlined comic clouds on a ring around the arena. */
export function cloudModel(): Baked {
  const kit = new Kit();
  const g = new THREE.Group();
  const r = rng(12);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + r.range(-0.2, 0.2);
    const c = new THREE.Group();
    for (let k = 0; k < 4; k++) {
      const p = kit.mesh(new THREE.SphereGeometry(r.range(4.5, 7), 9, 6), kit.mat('#fff8e7'), [k * 5 - 7.5, r.range(-1, 2), 0], 0.5);
      p.scale.z = 0.4;
      c.add(p);
    }
    c.position.set(Math.sin(a) * 190, r.range(45, 95), -Math.cos(a) * 190);
    c.lookAt(0, c.position.y, 0);
    g.add(c);
  }
  return bake(g);
}

export function skyMesh(): THREE.Mesh {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      top: { value: new THREE.Color('#2a9db0') },
      horizon: { value: new THREE.Color('#ffd166') },
      bottom: { value: new THREE.Color('#e07a4a') },
      sunDir: { value: new THREE.Vector3(0.55, 0.3, -1).normalize() },
      sunColor: { value: new THREE.Color('#fff6c8') },
    },
    vertexShader: /* glsl */ `varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }`,
    fragmentShader: /* glsl */ `
      uniform vec3 top, horizon, bottom, sunColor, sunDir; varying vec3 vDir;
      void main(){
        vec3 d = normalize(vDir); float h = d.y;
        float k = h > 0.0 ? pow(h, 0.55) : pow(-h, 0.4);
        k = floor(k * 7.0 + 0.5) / 7.0;
        vec3 c = h > 0.0 ? mix(horizon, top, k) : mix(horizon, bottom, k);
        float s = max(dot(d, normalize(sunDir)), 0.0);
        float disc = step(0.9985, s) + step(0.993, s) * 0.35;
        c += sunColor * (disc * 3.0 + pow(s, 12.0) * 0.35 + pow(s, 3.0) * 0.12 * 0.3);
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(300, 32, 16), mat);
  m.renderOrder = -1;
  m.frustumCulled = false;
  return m;
}

/** Ground: warm sand with ink cracks and hatching. */
export function groundTexture(): THREE.CanvasTexture {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  const r = rng(3);
  g.fillStyle = PAL.ground;
  g.fillRect(0, 0, size, size);
  g.fillStyle = PAL.ground2;
  for (let i = 0; i < 9; i++) {
    g.globalAlpha = 0.5 + r.next() * 0.3;
    g.beginPath();
    const rad = 30 + r.next() * 70;
    g.ellipse(r.next() * size, r.next() * size, rad, rad * (0.5 + r.next() * 0.8), r.next() * Math.PI, 0, Math.PI * 2);
    g.fill();
  }
  g.globalAlpha = 1;
  g.strokeStyle = '#7a4326';
  g.lineWidth = 2;
  g.lineCap = 'round';
  for (let i = 0; i < 6; i++) {
    let x = r.next() * size;
    let y = r.next() * size;
    let a = r.next() * Math.PI * 2;
    g.beginPath();
    g.moveTo(x, y);
    for (let k = 0; k < 5; k++) {
      a += (r.next() - 0.5) * 1.2;
      x += Math.cos(a) * 7;
      y += Math.sin(a) * 7;
      g.lineTo(x, y);
    }
    g.stroke();
  }
  g.strokeStyle = shade(PAL.ground2, -0.2);
  g.lineWidth = 2;
  for (let i = 0; i < 110; i++) {
    const x = r.next() * size;
    const y = r.next() * size;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + 8, y - 5);
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(20, 20);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}
