/* What each stage is and where things happen in it: its name, colours and boss, the shape of
   its terrain, and the waves of enemies along the way. Pure functions of the stage number,
   like art.js, so a stage plays the same every time and can be checked outside a browser. */

import {
  AMBER,
  BLUE,
  BROWN,
  CYAN,
  DBLUE,
  DBROWN,
  DGREY,
  GREEN,
  GREY,
  LBLUE,
  LGREEN,
  LGREY,
  NAVY,
  NIGHT,
  PINK,
  PLAY_H,
  PLAY_W,
  PURPLE,
  RED,
  WHITE,
  YELLOW,
  noise1,
  prop,
  rng,
} from './art.js';

/* Five stages, one for each classic 1980s CPU architecture, ramping steadily in terrain
   tightness, enemy waves and boss attack cadence. Each stage opens with the accurate CPU
   specimen and historical blurb scrolling away in the backdrop, features its iconic 1980s
   computers multiple times alongside period peripherals, and ends in a centipede-walking
   real-chip boss framed by dim assembly fragments. After the fifth the loop starts again. */
export const STAGES = [
  {
    name: '6502',
    tagline: '8-BIT  1-2 MHZ',
    cpuSprite: 'cpu_6502',
    introTitle: 'MOS 6502  1-2 MHZ  1975',
    introLines: ['THE AFFORDABLE 8-BIT SPARK', 'APPLE II, C64, BBC MICRO, NES'],
    boss: 'MCS6502',
    bossNote: 'MOS 6502  DIP-40',
    kind: 'mos6502',
    blink: [84, 8, 154, 8],
    patterns: ['fan', 'guns', 'fan', 'ring'],
    props: ['apple2', 'joystick', 'c64', 'floppy525', 'apple2', 'c64'],
    asm: [
      { col: 3, row: 3, text: 'LDA #$00' },
      { col: 26, row: 3, text: 'STA $D020' },
      { col: 6, row: 9, text: 'LDX #$FF' },
      { col: 4, row: 16, text: 'BNE $0810' },
      { col: 27, row: 17, text: 'JSR $FFD2' },
    ],
    seed: 1982,
    look: {
      sky: NIGHT,
      stars: [NAVY, DBLUE, BLUE, LBLUE],
      skyline: [NAVY, DBLUE, LBLUE],
      rock: [DBLUE, BLUE, LBLUE, WHITE],
      light: YELLOW,
      flesh: [BROWN, AMBER, YELLOW, WHITE],
      armour: [DGREY, GREY, LGREY, WHITE],
      eye: RED,
      glow: WHITE,
    },
  },
  {
    name: 'Z80',
    tagline: '8-BIT  4 MHZ',
    cpuSprite: 'cpu_z80',
    introTitle: 'ZILOG Z80  4 MHZ  1976',
    introLines: ['RICH 8-BIT CODE, BUILT TO RUN', 'ZX SPECTRUM, AMSTRAD CPC, MSX'],
    boss: 'Z80A CPU',
    bossNote: 'ZILOG Z80  DIP-40',
    kind: 'z80',
    blink: [96, 8, 148, 8],
    patterns: ['guns', 'fan', 'ring', 'fan'],
    props: ['spectrum', 'cassette', 'amstrad', 'joystick', 'spectrum', 'amstrad'],
    asm: [
      { col: 3, row: 3, text: 'LD A,(HL)' },
      { col: 27, row: 3, text: 'DJNZ LOOP' },
      { col: 6, row: 9, text: 'LD BC,$10' },
      { col: 4, row: 16, text: 'LDIR' },
      { col: 27, row: 17, text: "EX AF,AF'" },
    ],
    seed: 2026,
    look: {
      sky: NIGHT,
      stars: [NAVY, DGREY, DGREY, GREY],
      skyline: [NAVY, DBLUE, GREY],
      rock: [DGREY, GREY, LGREY, WHITE],
      light: CYAN,
      flesh: [DGREY, RED, PINK, WHITE],
      armour: [DBLUE, BLUE, LBLUE, WHITE],
      eye: YELLOW,
      glow: WHITE,
    },
  },
  {
    name: '8088',
    tagline: '16-BIT BUS  4.77 MHZ',
    cpuSprite: 'cpu_8088',
    introTitle: 'INTEL 8088  4.77 MHZ  1979',
    introLines: ['16-BIT CORE ON AN 8-BIT BUS', 'IBM PC 5150, TANDY 1000, XT'],
    boss: 'I8088',
    bossNote: 'INTEL 8088  CERDIP-40',
    kind: 'i8088',
    blink: [92, 8, 140, 8],
    patterns: ['fan', 'ring', 'guns', 'spiral'],
    props: ['ibm', 'dotmatrix', 'tandy1000', 'modem', 'ibm', 'tandy1000'],
    asm: [
      { col: 3, row: 3, text: 'MOV AX,0' },
      { col: 27, row: 3, text: 'INT 21H' },
      { col: 6, row: 9, text: 'MOV [BX],AL' },
      { col: 4, row: 16, text: 'REP MOVSB' },
      { col: 27, row: 17, text: 'PUSH DS' },
    ],
    seed: 2018,
    look: {
      sky: NIGHT,
      stars: [NAVY, DBLUE, PURPLE, LBLUE],
      skyline: [NAVY, DBLUE, PURPLE],
      rock: [DBLUE, PURPLE, LBLUE, WHITE],
      light: PINK,
      flesh: [DGREY, GREEN, LGREEN, WHITE],
      armour: [DGREY, GREY, LGREY, WHITE],
      eye: RED,
      glow: PINK,
    },
  },
  {
    name: '68000',
    tagline: '16/32-BIT  8 MHZ',
    cpuSprite: 'cpu_68000',
    introTitle: 'MOTOROLA 68000  8 MHZ  1979',
    introLines: ['CLEAN 32-BIT POWER FOR GRAPHICS', 'AMIGA 500, MACINTOSH, ATARI ST'],
    boss: 'MC68000P8',
    bossNote: 'MOTOROLA 68000  DIP-64',
    kind: 'm68000',
    blink: [84, 8, 128, 8],
    patterns: ['guns', 'spiral', 'ring', 'fan'],
    props: ['amiga500', 'diskbox', 'macintosh', 'joystick', 'amiga500', 'dotmatrix', 'macintosh'],
    asm: [
      { col: 3, row: 3, text: 'MOVE.L D0,D1' },
      { col: 26, row: 3, text: 'LEA $4000,A0' },
      { col: 5, row: 9, text: 'DBRA D0,LOOP' },
      { col: 4, row: 16, text: 'BSR SUB' },
      { col: 27, row: 17, text: 'RTS' },
    ],
    seed: 2007,
    look: {
      sky: NIGHT,
      stars: [NAVY, DBROWN, BROWN, AMBER],
      skyline: [NAVY, DGREY, AMBER],
      rock: [DGREY, BROWN, AMBER, YELLOW],
      light: LGREEN,
      flesh: [DBLUE, BLUE, LBLUE, WHITE],
      armour: [DGREY, GREY, LGREY, WHITE],
      eye: RED,
      glow: LGREEN,
    },
  },
  {
    name: '80286',
    tagline: '16-BIT  10 MHZ',
    cpuSprite: 'cpu_80286',
    introTitle: 'INTEL 80286  10 MHZ  1982',
    introLines: ['PROTECTED MODE AT 16-BIT SPEED', 'IBM PC AT, 286 CLONES, OS/2'],
    boss: '80286-10',
    bossNote: 'INTEL 80286  PGA-68',
    kind: 'i80286',
    blink: [74, 8, 114, 8],
    patterns: ['ring', 'spawn', 'spiral', 'fan'],
    props: ['ibmat', 'modem', 'clone286', 'dotmatrix', 'ibmat', 'diskbox', 'clone286'],
    asm: [
      { col: 3, row: 3, text: 'MOV AX,ES' },
      { col: 27, row: 3, text: 'ENTER 8,0' },
      { col: 6, row: 9, text: 'LMSW AX' },
      { col: 4, row: 16, text: 'PUSH 0' },
      { col: 27, row: 17, text: 'IRET' },
    ],
    seed: 1998,
    look: {
      sky: NIGHT,
      stars: [NAVY, DGREY, DBLUE, CYAN],
      skyline: [NAVY, DGREY, CYAN],
      rock: [DGREY, GREY, CYAN, WHITE],
      light: YELLOW,
      flesh: [BROWN, AMBER, YELLOW, WHITE],
      armour: [DBLUE, BLUE, LBLUE, WHITE],
      eye: RED,
      glow: WHITE,
    },
  },
];

