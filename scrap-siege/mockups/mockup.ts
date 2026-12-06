import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { THEMES, type StyleId, type Theme } from './themes';
import { blotches, canvasTex, cracks, Kit, rng, shade, type V3 } from './kit';
import { barrel, car, container, deadTree, fence, hero, mutant, rubble, sandbags, scrapGear, shack, skyline, tires, viewmodel, type MutantKind } from './models';
import { buildOverlay } from './overlay';

const params = new URLSearchParams(location.search);
const theme = THEMES[(params.get('style') as StyleId) ?? 'dusk'] ?? THEMES.dusk;
const view = (params.get('view') ?? 'play') as 'play' | 'char' | 'enemies' | 'shop';
document.body.className = `theme-${theme.id} view-${view}`;

const W = window.innerWidth;
const H = window.innerHeight;
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(W, H);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = theme.exposure;
document.getElementById('app')!.append(renderer.domElement);

const kit = new Kit(theme);
const scene = new THREE.Scene();
scene.fog = new THREE.Fog(theme.fog.color, theme.fog.near, theme.fog.far);
const camera = new THREE.PerspectiveCamera(view === 'char' ? 38 : view === 'enemies' ? 52 : 66, W / H, 0.03, 600);
scene.add(camera);

// ---------------------------------------------------------------- sky

function sky(t: Theme): THREE.Mesh {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      top: { value: new THREE.Color(t.sky.top) }, horizon: { value: new THREE.Color(t.sky.horizon) }, bottom: { value: new THREE.Color(t.sky.bottom) },
      sunDir: { value: t.sky.sunDir }, sunColor: { value: new THREE.Color(t.sky.sunColor) }, sunSharp: { value: t.sky.sunSharp },
      stars: { value: t.sky.stars ? 1 : 0 }, bands: { value: t.sky.bands },
    },
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position = p.xyww; }`,
    fragmentShader: `
      uniform vec3 top, horizon, bottom, sunColor, sunDir; uniform float sunSharp, stars, bands; varying vec3 vDir;
      float hash(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,37.719)))*43758.5453); }
      void main(){
        vec3 d = normalize(vDir); float h = d.y;
        float k = h > 0.0 ? pow(h, 0.55) : pow(-h, 0.4);
        if (bands > 0.0) k = floor(k * bands + 0.5) / bands;
        vec3 c = h > 0.0 ? mix(horizon, top, k) : mix(horizon, bottom, k);
        float s = max(dot(d, normalize(sunDir)), 0.0);
        float disc = pow(s, sunSharp);
        if (bands > 0.0) disc = step(0.9985, s) + step(0.993, s) * 0.35;
        c += sunColor * (disc * 3.0 + pow(s, 12.0) * 0.35 + pow(s, 3.0) * 0.12 * (1.0 - bands * 0.1));
        if (stars > 0.5 && h > 0.05) { vec3 g = floor(d * 380.0); float st = step(0.9965, hash(g)); c += vec3(st) * (0.6 + 0.4 * hash(g + 1.0)) * smoothstep(0.05, 0.4, h); }
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(500, 32, 16), mat);
  m.renderOrder = -1;
  return m;
}
scene.add(sky(theme));

// Comic clouds: flat outlined puffs.
if (theme.toon) {
  const r = rng(12);
  for (let i = 0; i < 9; i++) {
    const a = r.range(-1.4, 1.4);
    const c = new THREE.Group();
    for (let k = 0; k < 5; k++) {
      const p = kit.mesh(new THREE.SphereGeometry(r.range(5, 9), 14, 10), kit.mat('#fff8e7'), [k * 6 - 12, r.range(-1, 2), 0], { outline: 0.6, shadow: false });
      p.scale.z = 0.4;
      c.add(p);
    }
    c.position.set(Math.sin(a) * 260, r.range(55, 120), -Math.cos(a) * 260);
    c.lookAt(0, c.position.y, 0);
    scene.add(c);
  }
}

// ---------------------------------------------------------------- ground & light

