import * as THREE from 'three';
import { ARENA_HALF, WALL_HEIGHT, type Arena, type PieceKind } from './arena';
import type { Box } from './geometry';
import { Rng } from './rng';

export const SKY = new THREE.Color('#c9a77c');
export const BARREL_RADIUS = 0.42;
export const BARREL_HEIGHT = 1.05;

export interface Barrel {
  x: number;
  z: number;
  hp: number;
  alive: boolean;
  box: Box;
}

export interface Quality {
  touch: boolean;
  pixelRatioCap: number;
  shadowMapSize: number;
  maxAlive: number;
  particleBudget: number;
  antialias: boolean;
}

const PIECE_COLORS: Record<PieceKind, string[]> = {
  container: ['#7c3b2a', '#2f5560', '#7a6a2e', '#4d5a3a'],
  car: ['#6b7f7a', '#9c5a3c', '#7c6f4f', '#5a4c45'],
  wall: ['#8e8a80', '#7f7a70', '#958c7d'],
  crates: ['#7a5a3a', '#6a5038'],
  sandbags: ['#9b8a65', '#8a7a58'],
};

/** Ground texture drawn at runtime: dirt noise, oil stains and cracks. */
function groundTexture(): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  g.fillStyle = '#8b7354';
  g.fillRect(0, 0, size, size);
  const rng = new Rng(99);
  for (let i = 0; i < 2600; i++) {
    const v = rng.range(-28, 28);
    g.fillStyle = `rgb(${139 + v},${115 + v},${84 + v})`;
    g.fillRect(rng.range(0, size), rng.range(0, size), rng.range(1, 4), rng.range(1, 4));
  }
  for (let i = 0; i < 6; i++) {
    g.fillStyle = 'rgba(40,30,22,0.18)';
    g.beginPath();
    g.ellipse(rng.range(0, size), rng.range(0, size), rng.range(8, 24), rng.range(5, 14), rng.range(0, 3), 0, Math.PI * 2);
    g.fill();
  }
  g.strokeStyle = 'rgba(50,38,26,0.45)';
  g.lineWidth = 1;
  for (let i = 0; i < 10; i++) {
    g.beginPath();
    let x = rng.range(0, size);
    let y = rng.range(0, size);
    g.moveTo(x, y);
    for (let s = 0; s < 6; s++) {
      x += rng.range(-14, 14);
      y += rng.range(-14, 14);
      g.lineTo(x, y);
    }
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(14, 14);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function instanced(geo: THREE.BufferGeometry, mat: THREE.Material, count: number, shadows = true): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, count));
  mesh.count = count;
  mesh.castShadow = shadows;
  mesh.receiveShadow = shadows;
  return mesh;
}

export class World {
  readonly scene = new THREE.Scene();
  readonly obstacles: Box[];
  readonly barrels: Barrel[];
  private barrelMesh: THREE.InstancedMesh;
  private matrix = new THREE.Matrix4();

  constructor(readonly arena: Arena, quality: Quality) {
    const scene = this.scene;
    scene.background = SKY.clone();
    scene.fog = new THREE.Fog(SKY, 35, 95);

    scene.add(new THREE.HemisphereLight('#ffe8c8', '#4a3b2c', 1.5));
    const sun = new THREE.DirectionalLight('#ffd9a0', 2.4);
    sun.position.set(22, 40, 14);
    sun.castShadow = true;
    sun.shadow.mapSize.set(quality.shadowMapSize, quality.shadowMapSize);
    Object.assign(sun.shadow.camera, { left: -36, right: 36, top: 36, bottom: -36, near: 5, far: 100 });
    sun.shadow.bias = -0.0008;
    sun.shadow.normalBias = 0.04;
    scene.add(sun);

    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(160, 160),
      new THREE.MeshStandardMaterial({ map: groundTexture(), roughness: 1 }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);

    this.obstacles = arena.pieces.map((p) => p.box);
    this.buildPieces();
    this.buildWalls();
    this.buildSkyline();

    this.barrels = arena.barrels.map((b) => ({
      x: b.x,
      z: b.z,
      hp: 15,
      alive: true,
      box: { minX: b.x - BARREL_RADIUS, maxX: b.x + BARREL_RADIUS, minY: 0, maxY: BARREL_HEIGHT, minZ: b.z - BARREL_RADIUS, maxZ: b.z + BARREL_RADIUS },
    }));
    const barrelGeo = new THREE.CylinderGeometry(BARREL_RADIUS, BARREL_RADIUS, BARREL_HEIGHT, 12);
    barrelGeo.translate(0, BARREL_HEIGHT / 2, 0);
    this.barrelMesh = instanced(barrelGeo, new THREE.MeshStandardMaterial({ color: '#c23b22', roughness: 0.6, metalness: 0.3, emissive: '#3a0800' }), this.barrels.length);
    this.barrels.forEach((b, i) => {
      this.matrix.makeTranslation(b.x, 0, b.z);
      this.barrelMesh.setMatrixAt(i, this.matrix);
    });
    scene.add(this.barrelMesh);
  }