/* Rows the ship always has between the floor and the ceiling. */
export const MIN_GAP = 76;

/* How hard stage `index` is, from 0 for the first stage of the first loop. */
export function difficulty(index) {
  return {
    bulletSpeed: 1.25 + 0.14 * index,
    fireRate: 1 + 0.22 * index,
    toughness: Math.floor(index / 2),
    gap: Math.max(78, 150 - 12 * index),
  };
}

/* Terrain section pools, shifting from open skies on stage 1 to tight corridors, caverns and
   pillars by stage 5. */
const TERRAIN_POOLS = [
  ['open', 'open', 'hills', 'hills', 'hills', 'corridor'],
  ['open', 'hills', 'hills', 'corridor', 'corridor', 'pillars'],
  ['open', 'hills', 'corridor', 'corridor', 'cavern', 'pillars'],
  ['hills', 'corridor', 'corridor', 'cavern', 'cavern', 'pillars'],
  ['corridor', 'corridor', 'cavern', 'cavern', 'pillars', 'pillars'],
];

/* The terrain heights for a stage, in rows per fat column, with the domes, tanks and old
   computers on it and the flat stretches where turrets can hang. `ground` is the floor without
   the computers, which art.js draws its machinery to; `floor` is what the ship, shots and
   robots meet. `length` is how far the stage scrolls before its boss, in pixels. */
