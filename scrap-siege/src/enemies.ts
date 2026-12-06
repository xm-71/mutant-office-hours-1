import * as THREE from 'three';
import { BOOMER_BLAST_RADIUS, ENEMIES, SLAM_RADIUS, SPITTER_PROJECTILE_SPEED, type EnemyDef, type EnemyKind } from './enemyDefs';
import { pushCircleOutOfBox, raySphere, type Box, type Vec3 } from './geometry';
import { animDepthMaterial, inkMaterial, toonMaterial, type Baked } from './toon';
import { globModel, HEAD_POS, mutantModel } from './toonModels';
import type { FlowField } from './navgrid';

const SPAWN_TIME = 0.7;
const MELEE_WINDUP = 0.35;
const SPIT_WINDUP = 0.45;
const FUSE_TIME = 0.6;
const SLAM_WINDUP = 1.1;
const SLAM_COOLDOWN = 7;
const PLAYER_RADIUS = 0.45;

type State = 'spawning' | 'moving' | 'windup' | 'fuse' | 'slam';

export interface Enemy {
  id: number;
  kind: EnemyKind;
  def: EnemyDef;
  x: number;
  z: number;
  yaw: number;
  hp: number;
  maxHp: number;
  speed: number;
  damage: number;
  state: State;
  stateT: number;
  cooldown: number;
  flash: number;
  alive: boolean;
  losTimer: number;
  hasLos: boolean;
  strafe: number;
  phase: number;
  slamCd: number;
  ringSlot: number;
}

export interface EnemyHit {
  enemy: Enemy;
  t: number;
  head: boolean;
}

/** What enemies need from the rest of the game. */
export interface EnemyHost {
  player: { x: number; z: number; vx: number; vz: number };
  obstacles: readonly Box[];
  barrelBoxes: () => Box[];
  /** Ray test against walls/cover only; returns hit distance or Infinity. */
  rayObstacles: (o: Vec3, d: Vec3, max: number) => number;
  hurtPlayer: (amount: number, fromX: number, fromZ: number) => void;
  explode: (x: number, z: number, radius: number, damage: number, source: 'boomer') => void;
  slam: (x: number, z: number) => void;
  summon: (kind: EnemyKind, x: number, z: number) => void;
  spit: () => void;
  ring: (slot: number, x: number, z: number, radius: number, progress: number) => void;
  splat: (x: number, y: number, z: number) => void;
}

interface Projectile {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  life: number;
  damage: number;
}

const CAPACITY: Record<EnemyKind, number> = { ghoul: 48, spitter: 16, boomer: 16, brute: 14, behemoth: 3 };

/** How far each kind's legs swing (radians) at a full stride. */
const STRIDE: Record<EnemyKind, number> = { ghoul: 0.62, spitter: 0.5, boomer: 0.55, brute: 0.42, behemoth: 0.36 };

// Mutant models are baked once and reused by every arena.
const models = {} as Record<EnemyKind, Baked>;
let glob: Baked | null = null;
let mats: { fill: THREE.Material; ink: THREE.Material; depth: THREE.Material; glob: THREE.Material; globInk: THREE.Material } | null = null;

interface KindMeshes {
  fill: THREE.InstancedMesh;
  ink: THREE.InstancedMesh;
  anim: THREE.InstancedBufferAttribute;
}

export class EnemyManager {
  readonly list: Enemy[] = [];
  private meshes = {} as Record<EnemyKind, KindMeshes>;
  private projectiles: Projectile[] = [];
  private projMesh: THREE.InstancedMesh;
  private projInk: THREE.InstancedMesh;
  private nextId = 1;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler(0, 0, 0, 'YXZ');
  private v = new THREE.Vector3();
  private s = new THREE.Vector3();
  private c = new THREE.Color();
  private dir = { x: 0, z: 0 };
  private ringSlots = [false, false, false, false];

