/* The game itself: the player's ship and its weapons, the stage scrolling past, the enemies
   and their bullets, power-ups, explosions, and the run of a game from GET READY to the high
   score table. arcade.js owns the screen, and calls update() sixty times a second and
   render() once a frame.

   The ship is placed by its top left corner, as it is drawn; everything else by its centre. */

import * as art from './art.js';
import { hardware } from './hardware.js';
import { stage as makeStage } from './stage.js';
import { CSS, H, PH, W, WIDEST, blit, canvasOf, canvasOfHardware, circlePoints, disc, ditherCanvas, sprite, text } from './screen.js';
import { KINDS, MOVES, drawEnemy, spawnWave } from './cast.js';
import { Boss } from './boss.js';
import { drawCards, drawHud } from './hud.js';

const { AMBER, BLUE, BROWN, CYAN, DGREY, GREY, LBLUE, LGREEN, LGREY, PINK, RED, WHITE, YELLOW } = art;

/* How fast the stage scrolls, in pixels a frame: R-Type's stately pace. */
const SCROLL = 0.5;

/* Where the high score table is kept. boot.js reads it too, to put the high score on the
   start button. */
export const SCORES_KEY = 'rethinkify-scores';

const FIRE = [WHITE, YELLOW, YELLOW, AMBER, AMBER, RED, BROWN, DGREY];
const WORLD = new Set(['ready', 'play', 'warning', 'boss', 'clear', 'over']);
const PAUSABLE = new Set(['ready', 'play', 'warning', 'boss', 'clear']);

const clamp = (v, lo, hi) => (!Number.isFinite(v) || v < lo ? lo : v > hi ? hi : v);
const rand = (lo, hi) => lo + Math.random() * (hi - lo);
const pick = (list) => list[Math.floor(Math.random() * list.length)];

/* Removes entries where `keep(item)` is false, in place without allocating a new array. */
function compact(list, keep) {
  let out = 0;
  for (let i = 0; i < list.length; i++) {
    if (keep(list[i])) list[out++] = list[i];
  }
  list.length = out;
}

/* The attract mode can be WIDEST pixels across where the arcade is W, so at the end of a stage
   it shows that much more of the boss arena than the arcade does. The arena is flat, so this
   carries it on, in the terrain's heights and in its picture, rather than making a longer
   stage, which would draw the rest of the stage differently. The picture repeats the arena's
   last W pixels, which are always within its flat stretch. */
function lengthen(level, terrain, baseW, px) {
  const grow = (heights) => {
    const longer = new Int16Array(heights.length + px / 2);
    longer.set(heights);
    return longer.fill(heights[heights.length - 1], heights.length);
  };
  level.floor = grow(level.floor);
  level.ceil = grow(level.ceil);
  level.ground = grow(level.ground);
  level.cols = level.floor.length;
  const g = terrain.getContext('2d');
  const from = baseW - W;
  for (let x = baseW; x < baseW + px; x += W) g.drawImage(terrain, from, 0, W, terrain.height, x, 0, W, terrain.height);
}

/* A table to beat on the first game, signed by the chips inside a C64. */
const DEFAULT_SCORES = [
  { name: 'ZAC', score: 50000, stage: 5 },
  { name: 'SID', score: 40000, stage: 4 },
  { name: 'VIC', score: 30000, stage: 3 },
  { name: 'CIA', score: 20000, stage: 2 },
  { name: 'PLA', score: 10000, stage: 1 },
];

function loadScores() {
  try {
    const saved = JSON.parse(localStorage.getItem(SCORES_KEY) ?? 'null');
    const valid = Array.isArray(saved)
      ? saved
          .filter((s) => typeof s?.name === 'string' && Number.isFinite(s?.score))
          .map((s) => ({ name: s.name, score: s.score, stage: Number.isFinite(s.stage) ? s.stage : 1 }))
      : [];
    if (valid.length) return valid.sort((a, b) => b.score - a.score).slice(0, 5);
  } catch {
    // Storage may be off, or hold something else; the default table will do.
  }
  return DEFAULT_SCORES.map((s) => ({ ...s }));
}

function saveScores(scores) {
  try {
    localStorage.setItem(SCORES_KEY, JSON.stringify(scores));
  } catch {
    // Not saved this time, which only matters to the player's pride.
  }
}

/* Power-ups: S overclocks the ship, W adds guns, B adds a coprocessor pod, and * is a bonus. */
const PICKUPS = {
  S: { colour: YELLOW, name: 'OVERCLOCK', stat: 'speed', max: 3 },
  W: { colour: LGREEN, name: 'WEAPON -O3', stat: 'weapon', max: 4 },
  B: { colour: LBLUE, name: 'COPROC POD', stat: 'pods', max: 2 },
  '*': { colour: PINK, name: '1000' },
};

/* Stage-independent sprites and masks, built once and shared between the attract mode and the
   playable arcade so opening the cabinet skips regenerating them. */
let sharedAssets = null;
function assets() {
  if (!sharedAssets) {
    const endo = art.endoskeleton();
    sharedAssets = {
      ship: sprite(art.ship()),
      podSprites: art.podFrames().map((b) => sprite(b)),
      bulletSprites: art.bulletFrames().map((b) => sprite(b)),
      capsules: Object.fromEntries(Object.entries(PICKUPS).map(([k, v]) => [k, sprite(art.capsule(v.colour, k))])),
      robot: endo.frames.map((poses) => poses.map((f) => ({ ...sprite(f.bitmap), muzzle: f.muzzle }))),
      skull: sprite(endo.skull),
      dither: ditherCanvas(),
    };
  }
  return sharedAssets;
}

