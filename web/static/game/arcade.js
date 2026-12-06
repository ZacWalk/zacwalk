/* The cabinet around the game: a full-window <dialog> with the screen in it, scaled by a whole
   number of device pixels; the loop that runs the game sixty times a second; and putting the
   page back as it was when the player quits. boot.js calls play() when someone presses start. */

import { LBLUE } from './art.js';
import { Sound } from './audio.js';
import { Game } from './game.js';
import { Input } from './input.js';
import { H, W, text } from './screen.js';

const STEP = 1000 / 60;
let running = false;

function cabinet() {
  const dialog = document.createElement('dialog');
  dialog.className = 'arcade';
  dialog.setAttribute('aria-label', 'ZacWalk, the game');
  dialog.setAttribute('aria-describedby', 'arcade-help');
  const canvas = document.createElement('canvas');
  canvas.className = 'arcade-screen';
  canvas.width = W;
  canvas.height = H;
  canvas.tabIndex = -1;
  canvas.textContent = 'A sideways-scrolling shoot-them-up.';
  const help = document.createElement('p');
  help.id = 'arcade-help';
  help.className = 'visually-hidden';
  help.textContent =
    'A sideways-scrolling shoot-them-up. Arrow keys or WASD fly the ship. Hold space to fire and charge the beam, and let go to fire it. P pauses, M mutes, F goes full screen, and Escape quits.';
  const bar = document.createElement('div');
  bar.className = 'arcade-bar';
  const button = (label) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'arcade-button';
    b.textContent = label;
    return b;
  };
  const mute = button('Mute');
  mute.setAttribute('aria-pressed', 'false');
  const quit = button('Quit');
  bar.append(mute, quit);
  dialog.append(canvas, help, bar);
  return { dialog, canvas, mute, quit };
}

/* Takes over the window with the game. `audio` is an AudioContext made in the click that
   started it; `opener` gets the focus back afterwards, and `onClose` is called once the player
   has quit. */
