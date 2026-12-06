import * as THREE from 'three';
import type { EnemyKind } from './enemyDefs';
import { add3 as add, bake, Kit, mirror, PAL, rng, shade, vec, type Baked, type V3 } from './toon';
import type { WeaponId } from './weapons';

// ------------------------------------------------------------------ mutants

interface Skeleton {
  hip: V3; chest: V3; neck: V3; head: V3; sh: V3; el: V3; ha: V3; hipJ: V3; kn: V3; ft: V3;
}

/** Hunched runner with both claws reaching forward; legs neutral so the shader can stride them. */
const RUN: Skeleton = {
  hip: [0, 0.95, 0], chest: [0, 1.33, 0.14], neck: [0, 1.5, 0.3], head: [0, 1.6, 0.38],
  sh: [0.23, 1.41, 0.18], el: [0.36, 1.22, 0.42], ha: [0.3, 1.2, 0.72],
  hipJ: [0.11, 0.93, 0], kn: [0.13, 0.52, 0.07], ft: [0.14, 0.07, 0.02],
};

/** Upright heavy with arms hanging. */
const STAND: Skeleton = {
  hip: [0, 0.98, 0], chest: [0, 1.36, 0.08], neck: [0, 1.53, 0.16], head: [0, 1.64, 0.2],
  sh: [0.24, 1.43, 0.08], el: [0.36, 1.16, 0.16], ha: [0.37, 0.92, 0.24],
  hipJ: [0.12, 0.95, 0], kn: [0.16, 0.52, 0.08], ft: [0.19, 0.06, 0.08],
};

const SCALE: Record<EnemyKind, number> = { ghoul: 1, spitter: 0.92, boomer: 0.95, brute: 1.45, behemoth: 2.5 };

function headPoint(kind: EnemyKind): V3 {
  if (kind === 'spitter') return add(RUN.head, [0, 0.14, 0.12]);
  if (kind === 'boomer') return [0, 1.62, 0.25];
  return kind === 'brute' || kind === 'behemoth' ? STAND.head : RUN.head;
}

/** Where each mutant's head sits (height and forward offset at its scale), for headshots. */
export const HEAD_POS: Record<EnemyKind, { y: number; fwd: number }> = Object.fromEntries(
  (Object.keys(SCALE) as EnemyKind[]).map((k) => {
    const h = headPoint(k);
    return [k, { y: h[1] * SCALE[k], fwd: h[2] * SCALE[k] }];
  }),
) as Record<EnemyKind, { y: number; fwd: number }>;

/** Bone ids shared with the shader in toon.ts. */
const BONE = { body: 0, legA: 1, legB: 2, armA: 3, armB: 4, belly: 5 } as const;