const groundTex = canvasTex(1024, (g, s) => {
  const r = rng(3);
  g.fillStyle = theme.p.ground;
  g.fillRect(0, 0, s, s);
  if (theme.toon) {
    blotches(g, s, theme.p.ground2, 14, 60, 160, 0.7, r.next);
    cracks(g, s, theme.outline, 14, 5, r.next);
    g.strokeStyle = shade(theme.p.ground2, -0.2);
    g.lineWidth = 3;
    for (let i = 0; i < 160; i++) {
      const x = r.next() * s, y = r.next() * s;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + 14, y - 8); g.stroke();
    }
    return;
  }
  blotches(g, s, theme.p.ground2, 90, 30, 140, 0.35, r.next);
  blotches(g, s, shade(theme.p.ground, 0.18), 70, 20, 90, 0.22, r.next);
  blotches(g, s, shade(theme.p.ground2, -0.4), 2500, 1, 3, 0.5, r.next);
  blotches(g, s, shade(theme.p.ground, 0.3), 1800, 1, 2.5, 0.45, r.next);
  cracks(g, s, shade(theme.p.ground2, -0.45), 40, 2, r.next);
  // Tyre tracks.
  g.globalAlpha = 0.18;
  g.strokeStyle = shade(theme.p.ground2, -0.3);
  g.lineWidth = 26;
  for (const off of [0, 70]) { g.beginPath(); g.moveTo(-50, 300 + off); g.bezierCurveTo(300, 200 + off, 700, 600 + off, 1100, 420 + off); g.stroke(); }
  g.globalAlpha = 1;
}, 14);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), kit.mat(theme.p.ground, { rough: theme.id === 'toxic' ? 0.75 : 0.95, map: groundTex, bump: theme.toon ? undefined : groundTex, bumpScale: 1.5 }));
if (theme.toon) (ground.material as THREE.MeshToonMaterial).map = groundTex;
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

scene.add(new THREE.HemisphereLight(theme.hemi.sky, theme.hemi.ground, theme.hemi.intensity));
const sun = new THREE.DirectionalLight(theme.sun.color, theme.sun.intensity);
sun.position.copy(theme.sky.sunDir).multiplyScalar(60);
if (theme.id === 'comic') sun.position.set(40, 50, 25);
if (theme.id === 'toxic') sun.position.set(30, 45, -40);
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
sun.shadow.camera.left = sun.shadow.camera.bottom = -45;
sun.shadow.camera.right = sun.shadow.camera.top = 45;
sun.shadow.camera.far = 200;
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.03;
scene.add(sun);
if (theme.fill.intensity > 0) {
  const fill = new THREE.DirectionalLight(theme.fill.color, theme.fill.intensity);
  fill.position.set(-5, 12, 30);
  scene.add(fill);
}

// ---------------------------------------------------------------- set dressing

const place = (o: THREE.Object3D, x: number, z: number, ry = 0, y = 0) => {
  o.position.set(x, y, z);
  o.rotation.y = ry;
  scene.add(o);
  return o;
};

scene.add(skyline(kit));
const clearZone = (x: number, z: number) => (view === 'enemies' && Math.abs(x) < 9 && z > -22 && z < 1) || (view === 'char' && Math.abs(x) < 4 && z > -6 && z < 3);
const prop = (make: () => THREE.Object3D, x: number, z: number, ry = 0) => { if (!clearZone(x, z)) place(make(), x, z, ry); };

prop(() => container(kit, theme.p.containers[0], 1), -8.5, -15, 0.25);
prop(() => container(kit, theme.p.containers[1], 2), -11.5, -22, 1.4);
const stacked = container(kit, theme.p.containers[2], 3);
if (!clearZone(-11, -15)) place(stacked, -9.2, -15.4, 0.15, 2.6);
prop(() => car(kit), 5.6, -9, -0.5);
prop(() => sandbags(kit, 4), -4.2, -3.4, 0.25);
prop(() => tires(kit), -5.2, -6.5);
prop(() => shack(kit, theme.p.neon ? 'SCRAP' : null), 11, -27, -0.35);
prop(() => fence(kit, 12), 16, -14, 1.3);
prop(() => fence(kit, 10), -18, -9, 1.6);
prop(() => deadTree(kit), -14, -31, 0);
prop(() => rubble(kit, 4, 14, 3), 3, -18);
prop(() => rubble(kit, 8, 10, 2.5), -4, -26);
prop(() => rubble(kit, 9, 8, 2), 9, -4);
const barrelSpots: [number, number, boolean][] = [[3.2, -6.5, false], [3.9, -7.2, true], [-4.4, -20, false], [-3.6, -19.4, true], [12.5, -18, false], [-6.5, -11.5, false]];
for (const [x, z, glow] of barrelSpots) prop(() => barrel(kit, glow && theme.id === 'toxic'), x, z, x);
for (const [x, z] of [[0.7, -3.4], [1.5, -4.0], [-0.9, -4.4], [2.4, -9]] as [number, number][]) {
  if (clearZone(x, z)) continue;
  const gear = scrapGear(kit);
  gear.position.set(x, 0.25, z);
  gear.rotation.set(0.3, x, 0.2);
  scene.add(gear);
}

