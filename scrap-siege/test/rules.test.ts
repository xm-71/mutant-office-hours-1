import { describe, expect, it } from 'vitest';
import { generateArena, isConnected } from '../src/arena';
import { ENEMIES } from '../src/enemyDefs';
import { pushCircleOutOfBox, rayBox, raySphere, type Box } from '../src/geometry';
import { FlowField, NavGrid } from '../src/navgrid';
import { computeStats, PERKS, rollPerkChoices, stackCount } from '../src/perks';
import { Rng } from '../src/rng';
import { healPrice, perkCratePrice, rollWeaponOffers } from '../src/shop';
import { buildWave, grantsPerkPick, isBossWave, waveScaling } from '../src/waves';
import { falloff, upgradeCost, weaponDamage, weaponMag, WEAPONS } from '../src/weapons';

describe('geometry', () => {
  const box: Box = { minX: 1, maxX: 2, minY: 0, maxY: 1, minZ: -0.5, maxZ: 0.5 };
  const o = { x: 0, y: 0.5, z: 0 };

  it('ray hits a box in front and misses one behind', () => {
    expect(rayBox(o, { x: 1, y: 0, z: 0 }, box)).toBeCloseTo(1);
    expect(rayBox(o, { x: -1, y: 0, z: 0 }, box)).toBe(Infinity);
    expect(rayBox({ x: 0, y: 1.5, z: 0 }, { x: 1, y: 0, z: 0 }, box)).toBe(Infinity); // over the top
  });

  it('ray hits a sphere at the near surface', () => {
    expect(raySphere(o, { x: 1, y: 0, z: 0 }, { x: 5, y: 0.5, z: 0 }, 1)).toBeCloseTo(4);
    expect(raySphere(o, { x: 0, y: 0, z: 1 }, { x: 5, y: 0.5, z: 0 }, 1)).toBe(Infinity);
  });

  it('pushes a circle out of a box', () => {
    const p = { x: 0.8, z: 0 };
    expect(pushCircleOutOfBox(p, 0.4, box)).toBe(true);
    expect(p.x).toBeCloseTo(0.6);
    const inside = { x: 1.1, z: 0 };
    pushCircleOutOfBox(inside, 0.4, box);
    expect(inside.x).toBeCloseTo(0.6);
  });
});

describe('perks and stats', () => {
  it('stack multiplicatively and ignore order', () => {
    const a = computeStats(['hollow-points', 'glass-cannon', 'hollow-points']);
    const b = computeStats(['glass-cannon', 'hollow-points', 'hollow-points']);
    expect(a.damageMult).toBeCloseTo(1.15 * 1.15 * 1.4);
    expect(b.damageMult).toBeCloseTo(a.damageMult);
    expect(a.maxHp).toBe(75);
  });

  it('never lets max HP drop below 25', () => {
    expect(computeStats(['glass-cannon', 'glass-cannon', 'glass-cannon', 'glass-cannon']).maxHp).toBe(25);
  });

  it('rolls distinct perks and respects stack limits', () => {
    const rng = new Rng(1);
    for (let i = 0; i < 200; i++) {
      const picks = rollPerkChoices(rng, ['second-wind']);
      expect(new Set(picks.map((p) => p.id)).size).toBe(picks.length);
      expect(picks.some((p) => p.id === 'second-wind')).toBe(false);
    }
  });

  it('returns fewer choices when the pool runs dry', () => {
    const maxed = PERKS.flatMap((p) => Array(p.maxStacks).fill(p.id) as string[]);
    expect(stackCount(maxed, 'sprinter')).toBe(4);
    expect(rollPerkChoices(new Rng(2), maxed)).toEqual([]);
  });
});

describe('weapons', () => {
  const stats = computeStats([]);
  it('scales damage and magazine with level', () => {
    expect(weaponDamage(WEAPONS.pistol, 1, stats)).toBe(20);
    expect(weaponDamage(WEAPONS.pistol, 3, stats)).toBeCloseTo(28);
    expect(weaponMag(WEAPONS.rifle, 2, stats)).toBe(30);
    expect(weaponMag(WEAPONS.rifle, 3, stats)).toBe(38);
  });
  it('falls off to 40% at max range', () => {
    expect(falloff(WEAPONS.shotgun, 5)).toBe(1);
    expect(falloff(WEAPONS.shotgun, WEAPONS.shotgun.range)).toBeCloseTo(0.4);
  });
  it('makes each upgrade dearer', () => {
    expect(upgradeCost(WEAPONS.smg, 2)).toBeGreaterThan(upgradeCost(WEAPONS.smg, 1));
  });
});

