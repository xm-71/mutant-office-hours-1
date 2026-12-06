import type { Theme } from './themes';

interface Extras {
  damageAt: { x: number; y: number } | null;
  labels: { text: string; kind: string; x: number; y: number }[];
}

const ICON = {
  gear: `<svg viewBox="0 0 24 24" class="ico"><path fill="currentColor" d="M10.3 2h3.4l.5 2.6 1.9.8 2.2-1.5 2.4 2.4-1.5 2.2.8 1.9 2.6.5v3.4l-2.6.5-.8 1.9 1.5 2.2-2.4 2.4-2.2-1.5-1.9.8-.5 2.6h-3.4l-.5-2.6-1.9-.8-2.2 1.5-2.4-2.4 1.5-2.2-.8-1.9L2 13.7v-3.4l2.6-.5.8-1.9-1.5-2.2 2.4-2.4 2.2 1.5 1.9-.8zM12 8.5a3.5 3.5 0 100 7 3.5 3.5 0 000-7z"/></svg>`,
  heart: `<svg viewBox="0 0 24 24" class="ico"><path fill="currentColor" d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6z"/></svg>`,
  skull: `<svg viewBox="0 0 24 24" class="ico"><path fill="currentColor" d="M12 2C6.5 2 3 5.6 3 10.2c0 2.8 1.3 4.6 3 5.6V20h3v-2h2v2h2v-2h2v2h3v-4.2c1.7-1 3-2.8 3-5.6C21 5.6 17.5 2 12 2zM8.5 9a2 2 0 110 4 2 2 0 010-4zm7 0a2 2 0 110 4 2 2 0 010-4z"/></svg>`,
  rad: `<svg viewBox="0 0 24 24" class="ico"><circle cx="12" cy="12" r="2.2" fill="currentColor"/><path fill="currentColor" d="M12 2a10 10 0 018.7 5l-6 3.4A3 3 0 0012 9zM3.3 7A10 10 0 0112 2v7a3 3 0 00-2.7 1.4zM12 22a10 10 0 01-8.7-5l6-3.4A3 3 0 0012 15zm8.7-5a10 10 0 01-8.7 5v-7a3 3 0 002.7-1.4z" opacity=".9"/></svg>`,
};

const PERKS = [
  { n: 'Hollow Points', s: 2, r: 'common', g: 'HP' },
  { n: 'Piercing Rounds', s: 1, r: 'rare', g: 'PR' },
  { n: 'Leech', s: 1, r: 'rare', g: 'LE' },
  { n: 'Volatile Rounds', s: 1, r: 'epic', g: 'VR' },
];

function hud(t: Theme, x: Extras): string {
  const ammoPips = Array.from({ length: 30 }, (_, i) => `<i class="${i < 23 ? 'on' : ''}"></i>`).join('');
  const hpSegs = Array.from({ length: 10 }, (_, i) => `<i class="${i < 7 ? 'on' : i < 8 ? 'half' : ''}"></i>`).join('');
  const perkIcons = PERKS.map((p) => `<div class="perk ${p.r}" title="${p.n}"><b>${p.g}</b>${p.s > 1 ? `<sub>×${p.s}</sub>` : ''}</div>`).join('');
  const compass = ['W', '·', '·', 'NW', '·', '·', 'N', '·', '·', 'NE', '·', '·', 'E'].map((c, i) => `<span class="${i === 6 ? 'n' : ''}">${c}</span>`).join('');
  const comic = t.id === 'comic';
  return `
  <div class="hud">
    <div class="h-top">
      ${t.id === 'dusk' ? `<div class="compass">${compass}<em class="threat" style="left:22%"></em><em class="threat" style="left:63%"></em><em class="threat" style="left:71%"></em></div>` : ''}
      <div class="wave"><span class="wave-k">${comic ? 'WAVE' : 'Wave'}</span><span class="wave-n">10</span></div>
      <div class="hostiles">${ICON.skull}<span>17 hostiles</span></div>
      <div class="boss"><div class="boss-name">${t.id === 'toxic' ? '&gt; BEHEMOTH DETECTED' : 'Behemoth'}</div><div class="boss-bar"><div style="width:64%"></div></div></div>
    </div>
    <div class="h-scrap">${ICON.gear}<span>1,284</span></div>
    ${t.id === 'toxic' ? `<div class="h-rad">${ICON.rad}<div><div class="rad-k">RAD</div><div class="rad-bar"><div style="width:38%"></div></div></div></div>` : ''}
    <div class="h-vitals">
      <div class="perks">${perkIcons}</div>
      <div class="hp-row">${ICON.heart}<div class="hp-bar">${hpSegs}</div><span class="hp-n">72</span></div>
      <div class="dash-row"><span>${comic ? 'DASH!' : 'Dash'}</span><div class="dash-bar"><div></div></div></div>
      ${t.id === 'dusk' ? `<svg class="pulse" viewBox="0 0 200 30"><polyline fill="none" stroke="currentColor" stroke-width="2" points="0,15 50,15 60,15 66,4 72,26 78,15 120,15 128,15 134,6 140,24 146,15 200,15"/></svg>` : ''}
    </div>
    <div class="h-weapon">
      <div class="w-name">Salvage Rifle <b>Lv4</b></div>
      <div class="w-ammo"><span class="a-n">23</span><span class="a-m">/ 38</span></div>
      <div class="pips">${ammoPips}</div>
      <div class="w-alt">Alt: Scattergun Lv2 <kbd>Q</kbd></div>
    </div>
    <div class="xhair"><i></i><i></i><i></i><i></i><b></b></div>
    <div class="hitm"><i></i><i></i><i></i><i></i></div>
    ${x.damageAt ? `<div class="dmg" style="left:${x.damageAt.x + 70}px;top:${x.damageAt.y - 90}px">${comic ? '96!' : '96'}<small>HEADSHOT</small></div><div class="dmg small" style="left:${x.damageAt.x + 120}px;top:${x.damageAt.y - 30}px">48</div>` : ''}
    <div class="killfeed"><div>${comic ? 'POW! ' : ''}Ghoul ✕ <b>headshot</b></div><div>Boomer ✕ <b>+6 scrap</b></div></div>
  </div>`;
}

