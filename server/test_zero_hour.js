// test_zero_hour.js — rules, scoring, Extreme warped tempo, redaction, lifecycle.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  displayTimeAt,
  realTimeForTarget,
  filterZeroHourStateForPlayer,
  ZERO_HOUR_ROUNDS,
} from './zeroHour.js';
import {
  rooms,
  createRoom,
  joinRoom,
  selectGame,
  updateZeroHourOptions,
  startGame,
  submitZeroHourLock,
  sendZeroHourPulse,
  expireZeroHourRound,
  nextZeroHourRound,
  forceAdvance,
  resetToLobby,
  playerDisconnected,
  rejoinRoom,
} from './gameManager.js';

function makeRoom(extreme = false, count = 2) {
  const room = createRoom('zh-1', 'Host');
  for (let i = 2; i <= count; i++) {
    joinRoom(room.code, `zh-${i}`, `P${i}`);
  }
  selectGame(room.code, 'zero-hour');
  updateZeroHourOptions(room.code, { extremeMode: extreme });
  return room;
}

test('tempo math: displayTimeAt and realTimeForTarget invert accurately', () => {
  for (const [v0, accel, target] of [
    [1, 0, 7500],
    [1.3, 0, 9500],
    [0.72, 0, 6000],
    [0.75, 0.1, 8000],
    [0.75, 0.12, 10000],
  ]) {
    const rt = realTimeForTarget(target, v0, accel);
    const back = displayTimeAt(rt, v0, accel);
    assert.ok(Math.abs(back - target) < 0.01, `expected ~${target}, got ${back}`);
  }
  // Strictly monotonic check
  let prev = -1;
  for (let t = 0; t <= 12000; t += 250) {
    const d = displayTimeAt(t, 0.75, 0.12);
    assert.ok(d > prev);
    prev = d;
  }
});

test('pre-blackout lock rejected, valid locks resolve with bullseye / close / bust / early-cap scoring', () => {
  const room = makeRoom(false, 4);
  try {
    startGame(room.code);
    const st = room.zeroHourState;
    const early = submitZeroHourLock(room.code, 'zh-1', st.startedAt + st.blackoutAtMs - 10);
    assert.ok(early.error, 'lock before blackout rejected');

    // Deterministic target for scoring assertions
    st.targetMs = 8000;
    st.v0 = 1;
    st.accel = 0;
    st.realTargetMs = 8000;

    submitZeroHourLock(room.code, 'zh-1', st.startedAt + 7950); // -50ms => Bullseye winner (+3)
    submitZeroHourLock(room.code, 'zh-2', st.startedAt + 7920); // -80ms => Non-winner bullseye (+2)
    submitZeroHourLock(room.code, 'zh-3', st.startedAt + 7600); // -400ms => Close (+1)
    const fin = submitZeroHourLock(room.code, 'zh-4', st.startedAt + 8020); // +20ms => Bust (-1)
    assert.equal(fin.resolved, true);
    assert.equal(room.phase, 'zero-hour-reveal');

    const byId = Object.fromEntries(st.results.map((r) => [r.playerId, r]));
    assert.equal(byId['zh-1'].points, 3);
    assert.equal(byId['zh-1'].bullseye, true);
    assert.equal(byId['zh-2'].points, 2);
    assert.equal(byId['zh-3'].points, 1);
    assert.equal(byId['zh-4'].points, -1);
    assert.equal(byId['zh-4'].busted, true);
  } finally {
    rooms.delete(room.code);
  }
});

test('anti-coward cap: early safe lock >1.5s short wins only +1 pt', () => {
  const room = makeRoom(false, 2);
  try {
    startGame(room.code);
    const st = room.zeroHourState;
    st.targetMs = 8000;
    st.v0 = 1;
    st.accel = 0;

    submitZeroHourLock(room.code, 'zh-1', st.startedAt + 5000); // -3.0s early
    submitZeroHourLock(room.code, 'zh-2', st.startedAt + 8500); // bust
    const r1 = st.results.find((r) => r.playerId === 'zh-1');
    assert.equal(r1.winner, true);
    assert.equal(r1.earlySafe, true);
    assert.equal(r1.points, 1);
  } finally {
    rooms.delete(room.code);
  }
});

test('tie sharing: identical under-target locks both earn winner bonus', () => {
  const room = makeRoom(false, 2);
  try {
    startGame(room.code);
    const st = room.zeroHourState;
    st.targetMs = 8000;
    st.v0 = 1;
    st.accel = 0;

    submitZeroHourLock(room.code, 'zh-1', st.startedAt + 7500);
    submitZeroHourLock(room.code, 'zh-2', st.startedAt + 7500);
    assert.equal(room.players[0].score, 2);
    assert.equal(room.players[1].score, 2);
  } finally {
    rooms.delete(room.code);
  }
});

test('extreme mode: fake pulse works once, stays redacted, and realLockCount is hidden mid-round', () => {
  const room = makeRoom(true, 2);
  try {
    startGame(room.code);
    const st = room.zeroHourState;
    assert.equal(st.extremeMode, true);
    assert.equal(st.blackoutAtMs, 2500);

    const p1 = sendZeroHourPulse(room.code, 'zh-1', st.startedAt + 3000);
    assert.ok(!p1.error, 'first fake pulse succeeds');
    const p2 = sendZeroHourPulse(room.code, 'zh-1', st.startedAt + 3200);
    assert.ok(p2.error, 'second fake pulse rejected');

    submitZeroHourLock(room.code, 'zh-2', st.startedAt + 3500);
    const viewForP1 = filterZeroHourStateForPlayer(st, room.phase, 'zh-1');
    assert.equal(viewForP1.realLockCount, null, 'realLockCount hidden in extreme play');
    assert.equal(viewForP1.pulses.length, 2, 'pulse array contains real + fake anonymously');
    assert.equal(viewForP1.myPulseUsed, true);
    assert.equal(viewForP1.myLocked, false);
    assert.equal(viewForP1.results, null);

    // Timeout P1 -> busted -1
    expireZeroHourRound(room.code);
    assert.equal(room.phase, 'zero-hour-reveal');
    const after = filterZeroHourStateForPlayer(st, room.phase, 'zh-1');
    assert.equal(after.realLockCount, 1);
    assert.equal(after.results.find((r) => r.playerId === 'zh-1').timedOut, true);
  } finally {
    rooms.delete(room.code);
  }
});

test('full 5-round lifecycle, rejoin remapping, forceAdvance, and resetToLobby', () => {
  const room = makeRoom(false, 2);
  try {
    startGame(room.code);
    for (let r = 1; r <= ZERO_HOUR_ROUNDS; r++) {
      assert.equal(room.round, r);
      assert.equal(room.phase, 'zero-hour-play');
      if (r === 2) {
        // Test disconnect + rejoin remapping
        playerDisconnected('zh-2');
        const rej = rejoinRoom(room.code, 'zh-2-new', 'P2');
        assert.equal(rej.reclaimed, true);
        submitZeroHourLock(room.code, 'zh-1', room.zeroHourState.startedAt + 3000);
        submitZeroHourLock(room.code, 'zh-2-new', room.zeroHourState.startedAt + 3000);
      } else if (r === 3) {
        forceAdvance(room.code, 'zh-1');
      } else {
        expireZeroHourRound(room.code);
      }
      assert.equal(room.phase, 'zero-hour-reveal');
      nextZeroHourRound(room.code);
    }
    assert.equal(room.phase, 'end');
    resetToLobby(room);
    assert.equal(room.phase, 'lobby');
    assert.equal(room.zeroHourState, null);
  } finally {
    rooms.delete(room.code);
  }
});
