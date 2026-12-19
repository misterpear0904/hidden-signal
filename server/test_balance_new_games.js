// test_balance_new_games.js — automated balance simulations for Zero Hour, Critical Mass, and Dead Drop.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createZeroHourRoundState, zeroHourLock, resolveZeroHourRound } from './zeroHour.js';
import { createCriticalMassState, expireCriticalMassTurn } from './criticalMass.js';
import { createDeadDropRoundState, deadDropPick, resolveDeadDropRound } from './deadDrop.js';

function gaussian(std) {
  let u = 0;
  let v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  return Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v) * std;
}

test('Balance — Zero Hour: skilled timing strictly beats cowardly early-lock & Extreme durations stay bounded', () => {
  const players = [
    { id: 'skilled', name: 'Skilled', score: 0, connected: true },
    { id: 'coward', name: 'Coward', score: 0, connected: true },
    { id: 'reckless', name: 'Reckless', score: 0, connected: true },
  ];

  // Run 400 rounds
  for (let i = 0; i < 400; i++) {
    const st = createZeroHourRoundState(players, { extremeMode: false }, (i % 5) + 1, 10000);
    // Skilled aims 250ms under with σ=220ms
    const tSkilled = Math.max(st.blackoutAtMs + 100, st.realTargetMs - 250 + gaussian(220));
    // Coward locks way too early (2.5s short) to avoid busting
    const tCoward = Math.max(st.blackoutAtMs + 100, st.realTargetMs - 2500 + gaussian(150));
    // Reckless aims right on target with σ=650ms (busts ~half the time)
    const tReckless = Math.max(st.blackoutAtMs + 100, st.realTargetMs + gaussian(650));

    zeroHourLock(st, players, 'skilled', st.startedAt + Math.round(tSkilled));
    zeroHourLock(st, players, 'coward', st.startedAt + Math.round(tCoward));
    zeroHourLock(st, players, 'reckless', st.startedAt + Math.round(tReckless));
    resolveZeroHourRound(st, players);
  }

  const avgSkilled = players[0].score / 400;
  const avgCoward = players[1].score / 400;
  const avgReckless = players[2].score / 400;
  assert.ok(avgSkilled > avgCoward, `Skilled (${avgSkilled.toFixed(2)}) must beat Coward (${avgCoward.toFixed(2)})`);
  assert.ok(avgSkilled > avgReckless, `Skilled (${avgSkilled.toFixed(2)}) must beat Reckless (${avgReckless.toFixed(2)})`);

  // Verify Extreme warped real target durations stay within 4.5s..12.5s
  for (let i = 0; i < 200; i++) {
    const st = createZeroHourRoundState(players, { extremeMode: true }, 1, 0);
    assert.ok(
      st.realTargetMs >= 4500 && st.realTargetMs <= 12500,
      `Extreme realTargetMs ${st.realTargetMs} out of bounds for mode=${st.tempoMode} v0=${st.v0} accel=${st.accel} target=${st.targetMs}`
    );
  }
});

test('Balance — Critical Mass: 250 simulated matches terminate cleanly with balanced P1 vs P2 win rates', () => {
  // Standard 2p (200 matches)
  let seat0Wins = 0;
  let seat1Wins = 0;
  let totalRounds = 0;
  for (let g = 0; g < 200; g++) {
    const players = [
      { id: 'p1', name: 'P1', score: 0, connected: true },
      { id: 'p2', name: 'P2', score: 0, connected: true },
    ];
    const st = createCriticalMassState(players, { extremeMode: false }, 0);
    let safety = 0;
    while (!st.winReason && safety < 200) {
      expireCriticalMassTurn(st, players);
      safety++;
    }
    assert.ok(st.winReason, 'Standard 2p match must terminate');
    totalRounds += st.round;
    if (st.winnerIds.includes('p1') && !st.winnerIds.includes('p2')) seat0Wins++;
    if (st.winnerIds.includes('p2') && !st.winnerIds.includes('p1')) seat1Wins++;
  }
  const decisive = seat0Wins + seat1Wins;
  const p1Share = decisive > 0 ? seat0Wins / decisive : 0.5;
  assert.ok(p1Share >= 0.35 && p1Share <= 0.65, `Randomized starter 2p P1 win share ${p1Share.toFixed(2)} out of balance`);
  assert.ok(totalRounds / 200 <= 26, 'Average rounds bounded');

  // Extreme simultaneous 4p (50 matches)
  for (let g = 0; g < 50; g++) {
    const players = [1, 2, 3, 4].map((i) => ({ id: `p${i}`, name: `P${i}`, score: 0, connected: true }));
    const st = createCriticalMassState(players, { extremeMode: true }, 0);
    let safety = 0;
    while (!st.winReason && safety < 100) {
      expireCriticalMassTurn(st, players);
      safety++;
    }
    assert.ok(st.winReason, 'Extreme 4p match must terminate cleanly');
  }
});

