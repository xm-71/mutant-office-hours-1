import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Ink Blast rendering kit: cel-shaded materials, inverted-hull ink outlines and a
 * baker that merges a whole model (built from primitives in a THREE.Group) into one
 * geometry, so every model costs two draw calls (fill + ink) however detailed it is.
 */

export type V3 = [number, number, number];
export const vec = (a: V3) => new THREE.Vector3(a[0], a[1], a[2]);
export const add3 = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const mirror = (a: V3): V3 => [-a[0], a[1], a[2]];

export const INK = '#160d1c';

export const PAL = {
  ground: '#e3a868',
  ground2: '#c98550',
  concrete: '#b8a89a',
  rust: '#c0603a',
  metal: '#7d8a99',
  steel: '#3d405b',
  containers: ['#e63946', '#2a9d8f', '#f4a261', '#457b9d'],
  cars: ['#457b9d', '#e9c46a', '#e76f51', '#8ab17d'],
  fence: ['#c0603a', '#2a9d8f', '#e9c46a', '#b8a89a'],
  sandbag: '#e9c98f',
  barrel: '#ef476f',
  wood: '#8d5a3b',
  cloth: '#6d597a',
  bone: '#fff8e0',
  eye: '#fff36a',
  acid: '#9dff3a',
  boomerGlow: '#ff7a1a',
  scrap: '#ffd23f',
  yellow: '#ffd23f',
  skin: { ghoul: '#8fc07a', spitter: '#b8e986', boomer: '#f2c75c', brute: '#a86b4a', behemoth: '#7a4a5a' },
  suit: '#264653',
  suit2: '#e9c46a',
  glove: '#e76f51',
  heroSkin: '#d99a6c',
} as const;

export function shade(hex: string, f: number): string {
  const c = new THREE.Color(hex);
  if (f >= 0) c.lerp(new THREE.Color('#ffffff'), f);
  else c.multiplyScalar(1 + f);
  return '#' + c.getHexString();
}

/** Deterministic RNG so models and props are the same every load. */
export function rng(seed: number) {
  let s = seed >>> 0;
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { next, range: (a: number, b: number) => a + (b - a) * next() };
}

let gradTex: THREE.DataTexture | null = null;
/** Three hard tone steps: shadow, mid, lit. */
export function gradientMap(): THREE.DataTexture {
  if (!gradTex) {
    gradTex = new THREE.DataTexture(new Uint8Array([70, 70, 70, 255, 150, 150, 150, 255, 255, 255, 255, 255]), 3, 1, THREE.RGBAFormat);
    gradTex.minFilter = gradTex.magFilter = THREE.NearestFilter;
    gradTex.needsUpdate = true;
  }
  return gradTex;
}

// ------------------------------------------------------------------ shaders

/**
 * Limb animation for instanced enemies. Each vertex carries a bone id and a pivot
 * (hip or shoulder); each instance carries aAnim = (stride phase, stride amount,
 * attack raise 0..1, belly wobble). Bones: 0 body, 1/2 legs, 3/4 arms, 5 belly.
 */
const ANIM_GLSL = /* glsl */ `
attribute vec3 aPivot;
attribute float aBone;
attribute vec4 aAnim;
mat3 inkRotX(float a) { float c = cos(a), s = sin(a); return mat3(1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c); }
void inkAnimate(inout vec3 p, inout vec3 n) {
  if (aBone < 0.5) return;
  float sw = sin(aAnim.x);
  if (aBone > 4.5) {
    float w = aAnim.w;
    p = aPivot + (p - aPivot) * vec3(1.0 + w, 1.0 - w * 0.8, 1.0 + w);
    return;
  }
  float a;
  float lift = 0.0;
  if (aBone < 1.5) { a = sw * aAnim.y; lift = max(0.0, sw); }
  else if (aBone < 2.5) { a = -sw * aAnim.y; lift = max(0.0, -sw); }
  else if (aBone < 3.5) a = -sw * aAnim.y * 0.6 - aAnim.z * 2.2;
  else a = sw * aAnim.y * 0.6 - aAnim.z * 2.6;
  mat3 r = inkRotX(a);
  p = aPivot + r * (p - aPivot);
  n = r * n;
  p.y += lift * aAnim.y * 0.14;
}
`;

const GLOW_V = /* glsl */ `
attribute float aGlow;
varying float vGlow;
`;

