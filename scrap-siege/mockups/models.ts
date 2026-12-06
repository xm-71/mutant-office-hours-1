import * as THREE from 'three';
import { blotches, canvasTex, cracks, Kit, rng, shade, vec, type V3 } from './kit';

export type MutantKind = 'ghoul' | 'spitter' | 'boomer' | 'brute' | 'behemoth';

const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mirror = (a: V3): V3 => [-a[0], a[1], a[2]];

// ------------------------------------------------------------------ textures

export function skinTex(kit: Kit, base: string): THREE.Texture | undefined {
  if (kit.toon) return undefined;
  const r = rng(base.length * 97 + base.charCodeAt(1));
  return canvasTex(256, (g, s) => {
    g.fillStyle = base;
    g.fillRect(0, 0, s, s);
    blotches(g, s, shade(base, -0.35), 60, 4, 22, 0.35, r.next);
    blotches(g, s, shade(base, 0.25), 40, 2, 10, 0.3, r.next);
    blotches(g, s, '#5a1a14', 18, 2, 8, 0.4, r.next);
    cracks(g, s, shade(base, -0.5), 18, 1.2, r.next);
  }, 2);
}

export function rustTex(kit: Kit, base: string, rust: string, seed = 1): THREE.Texture | undefined {
  if (kit.toon) return undefined;
  const r = rng(seed);
  return canvasTex(512, (g, s) => {
    g.fillStyle = base;
    g.fillRect(0, 0, s, s);
    blotches(g, s, rust, 90, 6, 60, 0.5, r.next);
    blotches(g, s, shade(rust, -0.4), 60, 4, 30, 0.45, r.next);
    g.globalAlpha = 0.35;
    for (let i = 0; i < 70; i++) {
      g.fillStyle = shade(rust, -0.3);
      const x = r.next() * s, y = r.next() * s * 0.6;
      g.fillRect(x, y, 1 + r.next() * 3, 40 + r.next() * 200);
    }
    g.globalAlpha = 1;
    blotches(g, s, shade(base, 0.25), 50, 1, 4, 0.5, r.next);
  });
}

function corrugatedBump(): THREE.CanvasTexture {
  return canvasTex(256, (g, s) => {
    for (let x = 0; x < s; x++) {
      const v = 128 + Math.sin((x / s) * Math.PI * 2 * 16) * 120;
      g.fillStyle = `rgb(${v},${v},${v})`;
      g.fillRect(x, 0, 1, s);
    }
  }, 1, false);
}

// ------------------------------------------------------------------ mutants

interface Skeleton {
  hip: V3; chest: V3; neck: V3; head: V3; sh: V3; el: V3; ha: V3; elR: V3; haR: V3; hipJ: V3; kn: V3; knR: V3; ft: V3; ftR: V3;
}

const RUN: Skeleton = {
  hip: [0, 0.95, 0], chest: [0, 1.33, 0.14], neck: [0, 1.5, 0.3], head: [0, 1.6, 0.38],
  sh: [0.23, 1.41, 0.18], el: [0.38, 1.18, 0.44], ha: [0.3, 1.14, 0.74], elR: [-0.36, 1.26, 0.36], haR: [-0.34, 1.34, 0.66],
  hipJ: [0.11, 0.93, 0], kn: [0.14, 0.53, 0.26], knR: [-0.14, 0.58, -0.12], ft: [0.14, 0.07, 0.2], ftR: [-0.15, 0.2, -0.42],
};

const STAND: Skeleton = {
  hip: [0, 0.98, 0], chest: [0, 1.36, 0.08], neck: [0, 1.53, 0.16], head: [0, 1.64, 0.2],
  sh: [0.24, 1.43, 0.08], el: [0.36, 1.16, 0.16], ha: [0.36, 0.92, 0.26], elR: [-0.36, 1.16, 0.12], haR: [-0.4, 0.92, 0.2],
  hipJ: [0.12, 0.95, 0], kn: [0.16, 0.52, 0.1], knR: [-0.15, 0.52, -0.02], ft: [0.2, 0.06, 0.12], ftR: [-0.18, 0.06, -0.1],
};