function card(name: string, desc: string, meta: string[], btn: string, cls = '', tag = '') {
  return `<div class="card ${cls}">${tag ? `<div class="tag">${tag}</div>` : ''}<div class="c-name">${name}</div><div class="c-desc">${desc}</div><div class="c-meta">${meta.map((m) => `<span>${m}</span>`).join('')}</div>${btn ? `<button class="${btn.startsWith('!') ? 'off' : ''}">${btn.replace(/^!/, '')}</button>` : ''}</div>`;
}

function shop(t: Theme): string {
  return `
  <div class="shop-wrap"><div class="shop">
    <header><div><h2>${t.id === 'comic' ? 'Wave 10 — Cleared!' : 'Wave 10 cleared'}</h2><p>HP 72 / 125 · Hollow Points ×2 · Piercing Rounds · Leech · Volatile Rounds</p></div><div class="s-scrap">${ICON.gear}<span>1,284</span></div></header>
    <h3>Your guns</h3>
    <div class="grid two">
      ${card('Salvage Rifle · Lv4', 'Accurate, steady, full auto.', ['DMG 38', 'RPM 545', 'MAG 38'], 'Upgrade to Lv5 · ⚙ 412', 'equipped', 'Equipped')}
      ${card('Scattergun · Lv2', '8 pellets, brutal up close.', ['DMG 13×8', 'RPM 80', 'MAG 6'], 'Upgrade to Lv3 · ⚙ 186', '', 'Holstered')}
    </div>
    <h3>Black market</h3>
    <div class="grid three">
      ${card('Coil Rail', 'Pierces 4 enemies per shot.', ['DMG 150', 'RPM 67', 'MAG 5'], 'Buy · ⚙ 220', 'rare', 'Replaces Scattergun')}
      ${card('Pipe SMG', 'Fast and inaccurate.', ['DMG 11', 'RPM 800', 'MAG 32'], 'Buy · ⚙ 60')}
      ${card('Reroll stock', 'New weapons on the table.', [], 'Reroll · ⚙ 10')}
    </div>
    <h3>Supplies</h3>
    <div class="grid two">
      ${card('Medkit', 'Restore 50% of max HP.', [], 'Buy · ⚙ 50')}
      ${card('Perk crate', 'Choose 1 of 3 random perks.', [], 'Open · ⚙ 158', 'epic', 'Perk')}
    </div>
    <button class="next">Start wave 11</button>
  </div></div>`;
}

const BIO: Record<string, { role: string; stats: [string, string][]; kit: string[] }> = {
  dusk: { role: 'Scavenger · drifter', stats: [['Health', '100'], ['Speed', '6.6 m/s'], ['Dash', '2.2 s']], kit: ['Gas mask with amber goggles', 'Duster coat, bedroll pack', 'Wire-wrapped salvage rifle'] },
  toxic: { role: 'Decon diver · radiation zone', stats: [['Health', '100'], ['Speed', '6.6 m/s'], ['Dash', '2.2 s']], kit: ['Sealed hazmat suit', 'Twin air tanks, glowing visor', 'Wrist Geiger counter'] },
  comic: { role: 'Junkyard brawler', stats: [['Health', '100'], ['Speed', '6.6 m/s'], ['Dash', '2.2 s']], kit: ['Spiked shoulder pauldron', 'Bandana mask, goggles up top', 'One huge scrap gauntlet'] },
};

function charCard(t: Theme): string {
  const b = BIO[t.id];
  return `<div class="char-card">
    <div class="cc-style">${t.name}</div>
    <h1>${t.player.title}</h1>
    <div class="cc-role">${b.role}</div>
    <p>${t.player.tagline}</p>
    <dl>${b.stats.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>
    <ul>${b.kit.map((k) => `<li>${k}</li>`).join('')}</ul>
  </div>`;
}

const ROLE: Record<string, string> = { ghoul: 'Rusher', spitter: 'Ranged acid', boomer: 'Explodes', brute: 'Tank', behemoth: 'Boss · every 5th wave' };

function labels(x: Extras): string {
  return `<div class="labels">${x.labels.map((l) => `<div class="lbl ${l.kind === 'behemoth' ? 'top' : ''}" style="left:${l.x}px;top:${Math.max(10, Math.min(l.y, window.innerHeight - 70))}px"><b>${l.text}</b><span>${ROLE[l.kind]}</span></div>`).join('')}</div>`;
}

export function buildOverlay(t: Theme, view: string, x: Extras): void {
  const root = document.getElementById('overlay')!;
  root.innerHTML = view === 'play' ? hud(t, x) : view === 'shop' ? shop(t) : view === 'char' ? charCard(t) : labels(x);
}