export class Game {
  /* `demo` is the title screen's attract mode: `input` is then a pilot (pilot.js) rather than
     a player, and after a game over it starts again rather than asking for initials, so
     nothing goes on the high score table. Its playfield can also be wider than the arcade's
     (`width`, up to WIDEST): the stage is the same, and its waves still arrive where they would
     in the arcade, but there is more of it to either side of the portrait. */
  constructor(g, input, sound, calm, { demo = false, width = W, pixelScale = 1 } = {}) {
    this.g = g;
    this.input = input;
    this.sound = sound;
    this.calm = calm;
    this.demo = demo;
    this.width = width;
    this.pixelScale = pixelScale;
    this.scores = loadScores();
    Object.assign(this, assets());
    this._pods = [
      { x: 0, y: 0 },
      { x: 0, y: 0 },
    ];
    this._beamTops = new Int16Array(64);
    this.t = 0;
    this.paused = false;
    this.shake = 0;
    this.muzzle = 0;
    this.onMute = null;
    this.onPause = null;
    this.newGame();
  }

  // ---------- the run of a game ----------

  newGame() {
    this.score = 0;
    this.lives = 2;
    this.nextLife = 20000;
    this.newEntry = null;
    this.respawnIn = 0;
    this.player = { x: -40, y: PH / 2 - 6, alive: true, speed: 0, weapon: 1, pods: 0, orbit: 0, charge: 0, held: 0, cool: 0, invuln: 0, flyIn: true };
    // The same game every time; a pilot plays each one a little differently.
    this.input.newGame?.();
    this.startStage(0);
  }

  startStage(index) {
    const st = makeStage(index);
    this.st = st;
    this.stageIndex = index;
    const cast = art.enemySet(st.seed, st.look);
    this.sprites = Object.fromEntries(Object.entries(cast).map(([name, frames]) => [name, frames.map((b) => sprite(b))]));
    this.sprites.robot = this.robot;
    const ground = art.terrain(st.level, st.look);
    const extraW = this.demo ? WIDEST - W : 0;
    this.terrain = canvasOf(ground, { widen: true, extraW });
    const baseW = ground.w * 2;
    // Stamp each retro computer and era peripheral onto the terrain canvas in crisp hi-res
    // artist colours, standing flush on its flat machined floor plinth.
    const tg = this.terrain.getContext('2d');
    tg.imageSmoothingEnabled = false;
    for (const p of st.level.props ?? []) {
      const hw = hardware(p.kind);
      tg.drawImage(canvasOfHardware(hw), p.x * 2, PH - p.base - hw.h);
    }
    if (extraW) lengthen(st.level, this.terrain, baseW, extraW);
    this.introCpu = st.info.cpuSprite ? canvasOfHardware(hardware(st.info.cpuSprite)) : null;
    this.skyline = canvasOf(art.skyline(st.seed, st.look.skyline), { widen: true });
    this.ceilSkyline = canvasOf(art.ceilingSkyline(st.seed, st.look.skyline), { widen: true });
    this.midFloor = canvasOf(art.midHorizon(st.seed, st.look.skyline), { widen: true });
    this.midCeil = canvasOf(art.midCeiling(st.seed, st.look.skyline), { widen: true });
    this.bossArt = art.boss(st.seed, st.look, st.info.kind);
    this.initStars(this.width);
    this.scrollX = 0;
    this.scrollSpeed = 0;
    this.waveAt = 0;
    this.enemies = [];
    this.bullets = [];
    this.shots = [];
    this.beams = [];
    this.pickups = [];
    this.particles = [];
    this.popups = [];
    this.warnings = [];
    this.boss = null;
    this.noMiss = true;
    this.bonus = 0;
    this.respawnIn = 0;
    Object.assign(this.player, { x: -40, y: PH / 2 - 6, alive: true, flyIn: true, invuln: 120, charge: 0, held: 0 });
    this.sound.charge(0);
    this.enter('ready');
    this.sound.tune('stage', st.seed, { stage: index });
  }

  /* Ninety stars to the arcade's screen, and as many more as a wider one needs, sorted by
     (layer, colour) so drawBackdrop can batch them in a few path fills. */
  initStars(width) {
    const st = this.st;
    const count = Math.round((90 * width) / W);
    const stars = Array.from({ length: count }, (_, i) => {
      const layer = i < (count * 5) / 9 ? 0 : i < (count * 13) / 15 ? 1 : 2;
      return {
        x: rand(0, width),
        y: rand(0, PH),
        v: [0.1, 0.3, 0.75][layer] * rand(0.8, 1.2),
        c: st.look.stars[layer === 0 ? Math.floor(rand(0, 2)) : layer + 1],
        layer,
        twinkle: Math.floor(rand(0, 200)),
      };
    });
    stars.sort((a, b) => a.layer - b.layer || a.c - b.c);
    this.stars = stars;
  }

  /* Resizes the playfield (used by the attract mode when the window changes width). */
  resize(width) {
    if (width === this.width) return;
    this.width = width;
    if (this.player && !this.player.flyIn && this.state !== 'clear') {
      this.player.x = clamp(this.player.x, 0, width - 32);
    }
    this.initStars(width);
    this.boss?.resize(width);
  }

  /* Jump directly to stage `index` (0-4 for levels 1-5) for testing, unpausing and
     ensuring the player has an active ship. */
  jumpToStage(index) {
    this.setPaused(false);
    this.lives = Math.max(this.lives, 2);
    this.newEntry = null;
    this.respawnIn = 0;
    this.startStage(index);
  }

  enter(state) {
    this.state = state;
    this.stateT = 0;
  }

  update() {
    const input = this.input;
    input.poll(this);
    if (input.took('mute') && this.state !== 'initials') this.onMute?.(this.sound.toggleMute());
    if (PAUSABLE.has(this.state) && (input.took('pause') || (this.paused && input.tapped))) this.setPaused(!this.paused);
    if (!this.paused) {
      this.t++;
      this.stateT++;
      if (WORLD.has(this.state)) this.updateWorld();
      this.advance();
    }
    input.endFrame();
  }

  setPaused(on) {
    if (on === this.paused || (on && !PAUSABLE.has(this.state))) return;
    this.paused = on;
    if (on) this.sound.pause();
    else this.sound.resume();
    this.onPause?.(on);
  }

