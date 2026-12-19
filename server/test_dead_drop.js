// test_dead_drop.js — vault generation, Nash support, trap/jam/bomb rules, bluff phase, lifecycle.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  generateVaults,
  filterDeadDropStateForPlayer,
  DEAD_DROP_ROUNDS,
  DEAD_DROP_EXTREME_TRAPS_3P,
} from './deadDrop.js';
import {
  rooms,
  createRoom,
  joinRoom,
  selectGame,
  updateDeadDropOptions,
  startGame,
  submitDeadDropBluff,
  expireDeadDropBluff,
  submitDeadDropPick,
  expireDeadDropPick,
  nextDeadDropRound,
  forceAdvance,
  resetToLobby,
  playerDisconnected,
  rejoinRoom,
} from './gameManager.js';

function makeRoom(extreme = false, count = 2) {
  const room = createRoom('dd-1', 'Host');
  for (let i = 2; i <= count; i++) {
    joinRoom(room.code, `dd-${i}`, `P${i}`);
  }
  selectGame(room.code, 'dead-drop');
  updateDeadDropOptions(room.code, { extremeMode: extreme });
  return room;
}

test('vault generation scales with player count and always has 1 mystery vault', () => {
  for (const [n, expectedCount] of [[2, 3], [3, 4], [4, 4], [5, 5], [6, 5], [8, 6], [10, 7]]) {
    const vaults = generateVaults(n, false);
    assert.equal(vaults.length, expectedCount);
    assert.equal(vaults.filter((v) => v.mystery).length, 1);
  }
});

test('2-player standard: uncontested, alarm clash, trap catch, and trap jam', () => {
  // Uncontested + Alarm clash
  const r1 = makeRoom(false, 2);
  try {
    startGame(r1.code);
    const v5 = r1.deadDropState.vaults.find((v) => !v.mystery && v.value === 5);
    const v3 = r1.deadDropState.vaults.find((v) => !v.mystery && v.value === 3);

    // Mystery vault redacted before reveal
    const view = filterDeadDropStateForPlayer(r1.deadDropState, r1.phase, 'dd-1');
    assert.equal(view.vaults.find((v) => v.mystery).value, null);

    submitDeadDropPick(r1.code, 'dd-1', v5.id, 'loot');
    // P2 cannot see P1's pick
    const p2View = filterDeadDropStateForPlayer(r1.deadDropState, r1.phase, 'dd-2');
    assert.equal(p2View.picks, null);
    assert.deepEqual(p2View.submittedIds, ['dd-1']);

    submitDeadDropPick(r1.code, 'dd-2', v3.id, 'loot');
    assert.equal(r1.phase, 'dead-drop-reveal');
    assert.equal(r1.deadDropState.points['dd-1'], 5);
    assert.equal(r1.deadDropState.points['dd-2'], 3);

    // Round 2: clash on same vault => 0 pts each
    nextDeadDropRound(r1.code);
    const v = r1.deadDropState.vaults.find((x) => !x.mystery && x.value === 5);
    submitDeadDropPick(r1.code, 'dd-1', v.id, 'loot');
    submitDeadDropPick(r1.code, 'dd-2', v.id, 'loot');
    assert.equal(r1.deadDropState.points['dd-1'], 0);
    assert.equal(r1.deadDropState.points['dd-2'], 0);

    // Round 3: trap catches greedy looter
    nextDeadDropRound(r1.code);
    const vTrap = r1.deadDropState.vaults.find((x) => !x.mystery && x.value === 5);
    submitDeadDropPick(r1.code, 'dd-1', vTrap.id, 'trap');
    submitDeadDropPick(r1.code, 'dd-2', vTrap.id, 'loot');
    assert.equal(r1.deadDropState.points['dd-1'], 4); // min(5, ceil(5/2) + 1) = 4
    assert.equal(r1.deadDropState.points['dd-2'], -1);

    // Round 4: two traps jam each other
    nextDeadDropRound(r1.code);
    const vJam = r1.deadDropState.vaults.find((x) => !x.mystery && x.value === 5);
    submitDeadDropPick(r1.code, 'dd-1', vJam.id, 'trap');
    submitDeadDropPick(r1.code, 'dd-2', vJam.id, 'trap');
    assert.equal(r1.deadDropState.outcomes.find((o) => o.vaultId === vJam.id).status, 'jammed');
    assert.equal(r1.deadDropState.points['dd-1'], 0);
    assert.equal(r1.deadDropState.points['dd-2'], 0);
  } finally {
    rooms.delete(r1.code);
  }
});

