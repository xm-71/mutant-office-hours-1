import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { EnemyKind } from './enemyDefs';
import type { WeaponId } from './weapons';

/** Builds low-poly models from primitives, merged into one vertex-coloured geometry each (one draw call). */
class ModelBuilder {
  private parts: THREE.BufferGeometry[] = [];

  add(geo: THREE.BufferGeometry, color: THREE.ColorRepresentation, pos: [number, number, number], rot: [number, number, number] = [0, 0, 0], scale: [number, number, number] = [1, 1, 1]): this {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    g.applyMatrix4(
      new THREE.Matrix4().compose(
        new THREE.Vector3(...pos),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)),
        new THREE.Vector3(...scale),
      ),
    );
    const c = new THREE.Color(color);
    const colors = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < colors.length; i += 3) c.toArray(colors, i);
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    for (const name of Object.keys(g.attributes)) {
      if (name !== 'position' && name !== 'normal' && name !== 'color') g.deleteAttribute(name);
    }
    this.parts.push(g);
    return this;
  }

  box(color: THREE.ColorRepresentation, size: [number, number, number], pos: [number, number, number], rot?: [number, number, number]): this {
    return this.add(new THREE.BoxGeometry(...size), color, pos, rot);
  }

  ball(color: THREE.ColorRepresentation, r: number, pos: [number, number, number], scale?: [number, number, number]): this {
    return this.add(new THREE.IcosahedronGeometry(r, 1), color, pos, [0, 0, 0], scale);
  }

  cyl(color: THREE.ColorRepresentation, r: number, h: number, pos: [number, number, number], rot?: [number, number, number], segs = 8): this {
    return this.add(new THREE.CylinderGeometry(r, r, h, segs), color, pos, rot);
  }

  build(): THREE.BufferGeometry {
    const g = mergeGeometries(this.parts, false);
    if (!g) throw new Error('model merge failed');
    g.computeBoundingSphere();
    return g;
  }
}

const EYE = '#ffd25a';

/** Enemy models: feet at y = 0, facing +Z, height roughly matching ENEMIES[kind].height. */
export function enemyGeometry(kind: EnemyKind): THREE.BufferGeometry {
  const m = new ModelBuilder();
  switch (kind) {
    case 'ghoul': {
      const skin = '#8a9374';
      const rag = '#4b3f33';
      m.box(rag, [0.18, 0.8, 0.2], [-0.14, 0.4, 0]).box(rag, [0.18, 0.8, 0.2], [0.14, 0.4, 0]);
      m.box(rag, [0.5, 0.6, 0.3], [0, 1.1, 0.05], [0.35, 0, 0]);
      m.box(skin, [0.3, 0.3, 0.3], [0, 1.5, 0.22], [0.3, 0, 0]);
      m.box(EYE, [0.06, 0.05, 0.02], [-0.07, 1.53, 0.38]).box(EYE, [0.06, 0.05, 0.02], [0.07, 1.53, 0.38]);
      m.box(skin, [0.12, 0.7, 0.12], [-0.33, 1.05, 0.25], [-1.1, 0, 0.1]).box(skin, [0.12, 0.7, 0.12], [0.33, 1.05, 0.25], [-1.0, 0, -0.1]);
      break;
    }
    case 'spitter': {
      const skin = '#6f7d4f';
      m.box('#3e3a2c', [0.16, 0.6, 0.16], [-0.16, 0.3, 0]).box('#3e3a2c', [0.16, 0.6, 0.16], [0.16, 0.3, 0]);
      m.ball(skin, 0.42, [0, 0.95, 0], [1, 1.1, 0.9]);
      m.ball('#9fd23a', 0.16, [0.25, 1.05, 0.28]).ball('#9fd23a', 0.13, [-0.22, 0.85, 0.3]).ball('#9fd23a', 0.1, [0.05, 1.25, 0.32]);
      m.box(skin, [0.26, 0.24, 0.3], [0, 1.42, 0.12]);
      m.cyl('#b8e04a', 0.08, 0.2, [0, 1.38, 0.32], [Math.PI / 2, 0, 0]);
      m.box(EYE, [0.05, 0.05, 0.02], [-0.07, 1.48, 0.28]).box(EYE, [0.05, 0.05, 0.02], [0.07, 1.48, 0.28]);
      break;
    }
    case 'boomer': {
      m.box('#4a3426', [0.18, 0.45, 0.18], [-0.2, 0.22, 0]).box('#4a3426', [0.18, 0.45, 0.18], [0.2, 0.22, 0]);
      m.ball('#b4532b', 0.55, [0, 0.9, 0]);
      for (const [x, y, z] of [[0.35, 1.1, 0.3], [-0.4, 0.8, 0.25], [0.1, 0.6, 0.48], [-0.15, 1.3, 0.3], [0.45, 0.7, -0.2]] as const) {
        m.ball('#ffb02e', 0.12, [x, y, z]);
      }
      m.box('#b4532b', [0.25, 0.22, 0.25], [0, 1.48, 0.05]);
      m.box(EYE, [0.05, 0.04, 0.02], [-0.06, 1.5, 0.18]).box(EYE, [0.05, 0.04, 0.02], [0.06, 1.5, 0.18]);
      break;
    }
    case 'brute':
    case 'behemoth': {
      const boss = kind === 'behemoth';
      const s = boss ? 1.68 : 1;
      const skin = boss ? '#5a3b36' : '#6e5244';
      const metal = boss ? '#3d3f44' : '#6b6e72';
      m.box(skin, [0.34 * s, 1.0 * s, 0.34 * s], [-0.25 * s, 0.5 * s, 0]).box(skin, [0.34 * s, 1.0 * s, 0.34 * s], [0.25 * s, 0.5 * s, 0]);
      m.box(skin, [1.1 * s, 0.9 * s, 0.6 * s], [0, 1.45 * s, 0.05 * s], [0.15, 0, 0]);
      m.box(metal, [1.2 * s, 0.25 * s, 0.7 * s], [0, 1.85 * s, 0.05 * s]);
      m.box(skin, [0.32 * s, 0.3 * s, 0.32 * s], [0, 2.1 * s, 0.22 * s]);
      m.box(EYE, [0.06 * s, 0.05 * s, 0.02 * s], [-0.08 * s, 2.13 * s, 0.39 * s]).box(EYE, [0.06 * s, 0.05 * s, 0.02 * s], [0.08 * s, 2.13 * s, 0.39 * s]);
      m.box(skin, [0.3 * s, 1.0 * s, 0.3 * s], [-0.72 * s, 1.35 * s, 0.15 * s], [-0.5, 0, 0.15]).box(skin, [0.3 * s, 1.0 * s, 0.3 * s], [0.72 * s, 1.35 * s, 0.15 * s], [-0.5, 0, -0.15]);
      m.box(metal, [0.42 * s, 0.42 * s, 0.42 * s], [-0.8 * s, 0.85 * s, 0.45 * s]).box(metal, [0.42 * s, 0.42 * s, 0.42 * s], [0.8 * s, 0.85 * s, 0.45 * s]);
      if (boss) {
        for (let i = 0; i < 5; i++) {
          m.cyl('#8a6a4a', 0.05 * s, 0.7 * s, [(-0.45 + i * 0.22) * s, 2.1 * s, -0.2 * s], [-0.5, 0, (i - 2) * 0.2], 5);
        }
      }
      break;
    }
  }
  return m.build();
}