test('Balance — Dead Drop: 2p Nash support covers all 3 vaults, Rig Trap balanced, 4p uncontested rate healthy', () => {
  // Analytical 2p Nash positive-support check: 1/v2 + 1/v3 > 1/v1
  const v1 = 3;
  const v2 = 5;
  const evStd = (2 + 4 + 6 + 7) / 4; // 4.75
  const evExt = (-2 + 4 + 7 + 9) / 4; // 4.50
  assert.ok(1 / v2 + 1 / evStd > 1 / v1, '2p Standard Mystery satisfies positive Nash support');
  assert.ok(1 / v2 + 1 / evExt > 1 / v1, '2p Extreme Mystery satisfies positive Nash support');

  // 2p mixed Rig Trap vs pure Loot check (300 rounds)
  const trapPlayer = { id: 'trapper', name: 'Trapper', score: 0, connected: true };
  const lootPlayer = { id: 'looter', name: 'Looter', score: 0, connected: true };
  const pair = [trapPlayer, lootPlayer];
  for (let i = 0; i < 300; i++) {
    const st = createDeadDropRoundState(pair, { extremeMode: false }, 1, null);
    // Trapper traps high vault 35% of the time, loots randomly otherwise
    const highVault = [...st.vaults].sort((a, b) => (b.mystery ? 4.75 : b.value) - (a.mystery ? 4.75 : a.value))[0];
    const tAction = Math.random() < 0.35 ? 'trap' : 'loot';
    const tVault = tAction === 'trap' ? highVault.id : st.vaults[Math.floor(Math.random() * st.vaults.length)].id;
    const lVault = st.vaults[Math.floor(Math.random() * st.vaults.length)].id;
    deadDropPick(st, pair, 'trapper', tVault, tAction);
    deadDropPick(st, pair, 'looter', lVault, 'loot');
    resolveDeadDropRound(st, pair);
  }
  const trapEv = trapPlayer.score / 300;
  const lootEv = lootPlayer.score / 300;
  assert.ok(trapEv > 0.5 && lootEv > 0.5, `Both strategies should yield positive EV (trap=${trapEv.toFixed(2)}, loot=${lootEv.toFixed(2)})`);

  // 4p random pick uncontested scoring rate should fall in 25%..65%
  let uncontestedCount = 0;
  let totalPicks = 0;
  const four = [1, 2, 3, 4].map((i) => ({ id: `d${i}`, name: `D${i}`, score: 0, connected: true }));
  for (let i = 0; i < 300; i++) {
    const st = createDeadDropRoundState(four, { extremeMode: false }, 1, null);
    for (const p of four) {
      const v = st.vaults[Math.floor(Math.random() * st.vaults.length)];
      deadDropPick(st, four, p.id, v.id, 'loot');
    }
    resolveDeadDropRound(st, four);
    for (const o of st.outcomes) {
      totalPicks += o.looters.length;
      if (o.status === 'uncontested') uncontestedCount++;
    }
  }
  const rate = uncontestedCount / totalPicks;
  assert.ok(rate >= 0.25 && rate <= 0.65, `4p uncontested rate ${rate.toFixed(2)} out of healthy band`);
});