export function terrainLevel(seed, length, index = 0, propKinds = ['ibm', 'c64', 'spectrum']) {
  const r = rng(seed);
  const cols = Math.ceil((length + PLAY_W) / 2) + 8;
  const floor = new Int16Array(cols);
  const ceil = new Int16Array(cols);
  const n = [noise1(r, 22), noise1(r, 31), noise1(r, 17), noise1(r, 27)];
  const shapes = {
    open: (x) => [8 + 10 * n[0](x), 0],
    hills: (x) => [10 + 46 * n[1](x), n[2](x) > 0.6 ? 6 : 0],
    corridor: (x) => [16 + 28 * n[0](x), 16 + 28 * n[2](x)],
    cavern: (x) => [8 + 52 * n[1](x), 8 + 48 * n[3](x)],
    pillars: () => [10, 8],
  };

  // A plan of sections, flat at both ends: a quiet start, and the boss arena.
  const pool = TERRAIN_POOLS[Math.min(index, TERRAIN_POOLS.length - 1)];
  const plan = [{ from: 0, kind: 'flat' }];
  let x = 150;
  const arenaStart = Math.floor(length / 2) + 10;
  while (x < arenaStart - 60) {
    plan.push({ from: x, kind: r.pick(pool) });
    x += r.int(60, 130);
  }
  plan.push({ from: arenaStart - 40, kind: 'flat' });
  const sectionAt = (col) => {
    let s = plan[0];
    for (const p of plan) if (p.from <= col) s = p;
    return s;
  };

  // Level stretches kept for the stage's retro computers and period peripherals, starting
  // cleanly past the opening CPU backdrop (col >= 312 -> C64 col >= 78, safely after the
  // intro's band_left=36 finishes at world_col=76) and spaced >= 41 C64 columns apart before
  // arenaCol so the C64's single prop character pool never overlaps two props on screen.
  const firstSite = 312;
  const lastEnd = arenaStart - 68;
  const widths = propKinds.map((k) => prop(k).w);
  const lastStart = lastEnd - widths[widths.length - 1];
  const sites = [];
  for (let i = 0; i < propKinds.length; i++) {
    const step = propKinds.length > 1 ? i / (propKinds.length - 1) : 0.5;
    let x = Math.round(firstSite + (lastStart - firstSite) * step);
    if (i > 0) {
      const prev = sites[i - 1];
      const prevEndC64 = Math.round(prev.x / 4) + Math.ceil(prev.w / 4);
      const minX = (prevEndC64 + 41) * 4;
      if (x < minX) x = minX;
    }
    sites.push({ kind: propKinds[i], x, w: widths[i] });
  }
  const kept = (col, pad) => sites.some((s) => col >= s.x - pad && col < s.x + s.w + pad);

  const raw = [];
  for (let col = 0; col < cols; col++) {
    const s = sectionAt(col);
    const [f, c] = s.kind === 'flat' ? [10, col >= arenaStart - 40 ? 8 : 0] : shapes[s.kind](col);
    raw.push(kept(col, 8) ? [10, Math.min(c, 22)] : [f, c]);
  }
  // Ease between sections, then step the heights into terraces, the way machinery is built.
  for (let col = 0; col < cols; col++) {
    let f = 0;
    let c = 0;
    let k = 0;
    for (let i = -6; i <= 6; i++) {
      const p = raw[Math.min(cols - 1, Math.max(0, col + i))];
      f += p[0];
      c += p[1];
      k++;
    }
    floor[col] = Math.round(f / k / 3) * 3;
    ceil[col] = Math.round(c / k / 3) * 3;
  }

  const domes = [];
  const tanks = [];
  const room = (col) => PLAY_H - MIN_GAP - floor[col] - ceil[col];
  for (let col = 170; col < arenaStart - 60; col++) {
    const s = sectionAt(col);
    if (kept(col, 12)) continue;
    if ((s.kind === 'open' || s.kind === 'hills') && r.chance(0.03)) {
      const rad = r.int(4, 8);
      const base = PLAY_H - Math.max(floor[col - rad], floor[col], floor[col + rad]);
      const h = Math.min(Math.round(rad * 1.8), room(col));
      if (h < 5) continue;
      domes.push({ x: col, r: rad, h, base });
      for (let i = -rad; i <= rad; i++) {
        const top = base - Math.round(h * Math.sqrt(Math.max(0, 1 - (i / (rad + 0.5)) ** 2)));
        floor[col + i] = Math.max(floor[col + i], PLAY_H - top);
      }
      col += rad * 3;
    } else if ((s.kind === 'pillars' && r.chance(0.08)) || (s.kind === 'corridor' && r.chance(0.015))) {
      const w = r.int(4, 7);
      const fromTop = r.chance(0.5);
      let space = Infinity;
      for (let i = 0; i < w; i++) space = Math.min(space, room(col + i));
      const grow = Math.min(r.int(24, 60), space);
      if (grow < 10) continue;
      let h = 0;
      for (let i = 0; i < w; i++) h = Math.max(h, (fromTop ? ceil : floor)[col + i] + grow);
      tanks.push({ x0: col, x1: col + w, h, fromTop });
      for (let i = 0; i < w; i++) (fromTop ? ceil : floor)[col + i] = h;
      col += w + r.int(14, 30);
    }
  }

  // The rule the ship relies on: there is always room to get through.
  for (let col = 0; col < cols; col++) {
    const over = floor[col] + ceil[col] - (PLAY_H - MIN_GAP);
    if (over > 0) {
      const cut = Math.ceil(over / 2);
      floor[col] = Math.max(0, floor[col] - cut);
      ceil[col] = Math.max(0, ceil[col] - (over - cut));
    }
  }

  // The old computers stand on their stretches, each on a plinth that levels it. The floor then
  // rises to their outline, so they are as solid as the hull; `ground` keeps the floor without
  // them, for the machinery under them.
  const ground = Int16Array.from(floor);
  const props = [];
  const screens = [];
  for (const { kind, x } of sites) {
    const { w, h, profile, screens: lit } = prop(kind);
    const base = Math.max(...floor.subarray(x, x + w));
    for (let i = 0; i < w; i++) {
      ground[x + i] = base;
      floor[x + i] = base + profile[i];
    }
    props.push({ kind, x, base });
    for (const s of lit) screens.push({ ...s, x: 2 * x + s.x, y: PLAY_H - base - h + s.y });
  }

  // Flat runs of at least six fat columns, where turrets can hang.
  const ledges = buildLedges(floor, ceil, cols);
  return { seed, cols, floor, ceil, ground, domes, tanks, props, screens, ledges };
}

