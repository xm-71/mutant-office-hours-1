import * as THREE from 'three';
import { generateArena } from './arena';
import { Sfx } from './audio';
import { Effects } from './effects';
import { EnemyManager, type Enemy, type EnemyHost } from './enemies';
import { ENEMIES, type EnemyKind } from './enemyDefs';
import { pushCircleOutOfBox, rayBox, type Vec3 } from './geometry';
import { Hud, renderCards, type CardSpec } from './hud';
import { Input } from './input';
import { FlowField } from './navgrid';
import { computeStats, perkById, rollPerkChoices, stackCount } from './perks';
import { EYE_HEIGHT, Player } from './player';
import { randomSeed, Rng } from './rng';
import { healPrice, perkCratePrice, REROLL_PRICE, rollWeaponOffers } from './shop';
import type { PlayerStats } from './stats';
import { buildWave, grantsPerkPick, type WaveSpec } from './waves';
import {
  falloff, MAX_WEAPON_LEVEL, MAX_WEAPON_SLOTS, upgradeCost, WEAPON_ORDER, WEAPONS,
  weaponDamage, weaponInterval, weaponMag, weaponReload, type WeaponId, type WeaponState,
} from './weapons';
import { World, type Quality } from './world';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { INK, inkedMesh, starShape } from './toon';
import { gunWithArms, heroModel } from './toonModels';
import type { WordKind } from './hud';

type Phase = 'title' | 'playing' | 'paused' | 'perks' | 'shop' | 'over';

interface PendingBlast {
  x: number;
  z: number;
  radius: number;
  damage: number;
  source: 'boomer' | 'barrel' | 'volatile';
  delay: number;
}

const BEST_KEY = 'scrap-siege-best';
const KILL_COLORS: Record<EnemyKind, string> = { ghoul: '#8fc07a', spitter: '#9dff3a', boomer: '#ff7a1a', brute: '#a86b4a', behemoth: '#7a4a5a' };
const KILL_WORDS = ['POW!', 'WHAM!', 'SPLAT!', 'BONK!', 'CRUNCH!', 'THWACK!', 'KRAK!'];

/**
 * Final pass: tone map to the screen, then the comic grade (punchier colour plus
 * halftone dots that fill in the shadows). One full-screen pass for all of it.
 */
