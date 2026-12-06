# Scrap Siege

A post-apocalyptic first-person wave shooter in the browser, with roguelike upgrades. Hold a randomly generated scrapyard against endless waves of mutants. Between waves you collect scrap, buy and upgrade guns, and pick perks that stack for the rest of the run.

It runs on desktop (mouse and keyboard) and on phones (touch controls).

## The look: Ink Blast

The game is drawn like a comic book:
- Cel shading in three tone steps, with thick ink outlines on every model.
- Halftone dots in the shadows, a banded sky and flat outlined clouds.
- Star-burst muzzle flashes and explosions.
- Sound-effect words at big moments only: POW! on kills, HEADSHOT!, KA-BOOM! on explosions and THOOM! on the Behemoth's slam.

You play as **the Scrapper**: bandana mask, goggles, a spiked pauldron and one huge salvaged gauntlet. The Scrapper:
- stands beside the title menu;
- lies knocked out, seeing stars, on the game-over screen;
- is seen in-game as teal sleeves and gloves holding each gun.

Phones get the same detail as desktop.

The `mockups/` folder holds the three art directions that were compared before this one was chosen (`npm run dev`, then open `/mockups/?style=comic&view=play`).

## Run it

```bash
cd scrap-siege
npm install
npm run dev        # http://localhost:5173 (also exposed on your LAN, for phone testing)
npm test           # rules tests (vitest)
npm run build      # typecheck + production build into dist/
```

`dist/` is a static site, so any static host can serve it. It uses relative paths and can live in a subfolder.

URL options:
- `?seed=123` plays a specific arena layout.
- `?debug` shows the FPS and draw-call counter and exposes `window.game`.

The `` ` `` key toggles the FPS counter.

## Controls

| | Desktop | Phone |
|---|---|---|
| Move | WASD | Drag on the left side of the screen |
| Aim | Mouse (pointer lock) | Drag on the right side; dragging the FIRE button also aims |
| Fire | Left click (hold for automatic guns) | FIRE button, with light aim assist |
| Dash | Shift / Space | DASH |
| Reload | R | RELOAD |
| Swap gun | Q / 1 / 2 / mouse wheel | SWAP |
| Pause | Esc | ❚❚ |

## How a run works

- **Waves.** Enemies come in through the four gates, from the side farthest from you. Each wave has more enemies, and they are tougher. Every 5th wave is a boss wave with a **Behemoth**: it ground-slams (a red ring shows where; dash out of it) and summons ghouls.
- **Enemies.**
  - Ghouls rush you.
  - Spitters keep their distance and lob acid.
  - Boomers sprint at you and explode, which also hurts other mutants.
  - Brutes are slow and tanky.
- **Scrap.** Kills drop scrap. Walk near it to pick it up; anything left on the floor is collected automatically when the wave ends.
- **Explosive barrels** chain-react. Use them.
- **Shop** (after every wave):
  - Upgrade your guns, up to level 8. Each level adds 20% damage, and bigger mags come at levels 3 and 6.
  - Buy a second gun, or replace your current one when you already carry two. Guns: Pipe SMG, Scattergun, Salvage Rifle, Coil Rail.
  - Reroll the stock.
  - Buy a medkit.
  - Buy a perk crate.
- **Perks.** You get a free pick of 1 of 3 after wave 2 and after every boss wave. Crates in the shop give more picks. There are 16 perks in three rarities (common, rare, epic), for example Piercing Rounds, Volatile Rounds, Leech, Glass Cannon and Second Wind.
- **Death** ends the run. Your best wave is saved in the browser. "Retry this arena" replays the same layout.

## Code layout

```
src/
  main.ts        entry: detects touch, picks quality settings
  game.ts        game loop, combat, waves, shop/perk flow, game over
  world.ts       three.js scene: sky, lights, ground, baked props, barrels
  enemies.ts     enemy AI, states, attacks, instanced rendering
  player.ts      movement, dash, collision
  input.ts       mouse/keyboard + touch stick/buttons
  effects.ts     particles, tracers, explosions, scrap pickups, warning rings
  hud.ts         DOM HUD, menu cards and comic sound-effect words
  audio.ts       synthesized Web Audio sound effects (no audio files)
  toon.ts        Ink Blast kit: toon and ink materials, limb-animation shader, model baker
  toonModels.ts  mutants, guns with the Scrapper's arms, the full-body Scrapper, pickups
  props.ts       arena props, fence, gates, skyline, clouds, sky dome, ground texture
  -- pure rules, unit tested --
  arena.ts       seeded arena generator (checks every gate is reachable)
  navgrid.ts     nav grid + flow field pathfinding toward the player
  waves.ts       wave composition and scaling
  weapons.ts     gun stats, upgrade costs, damage falloff
  perks.ts       perk definitions and stat computation
  shop.ts        prices and offers
  enemyDefs.ts   enemy stats
  geometry.ts    ray/box/sphere tests and circle-vs-box collision
  rng.ts         seeded RNG
test/rules.test.ts
```

Tech:
- TypeScript, Vite and three.js (WebGL).
- No physics engine and no asset files. All models are built from primitives in code, and all audio is synthesized.
- Each model is baked into one merged mesh plus one outline mesh, so even detailed props cost two draw calls.
- Each enemy type is one instanced mesh. Legs stride, claws and clubs swing, and Boomers wobble in the vertex shader, so animating dozens of mutants costs almost nothing on the CPU.
- Post-processing is a single full-screen pass that does tone mapping, colour grade and halftone together.
- Phones get a lower pixel ratio, smaller shadow maps and fewer enemies alive at once.
