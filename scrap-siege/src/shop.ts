import type { Rng } from './rng';
import { WEAPON_ORDER, WEAPONS, type WeaponId } from './weapons';

export const REROLL_PRICE = 10;

export function healPrice(wave: number): number {
  return 20 + wave * 3;
}

/** Price of the next perk crate; each purchase in a run makes the next one dearer. */
export function perkCratePrice(bought: number): number {
  return Math.round(70 * Math.pow(1.5, bought));
}

/** Two weapons the player doesn't own, cheaper ones likelier early on. */
export function rollWeaponOffers(rng: Rng, owned: readonly WeaponId[], wave: number): WeaponId[] {
  const pool = WEAPON_ORDER.filter((id) => id !== 'pistol' && !owned.includes(id));
  const picks: WeaponId[] = [];
  while (picks.length < 2 && pool.length) {
    const id = rng.weighted(pool, (w) => 1 + wave / Math.max(1, WEAPONS[w].price / 40));
    picks.push(id);
    pool.splice(pool.indexOf(id), 1);
  }
  return picks;
}