export function mutant(kit: Kit, kind: MutantKind, seed = 1): THREE.Group {
  const T = kit.theme;
  const r = rng(seed * 31 + kind.length);
  const big = kind === 'brute' || kind === 'behemoth';
  const sk = kind === 'brute' || kind === 'behemoth' ? STAND : RUN;
  const thick = big ? 1.9 : kind === 'boomer' ? 1.3 : 1;
  const skinCol = T.p.skin[kind];
  const skin = kit.mat(skinCol, { rough: 0.7, map: skinTex(kit, skinCol) });
  const dark = kit.mat(shade(skinCol, -0.35), { rough: 0.8 });
  const cloth = kit.mat(T.p.cloth, { rough: 0.95, side: THREE.DoubleSide });
  const bone = kit.mat(kit.toon ? '#fff8e0' : '#d8ccb0', { rough: 0.5 });
  const eye = kit.glow(T.p.eye, kit.toon ? 1 : 4);
  const g = new THREE.Group();

  const L = (a: V3, b: V3, rad: number, m = skin) => g.add(kit.limb(a, b, rad * thick, m));

  // Legs.
  for (const [hip, kn, ft] of [[sk.hipJ, sk.kn, sk.ft], [mirror(sk.hipJ), sk.knR, sk.ftR]] as [V3, V3, V3][]) {
    L(hip, kn, 0.075);
    L(kn, ft, 0.058);
    const foot = kit.mesh(new THREE.BoxGeometry(0.13 * thick, 0.07, 0.26 * thick), dark, add(ft, [0, -0.02, 0.07]));
    g.add(foot);
  }

  // Torso.
  if (kind === 'boomer') {
    const belly = kit.mesh(new THREE.SphereGeometry(0.46, 24, 18), skin, [0, 1.12, 0.12]);
    belly.scale.set(1.05, 1, 0.95);
    g.add(belly);
    const glowM = kit.glow(T.p.boomerGlow, kit.toon ? 1.2 : T.id === 'toxic' ? 1.8 : 2.6);
    for (let i = 0; i < 26; i++) {
      const a = r.range(-1.4, 1.4), b = r.range(-0.9, 1.0);
      const p = new THREE.Vector3(Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b)).multiplyScalar(0.45);
      const pus = kit.mesh(new THREE.SphereGeometry(r.range(0.04, 0.09), 10, 8), glowM, [p.x * 1.05, 1.12 + p.y, 0.12 + p.z * 0.95], { outline: 0.012 });
      g.add(pus);
    }
    if (!kit.toon) {
      const l = new THREE.PointLight(T.p.boomerGlow, 6, 4, 2);
      l.position.set(0, 1.15, 0.7);
      g.add(l);
    }
    g.add(kit.sprite(T.p.boomerGlow, 1.4, [0, 1.12, 0.2], kit.toon ? 0 : T.id === 'toxic' ? 0.12 : 0.3));
  } else {
    const torso = kit.limb(sk.hip, sk.chest, 0.16 * thick, skin);
    torso.scale.x = 1.25;
    g.add(torso);
    // Ribs on the chest, spine nubs on the back.
    for (let i = 0; i < 4; i++) {
      const y = 1.17 + i * 0.07;
      const rib = kit.mesh(new THREE.TorusGeometry(0.15 * thick, 0.012 * thick, 6, 16, Math.PI * 0.9), dark, [0, y * (big ? 1 : 1), 0.06 + i * 0.03], { outline: false });
      rib.rotation.set(Math.PI / 2 - 0.35, 0, Math.PI * 0.05 + Math.PI);
      rib.rotation.z = Math.PI + 0.15;
      rib.scale.x = 1.15;
      g.add(rib);
    }
    for (let i = 0; i < 5; i++) {
      const t = i / 4;
      const p = vec(sk.hip).lerp(vec(sk.chest), t);
      g.add(kit.mesh(new THREE.SphereGeometry(0.035 * thick, 8, 6), bone, [p.x, p.y, p.z - 0.15 * thick], { outline: 0.01 }));
    }
    // Torn shirt.
    const shirt = kit.mesh(new THREE.CylinderGeometry(0.2 * thick, 0.19 * thick, 0.32, 10, 1, true, 0.3, Math.PI * 1.4), cloth, add(sk.hip, [0, 0.12, 0.03]), { outline: 0.01 });
    shirt.rotation.x = 0.28;
    shirt.scale.x = 1.2;
    g.add(shirt);
  }

  // Neck & head.
  let neck = sk.neck;
  let head = sk.head;
  if (kind === 'spitter') {
    neck = add(sk.neck, [0, 0.08, 0.06]);
    head = add(sk.head, [0, 0.14, 0.12]);
    const sac = kit.mesh(new THREE.SphereGeometry(0.13, 16, 12), kit.glow(T.p.acid, kit.toon ? 1 : 2.2), add(neck, [0, -0.06, 0.07]));
    sac.scale.set(1, 1.15, 1);
    g.add(sac);
    g.add(kit.sprite(T.p.acid, 0.9, add(neck, [0, -0.04, 0.12]), kit.toon ? 0 : 0.5));
  }
  if (kind === 'boomer') {
    neck = [0, 1.5, 0.2];
    head = [0, 1.62, 0.25];
  }
  L(kind === 'boomer' ? [0, 1.4, 0.15] : sk.chest, neck, 0.06);
  const headM = kit.mesh(new THREE.SphereGeometry(0.13 * Math.sqrt(thick), 18, 14), skin, head);
  headM.scale.set(0.95, 1.05, 1.2);
  g.add(headM);
  const hs = Math.sqrt(thick);
  const jaw = kit.mesh(new THREE.BoxGeometry(0.15 * hs, 0.05 * hs, 0.14 * hs), dark, add(head, [0, -0.11 * hs, 0.08 * hs]));
  jaw.rotation.x = kind === 'spitter' ? 0.7 : 0.35;
  g.add(jaw);
  const mouth = kit.mesh(new THREE.SphereGeometry(0.06 * hs, 10, 8), kit.mat('#1a0606', { rough: 1 }), add(head, [0, -0.07 * hs, 0.13 * hs]), { outline: false });
  mouth.scale.set(1.2, 0.6, 0.5);
  g.add(mouth);
  for (let i = 0; i < 6; i++) {
    const tooth = kit.mesh(new THREE.ConeGeometry(0.009 * hs, 0.04 * hs, 5), bone, add(head, [(-0.05 + i * 0.02) * hs, -0.06 * hs, 0.15 * hs]), { outline: false });
    tooth.rotation.x = Math.PI;
    g.add(tooth);
  }
  for (const sx of [-1, 1]) {
    g.add(kit.mesh(new THREE.SphereGeometry(0.024 * hs, 10, 8), eye, add(head, [sx * 0.05 * hs, 0.02 * hs, 0.135 * hs]), { outline: 0.006 }));
    if (!kit.toon) g.add(kit.sprite(T.p.eye, 0.12 * hs, add(head, [sx * 0.05 * hs, 0.02 * hs, 0.16 * hs]), 0.8));
  }
  // Hair tufts / growths.
  for (let i = 0; i < 4; i++) {
    const nub = kit.mesh(new THREE.SphereGeometry(r.range(0.025, 0.05) * hs, 8, 6), dark, add(head, [r.range(-0.08, 0.08) * hs, r.range(0.06, 0.12) * hs, r.range(-0.08, 0.05) * hs]), { outline: 0.008 });
    g.add(nub);
  }

  // Arms with claws.
  const arms: [V3, V3, V3][] = [[sk.sh, sk.el, sk.ha], [mirror(sk.sh), sk.elR, sk.haR]];
  for (const [sh, el, ha] of arms) {
    const shAdj: V3 = kind === 'boomer' ? [sh[0] * 1.5, 1.38, 0.15] : sh;
    L(shAdj, el, 0.052);
    L(el, ha, 0.044);
    const hand = kit.mesh(new THREE.SphereGeometry(0.055 * thick, 10, 8), skin, ha);
    hand.scale.set(1, 0.7, 1.1);
    g.add(hand);
    const dir = vec(ha).sub(vec(el)).normalize();
    for (let k = -1; k <= 1; k++) {
      const claw = kit.mesh(new THREE.ConeGeometry(0.012 * thick, 0.11 * thick, 6), bone, undefined, { outline: 0.006 });
      claw.position.copy(vec(ha)).addScaledVector(dir, 0.08 * thick).add(new THREE.Vector3(k * 0.03 * thick, -0.01, 0));
      claw.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().add(new THREE.Vector3(0, -0.4, 0)).normalize());
      g.add(claw);
    }
  }

  // Rags hanging from the waist.
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + r.next();
    const rag = kit.mesh(new THREE.PlaneGeometry(0.12 * thick, r.range(0.25, 0.45)), cloth, [Math.sin(a) * 0.17 * thick, 0.78, Math.cos(a) * 0.15 * thick], { outline: false });
    rag.rotation.set(r.range(-0.3, 0.3), a, r.range(-0.2, 0.2));
    if (kind !== 'boomer') g.add(rag);
  }

  if (big) {
    // Scrap armour, rebar spikes, a club.
    const metal = kit.mat(T.p.metal, { rough: 0.45, metal: 0.7, map: rustTex(kit, T.p.metal, T.p.rust, 7) });
    for (const sx of [-1, 1]) {
      const pad = kit.mesh(new THREE.BoxGeometry(0.3, 0.08, 0.34), metal, [sx * 0.34, 1.52, 0.08]);
      pad.rotation.z = sx * 0.35;
      g.add(pad);
      for (let k = 0; k < 2; k++) {
        const bolt = kit.mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.03, 6), kit.mat('#2a2a2a', { metal: 0.8, rough: 0.4 }), [sx * (0.3 + k * 0.08), 1.57 + k * 0.02, 0.08], { outline: false });
        g.add(bolt);
      }
    }
    const plate = kit.mesh(new THREE.BoxGeometry(0.46, 0.34, 0.06), metal, [0, 1.25, 0.35]);
    plate.rotation.x = -0.15;
    g.add(plate);
    for (let i = 0; i < 6; i++) {
      const sp = kit.limb([r.range(-0.25, 0.25), r.range(1.2, 1.55), -0.18], [r.range(-0.45, 0.45), r.range(1.7, 2.0), r.range(-0.55, -0.35)], 0.014, kit.mat('#4a2e22', { metal: 0.6, rough: 0.5 }), 0.008);
      g.add(sp);
    }
    const club = kit.limb(sk.haR, add(sk.haR, [-0.1, -0.15, 0.85]), 0.05, kit.mat(T.p.wood, { rough: 0.9 }));
    g.add(club);
    const head = kit.mesh(new THREE.BoxGeometry(0.22, 0.22, 0.3), metal, add(sk.haR, [-0.11, -0.16, 0.92]));
    head.rotation.set(0.2, 0.3, 0.1);
    g.add(head);
    if (kind === 'behemoth') {
      for (let i = 0; i < 6; i++) {
        const horn = kit.mesh(new THREE.ConeGeometry(0.05, 0.4, 6), bone, [r.range(-0.3, 0.3), r.range(1.45, 1.75), r.range(-0.3, -0.1)]);
        horn.rotation.set(-0.8, 0, r.range(-0.6, 0.6));
        g.add(horn);
      }
    }
  }

  const scale = kind === 'brute' ? 1.45 : kind === 'behemoth' ? 2.5 : kind === 'boomer' ? 1.05 : 1;
  g.scale.setScalar(scale);
  return g;
}