  constructor(scene: THREE.Scene, private half: number) {
    mats ??= {
      fill: toonMaterial({ anim: true }),
      ink: inkMaterial({ anim: true }),
      depth: animDepthMaterial(),
      glob: toonMaterial(),
      globInk: inkMaterial(),
    };
    for (const kind of Object.keys(ENEMIES) as EnemyKind[]) {
      const model = (models[kind] ??= mutantModel(kind));
      const cap = CAPACITY[kind];
      const anim = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4);
      anim.setUsage(THREE.DynamicDrawUsage);
      model.fill.setAttribute('aAnim', anim);
      model.ink.setAttribute('aAnim', anim);
      const fill = new THREE.InstancedMesh(model.fill, mats.fill, cap);
      const ink = new THREE.InstancedMesh(model.ink, mats.ink, cap);
      // The outline shares the fill's transforms but not its hit-flash colour.
      ink.instanceMatrix = fill.instanceMatrix;
      fill.setColorAt(0, new THREE.Color(1, 1, 1));
      fill.customDepthMaterial = mats.depth;
      fill.castShadow = true;
      for (const m of [fill, ink]) {
        m.count = 0;
        m.frustumCulled = false;
        scene.add(m);
      }
      this.meshes[kind] = { fill, ink, anim };
    }
    glob ??= globModel();
    this.projMesh = new THREE.InstancedMesh(glob.fill, mats.glob, 48);
    this.projInk = new THREE.InstancedMesh(glob.ink, mats.globInk, 48);
    this.projInk.instanceMatrix = this.projMesh.instanceMatrix;
    for (const m of [this.projMesh, this.projInk]) {
      m.count = 0;
      m.frustumCulled = false;
      scene.add(m);
    }
  }

  get aliveCount(): number {
    return this.list.length;
  }

  canSpawn(kind: EnemyKind): boolean {
    return this.list.filter((e) => e.kind === kind).length < CAPACITY[kind];
  }

  spawn(kind: EnemyKind, x: number, z: number, scale: { hpMult: number; damageMult: number; speedMult: number }): Enemy {
    const def = ENEMIES[kind];
    const hp = def.hp * scale.hpMult;
    const enemy: Enemy = {
      id: this.nextId++,
      kind, def, x, z,
      yaw: Math.atan2(-x, -z),
      hp, maxHp: hp,
      speed: def.speed * scale.speedMult * (0.92 + Math.random() * 0.16),
      damage: def.damage * scale.damageMult,
      state: 'spawning',
      stateT: 0,
      cooldown: 0,
      flash: 0,
      alive: true,
      losTimer: Math.random() * 0.3,
      hasLos: false,
      strafe: Math.random() < 0.5 ? -1 : 1,
      phase: Math.random() * 10,
      slamCd: 4,
      ringSlot: -1,
    };
    this.list.push(enemy);
    return enemy;
  }

  /** Applies damage; returns true if this hit killed the enemy. */
  damage(enemy: Enemy, amount: number): boolean {
    if (!enemy.alive) return false;
    enemy.hp -= amount;
    enemy.flash = 0.08;
    if (enemy.hp <= 0) {
      enemy.alive = false;
      this.list.splice(this.list.indexOf(enemy), 1);
      return true;
    }
    return false;
  }

  /** Enemies along a ray, nearest first, closer than `max`. */
  raycast(o: Vec3, d: Vec3, max: number): EnemyHit[] {
    const hits: EnemyHit[] = [];
    const c = { x: 0, y: 0, z: 0 };
    for (const e of this.list) {
      const h = e.def.height;
      const r = e.def.radius;
      const y0 = this.spawnOffset(e);
      // Cheap reject with a bounding sphere.
      c.x = e.x; c.y = y0 + h / 2; c.z = e.z;
      if (raySphere(o, d, c, Math.max(h / 2, r) + 0.3) > max) continue;
      let best = Infinity;
      let head = false;
      const hp = HEAD_POS[e.kind];
      c.x = e.x + Math.sin(e.yaw) * hp.fwd;
      c.y = y0 + hp.y;
      c.z = e.z + Math.cos(e.yaw) * hp.fwd;
      const tHead = raySphere(o, d, c, Math.max(0.17, h * 0.1));
      c.x = e.x;
      c.z = e.z;
      if (tHead < best) { best = tHead; head = true; }
      c.y = y0 + h * 0.6;
      const tUpper = raySphere(o, d, c, r * 1.15);
      if (tUpper < best) { best = tUpper; head = false; }
      c.y = y0 + h * 0.28;
      const tLower = raySphere(o, d, c, r * 0.95);
      if (tLower < best) { best = tLower; head = false; }
      if (best < max) hits.push({ enemy: e, t: best, head });
    }
    return hits.sort((a, b) => a.t - b.t);
  }

  private spawnOffset(e: Enemy): number {
    return e.state === 'spawning' ? -e.def.height * (1 - e.stateT / SPAWN_TIME) * 0.9 : 0;
  }

  private claimRing(e: Enemy): void {
    const slot = this.ringSlots.indexOf(false);
    if (slot >= 0) {
      this.ringSlots[slot] = true;
      e.ringSlot = slot;
    }
  }

  private releaseRing(e: Enemy): void {
    if (e.ringSlot >= 0) {
      this.ringSlots[e.ringSlot] = false;
      e.ringSlot = -1;
    }
  }

  update(dt: number, host: EnemyHost, field: FlowField): void {
    const p = host.player;
    const barrels = host.barrelBoxes();
    for (const e of [...this.list]) {
      if (!e.alive) continue;
      e.phase += dt;
      e.flash = Math.max(0, e.flash - dt);
      e.cooldown = Math.max(0, e.cooldown - dt);
      e.stateT += dt;
      const dx = p.x - e.x;
      const dz = p.z - e.z;
      const dist = Math.hypot(dx, dz);
      const reach = e.def.attackRange + PLAYER_RADIUS;

      switch (e.state) {
        case 'spawning':
          if (e.stateT >= SPAWN_TIME) this.setState(e, 'moving');
          continue;
        case 'windup':
          e.yaw = turnToward(e.yaw, Math.atan2(dx, dz), 8 * dt);
          if (e.stateT >= (e.kind === 'spitter' ? SPIT_WINDUP : MELEE_WINDUP)) {
            if (e.kind === 'spitter') this.fireAcid(e, host);
            else if (dist < reach + 0.4) host.hurtPlayer(e.damage, e.x, e.z);
            e.cooldown = e.def.attackCooldown;
            this.setState(e, 'moving');
          }
          continue;
        case 'fuse':
          if (e.stateT >= FUSE_TIME) {
            this.detonate(e, host);
          } else {
            this.move(e, dx / (dist || 1), dz / (dist || 1), e.speed * 0.4, dt, host, barrels);
          }
          continue;
        case 'slam':
          if (e.ringSlot >= 0) host.ring(e.ringSlot, e.x, e.z, SLAM_RADIUS, Math.min(1, e.stateT / SLAM_WINDUP));
          if (e.stateT >= SLAM_WINDUP) {
            if (e.ringSlot >= 0) host.ring(e.ringSlot, e.x, e.z, SLAM_RADIUS, -1);
            this.releaseRing(e);
            host.slam(e.x, e.z);
            if (dist < SLAM_RADIUS) host.hurtPlayer(e.damage * 0.9, e.x, e.z);
            for (let i = 0; i < 3; i++) {
              const a = Math.random() * Math.PI * 2;
              host.summon('ghoul', e.x + Math.cos(a) * 3, e.z + Math.sin(a) * 3);
            }
            e.slamCd = SLAM_COOLDOWN;
            this.setState(e, 'moving');
          }
          continue;
        case 'moving':
          break;
      }

      // Decide on an attack.
      if (e.kind === 'boomer' && dist < reach) {
        this.setState(e, 'fuse');
        continue;
      }
      if (e.kind === 'behemoth') {
        e.slamCd -= dt;
        if (e.slamCd <= 0 && dist < 14) {
          this.claimRing(e);
          this.setState(e, 'slam');
          continue;
        }
      }
      if (e.kind === 'spitter') {
        e.losTimer -= dt;
        if (e.losTimer <= 0) {
          e.losTimer = 0.3;
          const o = { x: e.x, y: 1.4, z: e.z };
          const d = { x: dx / (dist || 1), y: 0, z: dz / (dist || 1) };
          e.hasLos = host.rayObstacles(o, d, dist) >= dist;
        }
        if (e.hasLos && dist < e.def.attackRange && e.cooldown <= 0) {
          this.setState(e, 'windup');
          continue;
        }
      } else if (e.kind !== 'boomer' && dist < reach && e.cooldown <= 0) {
        this.setState(e, 'windup');
        continue;
      }

      // Movement.
      let mx: number;
      let mz: number;
      if (e.kind === 'spitter' && e.hasLos && dist < 16) {
        // Keep range: back off when close, circle-strafe otherwise.
        const away = dist < 8 ? -1 : dist > 13 ? 1 : 0;
        mx = (dx / dist) * away + (-dz / dist) * e.strafe * 0.7;
        mz = (dz / dist) * away + (dx / dist) * e.strafe * 0.7;
        if (Math.random() < dt * 0.3) e.strafe *= -1;
      } else if (dist < 4 || !field.direction(e.x, e.z, this.dir)) {
        mx = dx / (dist || 1);
        mz = dz / (dist || 1);
      } else {
        mx = this.dir.x;
        mz = this.dir.z;
      }
      const len = Math.hypot(mx, mz);
      if (len > 1e-3) this.move(e, mx / len, mz / len, e.speed, dt, host, barrels);
      e.yaw = turnToward(e.yaw, e.kind === 'spitter' || dist < 6 ? Math.atan2(dx, dz) : Math.atan2(mx, mz), 6 * dt);
    }

    this.separate();
    this.updateProjectiles(dt, host);
  }

  private setState(e: Enemy, s: State): void {
    e.state = s;
    e.stateT = 0;
  }

  private move(e: Enemy, dx: number, dz: number, speed: number, dt: number, host: EnemyHost, barrels: Box[]): void {
    e.x += dx * speed * dt;
    e.z += dz * speed * dt;
    const r = e.def.radius;
    for (const b of host.obstacles) pushCircleOutOfBox(e, r, b);
    for (const b of barrels) pushCircleOutOfBox(e, r, b);
    const lim = this.half - 0.5 - r;
    e.x = Math.max(-lim, Math.min(lim, e.x));
    e.z = Math.max(-lim, Math.min(lim, e.z));
    // Never stand inside the player.
    const px = e.x - host.player.x;
    const pz = e.z - host.player.z;
    const pd = Math.hypot(px, pz);
    const minD = r + PLAYER_RADIUS;
    if (pd < minD && pd > 1e-4) {
      e.x = host.player.x + (px / pd) * minD;
      e.z = host.player.z + (pz / pd) * minD;
    }
  }

  private separate(): void {
    const l = this.list;
    for (let i = 0; i < l.length; i++) {
      const a = l[i];
      if (a.state === 'spawning') continue;
      for (let j = i + 1; j < l.length; j++) {
        const b = l[j];
        if (b.state === 'spawning') continue;
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const min = a.def.radius + b.def.radius;
        const d2 = dx * dx + dz * dz;
        if (d2 >= min * min || d2 < 1e-8) continue;
        const d = Math.sqrt(d2);
        const push = (min - d) / d;
        // Heavier enemies shove lighter ones.
        const wa = b.def.radius / min;
        const wb = a.def.radius / min;
        a.x -= dx * push * wa;
        a.z -= dz * push * wa;
        b.x += dx * push * wb;
        b.z += dz * push * wb;
      }
    }
  }

  private detonate(e: Enemy, host: EnemyHost): void {
    if (!e.alive) return;
    e.alive = false;
    this.list.splice(this.list.indexOf(e), 1);
    host.explode(e.x, e.z, BOOMER_BLAST_RADIUS, e.damage, 'boomer');
  }

  /** Call after a kill: hides a pending slam ring, and boomers burst when killed. */
  onKilled(e: Enemy, host: EnemyHost): void {
    if (e.ringSlot >= 0) host.ring(e.ringSlot, e.x, e.z, 1, -1);
    this.releaseRing(e);
    if (e.kind === 'boomer') host.explode(e.x, e.z, BOOMER_BLAST_RADIUS, e.damage, 'boomer');
  }

  private fireAcid(e: Enemy, host: EnemyHost): void {
    const p = host.player;
    const sx = e.x;
    const sy = 1.35;
    const sz = e.z;
    const d0 = Math.hypot(p.x - sx, p.z - sz);
    const lead = d0 / SPITTER_PROJECTILE_SPEED;
    const tx = p.x + p.vx * lead * 0.6;
    const tz = p.z + p.vz * lead * 0.6;
    const dx = tx - sx;
    const dy = 1.2 - sy;
    const dz = tz - sz;
    const len = Math.hypot(dx, dy, dz) || 1;
    this.projectiles.push({
      x: sx, y: sy, z: sz,
      vx: (dx / len) * SPITTER_PROJECTILE_SPEED,
      vy: (dy / len) * SPITTER_PROJECTILE_SPEED,
      vz: (dz / len) * SPITTER_PROJECTILE_SPEED,
      life: 3,
      damage: e.damage,
    });
    host.spit();
  }

  private updateProjectiles(dt: number, host: EnemyHost): void {
    const ps = this.projectiles;
    for (let i = ps.length - 1; i >= 0; i--) {
      const pr = ps[i];
      pr.life -= dt;
      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;
      pr.z += pr.vz * dt;
      let dead = pr.life <= 0 || pr.y < 0.05 || Math.abs(pr.x) > this.half || Math.abs(pr.z) > this.half;
      if (!dead && Math.hypot(pr.x - host.player.x, pr.z - host.player.z) < PLAYER_RADIUS + 0.2 && pr.y < 2) {
        host.hurtPlayer(pr.damage, pr.x - pr.vx, pr.z - pr.vz);
        dead = true;
      }
      if (!dead) {
        for (const b of host.obstacles) {
          if (pr.x > b.minX && pr.x < b.maxX && pr.z > b.minZ && pr.z < b.maxZ && pr.y < b.maxY) {
            dead = true;
            break;
          }
        }
      }
      if (dead) {
        host.splat(pr.x, pr.y, pr.z);
        ps[i] = ps[ps.length - 1];
        ps.pop();
      }
    }
  }

  /** Writes instance transforms and limb animation; call once per frame after update. */
  render(time: number): void {
    const counts = { ghoul: 0, spitter: 0, boomer: 0, brute: 0, behemoth: 0 } as Record<EnemyKind, number>;
    for (const e of this.list) {
      const km = this.meshes[e.kind];
      const i = counts[e.kind]++;
      const h = e.def.height;
      const moving = e.state === 'moving';
      const stridePhase = e.phase * e.speed * 1.6;
      const bob = moving ? Math.abs(Math.sin(stridePhase)) * 0.05 * h : 0;
      let lean = moving ? 0.08 : 0;
      let roll = moving ? Math.sin(stridePhase) * 0.05 : 0;
      let scale = 1;
      let attack = 0;
      let wobble = e.kind === 'boomer' ? Math.sin(time * 7 + e.phase) * 0.04 : 0;
      if (e.state === 'windup') {
        attack = Math.min(1, e.stateT / MELEE_WINDUP);
        lean = -0.2 + attack * 0.5;
      } else if (e.state === 'fuse') {
        const t = e.stateT / FUSE_TIME;
        scale = 1 + t * 0.3;
        wobble = Math.sin(time * 34) * (0.06 + t * 0.1);
      } else if (e.state === 'slam') {
        attack = Math.min(1, e.stateT / SLAM_WINDUP);
        lean = -0.4 * attack;
        roll = 0;
      } else if (e.def.attackRange > 3 && e.cooldown > e.def.attackCooldown - 0.3 && e.kind === 'spitter') {
        lean = -0.25; // recoil after spitting
      }
      this.e.set(lean, e.yaw, roll);
      this.q.setFromEuler(this.e);
      this.m.compose(this.v.set(e.x, this.spawnOffset(e) + bob, e.z), this.q, this.s.set(scale, scale, scale));
      km.fill.setMatrixAt(i, this.m);
      km.anim.setXYZW(i, stridePhase, moving ? STRIDE[e.kind] : 0, attack, wobble);
      if (e.flash > 0) this.c.setRGB(5, 5, 5);
      else if (e.state === 'fuse' && Math.sin(time * 40) > 0) this.c.setRGB(3, 1.2, 0.6);
      else this.c.setRGB(1, 1, 1);
      km.fill.setColorAt(i, this.c);
    }
    for (const kind of Object.keys(this.meshes) as EnemyKind[]) {
      const km = this.meshes[kind];
      km.fill.count = km.ink.count = counts[kind];
      km.fill.instanceMatrix.needsUpdate = true;
      km.anim.needsUpdate = true;
      if (km.fill.instanceColor) km.fill.instanceColor.needsUpdate = true;
    }
    this.projectiles.forEach((pr, i) => {
      this.q.setFromAxisAngle(this.v.set(0.3, 1, 0.2).normalize(), time * 8 + i);
      this.m.compose(this.v.set(pr.x, pr.y, pr.z), this.q, this.s.set(1, 1, 1));
      this.projMesh.setMatrixAt(i, this.m);
    });
    this.projMesh.count = this.projInk.count = this.projectiles.length;
    this.projMesh.instanceMatrix.needsUpdate = true;
  }

  clear(): void {
    this.list.length = 0;
    this.projectiles.length = 0;
    this.ringSlots.fill(false);
  }

  /** The living boss with the most health, for the HUD bar. */
  boss(): Enemy | null {
    let best: Enemy | null = null;
    for (const e of this.list) if (e.kind === 'behemoth' && (!best || e.hp > best.hp)) best = e;
    return best;
  }
}

function turnToward(from: number, to: number, maxStep: number): number {
  let d = to - from;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return from + Math.max(-maxStep, Math.min(maxStep, d));
}