  private buildPieces(): void {
    const pieces = this.arena.pieces;
    const unit = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    const mesh = instanced(unit, new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0.15 }), pieces.length);
    const cabins = pieces.filter((p) => p.kind === 'car');
    const cabinMesh = instanced(unit, new THREE.MeshStandardMaterial({ color: '#3b3a38', roughness: 0.7 }), cabins.length);
    const color = new THREE.Color();
    const m = this.matrix;
    pieces.forEach((p, i) => {
      const b = p.box;
      const h = p.kind === 'car' ? b.maxY * 0.6 : b.maxY;
      m.compose(
        new THREE.Vector3((b.minX + b.maxX) / 2, 0, (b.minZ + b.maxZ) / 2),
        new THREE.Quaternion(),
        new THREE.Vector3(b.maxX - b.minX, h, b.maxZ - b.minZ),
      );
      mesh.setMatrixAt(i, m);
      const palette = PIECE_COLORS[p.kind];
      color.set(palette[Math.floor(p.tint * palette.length)]).offsetHSL(0, 0, (p.tint - 0.5) * 0.06);
      mesh.setColorAt(i, color);
    });
    cabins.forEach((p, i) => {
      const b = p.box;
      const w = b.maxX - b.minX;
      const d = b.maxZ - b.minZ;
      m.compose(
        new THREE.Vector3((b.minX + b.maxX) / 2, b.maxY * 0.6, (b.minZ + b.maxZ) / 2),
        new THREE.Quaternion(),
        new THREE.Vector3(p.rotated ? w * 0.85 : w * 0.5, b.maxY * 0.4, p.rotated ? d * 0.5 : d * 0.85),
      );
      cabinMesh.setMatrixAt(i, m);
    });
    this.scene.add(mesh, cabinMesh);
  }

  private buildWalls(): void {
    const half = ARENA_HALF;
    const panel = 4;
    const transforms: THREE.Matrix4[] = [];
    const colors: THREE.Color[] = [];
    const rng = new Rng(7);
    const addPanel = (x: number, z: number, alongX: boolean, len: number) => {
      transforms.push(new THREE.Matrix4().compose(
        new THREE.Vector3(x, 0, z),
        new THREE.Quaternion(),
        new THREE.Vector3(alongX ? len : 0.4, WALL_HEIGHT * rng.range(0.85, 1.1), alongX ? 0.4 : len),
      ));
      colors.push(new THREE.Color(rng.pick(['#6d6459', '#7a5d47', '#5d5850', '#84694f'])));
    };
    for (let s = -half; s < half - 0.01; s += panel) {
      const mid = s + panel / 2;
      if (Math.abs(mid) < 1) continue; // 4 m gate gap in the middle of each side
      addPanel(mid, -half, true, panel);
      addPanel(mid, half, true, panel);
      addPanel(-half, mid, false, panel);
      addPanel(half, mid, false, panel);
    }
    const unit = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    const walls = instanced(unit, new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0.2 }), transforms.length);
    transforms.forEach((t, i) => {
      walls.setMatrixAt(i, t);
      walls.setColorAt(i, colors[i]);
    });
    this.scene.add(walls);

    // Dark tunnels behind each gate plus a warning light, so spawns read clearly.
    const tunnelMat = new THREE.MeshStandardMaterial({ color: '#1c1714', roughness: 1 });
    const lampMat = new THREE.MeshBasicMaterial({ color: '#ff4a2a', fog: false });
    for (const g of this.arena.gates) {
      const alongX = Math.abs(g.z) > Math.abs(g.x);
      const tunnel = new THREE.Mesh(new THREE.BoxGeometry(alongX ? 6 : 4, 4.6, alongX ? 4 : 6), tunnelMat);
      tunnel.position.set(Math.sign(g.x) * (half + 2.1), 2.3, Math.sign(g.z) * (half + 2.1));
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.25, 8, 6), lampMat);
      lamp.position.set(Math.sign(g.x) * (half + 0.1), 4.9, Math.sign(g.z) * (half + 0.1));
      this.scene.add(tunnel, lamp);
    }
  }

  private buildSkyline(): void {
    const rng = new Rng(this.arena.seed ^ 0x5bd1e995);
    const count = 36;
    const unit = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    const mesh = instanced(unit, new THREE.MeshStandardMaterial({ color: '#5b5048', roughness: 1 }), count, false);
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + rng.range(-0.05, 0.05);
      const r = rng.range(48, 72);
      this.matrix.compose(
        new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r),
        new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rng.range(0, Math.PI)),
        new THREE.Vector3(rng.range(6, 14), rng.range(6, 26), rng.range(6, 14)),
      );
      mesh.setMatrixAt(i, this.matrix);
    }
    this.scene.add(mesh);
  }

  /** Hides a destroyed barrel and removes it from collision. */
  destroyBarrel(index: number): void {
    const b = this.barrels[index];
    b.alive = false;
    this.matrix.makeScale(0, 0, 0);
    this.barrelMesh.setMatrixAt(index, this.matrix);
    this.barrelMesh.instanceMatrix.needsUpdate = true;
  }
}
