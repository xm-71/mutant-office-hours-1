import { Game } from './game';
import type { Quality } from './world';

const params = new URLSearchParams(location.search);
const rawSeed = Number(params.get('seed'));
const seedParam = params.has('seed') && Number.isFinite(rawSeed) ? rawSeed >>> 0 : undefined;
const touch = window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
document.body.classList.toggle('touch', touch);

const quality: Quality = touch
  ? { touch, pixelRatioCap: 1.5, shadowMapSize: 1024, maxAlive: 18, particleBudget: 220, antialias: false }
  : { touch, pixelRatioCap: 2, shadowMapSize: 2048, maxAlive: 28, particleBudget: 500, antialias: true };

try {
  const game = new Game(quality, params.has('debug'), seedParam);
  if (params.has('debug')) (window as unknown as { game: Game }).game = game;
} catch (err) {
  console.error(err);
  const loading = document.querySelector('#screen-loading .loading');
  if (loading) loading.textContent = `Couldn't start: ${err instanceof Error ? err.message : String(err)}`;
}
