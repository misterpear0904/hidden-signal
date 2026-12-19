// deadDrop.js — Simultaneous chicken / vault heist bluffing (2–12 players, 5 rounds)
// Standard: 2p includes unlimited Rig Trap; 3+ pure Loot chicken. One Mystery vault per round.
// Extreme: 10s Bluff Signal phase + Mystery decoy bomb (-2) + 2 Trap charges per match for 3+ players.

export const DEAD_DROP_ROUNDS = 5;
export const DEAD_DROP_BLUFF_SEC = 10;
export const DEAD_DROP_PICK_SEC = 20;
export const DEAD_DROP_EXTREME_TRAPS_3P = 2;

const VAULT_LABELS = ['Vault A', 'Vault B', 'Vault C', 'Vault D', 'Vault E', 'Vault F', 'Vault G'];
const VAULT_ICONS = ['🏦', '💎', '🔐', '💼', '⚡', '👑', '🗝️'];

const STANDARD_MYSTERY_SMALL = [2, 4, 6, 7];   // EV 4.75 (2p Nash: 1/5 + 1/4.75 = 0.41 > 1/3)
const STANDARD_MYSTERY_LARGE = [3, 5, 7, 8];   // EV 5.75
const EXTREME_MYSTERY_POOL = [-2, 4, 7, 9];    // EV 4.50 (2p Nash: 1/5 + 1/4.50 = 0.42 > 1/3)