// Toxic puddles & fire barrels.
if (theme.p.puddle) {
  const r = rng(77);
  for (const [x, z, s] of [[-7.5, -7, 2.0], [6.5, -12, 2.4], [-7, -27, 2.6], [1.5, -24, 1.6]] as [number, number, number][]) {
    if (clearZone(x, z)) continue;
    const p = new THREE.Mesh(new THREE.CircleGeometry(s, 28), kit.glow(theme.p.puddle, 1.0));
    p.rotation.x = -Math.PI / 2;
    p.position.set(x, 0.02, z);
    p.scale.set(1, r.range(0.6, 1), 1);
    scene.add(p);
    const l = new THREE.PointLight(theme.p.puddle, 14, s * 5, 2);
    l.position.set(x, 0.8, z);
    scene.add(l);
  }
}
if (theme.id !== 'comic') {
  const fx = -6.5, fz = -11.5;
  if (!clearZone(fx, fz)) {
    const fire = new THREE.PointLight(theme.p.fire, theme.id === 'toxic' ? 30 : 12, 12, 2);
    fire.position.set(fx, 1.6, fz);
    scene.add(fire);
    for (let i = 0; i < 5; i++) scene.add(kit.sprite(i % 2 ? theme.p.fire : '#ffd27a', 0.6 + i * 0.12, [fx + (i - 2) * 0.06, 1.25 + i * 0.12, fz], 0.8));
  }
}

// Floating particles: dust, spores.
{
  const r = rng(5);
  const n = theme.toon ? 0 : 500;
  const pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) pos.set([r.range(-15, 15), r.range(0.2, 6), r.range(-30, 3)], i * 3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const pts = new THREE.Points(geo, new THREE.PointsMaterial({ map: kit.glowTex, color: new THREE.Color(theme.p.particles).multiplyScalar(theme.id === 'toxic' ? 2 : 1), size: theme.id === 'toxic' ? 0.09 : 0.06, transparent: true, opacity: 0.7, depthWrite: false, blending: THREE.AdditiveBlending }));
  scene.add(pts);
}

// ---------------------------------------------------------------- enemies

interface Placed { kind: MutantKind; obj: THREE.Group; label: string; }
const enemies: Placed[] = [];
const spawn = (kind: MutantKind, x: number, z: number, faceCam = true, seed = 1, label = '') => {
  const m = mutant(kit, kind, seed);
  m.position.set(x, 0, z);
  if (faceCam) m.rotation.y = Math.atan2(0 - x, 2 - z);
  scene.add(m);
  enemies.push({ kind, obj: m, label });
  return m;
};

const textSprite = (text: string, color: string, size: number, pos: V3, rot = -0.12) => {
  const tex = canvasTex(512, (g) => {
    g.clearRect(0, 0, 512, 512);
    g.translate(256, 256);
    g.rotate(rot);
    g.font = '150px Bangers, Impact, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    g.lineWidth = 26;
    g.strokeStyle = theme.outline;
    g.strokeText(text, 0, 0);
    g.fillStyle = color;
    g.fillText(text, 0, 0);
  });
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, fog: false }));
  s.position.set(...pos);
  s.scale.setScalar(size);
  return s;
};