/** A mutant facing +Z with feet at y = 0, baked with bones for shader animation. */
export function mutantModel(kind: EnemyKind): Baked {
  const kit = new Kit();
  const r = rng(kind.length * 31 + 7);
  const big = kind === 'brute' || kind === 'behemoth';
  const sk = big ? STAND : RUN;
  const thick = big ? 1.9 : kind === 'boomer' ? 1.3 : 1;
  const skinCol = PAL.skin[kind];
  const skin = kit.mat(skinCol);
  const dark = kit.mat(shade(skinCol, -0.35));
  const cloth = kit.mat(PAL.cloth, THREE.DoubleSide);
  const bone = kit.mat(PAL.bone);
  const eye = kit.glow(PAL.eye);
  const g = new THREE.Group();
  const setBone = (b: number, pivot: V3 = [0, 0, 0]) => {
    kit.bone = b;
    kit.pivot = pivot;
  };
  const L = (a: V3, b: V3, rad: number, m = skin) => g.add(kit.limb(a, b, rad * thick, m));

  // Legs.
  const legs: Array<[V3, V3, V3, number]> = [
    [sk.hipJ, sk.kn, sk.ft, BONE.legA],
    [mirror(sk.hipJ), mirror(sk.kn), mirror(sk.ft), BONE.legB],
  ];
  for (const [hip, kn, ft, b] of legs) {
    setBone(b, hip);
    L(hip, kn, 0.075);
    L(kn, ft, 0.058);
    g.add(kit.mesh(new THREE.BoxGeometry(0.13 * thick, 0.07, 0.26 * thick), dark, add(ft, [0, -0.02, 0.07])));
  }
  setBone(BONE.body);

  // Torso.
  if (kind === 'boomer') {
    const bellyC: V3 = [0, 1.12, 0.12];
    setBone(BONE.belly, bellyC);
    const belly = kit.mesh(new THREE.SphereGeometry(0.46, 12, 8), skin, bellyC);
    belly.scale.set(1.05, 1, 0.95);
    g.add(belly);
    const glowM = kit.glow(PAL.boomerGlow);
    for (let i = 0; i < 12; i++) {
      const a = r.range(-1.4, 1.4);
      const b = r.range(-0.9, 1.0);
      const p = new THREE.Vector3(Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b)).multiplyScalar(0.45);
      g.add(kit.mesh(new THREE.IcosahedronGeometry(r.range(0.05, 0.09), 0), glowM, [p.x * 1.05, 1.12 + p.y, 0.12 + p.z * 0.95], 0.012));
    }
    setBone(BONE.body);
  } else {
    const torso = kit.limb(sk.hip, sk.chest, 0.16 * thick, skin);
    torso.scale.x = 1.25;
    g.add(torso);
    for (let i = 0; i < 3; i++) {
      const rib = kit.mesh(new THREE.TorusGeometry(0.15 * thick, 0.014 * thick, 3, 7, Math.PI * 0.9), dark, [0, 1.18 + i * 0.09, 0.06 + i * 0.04], false);
      rib.rotation.set(Math.PI / 2 - 0.35, 0, Math.PI + 0.15);
      rib.scale.x = 1.15;
      g.add(rib);
    }
    for (let i = 0; i < 3; i++) {
      const p = vec(sk.hip).lerp(vec(sk.chest), 0.2 + i * 0.3);
      g.add(kit.mesh(new THREE.OctahedronGeometry(0.04 * thick), bone, [p.x, p.y, p.z - 0.15 * thick], 0.01));
    }
    const shirt = kit.mesh(new THREE.CylinderGeometry(0.2 * thick, 0.19 * thick, 0.32, 7, 1, true, 0.3, Math.PI * 1.4), cloth, add(sk.hip, [0, 0.12, 0.03]), false);
    shirt.rotation.x = 0.28;
    shirt.scale.x = 1.2;
    g.add(shirt);
  }

  // Neck & head.
  let neck = sk.neck;
  const head = headPoint(kind);
  if (kind === 'spitter') {
    neck = add(sk.neck, [0, 0.08, 0.06]);
    const sac = kit.mesh(new THREE.SphereGeometry(0.13, 8, 6), kit.glow(PAL.acid), add(neck, [0, -0.06, 0.07]));
    sac.scale.set(1, 1.15, 1);
    g.add(sac);
  }
  if (kind === 'boomer') neck = [0, 1.5, 0.2];
  L(kind === 'boomer' ? [0, 1.4, 0.15] : sk.chest, neck, 0.06);
  const hs = Math.sqrt(thick);
  const headM = kit.mesh(new THREE.SphereGeometry(0.13 * hs, 10, 7), skin, head);
  headM.scale.set(0.95, 1.05, 1.2);
  g.add(headM);
  const jaw = kit.mesh(new THREE.BoxGeometry(0.15 * hs, 0.05 * hs, 0.14 * hs), dark, add(head, [0, -0.11 * hs, 0.08 * hs]));
  jaw.rotation.x = kind === 'spitter' ? 0.7 : 0.35;
  g.add(jaw);
  const mouth = kit.mesh(new THREE.SphereGeometry(0.06 * hs, 6, 4), kit.mat('#1a0606'), add(head, [0, -0.07 * hs, 0.13 * hs]), false);
  mouth.scale.set(1.2, 0.6, 0.5);
  g.add(mouth);
  for (let i = 0; i < 4; i++) {
    const tooth = kit.mesh(new THREE.ConeGeometry(0.011 * hs, 0.045 * hs, 3), bone, add(head, [(-0.03 + i * 0.02) * hs, -0.06 * hs, 0.15 * hs]), false);
    tooth.rotation.x = Math.PI;
    g.add(tooth);
  }
  for (const sx of [-1, 1]) g.add(kit.mesh(new THREE.SphereGeometry(0.028 * hs, 6, 4), eye, add(head, [sx * 0.05 * hs, 0.02 * hs, 0.135 * hs]), 0.008));
  for (let i = 0; i < 3; i++) {
    g.add(kit.mesh(new THREE.IcosahedronGeometry(r.range(0.03, 0.05) * hs, 0), dark, add(head, [r.range(-0.08, 0.08) * hs, r.range(0.06, 0.12) * hs, r.range(-0.08, 0.05) * hs]), 0.008));
  }

  // Arms with claws.
  const arms: Array<[V3, V3, V3, number]> = [
    [sk.sh, sk.el, sk.ha, BONE.armA],
    [mirror(sk.sh), mirror(sk.el), mirror(sk.ha), BONE.armB],
  ];
  for (const [sh, el, ha, b] of arms) {
    const shAdj: V3 = kind === 'boomer' ? [sh[0] * 1.5, 1.38, 0.15] : sh;
    setBone(b, shAdj);
    L(shAdj, el, 0.052);
    L(el, ha, 0.044);
    const hand = kit.mesh(new THREE.SphereGeometry(0.055 * thick, 6, 4), skin, ha);
    hand.scale.set(1, 0.7, 1.1);
    g.add(hand);
    const dir = vec(ha).sub(vec(el)).normalize();
    for (let k = -1; k <= 1; k++) {
      const claw = kit.mesh(new THREE.ConeGeometry(0.014 * thick, 0.11 * thick, 3), bone, undefined, 0.006);
      claw.position.copy(vec(ha)).addScaledVector(dir, 0.08 * thick).add(new THREE.Vector3(k * 0.03 * thick, -0.01, 0));
      claw.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().add(new THREE.Vector3(0, -0.4, 0)).normalize());
      g.add(claw);
    }
    if (big && b === BONE.armB) {
      // Club in the left fist, swung by the same bone.
      const metal = kit.mat(PAL.metal);
      g.add(kit.limb(ha, add(ha, [-0.1, -0.15, 0.85]), 0.05, kit.mat(PAL.wood)));
      const ch = kit.mesh(new THREE.BoxGeometry(0.22, 0.22, 0.3), metal, add(ha, [-0.11, -0.16, 0.92]));
      ch.rotation.set(0.2, 0.3, 0.1);
      g.add(ch);
      for (let k = 0; k < 3; k++) {
        const nail = kit.mesh(new THREE.ConeGeometry(0.025, 0.12, 3), kit.mat('#e9ecef'), add(ha, [-0.11 + (k - 1) * 0.07, -0.02, 0.92]), 0.006);
        g.add(nail);
      }
    }
  }
  setBone(BONE.body);

  if (kind !== 'boomer') {
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + r.next();
      const rag = kit.mesh(new THREE.PlaneGeometry(0.12 * thick, r.range(0.25, 0.45)), cloth, [Math.sin(a) * 0.17 * thick, 0.78, Math.cos(a) * 0.15 * thick], false);
      rag.rotation.set(r.range(-0.3, 0.3), a, r.range(-0.2, 0.2));
      g.add(rag);
    }
  }

  if (big) {
    const metal = kit.mat(PAL.metal);
    for (const sx of [-1, 1]) {
      const pad = kit.mesh(new THREE.BoxGeometry(0.3, 0.08, 0.34), metal, [sx * 0.34, 1.52, 0.08]);
      pad.rotation.z = sx * 0.35;
      g.add(pad);
    }
    const plate = kit.mesh(new THREE.BoxGeometry(0.46, 0.34, 0.06), metal, [0, 1.25, 0.35]);
    plate.rotation.x = -0.15;
    g.add(plate);
    const rebar = kit.mat('#4a2e22');
    for (let i = 0; i < 5; i++) {
      g.add(kit.stick([r.range(-0.25, 0.25), r.range(1.2, 1.55), -0.18], [r.range(-0.45, 0.45), r.range(1.7, 2.0), r.range(-0.55, -0.35)], 0.016, rebar, 0.008, 0.5));
    }
    if (kind === 'behemoth') {
      for (let i = 0; i < 6; i++) {
        const horn = kit.mesh(new THREE.ConeGeometry(0.05, 0.4, 4), bone, [r.range(-0.3, 0.3), r.range(1.45, 1.75), r.range(-0.3, -0.1)]);
        horn.rotation.set(-0.8, 0, r.range(-0.6, 0.6));
        g.add(horn);
      }
    }
  }

  g.scale.setScalar(SCALE[kind]);
  return bake(g, true);
}