export interface GunModel {
  geometry: THREE.BufferGeometry;
  /** Muzzle position in viewmodel space. */
  muzzle: THREE.Vector3;
}

/** First-person gun models, held at the origin pointing down -Z. */
export function gunModel(id: WeaponId): GunModel {
  const m = new ModelBuilder();
  const dark = '#2d2b28';
  const steel = '#5d6063';
  const rust = '#8a4a2b';
  const wood = '#6b4a2e';
  switch (id) {
    case 'pistol':
      m.box(steel, [0.07, 0.08, 0.32], [0, 0.02, -0.12]).box(dark, [0.06, 0.16, 0.08], [0, -0.08, 0.0], [0.25, 0, 0]).box(rust, [0.072, 0.03, 0.2], [0, 0.07, -0.12]);
      return { geometry: m.build(), muzzle: new THREE.Vector3(0, 0.03, -0.3) };
    case 'smg':
      m.box(dark, [0.08, 0.1, 0.42], [0, 0.02, -0.16]).cyl(steel, 0.025, 0.25, [0, 0.03, -0.48], [Math.PI / 2, 0, 0]).box(steel, [0.05, 0.2, 0.06], [0, -0.12, -0.1]).box(dark, [0.06, 0.13, 0.07], [0, -0.08, 0.06], [0.3, 0, 0]).box(rust, [0.06, 0.04, 0.18], [0, 0.08, -0.05]);
      return { geometry: m.build(), muzzle: new THREE.Vector3(0, 0.03, -0.62) };
    case 'shotgun':
      m.cyl(steel, 0.035, 0.7, [-0.03, 0.04, -0.4], [Math.PI / 2, 0, 0]).cyl(steel, 0.035, 0.7, [0.03, 0.04, -0.4], [Math.PI / 2, 0, 0]).box(wood, [0.1, 0.1, 0.3], [0, -0.01, -0.02]).box(wood, [0.08, 0.14, 0.25], [0, -0.06, 0.2], [0.25, 0, 0]);
      return { geometry: m.build(), muzzle: new THREE.Vector3(0, 0.04, -0.76) };
    case 'rifle':
      m.box(dark, [0.08, 0.11, 0.6], [0, 0.02, -0.2]).cyl(steel, 0.022, 0.35, [0, 0.03, -0.65], [Math.PI / 2, 0, 0]).box(steel, [0.05, 0.22, 0.08], [0, -0.13, -0.15], [0.2, 0, 0]).box(wood, [0.07, 0.12, 0.25], [0, -0.03, 0.2]).box(rust, [0.04, 0.06, 0.2], [0, 0.11, -0.15]);
      return { geometry: m.build(), muzzle: new THREE.Vector3(0, 0.03, -0.84) };
    case 'railgun':
      m.box(dark, [0.12, 0.13, 0.7], [0, 0.02, -0.25]);
      for (let i = 0; i < 4; i++) m.cyl('#3fa7c9', 0.055, 0.04, [0, 0.02, -0.15 - i * 0.12], [Math.PI / 2, 0, 0], 10);
      m.box(steel, [0.03, 0.03, 0.5], [-0.045, 0.06, -0.62]).box(steel, [0.03, 0.03, 0.5], [0.045, 0.06, -0.62]).box(dark, [0.07, 0.15, 0.1], [0, -0.1, 0.05], [0.25, 0, 0]);
      return { geometry: m.build(), muzzle: new THREE.Vector3(0, 0.05, -0.88) };
  }
}