// ------------------------------------------------------------------ guns & player

/** Salvage rifle, pointing down -Z. Returns the muzzle point in local space. */
export function rifle(kit: Kit): { group: THREE.Group; muzzle: THREE.Vector3; grip: THREE.Vector3; fore: THREE.Vector3 } {
  const T = kit.theme;
  const g = new THREE.Group();
  const metal = kit.mat(kit.toon ? '#4a5566' : '#3e3d3b', { rough: 0.4, metal: 0.8, map: rustTex(kit, '#3e3d3b', T.p.rust, 11) });
  const dark = kit.mat(kit.toon ? '#2a2f3a' : '#1f1e1d', { rough: 0.5, metal: 0.6 });
  const wood = kit.mat(T.p.wood, { rough: 0.8 });
  const tape = kit.mat(kit.toon ? T.player.accent : '#6c6a5e', { rough: 1 });
  const W = 0.02;
  g.add(kit.mesh(new THREE.BoxGeometry(0.075, 0.1, 0.34), metal, [0, 0, -0.02], { outline: W }));
  g.add(kit.mesh(new THREE.BoxGeometry(0.06, 0.03, 0.3), dark, [0, 0.06, -0.02], { outline: W }));
  const barrel = kit.mesh(new THREE.CylinderGeometry(0.017, 0.017, 0.46, 10), dark, [0, 0.015, -0.42], { outline: W });
  barrel.rotation.x = Math.PI / 2;
  g.add(barrel);
  const brake = kit.mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.08, 8), metal, [0, 0.015, -0.66], { outline: W });
  brake.rotation.x = Math.PI / 2;
  g.add(brake);
  // Handguard with cooling holes.
  g.add(kit.mesh(new THREE.BoxGeometry(0.07, 0.07, 0.26), wood, [0, -0.005, -0.3], { outline: W }));
  for (let i = 0; i < 4; i++) g.add(kit.mesh(new THREE.BoxGeometry(0.072, 0.018, 0.03), dark, [0, 0.005, -0.21 - i * 0.055], { outline: false }));
  // Tape wraps.
  for (const z of [-0.18, -0.4]) {
    const t = kit.mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.035, 10), tape, [0, 0.0, z], { outline: 0.012 });
    t.rotation.x = Math.PI / 2;
    t.scale.set(1, 1, 0.9);
    g.add(t);
  }
  // Magazine (curved: two tilted boxes).
  const m1 = kit.mesh(new THREE.BoxGeometry(0.05, 0.12, 0.07), dark, [0, -0.1, -0.08], { outline: W });
  m1.rotation.x = 0.15;
  const m2 = kit.mesh(new THREE.BoxGeometry(0.05, 0.1, 0.07), dark, [0, -0.2, -0.05], { outline: W });
  m2.rotation.x = 0.4;
  g.add(m1, m2);
  // Grip & stock.
  const grip = kit.mesh(new THREE.BoxGeometry(0.05, 0.13, 0.06), wood, [0, -0.1, 0.1], { outline: W });
  grip.rotation.x = -0.35;
  g.add(grip);
  const stock = kit.mesh(new THREE.BoxGeometry(0.06, 0.1, 0.26), wood, [0, -0.02, 0.27], { outline: W });
  stock.rotation.x = 0.08;
  g.add(stock);
  // Scope with lens glint.
  const scope = kit.mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.2, 12), dark, [0, 0.12, -0.02], { outline: W });
  scope.rotation.x = Math.PI / 2;
  g.add(scope);
  for (const z of [-0.07, 0.03]) g.add(kit.mesh(new THREE.BoxGeometry(0.02, 0.05, 0.02), dark, [0, 0.085, z], { outline: false }));
  const lens = kit.mesh(new THREE.CircleGeometry(0.026, 16), kit.glow(T.player.glow, kit.toon ? 1 : 1.5), [0, 0.12, -0.121], { outline: false });
  lens.rotation.y = Math.PI;
  g.add(lens);
  // Theme flourish.
  if (T.id === 'toxic') {
    const cell = kit.mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.12, 12), kit.glow(T.p.acid, 3), [0.05, -0.01, -0.06]);
    cell.rotation.x = Math.PI / 2;
    g.add(cell);
    g.add(kit.sprite(T.p.acid, 0.22, [0.06, -0.01, -0.06], 0.5));
  } else if (T.id === 'dusk') {
    // Copper wire coil.
    const coil = kit.mesh(new THREE.TorusGeometry(0.045, 0.006, 6, 20), kit.mat('#b06a3a', { metal: 0.9, rough: 0.35 }), [0, 0, -0.12], { outline: false });
    g.add(coil);
  } else {
    const stripe = kit.mesh(new THREE.BoxGeometry(0.078, 0.02, 0.2), kit.mat('#ef476f'), [0, 0.03, -0.02], { outline: false });
    g.add(stripe);
  }
  return { group: g, muzzle: new THREE.Vector3(0, 0.015, -0.72), grip: new THREE.Vector3(0, -0.12, 0.11), fore: new THREE.Vector3(0, -0.05, -0.3) };
}

