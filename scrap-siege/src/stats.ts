/** Everything perks can change about the player. Weapons read from this when firing. */
export interface PlayerStats {
  maxHp: number;
  damageMult: number;
  fireRateMult: number;
  reloadSpeedMult: number;
  magMult: number;
  moveSpeedMult: number;
  scrapMult: number;
  pickupRadius: number;
  critChance: number;
  healOnKill: number;
  pierce: number;
  explodeOnKillChance: number;
  freeShotChance: number;
  dashCooldownMult: number;
  damageTakenMult: number;
  secondWind: boolean;
}

export function baseStats(): PlayerStats {
  return {
    maxHp: 100,
    damageMult: 1,
    fireRateMult: 1,
    reloadSpeedMult: 1,
    magMult: 1,
    moveSpeedMult: 1,
    scrapMult: 1,
    pickupRadius: 3,
    critChance: 0.05,
    healOnKill: 0,
    pierce: 0,
    explodeOnKillChance: 0,
    freeShotChance: 0,
    dashCooldownMult: 1,
    damageTakenMult: 1,
    secondWind: false,
  };
}