export async function play({ audio = null, opener = null, onClose = null } = {}) {
  if (running) {
    audio?.close().catch(() => {});
    return;
  }
  running = true;
  const { dialog, canvas, mute, quit } = cabinet();
  const g = canvas.getContext('2d', { alpha: false });
  g.imageSmoothingEnabled = false;
  const input = new Input(dialog, canvas);
  const sound = Sound.start(audio);
  let game = null;
  let raf = 0;
  let closed = false;

  let backing = 1;
  let dirty = true;

  const drawLoading = () => {
    g.setTransform(backing, 0, 0, backing, 0, 0);
    g.imageSmoothingEnabled = false;
    g.fillStyle = '#000';
    g.fillRect(0, 0, W, H);
    text(g, 'LOADING', W / 2, H / 2 - 4, LBLUE, { align: 'center' });
  };

  // Whole device pixels per game pixel, so every pixel stays the same size; below one, as large
  // as fits. Pick the largest exact divisor of `scale` up to 5 so the CSS upscale stays an exact
  // integer on 1440p/4K/Retina displays while keeping backing fillrate bounded.
  const bestBacking = (scale) => {
    if (scale < 1) return 1;
    const s = Math.round(scale);
    for (let b = Math.min(5, s); b >= 1; b--) if (s % b === 0) return b;
    return 1;
  };

  const focusCanvas = () => canvas.focus({ preventScroll: true });

  const fit = () => {
    if (window.innerWidth <= 0 || window.innerHeight <= 0) return;
    const dpr = window.devicePixelRatio || 1;
    const k = Math.min((window.innerWidth * dpr * 0.96) / W, (window.innerHeight * dpr * 0.9) / H);
    const scale = k >= 1 ? Math.floor(k) : k;
    const width = (W * scale) / dpr;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${(H * scale) / dpr}px`;
    input.scale = Math.max(0.01, width / W);
    backing = bestBacking(scale);
    if (canvas.width !== W * backing || canvas.height !== H * backing) {
      canvas.width = W * backing;
      canvas.height = H * backing;
      g.imageSmoothingEnabled = false;
      dirty = true;
      if (!game) drawLoading();
    }
    if (game) game.pixelScale = backing;
  };
  let fullscreenExitedAt = -Infinity;
  const onFullscreen = () => {
    if (!document.fullscreenElement) fullscreenExitedAt = performance.now();
    fit();
    if (!closed) focusCanvas();
  };
  const fullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else document.documentElement.requestFullscreen?.().catch(() => {});
  };
  // Keep Tab on the canvas while loading or in active unpaused play; paused and end-of-run
  // screens still allow Tab to reach Mute and Quit.
  const lockTab = () => !game || (!game.paused && game.state !== 'over' && game.state !== 'scores' && game.state !== 'initials');
  // Escape quits (or leaves fullscreen first), F toggles full screen, and Ctrl+F1..Ctrl+F5
  // jump directly to stages 1-5 for testing (bound on window so shortcuts still fire in
  // fullscreen even if focus shifts).
  const onKey = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      if (e.repeat) return;
      if (document.fullscreenElement) {
        document.exitFullscreen().catch(() => {});
        return;
      }
      if (performance.now() - fullscreenExitedAt < 250) return;
      dialog.close();
    } else if (e.code === 'Tab' && !e.ctrlKey && !e.altKey && !e.metaKey && lockTab()) {
      // Keep stray Tab / Shift+Tab near WASD from moving focus onto Quit mid-game.
      e.preventDefault();
    } else if (e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey && /^F[1-5]$/.test(e.code)) {
      e.preventDefault();
      if (!e.repeat && game) {
        game.jumpToStage(Number(e.code.slice(1)) - 1);
        dirty = true;
      }
    } else if (e.code === 'KeyF' && !e.repeat && !e.ctrlKey && !e.altKey && !e.metaKey && game?.state !== 'initials') {
      e.preventDefault();
      fullscreen();
    }
  };
  const onVisibility = () => {
    if (document.hidden) game?.setPaused(true);
  };
  const onBlur = () => game?.setPaused(true);
  const showMute = (muted) => mute.setAttribute('aria-pressed', String(muted));

  const close = () => {
    if (closed) return;
    closed = true;
    cancelAnimationFrame(raf);
    input.detach();
    window.removeEventListener('keydown', onKey);
    window.removeEventListener('resize', fit);
    window.removeEventListener('blur', onBlur);
    document.removeEventListener('visibilitychange', onVisibility);
    document.removeEventListener('fullscreenchange', onFullscreen);
    sound.then((s) => s.close());
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    if (dialog.open) dialog.close();
    dialog.remove();
    document.documentElement.classList.remove('arcade-open');
    running = false;
    opener?.focus();
    onClose?.();
  };

  dialog.addEventListener('close', close);
  dialog.addEventListener('cancel', (e) => {
    if (document.fullscreenElement || performance.now() - fullscreenExitedAt < 250) e.preventDefault();
  });
  dialog.addEventListener('pointerdown', (e) => {
    if (e.target === dialog) focusCanvas();
  });
  window.addEventListener('keydown', onKey);
  quit.addEventListener('click', () => dialog.close());
  mute.addEventListener('click', () => {
    if (game) showMute(game.sound.toggleMute());
    focusCanvas();
  });
  window.addEventListener('resize', fit);
  window.addEventListener('blur', onBlur);
  document.addEventListener('visibilitychange', onVisibility);
  document.addEventListener('fullscreenchange', onFullscreen);

  document.body.append(dialog);
  document.documentElement.classList.add('arcade-open');
  dialog.showModal();
  focusCanvas();
  fit();
  // LOADING, the way the C64 put it, while the sound chip starts on the audio thread.
  drawLoading();

  try {
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const chip = await sound;
    if (closed) return;
    game = new Game(g, input, chip, calm, { pixelScale: backing });
    game.onMute = showMute;
    game.onPause = (paused) => {
      if (!paused) focusCanvas();
    };
    focusCanvas();
    dirty = true;
  } catch (err) {
    close();
    throw err;
  }

  let last = null;
  let owed = 0;
  let renderedT = -1;
  let renderedPaused = false;
  let renderedStage = -1;
  let errors = 0;
  const MAX_CATCHUP = STEP * 4;
  const MAX_ERRORS = 5;
  const frame = (now) => {
    if (closed) return;
    raf = requestAnimationFrame(frame);
    if (last === null) {
      last = now;
    } else {
      let dt = Math.max(0, Math.min(MAX_CATCHUP, now - last));
      last = now;
      // Snap slight 59.94–60.1 Hz refresh jitter so standard 60 Hz displays stay 1:1.
      if (Math.abs(dt - STEP) < 1) dt = STEP;
      owed += dt;
    }
    try {
      while (owed >= STEP) {
        game.update();
        owed -= STEP;
      }
      if (dirty || game.t !== renderedT || game.paused !== renderedPaused || game.stageIndex !== renderedStage) {
        game.render();
        dirty = false;
        renderedT = game.t;
        renderedPaused = game.paused;
        renderedStage = game.stageIndex;
      }
      errors = 0;
    } catch (err) {
      console.error(err);
      owed = 0;
      if (++errors >= MAX_ERRORS) dialog.close();
    }
  };
  raf = requestAnimationFrame(frame);
}