function glove(kit: Kit, at: THREE.Vector3, dir: THREE.Vector3, side: number): THREE.Group {
  const T = kit.theme;
  const g = new THREE.Group();
  const m = kit.mat(T.player.glove, { rough: 0.75 });
  const palm = kit.mesh(new THREE.BoxGeometry(0.09, 0.05, 0.1), m, undefined, { outline: 0.012 });
  g.add(palm);
  for (let i = 0; i < 4; i++) {
    const f = kit.mesh(new THREE.CapsuleGeometry(0.012, 0.045, 3, 6), m, [-0.032 + i * 0.022, 0.0, 0.065], { outline: 0.008 });
    f.rotation.x = Math.PI / 2 - 0.9;
    f.position.y = -0.03;
    g.add(f);
  }
  const thumb = kit.mesh(new THREE.CapsuleGeometry(0.014, 0.04, 3, 6), m, [side * 0.055, 0.015, 0.03], { outline: 0.008 });
  thumb.rotation.set(0.3, 0, side * 1.1);
  g.add(thumb);
  if (kit.theme.id === 'comic' && side > 0) {
    // Oversized salvaged gauntlet on the right hand.
    const cuff = kit.mesh(new THREE.CylinderGeometry(0.075, 0.065, 0.14, 8), kit.mat('#7d8a99', { metal: 0.6 }), [0, 0, -0.1], { outline: 0.014 });
    cuff.rotation.x = Math.PI / 2;
    g.add(cuff);
    for (let i = 0; i < 3; i++) {
      const spike = kit.mesh(new THREE.ConeGeometry(0.015, 0.06, 5), kit.mat('#e9ecef'), [0.04 - i * 0.04, 0.07, -0.1], { outline: 0.008 });
      g.add(spike);
    }
  }
  g.position.copy(at);
  g.lookAt(at.clone().add(dir));
  return g;
}

/** First-person arms holding the rifle, in camera space (lower right of the screen). */
export function viewmodel(kit: Kit): { group: THREE.Group; muzzle: THREE.Object3D } {
  const T = kit.theme;
  const root = new THREE.Group();
  const gun = rifle(kit);
  gun.group.scale.setScalar(0.72);
  gun.group.position.set(0.24, -0.19, -0.6);
  gun.group.rotation.set(0.03, 0.035, -0.04);
  root.add(gun.group);
  gun.group.updateMatrix();
  const grip = gun.grip.clone().applyMatrix4(gun.group.matrix);
  const fore = gun.fore.clone().applyMatrix4(gun.group.matrix);
  const sleeve = kit.mat(T.player.suit, { rough: 0.9, map: T.id === 'dusk' ? skinTex(kit, T.player.suit) : undefined });
  const cuff = kit.mat(T.player.suit2, { rough: 0.9 });
  const fat = T.id === 'toxic' ? 1.25 : 1;
  const P = (v: THREE.Vector3): V3 => [v.x, v.y, v.z];
  const rWrist = grip.clone().add(new THREE.Vector3(0.02, -0.04, 0.05));
  const lWrist = fore.clone().add(new THREE.Vector3(-0.07, -0.07, 0.06));
  const rElbow = grip.clone().add(new THREE.Vector3(0.2, -0.22, 0.24));
  const lElbow = fore.clone().add(new THREE.Vector3(-0.2, -0.26, 0.26));
  root.add(kit.limb(P(rElbow), P(rWrist), 0.042 * fat, sleeve));
  root.add(kit.limb(P(lElbow), P(lWrist), 0.04 * fat, sleeve));
  root.add(kit.limb(P(rElbow.clone().add(new THREE.Vector3(0.1, -0.25, 0.12))), P(rElbow), 0.052 * fat, sleeve));
  root.add(kit.limb(P(lElbow.clone().add(new THREE.Vector3(-0.1, -0.25, 0.14))), P(lElbow), 0.05 * fat, sleeve));
  for (const [p, wrist, s] of [[grip, rWrist, 1], [fore, lWrist, -1]] as [THREE.Vector3, THREE.Vector3, number][]) {
    const c = kit.mesh(new THREE.CylinderGeometry(0.047 * fat, 0.047 * fat, 0.04, 10), cuff, undefined, { outline: 0.008 });
    c.position.copy(wrist);
    c.lookAt(p);
    c.rotateX(Math.PI / 2);
    root.add(c);
    const gl = glove(kit, p.clone().add(new THREE.Vector3(s > 0 ? 0.012 : -0.042, s > 0 ? -0.01 : -0.03, 0)), s > 0 ? new THREE.Vector3(-0.12, 0.35, -1) : new THREE.Vector3(0.55, 0.5, -1), s);
    gl.scale.setScalar(0.8);
    root.add(gl);
  }
  if (T.id === 'toxic') {
    // Wrist Geiger counter with a glowing readout.
    const at = lWrist.clone().add(new THREE.Vector3(0, 0.03, 0.05));
    const box = kit.mesh(new THREE.BoxGeometry(0.06, 0.03, 0.05), kit.mat('#2a2a2a', { rough: 0.5 }), P(at));
    box.rotation.set(0.5, 0.3, 0);
    root.add(box);
    const scr = kit.mesh(new THREE.PlaneGeometry(0.045, 0.02), kit.glow(T.player.glow, 2.5), P(at.clone().add(new THREE.Vector3(0, 0.017, 0.004))), { outline: false });
    scr.rotation.set(-1.0, 0.3, 0);
    root.add(scr);
  }
  const muzzle = new THREE.Object3D();
  muzzle.position.copy(gun.muzzle);
  gun.group.add(muzzle);
  return { group: root, muzzle };
}

