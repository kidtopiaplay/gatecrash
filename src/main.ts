// Boot: language, the canvas, the game. Nothing here touches the network.

import './ui/style.css';
import { Game } from './game.js';
import { detectLang, getLang, setLang } from './i18n/index.js';

setLang(detectLang());
document.documentElement.lang = getLang();

const host = document.getElementById('game')!;
const canvas = document.createElement('canvas');
canvas.setAttribute('aria-label', 'Gatecrash');
canvas.tabIndex = -1;
host.append(canvas);

let game: Game | null = null;
try {
  game = new Game(canvas);
  game.boot();
  document.getElementById('boot')?.remove();
} catch (err) {
  // WebGL missing or blocked: say so plainly rather than leaving a blank page.
  console.warn('Gatecrash could not start', err);
  const boot = document.getElementById('boot');
  if (boot) boot.textContent = 'Gatecrash needs WebGL — try another browser.';
}

/**
 * Read-only hooks for the headless smoke harness (scripts/smoke.mjs). `sample()` renders a
 * frame and reads a grid of pixels back in the same task, so the canvas can be proven not
 * to be a flat rectangle without preserveDrawingBuffer.
 */
(window as unknown as { __gatecrash: unknown }).__gatecrash = {
  game,
  state: () => game?.debug(),
  autopilot: (p: 'best' | 'worst' | 'left' | 'still' | null) => {
    if (game) game.autopilot = p;
  },
  sample: () => {
    if (!game) return null;
    const r = game.view.world.renderer;
    game.view.render();
    const gl = r.getContext();
    const w = gl.drawingBufferWidth;
    const h = gl.drawingBufferHeight;
    const px = new Uint8Array(4);
    const vals: number[] = [];
    for (let y = 1; y < 12; y++)
      for (let x = 1; x < 12; x++) {
        gl.readPixels(Math.floor((x / 12) * w), Math.floor((y / 12) * h), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        vals.push((px[0]! + px[1]! + px[2]!) / 3);
      }
    const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
    return Math.sqrt(vals.reduce((a, b) => a + (b - mean) ** 2, 0) / vals.length);
  },
};