function buildLedges(floor, ceil, cols) {
  const ledges = [];
  for (const [side, h] of [
    ['floor', floor],
    ['ceil', ceil],
  ]) {
    let start = 0;
    for (let col = 1; col <= cols; col++) {
      if (col === cols || h[col] !== h[start]) {
        if (col - start >= 6 && h[start] > 0) ledges.push({ side, x0: start * 2, x1: col * 2, h: h[start] });
        start = col;
      }
    }
  }
  ledges.sort((a, b) => a.x0 - b.x0);
  return ledges;
}

/* Measure the widest continuous horizontal Weapon-1 firing pocket (in pixels) to the left of
   a ground/ceiling target at (tx, ty) with half-size (hw, hh) where the ship can sit with at
   least `margin` pixels of vertical clearance and fire straight horizontally into the target. */
export function horizontalShotPocket(level, tx, ty, hw, hh, margin = 4) {
  const { cols, floor, ceil } = level;
  const hit = (x, y) => {
    const col = x >> 1;
    return col >= 0 && col < cols && (y < ceil[col] || y >= PLAY_H - floor[col]);
  };
  const shipClear = (wx, py) =>
    !hit(wx + 28, py + 7) && !hit(wx + 10, py + 3 - margin) && !hit(wx + 12, py + 10 + margin) && !hit(wx + 3, py + 7);
  const shotClear = (x0, x1, sy) => {
    for (let x = x0; x <= x1; x += 2) {
      const col = x >> 1;
      if (col >= 0 && col < cols && (sy < ceil[col] || sy >= PLAY_H - floor[col])) return false;
    }
    return true;
  };
  let pyStart = Math.max(2, Math.floor(ty - hh - 9) + 1);
  if (pyStart & 1) pyStart++;
  const pyEnd = Math.min(PLAY_H - 14, Math.ceil(ty + hh - 5) - 1);
  if (pyStart > pyEnd) return 0;
  let best = 0;
  let cur = 0;
  const xMin = Math.max(0, Math.floor(tx - 220));
  const xMax = Math.floor(tx - 44);
  const shotEnd = tx - hw - 2;
  for (let wx = xMin; wx <= xMax; wx += 4) {
    let ok = false;
    for (let py = pyStart; py <= pyEnd; py += 2) {
      if (shipClear(wx, py) && shotClear(wx + 30, shotEnd, py + 7)) {
        ok = true;
        break;
      }
    }
    if (ok) {
      cur += 4;
      if (cur > best) best = cur;
    } else {
      cur = 0;
    }
  }
  return best;
}

