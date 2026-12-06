import * as THREE from 'three';
import type { Theme } from './themes';

export type V3 = [number, number, number];
export const vec = (a: V3) => new THREE.Vector3(a[0], a[1], a[2]);

/** Deterministic RNG so every render of a style is identical. */
export function rng(seed: number) {
  let s = seed >>> 0;
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { next, range: (a: number, b: number) => a + (b - a) * next(), pick: <T,>(arr: T[]) => arr[Math.floor(next() * arr.length)] };
}

export function canvasTex(size: number, draw: (g: CanvasRenderingContext2D, s: number) => void, repeat = 1, srgb = true): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  draw(g, size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function shade(hex: string, f: number): string {
  const c = new THREE.Color(hex);
  if (f >= 0) c.lerp(new THREE.Color('#ffffff'), f);
  else c.multiplyScalar(1 + f);
  return '#' + c.getHexString();
}

export function blotches(g: CanvasRenderingContext2D, s: number, color: string, n: number, rmin: number, rmax: number, alpha: number, r = Math.random) {
  g.fillStyle = color;
  for (let i = 0; i < n; i++) {
    g.globalAlpha = alpha * (0.4 + r() * 0.6);
    g.beginPath();
    const x = r() * s, y = r() * s, rad = rmin + r() * (rmax - rmin);
    g.ellipse(x, y, rad, rad * (0.5 + r() * 0.8), r() * Math.PI, 0, Math.PI * 2);
    g.fill();
  }
  g.globalAlpha = 1;
}

export function cracks(g: CanvasRenderingContext2D, s: number, color: string, n: number, width: number, r = Math.random) {
  g.strokeStyle = color;
  g.lineWidth = width;
  g.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    let x = r() * s, y = r() * s, a = r() * Math.PI * 2;
    g.beginPath();
    g.moveTo(x, y);
    const steps = 6 + Math.floor(r() * 10);
    for (let k = 0; k < steps; k++) {
      a += (r() - 0.5) * 1.2;
      x += Math.cos(a) * s * 0.02;
      y += Math.sin(a) * s * 0.02;
      g.lineTo(x, y);
    }
    g.stroke();
  }
}

export function radialTex(inner = 'rgba(255,255,255,1)', outer = 'rgba(255,255,255,0)'): THREE.CanvasTexture {
  return canvasTex(128, (g, s) => {
    const grd = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    grd.addColorStop(0, inner);
    grd.addColorStop(0.35, inner.replace(/[\d.]+\)$/, '0.55)'));
    grd.addColorStop(1, outer);
    g.fillStyle = grd;
    g.fillRect(0, 0, s, s);
  });
}

interface MatOpts {
  rough?: number; metal?: number; map?: THREE.Texture; bump?: THREE.Texture; bumpScale?: number;
  emissive?: string; ei?: number; transparent?: boolean; opacity?: number; side?: THREE.Side; flat?: boolean;
}

/** Material + mesh factory that switches between PBR and cel-shaded looks. */
export class Kit {
  readonly toon: boolean;
  private grad: THREE.DataTexture;
  private outlineMats = new Map<number, THREE.Material>();
  readonly glowTex = radialTex();

  constructor(readonly theme: Theme) {
    this.toon = theme.toon;
    this.grad = new THREE.DataTexture(new Uint8Array([70, 70, 70, 255, 150, 150, 150, 255, 255, 255, 255, 255]), 3, 1, THREE.RGBAFormat);
    this.grad.minFilter = this.grad.magFilter = THREE.NearestFilter;
    this.grad.needsUpdate = true;
  }

  mat(color: string, o: MatOpts = {}): THREE.Material {
    const m = this.makeMat(color, o);
    return m;
  }

  private makeMat(color: string, o: MatOpts): THREE.Material {
    const clean = <T extends object>(x: T): T => Object.fromEntries(Object.entries(x).filter(([, v]) => v !== undefined)) as T;
    const common = { color, transparent: o.transparent, opacity: o.opacity ?? 1, side: o.side ?? THREE.FrontSide };
    if (this.toon) {
      return new THREE.MeshToonMaterial(clean({ ...common, gradientMap: this.grad, emissive: o.emissive ?? '#000000', emissiveIntensity: o.ei ?? 1, map: o.flat === false ? o.map : undefined }));
    }
    return new THREE.MeshStandardMaterial(clean({
      ...common, roughness: o.rough ?? 0.85, metalness: o.metal ?? 0, map: o.map, bumpMap: o.bump, bumpScale: o.bumpScale ?? 1,
      emissive: o.emissive ?? '#000000', emissiveIntensity: o.ei ?? 1, flatShading: o.flat,
    }));
  }

  /** Unlit colour pushed above 1.0 so bloom picks it up. */
  glow(color: string, intensity = 3): THREE.MeshBasicMaterial {
    return new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensity) });
  }

  mesh(geo: THREE.BufferGeometry, mat: THREE.Material, pos?: V3, opts: { outline?: number | false; shadow?: boolean } = {}): THREE.Mesh {
    const m = new THREE.Mesh(geo, mat);
    if (pos) m.position.set(pos[0], pos[1], pos[2]);
    m.castShadow = opts.shadow ?? true;
    m.receiveShadow = true;
    m.userData.outline = opts.outline ?? 0.02;
    return m;
  }

  sprite(color: string, size: number, pos: V3, opacity = 1, additive = true, tex?: THREE.Texture): THREE.Sprite {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex ?? this.glowTex, color: new THREE.Color(color), transparent: true, opacity, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending }));
    s.position.set(pos[0], pos[1], pos[2]);
    s.scale.setScalar(size);
    return s;
  }

  /** Capsule stretched between two points: the building block of every body. */
  limb(a: V3, b: V3, r: number, mat: THREE.Material, outline = 0.018): THREE.Mesh {
    const A = vec(a), B = vec(b);
    const dir = B.clone().sub(A);
    const len = Math.max(0.001, dir.length());
    const m = this.mesh(new THREE.CapsuleGeometry(r, len, 4, 10), mat, undefined, { outline });
    m.position.copy(A).add(B).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    return m;
  }

  /** Inverted-hull ink outlines for the comic style. */
  addOutlines(root: THREE.Object3D): void {
    if (!this.toon) return;
    const targets: THREE.Mesh[] = [];
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && typeof m.userData.outline === 'number' && m.userData.outline > 0) targets.push(m);
    });
    for (const m of targets) {
      const w = m.userData.outline as number;
      const s = m.getWorldScale(new THREE.Vector3());
      const key = Math.round((w / Math.max(0.2, (s.x + s.y + s.z) / 3)) * 2000);
      let mat = this.outlineMats.get(key);
      if (!mat) {
        const width = key / 2000;
        const om = new THREE.MeshBasicMaterial({ color: this.theme.outline, side: THREE.BackSide });
        om.onBeforeCompile = (sh) => {
          sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', `vec3 transformed = position + normalize(normal) * ${width.toFixed(4)};`);
        };
        om.customProgramCacheKey = () => `outline-${key}`;
        mat = om;
        this.outlineMats.set(key, mat);
      }
      const o = new THREE.Mesh(m.geometry, mat);
      o.userData.outline = false;
      o.castShadow = false;
      m.add(o);
    }
  }
}