/** Full-body main character for the character sheet. */
export function hero(kit: Kit): THREE.Group {
  const T = kit.theme;
  const g = new THREE.Group();
  const sk = STAND;
  const suit = kit.mat(T.player.suit, { rough: 0.85, map: T.id === 'dusk' ? skinTex(kit, T.player.suit) : undefined });
  const suit2 = kit.mat(T.player.suit2, { rough: 0.8 });
  const gloveM = kit.mat(T.player.glove, { rough: 0.7 });
  const boot = kit.mat(T.id === 'comic' ? '#3a2a22' : '#241c16', { rough: 0.7 });
  const thick = T.id === 'toxic' ? 1.35 : 1.05;
  const L = (a: V3, b: V3, rad: number, m: THREE.Material) => g.add(kit.limb(a, b, rad * thick, m));
  // Arms hold the rifle diagonally across the body.
  const hR: V3 = [-0.12, 1.08, 0.3];
  const hL: V3 = [0.16, 1.2, 0.42];
  const elR: V3 = [-0.34, 1.12, 0.06];
  const elL: V3 = [0.32, 1.12, 0.18];
  for (const [hip, kn, ft] of [[sk.hipJ, sk.kn, sk.ft], [mirror(sk.hipJ), sk.knR, sk.ftR]] as [V3, V3, V3][]) {
    L(hip, kn, 0.085, T.id === 'comic' ? kit.mat('#3d405b', { rough: 0.9 }) : suit);
    L(kn, ft, 0.07, T.id === 'comic' ? kit.mat('#3d405b', { rough: 0.9 }) : suit);
    g.add(kit.mesh(new THREE.BoxGeometry(0.15 * thick, 0.12, 0.28), boot, add(ft, [0, 0.0, 0.05])));
    const shin = kit.limb(add(kn, [0, -0.05, 0.02]), add(ft, [0, 0.12, 0.02]), 0.08 * thick, boot);
    g.add(shin);
  }
  const torso = kit.limb(sk.hip, sk.chest, 0.17 * thick, suit);
  torso.scale.x = 1.3;
  g.add(torso);
  g.add(kit.mesh(new THREE.CylinderGeometry(0.2 * thick, 0.2 * thick, 0.07, 14), kit.mat('#3a2a1e', { rough: 0.6 }), [0, 1.0, 0.0]));
  L(sk.sh, elL, 0.06, suit);
  L(elL, hL, 0.052, suit);
  L(mirror(sk.sh), elR, 0.06, suit);
  L(elR, hR, 0.052, suit);
  for (const h of [hR, hL]) g.add(kit.mesh(new THREE.SphereGeometry(0.06 * thick, 10, 8), gloveM, h));
  const gun = rifle(kit).group;
  gun.position.set(0.02, 1.15, 0.34);
  gun.lookAt(new THREE.Vector3(0.55, 1.45, 1.0));
  gun.rotateY(Math.PI);
  gun.scale.setScalar(1.15);
  g.add(gun);
  L(sk.chest, sk.neck, 0.065, kit.mat(T.player.skin, { rough: 0.7 }));
  const head = kit.mesh(new THREE.SphereGeometry(0.13, 20, 16), kit.mat(T.player.skin, { rough: 0.7 }), sk.head);
  head.scale.set(0.95, 1.08, 1.05);
  g.add(head);

  if (T.id === 'dusk') {
    // Long duster coat, hood, gas mask, goggles, scarf, backpack.
    const coat = kit.mesh(new THREE.CylinderGeometry(0.25, 0.42, 0.95, 16, 1, true, Math.PI * 0.62, Math.PI * 1.76), kit.mat(T.player.suit, { rough: 0.9, side: THREE.DoubleSide, map: skinTex(kit, T.player.suit) }), [0, 0.95, -0.02]);
    g.add(coat);
    const hood = kit.mesh(new THREE.SphereGeometry(0.17, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.62), suit2, add(sk.head, [0, 0.02, -0.03]));
    hood.rotation.x = -0.3;
    g.add(hood);
    const mask = kit.mesh(new THREE.SphereGeometry(0.1, 16, 12), kit.mat('#2a2622', { rough: 0.5 }), add(sk.head, [0, -0.04, 0.09]));
    mask.scale.set(1.05, 0.9, 0.8);
    g.add(mask);
    for (const sx of [-1, 1]) {
      const f = kit.mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.08, 12), kit.mat('#5a5048', { metal: 0.5, rough: 0.5 }), add(sk.head, [sx * 0.07, -0.08, 0.15]));
      f.rotation.set(1.2, 0, sx * -0.5);
      g.add(f);
      const gog = kit.mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.04, 14), kit.glow(T.player.glow, 1.6), add(sk.head, [sx * 0.05, 0.03, 0.14]));
      gog.rotation.x = Math.PI / 2;
      g.add(gog);
    }
    const scarf = kit.mesh(new THREE.TorusGeometry(0.12, 0.05, 8, 18), kit.mat('#8a3a2a', { rough: 1 }), add(sk.neck, [0, -0.02, 0]));
    scarf.rotation.x = Math.PI / 2 - 0.2;
    g.add(scarf);
    g.add(kit.mesh(new THREE.BoxGeometry(0.36, 0.42, 0.18), kit.mat('#4a4030', { rough: 0.9 }), [0, 1.3, -0.24]));
    const roll = kit.mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.44, 12), kit.mat('#6a5a3a', { rough: 1 }), [0, 1.56, -0.26]);
    roll.rotation.z = Math.PI / 2;
    g.add(roll);
  } else if (T.id === 'toxic') {
    const helmet = kit.mesh(new THREE.SphereGeometry(0.2, 22, 16), kit.mat(T.player.suit, { rough: 0.5 }), add(sk.head, [0, 0.01, -0.01]));
    g.add(helmet);
    const visor = kit.mesh(new THREE.SphereGeometry(0.17, 22, 16, -0.9, 1.8, 0.9, 0.9), kit.glow(T.player.glow, 1.3), add(sk.head, [0, 0.01, 0.05]));
    g.add(visor);
    for (const sx of [-1, 1]) {
      const tank = kit.mesh(new THREE.CapsuleGeometry(0.08, 0.38, 6, 12), kit.mat('#8a9096', { metal: 0.7, rough: 0.35 }), [sx * 0.1, 1.32, -0.25]);
      g.add(tank);
    }
    const hose = kit.mesh(new THREE.TorusGeometry(0.16, 0.022, 8, 20, Math.PI), kit.mat('#1a1a1a', { rough: 0.6 }), [0, 1.48, -0.06]);
    hose.rotation.y = Math.PI / 2;
    g.add(hose);
    const badge = kit.mesh(new THREE.CircleGeometry(0.05, 16), kit.glow(T.p.acid, 3), [0.12, 1.36, 0.2], { outline: false });
    g.add(badge);
    g.add(kit.mesh(new THREE.BoxGeometry(0.12, 0.08, 0.06), kit.mat('#2a2a2a'), [-0.24, 1.0, 0.1]));
  } else {
    // Comic raider: bandana, goggles on forehead, mohawk, spiked pauldron, scarf.
    const bandana = kit.mesh(new THREE.SphereGeometry(0.135, 16, 12, 0, Math.PI * 2, Math.PI * 0.52, Math.PI * 0.3), kit.mat('#e63946'), add(sk.head, [0, 0.0, 0.01]));
    g.add(bandana);
    const band = kit.mesh(new THREE.TorusGeometry(0.13, 0.025, 8, 20), kit.mat('#3d405b'), add(sk.head, [0, 0.07, 0]));
    band.rotation.x = Math.PI / 2;
    g.add(band);
    for (const sx of [-1, 1]) {
      const gog = kit.mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.04, 12), kit.mat('#ffd23f'), add(sk.head, [sx * 0.055, 0.08, 0.12]));
      gog.rotation.x = Math.PI / 2 - 0.4;
      g.add(gog);
    }
    for (let i = 0; i < 5; i++) {
      const spike = kit.mesh(new THREE.ConeGeometry(0.03, 0.12, 5), kit.mat('#2a9d8f'), add(sk.head, [0, 0.13 - Math.abs(i - 2) * 0.015, 0.1 - i * 0.05]));
      spike.rotation.x = -0.3 + i * 0.15;
      g.add(spike);
    }
    const pad = kit.mesh(new THREE.SphereGeometry(0.15, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), kit.mat('#7d8a99', { metal: 0.5 }), add(sk.sh, [0.04, 0.02, 0]));
    pad.rotation.z = -0.5;
    g.add(pad);
    for (let i = 0; i < 4; i++) {
      const s = kit.mesh(new THREE.ConeGeometry(0.025, 0.12, 5), kit.mat('#f1faee'), add(sk.sh, [0.06 + i * 0.03, 0.12 + (i % 2) * 0.03, -0.06 + i * 0.04]));
      s.rotation.z = -0.6;
      g.add(s);
    }
    const vest = kit.mesh(new THREE.CylinderGeometry(0.23, 0.22, 0.4, 12, 1, true, Math.PI * 0.6, Math.PI * 1.8), kit.mat(T.player.suit2, { side: THREE.DoubleSide }), [0, 1.27, 0.03]);
    vest.scale.x = 1.25;
    g.add(vest);
    const scarf = kit.mesh(new THREE.TorusGeometry(0.11, 0.045, 8, 16), kit.mat('#e76f51'), add(sk.neck, [0, -0.02, 0]));
    scarf.rotation.x = Math.PI / 2;
    g.add(scarf);
    const gaunt = kit.mesh(new THREE.CylinderGeometry(0.1, 0.08, 0.26, 10), kit.mat('#7d8a99', { metal: 0.5 }), add(elR, [0.11, -0.01, 0.12]));
    gaunt.lookAt(vec(hR));
    gaunt.rotateX(Math.PI / 2);
    g.add(gaunt);
  }
  return g;
}