/* Carve tactical floor dips / ceiling alcoves ("gaps" the player can dip into) ahead of
   tricky floor robots and roof turrets so every one can be engaged cleanly even with
   Weapon 1's horizontal shot, without disturbing any retro computers. */
function carveFiringPockets(level, waves) {
  const { cols, floor, ceil, ground, props, domes, tanks } = level;
  const propAt = (col) => props.some((p) => col >= p.x - 1 && col < p.x + prop(p.kind).w + 1);

  const carveCeilPocket = (xStartPx, xEndPx, targetCeil) => {
    const c0 = Math.max(4, Math.floor(xStartPx / 2));
    const c1 = Math.min(cols - 4, Math.floor(xEndPx / 2));
    const recess = Math.max(0, Math.floor(targetCeil / 3) * 3);
    for (let c = c0; c <= c1; c++) {
      if (ceil[c] > recess) ceil[c] = recess;
    }
    // Gentle beveled ramps on the pocket's edges.
    for (let k = 1; k <= 4; k++) {
      const cap = recess + k * 6;
      if (c0 - k >= 0 && ceil[c0 - k] > cap) ceil[c0 - k] = cap;
      if (c1 + k < cols && ceil[c1 + k] > cap) ceil[c1 + k] = cap;
    }
    for (let i = tanks.length - 1; i >= 0; i--) {
      const t = tanks[i];
      if (t.fromTop && t.x1 >= c0 - 2 && t.x0 <= c1 + 2) tanks.splice(i, 1);
    }
  };

  const carveFloorPocket = (xStartPx, xEndPx, targetFloor) => {
    const c0 = Math.max(4, Math.floor(xStartPx / 2));
    const c1 = Math.min(cols - 4, Math.floor(xEndPx / 2));
    const recess = Math.max(6, Math.floor(targetFloor / 3) * 3);
    for (let c = c0; c <= c1; c++) {
      if (propAt(c)) continue;
      if (ground[c] > recess) ground[c] = recess;
      if (floor[c] > recess) floor[c] = recess;
    }
    for (let k = 1; k <= 4; k++) {
      const cap = recess + k * 6;
      if (c0 - k >= 0 && !propAt(c0 - k) && ground[c0 - k] > cap) {
        ground[c0 - k] = cap;
        floor[c0 - k] = Math.min(floor[c0 - k], cap);
      }
      if (c1 + k < cols && !propAt(c1 + k) && ground[c1 + k] > cap) {
        ground[c1 + k] = cap;
        floor[c1 + k] = Math.min(floor[c1 + k], cap);
      }
    }
    for (let i = domes.length - 1; i >= 0; i--) {
      const d = domes[i];
      if (d.x + d.r >= c0 - 2 && d.x - d.r <= c1 + 2) domes.splice(i, 1);
    }
    for (let i = tanks.length - 1; i >= 0; i--) {
      const t = tanks[i];
      if (!t.fromTop && t.x1 >= c0 - 2 && t.x0 <= c1 + 2) tanks.splice(i, 1);
    }
  };

  // 1. Ceiling turrets: carve an upward ceiling alcove ahead of any turret blocked by an overhang.
  for (const w of waves) {
    if (w.kind !== 'turrets') continue;
    const enter = w.at + PLAY_W;
    let placed = 0;
    for (const l of w.ledges) {
      if (placed >= w.count) break;
      if (l.side !== 'ceil') continue;
      const pad = Math.min(8, Math.floor((l.x1 - l.x0) / 2));
      const wx = Math.max(l.x0 + pad, Math.min(l.x1 - pad, enter + 40 + placed * 36));
      if (wx < enter + 6) continue;
      if (horizontalShotPocket(level, wx, l.h + 5, 6, 5) < 56) {
        carveCeilPocket(wx - 136, wx - 20, Math.max(0, l.h - 3));
      }
      placed++;
    }
  }

  // 2. Floor robots: carve a recessed floor dip ahead of robots blocked by hills, domes or pillars.
  for (const w of waves) {
    if (w.kind !== 'robots') continue;
    const enter = w.at + PLAY_W;
    let wx = enter + 12;
    for (let i = 0; i < w.count; i++) {
      let found = null;
      for (; wx < enter + 200; wx += 4) {
        let lo = Infinity;
        let hi = 0;
        let bare = true;
        for (let x = wx - 9; x <= wx + 9; x += 2) {
          const col = Math.max(0, Math.min(cols - 1, Math.floor(x / 2)));
          lo = Math.min(lo, floor[col]);
          hi = Math.max(hi, floor[col]);
          if (floor[col] !== ground[col]) bare = false;
        }
        if (bare && hi - lo <= 6) {
          found = wx;
          break;
        }
      }
      if (found === null) break;
      const fh = floor[Math.floor(found / 2)];
      if (horizontalShotPocket(level, found, PLAY_H - fh - 15, 5, 14) < 56) {
        carveFloorPocket(found - 120, found - 22, Math.max(6, fh - 3));
      }
      wx = found + 28;
    }
  }

  // Refresh ledges so turret waves match the carved ceiling contours.
  level.ledges = buildLedges(floor, ceil, cols);
  for (const w of waves) {
    if (w.kind === 'turrets') {
      const enter = w.at + PLAY_W;
      w.ledges = level.ledges.filter((l) => l.x1 > enter && l.x0 < enter + 160);
    }
  }
}