  /* Moves the game on from one part to the next. */
  advance() {
    const t = this.stateT;
    switch (this.state) {
      case 'ready':
        if (t >= 150) this.enter('play');
        break;
      case 'play':
        if (this.scrollX >= this.st.length) {
          this.enter('warning');
          this.sound.silence();
          this.sound.sfx('warn');
        }
        break;
      case 'warning':
        if (t >= 200) {
          this.boss = new Boss(this, this.bossArt);
          this.enter('boss');
          this.sound.tune('boss', this.st.seed);
        }
        break;
      case 'boss':
        if (this.boss.phase === 'gone') this.clearStage();
        break;
      case 'clear':
        if (t >= (this.stageIndex % 5 === 4 ? 420 : 330)) this.startStage(this.stageIndex + 1);
        break;
      case 'over':
        if (this.demo) {
          if (t >= 120) this.newGame();
        } else if (t >= 300 || (t > 60 && this.input.confirmed())) this.afterGameOver();
        break;
      case 'initials':
        this.updateInitials();
        break;
      case 'scores':
        if (t > 30 && this.input.confirmed()) this.newGame();
        break;
    }
  }

  clearStage() {
    // Account for a death that happened during the boss's dying sequence rather than granting
    // a free life (or letting a 0-life player resurrect into the next stage).
    if (!this.player.alive) {
      if (this.lives === 0) {
        this.gameOver();
        return;
      }
      this.lives--;
    }
    this.enter('clear');
    this.respawnIn = 0;
    this.bonus = this.noMiss ? 5000 : 0;
    if (this.bonus) this.addScore(this.bonus);
    for (const e of this.enemies) this.explode(e.x, e.y, 1);
    this.enemies = [];
    this.bullets = [];
    this.sound.charge(0);
    this.sound.tune('clear', this.st.seed, { stage: this.stageIndex });
  }

  gameOver() {
    const fromBoss = this.state === 'boss';
    this.enter('over');
    this.respawnIn = 0;
    this.sound.charge(0);
    this.sound.tune('over', this.st.seed, { stage: fromBoss ? 5 : this.stageIndex });
  }

  afterGameOver() {
    const last = this.scores[this.scores.length - 1];
    if (this.score > 0 && (this.scores.length < 5 || this.score > last.score)) {
      // Initials take a keyboard or a pad; on a touch screen the score is simply yours.
      if (this.input.touched) this.record('YOU');
      else {
        this.entry = { letters: ['A', 'A', 'A'], pos: 0 };
        this.enter('initials');
      }
    } else this.enter('scores');
  }

  record(name) {
    this.newEntry = { name, score: this.score, stage: this.stageIndex + 1 };
    this.scores.push(this.newEntry);
    this.scores.sort((a, b) => b.score - a.score);
    this.scores.length = Math.min(5, this.scores.length);
    saveScores(this.scores);
    this.enter('scores');
  }

  /* Three letters, arcade style: up and down change one, fire moves on; or type them. */
  updateInitials() {
    const e = this.entry;
    const input = this.input;
    const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.!? ';
    const next = () => {
      this.sound.sfx('select');
      if (++e.pos > 2) this.record(e.letters.join('').trim() || 'ACE');
    };
    if (input.typed.length) {
      for (const ch of input.typed) {
        if (this.state !== 'initials') break;
        if (ch === '\b') {
          if (e.pos > 0) {
            e.pos--;
            this.sound.sfx('select');
          }
          continue;
        }
        e.letters[e.pos] = ch;
        next();
      }
      return;
    }
    if (input.took('up') || input.took('down')) {
      const i = ALPHABET.indexOf(e.letters[e.pos]);
      e.letters[e.pos] = ALPHABET[(i + (input.took('up') ? 1 : -1) + ALPHABET.length) % ALPHABET.length];
      this.sound.sfx('select');
    }
    if (input.took('left') && e.pos > 0) e.pos--;
    if (input.took('right') || input.took('fire')) next();
  }

  // ---------- the world ----------

  updateWorld() {
    const st = this.st;
    const moving = (this.state === 'ready' || this.state === 'play') && this.scrollX < st.length;
    this.scrollSpeed = moving ? SCROLL : 0;
    this.scrollX = Math.min(st.length, this.scrollX + this.scrollSpeed);
    // A wave comes in at the right edge of the arcade's screen as it reaches the wave's place in
    // the stage. A wider screen's right edge gets there sooner, so its waves come in sooner, at
    // the same place; and at the start of a stage it already reaches past its first few waves,
    // so those start out at their places rather than all at once at the edge.
    const ahead = this.scrollX + this.width - W;
    while (this.waveAt < st.waves.length && st.waves[this.waveAt].at <= ahead) {
      const w = st.waves[this.waveAt++];
      spawnWave(this, w, w.at + W - this.scrollX);
    }
    for (const s of this.stars) {
      s.x -= s.v * (moving ? 2 : 1);
      if (s.x < 0) {
        s.x += this.width;
        s.y = rand(0, PH);
      }
    }
    if (this.shake > 0) this.shake--;
    this.updatePlayer();
    this.updateShots();
    this.updateEnemies();
    this.boss?.update();
    this.updateBullets();
    this.updatePickups();
    this.updateEffects();
    this.collide();
  }

  /* Whether a point on screen is inside the terrain. */
  solid(x, y) {
    const L = this.st.level;
    const col = Math.floor((this.scrollX + x) / 2);
    if (col < 0 || col >= L.cols) return false;
    return y >= PH - L.floor[col] || y < L.ceil[col];
  }

