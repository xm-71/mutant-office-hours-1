export type EnemyKind = 'ghoul' | 'spitter' | 'boomer' | 'brute' | 'behemoth';

export interface EnemyDef {
  kind: EnemyKind;
  name: string;
  hp: number;
  speed: number;
  /** Melee or explosion damage. */
  damage: number;
  radius: number;
  height: number;
  attackRange: number;
  attackCooldown: number;
  scrap: number;
  /** Cost in the wave budget. */
  cost: number;
  /** First wave this enemy can appear in. */
  minWave: number;
}

export const ENEMIES: Record<EnemyKind, EnemyDef> = {
  ghoul: { kind: 'ghoul', name: 'Ghoul', hp: 32, speed: 4.3, damage: 9, radius: 0.45, height: 1.75, attackRange: 1.35, attackCooldown: 0.9, scrap: 2, cost: 1, minWave: 1 },
  spitter: { kind: 'spitter', name: 'Spitter', hp: 48, speed: 3.2, damage: 11, radius: 0.5, height: 1.6, attackRange: 18, attackCooldown: 2.3, scrap: 4, cost: 2, minWave: 2 },
  boomer: { kind: 'boomer', name: 'Boomer', hp: 38, speed: 5.4, damage: 32, radius: 0.6, height: 1.5, attackRange: 1.9, attackCooldown: 0, scrap: 3, cost: 2, minWave: 3 },
  brute: { kind: 'brute', name: 'Brute', hp: 160, speed: 2.7, damage: 24, radius: 0.85, height: 2.5, attackRange: 2.0, attackCooldown: 1.4, scrap: 7, cost: 4, minWave: 4 },
  behemoth: { kind: 'behemoth', name: 'Behemoth', hp: 2600, speed: 2.3, damage: 38, radius: 1.6, height: 4.2, attackRange: 3.0, attackCooldown: 1.8, scrap: 60, cost: 0, minWave: 5 },
};

export const SPITTER_PROJECTILE_SPEED = 15;
export const BOOMER_BLAST_RADIUS = 3.6;
export const SLAM_RADIUS = 6.5;