/** Spitter acid glob. */
export function globModel(): Baked {
  const kit = new Kit();
  const g = new THREE.Group();
  g.add(kit.mesh(new THREE.IcosahedronGeometry(0.22, 1), kit.glow(PAL.acid), undefined, 0.04));
  return bake(g);
}

// ------------------------------------------------------------------ guns & arms

export interface GunBuild {
  baked: Baked;
  /** Muzzle in viewmodel (gun holder) space. */
  muzzle: THREE.Vector3;
}

interface GunParts {
  group: THREE.Group;
  muzzle: THREE.Vector3;
  grip: THREE.Vector3;
  fore: THREE.Vector3;
  /** Direction the left glove points (pistol is cupped from below). */
  foreDir: THREE.Vector3;
}

const GUN = { body: '#4a5566', dark: '#2a2f3a', stripe: '#ef476f', tape: '#ffd23f', brass: '#e9c46a' };

function cyl(kit: Kit, m: THREE.Material, r: number, len: number, pos: V3, ink: number | false, segs = 10, r2 = r): THREE.Mesh {
  const c = kit.mesh(new THREE.CylinderGeometry(r, r2, len, segs), m, pos, ink);
  c.rotation.x = Math.PI / 2;
  return c;
}

function gunParts(kit: Kit, id: WeaponId): GunParts {
  const g = new THREE.Group();
  const body = kit.mat(GUN.body);
  const dark = kit.mat(GUN.dark);
  const wood = kit.mat(PAL.wood);
  const tape = kit.mat(GUN.tape);
  const stripe = kit.mat(GUN.stripe);
  const W = 0.016;
  const box = (m: THREE.Material, size: V3, pos: V3, rx = 0, ink: number | false = W) => {
    const b = kit.mesh(new THREE.BoxGeometry(...size), m, pos, ink);
    b.rotation.x = rx;
    g.add(b);
    return b;
  };
  const leftUnder = new THREE.Vector3(0.55, 0.5, -1);
  switch (id) {
    case 'pistol': {
      box(body, [0.07, 0.08, 0.3], [0, 0.03, -0.13]);
      box(dark, [0.072, 0.02, 0.22], [0, 0.075, -0.13], 0, false);
      g.add(cyl(kit, dark, 0.018, 0.06, [0, 0.035, -0.29], W));
      box(wood, [0.06, 0.15, 0.08], [0, -0.07, 0.0], 0.25);
      box(tape, [0.064, 0.04, 0.084], [0, -0.09, 0.01], 0.25, 0.01);
      box(stripe, [0.074, 0.02, 0.12], [0, 0.04, -0.12], 0, false);
      const guard = kit.mesh(new THREE.TorusGeometry(0.035, 0.008, 4, 10, Math.PI), dark, [0, -0.02, -0.06], 0.006);
      guard.rotation.set(0, Math.PI / 2, Math.PI);
      g.add(guard);
      return { group: g, muzzle: new THREE.Vector3(0, 0.035, -0.32), grip: new THREE.Vector3(0, -0.1, 0.02), fore: new THREE.Vector3(-0.03, -0.17, -0.04), foreDir: new THREE.Vector3(0.6, 0.9, -0.6) };
    }
    case 'smg': {
      box(body, [0.08, 0.1, 0.4], [0, 0.02, -0.15]);
      g.add(cyl(kit, dark, 0.038, 0.26, [0, 0.03, -0.46], W, 10));
      for (let i = 0; i < 3; i++) box(tape, [0.02, 0.02, 0.02], [0.04, 0.03, -0.4 - i * 0.06], 0, false);
      g.add(cyl(kit, dark, 0.016, 0.06, [0, 0.03, -0.61], W));
      box(dark, [0.05, 0.2, 0.06], [0, -0.13, -0.12], 0.1);
      box(wood, [0.06, 0.13, 0.07], [0, -0.08, 0.06], 0.3);
      box(stripe, [0.082, 0.025, 0.16], [0, 0.06, -0.12], 0, false);
      box(dark, [0.02, 0.02, 0.24], [0, 0.01, 0.2], 0, 0.008);
      box(dark, [0.06, 0.1, 0.02], [0, -0.02, 0.32], 0, 0.008);
      return { group: g, muzzle: new THREE.Vector3(0, 0.03, -0.64), grip: new THREE.Vector3(0, -0.1, 0.07), fore: new THREE.Vector3(0, -0.02, -0.44), foreDir: leftUnder };
    }
    case 'shotgun': {
      for (const x of [-0.034, 0.034]) g.add(cyl(kit, dark, 0.034, 0.66, [x, 0.04, -0.42], W, 12));
      for (const z of [-0.2, -0.7]) {
        const band = kit.mesh(new THREE.BoxGeometry(0.15, 0.08, 0.03), kit.mat(GUN.brass), [0, 0.04, z], 0.008);
        g.add(band);
      }
      box(wood, [0.1, 0.07, 0.24], [0, -0.01, -0.3]);
      box(body, [0.1, 0.1, 0.18], [0, 0.02, -0.02]);
      box(wood, [0.08, 0.14, 0.28], [0, -0.06, 0.2], 0.25);
      box(tape, [0.084, 0.05, 0.06], [0, -0.05, 0.12], 0.25, 0.008);
      box(stripe, [0.102, 0.025, 0.12], [0, 0.075, -0.02], 0, false);
      return { group: g, muzzle: new THREE.Vector3(0, 0.04, -0.76), grip: new THREE.Vector3(0, -0.08, 0.14), fore: new THREE.Vector3(0, -0.04, -0.3), foreDir: leftUnder };
    }
    case 'rifle': {
      // The salvage rifle from the mockups, scaled up to this viewmodel.
      const s = 1.16;
      const r = new THREE.Group();
      r.scale.setScalar(s);
      const rb = (m: THREE.Material, size: V3, pos: V3, rx = 0, ink: number | false = W / s) => {
        const b = kit.mesh(new THREE.BoxGeometry(...size), m, pos, ink);
        b.rotation.x = rx;
        r.add(b);
      };
      rb(body, [0.075, 0.1, 0.34], [0, 0, -0.02]);
      rb(dark, [0.06, 0.03, 0.3], [0, 0.06, -0.02]);
      r.add(cyl(kit, dark, 0.017, 0.46, [0, 0.015, -0.42], W / s));
      r.add(cyl(kit, body, 0.03, 0.08, [0, 0.015, -0.66], W / s, 8));
      rb(wood, [0.07, 0.07, 0.26], [0, -0.005, -0.3]);
      for (let i = 0; i < 4; i++) rb(dark, [0.072, 0.018, 0.03], [0, 0.005, -0.21 - i * 0.055], 0, false);
      for (const z of [-0.18, -0.4]) r.add(cyl(kit, tape, 0.05, 0.035, [0, 0, z], 0.01, 10));
      rb(dark, [0.05, 0.12, 0.07], [0, -0.1, -0.08], 0.15);
      rb(dark, [0.05, 0.1, 0.07], [0, -0.2, -0.05], 0.4);
      rb(wood, [0.05, 0.13, 0.06], [0, -0.1, 0.1], -0.35);
      rb(wood, [0.06, 0.1, 0.26], [0, -0.02, 0.27], 0.08);
      r.add(cyl(kit, dark, 0.03, 0.2, [0, 0.12, -0.02], W / s, 12));
      for (const z of [-0.07, 0.03]) rb(dark, [0.02, 0.05, 0.02], [0, 0.085, z], 0, false);
      const lens = kit.mesh(new THREE.CircleGeometry(0.026, 12), kit.glow(PAL.yellow), [0, 0.12, -0.121], false);
      lens.rotation.y = Math.PI;
      r.add(lens);
      rb(stripe, [0.078, 0.02, 0.2], [0, 0.03, -0.02], 0, false);
      g.add(r);
      return { group: g, muzzle: new THREE.Vector3(0, 0.015 * s, -0.72 * s), grip: new THREE.Vector3(0, -0.12 * s, 0.11 * s), fore: new THREE.Vector3(0, -0.05 * s, -0.3 * s), foreDir: leftUnder };
    }
    case 'railgun': {
      box(dark, [0.12, 0.13, 0.62], [0, 0.02, -0.22]);
      for (let i = 0; i < 4; i++) g.add(cyl(kit, kit.glow('#5ee7ff'), 0.06, 0.035, [0, 0.02, -0.12 - i * 0.12], 0.008, 12));
      for (const x of [-0.045, 0.045]) box(kit.mat(PAL.metal), [0.03, 0.03, 0.52], [x, 0.07, -0.62]);
      box(kit.mat(PAL.metal), [0.1, 0.02, 0.5], [0, -0.03, -0.62], 0, 0.01);
      for (let i = 0; i < 3; i++) box(i % 2 ? kit.mat('#160d1c') : tape, [0.124, 0.03, 0.05], [0, 0.07, -0.02 + i * 0.05], 0, false);
      box(dark, [0.07, 0.15, 0.1], [0, -0.1, 0.05], 0.25);
      box(body, [0.08, 0.09, 0.2], [0, -0.01, 0.17]);
      return { group: g, muzzle: new THREE.Vector3(0, 0.05, -0.88), grip: new THREE.Vector3(0, -0.11, 0.06), fore: new THREE.Vector3(0, -0.07, -0.36), foreDir: leftUnder };
    }
  }
}