  updatePlayer() {
    const p = this.player;
    const input = this.input;
    if (!p.alive) {
      if (this.respawnIn > 0 && --this.respawnIn === 0) this.respawn();
      return;
    }
    const leaving = this.state === 'clear';
    if (p.flyIn) {
      p.x += 1.5;
      if (p.x >= 36) p.flyIn = false;
    } else if (leaving) {
      p.x += Math.min(5, 1 + this.stateT * 0.05);
    } else {
      const speed = 1.25 + 0.35 * p.speed;
      const m = input.move();
      p.x = clamp(p.x + m.x * speed + input.drag.x, 0, this.width - 32);
      p.y = clamp(p.y + m.y * speed + input.drag.y, 1, PH - 13);
    }
    if (p.invuln > 0) p.invuln--;
    p.orbit += 0.05;

    // Holding fire shoots and charges the beam; letting go fires the beam if it has charge.
    const firing = input.fire && !p.flyIn && !leaving && this.state !== 'over';
    if (firing) {
      if (p.cool <= 0) {
        this.volley();
        p.cool = p.weapon >= 4 ? 6 : 7;
      }
      if (++p.held > 12) p.charge = Math.min(1, p.charge + 1 / 70);
    } else {
      if (p.charge >= 0.3 && !leaving && this.state !== 'over') this.fireBeam(p.charge);
      p.charge = 0;
      p.held = 0;
    }
    if (p.cool > 0) p.cool--;
    this.sound.charge(p.charge);
    if (p.charge > 0.05 && this.t % 2 === 0) {
      // Sparks drawn into the nose while the beam charges.
      const a = rand(0, Math.PI * 2);
      const d = rand(10, 18);
      this.particles.push({
        kind: 'spark',
        x: p.x + 31 + Math.cos(a) * d,
        y: p.y + 7 + Math.sin(a) * d,
        vx: (-Math.cos(a) * d) / 8,
        vy: (-Math.sin(a) * d) / 8,
        drag: 1,
        life: 0,
        max: 8,
        c: pick([LBLUE, WHITE, CYAN]),
      });
    }
    if (!leaving && !p.flyIn) this.checkTerrain(p);
  }

  checkTerrain(p) {
    const hull = [
      [p.x + 28, p.y + 7],
      [p.x + 10, p.y + 3],
      [p.x + 12, p.y + 10],
      [p.x + 3, p.y + 7],
    ];
    if (!hull.some(([x, y]) => this.solid(x, y))) return;
    if (p.invuln > 0) {
      // Still shielded after a respawn: nudge the ship back into the open rather than lose it.
      const L = this.st.level;
      const col = clamp(Math.floor((this.scrollX + p.x + 16) / 2), 0, L.cols - 1);
      p.y += Math.sign((L.ceil[col] + PH - L.floor[col]) / 2 - 6 - p.y) * 2;
    } else this.killPlayer();
  }

  volley() {
    const p = this.player;
    const x = p.x + 30;
    const y = p.y + 7;
    const add = (dx, dy, vx, vy) => this.shots.push({ x: x + dx, y: y + dy, vx, vy, dmg: 1 });
    if (p.weapon === 1) add(0, 0, 6, 0);
    else if (p.weapon === 2) {
      add(-4, 0, 5.6, 1.6);
      add(0, 0, 6, 0);
    } else if (p.weapon === 3) {
      add(-4, 0, 5.6, 1.6);
      add(0, -3, 6, 0);
      add(-4, 0, 5.6, -1.6);
      add(0, 3, 6, 0);
    } else {
      add(-4, 0, 5.8, 1.8);
      add(0, 0, 6.5, 0);
      add(-4, 0, 5.8, -1.8);
      add(0, -5, 6.5, 0);
      add(0, 5, 6.5, 0);
    }
    const podCount = this.fillPods();
    for (let i = 0; i < podCount; i++) {
      const pod = this._pods[i];
      this.shots.push({ x: pod.x + 5, y: pod.y, vx: 5, vy: 0, dmg: 1, pod: true });
    }
    this.muzzle = 3;
    this.sound.sfx('shot');
  }

  /* Pods circle the ship, mostly above and below it, and soak up bullets. Writes into `this._pods`
     and returns how many are active. */
  fillPods() {
    const p = this.player;
    const n = p.alive ? p.pods : 0;
    for (let i = 0; i < n; i++) {
      const a = p.orbit + i * Math.PI;
      this._pods[i].x = p.x + 14 + Math.cos(a) * 6;
      this._pods[i].y = p.y + 6 + Math.sin(a) * 17;
    }
    return n;
  }

  fireBeam(charge) {
    const p = this.player;
    this.beams.push({ x: p.x + 28, y: p.y + 7, h: Math.round(4 + 12 * charge), len: 0, dmg: Math.round(3 + 14 * charge), hit: new Set(), t: 0 });
    this.sound.sfx('beam');
    if (charge >= 1) this.shake = Math.max(this.shake, 4);
  }

  updateShots() {
    for (const s of this.shots) {
      s.x += s.vx;
      s.y += s.vy;
      if (s.x > this.width + 8 || s.y < -8 || s.y > PH + 8) s.dead = true;
      else if (this.solid(s.x, s.y)) {
        s.dead = true;
        this.spark(s.x, s.y, GREY, 2);
      }
    }
    compact(this.shots, (s) => !s.dead);
    for (const b of this.beams) {
      b.x += 7;
      b.len = Math.min(52, b.len + 7);
      b.t++;
    }
    compact(this.beams, (b) => b.x - b.len < this.width + 4);
    if (this.muzzle > 0) this.muzzle--;
  }

  addEnemy(kind, x, y, extra = {}) {
    const k = KINDS[kind];
    const hp = k.hp > 1 ? k.hp + this.st.hard.toughness * (k.big ? 8 : 1) : k.hp;
    const e = { kind, x, y, vx: 0, vy: 0, t: 0, flash: 0, ...k, hp, max: hp, sprites: this.sprites[k.sprite ?? kind], ...extra };
    this.enemies.push(e);
    return e;
  }

  updateEnemies() {
    for (const e of this.enemies) {
      e.t++;
      if (e.flash > 0) e.flash--;
      if (e.ground) e.x -= this.scrollSpeed;
      MOVES[e.move](this, e);
      if (e.dying > 0 && --e.dying === 0) this.killEnemy(e);
      const off = e.vx > 0 ? e.x > this.width + 60 : e.x < -70;
      if (off || e.y < -50 || e.y > PH + 50) e.gone = true;
    }
    compact(this.enemies, (e) => !e.dead && !e.gone);
    for (const w of this.warnings) w.t++;
    compact(this.warnings, (w) => w.t < 80);
  }