/** Cel-shaded fill. Vertex colours carry the paint; aGlow marks unlit parts (eyes, acid). */
export function toonMaterial(opts: { anim?: boolean; map?: THREE.Texture; fog?: boolean; vertexColors?: boolean; color?: THREE.ColorRepresentation } = {}): THREE.MeshToonMaterial {
  const vc = opts.vertexColors ?? true;
  const m = new THREE.MeshToonMaterial({ gradientMap: gradientMap(), vertexColors: vc, fog: opts.fog ?? true, color: opts.color ?? '#ffffff' });
  if (opts.map) m.map = opts.map;
  if (!vc) return m;
  const anim = !!opts.anim;
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${GLOW_V}${anim ? ANIM_GLSL : ''}`)
      .replace(
        '#include <beginnormal_vertex>',
        `vec3 objectNormal = vec3(normal);\nvec3 inkPos = vec3(position);\n${anim ? 'inkAnimate(inkPos, objectNormal);' : ''}\nvGlow = aGlow;`,
      )
      .replace('#include <begin_vertex>', 'vec3 transformed = inkPos;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vGlow;')
      .replace('#include <opaque_fragment>', 'outgoingLight = mix(outgoingLight, diffuseColor.rgb, vGlow);\n#include <opaque_fragment>');
  };
  m.customProgramCacheKey = () => `toon-${anim ? 'anim' : 'static'}`;
  return m;
}

/** Inverted-hull ink: back faces pushed out along the normal by the per-vertex aInk width. */
export function inkMaterial(opts: { anim?: boolean; fog?: boolean } = {}): THREE.MeshBasicMaterial {
  const anim = !!opts.anim;
  const m = new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide, fog: opts.fog ?? true });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\nattribute float aInk;\n${anim ? ANIM_GLSL : ''}`)
      .replace(
        '#include <begin_vertex>',
        `vec3 transformed = vec3(position);\nvec3 inkN = vec3(normal);\n${anim ? 'inkAnimate(transformed, inkN);' : ''}\ntransformed += normalize(inkN) * aInk;`,
      );
  };
  m.customProgramCacheKey = () => `ink-${anim ? 'anim' : 'static'}`;
  return m;
}