function glove(kit: Kit, at: THREE.Vector3, dir: THREE.Vector3, right: boolean): THREE.Group {
  const g = new THREE.Group();
  const m = kit.mat(PAL.glove);
  g.add(kit.mesh(new THREE.BoxGeometry(0.09, 0.05, 0.1), m, undefined, 0.012));
  for (let i = 0; i < 4; i++) {
    const f = kit.mesh(new THREE.CapsuleGeometry(0.012, 0.045, 2, 6), m, [-0.032 + i * 0.022, -0.03, 0.065], 0.008);
    f.rotation.x = Math.PI / 2 - 0.9;
    g.add(f);
  }
  const s = right ? 1 : -1;
  const thumb = kit.mesh(new THREE.CapsuleGeometry(0.014, 0.04, 2, 6), m, [s * 0.055, 0.015, 0.03], 0.008);
  thumb.rotation.set(0.3, 0, s * 1.1);
  g.add(thumb);
  if (right) {
    // The Scrapper's oversized salvaged gauntlet.
    const cuff = kit.mesh(new THREE.CylinderGeometry(0.075, 0.065, 0.14, 8), kit.mat(PAL.metal), [0, 0, -0.1], 0.014);
    cuff.rotation.x = Math.PI / 2;
    g.add(cuff);
    for (let i = 0; i < 3; i++) g.add(kit.mesh(new THREE.ConeGeometry(0.015, 0.06, 4), kit.mat('#e9ecef'), [0.04 - i * 0.04, 0.07, -0.1], 0.008));
  }
  g.position.copy(at);
  g.lookAt(at.clone().add(dir));
  return g;
}

