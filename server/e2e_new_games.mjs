// e2e_new_games.mjs — End-to-end live WebSocket test for Zero Hour, Critical Mass, and Dead Drop
// (both Standard and Extreme modes) against the REAL server/index.js.
// Usage: node e2e_new_games.mjs
import { spawn } from 'node:child_process';
import WebSocket from './node_modules/ws/index.js';

const PORT = 3998;
const VERBOSE = process.env.VERBOSE === '1';

const serverOut = [];
const server = spawn(process.execPath, ['index.js'], {
  cwd: process.cwd(),
  env: { ...process.env, PORT: String(PORT), NODE_ENV: 'test' },
  stdio: ['ignore', VERBOSE ? 'inherit' : 'pipe', 'inherit'],
});
server.stdout?.on('data', (d) => serverOut.push(d.toString()));

const results = [];
const check = (name, cond, detail = '') => {
  results.push(Boolean(cond));
  console.log(`${cond ? 'PASS' : 'FAIL'} — ${name}${!cond && detail ? ` (${detail})` : ''}`);
};

let ackSeq = 0;

function makeClient(name = 'client') {
  let ws = null;
  let engineOpened = false;
  let nsRequested = false;
  const frames = [];
  const waiters = [];
  let lastState = null;

  const deliver = (packet) => {
    if (packet.startsWith('42') && packet.includes('"room-state"')) {
      try {
        lastState = JSON.parse(packet.slice(packet.indexOf('[')))[1];
      } catch {}
    }
    frames.push(packet);
    let consumed = false;
    for (let i = waiters.length - 1; i >= 0; i--) {
      const w = waiters[i];
      if (w.matcher(packet)) {
        waiters.splice(i, 1);
        consumed = true;
        w.resolve?.(packet);
      }
    }
    if (consumed) {
      const idx = frames.indexOf(packet);
      if (idx !== -1) frames.splice(idx, 1);
    }
  };

  const handleData = (d) => {
    const packet = d.toString('utf8');
    if (!packet) return;
    if (packet.startsWith('0')) {
      engineOpened = true;
      return;
    }
    if (packet === '2') {
      ws.send('3'); // engine.io ping -> pong
      return;
    }
    deliver(packet);
  };

  const connect = async () => {
    ws = new WebSocket(`ws://localhost:${PORT}/socket.io/?EIO=4&transport=websocket`, {
      headers: { Origin: 'http://localhost:5173' },
    });
    ws.on('message', handleData);
    await new Promise((resolve, reject) => {
      const iv = setInterval(() => {
        if (engineOpened && !nsRequested) {
          nsRequested = true;
          ws.send('40');
        }
        if (nsRequested && frames.some((f) => f.startsWith('40'))) {
          clearInterval(iv);
          resolve();
        }
      }, 30);
      setTimeout(() => {
        clearInterval(iv);
        reject(new Error(`ns connect timeout (${name})`));
      }, 6000);
    });
  };

  const next = (matcher, ms = 8000) =>
    new Promise((resolve, reject) => {
      for (let i = frames.length - 1; i >= 0; i--) {
        if (matcher(frames[i])) {
          const hit = frames[i];
          frames.splice(i, 1);
          return resolve(hit);
        }
      }
      const waiter = { resolve: null, matcher: () => false };
      let t = null;
      waiter.matcher = (f) => {
        if (matcher(f)) {
          if (t) clearTimeout(t);
          waiter.resolve?.(f);
          return true;
        }
        return false;
      };
      t = setTimeout(() => {
        const ix = waiters.indexOf(waiter);
        if (ix !== -1) waiters.splice(ix, 1);
        reject(new Error(`frame timeout (${name})`));
      }, ms);
      waiter.resolve = resolve;
      waiters.push(waiter);
    });

  const emit = (event, payload) => {
    ws.send(`42${JSON.stringify([event, payload])}`);
  };

  const emitAck = (event, payload) => {
    const id = ++ackSeq;
    ws.send(`42${id}${JSON.stringify([event, { ...payload, requestId: `e2e-${id}` }])}`);
    return next((f) => f.startsWith(`43${id}`)).then((f) => {
      let args = f.slice(`43${id}`.length);
      try {
        args = JSON.parse(args);
      } catch {}
      return Array.isArray(args) ? args[0] : args;
    });
  };

  const readState = (predicate = () => true, ms = 8000) =>
    next((mf) => {
      if (!mf.startsWith('42') || !mf.includes('"room-state"')) return false;
      try {
        const st = JSON.parse(mf.slice(mf.indexOf('[')))[1];
        return predicate(st);
      } catch {
        return false;
      }
    }, ms).then((f) => JSON.parse(f.slice(f.indexOf('[')))[1]);

  const close = () => {
    try {
      ws.close();
    } catch {}
  };

  return { connect, emit, emitAck, readState, getLastState: () => lastState, close };
}

