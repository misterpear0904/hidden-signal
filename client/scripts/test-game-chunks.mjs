// Build and exercise real App routes against a small isolated socket fixture.
// Run from client: node scripts/test-game-chunks.mjs
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createServer as createHttpServer } from 'node:http';
import { mkdir, mkdtemp, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { build, preview } from 'vite';
import { createMissileCommandState } from '../../server/missileCommand.js';

const require = createRequire(import.meta.url);
const serverRequire = createRequire(new URL('../../server/package.json', import.meta.url));
const { Server } = serverRequire('socket.io');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE_PATH || 'playwright');
const http = createHttpServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify({ protocolVersion: 1 }));
});
const io = new Server(http, { cors: { origin: '*' } });
let heartbeatSent = null;
io.on('connection', socket => {
  const options = { aiOpponent: true, startingResources: 200, fogOfWar: false };
  const room = { code: 'TEST', hostId: socket.id, phase: 'lobby', selectedGameId: 'missile-command',
    players: [{ id: socket.id, name: 'Chunk Tester', connected: true, isHost: true, score: 0 }],
    missileCommandOptions: options, endVote: null, round: 1, timerEnd: null,
  };
  const broadcast = () => socket.emit('room-state', { ...room, serverTime: Date.now() });
  socket.on('create-room', () => {
    socket.emit('room-joined', { roomCode: room.code, playerId: socket.id });
    broadcast();
  });
  socket.on('start-game', (_data, ack) => {
    room.phase = 'missile-command-play';
    room.missileCommandState = createMissileCommandState([socket.id, 'enemy'], options);
    broadcast();
    ack?.({ ok: true });
  });
  socket.on('heartbeat', ({ timestamp }) => {
    heartbeatSent = timestamp;
    socket.emit('heartbeat-ack', { clientTimestamp: timestamp, serverTime: Date.now() });
  });
});

let browser, frontend;
try {
  await new Promise(resolve => http.listen(0, '127.0.0.1', resolve));
  const socketUrl = `http://127.0.0.1:${http.address().port}`;
  const base = resolve('node_modules/.tmp');
  await mkdir(base, { recursive: true });
  const outDir = await mkdtemp(resolve(base, 'game-chunks-'));
  await build({ logLevel: 'silent',
    define: { 'import.meta.env.VITE_SERVER_URL': JSON.stringify(socketUrl) },
    build: { outDir, manifest: true },
  });
  const manifest = JSON.parse(await readFile(resolve(outDir, '.vite/manifest.json'), 'utf8'));
  const chunk = path => manifest[`src/components/${path}.tsx`].file;
  const missileChunk = chunk('missileCommand/MissileCommandGame');
  const lobbyChunk = chunk('Lobby');
  const otherGameChunk = chunk('TerritoryPushGame');
  frontend = await preview({ logLevel: 'silent', build: { outDir }, preview: { port: 0 } });
  browser = await chromium.launch({ headless: true, channel: process.env.PLAYWRIGHT_CHANNEL });
  const page = await browser.newPage();
  // Initial room timing must work even before the first heartbeat probe.
  await page.addInitScript(() => {
    const realNow = Date.now;
    Date.now = () => realNow() + 3_600_000;
  });
  const errors = [], requested = new Set();
  page.on('pageerror', e => errors.push(e.message));
  page.on('request', request => requested.add(new URL(request.url()).pathname.slice(1)));
  await page.goto(`http://localhost:${frontend.httpServer.address().port}`);
  await page.locator('#player-name-input').fill('Chunk Tester');
  await page.waitForFunction(() => !document.getElementById('create-room-btn').disabled);
  assert.ok(!requested.has(lobbyChunk), 'landing does not download lobby');
  assert.ok(!requested.has(missileChunk), 'landing does not download Missile Command');
  await page.locator('#create-room-btn').click();
  await page.getByRole('button', { name: '🚀 Start Missile Command', exact: true }).waitFor();
  assert.ok(requested.has(lobbyChunk), 'joining downloads the lobby');
  assert.ok(!requested.has(missileChunk), 'lobby does not download Missile Command early');
  await page.getByRole('button', { name: '🚀 Start Missile Command', exact: true }).click();
  await page.locator('svg').first().waitFor();
  assert.ok(requested.has(missileChunk), 'starting downloads Missile Command');
  assert.ok(!requested.has(otherGameChunk), 'unselected games stay unloaded');
  await page.waitForTimeout(4500);
  assert.ok(heartbeatSent > 0 && heartbeatSent < 1e9, 'heartbeat uses monotonic milliseconds despite device clock skew');
  assert.deepEqual(errors, [], 'production lazy screens and overlay render without errors');
  console.log('PASS: production landing → lazy lobby → lazy Missile Command; unselected games unloaded; monotonic heartbeat');
} finally {
  await browser?.close();
  await new Promise(resolve => frontend ? frontend.httpServer.close(resolve) : resolve());
  await new Promise(resolve => io.close(resolve));
}