test('3-player standard disables traps; 3-player extreme grants 2 traps + bluff verdicts + decoy bomb', () => {
  const std = makeRoom(false, 3);
  try {
    startGame(std.code);
    const badTrap = submitDeadDropPick(std.code, 'dd-1', 'v0', 'trap');
    assert.ok(badTrap.error, 'traps disabled in 3+ standard');
  } finally {
    rooms.delete(std.code);
  }

  const ext = makeRoom(true, 3);
  try {
    startGame(ext.code);
    assert.equal(ext.phase, 'dead-drop-bluff');
    assert.equal(ext.deadDropState.trapsRemaining['dd-1'], DEAD_DROP_EXTREME_TRAPS_3P);

    submitDeadDropBluff(ext.code, 'dd-1', 'v0', true);
    submitDeadDropBluff(ext.code, 'dd-2', 'v1', true);
    const b3 = submitDeadDropBluff(ext.code, 'dd-3', null, true);
    assert.equal(b3.allReady, true);
    assert.equal(ext.phase, 'dead-drop-pick');

    // Force mystery vault to be a Decoy Bomb (-2)
    const mystery = ext.deadDropState.vaults.find((v) => v.mystery);
    mystery.value = -2;
    mystery.isBomb = true;

    submitDeadDropPick(ext.code, 'dd-1', 'v0', 'loot');     // truth!
    submitDeadDropPick(ext.code, 'dd-2', 'v0', 'trap');     // lie + uses 1 trap!
    submitDeadDropPick(ext.code, 'dd-3', mystery.id, 'loot'); // silent + hits -2 bomb!

    assert.equal(ext.phase, 'dead-drop-reveal');
    assert.equal(ext.deadDropState.bluffVerdicts['dd-1'], 'truth');
    assert.equal(ext.deadDropState.bluffVerdicts['dd-2'], 'lie');
    assert.equal(ext.deadDropState.bluffVerdicts['dd-3'], 'silent');
    assert.equal(ext.deadDropState.points['dd-3'], -2);
    assert.equal(ext.deadDropState.trapsRemaining['dd-2'], DEAD_DROP_EXTREME_TRAPS_3P - 1);
  } finally {
    rooms.delete(ext.code);
  }
});

test('full 5-round lifecycle, rejoin remapping, forceAdvance, and resetToLobby', () => {
  const room = makeRoom(true, 2);
  try {
    startGame(room.code);
    for (let r = 1; r <= DEAD_DROP_ROUNDS; r++) {
      assert.equal(room.round, r);
      assert.equal(room.phase, 'dead-drop-bluff');
      if (r === 2) {
        playerDisconnected('dd-2');
        const rej = rejoinRoom(room.code, 'dd-2-new', 'P2');
        assert.equal(rej.reclaimed, true);
        expireDeadDropBluff(room.code);
        submitDeadDropPick(room.code, 'dd-1', 'v0', 'loot');
        submitDeadDropPick(room.code, 'dd-2-new', 'v1', 'loot');
      } else if (r === 3) {
        forceAdvance(room.code, 'dd-1');
        assert.equal(room.phase, 'dead-drop-pick');
        forceAdvance(room.code, 'dd-1');
      } else {
        expireDeadDropBluff(room.code);
        expireDeadDropPick(room.code);
      }
      assert.equal(room.phase, 'dead-drop-reveal');
      nextDeadDropRound(room.code);
    }
    assert.equal(room.phase, 'end');
    resetToLobby(room);
    assert.equal(room.phase, 'lobby');
    assert.equal(room.deadDropState, null);
  } finally {
    rooms.delete(room.code);
  }
});