  /* An enemy shot at the ship, if it is on screen and not point blank. */
  aim(e, speed = 1, offset = 0) {
    const p = this.player;
    if (!p.alive || e.x > this.width - 6 || e.x < 10) return;
    const dx = p.x + 16 - e.x;
    const dy = p.y + 7 - e.y;
    if (dx * dx + dy * dy < 1600) return;
    this.shoot(e.x, e.y, Math.atan2(dy, dx) + offset, this.st.hard.bulletSpeed * speed, true);
  }

  shoot(x, y, angle, speed, noisy = false, glyph = null) {
    const b = { x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, glyph };
    this.bullets.push(b);
    if (noisy) this.sound.sfx('enemy');
    return b;
  }

  damage(e, dmg) {
    if (e.dead || e.dying) return;
    e.hp -= dmg;
    e.flash = 3;
    if (e.hp <= 0) this.killEnemy(e);
    else this.sound.sfx('hit');
  }

  killEnemy(e) {
    if (e.dead) return;
    e.dead = true;
    this.addScore(e.score, e.x, e.y, e.score >= 300);
    this.explode(e.x, e.y, e.big ? 3 : 1);
    this.sound.sfx(e.big ? 'boom' : 'pop');
    if (e.burst) {
      const n = 6 + Math.min(4, this.stageIndex);
      for (let i = 0; i < n; i++) this.shoot(e.x, e.y, (i / n) * Math.PI * 2 + e.t * 0.1, this.st.hard.bulletSpeed * 0.7);
    }
    e.segments?.forEach((s, i) => {
      if (!s.dead) s.dying = 6 + i * 5;
    });
    if (e.kind === 'robot') this.wreck(e);
    if (e.drop || e.big) this.drop(e.x, e.y);
    if (e.group && ++e.group.killed === e.group.size) {
      if (Math.random() < 0.5) this.drop(e.x, e.y);
      else this.addScore(1000, e.x, e.y - 8, true);
    }
  }

  updateBullets() {
    const podCount = this.fillPods();
    const pods = this._pods;
    for (const b of this.bullets) {
      b.x += b.vx;
      b.y += b.vy;
      if (b.x < -8 || b.x > this.width + 8 || b.y < -8 || b.y > PH + 8 || this.solid(b.x, b.y)) {
        b.dead = true;
        continue;
      }
      for (let i = 0; i < podCount; i++) {
        if (Math.abs(pods[i].x - b.x) < 6 && Math.abs(pods[i].y - b.y) < 6) {
          b.dead = true;
          this.spark(b.x, b.y, LBLUE, 3);
          break;
        }
      }
    }
    compact(this.bullets, (b) => !b.dead);
  }

  /* Drops a power-up, chosen from what the ship still lacks. */
  drop(x, y) {
    const p = this.player;
    const wants = [];
    if (p.weapon < 4) wants.push('W', 'W');
    if (p.pods < 2) wants.push('B');
    if (p.speed < 3) wants.push('S');
    this.pickups.push({ x, y, y0: y, type: wants.length ? pick(wants) : '*', t: 0 });
  }

  updatePickups() {
    const p = this.player;
    for (const k of this.pickups) {
      k.t++;
      k.x -= 0.6;
      k.y = k.y0 + Math.sin(k.t * 0.08) * 4;
      if (p.alive && Math.abs(k.x - (p.x + 16)) < 16 && Math.abs(k.y - (p.y + 7)) < 10) {
        k.dead = true;
        this.collect(k.type, k.x, k.y);
      } else if (k.x < -12) k.dead = true;
    }
    compact(this.pickups, (k) => !k.dead);
  }

  collect(type, x, y) {
    const p = this.player;
    const kind = PICKUPS[type];
    this.sound.sfx('power');
    if (kind.stat && p[kind.stat] < kind.max) {
      p[kind.stat]++;
      this.popup(kind.name, x, y);
    } else {
      const points = type === '*' ? 1000 : 500;
      this.addScore(points, x, y, true);
    }
  }

  addScore(points, x = 0, y = 0, show = false) {
    if (this.state === 'over') return;
    this.score += points;
    if (show) this.popup(String(points), x, y);
    let earned = false;
    while (this.score >= this.nextLife) {
      this.lives++;
      this.nextLife += this.nextLife < 60000 ? 40000 : 60000;
      earned = true;
    }
    if (earned) {
      this.sound.sfx('oneup');
      this.popup('1UP', this.player.x + 16, this.player.y - 4);
    }
  }

  killPlayer() {
    const p = this.player;
    if (!p.alive || p.invuln > 0) return;
    p.alive = false;
    this.explode(p.x + 16, p.y + 7, 3);
    this.sound.sfx('die');
    this.sound.charge(0);
    this.noMiss = false;
    this.respawnIn = 150;
    // Losing a ship costs a little of everything, but not all of it.
    p.weapon = Math.max(1, p.weapon - 1);
    p.speed = Math.max(0, p.speed - 1);
    p.pods = Math.max(0, p.pods - 1);
    p.charge = 0;
    p.held = 0;
  }

  respawn() {
    if (this.lives === 0) {
      this.gameOver();
      return;
    }
    this.lives--;
    const L = this.st.level;
    const col = clamp(Math.floor((this.scrollX + 40) / 2), 0, L.cols - 1);
    const y = clamp((L.ceil[col] + PH - L.floor[col]) / 2 - 6, 1, PH - 13);
    Object.assign(this.player, { alive: true, flyIn: true, x: -36, y, invuln: 150 });
    for (const b of this.bullets) this.spark(b.x, b.y, LGREY, 1);
    this.bullets = [];
  }