// ------------------------------------------------------------------ props

export function container(kit: Kit, color: string, seed: number): THREE.Group {
  const g = new THREE.Group();
  const T = kit.theme;
  const bump = kit.toon ? undefined : corrugatedBump();
  if (bump) bump.repeat.set(2, 1);
  const m = kit.mat(color, { rough: 0.6, metal: 0.5, map: rustTex(kit, color, T.p.rust, seed), bump, bumpScale: 3 });
  g.add(kit.mesh(new THREE.BoxGeometry(2.45, 2.6, 6.1), m, [0, 1.3, 0], { outline: 0.04 }));
  const frame = kit.mat(shade(color, -0.4), { rough: 0.5, metal: 0.6 });
  for (const z of [-3.05, 3.05]) for (const x of [-1.2, 1.2]) g.add(kit.mesh(new THREE.BoxGeometry(0.12, 2.62, 0.12), frame, [x, 1.3, z], { outline: 0.02 }));
  if (kit.toon) for (let i = -9; i <= 9; i++) g.add(kit.mesh(new THREE.BoxGeometry(2.5, 2.4, 0.04), m, [0, 1.3, i * 0.3], { outline: false }));
  for (const x of [-0.5, 0.5]) g.add(kit.mesh(new THREE.CylinderGeometry(0.03, 0.03, 2.4, 6), frame, [x, 1.3, 3.08], { outline: 0.01 }));
  return g;
}

export function car(kit: Kit): THREE.Group {
  const T = kit.theme;
  const g = new THREE.Group();
  const paint = kit.mat(T.p.car, { rough: 0.55, metal: 0.4, map: rustTex(kit, T.p.car, T.p.rust, 21) });
  const dark = kit.mat('#1c1a18', { rough: 0.9 });
  const glass = kit.mat(kit.toon ? '#8ecae6' : '#1a2228', { rough: 0.1, metal: 0.9 });
  g.add(kit.mesh(new THREE.BoxGeometry(1.9, 0.62, 4.3), paint, [0, 0.62, 0], { outline: 0.035 }));
  const cabin = kit.mesh(new THREE.BoxGeometry(1.7, 0.58, 2.0), paint, [0, 1.2, -0.3], { outline: 0.03 });
  g.add(cabin);
  for (const [z, ry] of [[0.72, 0], [-1.32, 0]] as [number, number][]) {
    const w = kit.mesh(new THREE.PlaneGeometry(1.5, 0.48), glass, [0, 1.2, z], { outline: false });
    w.rotation.y = ry;
    g.add(w);
  }
  for (const x of [-0.86, 0.86]) {
    const side = kit.mesh(new THREE.PlaneGeometry(1.8, 0.44), glass, [x, 1.2, -0.3], { outline: false });
    side.rotation.y = Math.PI / 2;
    g.add(side);
  }
  for (const [x, z, missing] of [[-0.9, 1.35, false], [0.9, 1.35, false], [-0.9, -1.4, false], [0.9, -1.4, true]] as [number, number, boolean][]) {
    if (missing) continue;
    const w = kit.mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.26, 16), dark, [x, 0.36, z], { outline: 0.02 });
    w.rotation.z = Math.PI / 2;
    g.add(w);
  }
  const door = kit.mesh(new THREE.BoxGeometry(0.06, 0.55, 1.1), paint, [1.25, 0.78, 0.25], { outline: 0.02 });
  door.rotation.y = 0.6;
  g.add(door);
  g.add(kit.mesh(new THREE.BoxGeometry(1.95, 0.18, 0.2), kit.mat('#6c6c6c', { metal: 0.9, rough: 0.3 }), [0, 0.45, 2.2]));
  g.rotation.z = 0.06;
  return g;
}

