import type { PlayerStats } from './stats';

export type WeaponId = 'pistol' | 'smg' | 'shotgun' | 'rifle' | 'railgun';

export interface WeaponDef {
  id: WeaponId;
  name: string;
  blurb: string;
  damage: number;
  /** Seconds between shots. */
  interval: number;
  mag: number;
  /** Seconds to reload a full magazine. */
  reload: number;
  spreadDeg: number;
  pellets: number;
  pierce: number;
  range: number;
  /** Damage starts dropping beyond this distance, down to 40% at max range. */
  falloffStart: number;
  /** Holding the trigger keeps firing. */
  auto: boolean;
  price: number;
  recoil: number;
  /** Base frequency for the synthesized gunshot. */
  pitch: number;
}

export const WEAPONS: Record<WeaponId, WeaponDef> = {
  pistol: { id: 'pistol', name: 'Rust Pistol', blurb: 'Reliable sidearm', damage: 20, interval: 0.2, mag: 12, reload: 1.1, spreadDeg: 0.6, pellets: 1, pierce: 0, range: 70, falloffStart: 30, auto: true, price: 0, recoil: 0.012, pitch: 520 },
  smg: { id: 'smg', name: 'Pipe SMG', blurb: 'Fast, inaccurate', damage: 11, interval: 0.075, mag: 32, reload: 1.6, spreadDeg: 2.6, pellets: 1, pierce: 0, range: 50, falloffStart: 18, auto: true, price: 60, recoil: 0.007, pitch: 640 },
  shotgun: { id: 'shotgun', name: 'Scattergun', blurb: '8 pellets, brutal up close', damage: 11, interval: 0.75, mag: 6, reload: 2.0, spreadDeg: 6.5, pellets: 8, pierce: 0, range: 28, falloffStart: 8, auto: true, price: 90, recoil: 0.05, pitch: 260 },
  rifle: { id: 'rifle', name: 'Salvage Rifle', blurb: 'Accurate automatic', damage: 24, interval: 0.11, mag: 30, reload: 1.8, spreadDeg: 1.1, pellets: 1, pierce: 0, range: 80, falloffStart: 40, auto: true, price: 140, recoil: 0.011, pitch: 420 },
  railgun: { id: 'railgun', name: 'Coil Rail', blurb: 'Pierces 4 enemies', damage: 150, interval: 0.9, mag: 5, reload: 2.2, spreadDeg: 0, pellets: 1, pierce: 4, range: 100, falloffStart: 100, auto: true, price: 220, recoil: 0.06, pitch: 180 },
};

export const WEAPON_ORDER: readonly WeaponId[] = ['pistol', 'smg', 'shotgun', 'rifle', 'railgun'];
export const MAX_WEAPON_LEVEL = 8;
export const MAX_WEAPON_SLOTS = 2;

export interface WeaponState {
  id: WeaponId;
  level: number;
  ammo: number;
}

export function weaponDamage(def: WeaponDef, level: number, stats: PlayerStats): number {
  return def.damage * (1 + 0.2 * (level - 1)) * stats.damageMult;
}

export function weaponMag(def: WeaponDef, level: number, stats: PlayerStats): number {
  const levelBonus = (level >= 3 ? 0.25 : 0) + (level >= 6 ? 0.25 : 0);
  return Math.max(1, Math.round(def.mag * (1 + levelBonus) * stats.magMult));
}

export function weaponInterval(def: WeaponDef, stats: PlayerStats): number {
  return def.interval / stats.fireRateMult;
}

export function weaponReload(def: WeaponDef, stats: PlayerStats): number {
  return def.reload / stats.reloadSpeedMult;
}

/** Damage multiplier for a hit at `distance`, falling linearly to 40% at max range. */
export function falloff(def: WeaponDef, distance: number): number {
  if (distance <= def.falloffStart) return 1;
  const t = Math.min(1, (distance - def.falloffStart) / Math.max(1e-6, def.range - def.falloffStart));
  return 1 - 0.6 * t;
}

/** Scrap cost to go from `level` to `level + 1`. */
export function upgradeCost(def: WeaponDef, level: number): number {
  return Math.round((def.price * 0.5 + 30) * Math.pow(1.55, level - 1));
}
