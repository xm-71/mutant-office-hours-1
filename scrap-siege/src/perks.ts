import type { Rng } from './rng';
import { baseStats, type PlayerStats } from './stats';

export type Rarity = 'common' | 'rare' | 'epic';

export interface PerkDef {
  id: string;
  name: string;
  description: string;
  rarity: Rarity;
  maxStacks: number;
  apply: (s: PlayerStats) => void;
}

export const RARITY_WEIGHT: Record<Rarity, number> = { common: 60, rare: 30, epic: 10 };

export const PERKS: readonly PerkDef[] = [
  { id: 'hollow-points', name: 'Hollow Points', description: '+15% damage', rarity: 'common', maxStacks: 10, apply: (s) => (s.damageMult *= 1.15) },
  { id: 'hair-trigger', name: 'Hair Trigger', description: '+12% fire rate', rarity: 'common', maxStacks: 8, apply: (s) => (s.fireRateMult *= 1.12) },
  { id: 'quick-hands', name: 'Quick Hands', description: '+25% reload speed', rarity: 'common', maxStacks: 5, apply: (s) => (s.reloadSpeedMult *= 1.25) },
  { id: 'extended-mags', name: 'Extended Mags', description: '+30% magazine size', rarity: 'common', maxStacks: 5, apply: (s) => (s.magMult *= 1.3) },
  { id: 'rad-hardened', name: 'Rad-Hardened', description: '+25 max HP', rarity: 'common', maxStacks: 8, apply: (s) => (s.maxHp += 25) },
  { id: 'sprinter', name: 'Sprinter', description: '+10% move speed', rarity: 'common', maxStacks: 4, apply: (s) => (s.moveSpeedMult *= 1.1) },
  { id: 'scavenger', name: 'Scavenger', description: '+25% scrap, +2 m pickup range', rarity: 'common', maxStacks: 5, apply: (s) => { s.scrapMult *= 1.25; s.pickupRadius += 2; } },
  { id: 'adrenaline', name: 'Adrenaline', description: 'Dash recharges 30% faster', rarity: 'common', maxStacks: 3, apply: (s) => (s.dashCooldownMult *= 0.7) },
  { id: 'lucky-shot', name: 'Lucky Shot', description: '+8% critical hit chance', rarity: 'rare', maxStacks: 6, apply: (s) => (s.critChance += 0.08) },
  { id: 'leech', name: 'Leech', description: 'Heal 2 HP per kill', rarity: 'rare', maxStacks: 5, apply: (s) => (s.healOnKill += 2) },
  { id: 'piercing-rounds', name: 'Piercing Rounds', description: 'Bullets pass through 1 more enemy', rarity: 'rare', maxStacks: 3, apply: (s) => (s.pierce += 1) },
  { id: 'bottomless', name: 'Bottomless', description: '15% chance a shot uses no ammo', rarity: 'rare', maxStacks: 3, apply: (s) => (s.freeShotChance = 1 - (1 - s.freeShotChance) * 0.85) },
  { id: 'scrap-armor', name: 'Scrap Armor', description: 'Take 12% less damage', rarity: 'rare', maxStacks: 4, apply: (s) => (s.damageTakenMult *= 0.88) },
  { id: 'volatile-rounds', name: 'Volatile Rounds', description: 'Kills have a 20% chance to explode', rarity: 'epic', maxStacks: 3, apply: (s) => (s.explodeOnKillChance = Math.min(0.6, s.explodeOnKillChance + 0.2)) },
  { id: 'glass-cannon', name: 'Glass Cannon', description: '+40% damage, −25 max HP', rarity: 'epic', maxStacks: 2, apply: (s) => { s.damageMult *= 1.4; s.maxHp -= 25; } },
  { id: 'second-wind', name: 'Second Wind', description: 'Once per run, survive a killing blow at 50% HP', rarity: 'epic', maxStacks: 1, apply: (s) => (s.secondWind = true) },
];

const BY_ID = new Map(PERKS.map((p) => [p.id, p]));

export function perkById(id: string): PerkDef {
  const p = BY_ID.get(id);
  if (!p) throw new Error(`Unknown perk ${id}`);
  return p;
}

export function stackCount(owned: readonly string[], id: string): number {
  return owned.reduce((n, o) => n + (o === id ? 1 : 0), 0);
}

/** Recomputes stats from scratch so perk order never matters. */
export function computeStats(owned: readonly string[]): PlayerStats {
  const s = baseStats();
  for (const id of owned) perkById(id).apply(s);
  s.maxHp = Math.max(25, s.maxHp);
  return s;
}

/** Rolls `count` distinct perks, skipping any already at their stack limit. */
export function rollPerkChoices(rng: Rng, owned: readonly string[], count = 3): PerkDef[] {
  const pool = PERKS.filter((p) => stackCount(owned, p.id) < p.maxStacks);
  const picks: PerkDef[] = [];
  while (picks.length < count && pool.length) {
    const p = rng.weighted(pool, (x) => RARITY_WEIGHT[x.rarity]);
    picks.push(p);
    pool.splice(pool.indexOf(p), 1);
  }
  return picks;
}