const HALFTONE = {
  uniforms: { tDiffuse: { value: null }, res: { value: new THREE.Vector2(1, 1) }, toneMappingExposure: { value: 1 } },
  vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform vec2 res; varying vec2 vUv;
    void main(){
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      #ifdef TONE_MAPPING
      c = toneMapping(c);
      #endif
      c = linearToOutputTexel(vec4(c, 1.0)).rgb;
      float l = dot(c, vec3(0.299, 0.587, 0.114));
      c = mix(vec3(l), c, 1.25);
      c = (c - 0.5) * 1.1 + 0.5;
      vec2 p = mat2(0.7071, -0.7071, 0.7071, 0.7071) * (vUv * res) / 7.0;
      vec2 f = fract(p) - 0.5;
      float lum = dot(c, vec3(0.3, 0.59, 0.11));
      float rad = clamp((0.62 - lum) * 0.95, 0.0, 0.5);
      float dotMask = 1.0 - smoothstep(rad - 0.06, rad + 0.02, length(f));
      c = mix(c, c * 0.55, dotMask);
      vec2 q = vUv - 0.5;
      c *= 1.0 - 0.25 * dot(q, q) * 2.0;
      gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
    }`,
};
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

function loadBest(): number {
  try {
    return Number(localStorage.getItem(BEST_KEY)) || 0;
  } catch {
    return 0;
  }
}

function saveBest(wave: number): void {
  try {
    localStorage.setItem(BEST_KEY, String(wave));
  } catch {
    /* storage blocked: best score just won't persist */
  }
}

export class Game {
  private renderer: THREE.WebGLRenderer;
  private camera = new THREE.PerspectiveCamera(78, 1, 0.05, 400);
  private composer: EffectComposer;
  private worldPass: RenderPass;
  private viewPass: RenderPass;
  private halftone: ShaderPass;
  private hero: THREE.Group;
  private dizzy = new THREE.Group();
  private wordTimes: Partial<Record<WordKind, number>> = {};
  private viewScene = new THREE.Scene();
  private viewCamera = new THREE.PerspectiveCamera(58, 1, 0.01, 10);
  private gunHolder = new THREE.Group();
  private guns = new Map<WeaponId, { mesh: THREE.Group; muzzle: THREE.Vector3 }>();
  private flash = new THREE.Group();
  private flashLight = new THREE.PointLight('#ffd23f', 0, 14, 2);

  private world!: World;
  private enemies!: EnemyManager;
  private effects!: Effects;
  private field!: FlowField;
  private host!: EnemyHost;
  private input: Input;
  private hud = new Hud();
  private sfx = new Sfx();
  private player = new Player();

  private phase: Phase = 'title';
  private seed = randomSeed();
  private rng = new Rng(1);
  private wave = 0;
  private spec: WaveSpec | null = null;
  private queue: EnemyKind[] = [];
  private spawnTimer = 0;
  private clearTimer = -1;
  private fieldTimer = 0;
  private blasts: PendingBlast[] = [];

  private perks: string[] = [];
  private stats: PlayerStats = computeStats([]);
  private weapons: WeaponState[] = [];
  private current = 0;
  private scrap = 0;
  private crates = 0;
  private offers: WeaponId[] = [];
  private secondWindUsed = false;
  private runStats = { kills: 0, scrap: 0, damage: 0, time: 0 };

  private fireCooldown = 0;
  private reloadTimer = 0;
  private reloadTotal = 0;
  private swapTimer = 0;
  private recoil = 0;
  private kick = 0;
  private shake = 0;
  private flashTimer = 0;
  private bobPhase = 0;
  private time = 0;
  private last = performance.now();
  private fpsFrames = 0;
  private fpsTime = 0;
  private v = new THREE.Vector3();
  private v2 = new THREE.Vector3();

  constructor(private quality: Quality, private debug: boolean, seed?: number) {
    if (seed !== undefined) this.seed = seed;
    this.renderer = new THREE.WebGLRenderer({ antialias: quality.antialias, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, quality.pixelRatioCap));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.autoClear = false;
    $('app').append(this.renderer.domElement);
    this.camera.rotation.order = 'YXZ';

    // Post: world, then the viewmodel over a cleared depth buffer, tone map, then the comic grade.
    const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: quality.antialias ? 4 : 0 });
    this.composer = new EffectComposer(this.renderer, rt);
    this.worldPass = new RenderPass(new THREE.Scene(), this.camera);
    this.viewPass = new RenderPass(this.viewScene, this.viewCamera);
    this.viewPass.clear = false;
    this.viewPass.clearDepth = true;
    this.halftone = new ShaderPass(HALFTONE);
    this.composer.addPass(this.worldPass);
    this.composer.addPass(this.viewPass);
    this.composer.addPass(this.halftone);

    // First-person arms and gun, drawn in their own pass so they never clip into walls.
    this.viewScene.add(new THREE.HemisphereLight('#a8e4ff', '#c0603a', 1.3));
    const key = new THREE.DirectionalLight('#fff2d6', 2.6);
    key.position.set(-0.8, 1.6, 1.2);
    this.viewScene.add(key, this.viewCamera);
    this.viewCamera.add(this.gunHolder);
    for (const id of WEAPON_ORDER) {
      const { baked, muzzle } = gunWithArms(id);
      const mesh = inkedMesh(baked, undefined, false);
      mesh.visible = false;
      this.gunHolder.add(mesh);
      this.guns.set(id, { mesh, muzzle });
    }
    // Star-burst muzzle flash with an ink rim.
    const star = new THREE.ShapeGeometry(starShape(8, 0.05, 0.13));
    const flat = (color: string) => new THREE.MeshBasicMaterial({ color, toneMapped: false, side: THREE.DoubleSide, depthTest: false });
    const rim = new THREE.Mesh(star, flat(INK));
    rim.scale.setScalar(1.18);
    const fill = new THREE.Mesh(star, flat('#ffe23f'));
    const core = new THREE.Mesh(star, flat('#ffffff'));
    core.scale.setScalar(0.45);
    rim.renderOrder = 10;
    fill.renderOrder = 11;
    core.renderOrder = 12;
    this.flash.add(rim, fill, core);
    this.flash.visible = false;
    this.gunHolder.add(this.flash);

    // The Scrapper, seen on the title and game-over screens.
    this.hero = inkedMesh(heroModel());
    this.hero.rotation.order = 'YXZ';
    const dizzyStar = new THREE.ShapeGeometry(starShape(5, 0.035, 0.08));
    for (let i = 0; i < 3; i++) {
      const s = new THREE.Group();
      const a = new THREE.Mesh(dizzyStar, flat(INK));
      a.scale.setScalar(1.3);
      const b = new THREE.Mesh(dizzyStar, flat('#ffd23f'));
      b.position.z = 0.002;
      s.add(a, b);
      this.dizzy.add(s);
    }

    this.input = new Input(this.renderer.domElement, $('stick-base'), $('stick-knob'), {
      fire: $('btn-fire'),
      dash: $('btn-dash'),
      reload: $('btn-reload'),
      swap: $('btn-swap'),
    });

    this.bindUi();
    window.addEventListener('resize', () => this.resize());
    this.resize();
    this.loadArena(this.seed);
    this.showTitle();
    this.renderer.setAnimationLoop(() => this.frame());
  }

  // ---------------------------------------------------------------- setup

  private bindUi(): void {
    const begin = async (fn: () => void) => {
      this.sfx.unlock();
      if (!this.quality.touch) await this.input.lockPointer();
      else {
        try {
          await document.documentElement.requestFullscreen?.({ navigationUI: 'hide' });
        } catch {
          /* iOS Safari has no fullscreen API */
        }
      }
      fn();
    };
    $('btn-start').addEventListener('click', () => begin(() => this.startRun(this.seed)));
    $('btn-again').addEventListener('click', () => begin(() => this.startRun(randomSeed())));
    $('btn-same').addEventListener('click', () => begin(() => this.startRun(this.seed)));
    $('btn-next-wave').addEventListener('click', () => begin(() => this.nextWave()));
    $('btn-resume').addEventListener('click', () => begin(() => this.resume()));
    $('btn-quit').addEventListener('click', () => this.gameOver());
    $('btn-pause').addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (this.phase === 'playing') this.pause();
    });
    document.addEventListener('pointerlockchange', () => {
      if (!this.quality.touch && this.phase === 'playing' && document.pointerLockElement !== this.renderer.domElement) this.pause();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.phase === 'playing') this.pause();
    });
    // Desktop: clicking the canvas while playing re-grabs the mouse if the browser dropped it.
    this.renderer.domElement.addEventListener('click', () => {
      if (!this.quality.touch && this.phase === 'playing' && !document.pointerLockElement) void this.input.lockPointer();
    });
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Backquote') this.hud.fps.hidden = !this.hud.fps.hidden;
    });
    if (this.debug) this.hud.fps.hidden = false;
  }

  private resize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.setSize(w, h);
    (this.halftone.uniforms.res.value as THREE.Vector2).set(w, h);
    for (const cam of [this.camera, this.viewCamera]) {
      cam.aspect = w / h;
      cam.updateProjectionMatrix();
    }
    // Held low and to the right with both gloves in view; narrow portrait screens pull it inward.
    this.gunHolder.position.set(w < h ? 0.13 : 0.24, -0.2, -0.6);
    this.gunHolder.rotation.set(0.03, 0.035, -0.04);
    this.gunHolder.scale.setScalar(0.62);
  }

  /** Builds a fresh scene for an arena seed, disposing the previous one. */
  private loadArena(seed: number): void {
    if (this.world) {
      this.world.scene.traverse((o) => {
        const mesh = o as THREE.Mesh;
        mesh.geometry?.dispose();
        const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
        else mat?.dispose();
      });
    }
    this.seed = seed;
    const arena = generateArena(seed);
    this.world = new World(arena, this.quality);
    this.world.scene.add(this.flashLight, this.hero, this.dizzy);
    this.worldPass.scene = this.world.scene;
    this.enemies = new EnemyManager(this.world.scene, arena.half);
    this.effects = new Effects(this.world.scene, this.quality.particleBudget, this.camera);
    this.field = new FlowField(arena.grid);
    this.host = this.makeHost();
  }

  private makeHost(): EnemyHost {
    return {
      player: this.player,
      obstacles: this.world.obstacles,
      barrelBoxes: () => this.world.barrels.filter((b) => b.alive).map((b) => b.box),
      rayObstacles: (o, d, max) => this.rayWorld(o, d, max),
      hurtPlayer: (amount, fx, fz) => this.hurtPlayer(amount, fx, fz),
      explode: (x, z, radius, damage, source) => this.blasts.push({ x, z, radius, damage, source, delay: 0 }),
      slam: (x, z) => {
        this.effects.burst(x, 0.3, z, '#c98550', 40, 9, 0.25);
        this.word(this.v.set(x, 1.6, z), 'THOOM!', 'slam');
        this.addShake(x, z, 0.9);
        this.sfx.explosion();
      },
      summon: (kind, x, z) => this.summon(kind, x, z),
      spit: () => this.sfx.spit(),
      ring: (slot, x, z, r, p) => this.effects.ring(slot, x, z, r, p),
      splat: (x, y, z) => this.effects.burst(x, y, z, '#9dff3a', 6, 3, 0.1),
    };
  }

  // ---------------------------------------------------------------- run flow

  private showTitle(): void {
    this.phase = 'title';
    this.hud.root.hidden = true;
    const best = loadBest();
    $('best').textContent = best ? `Best: wave ${best}` : '';
    this.hero.visible = true;
    this.hero.position.set(0, 0, 0);
    this.hero.rotation.set(0, 0, 0);
    this.dizzy.visible = false;
    this.hud.show('title');
  }

  private startRun(seed: number): void {
    this.loadArena(seed);
    this.hero.visible = false;
    this.dizzy.visible = false;
    this.rng = new Rng(seed ^ 0x9e3779b9);
    this.wave = 0;
    this.perks = [];
    this.stats = computeStats([]);
    this.weapons = [{ id: 'pistol', level: 1, ammo: weaponMag(WEAPONS.pistol, 1, this.stats) }];
    this.current = 0;
    this.scrap = 0;
    this.crates = 0;
    this.secondWindUsed = false;
    this.runStats = { kills: 0, scrap: 0, damage: 0, time: 0 };
    this.blasts = [];
    this.player.reset(this.stats.maxHp);
    this.fireCooldown = this.reloadTimer = this.swapTimer = this.recoil = this.kick = this.shake = 0;
    this.hud.clearTransient();
    this.nextWave();
  }

  private nextWave(): void {
    this.wave++;
    this.spec = buildWave(this.wave, this.rng);
    this.queue = [...this.spec.spawns];
    this.spawnTimer = 1.2;
    this.clearTimer = -1;
    this.offers = [];
    this.phase = 'playing';
    this.input.reset();
    this.input.enabled = true;
    this.hud.root.hidden = false;
    this.hud.show(null);
    this.hud.showBanner(`Wave ${this.wave}`, this.spec.boss ? 'A Behemoth approaches' : `${this.queue.length} hostiles inbound`, this.spec.boss);
    this.sfx.waveStart(this.spec.boss);
    this.field.compute(this.player.x, this.player.z);
  }

  private endWave(): void {
    this.input.enabled = false;
    this.input.reset();
    this.input.releasePointer();
    // Auto-collect leftover scrap so nothing is lost to the menu.
    for (const p of this.effects.pickups) this.gainScrap(p.value, false);
    this.effects.pickups.length = 0;
    if (grantsPerkPick(this.wave)) this.openPerks('wave');
    else this.openShop();
  }

  private pause(): void {
    this.phase = 'paused';
    this.input.enabled = false;
    this.input.reset();
    this.input.releasePointer();
    this.hud.show('pause');
  }

  private resume(): void {
    this.phase = 'playing';
    this.input.enabled = true;
    this.hud.show(null);
    this.last = performance.now();
  }

  private gameOver(): void {
    this.phase = 'over';
    // The Scrapper lies flat on their back where they fell, seeing stars.
    this.hero.visible = true;
    this.hero.position.set(this.player.x, 0.3, this.player.z);
    this.hero.rotation.set(-Math.PI / 2, this.player.yaw + Math.PI, 0.15);
    this.dizzy.visible = true;
    this.input.enabled = false;
    this.input.reset();
    this.input.releasePointer();
    const reached = this.wave;
    const best = loadBest();
    if (reached > best) saveBest(reached);
    $('over-summary').textContent = reached > best && best > 0 ? `New best: wave ${reached}!` : `Overrun on wave ${reached}.`;
    const mins = Math.floor(this.runStats.time / 60);
    const secs = Math.floor(this.runStats.time % 60).toString().padStart(2, '0');
    const rows: Array<[string, string]> = [
      ['Wave reached', String(reached)],
      ['Kills', String(this.runStats.kills)],
      ['Damage dealt', Math.round(this.runStats.damage).toLocaleString()],
      ['Scrap collected', String(Math.floor(this.runStats.scrap))],
      ['Time', `${mins}:${secs}`],
      ['Arena seed', String(this.seed)],
    ];
    $('over-stats').replaceChildren(...rows.flatMap(([k, v]) => {
      const dt = document.createElement('dt');
      dt.textContent = k;
      const dd = document.createElement('dd');
      dd.textContent = v;
      return [dt, dd];
    }));
    $('over-perks').textContent = this.perks.length ? `Perks: ${this.perkSummary()}` : 'No perks taken.';
    this.hud.root.hidden = true;
    this.hud.show('over');
  }

  private perkSummary(): string {
    const ids = [...new Set(this.perks)];
    return ids.map((id) => {
      const n = stackCount(this.perks, id);
      return n > 1 ? `${perkById(id).name} ×${n}` : perkById(id).name;
    }).join(', ');
  }

  // ---------------------------------------------------------------- perks & shop

  private openPerks(source: 'wave' | 'crate'): void {
    const choices = rollPerkChoices(this.rng, this.perks);
    if (!choices.length) {
      if (source === 'wave') this.openShop();
      return;
    }
    this.phase = 'perks';
    $('perks-title').textContent = source === 'wave' ? `Wave ${this.wave} survived` : 'Perk crate';
    $('perks-sub').textContent = source === 'wave' ? 'Choose a perk. It lasts the whole run.' : 'Choose one.';
    renderCards($('perk-cards'), choices.map((p): CardSpec => {
      const owned = stackCount(this.perks, p.id);
      return {
        name: p.name,
        desc: p.description,
        rarity: p.rarity,
        meta: [p.maxStacks > 1 ? `Owned ${owned} / ${p.maxStacks}` : 'Unique'],
        onPick: () => {
          this.addPerk(p.id);
          this.sfx.buy();
          this.openShop();
        },
      };
    }));
    this.hud.show('perks');
  }

  private addPerk(id: string): void {
    const oldMax = this.stats.maxHp;
    this.perks.push(id);
    this.stats = computeStats(this.perks);
    // Max HP gains heal by the same amount; losses just clamp.
    this.player.hp = Math.min(this.stats.maxHp, this.player.hp + Math.max(0, this.stats.maxHp - oldMax));
  }

  private openShop(): void {
    this.phase = 'shop';
    if (!this.offers.length) this.offers = rollWeaponOffers(this.rng, this.weapons.map((w) => w.id), this.wave);
    this.renderShop();
    this.hud.show('shop');
  }

  private spend(cost: number): boolean {
    if (this.scrap < cost) {
      this.sfx.denied();
      return false;
    }
    this.scrap -= cost;
    this.sfx.buy();
    return true;
  }

  private weaponMeta(id: WeaponId, level: number): string[] {
    const def = WEAPONS[id];
    const dmg = weaponDamage(def, level, this.stats);
    return [
      `DMG ${Math.round(dmg)}${def.pellets > 1 ? `×${def.pellets}` : ''}`,
      `RPM ${Math.round(60 / weaponInterval(def, this.stats))}`,
      `MAG ${weaponMag(def, level, this.stats)}`,
    ];
  }

  private renderShop(): void {
    $('shop-title').textContent = `Wave ${this.wave} cleared`;
    $('shop-sub').textContent = `HP ${Math.ceil(this.player.hp)} / ${this.stats.maxHp}${this.perks.length ? ` · ${this.perkSummary()}` : ''}`;
    $('shop-scrap').textContent = `⚙ ${Math.floor(this.scrap)}`;
    $('btn-next-wave').textContent = `Start wave ${this.wave + 1}`;

    const arsenal: CardSpec[] = this.weapons.map((w, i) => {
      const def = WEAPONS[w.id];
      const maxed = w.level >= MAX_WEAPON_LEVEL;
      const cost = upgradeCost(def, w.level);
      return {
        name: `${def.name} · Lv${w.level}`,
        desc: def.blurb,
        meta: this.weaponMeta(w.id, w.level),
        className: i === this.current ? 'equipped' : '',
        rarityLabel: i === this.current ? 'Equipped' : 'Holstered',
        button: maxed
          ? { label: 'Max level', disabled: true, onClick: () => undefined }
          : {
              label: `Upgrade to Lv${w.level + 1} · ⚙${cost}`,
              disabled: this.scrap < cost,
              onClick: () => {
                if (!this.spend(cost)) return;
                w.level++;
                w.ammo = weaponMag(def, w.level, this.stats);
                this.renderShop();
              },
            },
      };
    });
    if (this.weapons.length < MAX_WEAPON_SLOTS) arsenal.push({ name: 'Empty slot', desc: 'Buy a gun from the black market to carry two.' });
    renderCards($('shop-arsenal'), arsenal);

    const full = this.weapons.length >= MAX_WEAPON_SLOTS;
    const market: CardSpec[] = this.offers.map((id) => {
      const def = WEAPONS[id];
      return {
        name: def.name,
        desc: full ? `${def.blurb}. Replaces your ${WEAPONS[this.weapons[this.current].id].name}.` : def.blurb,
        meta: this.weaponMeta(id, 1),
        button: {
          label: `Buy · ⚙${def.price}`,
          disabled: this.scrap < def.price,
          onClick: () => {
            if (!this.spend(def.price)) return;
            const fresh: WeaponState = { id, level: 1, ammo: weaponMag(def, 1, this.stats) };
            if (full) this.weapons[this.current] = fresh;
            else {
              this.weapons.push(fresh);
              this.current = this.weapons.length - 1;
            }
            this.offers = this.offers.filter((o) => o !== id);
            this.renderShop();
          },
        },
      };
    });
    if (!market.length) market.push({ name: 'Sold out', desc: 'Reroll for new stock.' });
    market.push({
      name: 'Reroll stock',
      desc: 'New weapons on the table.',
      button: {
        label: `Reroll · ⚙${REROLL_PRICE}`,
        disabled: this.scrap < REROLL_PRICE,
        onClick: () => {
          if (!this.spend(REROLL_PRICE)) return;
          this.offers = rollWeaponOffers(this.rng, this.weapons.map((w) => w.id), this.wave);
          this.renderShop();
        },
      },
    });
    renderCards($('shop-weapons'), market);

    const heal = healPrice(this.wave);
    const crate = perkCratePrice(this.crates);
    const hurt = this.player.hp < this.stats.maxHp;
    renderCards($('shop-supplies'), [
      {
        name: 'Medkit',
        desc: 'Restore 50% of max HP.',
        button: {
          label: hurt ? `Buy · ⚙${heal}` : 'HP full',
          disabled: !hurt || this.scrap < heal,
          onClick: () => {
            if (!this.spend(heal)) return;
            this.player.hp = Math.min(this.stats.maxHp, this.player.hp + this.stats.maxHp * 0.5);
            this.renderShop();
          },
        },
      },
      {
        name: 'Perk crate',
        desc: 'Choose 1 of 3 random perks. Price rises each time.',
        rarity: 'rare',
        rarityLabel: 'Perk',
        button: {
          label: `Open · ⚙${crate}`,
          disabled: this.scrap < crate,
          onClick: () => {
            if (!this.spend(crate)) return;
            this.crates++;
            this.openPerks('crate');
          },
        },
      },
    ]);
  }

  // ---------------------------------------------------------------- combat

  private get weapon(): WeaponState {
    return this.weapons[this.current];
  }

  /** Nearest hit on cover, arena walls or the ground. */
  private rayWorld(o: Vec3, d: Vec3, max: number): number {
    let t = d.y < -1e-6 ? -o.y / d.y : Infinity;
    for (const b of this.world.obstacles) t = Math.min(t, rayBox(o, d, b));
    const half = this.world.arena.half;
    for (const [axis, dir] of [['x', d.x], ['z', d.z]] as const) {
      if (Math.abs(dir) > 1e-6) {
        const wall = dir > 0 ? half : -half;
        const tw = (wall - o[axis]) / dir;
        if (tw > 0) t = Math.min(t, tw);
      }
    }
    return Math.min(t, max);
  }

  private startReload(): void {
    const w = this.weapon;
    const def = WEAPONS[w.id];
    if (this.reloadTimer > 0 || w.ammo >= weaponMag(def, w.level, this.stats)) return;
    this.reloadTotal = this.reloadTimer = weaponReload(def, this.stats);
    this.sfx.reload();
  }

  private swapWeapon(): void {
    if (this.weapons.length < 2) return;
    this.current = (this.current + 1) % this.weapons.length;
    this.reloadTimer = 0;
    this.swapTimer = 0.3;
    this.fireCooldown = Math.max(this.fireCooldown, 0.25);
  }

  private fire(): void {
    const w = this.weapon;
    const def = WEAPONS[w.id];
    if (w.ammo <= 0) {
      this.sfx.empty();
      this.startReload();
      this.fireCooldown = 0.25;
      return;
    }
    this.fireCooldown = weaponInterval(def, this.stats);
    if (!this.rng.chance(this.stats.freeShotChance)) w.ammo--;

    const o = this.camera.getWorldPosition(new THREE.Vector3());
    const forward = this.camera.getWorldDirection(new THREE.Vector3());
    const right = new THREE.Vector3().crossVectors(forward, this.camera.up).normalize();
    const up = new THREE.Vector3().crossVectors(right, forward).normalize();
    const moving = Math.min(1, Math.hypot(this.player.vx, this.player.vz) / 6);
    const spread = THREE.MathUtils.degToRad(def.spreadDeg) * (1 + moving * 0.6);

    // Tracers start at the gun's muzzle as seen on screen.
    const gun = this.guns.get(w.id)!;
    const muzzle = gun.muzzle.clone();
    gun.mesh.updateMatrixWorld();
    gun.mesh.localToWorld(muzzle);
    muzzle.project(this.viewCamera).unproject(this.camera);
    const muzzleWorld = o.clone().add(muzzle.sub(o).normalize().multiplyScalar(0.6));

    for (let i = 0; i < def.pellets; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.tan(Math.sqrt(Math.random()) * spread);
      const dir = forward.clone()
        .addScaledVector(right, Math.cos(a) * r)
        .addScaledVector(up, Math.sin(a) * r)
        .normalize();
      this.hitscan(o, dir, muzzleWorld);
    }

    this.recoil += def.recoil;
    this.kick = Math.min(1, this.kick + 0.6 + def.recoil * 6);
    this.flashTimer = 0.05;
    this.flash.position.copy(gun.muzzle).add(gun.mesh.position);
    this.flash.position.z -= 0.05;
    this.flash.rotation.z = Math.random() * Math.PI;
    this.flash.scale.setScalar((w.id === 'shotgun' || w.id === 'railgun' ? 1.6 : 1) * (0.85 + Math.random() * 0.3));
    if (w.id === 'railgun') this.sfx.rail();
    else this.sfx.shot(def.pitch, Math.min(1, def.recoil * 15));
    if (w.ammo <= 0) this.startReload();
  }

  private hitscan(o: THREE.Vector3, d: THREE.Vector3, muzzle: THREE.Vector3): void {
    const w = this.weapon;
    const def = WEAPONS[w.id];
    const wallT = this.rayWorld(o, d, def.range);

    let barrelT = Infinity;
    let barrelIdx = -1;
    this.world.barrels.forEach((b, i) => {
      if (!b.alive) return;
      const t = rayBox(o, d, b.box);
      if (t < barrelT) {
        barrelT = t;
        barrelIdx = i;
      }
    });

    let endT = wallT;
    let pierce = def.pierce + this.stats.pierce;
    let hitEnemy = false;
    for (const hit of this.enemies.raycast(o, d, Math.min(wallT, barrelT))) {
      hitEnemy = true;
      this.damageEnemy(hit.enemy, hit.t, hit.head);
      if (--pierce < 0) {
        endT = hit.t;
        break;
      }
    }
    if (barrelT < endT) {
      endT = barrelT;
      this.damageBarrel(barrelIdx, weaponDamage(def, w.level, this.stats));
    }

    const end = this.v2.copy(d).multiplyScalar(endT).add(o);
    this.effects.tracer(muzzle, end, w.id === 'railgun' ? '#5ee7ff' : '#fff36a', w.id === 'railgun' ? 0.18 : 0.05);
    if (!hitEnemy && endT < def.range) this.effects.burst(end.x, end.y, end.z, '#fff8e7', 3, 2.5, 0.06);
  }

  private damageEnemy(e: Enemy, t: number, head: boolean): void {
    const w = this.weapon;
    const def = WEAPONS[w.id];
    const crit = this.rng.chance(this.stats.critChance);
    let dmg = weaponDamage(def, w.level, this.stats) * falloff(def, t);
    if (head) dmg *= 2;
    if (crit) dmg *= 1.75;
    const dealt = Math.min(dmg, Math.max(0, e.hp));
    this.runStats.damage += dealt;
    const pos = this.v.set(e.x, e.def.height * (head ? 0.9 : 0.65), e.z);
    this.popNumber(pos, dmg, head || crit);
    if (this.enemies.damage(e, dmg)) {
      this.onKill(e, head ? 'head' : 'shot');
      this.hud.hit('kill');
    } else {
      if (head) this.word(this.v2.set(e.x, e.def.height, e.z), 'CRACK!', 'head');
      this.hud.hit(head || crit ? 'crit' : 'hit');
      this.sfx.hit(head || crit);
      this.effects.burst(pos.x, pos.y, pos.z, KILL_COLORS[e.kind], 3, 3, 0.07);
    }
  }

  private popNumber(pos: THREE.Vector3, amount: number, crit: boolean): void {
    const p = pos.clone().project(this.camera);
    if (p.z > 1 || Math.abs(p.x) > 1.1 || Math.abs(p.y) > 1.1) return;
    this.hud.damageNumber(((p.x + 1) / 2) * window.innerWidth, ((1 - p.y) / 2) * window.innerHeight, amount, crit);
  }

  /** Pops a comic sound-effect word over a world position (big moments only). */
  private word(pos: THREE.Vector3, text: string, kind: WordKind): void {
    const gap: Record<WordKind, number> = { kill: 0.14, head: 0.22, boom: 0.1, slam: 0.3, boss: 0 };
    const last = this.wordTimes[kind] ?? -9;
    if (this.time - last < gap[kind]) return;
    const p = pos.clone().project(this.camera);
    if (p.z > 1 || Math.abs(p.x) > 1.05 || Math.abs(p.y) > 1.05) return;
    this.wordTimes[kind] = this.time;
    this.hud.comicWord(((p.x + 1) / 2) * window.innerWidth, ((1 - p.y) / 2) * window.innerHeight, text, kind);
  }

  private onKill(e: Enemy, how: 'shot' | 'head' | 'blast' = 'shot'): void {
    this.runStats.kills++;
    const at = this.v2.set(e.x, e.def.height * 0.75, e.z);
    if (e.kind === 'behemoth') this.word(at, 'KA-POW!!', 'boss');
    else if (how === 'head') this.word(at, 'HEADSHOT!', 'head');
    else if (how === 'shot') this.word(at, KILL_WORDS[Math.floor(Math.random() * KILL_WORDS.length)], 'kill');
    const value = e.def.scrap * this.stats.scrapMult * (1 + this.wave * 0.04);
    this.effects.dropScrap(e.x, e.z, value);
    this.effects.burst(e.x, e.def.height * 0.6, e.z, KILL_COLORS[e.kind], e.kind === 'behemoth' ? 60 : 16, e.kind === 'behemoth' ? 9 : 6, e.kind === 'behemoth' ? 0.3 : 0.16);
    this.sfx.kill();
    if (this.stats.healOnKill) this.player.hp = Math.min(this.stats.maxHp, this.player.hp + this.stats.healOnKill);
    this.enemies.onKilled(e, this.host);
    if (e.kind !== 'boomer' && this.rng.chance(this.stats.explodeOnKillChance)) {
      this.blasts.push({ x: e.x, z: e.z, radius: 3.2, damage: 30 * this.stats.damageMult * (1 + this.wave * 0.08), source: 'volatile', delay: 0.05 });
    }
    if (e.kind === 'behemoth') {
      this.addShake(e.x, e.z, 1);
      this.hud.showBanner('Behemoth down', `+${Math.round(value)} scrap`);
    }
  }

  private damageBarrel(i: number, amount: number): void {
    const b = this.world.barrels[i];
    if (!b.alive) return;
    b.hp -= amount;
    this.effects.burst(b.x, 0.7, b.z, '#ffcf3d', 4, 3, 0.07);
    if (b.hp <= 0) {
      this.world.destroyBarrel(i);
      this.blasts.push({ x: b.x, z: b.z, radius: 4.5, damage: 70 + this.wave * 10, source: 'barrel', delay: 0.06 });
    }
  }

  private processBlasts(dt: number): void {
    const ready: PendingBlast[] = [];
    this.blasts = this.blasts.filter((b) => {
      b.delay -= dt;
      if (b.delay <= 0) {
        ready.push(b);
        return false;
      }
      return true;
    });
    for (const b of ready) {
      this.effects.explosion(b.x, 0.8, b.z, b.radius);
      this.word(this.v.set(b.x, 1.8, b.z), b.source === 'volatile' ? 'BOOM!' : 'KA-BOOM!', 'boom');
      this.sfx.explosion();
      this.addShake(b.x, b.z, b.source === 'volatile' ? 0.25 : 0.7);
      const enemyMult = b.source === 'boomer' ? 0.6 : 1;
      for (const e of [...this.enemies.list]) {
        const d = Math.hypot(e.x - b.x, e.z - b.z) - e.def.radius;
        if (d > b.radius) continue;
        const dmg = b.damage * enemyMult * (1 - Math.max(0, d) / b.radius * 0.5);
        this.runStats.damage += Math.min(dmg, e.hp);
        this.popNumber(this.v.set(e.x, e.def.height * 0.7, e.z), dmg, false);
        if (this.enemies.damage(e, dmg)) this.onKill(e, 'blast');
      }
      if (b.source !== 'volatile') {
        const pd = Math.hypot(this.player.x - b.x, this.player.z - b.z);
        if (pd < b.radius) this.hurtPlayer(b.damage * (b.source === 'barrel' ? 0.35 : 1) * (1 - pd / b.radius * 0.5), b.x, b.z);
      }
      this.world.barrels.forEach((barrel, i) => {
        if (barrel.alive && Math.hypot(barrel.x - b.x, barrel.z - b.z) < b.radius) this.damageBarrel(i, 999);
      });
    }
  }

  private hurtPlayer(amount: number, fx: number, fz: number): void {
    if (this.phase !== 'playing') return;
    const taken = this.player.hurt(amount, this.stats.damageTakenMult);
    if (taken <= 0) return;
    this.hud.hurt();
    this.sfx.hurt();
    this.shake = Math.min(1, this.shake + 0.35);
    // Small shove away from the attacker.
    const dx = this.player.x - fx;
    const dz = this.player.z - fz;
    const d = Math.hypot(dx, dz) || 1;
    this.player.vx += (dx / d) * 4;
    this.player.vz += (dz / d) * 4;
    if (this.player.hp <= 0) {
      if (this.stats.secondWind && !this.secondWindUsed) {
        this.secondWindUsed = true;
        this.player.hp = this.stats.maxHp * 0.5;
        this.player.invuln = 2;
        this.hud.showBanner('Second wind', 'Back on your feet');
      } else {
        this.gameOver();
      }
    }
  }

  private addShake(x: number, z: number, strength: number): void {
    const d = Math.hypot(this.player.x - x, this.player.z - z);
    this.shake = Math.min(1.2, this.shake + strength * Math.max(0, 1 - d / 25));
  }

  private summon(kind: EnemyKind, x: number, z: number): void {
    if (!this.spec || !this.enemies.canSpawn(kind) || this.enemies.aliveCount >= this.quality.maxAlive + 4) return;
    const p = { x, z };
    for (const b of this.world.obstacles) pushCircleOutOfBox(p, ENEMIES[kind].radius, b);
    const lim = this.world.arena.half - 1.5;
    this.enemies.spawn(kind, Math.max(-lim, Math.min(lim, p.x)), Math.max(-lim, Math.min(lim, p.z)), this.spec);
  }

  private spawnFromQueue(dt: number): void {
    if (!this.spec || !this.queue.length) return;
    this.spawnTimer -= dt;
    if (this.spawnTimer > 0 || this.enemies.aliveCount >= this.quality.maxAlive) return;
    const kind = this.queue[0];
    if (!this.enemies.canSpawn(kind)) return;
    this.queue.shift();
    // Spawn from one of the two gates furthest from the player.
    const gates = [...this.world.arena.gates].sort(
      (a, b) => Math.hypot(b.x - this.player.x, b.z - this.player.z) - Math.hypot(a.x - this.player.x, a.z - this.player.z),
    );
    const g = gates[this.rng.int(0, 1)];
    const lateral = this.rng.range(-1.8, 1.8);
    const alongX = Math.abs(g.z) > Math.abs(g.x);
    this.enemies.spawn(kind, g.x + (alongX ? lateral : 0), g.z + (alongX ? 0 : lateral), this.spec);
    if (kind === 'behemoth') {
      this.hud.showBanner('Behemoth', 'Watch for the slam ring', true);
      this.sfx.waveStart(true);
    }
    this.spawnTimer = Math.max(0.25, 0.7 - this.wave * 0.02) * this.rng.range(0.7, 1.3);
  }

  /** Touch aim assist: drift the view toward an enemy close to the crosshair while firing. */
  private aimAssist(dt: number): void {
    if (!this.quality.touch || !this.input.firing) return;
    const o = this.camera.getWorldPosition(this.v);
    const fwd = this.camera.getWorldDirection(this.v2);
    let best: { yaw: number; pitch: number; angle: number } | null = null;
    for (const e of this.enemies.list) {
      const tx = e.x - o.x;
      const ty = e.def.height * 0.6 - o.y;
      const tz = e.z - o.z;
      const dist = Math.hypot(tx, ty, tz);
      if (dist > 40) continue;
      const angle = Math.acos(Math.min(1, (tx * fwd.x + ty * fwd.y + tz * fwd.z) / dist));
      if (angle < 0.12 && (!best || angle < best.angle)) {
        best = { yaw: Math.atan2(-tx, -tz), pitch: Math.atan2(ty, Math.hypot(tx, tz)), angle };
      }
    }
    if (!best) return;
    let dy = best.yaw - this.player.yaw;
    while (dy > Math.PI) dy -= Math.PI * 2;
    while (dy < -Math.PI) dy += Math.PI * 2;
    const step = 1.6 * dt;
    this.player.yaw += Math.max(-step, Math.min(step, dy * 0.5));
    this.player.pitch += Math.max(-step, Math.min(step, (best.pitch - this.player.pitch) * 0.5));
  }

  private gainScrap(value: number, sound = true): void {
    this.scrap += value;
    this.runStats.scrap += value;
    if (sound && value > 0) this.sfx.pickup();
  }

  // ---------------------------------------------------------------- loop

  private frame(): void {
    const now = performance.now();
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    this.time += dt;

    if (this.phase !== 'title' && this.phase !== 'over' && this.camera.view?.enabled) this.camera.clearViewOffset();
    if (this.phase === 'playing') this.update(dt);
    else if (this.phase === 'title') this.heroCamera(false);
    else if (this.phase === 'over') this.heroCamera(true);

    this.enemies.render(this.time);
    this.effects.update(this.phase === 'playing' ? dt : 0, this.player.x, this.player.z, this.stats.pickupRadius);
    this.updateViewmodel(dt);

    this.viewPass.enabled = this.phase !== 'title' && this.phase !== 'over';
    this.composer.render(dt);

    this.fpsFrames++;
    this.fpsTime += dt;
    if (this.fpsTime > 0.5 && !this.hud.fps.hidden) {
      const info = this.renderer.info.render;
      this.hud.fps.textContent = `${Math.round(this.fpsFrames / this.fpsTime)} fps · ${info.calls} calls · ${(info.triangles / 1000).toFixed(0)}k tris · ${this.enemies.aliveCount} enemies`;
      this.fpsFrames = 0;
      this.fpsTime = 0;
    }
  }

  /**
   * Frames the Scrapper beside the menu panel: standing on the title screen,
   * knocked flat on the game-over screen. The panel sits left on wide screens
   * and at the bottom on tall ones, so the hero goes right or up.
   */
  private heroCamera(down: boolean): void {
    const W = window.innerWidth;
    const H = window.innerHeight;
    const wide = W >= H;
    const h = this.hero.position;
    const t = this.time;
    // Shift the picture so the hero sits right of the panel (wide) or above it (tall).
    this.camera.setViewOffset(W, H, wide ? -W * 0.2 : 0, wide ? 0 : H * 0.27, W, H);
    if (!down) {
      this.hero.scale.set(1, 1 + Math.sin(t * 2.2) * 0.008, 1);
      const a = Math.sin(t * 0.25) * 0.35 + 0.25;
      const dist = wide ? 3.4 : 4.6;
      this.camera.position.set(h.x + Math.sin(a) * dist, 1.4, h.z + Math.cos(a) * dist);
      this.camera.lookAt(h.x, 1.0, h.z);
    } else {
      this.hero.scale.set(1, 1, 1);
      const a = t * 0.12;
      const dist = wide ? 2.4 : 2.8;
      this.camera.position.set(h.x + Math.sin(a) * dist, 2.4, h.z + Math.cos(a) * dist);
      this.camera.lookAt(h.x, 0.3, h.z);
      // Cartoon stars circling the knocked-out head.
      const head = this.v.set(0, 1.62, 0.15).applyEuler(this.hero.rotation).add(h);
      this.dizzy.children.forEach((s, i) => {
        const k = t * 3 + (i / 3) * Math.PI * 2;
        s.position.set(head.x + Math.cos(k) * 0.28, head.y + 0.22 + Math.sin(k * 2) * 0.03, head.z + Math.sin(k) * 0.28);
        s.quaternion.copy(this.camera.quaternion);
        s.rotateZ(t * 4 + i);
      });
    }
    this.camera.updateMatrixWorld();
  }

  private update(dt: number): void {
    this.runStats.time += dt;
    const input = this.input;
    const p = this.player;
    input.poll();

    const look = input.consumeLook();
    p.yaw += look.yaw;
    p.pitch = THREE.MathUtils.clamp(p.pitch + look.pitch, -1.4, 1.4);
    this.aimAssist(dt);

    if (input.consume('dash') && p.tryDash(input.moveX, input.moveY, this.stats.dashCooldownMult)) this.sfx.dash();
    if (input.consume('swap')) this.swapWeapon();
    if (input.consume('reload')) this.startReload();

    const aliveBarrels = this.world.barrels.filter((b) => b.alive).map((b) => b.box);
    p.update(dt, input.moveX, input.moveY, this.stats.moveSpeedMult, this.world.arena.half, this.world.obstacles, aliveBarrels);

    // Weapon timers.
    this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    this.swapTimer = Math.max(0, this.swapTimer - dt);
    if (this.reloadTimer > 0) {
      this.reloadTimer -= dt;
      if (this.reloadTimer <= 0) {
        const w = this.weapon;
        w.ammo = weaponMag(WEAPONS[w.id], w.level, this.stats);
        this.reloadTimer = 0;
      }
    }
    if (input.firing && this.fireCooldown <= 0 && this.reloadTimer <= 0 && this.swapTimer <= 0) this.fire();
    this.recoil = Math.max(0, this.recoil - dt * (0.12 + this.recoil * 6));
    this.shake = Math.max(0, this.shake - dt * 2.5);

    // Camera.
    const speed = Math.hypot(p.vx, p.vz);
    this.bobPhase += dt * speed * 1.6;
    const bob = Math.sin(this.bobPhase) * 0.035 * Math.min(1, speed / 6);
    const sh = this.shake * this.shake * 0.35;
    this.camera.position.set(p.x + (Math.random() - 0.5) * sh, EYE_HEIGHT + bob + (Math.random() - 0.5) * sh, p.z + (Math.random() - 0.5) * sh);
    this.camera.rotation.set(p.pitch + this.recoil, p.yaw, 0);
    this.camera.updateMatrixWorld();
    this.flashLight.position.copy(this.camera.position);

    // World.
    this.fieldTimer -= dt;
    if (this.fieldTimer <= 0) {
      this.fieldTimer = 0.2;
      this.field.compute(p.x, p.z);
    }
    this.spawnFromQueue(dt);
    this.enemies.update(dt, this.host, this.field);
    this.processBlasts(dt);
    if (this.phase !== 'playing') return; // died this frame

    const got = this.effects.update(0, p.x, p.z, this.stats.pickupRadius);
    if (got > 0) this.gainScrap(got);

    // Wave clear.
    const left = this.queue.length + this.enemies.aliveCount;
    if (left === 0 && !this.blasts.length && this.clearTimer < 0) {
      this.clearTimer = 1.6;
      this.hud.showBanner(`Wave ${this.wave} cleared`, grantsPerkPick(this.wave) ? 'Perk incoming' : 'Hit the shop');
    }
    if (this.clearTimer >= 0) {
      this.clearTimer -= dt;
      if (this.clearTimer < 0) this.endWave();
    }

    // HUD.
    const w = this.weapon;
    const def = WEAPONS[w.id];
    this.hud.setHp(p.hp, this.stats.maxHp);
    this.hud.setDash(p.dashReady(this.stats.dashCooldownMult));
    this.hud.setWave(this.wave, left);
    const boss = this.enemies.boss();
    this.hud.setBoss(boss ? boss.def.name : null, boss ? boss.hp / boss.maxHp : 0);
    this.hud.setScrap(this.scrap);
    this.hud.setWeapon(def.name, w.level, w.ammo, weaponMag(def, w.level, this.stats), this.reloadTimer > 0 ? 1 - this.reloadTimer / this.reloadTotal : null);
    const movingSpread = 1 + Math.min(1, speed / 6) * 0.6;
    this.hud.setSpread(def.spreadDeg * movingSpread * 3 + this.kick * 6);
  }

  private updateViewmodel(dt: number): void {
    const w = this.weapons[this.current];
    for (const [id, g] of this.guns) g.mesh.visible = !!w && id === w.id;
    if (!w) return;
    this.kick = Math.max(0, this.kick - dt * 7);
    this.flashTimer = Math.max(0, this.flashTimer - dt);
    this.flash.visible = this.flashTimer > 0;
    this.flashLight.intensity = this.flashTimer > 0 ? 25 : 0;

    const speed = Math.hypot(this.player.vx, this.player.vz);
    const sway = Math.min(1, speed / 6);
    const reloadDip = this.reloadTimer > 0 ? Math.sin(Math.PI * (1 - this.reloadTimer / this.reloadTotal)) : 0;
    const swapDip = this.swapTimer / 0.3;
    const g = this.guns.get(w.id)!.mesh;
    g.position.set(
      Math.sin(this.bobPhase * 0.5) * 0.012 * sway,
      -Math.abs(Math.cos(this.bobPhase * 0.5)) * 0.012 * sway - reloadDip * 0.18 - swapDip * 0.3,
      this.kick * 0.07,
    );
    g.rotation.set(this.kick * 0.18 + reloadDip * 0.6, 0, reloadDip * 0.35);
  }
}
