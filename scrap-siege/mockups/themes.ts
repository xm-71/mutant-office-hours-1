import * as THREE from 'three';

export type StyleId = 'dusk' | 'toxic' | 'comic';

export interface Theme {
  id: StyleId;
  name: string;
  toon: boolean;
  sky: { top: string; horizon: string; bottom: string; sunDir: THREE.Vector3; sunColor: string; sunSharp: number; stars: boolean; bands: number };
  fog: { color: string; near: number; far: number };
  sun: { color: string; intensity: number };
  hemi: { sky: string; ground: string; intensity: number };
  fill: { color: string; intensity: number };
  exposure: number;
  bloom: { strength: number; radius: number; threshold: number };
  grade: { tint: [number, number, number]; contrast: number; saturation: number; vignette: number; grain: number; scan: number; halftone: number; lift: number };
  outline: string;
  p: {
    ground: string; ground2: string; concrete: string; rust: string; metal: string; containers: string[]; car: string; sandbag: string;
    barrel: string; wood: string; skin: Record<'ghoul' | 'spitter' | 'boomer' | 'brute' | 'behemoth', string>; cloth: string;
    eye: string; acid: string; boomerGlow: string; blood: string; scrap: string; tracer: string; flash: string; fire: string; smoke: string;
    particles: string; puddle: string | null; neon: string | null;
  };
  player: { title: string; tagline: string; suit: string; suit2: string; glove: string; accent: string; skin: string; glow: string };
}