/** Shadow-map material that poses limbs the same way the fill does. */
export function animDepthMaterial(): THREE.MeshDepthMaterial {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${ANIM_GLSL}`)
      .replace('#include <begin_vertex>', 'vec3 transformed = vec3(position);\nvec3 inkN = vec3(normal);\ninkAnimate(transformed, inkN);');
  };
  m.customProgramCacheKey = () => 'ink-depth-anim';
  return m;
}

// ------------------------------------------------------------------ model building

interface Paint {
  color: THREE.Color;
  glow: boolean;
}

/** Builds models from primitives as a THREE.Group tree, ready to bake. */
export class Kit {
  /** Bone and pivot stamped on every mesh made while set (enemy limbs). */
  bone = 0;
  pivot: V3 = [0, 0, 0];
  /** Multiplies every outline width; the viewmodel uses thinner ink. */
  inkScale = 1;
  private mats = new Map<string, THREE.MeshBasicMaterial>();

  private paint(color: string, glow: boolean, side: THREE.Side): THREE.MeshBasicMaterial {
    const key = `${color}|${glow}|${side}`;
    let m = this.mats.get(key);
    if (!m) {
      m = new THREE.MeshBasicMaterial({ color, side });
      m.userData.paint = { color: m.color.clone(), glow } satisfies Paint;
      this.mats.set(key, m);
    }
    return m;
  }

  mat(color: string, side: THREE.Side = THREE.FrontSide): THREE.MeshBasicMaterial {
    return this.paint(color, false, side);
  }

  glow(color: string): THREE.MeshBasicMaterial {
    return this.paint(color, true, THREE.FrontSide);
  }

  mesh(geo: THREE.BufferGeometry, mat: THREE.Material, pos?: V3, outline: number | false = 0.02): THREE.Mesh {
    const m = new THREE.Mesh(geo, mat);
    if (pos) m.position.set(pos[0], pos[1], pos[2]);
    m.userData.ink = outline === false ? 0 : outline * this.inkScale;
    m.userData.bone = this.bone;
    m.userData.pivot = this.pivot;
    return m;
  }

  /** Capsule stretched between two points: the building block of every body. */
  limb(a: V3, b: V3, r: number, mat: THREE.Material, outline: number | false = 0.018): THREE.Mesh {
    const A = vec(a);
    const B = vec(b);
    const dir = B.clone().sub(A);
    const len = Math.max(0.001, dir.length());
    const m = this.mesh(new THREE.CapsuleGeometry(r, len, 2, 6), mat, undefined, outline);
    m.position.copy(A).add(B).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    return m;
  }

  /** Cheap tapered pole between two points (branches, pylon legs, rebar). */
  stick(a: V3, b: V3, r: number, mat: THREE.Material, outline: number | false = 0.02, taper = 0.65): THREE.Mesh {
    const A = vec(a);
    const B = vec(b);
    const dir = B.clone().sub(A);
    const len = Math.max(0.001, dir.length());
    const m = this.mesh(new THREE.CylinderGeometry(r * taper, r, len, 5, 1), mat, undefined, outline);
    m.position.copy(A).add(B).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    return m;
  }
}

export interface Baked {
  /** Fill geometry: position, normal, color, aGlow (+ aBone, aPivot when animated). */
  fill: THREE.BufferGeometry;
  /** Outline geometry: position, normal, aInk (+ aBone, aPivot). */
  ink: THREE.BufferGeometry;
}

function prep(src: THREE.BufferGeometry, matrix: THREE.Matrix4, flip: boolean): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', src.getAttribute('position').clone());
  g.setAttribute('normal', src.getAttribute('normal').clone());
  const n = g.getAttribute('position').count;
  const index = src.index ? Array.from(src.index.array as ArrayLike<number>) : Array.from({ length: n }, (_, i) => i);
  if (flip) {
    for (let i = 0; i < index.length; i += 3) [index[i + 1], index[i + 2]] = [index[i + 2], index[i + 1]];
    const nor = g.getAttribute('normal') as THREE.BufferAttribute;
    for (let i = 0; i < n; i++) nor.setXYZ(i, -nor.getX(i), -nor.getY(i), -nor.getZ(i));
  }
  g.setIndex(index);
  g.applyMatrix4(matrix);
  return g;
}

function fill(n: number, size: number, values: number[]): THREE.BufferAttribute {
  const arr = new Float32Array(n * size);
  for (let i = 0; i < n; i++) for (let k = 0; k < size; k++) arr[i * size + k] = values[k];
  return new THREE.BufferAttribute(arr, size);
}

/** Merges every kit mesh under `root` (in root's own space, including its transform). */
export function bake(root: THREE.Object3D, anim = false): Baked {
  root.updateMatrixWorld(true);
  const rootMatrix = root.matrixWorld;
  const fills: THREE.BufferGeometry[] = [];
  const inks: THREE.BufferGeometry[] = [];
  const piv = new THREE.Vector3();
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mat = mesh.material as THREE.Material;
    const paint = mat.userData.paint as Paint | undefined;
    if (!paint) return;
    const ink = (mesh.userData.ink as number) ?? 0;
    piv.fromArray((mesh.userData.pivot as V3) ?? [0, 0, 0]).applyMatrix4(rootMatrix);
    const bone = (mesh.userData.bone as number) ?? 0;
    const stamp = (g: THREE.BufferGeometry, withColor: boolean) => {
      const n = g.getAttribute('position').count;
      if (withColor) {
        g.setAttribute('color', fill(n, 3, [paint.color.r, paint.color.g, paint.color.b]));
        g.setAttribute('aGlow', fill(n, 1, [paint.glow ? 1 : 0]));
      } else {
        g.setAttribute('aInk', fill(n, 1, [ink]));
      }
      if (anim) {
        g.setAttribute('aBone', fill(n, 1, [bone]));
        g.setAttribute('aPivot', fill(n, 3, [piv.x, piv.y, piv.z]));
      }
      return g;
    };
    fills.push(stamp(prep(mesh.geometry, mesh.matrixWorld, false), true));
    if (mat.side === THREE.DoubleSide) fills.push(stamp(prep(mesh.geometry, mesh.matrixWorld, true), true));
    if (ink > 0) inks.push(stamp(prep(mesh.geometry, mesh.matrixWorld, false), false));
  });
  const f = mergeGeometries(fills, false);
  const k = inks.length ? mergeGeometries(inks, false) : null;
  if (!f) throw new Error('bake failed');
  f.computeBoundingSphere();
  const inkGeo = k ?? new THREE.BufferGeometry();
  if (k) k.computeBoundingSphere();
  // Free the temporary primitives.
  root.traverse((o) => (o as THREE.Mesh).isMesh && (o as THREE.Mesh).geometry.dispose());
  return { fill: f, ink: inkGeo };
}

const STATIC_TOON = { fill: null as THREE.MeshToonMaterial | null, ink: null as THREE.MeshBasicMaterial | null };

/** Shared static materials (world props, hero, guns). */
export function staticMaterials(): { fill: THREE.MeshToonMaterial; ink: THREE.MeshBasicMaterial } {
  STATIC_TOON.fill ??= toonMaterial();
  STATIC_TOON.ink ??= inkMaterial();
  return { fill: STATIC_TOON.fill, ink: STATIC_TOON.ink };
}

/** A baked model as a group of fill + ink meshes. */
export function inkedMesh(b: Baked, mats = staticMaterials(), shadows = true): THREE.Group {
  const g = new THREE.Group();
  const f = new THREE.Mesh(b.fill, mats.fill);
  f.castShadow = shadows;
  f.receiveShadow = shadows;
  const k = new THREE.Mesh(b.ink, mats.ink);
  g.add(f, k);
  return g;
}

/** Star outline used by muzzle flashes and explosions. */
export function starShape(points: number, inner: number, outer: number, jag = 0): THREE.Shape {
  const s = new THREE.Shape();
  for (let i = 0; i <= points * 2; i++) {
    const a = (i / (points * 2)) * Math.PI * 2;
    const r = i % 2 ? inner : outer + (i % 4 === 0 ? jag : 0);
    if (i === 0) s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  return s;
}