/* The whole of stage `index`: its look, its terrain, and its waves, each with the scroll
   position (in pixels) at which it arrives. */
export function stage(index) {
  const info = STAGES[index % STAGES.length];
  const loop = Math.floor(index / STAGES.length);
  const seed = info.seed + loop * 7919;
  const r = rng(seed ^ 0x5eed);
  const hard = difficulty(index);
  const length = 2700 + 150 * Math.min(index, 6);
  const level = terrainLevel(seed, length, index, info.props);

  // The open air at a pixel column: the band between ceiling and floor, with a margin.
  const air = (px, margin = 14) => {
    const col = Math.max(0, Math.min(level.cols - 1, Math.floor(px / 2)));
    return [level.ceil[col] + margin, PLAY_H - level.floor[col] - margin];
  };
  const flyingY = (px) => {
    const [lo, hi] = air(px, 18);
    return Math.round(r.range(lo, Math.max(lo, hi)));
  };

  // Robots march along the floor, so they need no ledge; turrets hang from the ceiling, and
  // where there is no ceiling to hang from, robots come instead. The second wave of every
  // stage is robots, so they are never long in coming.
  const waves = [];
  const kinds = ['swarm', 'swarm', 'darters', 'spores', 'robots', 'turrets'];
  if (index >= 1) kinds.push('snake', 'rear', 'darters');
  if (index >= 2) kinds.push('snake', 'robots');
  if (index >= 3) kinds.push('rear', 'darters');
  for (let at = 300; at < length - 260; at += r.int(hard.gap, hard.gap + 70)) {
    const enter = at + PLAY_W;
    let kind = waves.length === 1 ? 'robots' : r.pick(kinds);
    const ledges = level.ledges.filter((l) => l.x1 > enter && l.x0 < enter + 160);
    if (kind === 'turrets' && !ledges.some((l) => l.side === 'ceil')) kind = 'robots';
    const count = kind === 'swarm' ? r.int(5, 7) : kind === 'robots' ? r.int(2, 2 + Math.min(2, index)) : r.int(2, 4);
    waves.push({ at, kind, y: flyingY(enter), ledges, count });
  }
  for (let at = 520; at < length - 300; at += r.int(560, 720)) {
    waves.push({ at, kind: 'carrier', y: flyingY(at + PLAY_W), count: 1 });
  }
  const mid = Math.round((length * r.range(0.5, 0.62)) / 10) * 10;
  waves.push({ at: mid, kind: 'cruiser', y: Math.round((air(mid + PLAY_W)[0] + air(mid + PLAY_W)[1]) / 2), count: 1 });
  waves.sort((a, b) => a.at - b.at);
  carveFiringPockets(level, waves);

  return {
    index,
    loop,
    seed,
    info,
    look: info.look,
    hard,
    length,
    level,
    waves,
    bossHp: 110 + 45 * index,
  };
}