/** Gun plus the Scrapper's arms (teal sleeves, glove left, gauntlet right), in gun-holder space. */
export function gunWithArms(id: WeaponId): GunBuild {
  const kit = new Kit();
  kit.inkScale = 0.75;
  const root = new THREE.Group();
  const gun = gunParts(kit, id);
  root.add(gun.group);
  const sleeve = kit.mat(PAL.suit);
  const cuffM = kit.mat(PAL.suit2);
  const P = (v: THREE.Vector3): V3 => [v.x, v.y, v.z];
  const { grip, fore } = gun;
  const rWrist = grip.clone().add(new THREE.Vector3(0.02, -0.05, 0.07));
  const lWrist = fore.clone().add(new THREE.Vector3(-0.08, -0.08, 0.07));
  const rElbow = grip.clone().add(new THREE.Vector3(0.22, -0.26, 0.3));
  const lElbow = fore.clone().add(new THREE.Vector3(-0.24, -0.3, 0.3));
  root.add(kit.limb(P(rElbow), P(rWrist), 0.05, sleeve, 0.012));
  root.add(kit.limb(P(lElbow), P(lWrist), 0.048, sleeve, 0.012));
  root.add(kit.limb(P(rElbow.clone().add(new THREE.Vector3(0.12, -0.3, 0.16))), P(rElbow), 0.062, sleeve, 0.012));
  root.add(kit.limb(P(lElbow.clone().add(new THREE.Vector3(-0.12, -0.3, 0.16))), P(lElbow), 0.06, sleeve, 0.012));
  for (const [p, wrist, right] of [[grip, rWrist, true], [fore, lWrist, false]] as Array<[THREE.Vector3, THREE.Vector3, boolean]>) {
    const c = kit.mesh(new THREE.CylinderGeometry(0.054, 0.054, 0.045, 10), cuffM, undefined, 0.01);
    c.position.copy(wrist);
    c.lookAt(p);
    c.rotateX(Math.PI / 2);
    root.add(c);
    const dir = right ? new THREE.Vector3(-0.12, 0.35, -1) : gun.foreDir;
    const gl = glove(kit, p.clone().add(new THREE.Vector3(right ? 0.012 : -0.042, right ? -0.01 : -0.03, 0)), dir, right);
    gl.scale.setScalar(0.9);
    root.add(gl);
  }
  return { baked: bake(root), muzzle: gun.muzzle };
}

