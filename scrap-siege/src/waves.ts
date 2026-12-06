import { ENEMIES, type EnemyKind } from './enemyDefs';
import type { Rng } from './rng';

export const BOSS_EVERY = 5;

export interface WaveSpec {
  wave: number;
  boss: boolean;
  /** Spawn order, front first. The boss (if any) comes partway through. */
  spawns: EnemyKind[];
  hpMult: number;
  damageMult: number;
  speedMult: number;
}

export function isBossWave(wave: number): boolean {
  return wave % BOSS_EVERY === 0;
}

/** A free perk pick follows wave 2 (to introduce perks) and every boss wave. */
export function grantsPerkPick(wave: number): boolean {
  return wave === 2 || isBossWave(wave);
}

export function waveScaling(wave: number): Pick<WaveSpec, 'hpMult' | 'damageMult' | 'speedMult'> {
  const w = wave - 1;
  return {
    hpMult: 1 + 0.13 * w + 0.004 * w * w,
    damageMult: 1 + 0.05 * w,
    speedMult: Math.min(1.35, 1 + 0.02 * w),
  };
}

export function waveBudget(wave: number): number {
  return Math.round(8 + wave * 4 + Math.pow(wave, 1.35));
}

export function buildWave(wave: number, rng: Rng): WaveSpec {
  const boss = isBossWave(wave);
  let budget = boss ? Math.round(waveBudget(wave) * 0.5) : waveBudget(wave);
  const kinds = (Object.keys(ENEMIES) as EnemyKind[]).filter(
    (k) => k !== 'behemoth' && ENEMIES[k].minWave <= wave,
  );
  // Ghouls stay the backbone; heavier types get likelier as waves climb.
  const weight = (k: EnemyKind) =>
    k === 'ghoul' ? 6 : k === 'spitter' ? 2 + wave * 0.15 : k === 'boomer' ? 2 + wave * 0.12 : 1 + wave * 0.1;

  const spawns: EnemyKind[] = [];
  while (budget > 0) {
    const affordable = kinds.filter((k) => ENEMIES[k].cost <= budget);
    if (!affordable.length) break;
    const k = rng.weighted(affordable, weight);
    spawns.push(k);
    budget -= ENEMIES[k].cost;
  }
  if (boss) {
    const bosses = Math.floor(wave / (BOSS_EVERY * 3)) + 1; // a second behemoth from wave 15
    for (let i = 0; i < bosses; i++) spawns.splice(Math.min(spawns.length, 4 + i * 6), 0, 'behemoth');
  }
  return { wave, boss, spawns, ...waveScaling(wave) };
}