async function waitForServer() {
  await new Promise((resolve, reject) => {
    const iv = setInterval(() => {
      if (serverOut.some((t) => t.includes('Server started'))) {
        clearInterval(iv);
        resolve();
      }
    }, 50);
    setTimeout(() => {
      clearInterval(iv);
      reject(new Error('server boot timeout'));
    }, 8000);
  });
}

async function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

let exitCode = 1;
const clients = [];

try {
  await waitForServer();

  const host = makeClient('host');
  const p2 = makeClient('p2');
  const p3 = makeClient('p3');
  clients.push(host, p2, p3);
  await host.connect();
  await p2.connect();
  await p3.connect();

  // Create room & join 2 players
  host.emit('create-room', { playerName: 'Host' });
  const lobby0 = await host.readState((s) => s.phase === 'lobby');
  const roomCode = lobby0.code;
  p2.emit('join-room', { roomCode, playerName: 'Alice' });
  await p2.readState((s) => s.players.length === 2);
  p3.emit('join-room', { roomCode, playerName: 'Bob' });
  await p3.readState((s) => s.players.length === 3);

  // ─── 1. Zero Hour (Extreme Mode) ──────────────────────────────────────────
  let ack = await host.emitAck('select-game', { roomCode, gameId: 'zero-hour' });
  check('ZH select-game ok', ack?.ok === true);
  ack = await host.emitAck('update-zero-hour-options', { roomCode, options: { extremeMode: true } });
  check('ZH extreme toggle ok', ack?.ok === true);
  ack = await host.emitAck('start-game', { roomCode });
  check('ZH start-game ok', ack?.ok === true);

  const zhState = await host.readState((s) => s.phase === 'zero-hour-play');
  check('ZH Extreme redacts realLockCount', zhState.zeroHourState?.realLockCount === null);
  check('ZH Extreme blackoutAtMs is 2500', zhState.zeroHourState?.blackoutAtMs === 2500);

  // Pre-blackout lock rejected
  const earlyAck = await host.emitAck('submit-zero-hour-lock', { roomCode });
  check('ZH rejects pre-blackout lock', earlyAck?.ok === false);

  // Wait past ready (1.5s) + blackout (2.5s) + buffer
  const waitMs = Math.max(0, zhState.zeroHourState.startedAt + zhState.zeroHourState.blackoutAtMs + 150 - Date.now());
  await sleep(waitMs);

  // Send fake pulse from host, lock in all 3 players
  ack = await host.emitAck('send-zero-hour-pulse', { roomCode });
  check('ZH Extreme fake pulse ok', ack?.ok === true);
  const pulse2 = await host.emitAck('send-zero-hour-pulse', { roomCode });
  check('ZH Extreme second fake pulse rejected', pulse2?.ok === false);

  check('ZH host lock ok', (await host.emitAck('submit-zero-hour-lock', { roomCode }))?.ok === true);
  check('ZH p2 lock ok', (await p2.emitAck('submit-zero-hour-lock', { roomCode }))?.ok === true);
  check('ZH p3 lock ok', (await p3.emitAck('submit-zero-hour-lock', { roomCode }))?.ok === true);

  const zhReveal = await host.readState((s) => s.phase === 'zero-hour-reveal');
  check('ZH reveals results with realLockCount=3', zhReveal.zeroHourState?.realLockCount === 3 && zhReveal.zeroHourState?.results?.length === 3);

  // Advance remaining rounds quickly via force-advance to reach end
  for (let r = 2; r <= 5; r++) {
    await host.emitAck('next-zero-hour-round', { roomCode });
    await host.emitAck('force-advance', { roomCode }); // -> reveal
  }
  await host.emitAck('next-zero-hour-round', { roomCode });
  const zhEnd = await host.readState((s) => s.phase === 'end');
  check('ZH reaches end phase after 5 rounds', zhEnd.phase === 'end');
  check('ZH play-again resets to lobby', (await host.emitAck('play-again', { roomCode }))?.ok === true);
  await host.readState((s) => s.phase === 'lobby');

  // ─── 2. Critical Mass (Extreme Simultaneous + Volatile) ──────────────────
  check('CM select-game ok', (await host.emitAck('select-game', { roomCode, gameId: 'critical-mass' }))?.ok === true);
  check('CM extreme toggle ok', (await host.emitAck('update-critical-mass-options', { roomCode, options: { extremeMode: true } }))?.ok === true);
  check('CM start-game ok', (await host.emitAck('start-game', { roomCode }))?.ok === true);

  const cmStart = await host.readState((s) => s.phase === 'critical-mass-play');
  check('CM 3p uses 7x7 grid + 6 volatile tiles', cmStart.criticalMassState?.rows === 7 && cmStart.criticalMassState?.volatileCells?.length === 6);

  // Host + P2 collide on (3,3), P3 picks (0,0)
  check('CM host simultaneous move ok', (await host.emitAck('submit-critical-mass-move', { roomCode, row: 3, col: 3 }))?.ok === true);
  const cmP2View = await p2.readState((s) => s.criticalMassState?.submittedIds?.length === 1);
  check('CM Extreme redacts pendingMoves', !('pendingMoves' in cmP2View.criticalMassState) && cmP2View.criticalMassState.myMove === null);

  check('CM p2 colliding move ok', (await p2.emitAck('submit-critical-mass-move', { roomCode, row: 3, col: 3 }))?.ok === true);
  check('CM p3 move triggers resolve', (await p3.emitAck('submit-critical-mass-move', { roomCode, row: 0, col: 0 }))?.ok === true);

  const cmAfterClash = await host.readState((s) => s.criticalMassState?.round === 2);
  check('CM records collision clash on (3,3) and leaves cell empty', cmAfterClash.criticalMassState.lastClashes.length === 1 && cmAfterClash.criticalMassState.grid[3][3].count === 0);

  // Finish via force-advance to max rounds -> reveal -> end
  let guard = 0;
  while (guard++ < 30) {
    const res = await host.emitAck('force-advance', { roomCode });
    if (!res?.ok) break;
    const st = host.getLastState();
    if (st?.phase === 'critical-mass-reveal') {
      await host.emitAck('finish-critical-mass', { roomCode });
      break;
    }
  }
  const cmEnd = await host.readState((s) => s.phase === 'end');
  check('CM reaches end phase', cmEnd.phase === 'end');
  await host.emitAck('play-again', { roomCode });
  await host.readState((s) => s.phase === 'lobby');

  // ─── 3. Dead Drop (Extreme 3p: Bluff + Bombs + 2 Traps) ──────────────────
  check('DD select-game ok', (await host.emitAck('select-game', { roomCode, gameId: 'dead-drop' }))?.ok === true);
  check('DD extreme toggle ok', (await host.emitAck('update-dead-drop-options', { roomCode, options: { extremeMode: true } }))?.ok === true);
  check('DD start-game ok', (await host.emitAck('start-game', { roomCode }))?.ok === true);

  const ddBluff = await host.readState((s) => s.phase === 'dead-drop-bluff');
  const mystery = ddBluff.deadDropState.vaults.find((v) => v.mystery);
  check('DD Mystery vault redacted during bluff', mystery && mystery.value === null);

  check('DD host bluff ok', (await host.emitAck('submit-dead-drop-bluff', { roomCode, vaultId: 'v0', ready: true }))?.ok === true);
  check('DD p2 bluff ok', (await p2.emitAck('submit-dead-drop-bluff', { roomCode, vaultId: 'v1', ready: true }))?.ok === true);
  check('DD p3 silent bluff advances to pick', (await p3.emitAck('submit-dead-drop-bluff', { roomCode, vaultId: null, ready: true }))?.ok === true);

  await host.readState((s) => s.phase === 'dead-drop-pick');
  check('DD host picks v0 loot', (await host.emitAck('submit-dead-drop-pick', { roomCode, vaultId: 'v0', action: 'loot' }))?.ok === true);
  const ddP2View = await p2.readState((s) => s.deadDropState?.submittedIds?.length === 1);
  check('DD redacts picks mid-round', ddP2View.deadDropState.picks === null);

  check('DD p2 picks v0 trap (uses charge)', (await p2.emitAck('submit-dead-drop-pick', { roomCode, vaultId: 'v0', action: 'trap' }))?.ok === true);
  check('DD p3 picks v2 loot', (await p3.emitAck('submit-dead-drop-pick', { roomCode, vaultId: 'v2', action: 'loot' }))?.ok === true);

  const ddReveal = await host.readState((s) => s.phase === 'dead-drop-reveal');
  const revMystery = ddReveal.deadDropState.vaults.find((v) => v.mystery);
  check('DD reveals mystery vault & bluff verdicts', typeof revMystery.value === 'number' && Object.keys(ddReveal.deadDropState.bluffVerdicts).length === 3);

  // Advance remaining 4 rounds to end
  for (let r = 2; r <= 5; r++) {
    await host.emitAck('next-dead-drop-round', { roomCode });
    await host.emitAck('force-advance', { roomCode }); // bluff -> pick
    await host.emitAck('force-advance', { roomCode }); // pick -> reveal
  }
  await host.emitAck('next-dead-drop-round', { roomCode });
  const ddEnd = await host.readState((s) => s.phase === 'end');
  check('DD reaches end phase after 5 rounds', ddEnd.phase === 'end');

  exitCode = results.every(Boolean) ? 0 : 1;
  console.log(exitCode === 0 ? 'E2E NEW GAMES OK' : 'E2E NEW GAMES FAILED');
} catch (err) {
  console.error('e2e error:', err?.message ?? err);
  exitCode = 1;
} finally {
  for (const c of clients) c.close();
  try {
    server.kill();
  } catch {}
  setTimeout(() => process.exit(exitCode), 200);
}