export function barrel(kit: Kit, glow = false): THREE.Group {
  const T = kit.theme;
  const g = new THREE.Group();
  const label = kit.toon ? undefined : canvasTex(256, (c, s) => {
    c.fillStyle = T.p.barrel;
    c.fillRect(0, 0, s, s);
    blotches(c, s, T.p.rust, 40, 4, 30, 0.6);
    c.fillStyle = '#e8c020';
    c.fillRect(0, s * 0.4, s, s * 0.2);
    c.fillStyle = '#1a1a1a';
    for (let i = 0; i < 10; i++) {
      c.beginPath();
      c.moveTo(i * 30, s * 0.4);
      c.lineTo(i * 30 + 14, s * 0.4);
      c.lineTo(i * 30 + 30, s * 0.6);
      c.lineTo(i * 30 + 16, s * 0.6);
      c.fill();
    }
  });
  const m = kit.mat(T.p.barrel, { rough: 0.55, metal: 0.5, map: label });
  g.add(kit.mesh(new THREE.CylinderGeometry(0.42, 0.42, 1.05, 18), m, [0, 0.525, 0], { outline: 0.025 }));
  for (const y of [0.3, 0.75]) g.add(kit.mesh(new THREE.TorusGeometry(0.425, 0.022, 6, 20), kit.mat(shade(T.p.barrel, -0.35), { metal: 0.6 }), [0, y, 0], { outline: false }).rotateX(Math.PI / 2));
  if (kit.toon) g.add(kit.mesh(new THREE.CylinderGeometry(0.43, 0.43, 0.2, 18), kit.mat('#ffd23f'), [0, 0.525, 0], { outline: false }));
  if (glow) {
    g.add(kit.mesh(new THREE.CircleGeometry(0.38, 18), kit.glow(T.p.acid, 3), [0, 1.06, 0], { outline: false }).rotateX(-Math.PI / 2));
    g.add(kit.sprite(T.p.acid, 1.4, [0, 1.15, 0], 0.5));
  }
  return g;
}

export function sandbags(kit: Kit, n: number): THREE.Group {
  const g = new THREE.Group();
  const m = kit.mat(kit.theme.p.sandbag, { rough: 1, map: skinTex(kit, kit.theme.p.sandbag) });
  for (let row = 0; row < 3; row++) {
    for (let i = 0; i < n - row; i++) {
      const b = kit.mesh(new THREE.SphereGeometry(0.5, 14, 10), m, [(i - (n - row - 1) / 2) * 0.82, 0.16 + row * 0.27, 0], { outline: 0.03 });
      b.scale.set(0.85, 0.42, 0.52);
      b.rotation.y = (i % 2) * 0.1;
      g.add(b);
    }
  }
  return g;
}

export function tires(kit: Kit): THREE.Group {
  const g = new THREE.Group();
  const m = kit.mat('#1e1c1a', { rough: 0.95 });
  for (let i = 0; i < 4; i++) {
    const t = kit.mesh(new THREE.TorusGeometry(0.42, 0.16, 10, 20), m, [i * 0.04, 0.16 + i * 0.3, (i % 2) * 0.05], { outline: 0.02 });
    t.rotation.x = Math.PI / 2;
    g.add(t);
  }
  return g;
}

export function shack(kit: Kit, neonText: string | null): THREE.Group {
  const T = kit.theme;
  const g = new THREE.Group();
  const bump = kit.toon ? undefined : corrugatedBump();
  if (bump) bump.repeat.set(4, 1);
  const m = kit.mat(T.p.rust, { rough: 0.7, metal: 0.4, map: rustTex(kit, T.p.metal, T.p.rust, 33), bump, bumpScale: 2 });
  g.add(kit.mesh(new THREE.BoxGeometry(6, 3, 0.1), m, [0, 1.5, -2], { outline: 0.03 }));
  g.add(kit.mesh(new THREE.BoxGeometry(0.1, 3, 4), m, [-3, 1.5, 0], { outline: 0.03 }));
  g.add(kit.mesh(new THREE.BoxGeometry(0.1, 2.6, 4), m, [3, 1.3, 0], { outline: 0.03 }));
  g.add(kit.mesh(new THREE.BoxGeometry(2.2, 3, 0.1), m, [-1.9, 1.5, 2], { outline: 0.03 }));
  g.add(kit.mesh(new THREE.BoxGeometry(2.0, 2.6, 0.1), m, [2.0, 1.3, 2], { outline: 0.03 }));
  const roof = kit.mesh(new THREE.BoxGeometry(6.6, 0.08, 4.8), m, [0, 3.05, 0], { outline: 0.03 });
  roof.rotation.x = 0.1;
  roof.rotation.z = 0.06;
  g.add(roof);
  if (neonText) {
    const tex = canvasTex(512, (c) => {
      c.clearRect(0, 0, 512, 512);
      c.font = 'bold 150px sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.strokeStyle = '#fff';
      c.lineWidth = 10;
      c.strokeText(neonText, 256, 256);
    });
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(4, 4), new THREE.MeshBasicMaterial({ map: tex, transparent: true, color: new THREE.Color(T.p.neon!).multiplyScalar(4), depthWrite: false }));
    sign.position.set(0, 3.6, 2.15);
    g.add(sign);
    const l = new THREE.PointLight(T.p.neon!, 25, 14, 2);
    l.position.set(0, 3.4, 3);
    g.add(l);
  }
  return g;
}

export function fence(kit: Kit, len: number): THREE.Group {
  const g = new THREE.Group();
  const post = kit.mat('#5a5a5a', { metal: 0.7, rough: 0.4 });
  const tex = canvasTex(128, (c, s) => {
    c.clearRect(0, 0, s, s);
    c.strokeStyle = kit.toon ? '#1a1020' : '#9a9a9a';
    c.lineWidth = kit.toon ? 4 : 2;
    c.beginPath();
    c.moveTo(0, 0); c.lineTo(s, s);
    c.moveTo(s, 0); c.lineTo(0, s);
    c.stroke();
  }, 1);
  tex.repeat.set(len * 3, 6);
  const wire = new THREE.Mesh(new THREE.PlaneGeometry(len, 2.2), new THREE.MeshStandardMaterial({ map: tex, transparent: true, alphaTest: 0.3, side: THREE.DoubleSide, metalness: 0.6, roughness: 0.4 }));
  wire.position.set(0, 1.2, 0);
  wire.userData.outline = false;
  g.add(wire);
  for (let x = -len / 2; x <= len / 2 + 0.01; x += 2.5) g.add(kit.mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.4, 6), post, [x, 1.2, 0], { outline: 0.012 }));
  return g;
}

export function rubble(kit: Kit, seed: number, n: number, spread: number): THREE.Group {
  const r = rng(seed);
  const g = new THREE.Group();
  const m = kit.mat(kit.theme.p.concrete, { rough: 0.95, flat: true, map: rustTex(kit, kit.theme.p.concrete, shade(kit.theme.p.concrete, -0.3), seed) });
  const rebar = kit.mat('#5a3a2a', { metal: 0.6, rough: 0.5 });
  for (let i = 0; i < n; i++) {
    const s = r.range(0.15, 0.7);
    const rock = kit.mesh(new THREE.DodecahedronGeometry(s, 0), m, [r.range(-spread, spread), s * 0.4, r.range(-spread, spread)], { outline: 0.02 });
    rock.scale.set(1, r.range(0.5, 0.9), r.range(0.7, 1.3));
    rock.rotation.set(r.next(), r.next() * 3, r.next());
    g.add(rock);
    if (s > 0.45) g.add(kit.limb([rock.position.x, s * 0.5, rock.position.z], [rock.position.x + r.range(-0.4, 0.4), s * 0.5 + r.range(0.4, 0.9), rock.position.z + r.range(-0.3, 0.3)], 0.015, rebar, 0.008));
  }
  return g;
}