  collide() {
    for (const s of this.shots) {
      for (const e of this.enemies) {
        if (e.dead || e.dying || e.delay > 0) continue;
        if (Math.abs(s.x - e.x) < e.hw + 3 && Math.abs(s.y - e.y) < e.hh + 2) {
          s.dead = true;
          this.spark(s.x, s.y, WHITE, 2);
          this.damage(e, s.dmg);
          break;
        }
      }
      if (!s.dead && this.boss?.hitByShot(s)) s.dead = true;
    }
    compact(this.shots, (s) => !s.dead);
    for (const b of this.beams) {
      const x0 = b.x - b.len;
      const y0 = b.y - b.h / 2 - 2;
      const y1 = b.y + b.h / 2 + 2;
      for (const e of this.enemies) {
        if (e.dead || e.dying || e.delay > 0 || b.hit.has(e)) continue;
        if (e.x + e.hw > x0 && e.x - e.hw < b.x && e.y + e.hh > y0 && e.y - e.hh < y1) {
          b.hit.add(e);
          this.damage(e, b.dmg);
        }
      }
      this.boss?.hitByBeam(b);
    }
    const p = this.player;
    if (!p.alive || p.invuln > 0 || this.state === 'clear') return;
    const px = p.x + 16;
    const py = p.y + 7;
    const rammed = this.enemies.some((e) => !e.dead && !e.dying && !(e.delay > 0) && Math.abs(px - e.x) < e.hw + 10 && Math.abs(py - e.y) < e.hh + 3);
    const shot = this.bullets.some((b) => Math.abs(px - b.x) < 5 && Math.abs(py - b.y) < 3.5);
    if (rammed || shot || this.boss?.touches(px, py)) this.killPlayer();
  }

  // ---------- effects ----------

  explode(x, y, size = 1) {
    if (this.particles.length > 700) return;
    for (let i = 0; i < 8 + size * 8; i++) {
      const a = rand(0, Math.PI * 2);
      const v = rand(0.3, 1 + size * 0.7);
      this.particles.push({
        kind: 'fire',
        x,
        y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        life: 0,
        max: Math.round(rand(14, 22 + size * 10)),
        size: Math.random() < 0.3 ? 2 : 1,
      });
    }
    this.particles.push({ kind: 'ring', x, y, r: 2, grow: 0.8 + size * 0.5, life: 0, max: 8 + size * 4 });
    if (size >= 2) this.shake = Math.max(this.shake, 4 + size * 2);
  }

  spark(x, y, c = YELLOW, n = 3) {
    for (let i = 0; i < n; i++) {
      this.particles.push({ kind: 'spark', x, y, vx: rand(-1.6, 0.4), vy: rand(-1.2, 1.2), life: 0, max: Math.round(rand(5, 10)), c });
    }
  }

  smoke(x, y) {
    this.particles.push({ kind: 'smoke', x, y, vx: -0.3, vy: -0.3, drag: 1, life: 0, max: 30, c: pick([DGREY, GREY]) });
  }

  /* A robot comes apart: a second blast in its chest, scrap flying, and its skull thrown clear
     behind it. */
  wreck(e) {
    this.explode(e.x, e.y - 6, 1);
    this.spark(e.x, e.y, LGREY, 8);
    this.particles.push({ kind: 'skull', x: e.x, y: e.y - 11, vx: -e.dir * rand(0.4, 1), vy: -2.2, life: 0, max: 170, flip: e.dir > 0 });
  }

  /* A skull falls, bounces off the floor with a tink until it lies still, and moves with the
     world. */
  bounce(q) {
    q.x -= this.scrollSpeed;
    if (q.x < -12) q.life = q.max;
    if (q.still) return;
    q.x += q.vx;
    q.vy += 0.15;
    q.y += q.vy;
    const L = this.st.level;
    const { h } = this.skull;
    const halfH = h - 1 - (h >> 1);
    const restAt = (x) => PH - L.floor[clamp(Math.floor((this.scrollX + x) / 2), 0, L.cols - 1)] - halfH;
    let rest = restAt(q.x);
    if (q.y <= rest) return;
    if (q.y - rest > 8) {
      // Into the side of something: knocked back; clamp against the previous column's floor so
      // it never falls through the hull.
      q.x -= q.vx;
      q.vx *= -0.5;
      rest = restAt(q.x);
      if (q.y <= rest) return;
    }
    q.y = rest;
    q.vy *= -0.45;
    q.vx *= 0.7;
    if (q.vy > -0.6) q.still = true;
    else this.sound.sfx('tink');
  }

  popup(str, x, y) {
    this.popups.push({ str, x, y, t: 0 });
  }

  updateEffects() {
    for (const q of this.particles) {
      q.life++;
      if (q.kind === 'skull') this.bounce(q);
      else if (q.vx !== undefined) {
        q.x += q.vx;
        q.y += q.vy;
        const drag = q.drag ?? 0.95;
        q.vx *= drag;
        q.vy *= drag;
      }
      if (q.kind === 'ring') q.r += q.grow;
    }
    compact(this.particles, (q) => q.life < q.max);
    for (const u of this.popups) {
      u.t++;
      u.y -= 0.35;
    }
    compact(this.popups, (u) => u.t < 50);
  }

  // ---------- drawing ----------

  render() {
    const g = this.g;
    g.setTransform(this.pixelScale, 0, 0, this.pixelScale, 0, 0);
    g.imageSmoothingEnabled = false;
    g.fillStyle = CSS[this.st.look.sky];
    g.fillRect(0, 0, W, H);
    g.save();
    g.beginPath();
    g.rect(0, 0, W, PH);
    g.clip();
    if (this.shake > 0 && !this.calm) g.translate(Math.round(rand(-2, 2)), Math.round(rand(-2, 2)));
    this.drawBackdrop(g);
    this.drawPickups(g);
    this.boss?.draw(g);
    for (const e of this.enemies) drawEnemy(g, e);
    this.drawShots(g);
    this.drawPlayer(g);
    this.drawGuns(g);
    this.drawBullets(g);
    this.drawEffects(g);
    this.drawPopups(g);
    g.restore();
    drawHud(g, this);
    drawCards(g, this);
  }