function explosion(x: number, z: number, scale = 1) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  if (theme.toon) {
    const star = new THREE.Shape();
    const pts = 14;
    for (let i = 0; i <= pts * 2; i++) {
      const a = (i / (pts * 2)) * Math.PI * 2;
      const rr = i % 2 ? 1.2 : 2.3 + (i % 4 === 0 ? 0.5 : 0);
      const px = Math.cos(a) * rr, py = Math.sin(a) * rr;
      if (i === 0) star.moveTo(px, py); else star.lineTo(px, py);
    }
    const outer = new THREE.Mesh(new THREE.ShapeGeometry(star), new THREE.MeshBasicMaterial({ color: '#ffd23f', fog: false }));
    const inner = new THREE.Mesh(new THREE.ShapeGeometry(star), new THREE.MeshBasicMaterial({ color: '#ff5a1f', fog: false }));
    inner.scale.setScalar(0.55);
    inner.position.z = 0.02;
    const ink = new THREE.Mesh(new THREE.ShapeGeometry(star), new THREE.MeshBasicMaterial({ color: theme.outline, fog: false }));
    ink.scale.setScalar(1.08);
    ink.position.z = -0.02;
    const burst = new THREE.Group();
    burst.add(ink, outer, inner);
    burst.position.y = 2;
    burst.scale.setScalar(scale);
    burst.lookAt(camera.position.clone().setY(2));
    g.add(burst);
    g.add(textSprite('KA-BOOM!', '#fff36a', 5 * scale, [0, 4.2, 0.5], 0.1));
    for (let i = 0; i < 6; i++) {
      const puff = kit.mesh(new THREE.SphereGeometry(0.6 + i * 0.1, 12, 10), kit.mat('#9a8aa0'), [(i - 2.5) * 0.7, 0.5 + (i % 3) * 0.6, -0.8], { outline: 0.06 });
      g.add(puff);
    }
  } else {
    const r = rng(8);
    const smoke = kit.mat(theme.p.smoke, { rough: 1, transparent: true, opacity: 0.85 });
    for (let i = 0; i < 14; i++) {
      const s = kit.mesh(new THREE.SphereGeometry(r.range(0.6, 1.3) * scale, 14, 10), smoke, [r.range(-1.2, 1.2), r.range(1.8, 4.5) * scale, r.range(-1.2, 0.5)], { shadow: false });
      g.add(s);
    }
    for (let i = 0; i < 12; i++) g.add(kit.sprite(i % 3 === 0 ? '#fff0b0' : theme.p.fire, r.range(1.5, 3.4) * scale, [r.range(-0.9, 0.9), r.range(0.5, 2.6) * scale, r.range(-0.5, 0.8)], 0.85));
    g.add(kit.sprite('#ffffff', 2.2 * scale, [0, 1.2, 0.4], 0.9));
    for (let i = 0; i < 14; i++) {
      const d = kit.mesh(new THREE.BoxGeometry(0.12, 0.08, 0.16), kit.mat('#2a2522', { metal: 0.6 }), [r.range(-3, 3), r.range(0.8, 5), r.range(-2, 2)]);
      d.rotation.set(r.next() * 3, r.next() * 3, 0);
      g.add(d);
      g.add(kit.sprite(theme.p.fire, 0.25, [d.position.x, d.position.y, d.position.z], 0.9));
    }
    const l = new THREE.PointLight(theme.p.fire, 220 * scale, 30, 2);
    l.position.set(0, 2, 0.8);
    g.add(l);
    const scorch = new THREE.Mesh(new THREE.CircleGeometry(3 * scale, 24), new THREE.MeshBasicMaterial({ color: '#000', transparent: true, opacity: 0.5, depthWrite: false }));
    scorch.rotation.x = -Math.PI / 2;
    scorch.position.y = 0.03;
    g.add(scorch);
  }
  scene.add(g);
}

function bloodBurst(at: THREE.Vector3, toward: THREE.Vector3) {
  const r = rng(13);
  const dir = toward.clone().sub(at).normalize().multiplyScalar(-1);
  const mat = theme.id === 'toxic' ? kit.glow(theme.p.blood, 2) : kit.mat(theme.p.blood, { rough: 0.3 });
  for (let i = 0; i < 22; i++) {
    const t = r.range(0.05, 0.9);
    const p = at.clone().addScaledVector(dir, t).add(new THREE.Vector3(r.range(-0.25, 0.25) * t, r.range(-0.15, 0.3) * t, r.range(-0.25, 0.25) * t));
    const d = kit.mesh(new THREE.SphereGeometry(r.range(0.015, 0.045), 8, 6), mat, [p.x, p.y, p.z], { outline: 0.008, shadow: false });
    d.scale.set(1, 1, 1.8);
    scene.add(d);
  }
  if (theme.id === 'toxic') scene.add(kit.sprite(theme.p.blood, 1, [at.x, at.y, at.z], 0.6));
}

// ---------------------------------------------------------------- views