export const THEMES: Record<StyleId, Theme> = {
  dusk: {
    id: 'dusk',
    name: 'Dust & Rust',
    toon: false,
    sky: { top: '#2b3150', horizon: '#f08a4b', bottom: '#4a2e22', sunDir: new THREE.Vector3(-0.35, 0.07, -1).normalize(), sunColor: '#ffb070', sunSharp: 900, stars: false, bands: 0 },
    fog: { color: '#b87650', near: 12, far: 125 },
    sun: { color: '#ffb47a', intensity: 3.4 },
    hemi: { sky: '#8f9fc4', ground: '#5a3b28', intensity: 0.95 },
    fill: { color: '#9fb2d8', intensity: 1.1 },
    exposure: 1.05,
    bloom: { strength: 0.5, radius: 0.65, threshold: 0.8 },
    grade: { tint: [1.04, 0.98, 0.9], contrast: 1.1, saturation: 0.88, vignette: 0.5, grain: 0.07, scan: 0, halftone: 0, lift: 0.01 },
    outline: '#000',
    p: {
      ground: '#9c744f', ground2: '#6f5038', concrete: '#8a7f73', rust: '#7b4429', metal: '#5c5a56', containers: ['#7a3a26', '#3c5a5e', '#8a6a2a'],
      car: '#6b6f5c', sandbag: '#a28c6c', barrel: '#8a2d1e', wood: '#5e4630',
      skin: { ghoul: '#8d9070', spitter: '#7d9655', boomer: '#a98a68', brute: '#7d5c4a', behemoth: '#5e4038' }, cloth: '#3f362e',
      eye: '#ffcf6a', acid: '#b4ff4a', boomerGlow: '#ff9a3a', blood: '#5a0f0a', scrap: '#ffc65a', tracer: '#ffe0a0', flash: '#ffc070', fire: '#ff8a2a', smoke: '#3a302a',
      particles: '#ffdcb0', puddle: null, neon: null,
    },
    player: { title: 'The Scavenger', tagline: 'Duster coat, gas mask, a rifle held together with wire.', suit: '#7a5b3e', suit2: '#4e3f31', glove: '#6b4a30', accent: '#c8a06a', skin: '#b08060', glow: '#ffb35c' },
  },
  toxic: {
    id: 'toxic',
    name: 'Rad Glow',
    toon: false,
    sky: { top: '#03050b', horizon: '#173826', bottom: '#04060a', sunDir: new THREE.Vector3(0.45, 0.32, -1).normalize(), sunColor: '#9fc4d8', sunSharp: 3000, stars: true, bands: 0 },
    fog: { color: '#0f2418', near: 9, far: 85 },
    sun: { color: '#7aa8c0', intensity: 0.9 },
    hemi: { sky: '#2c5a60', ground: '#0c2014', intensity: 0.9 },
    fill: { color: '#4aa070', intensity: 1.3 },
    exposure: 1.15,
    bloom: { strength: 0.65, radius: 0.55, threshold: 0.55 },
    grade: { tint: [0.92, 1.05, 0.96], contrast: 1.15, saturation: 1.12, vignette: 0.65, grain: 0.045, scan: 0.05, halftone: 0, lift: 0.0 },
    outline: '#000',
    p: {
      ground: '#3a4034', ground2: '#22281f', concrete: '#4c5250', rust: '#4e3424', metal: '#3c4044', containers: ['#3a2f4a', '#24434a', '#4a3a22'],
      car: '#3a4446', sandbag: '#5a5446', barrel: '#d4b020', wood: '#3a2e24',
      skin: { ghoul: '#6a7a62', spitter: '#5a7a4a', boomer: '#7a7a52', brute: '#5a4a48', behemoth: '#3e3236' }, cloth: '#2a2630',
      eye: '#7dff4a', acid: '#7dff4a', boomerGlow: '#c8ff3a', blood: '#3cff6a', scrap: '#ffd84a', tracer: '#a8ffd0', flash: '#d8ffb0', fire: '#ff6a2a', smoke: '#1e2a22',
      particles: '#8aff9a', puddle: '#5cff6a', neon: '#ff3df0',
    },
    player: { title: 'The Rad Diver', tagline: 'Sealed hazmat suit, glowing visor, Geiger counter always ticking.', suit: '#c9a020', suit2: '#2a2a2a', glove: '#1a1a1a', accent: '#6aff9a', skin: '#c9a020', glow: '#6aff9a' },
  },
  comic: {
    id: 'comic',
    name: 'Ink Blast',
    toon: true,
    sky: { top: '#2a9db0', horizon: '#ffd166', bottom: '#e07a4a', sunDir: new THREE.Vector3(0.55, 0.3, -1).normalize(), sunColor: '#fff6c8', sunSharp: 400, stars: false, bands: 7 },
    fog: { color: '#f2b766', near: 35, far: 160 },
    sun: { color: '#fff2d6', intensity: 3.2 },
    hemi: { sky: '#a8e4ff', ground: '#c0603a', intensity: 1.2 },
    fill: { color: '#ffffff', intensity: 0 },
    exposure: 1.0,
    bloom: { strength: 0.2, radius: 0.4, threshold: 0.95 },
    grade: { tint: [1, 1, 1], contrast: 1.1, saturation: 1.25, vignette: 0.25, grain: 0, scan: 0, halftone: 1, lift: 0 },
    outline: '#160d1c',
    p: {
      ground: '#e3a868', ground2: '#c98550', concrete: '#b8a89a', rust: '#c0603a', metal: '#7d8a99', containers: ['#e63946', '#2a9d8f', '#f4a261'],
      car: '#457b9d', sandbag: '#e9c98f', barrel: '#ef476f', wood: '#8d5a3b',
      skin: { ghoul: '#8fc07a', spitter: '#b8e986', boomer: '#f2c75c', brute: '#a86b4a', behemoth: '#7a4a5a' }, cloth: '#6d597a',
      eye: '#fff36a', acid: '#9dff3a', boomerGlow: '#ff7a1a', blood: '#c1121f', scrap: '#ffd23f', tracer: '#fff36a', flash: '#ffe23f', fire: '#ff7a1a', smoke: '#5a4a5a',
      particles: '#ffffff', puddle: null, neon: null,
    },
    player: { title: 'The Scrapper', tagline: 'Spiked shoulder, bandana mask, one huge salvaged gauntlet.', suit: '#264653', suit2: '#e9c46a', glove: '#e76f51', accent: '#ffd23f', skin: '#d99a6c', glow: '#ffd23f' },
  },
};
