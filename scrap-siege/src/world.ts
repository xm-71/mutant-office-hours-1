import * as THREE from 'three';
import type { Arena } from './arena';
import type { Box } from './geometry';
import { arenaModel, barrelModel, cloudModel, groundTexture, skylineModel, skyMesh } from './props';
import { inkedMesh, inkMaterial, staticMaterials, toonMaterial, type Baked } from './toon';

export const FOG = new THREE.Color('#f2b766');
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

// The sky ring never changes between arenas, so it is baked once.
let skyline: Baked | null = null;
let clouds: Baked | null = null;
let barrel: Baked | null = null;
let ground: THREE.CanvasTexture | null = null;

export class World {
  readonly scene = new THREE.Scene();
  readonly obstacles: Box[];
  readonly barrels: Barrel[];
  private barrelFill: THREE.InstancedMesh;
  private barrelInk: THREE.InstancedMesh;
  private matrix = new THREE.Matrix4();

  constructor(readonly arena: Arena, quality: Quality) {
    const scene = this.scene;
    scene.background = FOG.clone();
    scene.fog = new THREE.Fog(FOG, 40, 170);
    scene.add(skyMesh());

    scene.add(new THREE.HemisphereLight('#a8e4ff', '#c0603a', 1.2));
    const sun = new THREE.DirectionalLight('#fff2d6', 3.2);
    sun.position.set(40, 50, 25);
    sun.castShadow = true;
    sun.shadow.mapSize.set(quality.shadowMapSize, quality.shadowMapSize);
    Object.assign(sun.shadow.camera, { left: -38, right: 38, top: 38, bottom: -38, near: 5, far: 140 });
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.04;
    scene.add(sun);

    ground ??= groundTexture();
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), toonMaterial({ vertexColors: false, map: ground }));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    this.obstacles = arena.pieces.map((p) => p.box);
    scene.add(inkedMesh(arenaModel(arena)));

    skyline ??= skylineModel();
    scene.add(inkedMesh(skyline, staticMaterials(), false));
    clouds ??= cloudModel();
    const cloudMats = { fill: toonMaterial({ fog: false }), ink: inkMaterial({ fog: false }) };
    scene.add(inkedMesh(clouds, cloudMats, false));

    this.barrels = arena.barrels.map((b) => ({
      x: b.x,
      z: b.z,
      hp: 15,
      alive: true,
      box: { minX: b.x - BARREL_RADIUS, maxX: b.x + BARREL_RADIUS, minY: 0, maxY: BARREL_HEIGHT, minZ: b.z - BARREL_RADIUS, maxZ: b.z + BARREL_RADIUS },
    }));
    barrel ??= barrelModel();
    const mats = staticMaterials();
    const n = Math.max(1, this.barrels.length);
    this.barrelFill = new THREE.InstancedMesh(barrel.fill, mats.fill, n);
    this.barrelInk = new THREE.InstancedMesh(barrel.ink, mats.ink, n);
    this.barrelInk.instanceMatrix = this.barrelFill.instanceMatrix;
    this.barrelFill.castShadow = this.barrelFill.receiveShadow = true;
    this.barrels.forEach((b, i) => {
      this.matrix.makeRotationY(i * 1.7).setPosition(b.x, 0, b.z);
      this.barrelFill.setMatrixAt(i, this.matrix);
    });
    this.barrelFill.count = this.barrelInk.count = this.barrels.length;
    scene.add(this.barrelFill, this.barrelInk);
  }

  /** Hides a destroyed barrel and removes it from collision. */
  destroyBarrel(index: number): void {
    const b = this.barrels[index];
    b.alive = false;
    this.matrix.makeScale(0, 0, 0);
    this.barrelFill.setMatrixAt(index, this.matrix);
    this.barrelFill.instanceMatrix.needsUpdate = true;
  }
}