let hitTarget: THREE.Vector3 | null = null;
if (view === 'play' || view === 'shop') {
  camera.position.set(0, 1.62, 2);
  camera.lookAt(0.4, 1.3, -12);
  spawn('ghoul', -0.5, -5.4, true, 1);
  spawn('ghoul', 2.3, -9.6, true, 2);
  spawn('ghoul', -3.8, -12.5, true, 3);
  spawn('spitter', -6.2, -15, true, 4);
  spawn('boomer', -2.5, -8.6, true, 5);
  spawn('brute', 3.6, -14.5, true, 6);
  const boss = spawn('behemoth', -9, -44, true, 7);
  boss.rotation.y += 0.3;
  explosion(8.2, -16, 1);
  hitTarget = new THREE.Vector3(-0.5 + 0.06, 1.6, -5.4 + 0.35);
  // Acid glob mid-flight from the spitter.
  const glob = kit.mesh(new THREE.SphereGeometry(0.14, 12, 10), kit.glow(theme.p.acid, theme.toon ? 1 : 3), [-4.8, 2.2, -11.5], { outline: 0.015 });
  scene.add(glob);
  if (!theme.toon) scene.add(kit.sprite(theme.p.acid, 0.9, [-4.8, 2.2, -11.5], 0.6));
  for (let i = 1; i < 6; i++) scene.add(kit.sprite(theme.p.acid, 0.3 - i * 0.04, [-4.8 - i * 0.2, 2.2 + i * 0.06, -11.5 - i * 0.55], theme.toon ? 0.9 : 0.5, !theme.toon));
} else if (view === 'enemies') {
  camera.position.set(0, 1.9, 3.2);
  camera.lookAt(0, 1.9, -10);
  spawn('ghoul', -4.6, -6.5, true, 1, 'Ghoul');
  spawn('spitter', -2.2, -6.8, true, 4, 'Spitter');
  spawn('boomer', 0.2, -6.4, true, 5, 'Boomer');
  spawn('brute', 3.4, -7.6, true, 6, 'Brute');
  const boss = spawn('behemoth', 0.8, -17, true, 7, 'Behemoth');
  boss.rotation.y -= 0.25;
} else {
  const h = hero(kit);
  h.position.set(0, 0, -3);
  h.rotation.y = 0.45;
  scene.add(h);
  camera.position.set(1.2, 1.25, 1.4);
  camera.lookAt(-0.05, 1.05, -3);
  spawn('ghoul', -6, -16, true, 2);
  spawn('brute', 5, -22, true, 6);
}

// Showcase views get a front key light so subjects aren't pure silhouettes.
if ((view === 'char' || view === 'enemies') && !theme.toon) {
  const key = new THREE.DirectionalLight(theme.id === 'toxic' ? '#cfe8ff' : '#ffcf9a', theme.id === 'toxic' ? 1.1 : 3.2);
  key.position.copy(camera.position).add(new THREE.Vector3(3, 4, 2));
  key.target.position.set(0, 1, view === 'char' ? -3 : -8);
  scene.add(key, key.target);
}

// Rad Diver's helmet lamp.
if (theme.id === 'toxic' && view !== 'char') {
  const lamp = new THREE.SpotLight('#e8fff0', 280, 50, 0.42, 0.6, 1.3);
  lamp.position.set(0.3, 2.2, 2.2);
  lamp.target.position.set(-0.5, 0.8, -12);
  scene.add(lamp, lamp.target);
}

// First-person arms + effects.
if (view === 'play') {
  const vm = viewmodel(kit);
  if (params.has('vmdebug')) { vm.group.children[0].visible = false; }
  camera.add(vm.group);
  camera.updateMatrixWorld(true);
  const muzzle = vm.muzzle.getWorldPosition(new THREE.Vector3());
  const flashCol = theme.p.flash;
  if (theme.toon) {
    const star = new THREE.Shape();
    for (let i = 0; i <= 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const rr = i % 2 ? 0.05 : 0.13;
      if (i === 0) star.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); else star.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    const f = new THREE.Mesh(new THREE.ShapeGeometry(star), new THREE.MeshBasicMaterial({ color: '#ffe23f', side: THREE.DoubleSide }));
    const ink = new THREE.Mesh(new THREE.ShapeGeometry(star), new THREE.MeshBasicMaterial({ color: theme.outline, side: THREE.DoubleSide }));
    ink.scale.setScalar(1.15);
    ink.position.z = -0.001;
    const fl = new THREE.Group();
    fl.add(ink, f);
    vm.muzzle.add(fl);
    fl.position.z = -0.05;
    const blam = textSprite('BLAM!', '#fff36a', 0.3, [0.42, -0.02, -0.95], -0.15);
    camera.add(blam);
  } else {
    vm.muzzle.add(kit.sprite(flashCol, theme.id === 'toxic' ? 0.26 : 0.34, [0, 0, -0.06], 1));
    vm.muzzle.add(kit.sprite('#ffffff', 0.16, [0, 0, -0.03], 1));
    for (let i = 0; i < 3; i++) {
      const s = kit.sprite(flashCol, 0.22, [0, 0, -0.12 - i * 0.07], 0.8);
      s.scale.set(0.12, 0.12, 1);
      vm.muzzle.add(s);
    }
  }
  const ml = new THREE.PointLight(flashCol, 2, 6, 2);
  ml.position.copy(muzzle).add(new THREE.Vector3(0, 0, -0.6));
  scene.add(ml);
  // Ejected casing.
  const casing = kit.mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.035, 8), kit.mat('#c9a040', { metal: 1, rough: 0.25 }), [0.26, -0.08, -0.5], { outline: 0.004 });
  casing.rotation.set(0.6, 0.2, 1.1);
  camera.add(casing);
  if (hitTarget) {
    const d = hitTarget.clone().sub(muzzle);
    const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, d.length() * 0.85, 6), kit.toon ? new THREE.MeshBasicMaterial({ color: '#fff36a' }) : kit.glow(theme.p.tracer, theme.id === 'toxic' ? 2 : 3.5));
    tr.position.copy(muzzle).addScaledVector(d, 0.5);
    tr.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize());
    scene.add(tr);
    bloodBurst(hitTarget, muzzle);
  }
}

