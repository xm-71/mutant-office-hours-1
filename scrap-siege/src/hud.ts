const $ = <T extends HTMLElement = HTMLElement>(id: string) => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`#${id} missing`);
  return el as T;
};

/** Which big moment a comic sound-effect word marks; sets its size and colour. */
export type WordKind = 'kill' | 'head' | 'boom' | 'slam' | 'boss';

export type ScreenName = 'loading' | 'title' | 'pause' | 'perks' | 'shop' | 'over' | null;

export interface CardSpec {
  name: string;
  desc?: string;
  meta?: string[];
  rarity?: 'common' | 'rare' | 'epic';
  rarityLabel?: string;
  className?: string;
  button?: { label: string; disabled?: boolean; onClick: () => void };
  onPick?: () => void;
}

/** DOM heads-up display and menu screens. */
export class Hud {
  readonly root = $('hud');
  private hpFill = $('hp-fill');
  private hpText = $('hp-text');
  private dashBar = this.hpFill.parentElement!.nextElementSibling as HTMLElement;
  private dashFill = $('dash-fill');
  private waveLabel = $('wave-label');
  private hostiles = $('hostiles');
  private bossWrap = $('boss');
  private bossName = $('boss-name');
  private bossFill = $('boss-fill');
  private scrap = $('scrap');
  private weaponName = $('weapon-name');
  private ammo = $('ammo');
  private ammoCount = $('ammo-count');
  private ammoMag = $('ammo-mag');
  private reloadBar = $('reload-bar');
  private reloadFill = $('reload-fill');
  private crosshair = $('crosshair');
  private hitmarker = $('hitmarker');
  private banner = $('banner');
  private bannerTitle = $('banner-title');
  private bannerSub = $('banner-sub');
  private dmgLayer = $('damage-layer');
  private vignette = $('vignette');
  readonly fps = $('fps');
  private screens: Record<Exclude<ScreenName, null>, HTMLElement> = {
    loading: $('screen-loading'),
    title: $('screen-title'),
    pause: $('screen-pause'),
    perks: $('screen-perks'),
    shop: $('screen-shop'),
    over: $('screen-over'),
  };
  private cache = new Map<string, string>();
  private dmgCount = 0;

  /** Only touches the DOM when text actually changes. */
  private text(el: HTMLElement, key: string, value: string): void {
    if (this.cache.get(key) === value) return;
    this.cache.set(key, value);
    el.textContent = value;
  }

  show(name: ScreenName): void {
    for (const [k, el] of Object.entries(this.screens)) el.hidden = k !== name;
    const focus = name ? this.screens[name].querySelector<HTMLButtonElement>('button.primary, .card.pickable') : null;
    focus?.focus({ preventScroll: true });
  }

  setHp(hp: number, max: number): void {
    this.hpFill.style.width = `${Math.max(0, (hp / max) * 100)}%`;
    this.text(this.hpText, 'hp', `${Math.max(0, Math.ceil(hp))} / ${Math.round(max)}`);
    const low = hp / max < 0.3 && hp > 0;
    if (low !== this.vignette.classList.contains('low')) this.vignette.classList.toggle('low', low);
  }

  setDash(ready: number): void {
    this.dashFill.style.width = `${Math.min(1, ready) * 100}%`;
    this.dashBar.classList.toggle('ready', ready >= 1);
  }

  setWave(wave: number, hostiles: number): void {
    this.text(this.waveLabel, 'wave', `WAVE ${wave}`);
    this.text(this.hostiles, 'hostiles', `${hostiles} ${hostiles === 1 ? 'hostile' : 'hostiles'} left`);
  }

  setBoss(name: string | null, frac: number): void {
    this.bossWrap.hidden = !name;
    if (!name) return;
    this.text(this.bossName, 'boss', name.toUpperCase());
    this.bossFill.style.width = `${Math.max(0, frac) * 100}%`;
  }

  setScrap(n: number): void {
    this.text(this.scrap, 'scrap', `⚙ ${Math.floor(n)}`);
  }

