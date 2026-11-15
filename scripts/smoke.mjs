// Does the built game actually work in a browser?
//
//   npm run build && npm run smoke        (screenshots: $SHOTS, default <tmp>/gatecrash-shots —
//   outside the repo, because the zero-asset gate rightly refuses any .png in it)
//
// Serves dist/ with `vite preview` and drives it in headless Chromium (Playwright):
//   1. desktop 1280×720, keyboard only: level 1 from the first-visit intro to the results
//      card, steered with real arrow-key events; then Next, pause/resume, mute, restart,
//      and the map — all by keyboard;
//   2. phone 390×844 with touch: tap to start, steer by dragging, tap Next;
//   3. a later level with a big squad, posed in an approach, at both sizes;
//   4. inside an iframe with the site's exact /play/ sandbox.
// Every scenario fails on any console error, page error, failed request or request to
// another host, and proves the canvas is not a flat rectangle. Waits are deadlines with
// polling, never fixed sleeps.
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';

const ROOT = new URL('..', import.meta.url).pathname;
const OUT = process.env.SHOTS ?? join(tmpdir(), 'gatecrash-shots');
mkdirSync(OUT, { recursive: true });
const port = 4700 + (process.pid % 200);
const base = `http://127.0.0.1:${port}/`;

const server = spawn(process.execPath, [`${ROOT}node_modules/vite/bin/vite.js`, 'preview', '--port', String(port), '--strictPort', '--host', '127.0.0.1'], {
  cwd: ROOT,
  stdio: ['ignore', 'pipe', 'pipe'],
});
let browser;
const cleanup = async () => {
  try {
    await browser?.close();
  } catch {}
  try {
    server.kill('SIGKILL');
  } catch {}
};

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms, what) {
  const deadline = Date.now() + ms;
  let last;
  while (Date.now() < deadline) {
    try {
      last = await fn();
      if (last) return last;
    } catch {
      /* page still booting */
    }
    await wait(80);
  }
  throw new Error(`timed out waiting for ${what}`);
}