function pickRandom(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function shuffleInPlace(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function generateVaults(playerCount, extremeMode = false) {
  let values;
  if (playerCount <= 2) {
    values = [3, 5, null];
  } else if (playerCount <= 4) {
    values = [2, 4, 6, null];
  } else if (playerCount <= 6) {
    values = [2, 3, 5, 7, null];
  } else if (playerCount <= 9) {
    values = [2, 3, 4, 5, 7, null];
  } else {
    values = [2, 3, 4, 5, 6, 8, null];
  }

  const mysteryPool = extremeMode
    ? EXTREME_MYSTERY_POOL
    : playerCount >= 5
      ? STANDARD_MYSTERY_LARGE
      : STANDARD_MYSTERY_SMALL;

  const entries = values.map((v) => {
    if (v === null) {
      const trueVal = pickRandom(mysteryPool);
      return { mystery: true, value: trueVal, isBomb: trueVal < 0 };
    }
    return { mystery: false, value: v, isBomb: false };
  });

  shuffleInPlace(entries);
  const icons = shuffleInPlace([...VAULT_ICONS]);

  return entries.map((e, i) => ({
    id: `v${i}`,
    label: VAULT_LABELS[i] || `Vault ${i + 1}`,
    icon: e.mystery ? '❓' : icons[i % icons.length],
    mystery: e.mystery,
    value: e.value,
    isBomb: e.isBomb,
  }));
}

export function createDeadDropRoundState(players, options = {}, round = 1, previousTrapsRemaining = null) {
  const extremeMode = options?.extremeMode === true;
  const playerCount = players.length;
  const vaults = generateVaults(playerCount, extremeMode);

  // trapsRemaining: null = unlimited (2p), number = remaining charges (3+ Extreme), 0 = disabled (3+ Standard)
  const trapsRemaining = {};
  for (const p of players) {
    if (playerCount === 2) {
      trapsRemaining[p.id] = null;
    } else if (extremeMode) {
      if (previousTrapsRemaining && typeof previousTrapsRemaining[p.id] === 'number') {
        trapsRemaining[p.id] = previousTrapsRemaining[p.id];
      } else {
        trapsRemaining[p.id] = DEAD_DROP_EXTREME_TRAPS_3P;
      }
    } else {
      trapsRemaining[p.id] = 0;
    }
  }

  return {
    round,
    extremeMode,
    playerCount,
    vaults,
    trapsRemaining,
    bluffs: {},        // playerId -> { vaultId: string | null, ready: boolean }
    picks: {},         // playerId -> { vaultId: string, action: 'loot' | 'trap' }
    outcomes: null,    // Array<DeadDropVaultOutcome> on reveal
    points: {},        // playerId -> round delta
    bluffVerdicts: {}, // playerId -> 'truth' | 'lie' | 'silent'
    resolved: false,
  };
}

export function canPlayerUseTrap(state, playerId) {
  if (!state) return false;
  if (state.playerCount === 2) return true;
  if (!state.extremeMode) return false;
  return (state.trapsRemaining[playerId] ?? 0) > 0;
}

export function deadDropBluff(state, players, playerId, vaultId, ready = true) {
  if (!state || !state.extremeMode) return { error: 'Bluff phase is Extreme Mode only' };
  const player = players.find((p) => p.id === playerId);
  if (!player) return { error: 'Not in this room' };
  if (vaultId !== null && vaultId !== undefined && !state.vaults.some((v) => v.id === vaultId)) {
    return { error: 'Invalid vault' };
  }

  state.bluffs[playerId] = {
    vaultId: vaultId ?? null,
    ready: Boolean(ready),
  };

  const connected = players.filter((p) => p.connected);
  const allReady = connected.length > 0 && connected.every((p) => state.bluffs[p.id]?.ready);
  return { ok: true, allReady };
}

export function deadDropPick(state, players, playerId, vaultId, action = 'loot') {
  if (!state || state.resolved) return { error: 'Round already resolved' };
  const player = players.find((p) => p.id === playerId);
  if (!player) return { error: 'Not in this room' };
  if (state.picks[playerId]) return { error: 'Choice already locked in' };
  if (!state.vaults.some((v) => v.id === vaultId)) return { error: 'Invalid vault' };
  if (action !== 'loot' && action !== 'trap') return { error: 'Invalid action' };
  if (action === 'trap' && !canPlayerUseTrap(state, playerId)) {
    return { error: 'No Rig Trap charges available' };
  }

  state.picks[playerId] = { vaultId, action };

  const connected = players.filter((p) => p.connected);
  const allPicked = connected.length > 0 && connected.every((p) => Boolean(state.picks[p.id]));
  if (allPicked) {
    resolveDeadDropRound(state, players);
  }
  return { ok: true, resolved: allPicked };
}

export function resolveDeadDropRound(state, players) {
  if (!state || state.resolved) return state;

  const points = {};
  for (const p of players) points[p.id] = 0;

  // Consume finite trap charges for players who placed a trap
  for (const p of players) {
    const pick = state.picks[p.id];
    if (pick?.action === 'trap' && typeof state.trapsRemaining[p.id] === 'number') {
      state.trapsRemaining[p.id] = Math.max(0, state.trapsRemaining[p.id] - 1);
    }
  }

  const outcomes = state.vaults.map((v) => {
    const looters = [];
    const trappers = [];
    for (const p of players) {
      const pick = state.picks[p.id];
      if (!pick || pick.vaultId !== v.id) continue;
      if (pick.action === 'trap') trappers.push(p.id);
      else looters.push(p.id);
    }

    let status = 'empty';
    const awards = {};

    if (trappers.length === 1 && looters.length >= 1) {
      status = 'trapped';
      const trapReward = Math.min(5, Math.ceil(Math.max(2, v.value) / 2) + looters.length);
      const tid = trappers[0];
      awards[tid] = trapReward;
      points[tid] += trapReward;
      for (const lid of looters) {
        awards[lid] = -1;
        points[lid] -= 1;
      }
    } else if (trappers.length >= 2) {
      status = 'jammed';
      for (const tid of trappers) awards[tid] = 0;
      if (looters.length === 1) {
        const lid = looters[0];
        awards[lid] = v.value;
        points[lid] += v.value;
      } else {
        for (const lid of looters) awards[lid] = 0;
      }
    } else if (trappers.length === 1 && looters.length === 0) {
      status = 'trap-missed';
      awards[trappers[0]] = 0;
    } else {
      // No trappers
      if (looters.length === 0) {
        status = 'empty';
      } else if (looters.length === 1) {
        status = 'uncontested';
        const lid = looters[0];
        awards[lid] = v.value;
        points[lid] += v.value;
      } else {
        status = 'clash';
        for (const lid of looters) awards[lid] = 0;
      }
    }

    return {
      vaultId: v.id,
      status,
      looters,
      trappers,
      awards,
    };
  });

  // Compute Extreme Mode bluff verdicts
  const bluffVerdicts = {};
  if (state.extremeMode) {
    for (const p of players) {
      const bluff = state.bluffs[p.id];
      const pick = state.picks[p.id];
      if (!bluff || !bluff.vaultId) {
        bluffVerdicts[p.id] = 'silent';
      } else if (pick && pick.action === 'loot' && bluff.vaultId === pick.vaultId) {
        bluffVerdicts[p.id] = 'truth';
      } else {
        bluffVerdicts[p.id] = 'lie';
      }
    }
  }

  for (const p of players) {
    p.score += points[p.id] || 0;
  }

  state.outcomes = outcomes;
  state.points = points;
  state.bluffVerdicts = bluffVerdicts;
  state.resolved = true;
  return state;
}

export function filterDeadDropStateForPlayer(state, phase, forPlayerId) {
  if (!state) return null;
  const isReveal = phase === 'dead-drop-reveal' || phase === 'end' || state.resolved;
  const bluffs = {};
  for (const [pid, b] of Object.entries(state.bluffs || {})) {
    bluffs[pid] = { vaultId: b.vaultId, ready: Boolean(b.ready) };
  }

  return {
    round: state.round,
    extremeMode: state.extremeMode,
    playerCount: state.playerCount,
    vaults: state.vaults.map((v) => ({
      id: v.id,
      label: v.label,
      icon: v.icon,
      mystery: v.mystery,
      value: v.mystery && !isReveal ? null : v.value,
      isBomb: v.mystery && !isReveal ? false : v.isBomb,
    })),
    bluffs,
    submittedIds: !isReveal ? Object.keys(state.picks) : [],
    myPick: !isReveal && forPlayerId ? (state.picks[forPlayerId] || null) : null,
    picks: isReveal ? { ...state.picks } : null,
    trapsRemaining: { ...state.trapsRemaining },
    canTrap: forPlayerId ? canPlayerUseTrap(state, forPlayerId) : false,
    outcomes: isReveal ? state.outcomes : null,
    points: isReveal ? { ...state.points } : {},
    bluffVerdicts: isReveal ? { ...state.bluffVerdicts } : {},
  };
}
