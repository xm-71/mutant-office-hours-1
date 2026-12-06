import * as THREE from 'three';

interface Particle {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  life: number; maxLife: number;
  size: number;
  color: THREE.Color;
}

interface Tracer {
  ax: number; ay: number; az: number;
  bx: number; by: number; bz: number;
  life: number;
  color: THREE.Color;
}

export interface Pickup {
  x: number; y: number; z: number;
  value: number;
  vy: number;
  age: number;
}

interface Blast {
  mesh: THREE.Mesh;
  life: number;
  radius: number;
}

interface Ring {
  mesh: THREE.Mesh;
  active: boolean;
}

const MAX_TRACERS = 96;
const MAX_PICKUPS = 260;
const GRAVITY = -18;

/** Particles, tracers, scrap pickups, blast spheres and ground telegraphs, all pooled. */
export class Effects {
  readonly pickups: Pickup[] = [];
  private particles: Particle[] = [];
  private tracers: Tracer[] = [];
  private particleMesh: THREE.InstancedMesh;
  private pickupMesh: THREE.InstancedMesh;
  private tracerGeo: THREE.BufferGeometry;
  private tracerLines: THREE.LineSegments;
  private blasts: Blast[] = [];
  private rings: Ring[] = [];
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private v = new THREE.Vector3();
  private s = new THREE.Vector3();

  constructor(scene: THREE.Scene, private readonly maxParticles: number) {
    this.particleMesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshBasicMaterial({ color: '#ffffff' }),
      maxParticles,
    );
    this.particleMesh.count = 0;
    this.particleMesh.frustumCulled = false;
    scene.add(this.particleMesh);

    this.pickupMesh = new THREE.InstancedMesh(
      new THREE.OctahedronGeometry(0.16),
      new THREE.MeshStandardMaterial({ color: '#f2c14e', emissive: '#a86a00', emissiveIntensity: 0.9, metalness: 0.6, roughness: 0.3 }),
      MAX_PICKUPS,
    );
    this.pickupMesh.count = 0;
    this.pickupMesh.frustumCulled = false;
    scene.add(this.pickupMesh);