  /* The attract mode draws the playfield in two layers, with no HUD or cards: the world, which
     the title screen shows in grey, and over it the shots, bullets and explosions in colour. */
  renderLayers(world, action) {
    world.fillStyle = CSS[this.st.look.sky];
    world.fillRect(0, 0, this.width, PH);
    this.drawBackdrop(world);
    this.drawPickups(world);
    this.boss?.draw(world);
    for (const e of this.enemies) drawEnemy(world, e);
    this.drawPlayer(world);
    action.clearRect(0, 0, this.width, PH);
    this.drawShots(action);
    this.drawGuns(action);
    this.drawBullets(action);
    this.drawEffects(action);
  }

  drawPickups(g) {
    for (const k of this.pickups) {
      const c = this.capsules[k.type];
      if (k.t % 24 < 20) g.drawImage(c.img, Math.round(k.x - c.w / 2), Math.round(k.y - c.h / 2));
    }
  }

  drawBackdrop(g) {
    // Snap background motion to whole device pixels so parallax and stars glide smoothly
    // at 60 Hz without sub-pixel blurring or uneven frame-step judder.
    const snap = (v) => Math.floor(v * this.pixelScale) / this.pixelScale;
    const starAlpha = [0.34, 0.48, 0.6];
    let prevLayer = -1;
    let prevColour = -1;
    let open = false;
    for (let i = 0; i < this.stars.length; i++) {
      const s = this.stars[i];
      if (s.layer === 0 && (this.t + s.twinkle) % 160 < 6) continue;
      if (s.layer !== prevLayer || s.c !== prevColour) {
        if (open) g.fill();
        if (s.layer !== prevLayer) {
          prevLayer = s.layer;
          g.globalAlpha = starAlpha[prevLayer];
        }
        prevColour = s.c;
        g.fillStyle = CSS[prevColour];
        g.beginPath();
        open = true;
      }
      g.rect(snap(s.x), Math.round(s.y), 1, 1);
    }
    if (open) g.fill();
    g.globalAlpha = 1;
    const w = this.width;
    const tile = (img, rate, y) => {
      const off = snap((this.scrollX * rate) % img.width);
      for (let x = -off; x < w; x += img.width) g.drawImage(img, x, y);
    };
    // Exact power-of-two parallax ratios (0.25x far, 0.5x mid) stay phase-locked with the
    // 0.5 px/frame foreground scroll so every step interval is completely uniform.
    tile(this.ceilSkyline, 0.25, 0);
    tile(this.skyline, 0.25, PH - this.skyline.height - 6);
    tile(this.midCeil, 0.5, 0);
    tile(this.midFloor, 0.5, PH - this.midFloor.height - 4);
    // Stage-opening accurate CPU specimen and historical blurb: etched into the opening
    // backdrop so each stage starts with its CPU story and scrolls smoothly away into space.
    const introCx = Math.floor((w - W) / 2) + 190 - Math.floor(this.scrollX);
    if (this.introCpu && introCx > -120 && introCx < w + 120) {
      const chip = this.introCpu;
      g.save();
      g.globalAlpha = 0.88;
      g.drawImage(chip, Math.round(introCx - chip.width / 2), 48 + Math.floor((32 - chip.height) / 2));
      g.globalAlpha = 0.78;
      if (this.st.info.introTitle) {
        text(g, this.st.info.introTitle, introCx, 87, this.st.look.skyline[2], { align: 'center', shadow: false });
      }
      g.globalAlpha = 0.66;
      (this.st.info.introLines ?? []).forEach((line, i) => {
        text(g, line, introCx, 99 + i * 10, LGREY, { align: 'center', shadow: false });
      });
      g.restore();
    }
    g.drawImage(this.terrain, Math.floor(this.scrollX), 0, w, PH, 0, 0, w, PH);
    // Dim architecture assembly instructions etched in the backdrop around the boss arena.
    const arenaOffset = Math.floor(this.st.length - this.scrollX);
    if (arenaOffset < W && this.st.info.asm) {
      const originX = this.width - W + arenaOffset;
      const asmColour = this.st.look.skyline[1];
      for (const item of this.st.info.asm) {
        text(g, item.text, originX + item.col * 8, item.row * 8, asmColour, { shadow: false });
      }
    }
    // The old computers' cursors, blinking on their screens.
    const left = Math.floor(this.scrollX);
    for (const s of this.st.level.screens) {
      const c = art.SCREEN_CURSORS[s.kind];
      if (!c || s.x + s.w < left || s.x > left + w || Math.floor(this.t / c.blink) % 2) continue;
      g.fillStyle = CSS[c.colour];
      g.fillRect(s.x - left + c.x, s.y + c.y, c.w, c.h);
    }
  }

  drawShots(g) {
    if (this.shots.length) {
      let hasPod = false;
      let hasMain = false;
      for (const s of this.shots) {
        if (s.pod) hasPod = true;
        else hasMain = true;
      }
      if (hasPod) {
        g.fillStyle = CSS[CYAN];
        g.beginPath();
        for (const s of this.shots) {
          if (s.pod) g.rect(Math.round(s.x) - 3, Math.round(s.y), 5, 1);
        }
        g.fill();
      }
      if (hasMain) {
        g.fillStyle = CSS[LBLUE];
        g.beginPath();
        for (const s of this.shots) {
          if (!s.pod) g.rect(Math.round(s.x) - 5, Math.round(s.y) - 1, 7, 2);
        }
        g.fill();
        g.fillStyle = CSS[WHITE];
        g.beginPath();
        for (const s of this.shots) {
          if (!s.pod) g.rect(Math.round(s.x) - 1, Math.round(s.y) - 1, 4, 2);
        }
        g.fill();
      }
    }
    // The beam: a band of blue light, rippling, with a white-hot core.
    for (const b of this.beams) {
      const half = b.h / 2;
      const x0 = Math.round(b.x - b.len);
      const count = Math.max(0, Math.ceil(b.x) - x0);
      if (!count) continue;
      if (count > this._beamTops.length) this._beamTops = new Int16Array(count);
      const tops = this._beamTops;
      const amp = Math.max(1, half * 0.3);
      const phase = b.t * 5;
      for (let i = 0; i < count; i++) {
        tops[i] = Math.round(b.y - half + Math.sin((x0 + i + phase) * 0.4) * amp);
      }
      g.fillStyle = CSS[BLUE];
      g.beginPath();
      for (let i = 0; i < count; i++) g.rect(x0 + i, tops[i], 1, b.h);
      g.fill();
      const midH = Math.max(1, b.h - 2);
      g.fillStyle = CSS[LBLUE];
      g.beginPath();
      for (let i = 0; i < count; i++) g.rect(x0 + i, tops[i] + 1, 1, midH);
      g.fill();
      const coreOff = Math.floor(half) - 1;
      const coreH = Math.max(2, Math.floor(b.h / 4));
      g.fillStyle = CSS[WHITE];
      g.beginPath();
      for (let i = 0; i < count; i++) g.rect(x0 + i, tops[i] + coreOff, 1, coreH);
      g.fill();
    }
  }