// ------------------------------------------------------------------ the Scrapper

/** Full-body hero for the title and game-over screens; feet at y = 0, facing +Z. */
export function heroModel(): Baked {
  const kit = new Kit();
  const g = new THREE.Group();
  const sk = STAND;
  const suit = kit.mat(PAL.suit);
  const pants = kit.mat('#3d405b');
  const gloveM = kit.mat(PAL.glove);
  const boot = kit.mat('#3a2a22');
  const skin = kit.mat(PAL.heroSkin);
  const thick = 1.05;
  const L = (a: V3, b: V3, rad: number, m: THREE.Material) => g.add(kit.limb(a, b, rad * thick, m));
  const hR: V3 = [-0.12, 1.08, 0.3];
  const hL: V3 = [0.16, 1.2, 0.42];
  const elR: V3 = [-0.34, 1.12, 0.06];
  const elL: V3 = [0.32, 1.12, 0.18];
  for (const [hip, kn, ft] of [[sk.hipJ, sk.kn, sk.ft], [mirror(sk.hipJ), [-0.15, 0.52, -0.02], [-0.18, 0.06, -0.1]]] as Array<[V3, V3, V3]>) {
    L(hip, kn, 0.085, pants);
    L(kn, ft, 0.07, pants);
    g.add(kit.mesh(new THREE.BoxGeometry(0.15 * thick, 0.12, 0.28), boot, add(ft, [0, 0, 0.05])));
    g.add(kit.limb(add(kn, [0, -0.05, 0.02]), add(ft, [0, 0.12, 0.02]), 0.08 * thick, boot));
  }
  const torso = kit.limb(sk.hip, sk.chest, 0.17 * thick, suit);
  torso.scale.x = 1.3;
  g.add(torso);
  g.add(kit.mesh(new THREE.CylinderGeometry(0.2 * thick, 0.2 * thick, 0.07, 12), kit.mat('#3a2a1e'), [0, 1.0, 0]));
  L(sk.sh, elL, 0.06, suit);
  L(elL, hL, 0.052, suit);
  L(mirror(sk.sh), elR, 0.06, suit);
  L(elR, hR, 0.052, suit);
  for (const h of [hR, hL]) g.add(kit.mesh(new THREE.SphereGeometry(0.06 * thick, 8, 6), gloveM, h));
  const gun = gunParts(kit, 'rifle').group;
  gun.position.set(0.02, 1.15, 0.34);
  gun.lookAt(new THREE.Vector3(0.55, 1.45, 1.0));
  gun.rotateY(Math.PI);
  g.add(gun);
  L(sk.chest, sk.neck, 0.065, skin);
  const head = kit.mesh(new THREE.SphereGeometry(0.13, 14, 12), skin, sk.head);
  head.scale.set(0.95, 1.08, 1.05);
  g.add(head);
  // Bandana mask, goggles up on the forehead, mohawk, spiked pauldron, vest, scarf, gauntlet.
  g.add(kit.mesh(new THREE.SphereGeometry(0.135, 14, 10, 0, Math.PI * 2, Math.PI * 0.52, Math.PI * 0.3), kit.mat('#e63946'), add(sk.head, [0, 0, 0.01])));
  const band = kit.mesh(new THREE.TorusGeometry(0.13, 0.025, 6, 16), kit.mat('#3d405b'), add(sk.head, [0, 0.07, 0]));
  band.rotation.x = Math.PI / 2;
  g.add(band);
  for (const sx of [-1, 1]) {
    const gog = kit.mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.04, 10), kit.mat(PAL.yellow), add(sk.head, [sx * 0.055, 0.08, 0.12]));
    gog.rotation.x = Math.PI / 2 - 0.4;
    g.add(gog);
  }
  for (let i = 0; i < 5; i++) {
    const spike = kit.mesh(new THREE.ConeGeometry(0.03, 0.12, 5), kit.mat('#2a9d8f'), add(sk.head, [0, 0.13 - Math.abs(i - 2) * 0.015, 0.1 - i * 0.05]));
    spike.rotation.x = -0.3 + i * 0.15;
    g.add(spike);
  }
  const pad = kit.mesh(new THREE.SphereGeometry(0.15, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), kit.mat(PAL.metal), add(sk.sh, [0.04, 0.02, 0]));
  pad.rotation.z = -0.5;
  g.add(pad);
  for (let i = 0; i < 4; i++) {
    const s = kit.mesh(new THREE.ConeGeometry(0.025, 0.12, 5), kit.mat('#f1faee'), add(sk.sh, [0.06 + i * 0.03, 0.12 + (i % 2) * 0.03, -0.06 + i * 0.04]));
    s.rotation.z = -0.6;
    g.add(s);
  }
  const vest = kit.mesh(new THREE.CylinderGeometry(0.23, 0.22, 0.4, 12, 1, true, Math.PI * 0.6, Math.PI * 1.8), kit.mat(PAL.suit2, THREE.DoubleSide), [0, 1.27, 0.03]);
  vest.scale.x = 1.25;
  g.add(vest);
  const scarf = kit.mesh(new THREE.TorusGeometry(0.11, 0.045, 6, 14), kit.mat(PAL.glove), add(sk.neck, [0, -0.02, 0]));
  scarf.rotation.x = Math.PI / 2;
  g.add(scarf);
  const gaunt = kit.mesh(new THREE.CylinderGeometry(0.1, 0.08, 0.26, 10), kit.mat(PAL.metal), add(elR, [0.11, -0.01, 0.12]));
  gaunt.lookAt(vec(hR));
  gaunt.rotateX(Math.PI / 2);
  g.add(gaunt);
  // Backpack with a bedroll.
  g.add(kit.mesh(new THREE.BoxGeometry(0.32, 0.36, 0.16), kit.mat('#8d5a3b'), [0, 1.3, -0.22]));
  const roll = kit.mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.4, 10), kit.mat('#e76f51'), [0, 1.52, -0.24]);
  roll.rotation.z = Math.PI / 2;
  g.add(roll);
  return bake(g);
}

