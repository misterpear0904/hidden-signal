// Browser regressions for idle animation, state arrival, viewport and timers.
// Run from client: node scripts/test-missile-runtime.mjs
// PLAYWRIGHT_MODULE_PATH / PLAYWRIGHT_CHANNEL may select an installed browser.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createServer } from 'vite';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE_PATH || 'playwright');
const fixture = `
import React from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import Game, { MotionLayer } from '/src/components/missileCommand/MissileCommandGame.tsx';
import { serverClock, serverNow } from '/src/utils/serverClock.ts';
import '/src/index.css';
window.serverClock = serverClock;
window.serverNow = serverNow;
const root = createRoot(document.getElementById('root'));
const noop = () => {};
const props = Object.fromEntries(['onBuild','onUpgrade','onSell','onCancelSell','onRebuild',
  'onLoad','onLaunch','onLaunchType','onSetKeepFire','onFireDesperation','onClaimSupplyShip',
  'onPlayAgain'].map(k => [k, noop]));
window.mc = {
  sides: { top: 'enemy', bottom: 'me' }, gridCols: 13, gridRows: 7,
  buildings: {}, pending: {}, rubble: {}, missiles: [], resources: { me: 1000, enemy: 1000 },
  fogOfWar: false, desperation: { me: { unlocked: false, used: false } },
};
window.renderGame = (mc = window.mc) => flushSync(() => root.render(React.createElement(Game, {
  ...props, roomState: { missileCommandState: mc, players: [], phase: 'missile-command-play' },
  myId: 'me', isHost: true,
})));
window.renderMotion = (missiles = [], supplyShip = null, snapshotAt) => flushSync(() => root.render(
  React.createElement('svg', { viewBox: '0 0 1000 1000' }, React.createElement(MotionLayer, {
    missiles, snapshotAt, supplyShip, topOwnerId: 'me', cols: 13, rows: 7,
  }))));
window.rafCalls = 0;
const raf = window.requestAnimationFrame.bind(window);
window.requestAnimationFrame = cb => raf(t => { window.rafCalls++; cb(t); });
window.renderGame(null);
`;
const server = await createServer({
  server: { port: 0 }, logLevel: 'error',
  plugins: [{ name: 'runtime-fixture',
    resolveId: id => id === '/runtime-fixture.js' ? '\0runtime-fixture' : null,
    load: id => id === '\0runtime-fixture' ? fixture : null,
    configureServer(vite) {
      vite.middlewares.use(async (req, res, next) => {
        if (req.url !== '/runtime-fixture') return next();
        res.setHeader('Content-Type', 'text/html');
        res.end(await vite.transformIndexHtml('/runtime-fixture',
          '<div id="root"></div><script type="module" src="/runtime-fixture.js"></script>'));
      });
    },
  }],
});
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ headless: true, channel: process.env.PLAYWRIGHT_CHANNEL });
  const page = await browser.newPage({ viewport: { width: 1000, height: 1000 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(`http://localhost:${server.httpServer.address().port}/runtime-fixture`);
  await page.getByText('Initializing Missile Command...').waitFor();
  await page.evaluate(() => window.renderGame());
  await page.locator('svg').first().waitFor();
  assert.deepEqual(errors, [], 'loading-to-game transition preserves hook order');

  // Zooming in must stay centered, and dragging must still move the viewBox.
  const svg = page.locator('svg').first();
  const box = await svg.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, -600);
  await page.waitForTimeout(100);
  const view = () => svg.evaluate(s => ({ x: s.viewBox.baseVal.x, y: s.viewBox.baseVal.y, w: s.viewBox.baseVal.width }));
  const zoomed = await view();
  assert.ok(zoomed.w < 1000, 'wheel zooms in');
  assert.ok(Math.abs(zoomed.x - (1000 - zoomed.w) / 2) < 1, 'zoom remains centered');
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 70, box.y + box.height / 2 + 40, { steps: 5 });
  await page.mouse.up();
  assert.ok((await view()).x < zoomed.x - 20, 'zoomed view pans');

  await page.evaluate(() => window.renderMotion());
  await page.waitForTimeout(100);
  const idle = await page.evaluate(() => window.rafCalls);
  await page.waitForTimeout(200);
  assert.equal(await page.evaluate(() => window.rafCalls), idle, 'idle motion schedules no callbacks');

  await page.evaluate(() => {
    window.missiles = [{ id: 'm1', ownerId: 'me', launcherType: 'single',
      currentX: 0.2, currentY: 0.2, targetX: 0.8, targetY: 0.8,
      targetGx: 6, targetGy: 3, speed: 0.1 }];
    window.renderMotion(window.missiles);
  });
  assert.equal(await page.locator('text').filter({ hasText: '🚀' }).count(), 1, 'new snapshot renders immediately');
  await page.waitForTimeout(200);
  assert.ok(await page.evaluate(() => window.rafCalls) > idle, 'active motion restarts callbacks');
  // A ship-only update must not rewind missile interpolation.
  const head = page.locator('text').filter({ hasText: '🚀' });
  const before = Number(await head.getAttribute('x'));
  await page.evaluate(() => window.renderMotion(window.missiles, {
    id: 'ship', dir: 1, fromX: 0, toX: 1, y: 0.5, startAt: Date.now(), endAt: Date.now() + 1000,
  }));
  assert.ok(Number(await head.getAttribute('x')) >= before, 'ship update preserves missile progress');
  await page.evaluate(() => window.renderMotion([]));
  assert.equal(await head.count(), 0, 'removed missile disappears immediately');
  assert.ok(await page.locator('text').filter({ hasText: '💥' }).count() > 0, 'impact generates a flash');
  await page.waitForTimeout(850);
  const settled = await page.evaluate(() => window.rafCalls);
  await page.waitForTimeout(150);
  assert.equal(await page.evaluate(() => window.rafCalls), settled, 'animation sleeps after the flash expires');

  await page.clock.install();
  await page.evaluate(() => {
    window.mc.desperation.me.unlocked = true;
    window.renderGame();
  });
  const tip = page.getByText('☢️ Desperation ready — tap to aim, then tap an enemy square 👆');
  await tip.waitFor();
  await page.clock.runFor(250);
  await page.evaluate(() => {
    window.mc = { ...window.mc, resources: { me: 1001, enemy: 1000 } };
    window.renderGame();
  });
  await page.clock.fastForward(10000);
  await tip.waitFor({ state: 'detached' });

  // Use a server epoch far from the device clock. Staged waves must hold,
  // launch on schedule, and survive wall-clock edits while in flight.
  for (const skew of [-3_600_000, 3_600_000]) {
    await page.evaluate(() => {
      window.serverClock.reset();
      window.serverClock.sync(1_000_000, performance.now());
      window.missiles = [{ id: 'staged', ownerId: 'me', launcherType: 'single',
        currentX: 0.2, currentY: 0.2, targetX: 0.8, targetY: 0.8,
        targetGx: 6, targetGy: 3, speed: 0.1, deployAt: 1_000_300 }];
      window.renderMotion(window.missiles, null, 1_000_000);
    });
    await page.clock.runFor(200);
    assert.equal(Number(await head.getAttribute('x')), 200, 'staged missile stays at its launcher');
    await page.clock.setSystemTime(new Date(1_000_000 + skew));
    await page.clock.runFor(200);
    const x = Number(await head.getAttribute('x'));
    assert.ok(x > 204 && x < 209, `only post-deployment travel counts despite wall-clock skew: ${x}`);
    await page.evaluate(() => {
      const at = window.serverNow();
      window.missiles = [{ ...window.missiles[0], currentX: 0.25, currentY: 0.25 }];
      window.renderMotion(window.missiles, null, at);
    });
    await page.clock.runFor(100);
    const updatedX = Number(await head.getAttribute('x'));
    assert.ok(updatedX > 253 && updatedX < 260, 'later snapshot counts only new travel');
  }
  assert.deepEqual(errors, [], 'no browser errors');
  console.log('PASS: loading, zoom/pan, idle sleep/wake, immediate snapshots, ship continuity, impact expiry, tooltip timeout, staggered launches under device clock skew');
} finally {
  await browser?.close();
  await server.close();
}