  /* Whether the ship is on screen this frame: it blinks while a respawn shields it. */
  get shipShown() {
    const p = this.player;
    return p.alive && !(p.invuln > 0 && !p.flyIn && (p.invuln >> 2) % 2);
  }

  drawPlayer(g) {
    const p = this.player;
    if (!this.shipShown) return;
    const x = Math.round(p.x);
    const y = Math.round(p.y);
    const len = 3 + ((this.t >> 1) % 3) + (this.input.move().x > 0.3 ? 3 : 0);
    g.fillStyle = CSS[RED];
    g.fillRect(x - len, y + 7, len, 1);
    g.fillStyle = CSS[AMBER];
    g.fillRect(x - len + 2, y + 6, len - 2, 3);
    g.fillStyle = CSS[YELLOW];
    g.fillRect(x - 2, y + 7, 2, 1);
    const pod = this.podSprites[(this.t >> 3) % 2];
    const podCount = this.fillPods();
    for (let i = 0; i < podCount; i++) {
      const q = this._pods[i];
      g.drawImage(pod.img, Math.round(q.x - pod.w / 2), Math.round(q.y - pod.h / 2));
    }
    g.drawImage(this.ship.img, x, y);
  }

  /* The flash at the guns, and the beam charging at the nose. */
  drawGuns(g) {
    const p = this.player;
    if (!this.shipShown) return;
    const x = Math.round(p.x);
    const y = Math.round(p.y);
    if (this.muzzle > 0) {
      g.fillStyle = CSS[WHITE];
      g.fillRect(x + 31, y + 6, 2, 3);
      g.fillStyle = CSS[YELLOW];
      g.fillRect(x + 33, y + 7, 2, 1);
    }
    if (p.charge > 0.05) {
      const r = 1 + Math.floor(p.charge * 4) + ((this.t >> 2) % 2);
      disc(g, x + 32, y + 7, r, p.charge >= 1 && this.t % 6 < 3 ? WHITE : LBLUE);
      disc(g, x + 32, y + 7, Math.max(0, r - 2), WHITE);
    }
  }

  drawBullets(g) {
    const f = this.bulletSprites[(this.t >> 2) % 2];
    for (const b of this.bullets) {
      if (b.plasma) this.drawPlasma(g, b);
      else if (b.glyph) text(g, b.glyph, b.x - 2, b.y - 3, LBLUE);
      else g.drawImage(f.img, Math.round(b.x - 2), Math.round(b.y - 2));
    }
  }

  /* A robot's bolt of plasma: a white-hot head, trailing light blue, then blue. */
  drawPlasma(g, b) {
    const v = Math.hypot(b.vx, b.vy) || 1;
    const ux = b.vx / v;
    const uy = b.vy / v;
    g.fillStyle = CSS[BLUE];
    g.beginPath();
    for (let i = 8; i >= 5; i--) g.rect(Math.round(b.x - ux * i), Math.round(b.y - uy * i), 1, 1);
    g.fill();
    g.fillStyle = CSS[LBLUE];
    g.beginPath();
    for (let i = 4; i >= 2; i--) g.rect(Math.round(b.x - ux * i) - 1, Math.round(b.y - uy * i) - 1, 2, 2);
    g.fill();
    g.fillStyle = CSS[WHITE];
    g.beginPath();
    for (let i = 1; i >= 0; i--) g.rect(Math.round(b.x - ux * i) - 1, Math.round(b.y - uy * i) - 1, 2, 2);
    g.fill();
  }

  drawEffects(g) {
    let lastColour = -1;
    for (const q of this.particles) {
      const f = q.life / q.max;
      if (q.kind === 'skull') {
        // Tumbling while it flies, and blinking out at the end.
        const { img, w, h } = this.skull;
        const flip = q.still || (q.life >> 3) % 2 ? q.flip : !q.flip;
        if (q.max - q.life > 24 || q.life % 4 < 2) blit(g, img, Math.round(q.x) - (w >> 1), Math.round(q.y) - (h >> 1), flip);
        continue;
      }
      if (q.kind === 'ring') {
        const c = f < 0.35 ? WHITE : f < 0.7 ? YELLOW : AMBER;
        if (c !== lastColour) {
          g.fillStyle = CSS[c];
          lastColour = c;
        }
        const cx = Math.round(q.x);
        const cy = Math.round(q.y);
        const pts = circlePoints(Math.round(q.r));
        g.beginPath();
        for (let i = 0; i < pts.length; i += 2) g.rect(cx + pts[i], cy + pts[i + 1], 1, 1);
        g.fill();
        continue;
      }
      const c = q.kind === 'fire' ? FIRE[Math.min(FIRE.length - 1, Math.floor(f * FIRE.length))] : q.c;
      if (c !== lastColour) {
        g.fillStyle = CSS[c];
        lastColour = c;
      }
      const size = q.size ?? 1;
      g.fillRect(Math.round(q.x), Math.round(q.y), size, size);
    }
  }

  drawPopups(g) {
    for (const u of this.popups) {
      if (u.t < 30 || u.t % 4 < 2) text(g, u.str, u.x, u.y - 3, u.t % 8 < 4 ? WHITE : YELLOW, { align: 'center' });
    }
  }
}