kit.addOutlines(scene);

// ---------------------------------------------------------------- post

const composer = new EffectComposer(renderer);
composer.setPixelRatio(1);
composer.setSize(W, H);
composer.addPass(new RenderPass(scene, camera));
if (theme.bloom.strength > 0) composer.addPass(new UnrealBloomPass(new THREE.Vector2(W, H), theme.bloom.strength, theme.bloom.radius, theme.bloom.threshold));
composer.addPass(new OutputPass());
const G = theme.grade;
const grade = new ShaderPass({
  uniforms: {
    tDiffuse: { value: null }, res: { value: new THREE.Vector2(W, H) }, tint: { value: new THREE.Vector3(...G.tint) },
    contrast: { value: G.contrast }, saturation: { value: G.saturation }, vignette: { value: G.vignette }, grain: { value: G.grain },
    scan: { value: G.scan }, halftone: { value: G.halftone }, lift: { value: G.lift },
  },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform vec2 res; uniform vec3 tint; uniform float contrast, saturation, vignette, grain, scan, halftone, lift; varying vec2 vUv;
    void main(){
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      float l = dot(c, vec3(0.299, 0.587, 0.114));
      c = mix(vec3(l), c, saturation);
      c = (c - 0.5) * contrast + 0.5;
      c = c * tint + lift;
      if (halftone > 0.0) {
        vec2 p = vUv * res;
        p = mat2(0.7071, -0.7071, 0.7071, 0.7071) * p / 7.0;
        vec2 f = fract(p) - 0.5;
        float lum = dot(c, vec3(0.3, 0.59, 0.11));
        float rad = clamp((0.62 - lum) * 0.95, 0.0, 0.5);
        float dotMask = 1.0 - smoothstep(rad - 0.06, rad + 0.02, length(f));
        c = mix(c, c * 0.55, dotMask * halftone);
      }
      if (scan > 0.0) c *= 1.0 - scan * (0.5 + 0.5 * sin(vUv.y * res.y * 3.14159));
      vec2 q = vUv - 0.5;
      c *= 1.0 - vignette * dot(q, q) * 2.0;
      float n = fract(sin(dot(vUv * res, vec2(12.9898, 78.233))) * 43758.5453);
      c += (n - 0.5) * grain;
      gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
    }`,
});
composer.addPass(grade);

// ---------------------------------------------------------------- render

async function main() {
  await document.fonts.ready;
  composer.render();
  const project = (o: THREE.Object3D, y: number) => {
    const p = o.position.clone().setY(y).project(camera);
    return { x: ((p.x + 1) / 2) * W, y: ((1 - p.y) / 2) * H };
  };
  buildOverlay(theme, view, {
    damageAt: hitTarget ? project(new THREE.Object3D().translateX(hitTarget.x).translateZ(hitTarget.z), hitTarget.y + 0.35) : null,
    labels: enemies.filter((e) => e.label).map((e) => ({ text: e.label, kind: e.kind, ...project(e.obj, e.kind === 'behemoth' ? 5.4 : -0.15) })),
  });
  composer.render();
  (window as unknown as { __ready: boolean }).__ready = true;
}
void main();