describe('waves', () => {
  it('puts a boss in every fifth wave', () => {
    expect(isBossWave(5)).toBe(true);
    expect(buildWave(5, new Rng(3)).spawns).toContain('behemoth');
    expect(buildWave(4, new Rng(3)).spawns).not.toContain('behemoth');
    expect(buildWave(15, new Rng(3)).spawns.filter((k) => k === 'behemoth')).toHaveLength(2);
  });
  it('only uses enemies unlocked by that wave', () => {
    for (let w = 1; w <= 4; w++) {
      for (const k of buildWave(w, new Rng(w)).spawns) expect(ENEMIES[k].minWave).toBeLessThanOrEqual(w);
    }
  });
  it('gets harder every wave', () => {
    let prev = 0;
    for (let w = 1; w <= 30; w++) {
      const spec = buildWave(w, new Rng(w));
      const threat = spec.spawns.reduce((s, k) => s + ENEMIES[k].hp, 0) * spec.hpMult;
      if (!isBossWave(w) && !isBossWave(w - 1)) expect(threat).toBeGreaterThan(prev);
      if (!isBossWave(w)) prev = threat;
    }
    expect(waveScaling(1)).toEqual({ hpMult: 1, damageMult: 1, speedMult: 1 });
  });
  it('grants perk picks after wave 2 and boss waves', () => {
    expect([1, 2, 3, 4, 5, 6, 10].map(grantsPerkPick)).toEqual([false, true, false, false, true, false, true]);
  });
});

describe('shop', () => {
  it('never offers owned weapons or the pistol', () => {
    const rng = new Rng(4);
    for (let i = 0; i < 100; i++) {
      const offers = rollWeaponOffers(rng, ['pistol', 'smg'], 3);
      expect(offers).toHaveLength(2);
      expect(offers).not.toContain('smg');
      expect(offers).not.toContain('pistol');
    }
  });
  it('raises prices', () => {
    expect(perkCratePrice(1)).toBeGreaterThan(perkCratePrice(0));
    expect(healPrice(10)).toBeGreaterThan(healPrice(1));
  });
});

describe('arena', () => {
  it('is reproducible from its seed', () => {
    expect(generateArena(1234).pieces).toEqual(generateArena(1234).pieces);
    expect(generateArena(1234).pieces).not.toEqual(generateArena(4321).pieces);
  });

  it('keeps the centre clear and every gate reachable across many seeds', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const arena = generateArena(seed);
      expect(arena.pieces.length).toBeGreaterThan(10);
      expect(isConnected(arena)).toBe(true);
      for (const p of arena.pieces) {
        const dx = Math.max(p.box.minX, 0, -p.box.maxX);
        const dz = Math.max(p.box.minZ, 0, -p.box.maxZ);
        expect(Math.hypot(dx, dz)).toBeGreaterThanOrEqual(7);
      }
    }
  });
});

describe('flow field', () => {
  it('routes around a wall instead of through it', () => {
    // Wall across the middle with a gap at the east end.
    const wall: Box = { minX: -10, maxX: 6, minY: 0, maxY: 2, minZ: -0.5, maxZ: 0.5 };
    const grid = new NavGrid(10, [wall]);
    const field = new FlowField(grid);
    field.compute(0, 5);
    const dir = { x: 0, z: 0 };
    expect(field.direction(0, -5, dir)).toBe(true);
    expect(dir.x).toBeGreaterThan(0.5); // head east toward the gap, not straight north into the wall
    // Following the field reaches the target.
    const p = { x: 0, z: -5 };
    for (let i = 0; i < 200 && Math.hypot(p.x, p.z - 5) > 1; i++) {
      field.direction(p.x, p.z, dir);
      p.x += dir.x * 0.3;
      p.z += dir.z * 0.3;
    }
    expect(Math.hypot(p.x, p.z - 5)).toBeLessThan(1);
  });
});