  setWeapon(name: string, level: number, ammo: number, mag: number, reload: number | null): void {
    const key = `${name}|${level}`;
    if (this.cache.get('weapon') !== key) {
      this.cache.set('weapon', key);
      this.weaponName.innerHTML = '';
      this.weaponName.append(`${name} `);
      const lv = document.createElement('span');
      lv.id = 'weapon-level';
      lv.textContent = `Lv${level}`;
      this.weaponName.append(lv);
    }
    this.text(this.ammoCount, 'ammo', String(ammo));
    this.text(this.ammoMag, 'mag', `/ ${mag}`);
    this.ammo.classList.toggle('low', ammo <= Math.ceil(mag * 0.25));
    this.reloadBar.hidden = reload === null;
    if (reload !== null) this.reloadFill.style.width = `${reload * 100}%`;
  }

  setSpread(px: number): void {
    this.crosshair.style.setProperty('--gap', `${Math.round(6 + px)}px`);
  }

  hit(kind: 'hit' | 'crit' | 'kill'): void {
    const el = this.hitmarker;
    el.className = '';
    void el.offsetWidth; // restart the animation
    el.className = `show ${kind === 'hit' ? '' : kind}`;
  }

  damageNumber(x: number, y: number, amount: number, crit: boolean): void {
    if (this.dmgLayer.querySelectorAll('.dmg').length > 24) this.dmgLayer.querySelector('.dmg')?.remove();
    const el = document.createElement('div');
    el.className = crit ? 'dmg crit' : 'dmg';
    el.textContent = String(Math.round(amount));
    el.style.left = `${x + ((this.dmgCount++ % 5) - 2) * 6}px`;
    el.style.top = `${y}px`;
    el.addEventListener('animationend', () => el.remove());
    this.dmgLayer.append(el);
  }

  /** A comic sound-effect word (POW!, KA-BOOM!) that pops at a screen point and fades. */
  comicWord(x: number, y: number, text: string, kind: WordKind): void {
    while (this.dmgLayer.querySelectorAll('.word').length >= 4) this.dmgLayer.querySelector('.word')?.remove();
    const el = document.createElement('div');
    el.className = `word ${kind}`;
    el.textContent = text;
    el.style.left = `${Math.max(60, Math.min(window.innerWidth - 60, x))}px`;
    el.style.top = `${Math.max(50, Math.min(window.innerHeight - 50, y))}px`;
    el.style.setProperty('--rot', `${(Math.random() - 0.5) * 24}deg`);
    el.addEventListener('animationend', () => el.remove());
    this.dmgLayer.append(el);
  }

  hurt(): void {
    this.vignette.classList.add('hit');
    requestAnimationFrame(() => requestAnimationFrame(() => this.vignette.classList.remove('hit')));
  }

  showBanner(title: string, sub = '', boss = false): void {
    this.bannerTitle.textContent = title;
    this.bannerSub.textContent = sub;
    this.banner.classList.toggle('boss', boss);
    this.banner.hidden = false;
    this.banner.style.animation = 'none';
    void this.banner.offsetWidth;
    this.banner.style.animation = '';
  }

  clearTransient(): void {
    this.dmgLayer.replaceChildren();
    this.banner.hidden = true;
    this.vignette.classList.remove('hit', 'low');
  }
}

export function renderCards(container: HTMLElement, cards: CardSpec[]): void {
  container.replaceChildren(
    ...cards.map((c) => {
      const el = document.createElement('div');
      el.className = ['card', c.rarity ?? '', c.className ?? '', c.onPick ? 'pickable' : ''].join(' ').trim();
      if (c.rarityLabel || c.rarity) {
        const r = document.createElement('div');
        r.className = 'rarity';
        r.textContent = c.rarityLabel ?? c.rarity ?? '';
        el.append(r);
      }
      const name = document.createElement('div');
      name.className = 'name';
      name.textContent = c.name;
      el.append(name);
      if (c.desc) {
        const d = document.createElement('div');
        d.className = 'desc';
        d.textContent = c.desc;
        el.append(d);
      }
      if (c.meta?.length) {
        const m = document.createElement('div');
        m.className = 'meta';
        for (const item of c.meta) {
          const s = document.createElement('span');
          s.textContent = item;
          m.append(s);
        }
        el.append(m);
      }
      if (c.button) {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = c.button.label;
        b.disabled = !!c.button.disabled;
        b.addEventListener('click', c.button.onClick);
        el.append(b);
      }
      if (c.onPick) {
        el.tabIndex = 0;
        el.setAttribute('role', 'button');
        el.addEventListener('click', c.onPick);
        el.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            c.onPick!();
          }
        });
      }
      return el;
    }),
  );
}
