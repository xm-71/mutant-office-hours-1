import { pushCircleOutOfBox, type Box } from './geometry';

export const PLAYER_RADIUS = 0.45;
export const EYE_HEIGHT = 1.6;
const BASE_SPEED = 6.6;
const DASH_SPEED = 24;
const DASH_TIME = 0.17;
const DASH_COOLDOWN = 2.2;
const INVULN_AFTER_HIT = 0.35;

export class Player {
  x = 0;
  z = 0;
  vx = 0;
  vz = 0;
  yaw = 0;
  pitch = 0;
  hp = 100;
  dashTimer = 0;
  dashCooldown = 0;
  invuln = 0;
  private dashX = 0;
  private dashZ = 0;

  reset(maxHp: number): void {
    this.x = 0;
    this.z = 2;
    this.vx = this.vz = 0;
    this.yaw = 0;
    this.pitch = 0;
    this.hp = maxHp;
    this.dashTimer = this.dashCooldown = this.invuln = 0;
  }

  get dashing(): boolean {
    return this.dashTimer > 0;
  }

  tryDash(moveX: number, moveY: number, cooldownMult: number): boolean {
    if (this.dashCooldown > 0) return false;
    let fx = moveX;
    let fy = moveY;
    if (Math.hypot(fx, fy) < 0.1) fy = 1; // no input: dash forward
    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    const wx = fx * cos - fy * sin;
    const wz = -fx * sin - fy * cos;
    const len = Math.hypot(wx, wz) || 1;
    this.dashX = wx / len;
    this.dashZ = wz / len;
    this.dashTimer = DASH_TIME;
    this.dashCooldown = DASH_COOLDOWN * cooldownMult;
    this.invuln = Math.max(this.invuln, DASH_TIME + 0.1);
    return true;
  }

  dashReady(cooldownMult: number): number {
    return 1 - this.dashCooldown / (DASH_COOLDOWN * cooldownMult);
  }

  update(dt: number, moveX: number, moveY: number, speedMult: number, half: number, obstacles: readonly Box[], barrels: readonly Box[]): void {
    this.dashCooldown = Math.max(0, this.dashCooldown - dt);
    this.invuln = Math.max(0, this.invuln - dt);
    let tx: number;
    let tz: number;
    if (this.dashTimer > 0) {
      this.dashTimer -= dt;
      tx = this.dashX * DASH_SPEED;
      tz = this.dashZ * DASH_SPEED;
      this.vx = tx;
      this.vz = tz;
    } else {
      const sin = Math.sin(this.yaw);
      const cos = Math.cos(this.yaw);
      const speed = BASE_SPEED * speedMult;
      tx = (moveX * cos - moveY * sin) * speed;
      tz = (-moveX * sin - moveY * cos) * speed;
      const k = 1 - Math.exp(-16 * dt);
      this.vx += (tx - this.vx) * k;
      this.vz += (tz - this.vz) * k;
    }
    // Sub-step so a dash can't tunnel through thin walls.
    const dist = Math.hypot(this.vx, this.vz) * dt;
    const steps = Math.max(1, Math.ceil(dist / 0.2));
    for (let i = 0; i < steps; i++) {
      this.x += (this.vx * dt) / steps;
      this.z += (this.vz * dt) / steps;
      for (const b of obstacles) pushCircleOutOfBox(this, PLAYER_RADIUS, b);
      for (const b of barrels) pushCircleOutOfBox(this, PLAYER_RADIUS, b);
      const lim = half - 0.5 - PLAYER_RADIUS;
      this.x = Math.max(-lim, Math.min(lim, this.x));
      this.z = Math.max(-lim, Math.min(lim, this.z));
    }
  }

  /** Returns damage actually taken (0 while invulnerable). */
  hurt(amount: number, damageTakenMult: number): number {
    if (this.invuln > 0 || this.hp <= 0) return 0;
    const dmg = amount * damageTakenMult;
    this.hp -= dmg;
    this.invuln = INVULN_AFTER_HIT;
    return dmg;
  }
}