    this.tracerGeo = new THREE.BufferGeometry();
    this.tracerGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAX_TRACERS * 6), 3));
    this.tracerGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(MAX_TRACERS * 6), 3));
    this.tracerLines = new THREE.LineSegments(
      this.tracerGeo,
      new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.9, fog: false }),
    );
    this.tracerLines.frustumCulled = false;
    scene.add(this.tracerLines);

    for (let i = 0; i < 8; i++) {
      const mesh = new THREE.Mesh(
        new THREE.IcosahedronGeometry(1, 2),
        new THREE.MeshBasicMaterial({ color: '#ffb347', transparent: true, depthWrite: false, fog: false }),
      );
      mesh.visible = false;
      scene.add(mesh);
      this.blasts.push({ mesh, life: 0, radius: 1 });
    }
    for (let i = 0; i < 4; i++) {
      const mesh = new THREE.Mesh(
        new THREE.RingGeometry(0.92, 1, 48).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ color: '#ff3b1f', transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide }),
      );
      mesh.visible = false;
      mesh.position.y = 0.05;
      scene.add(mesh);
      this.rings.push({ mesh, active: false });
    }
  }

  burst(x: number, y: number, z: number, color: THREE.ColorRepresentation, count: number, speed = 5, size = 0.12): void {
    const c = new THREE.Color(color);
    for (let i = 0; i < count && this.particles.length < this.maxParticles; i++) {
      const a = Math.random() * Math.PI * 2;
      const up = Math.random();
      const sp = speed * (0.4 + Math.random() * 0.8);
      const life = 0.35 + Math.random() * 0.5;
      this.particles.push({
        x, y, z,
        vx: Math.cos(a) * sp * (1 - up * 0.5),
        vy: up * sp * 1.2,
        vz: Math.sin(a) * sp * (1 - up * 0.5),
        life, maxLife: life,
        size: size * (0.6 + Math.random() * 0.8),
        color: c,
      });
    }
  }

  tracer(a: THREE.Vector3, b: THREE.Vector3, color: THREE.ColorRepresentation = '#ffe2a0', life = 0.06): void {
    if (this.tracers.length >= MAX_TRACERS) this.tracers.shift();
    this.tracers.push({ ax: a.x, ay: a.y, az: a.z, bx: b.x, by: b.y, bz: b.z, life, color: new THREE.Color(color) });
  }

  explosion(x: number, y: number, z: number, radius: number): void {
    const blast = this.blasts.find((b) => b.life <= 0) ?? this.blasts[0];
    blast.life = 0.35;
    blast.radius = radius;
    blast.mesh.position.set(x, y, z);
    blast.mesh.visible = true;
    this.burst(x, y, z, '#ff9a3c', 26, 11, 0.2);
    this.burst(x, y, z, '#3b3430', 16, 6, 0.3);
  }

  dropScrap(x: number, z: number, total: number): void {
    const pieces = Math.min(8, Math.max(1, Math.round(total / 3)));
    const each = total / pieces;
    for (let i = 0; i < pieces && this.pickups.length < MAX_PICKUPS; i++) {
      this.pickups.push({ x: x + (Math.random() - 0.5) * 1.2, y: 0.6, z: z + (Math.random() - 0.5) * 1.2, value: each, vy: 3 + Math.random() * 2, age: 0 });
    }
  }

  /** Shows a telegraph ring; call with progress 0..1 each frame, or -1 to hide. */
  ring(index: number, x: number, z: number, radius: number, progress: number): void {
    const r = this.rings[index % this.rings.length];
    if (progress < 0) {
      r.mesh.visible = false;
      r.active = false;
      return;
    }
    r.active = true;
    r.mesh.visible = true;
    r.mesh.position.set(x, 0.05, z);
    const s = radius * (0.25 + 0.75 * progress);
    r.mesh.scale.set(s, 1, s);
    (r.mesh.material as THREE.MeshBasicMaterial).opacity = 0.4 + 0.5 * progress;
  }

  /**
   * Advances everything. Pickups drift toward the player inside `magnet` metres
   * and are collected within 0.9 m; returns the scrap collected this frame.
   */
  update(dt: number, px: number, pz: number, magnet: number): number {
    // Particles
    const ps = this.particles;
    for (let i = ps.length - 1; i >= 0; i--) {
      const p = ps[i];
      p.life -= dt;
      if (p.life <= 0) {
        ps[i] = ps[ps.length - 1];
        ps.pop();
        continue;
      }
      p.vy += GRAVITY * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.y < 0.05) {
        p.y = 0.05;
        p.vy *= -0.3;
        p.vx *= 0.6;
        p.vz *= 0.6;
      }
    }
    ps.forEach((p, i) => {
      const s = p.size * Math.min(1, (p.life / p.maxLife) * 1.5);
      this.m.compose(this.v.set(p.x, p.y, p.z), this.q.identity(), this.s.set(s, s, s));
      this.particleMesh.setMatrixAt(i, this.m);
      this.particleMesh.setColorAt(i, p.color);
    });
    this.particleMesh.count = ps.length;
    this.particleMesh.instanceMatrix.needsUpdate = true;
    if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;

    // Tracers
    const pos = this.tracerGeo.attributes.position as THREE.BufferAttribute;
    const col = this.tracerGeo.attributes.color as THREE.BufferAttribute;
    this.tracers = this.tracers.filter((t) => (t.life -= dt) > 0);
    this.tracers.forEach((t, i) => {
      pos.setXYZ(i * 2, t.ax, t.ay, t.az);
      pos.setXYZ(i * 2 + 1, t.bx, t.by, t.bz);
      col.setXYZ(i * 2, t.color.r * 0.4, t.color.g * 0.4, t.color.b * 0.4);
      col.setXYZ(i * 2 + 1, t.color.r, t.color.g, t.color.b);
    });
    pos.needsUpdate = true;
    col.needsUpdate = true;
    this.tracerGeo.setDrawRange(0, this.tracers.length * 2);

    // Blasts
    for (const b of this.blasts) {
      if (b.life <= 0) continue;
      b.life -= dt;
      const t = 1 - Math.max(0, b.life) / 0.35;
      b.mesh.scale.setScalar(b.radius * (0.3 + 0.7 * Math.sqrt(t)));
      (b.mesh.material as THREE.MeshBasicMaterial).opacity = 0.85 * (1 - t);
      if (b.life <= 0) b.mesh.visible = false;
    }

    // Scrap pickups
    let collected = 0;
    const pk = this.pickups;
    for (let i = pk.length - 1; i >= 0; i--) {
      const p = pk[i];
      p.age += dt;
      p.vy += GRAVITY * 0.6 * dt;
      p.y = Math.max(0.35, p.y + p.vy * dt);
      if (p.y <= 0.35) p.vy = 0;
      const dx = px - p.x;
      const dz = pz - p.z;
      const d = Math.hypot(dx, dz);
      if (p.age > 0.35 && d < magnet) {
        const pull = (14 + (magnet - d) * 4) * dt;
        p.x += (dx / (d || 1)) * Math.min(d, pull);
        p.z += (dz / (d || 1)) * Math.min(d, pull);
      }
      if (p.age > 0.35 && d < 0.9) {
        collected += p.value;
        pk[i] = pk[pk.length - 1];
        pk.pop();
      }
    }
    const now = performance.now() / 1000;
    pk.forEach((p, i) => {
      this.q.setFromAxisAngle(this.v.set(0, 1, 0), now * 3 + i);
      this.m.compose(this.v.set(p.x, p.y + Math.sin(now * 4 + i) * 0.08, p.z), this.q, this.s.set(1, 1, 1));
      this.pickupMesh.setMatrixAt(i, this.m);
    });
    this.pickupMesh.count = pk.length;
    this.pickupMesh.instanceMatrix.needsUpdate = true;
    return collected;
  }

  clear(): void {
    this.particles.length = 0;
    this.tracers.length = 0;
    this.pickups.length = 0;
    for (const b of this.blasts) {
      b.life = 0;
      b.mesh.visible = false;
    }
    for (let i = 0; i < this.rings.length; i++) this.ring(i, 0, 0, 1, -1);
  }
}