// ------------------------------------------------------------------ pickups

export function gearModel(): Baked {
  const kit = new Kit();
  const g = new THREE.Group();
  const m = kit.glow(PAL.scrap);
  g.add(kit.mesh(new THREE.TorusGeometry(0.11, 0.045, 3, 8), m, undefined, 0.02));
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const tooth = kit.mesh(new THREE.BoxGeometry(0.06, 0.06, 0.07), m, [Math.cos(a) * 0.16, Math.sin(a) * 0.16, 0], 0.016);
    tooth.rotation.z = a;
    g.add(tooth);
  }
  return bake(g);
}

/** Cluster of comic smoke puffs for explosions, unit radius around the origin. */
export function puffModel(): Baked {
  const kit = new Kit();
  const g = new THREE.Group();
  const r = rng(4);
  const cols = ['#9a8aa0', '#b8a9be', '#7d6e84'];
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    const s = r.range(0.32, 0.5);
    g.add(kit.mesh(new THREE.IcosahedronGeometry(s, 0), kit.mat(cols[i % 3]), [Math.cos(a) * 0.55, r.range(-0.15, 0.35), Math.sin(a) * 0.55], 0.04));
  }
  g.add(kit.mesh(new THREE.IcosahedronGeometry(0.55, 0), kit.mat(cols[1]), [0, 0.35, 0], 0.04));
  return bake(g);
}