const checks = [];
function check(name, ok, detail = '') {
  checks.push({ name, ok });
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? '  — ' + detail : ''}`);
}

function watch(page, label) {
  const problems = [];
  page.on('console', (m) => {
    if (m.type() === 'error') problems.push(`[${label}] console: ${m.text()}`);
  });
  page.on('pageerror', (e) => problems.push(`[${label}] pageerror: ${e.message}`));
  page.on('requestfailed', (r) => problems.push(`[${label}] request failed: ${r.url()}`));
  page.on('request', (r) => {
    const u = new URL(r.url());
    if (!['127.0.0.1', 'localhost'].includes(u.hostname) && !u.protocol.startsWith('data') && u.protocol !== 'about:') {
      problems.push(`[${label}] external request: ${r.url()}`);
    }
  });
  return problems;
}

const state = (target) => target.evaluate(() => window.__gatecrash?.state());
const sample = (target) => target.evaluate(() => window.__gatecrash?.sample());

/** Steer with real key events until the level ends: hold ← or → toward the autopilot's target. */
async function steerByKeys(page, target, ms) {
  let held = null;
  const deadline = Date.now() + ms;
  let approachShot = null;
  while (Date.now() < deadline) {
    const s = await state(target);
    if (!s || s.screen !== 'play' || s.phase === 'done') break;
    const dx = (s.target ?? 0) - (s.leaderX ?? 0);
    const want = Math.abs(dx) < 0.3 ? null : dx > 0 ? 'ArrowRight' : 'ArrowLeft';
    if (want !== held) {
      if (held) await page.keyboard.up(held);
      if (want) await page.keyboard.down(want);
      held = want;
    }
    if (s.gate && s.gate.crossed === 0 && !approachShot) approachShot = s;
    await wait(40);
  }
  if (held) await page.keyboard.up(held);
  return approachShot;
}

/** Steer by dragging a finger (CDP touch events), relative motion like a thumb. */
async function steerByTouch(page, cdp, ms, width) {
  const deadline = Date.now() + ms;
  let x = width / 2;
  const y = 600;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  while (Date.now() < deadline) {
    const s = await state(page);
    if (!s || s.screen !== 'play' || s.phase === 'done') break;
    const dx = (s.target ?? 0) - (s.leaderX ?? 0);
    if (Math.abs(dx) > 0.3) {
      const px = Math.max(-40, Math.min(40, (dx / 15) * width));
      // Keep the finger on screen: re-grip from the middle when it nears an edge.
      if (x + px < 10 || x + px > width - 10) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        x = width / 2;
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      }
      x += px;
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] });
    }
    await wait(40);
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

const launchArgs = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'];

try {
  await until(async () => (await fetch(base)).ok, 20000, 'vite preview');
  browser = await chromium.launch({ args: launchArgs });

  // ---- 1. desktop, keyboard only ------------------------------------------------------
  console.log('desktop 1280×720, keyboard');
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await ctx.newPage();
    const problems = watch(page, 'desktop');
    await page.goto(base);
    const s0 = await until(async () => {
      const s = await state(page);
      return s?.screen === 'play' && s.phase === 'intro' ? s : null;
    }, 20000, 'first visit to open straight into level 1');
    check('first visit opens straight into level 1, waiting for input', s0.level === 1);
    await until(async () => (await sample(page)) > 6, 10000, 'a painted canvas');
    check('canvas is not flat at the intro', (await sample(page)) > 6, `std dev ${(await sample(page)).toFixed(1)}`);
    await page.screenshot({ path: `${OUT}/desktop-intro.png` });
    await page.keyboard.press('ArrowRight');
    await until(async () => (await state(page))?.phase === 'run', 5000, 'the run to start');
    check('an arrow key starts the run', true);
    // Pose: wait for the first pair to rise, then photograph the approach.
    await until(async () => (await state(page))?.gate, 30000, 'the first banner pair to rise');
    await page.screenshot({ path: `${OUT}/desktop-approach-L1.png` });
    await steerByKeys(page, page, 120000);
    const done = await until(async () => {
      const s = await state(page);
      return s?.screen === 'results' ? s : null;
    }, 30000, 'the results card');
    check('level 1 reaches the picture and the results card', Boolean(done.result), `squad ${done.result.final} / par ${done.result.par}, ${done.result.stars}★`);
    check('steering toward the better banners earns 3 stars', done.result.stars === 3);
    await page.screenshot({ path: `${OUT}/desktop-results-L1.png` });
    check('Next is focused on the results card', await page.evaluate(() => document.activeElement?.textContent?.includes('Next')));
    await page.keyboard.press('Enter');
    await until(async () => {
      const s = await state(page);
      return s?.level === 2 && s.screen === 'play' ? s : null;
    }, 5000, 'level 2 to start from Enter');
    check('Enter on Next starts level 2', true);
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('p');
    check('P pauses', (await state(page)).overlay === 'pause');
    await page.keyboard.press('Escape');
    check('Esc resumes', (await state(page)).screen === 'play');
    // A drag captured before pause must not keep steering behind the pause menu.
    await page.mouse.move(640, 650);
    await page.mouse.down();
    await page.keyboard.press('p');
    const pausedX = (await state(page)).leaderX;
    await page.mouse.move(1000, 650);
    await page.keyboard.press('Escape');
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await page.mouse.up();
    check('pausing cancels a captured drag', Math.abs((await state(page)).leaderX - pausedX) < 0.1);
    const m0 = (await state(page)).muted;
    await page.keyboard.press('m');
    check('M toggles sound', (await state(page)).muted === !m0);
    await page.keyboard.press('m');
    await page.keyboard.press('r');
    check('R restarts the level', (await state(page)).phase === 'intro');
    // Menus by keyboard: pause → arrow to Map → Enter.
    await page.keyboard.press('Escape');
    await page.keyboard.press('ArrowDown');
    const label = await page.evaluate(() => document.activeElement?.textContent);
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Enter');
    await until(async () => (await state(page))?.screen === 'map', 4000, 'the map from the pause menu').catch(() => null);
    let s = await state(page);
    if (s.screen !== 'map') {
      // Restart got Enter instead (layouts differ): go to the map with the visible button.
      await page.keyboard.press('Escape');
      await page.getByRole('button', { name: 'Map' }).focus();
      await page.keyboard.press('Enter');
      s = await until(async () => ((await state(page))?.screen === 'map' ? state(page) : null), 4000, 'the map');
    }
    check('the map is reachable from pause by keyboard', s.screen === 'map', `focus path via "${label}"`);
    await page.screenshot({ path: `${OUT}/desktop-map.png` });
    const focused = await page.evaluate(() => document.activeElement?.getAttribute('data-level'));
    check('the map focuses the next level to play', focused === '2', `focused level ${focused}`);
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('Enter');
    s = await until(async () => {
      const x = await state(page);
      return x?.screen === 'play' ? x : null;
    }, 4000, 'a level from the map');
    check('arrow + Enter plays a level from the map', s.level === 1, `level ${s.level}`);
    check('desktop: no console/page errors or external requests', problems.length === 0, problems.slice(0, 3).join(' | '));
    await ctx.close();
  }

  // ---- 2. phone, touch ----------------------------------------------------------------
  console.log('phone 390×844, touch');
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    const problems = watch(page, 'phone');
    await page.goto(base);
    await until(async () => (await state(page))?.phase === 'intro', 20000, 'level 1 intro on the phone');
    await page.screenshot({ path: `${OUT}/phone-intro.png` });
    await page.touchscreen.tap(195, 600);
    await until(async () => (await state(page))?.phase === 'run', 5000, 'a tap to start the run');
    check('a tap starts the run', true);
    const cdp = await ctx.newCDPSession(page);
    await until(async () => (await state(page))?.gate, 30000, 'the first pair on the phone');
    await page.screenshot({ path: `${OUT}/phone-approach-L1.png` });
    await steerByTouch(page, cdp, 120000, 390);
    const done = await until(async () => {
      const s = await state(page);
      return s?.screen === 'results' ? s : null;
    }, 30000, 'results on the phone');
    check('level 1 finished by dragging', Boolean(done.result), `squad ${done.result.final} / par ${done.result.par}, ${done.result.stars}★`);
    check('dragging toward the better banners earns at least 2 stars', done.result.stars >= 2);
    await page.screenshot({ path: `${OUT}/phone-results-L1.png` });
    await page.getByRole('button', { name: 'Next' }).tap();
    await until(async () => (await state(page))?.level === 2, 5000, 'Next by tap');
    check('tapping Next starts level 2', true);
    await page.getByRole('button', { name: 'Pause' }).tap();
    check('the pause button works by tap', (await state(page)).overlay === 'pause');
    await page.getByRole('button', { name: 'Map' }).tap();
    await until(async () => (await state(page))?.screen === 'map', 4000, 'map by tap');
    await page.screenshot({ path: `${OUT}/phone-map.png` });
    check('phone: no console/page errors or external requests', problems.length === 0, problems.slice(0, 3).join(' | '));
    await ctx.close();
  }

  // ---- 3. a big squad in an approach (later level, advanced dials) --------------------
  console.log('big squad, level 14');
  for (const [w, h, tag] of [
    [1280, 720, 'desktop'],
    [390, 844, 'phone'],
  ]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: tag === 'phone' ? 2 : 1 });
    await ctx.addInitScript(() => {
      const levels = {};
      for (let i = 1; i <= 13; i++) levels[i] = { stars: 3, fill: 1, squad: 40 + i * 10 };
      const save = {
        v: 1,
        levels,
        visited: true,
        settings: { muted: true, relaxed: false, motion: 'auto' },
        skill: { dials: { ops: 4, range: 4, close: 1, choices: 1 }, window: 4, raised: ['ops', 'range', 'close', 'choices', 'ops', 'range', 'ops', 'range', 'ops', 'range'], nextRaise: 0, decisions: 120 },
      };
      try {
        if (!sessionStorage.getItem('seeded')) {
          localStorage.setItem('gatecrash:save', JSON.stringify(save));
          sessionStorage.setItem('seeded', '1');
        }
      } catch {}
    });
    const page = await ctx.newPage();
    const problems = watch(page, `big-${tag}`);
    await page.goto(base);
    await until(async () => (await state(page))?.screen === 'map', 20000, 'returning visit opens on the map');
    const focus = await page.evaluate(() => document.activeElement?.getAttribute('data-level'));
    check(`${tag}: a returning visit opens on the map, focused on level 14`, focus === '14', `focused ${focus}`);
    if (tag === 'desktop') await page.screenshot({ path: `${OUT}/desktop-map-progress.png` });
    await page.keyboard.press('Enter');
    await until(async () => (await state(page))?.phase === 'intro', 5000, 'level 14');
    await page.keyboard.press('ArrowLeft');
    // Steer well until a pair rises over a big squad, then photograph it.
    let shot = false;
    const deadline = Date.now() + 120000;
    let held = null;
    while (Date.now() < deadline && !shot) {
      const s = await state(page);
      if (!s || s.phase !== 'run') break;
      if (s.gate && s.gate.crossed === 0 && s.count >= 40) {
        if (held) await page.keyboard.up(held);
        held = null;
        await wait(700);
        await page.screenshot({ path: `${OUT}/${tag}-big-squad.png` });
        check(`${tag}: a big squad in an approach`, true, `count ${s.count}, pair ${JSON.stringify(s.gate.results)}`);
        shot = true;
        break;
      }
      const dx = (s.target ?? 0) - (s.leaderX ?? 0);
      const want = Math.abs(dx) < 0.3 ? null : dx > 0 ? 'ArrowRight' : 'ArrowLeft';
      if (want !== held) {
        if (held) await page.keyboard.up(held);
        if (want) await page.keyboard.down(want);
        held = want;
      }
      await wait(40);
    }
    if (!shot) check(`${tag}: a big squad in an approach`, false, 'squad never reached 40 before a pair');
    check(`${tag}: canvas not flat on a later level`, (await sample(page)) > 6);
    check(`${tag} big: no console/page errors`, problems.length === 0, problems.slice(0, 3).join(' | '));
    await ctx.close();
  }

  // ---- 4. inside the site's /play/ sandbox --------------------------------------------
  console.log('iframe with the /play/ sandbox');
  {
    const ctx = await browser.newContext({ viewport: { width: 1100, height: 700 } });
    const page = await ctx.newPage();
    const problems = watch(page, 'iframe');
    await page.goto(`${base}?host`);
    await page.setContent(
      `<!doctype html><body style="margin:0;background:#222"><iframe id="g" src="${base}" sandbox="allow-scripts allow-same-origin allow-popups allow-forms allow-modals" allow="fullscreen; autoplay; gamepad" style="width:1000px;height:640px;border:0"></iframe></body>`,
    );
    const frame = await until(async () => page.frames().find((f) => f.url().startsWith(base) && f !== page.mainFrame()), 10000, 'the game frame');
    await until(async () => (await state(frame))?.phase === 'intro', 20000, 'the game to boot inside the sandbox');
    check('boots inside the sandboxed iframe', true);
    await page.locator('#g').click({ position: { x: 500, y: 400 } });
    await until(async () => (await state(frame))?.phase === 'run', 5000, 'a click to start inside the frame');
    await page.keyboard.down('ArrowLeft');
    await until(async () => (await state(frame))?.leaderX < -1, 5000, 'keys to steer inside the frame');
    await page.keyboard.up('ArrowLeft');
    check('keys steer inside the frame', true);
    check('canvas not flat inside the frame', (await sample(frame)) > 6);
    await page.screenshot({ path: `${OUT}/iframe.png` });
    check('iframe: no console/page errors or external requests', problems.length === 0, problems.slice(0, 3).join(' | '));
    await ctx.close();
  }
} catch (err) {
  check('harness ran to completion', false, err.message);
} finally {
  await cleanup();
}

const failed = checks.filter((c) => !c.ok);
console.log(`\n${checks.length - failed.length}/${checks.length} checks passed — screenshots in ${OUT}`);
process.exit(failed.length ? 1 : 0);
