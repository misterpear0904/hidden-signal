// test_critical_mass.js — grid scaling, volatile symmetry, chains, simultaneous drops, redaction.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  gridSizeForPlayers,
  baseCriticalMass,
  cellCriticalMass,
  generateVolatileCells,
  filterCriticalMassStateForPlayer,
  CRITICAL_MAX_ROUNDS,
} from './criticalMass.js';
import {
  rooms,
  createRoom,
  joinRoom,
  selectGame,
  updateCriticalMassOptions,
  startGame,
  submitCriticalMassMove,
  expireCriticalMassTurn,
  finishCriticalMass,
  forceAdvance,
  resetToLobby,
  playerDisconnected,
  rejoinRoom,
} from './gameManager.js';

function makeRoom(extreme = false, count = 2) {
  const room = createRoom('cm-1', 'Host');
  for (let i = 2; i <= count; i++) {
    joinRoom(room.code, `cm-${i}`, `P${i}`);
  }
  selectGame(room.code, 'critical-mass');
  updateCriticalMassOptions(room.code, { extremeMode: extreme });
  return room;
}

test('grid scales with player count and volatile tiles are symmetric with crit >= 2', () => {
  assert.deepEqual(gridSizeForPlayers(2), { rows: 6, cols: 6 });
  assert.deepEqual(gridSizeForPlayers(4), { rows: 7, cols: 7 });
  assert.deepEqual(gridSizeForPlayers(6), { rows: 8, cols: 8 });
  assert.deepEqual(gridSizeForPlayers(8), { rows: 9, cols: 9 });

  for (const dim of [6, 7, 8, 9]) {
    const vols = generateVolatileCells(dim, dim);
    const set = new Set(vols.map(([r, c]) => `${r},${c}`));
    for (const [r, c] of vols) {
      const mr = dim - 1 - r;
      const mc = dim - 1 - c;
      assert.ok(set.has(`${mr},${mc}`), `volatile (${r},${c}) must have 180° mirror`);
      assert.ok(baseCriticalMass(r, c, dim, dim) >= 3, 'corners cannot be volatile');
      const fakeState = { rows: dim, cols: dim, volatileCells: vols };
      assert.ok(cellCriticalMass(fakeState, r, c) >= 2, 'effective crit always >= 2');
    }
  }
});

test('standard turn order, illegal move checks, and chain reaction victory', () => {
  const room = makeRoom(false, 2);
  try {
    startGame(room.code);
    const st = room.criticalMassState;
    const pA = st.turnOrder[0];
    const pB = st.turnOrder[1];

    const wrong = submitCriticalMassMove(room.code, pB, 0, 0);
    assert.ok(wrong.error, 'out-of-turn move rejected');

    assert.equal(submitCriticalMassMove(room.code, pA, 0, 0).resolved, true);
    const steal = submitCriticalMassMove(room.code, pB, 0, 0);
    assert.ok(steal.error, 'cannot place on opponent cell');

    // Place pB at (0, 1) — now pA bursting (0, 0) captures pB's only orb and wins immediately!
    assert.equal(submitCriticalMassMove(room.code, pB, 0, 1).resolved, true);
    const winMove = submitCriticalMassMove(room.code, pA, 0, 0);
    assert.equal(winMove.finished, true);
    assert.equal(room.phase, 'critical-mass-reveal');
    assert.deepEqual(st.winnerIds, [pA]);
    assert.equal(st.winReason, 'last_standing');
    assert.equal(st.points[pA], 5);

    finishCriticalMass(room.code);
    assert.equal(room.phase, 'end');
  } finally {
    rooms.delete(room.code);
  }
});

test('extreme simultaneous drops: collision annihilates and redacts pending moves', () => {
  const room = makeRoom(true, 2);
  try {
    startGame(room.code);
    const st = room.criticalMassState;
    assert.equal(st.extremeMode, true);
    assert.equal(st.volatileCells.length, 6);

    const m1 = submitCriticalMassMove(room.code, 'cm-1', 2, 2);
    assert.equal(m1.resolved, false);

    // P2 must NOT see P1's pending move coordinate
    const viewForP2 = filterCriticalMassStateForPlayer(st, room.phase, 'cm-2');
    assert.equal(viewForP2.myMove, null);
    assert.deepEqual(viewForP2.submittedIds, ['cm-1']);
    assert.equal('pendingMoves' in viewForP2, false);

    // Collide on same empty cell (2,2)
    const m2 = submitCriticalMassMove(room.code, 'cm-2', 2, 2);
    assert.equal(m2.resolved, true);
    assert.equal(m2.finished, false, 'turn-1 clash must NOT eliminate players');
    assert.equal(st.grid[2][2].count, 0);
    assert.equal(st.lastClashes.length, 1);
    assert.equal(st.eliminatedOrder.length, 0);
  } finally {
    rooms.delete(room.code);
  }
});

test('simultaneous explosion wave tie-cancellation leaves contested tile neutral', () => {
  const room = makeRoom(true, 2);
  try {
    startGame(room.code);
    const st = room.criticalMassState;
    st.volatileCells = [];
    // Set two corners (0,0)=p1 and (0,2)=p2 armed to burst into (0,1)
    st.grid[0][0] = { owner: 'cm-1', count: 1 };
    st.grid[0][2] = { owner: 'cm-2', count: 2 };
    st.grid[0][1] = { owner: null, count: 0 };
    st.hasPlaced = { 'cm-1': true, 'cm-2': true };

    submitCriticalMassMove(room.code, 'cm-1', 0, 0); // now (0,0)=2 (will burst into (0,1))
    submitCriticalMassMove(room.code, 'cm-2', 0, 2); // now (0,2)=3 (will burst into (0,1))

    // Both sent +1 orb to (0,1) on wave 1 -> exact tie cancels to 0!
    assert.equal(st.grid[0][1].count, 0);
    assert.equal(st.grid[0][1].owner, null);
  } finally {
    rooms.delete(room.code);
  }
});

test('timeout auto-moves, rejoin remapping, forceAdvance, and max-rounds finish', () => {
  const room = makeRoom(false, 3);
  try {
    startGame(room.code);
    playerDisconnected('cm-2');
    const rej = rejoinRoom(room.code, 'cm-2-new', 'P2');
    assert.equal(rej.reclaimed, true);
    assert.ok(room.criticalMassState.turnOrder.includes('cm-2-new'));

    for (let i = 0; i < CRITICAL_MAX_ROUNDS * 4 && room.phase === 'critical-mass-play'; i++) {
      expireCriticalMassTurn(room.code);
    }
    assert.equal(room.phase, 'critical-mass-reveal');
    assert.ok(room.criticalMassState.winnerIds.length >= 1);

    forceAdvance(room.code, 'cm-1');
    assert.equal(room.phase, 'end');
    resetToLobby(room);
    assert.equal(room.phase, 'lobby');
    assert.equal(room.criticalMassState, null);
  } finally {
    rooms.delete(room.code);
  }
});