export function deadTree(kit: Kit): THREE.Group {
  const g = new THREE.Group();
  const m = kit.mat(kit.toon ? '#5a3a2a' : '#2e241c', { rough: 1 });
  const r = rng(5);
  const branch = (from: V3, dir: THREE.Vector3, len: number, rad: number, depth: number) => {
    const to: V3 = [from[0] + dir.x * len, from[1] + dir.y * len, from[2] + dir.z * len];
    g.add(kit.limb(from, to, rad, m, 0.015));
    if (depth <= 0) return;
    for (let i = 0; i < 2; i++) {
      const d = dir.clone().add(new THREE.Vector3(r.range(-0.8, 0.8), r.range(-0.1, 0.5), r.range(-0.8, 0.8))).normalize();
      branch(to, d, len * 0.65, rad * 0.62, depth - 1);
    }
  };
  branch([0, 0, 0], new THREE.Vector3(0.1, 1, 0).normalize(), 3, 0.16, 3);
  return g;
}

export function scrapGear(kit: Kit): THREE.Group {
  const g = new THREE.Group();
  const m = kit.toon ? kit.mat(kit.theme.p.scrap, { emissive: '#7a5a00', ei: 0.4 }) : kit.glow(kit.theme.p.scrap, 1.8);
  g.add(kit.mesh(new THREE.TorusGeometry(0.11, 0.04, 6, 14), m, undefined, { outline: 0.01 }));
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const tooth = kit.mesh(new THREE.BoxGeometry(0.05, 0.06, 0.06), m, [Math.cos(a) * 0.16, Math.sin(a) * 0.16, 0], { outline: 0.008 });
    tooth.rotation.z = a;
    g.add(tooth);
  }
  if (!kit.toon) g.add(kit.sprite(kit.theme.p.scrap, 0.9, [0, 0, 0], 0.4));
  return g;
}

/** Distant ruined city ring. */
export function skyline(kit: Kit): THREE.Group {
  const T = kit.theme;
  const g = new THREE.Group();
  const r = rng(99);
  const windows = kit.toon ? undefined : canvasTex(256, (c, s) => {
    c.fillStyle = T.p.concrete;
    c.fillRect(0, 0, s, s);
    blotches(c, s, shade(T.p.concrete, -0.4), 30, 10, 40, 0.4, r.next);
    for (let y = 8; y < s; y += 32) for (let x = 8; x < s; x += 26) {
      const lit = T.id === 'toxic' && r.next() < 0.06;
      c.fillStyle = lit ? '#9aff7a' : r.next() < 0.2 ? shade(T.p.concrete, -0.2) : '#0d0b0a';
      c.fillRect(x, y, 14, 18);
    }
  }, 1);
  const bm = kit.mat(shade(T.p.concrete, -0.15), { rough: 1, map: windows, emissive: T.id === 'toxic' ? '#ffffff' : '#000000', ei: 0 });
  if (windows && T.id === 'toxic') (bm as THREE.MeshStandardMaterial).emissiveMap = windows;
  if (T.id === 'toxic') (bm as THREE.MeshStandardMaterial).emissiveIntensity = 0.25;
  for (let i = 0; i < 46; i++) {
    const a = (i / 46) * Math.PI * 2 + r.range(-0.05, 0.05);
    const d = r.range(75, 130);
    const w = r.range(6, 16), h = r.range(8, 38), dd = r.range(6, 12);
    const b = kit.mesh(new THREE.BoxGeometry(w, h, dd), bm, [Math.sin(a) * d, h / 2 - 1, -Math.cos(a) * d], { outline: 0.25 });
    b.rotation.y = -a + r.range(-0.3, 0.3);
    b.rotation.z = r.next() < 0.2 ? r.range(-0.12, 0.12) : 0;
    b.castShadow = false;
    g.add(b);
    // Broken top.
    const chunk = kit.mesh(new THREE.BoxGeometry(w * 0.5, r.range(2, 6), dd * 0.7), bm, [b.position.x + r.range(-2, 2), h - 1 + 1.5, b.position.z], { outline: 0.2 });
    chunk.rotation.set(r.range(-0.3, 0.3), r.next(), r.range(-0.4, 0.4));
    chunk.castShadow = false;
    g.add(chunk);
  }
  // Collapsed overpass ahead.
  const conc = kit.mat(shade(T.p.concrete, -0.1), { rough: 1, map: windows ? rustTex(kit, T.p.concrete, shade(T.p.concrete, -0.35), 4) : undefined });
  const deck = kit.mesh(new THREE.BoxGeometry(46, 1.4, 9), conc, [-10, 9, -62], { outline: 0.15 });
  deck.rotation.z = 0.04;
  g.add(deck);
  const broken = kit.mesh(new THREE.BoxGeometry(22, 1.4, 9), conc, [21, 4.8, -62], { outline: 0.15 });
  broken.rotation.z = -0.38;
  g.add(broken);
  for (const x of [-28, -12, 4]) g.add(kit.mesh(new THREE.BoxGeometry(2, 9, 2.4), conc, [x, 4.2, -62], { outline: 0.1 }));
  // Power pylons.
  const steel = kit.mat(kit.toon ? '#3d405b' : '#2a2826', { metal: 0.6, rough: 0.6 });
  for (const [x, z] of [[-40, -48], [38, -55], [-60, 10]] as [number, number][]) {
    for (const [dx, dz] of [[-1.5, -1.5], [1.5, -1.5], [-1.5, 1.5], [1.5, 1.5]]) g.add(kit.limb([x + dx, 0, z + dz], [x + dx * 0.25, 22, z + dz * 0.25], 0.12, steel, 0.06));
    g.add(kit.mesh(new THREE.BoxGeometry(10, 0.3, 0.3), steel, [x, 18, z], { outline: 0.06 }));
    g.add(kit.mesh(new THREE.BoxGeometry(7, 0.3, 0.3), steel, [x, 21, z], { outline: 0.06 }));
  }
  // Water tower.
  const tank = kit.mesh(new THREE.CylinderGeometry(4, 4, 5, 18), kit.mat(T.p.rust, { metal: 0.5, rough: 0.6, map: rustTex(kit, T.p.metal, T.p.rust, 8) }), [30, 16, -40], { outline: 0.1 });
  g.add(tank);
  g.add(kit.mesh(new THREE.ConeGeometry(4.3, 2, 18), kit.mat(T.p.rust), [30, 19.5, -40], { outline: 0.1 }));
  for (const [dx, dz] of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) g.add(kit.limb([30 + dx, 0, -40 + dz], [30 + dx * 0.7, 13.5, -40 + dz * 0.7], 0.25, steel, 0.06));
  return g;
}
