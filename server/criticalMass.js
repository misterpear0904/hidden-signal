// criticalMass.js — Explosive chain-reaction grid strategy (2–8 players)
// Standard: turn-based orb drops on 6×6..9×9 board; corners=2, edges=3, center=4.
// Extreme: simultaneous drops (collisions annihilate) + symmetric Volatile Tiles (-1 crit).

export const CRITICAL_TURN_SEC = 20;
export const CRITICAL_MAX_ROUNDS = 25;
export const CRITICAL_MAX_WAVES = 250;
export const CRITICAL_MAX_STORED_WAVES = 16;

const DIRS = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
];

function shuffleInPlace(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function gridSizeForPlayers(playerCount) {
  if (playerCount <= 2) return { rows: 6, cols: 6 };
  if (playerCount <= 4) return { rows: 7, cols: 7 };
  if (playerCount <= 6) return { rows: 8, cols: 8 };
  return { rows: 9, cols: 9 };
}

export function baseCriticalMass(r, c, rows, cols) {
  let neighbors = 0;
  if (r > 0) neighbors++;
  if (r < rows - 1) neighbors++;
  if (c > 0) neighbors++;
  if (c < cols - 1) neighbors++;
  return neighbors;
}

function isCorner(r, c, rows, cols) {
  return (r === 0 || r === rows - 1) && (c === 0 || c === cols - 1);
}

export function generateVolatileCells(rows, cols) {
  const targetCount = rows <= 7 ? 6 : rows === 8 ? 8 : 10;
  const pairCandidates = [];
  const seen = new Set();

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (isCorner(r, c, rows, cols)) continue;
      const mr = rows - 1 - r;
      const mc = cols - 1 - c;
      if (r === mr && c === mc) continue; // skip center so all volatile cells come in 180° pairs
      const key = `${r},${c}`;
      const mirrorKey = `${mr},${mc}`;
      if (seen.has(key) || seen.has(mirrorKey)) continue;
      seen.add(key);
      seen.add(mirrorKey);
      pairCandidates.push([
        [r, c],
        [mr, mc],
      ]);
    }
  }

  shuffleInPlace(pairCandidates);
  const chosen = [];
  for (const pair of pairCandidates) {
    if (chosen.length >= targetCount) break;
    chosen.push(pair[0], pair[1]);
  }
  return chosen;
}

export function isVolatileCell(state, r, c) {
  return state.volatileCells.some(([vr, vc]) => vr === r && vc === c);
}

export function cellCriticalMass(state, r, c) {
  const base = baseCriticalMass(r, c, state.rows, state.cols);
  const volatile = isVolatileCell(state, r, c) ? 1 : 0;
  return Math.max(2, base - volatile);
}

export function countPlayerOrbsAndCells(state) {
  const orbs = {};
  const cells = {};
  for (const pid of state.turnOrder) {
    orbs[pid] = 0;
    cells[pid] = 0;
  }
  for (let r = 0; r < state.rows; r++) {
    for (let c = 0; c < state.cols; c++) {
      const cell = state.grid[r][c];
      if (cell.owner && cell.count > 0) {
        orbs[cell.owner] = (orbs[cell.owner] || 0) + cell.count;
        cells[cell.owner] = (cells[cell.owner] || 0) + 1;
      }
    }
  }
  return { orbs, cells };
}

function getAliveIds(state) {
  const elim = new Set(state.eliminatedOrder);
  return state.turnOrder.filter((id) => !elim.has(id));
}

function allAliveHavePlaced(state) {
  return getAliveIds(state).every((id) => Boolean(state.hasPlaced[id]));
}

function updateEliminations(state) {
  const { orbs } = countPlayerOrbsAndCells(state);
  const elim = new Set(state.eliminatedOrder);
  const newlyEliminated = [];
  for (const pid of state.turnOrder) {
    if (elim.has(pid)) continue;
    if (state.hasPlaced[pid] && (orbs[pid] || 0) === 0) {
      newlyEliminated.push(pid);
    }
  }
  for (const pid of newlyEliminated) {
    state.eliminatedOrder.push(pid);
  }
  return orbs;
}

function hasSingleSurvivor(state, orbs) {
  if (!allAliveHavePlaced(state)) return false;
  const aliveWithOrbs = getAliveIds(state).filter((id) => (orbs[id] || 0) > 0);
  // Stop immediately when only 1 player holds any orbs (or 0 if mutual annihilation)
  return aliveWithOrbs.length <= 1;
}

/**
 * Wave-based simultaneous explosion resolution.
 * Ensures fair tie cancellation when multiple players explode into the same cell in one wave,
 * stops immediately mid-chain if only one player retains orbs, and bounds total waves.
 */
function runExplosionWaves(state) {
  const storedWaves = [];
  let waveCount = 0;

  while (waveCount < CRITICAL_MAX_WAVES) {
    const exploding = [];
    for (let r = 0; r < state.rows; r++) {
      for (let c = 0; c < state.cols; c++) {
        const cell = state.grid[r][c];
        if (cell.owner && cell.count >= cellCriticalMass(state, r, c)) {
          exploding.push({ r, c, owner: cell.owner, crit: cellCriticalMass(state, r, c) });
        }
      }
    }
    if (exploding.length === 0) break;

    waveCount++;
    if (storedWaves.length < CRITICAL_MAX_STORED_WAVES) {
      storedWaves.push(exploding.map(({ r, c, owner }) => ({ row: r, col: c, owner })));
    }

    // Incoming orbs aggregated per neighbor cell: key -> Map<owner, count>
    const incoming = new Map();

    for (const { r, c, owner, crit } of exploding) {
      const cell = state.grid[r][c];
      cell.count -= crit;
      if (cell.count <= 0) {
        cell.count = 0;
        cell.owner = null;
      }
      for (const [dr, dc] of DIRS) {
        const nr = r + dr;
        const nc = c + dc;
        if (nr < 0 || nr >= state.rows || nc < 0 || nc >= state.cols) continue;
        const key = `${nr},${nc}`;
        let map = incoming.get(key);
        if (!map) {
          map = new Map();
          incoming.set(key, map);
        }
        map.set(owner, (map.get(owner) || 0) + 1);
      }
    }

    for (const [key, map] of incoming.entries()) {
      const [nr, nc] = key.split(',').map(Number);
      const target = state.grid[nr][nc];
      if (map.size === 1) {
        const [[owner, qty]] = map.entries();
        target.count += qty;
        target.owner = owner;
      } else {
        // Multiple players exploded into the same tile on the same wave
        let maxOwner = null;
        let maxQty = 0;
        let secondQty = 0;
        for (const [owner, qty] of map.entries()) {
          if (qty > maxQty) {
            secondQty = maxQty;
            maxQty = qty;
            maxOwner = owner;
          } else if (qty > secondQty) {
            secondQty = qty;
          }
        }
        const net = maxQty - secondQty;
        if (net > 0 && maxOwner) {
          target.count += net;
          target.owner = maxOwner;
        }
        // Tied max waves cancel cleanly (+0 net, cell unchanged)
      }
    }

    // Check victory condition inside the loop after every wave!
    if (allAliveHavePlaced(state)) {
      const { orbs } = countPlayerOrbsAndCells(state);
      const ownersWithOrbs = Object.entries(orbs).filter(([, v]) => v > 0);
      if (ownersWithOrbs.length <= 1) {
        break;
      }
    }
  }

  state.lastChainSteps = storedWaves;
  if (waveCount > state.biggestChain) {
    state.biggestChain = waveCount;
  }
  return waveCount;
}

export function createCriticalMassState(players, options = {}, now = Date.now()) {
  const extremeMode = options?.extremeMode === true;
  const { rows, cols } = gridSizeForPlayers(players.length);
  const volatileCells = extremeMode ? generateVolatileCells(rows, cols) : [];
  const grid = Array.from({ length: rows }, () =>
    Array.from({ length: cols }, () => ({ owner: null, count: 0 }))
  );
  const turnOrder = shuffleInPlace(players.map((p) => p.id));

  return {
    rows,
    cols,
    extremeMode,
    volatileCells,
    grid,
    turnOrder,
    currentTurnIndex: 0,
    turnsInRound: 0,
    round: 1,
    maxRounds: CRITICAL_MAX_ROUNDS,
    hasPlaced: {},
    eliminatedOrder: [],
    pendingMoves: {},
    lastClashes: [],
    lastChainSteps: [],
    lastMoveInfo: null,
    biggestChain: 0,
    winnerIds: null,
    winReason: null,
    points: {},
    startedAt: now,
  };
}

export function finalizeCriticalMass(state, players, reason = 'max_rounds') {
  if (state.winReason) return state;

  const { orbs, cells } = countPlayerOrbsAndCells(state);
  const elimSet = new Set(state.eliminatedOrder);
  const alive = state.turnOrder.filter((id) => !elimSet.has(id));

  alive.sort((a, b) => {
    const od = (orbs[b] || 0) - (orbs[a] || 0);
    if (od !== 0) return od;
    return (cells[b] || 0) - (cells[a] || 0);
  });

  const ordered = [...alive, ...[...state.eliminatedOrder].reverse()];
  const points = {};
  for (const id of state.turnOrder) points[id] = 0;

  if (alive.length > 0) {
    const topOrbs = orbs[alive[0]] || 0;
    const topCells = cells[alive[0]] || 0;
    const winners = alive.filter((id) => (orbs[id] || 0) === topOrbs && (cells[id] || 0) === topCells);
    state.winnerIds = winners;
    for (const wid of winners) points[wid] = 5;

    if (players.length >= 3) {
      const rest = ordered.filter((id) => !winners.includes(id));
      if (rest[0]) points[rest[0]] = 3;
      if (rest[1]) points[rest[1]] = 1;
    }
  } else {
    // Mutual annihilation draw (rare Extreme edge case)
    state.winnerIds = [...state.turnOrder];
    for (const id of state.turnOrder) points[id] = 2;
  }

  for (const p of players) {
    p.score += points[p.id] || 0;
  }

  state.points = points;
  state.winReason = reason;
  state.pendingMoves = {};
  return state;
}

function advanceStandardTurn(state, players) {
  const alive = getAliveIds(state);
  if (alive.length <= 1) {
    return finalizeCriticalMass(state, players, 'last_standing');
  }
  state.turnsInRound++;
  if (state.turnsInRound >= alive.length) {
    state.turnsInRound = 0;
    state.round++;
    if (state.round > state.maxRounds) {
      return finalizeCriticalMass(state, players, 'max_rounds');
    }
  }
  const n = state.turnOrder.length;
  for (let step = 1; step <= n; step++) {
    const nextIdx = (state.currentTurnIndex + step) % n;
    const nextId = state.turnOrder[nextIdx];
    if (!state.eliminatedOrder.includes(nextId)) {
      state.currentTurnIndex = nextIdx;
      break;
    }
  }
  return state;
}

export function resolveSimultaneousTurn(state, players) {
  const grouped = new Map();
  for (const [pid, move] of Object.entries(state.pendingMoves)) {
    const key = `${move.row},${move.col}`;
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key).push({ playerId: pid, ...move });
  }

  const clashes = [];
  const placedMoves = [];

  for (const [, list] of grouped.entries()) {
    const { row, col } = list[0];
    if (list.length >= 2) {
      // Collision! Orbs annihilate; cell stays empty.
      // Do NOT mark hasPlaced so a turn-1 clash never eliminates a player.
      clashes.push({ row, col, playerIds: list.map((m) => m.playerId) });
    } else {
      const { playerId } = list[0];
      const cell = state.grid[row][col];
      if (cell.owner === null || cell.owner === playerId) {
        cell.count += 1;
        cell.owner = playerId;
        state.hasPlaced[playerId] = true;
        placedMoves.push({ playerId, row, col });
      }
    }
  }

  state.lastClashes = clashes;
  state.pendingMoves = {};
  const waves = runExplosionWaves(state);
  const orbs = updateEliminations(state);

  state.lastMoveInfo = {
    simultaneous: true,
    placedCount: placedMoves.length,
    clashCount: clashes.length,
    waves,
  };

  if (hasSingleSurvivor(state, orbs) && state.round >= 2) {
    finalizeCriticalMass(state, players, 'last_standing');
    return { ok: true, resolved: true, finished: true };
  }

  state.round++;
  if (state.round > state.maxRounds) {
    finalizeCriticalMass(state, players, 'max_rounds');
    return { ok: true, resolved: true, finished: true };
  }

  return { ok: true, resolved: true, finished: false };
}

export function criticalMassMove(state, players, playerId, row, col) {
  if (!state || state.winReason) return { error: 'Match already finished' };
  const player = players.find((p) => p.id === playerId);
  if (!player) return { error: 'Not in this room' };
  if (state.eliminatedOrder.includes(playerId)) return { error: 'You have been eliminated' };
  if (!Number.isInteger(row) || !Number.isInteger(col) || row < 0 || row >= state.rows || col < 0 || col >= state.cols) {
    return { error: 'Cell out of bounds' };
  }
  const cell = state.grid[row][col];
  if (cell.owner !== null && cell.owner !== playerId) {
    return { error: 'That cell belongs to another player' };
  }

  if (state.extremeMode) {
    if (state.pendingMoves[playerId]) {
      return { error: 'Move already locked in this turn' };
    }
    state.pendingMoves[playerId] = { row, col };

    const aliveConnected = getAliveIds(state).filter((id) =>
      players.some((p) => p.id === id && p.connected)
    );
    const allIn = aliveConnected.length > 0 && aliveConnected.every((id) => Boolean(state.pendingMoves[id]));
    if (allIn) {
      return resolveSimultaneousTurn(state, players);
    }
    return { ok: true, resolved: false, finished: false };
  }

  // Standard turn-based mode
  if (state.turnOrder[state.currentTurnIndex] !== playerId) {
    return { error: 'Not your turn' };
  }

  cell.count += 1;
  cell.owner = playerId;
  state.hasPlaced[playerId] = true;
  state.lastClashes = [];

  const waves = runExplosionWaves(state);
  const orbs = updateEliminations(state);

  state.lastMoveInfo = {
    simultaneous: false,
    playerId,
    row,
    col,
    waves,
  };

  if (hasSingleSurvivor(state, orbs)) {
    finalizeCriticalMass(state, players, 'last_standing');
    return { ok: true, resolved: true, finished: true };
  }

  advanceStandardTurn(state, players);
  return { ok: true, resolved: true, finished: Boolean(state.winReason) };
}

function pickRandomLegalCell(state, playerId) {
  const owned = [];
  const empty = [];
  for (let r = 0; r < state.rows; r++) {
    for (let c = 0; c < state.cols; c++) {
      const cell = state.grid[r][c];
      if (cell.owner === playerId) owned.push({ row: r, col: c });
      else if (cell.owner === null) empty.push({ row: r, col: c });
    }
  }
  const pool = owned.length > 0 ? owned : empty;
  if (pool.length === 0) return null;
  return pool[Math.floor(Math.random() * pool.length)];
}

export function expireCriticalMassTurn(state, players) {
  if (!state || state.winReason) return { ok: false };

  if (state.extremeMode) {
    const alive = getAliveIds(state);
    for (const pid of alive) {
      if (!state.pendingMoves[pid]) {
        const pick = pickRandomLegalCell(state, pid);
        if (pick) state.pendingMoves[pid] = pick;
      }
    }
    return resolveSimultaneousTurn(state, players);
  }

  const activeId = state.turnOrder[state.currentTurnIndex];
  const pick = pickRandomLegalCell(state, activeId);
  if (!pick) {
    finalizeCriticalMass(state, players, 'last_standing');
    return { ok: true, resolved: true, finished: true };
  }
  return criticalMassMove(state, players, activeId, pick.row, pick.col);
}

export function filterCriticalMassStateForPlayer(state, phase, forPlayerId) {
  if (!state) return null;
  const isEnd = phase === 'critical-mass-reveal' || phase === 'end' || Boolean(state.winReason);
  const { orbs, cells } = countPlayerOrbsAndCells(state);

  return {
    rows: state.rows,
    cols: state.cols,
    extremeMode: state.extremeMode,
    volatileCells: state.volatileCells.map(([r, c]) => [r, c]),
    grid: state.grid.map((row) => row.map((cell) => ({ owner: cell.owner, count: cell.count }))),
    turnOrder: [...state.turnOrder],
    currentTurnId: state.extremeMode || isEnd ? null : state.turnOrder[state.currentTurnIndex] || null,
    round: state.round,
    maxRounds: state.maxRounds,
    eliminatedOrder: [...state.eliminatedOrder],
    orbCounts: orbs,
    cellCounts: cells,
    submittedIds: state.extremeMode && !isEnd ? Object.keys(state.pendingMoves) : [],
    myMove: state.extremeMode && !isEnd && forPlayerId ? (state.pendingMoves[forPlayerId] || null) : null,
    lastClashes: state.lastClashes.map((c) => ({ row: c.row, col: c.col, playerIds: [...c.playerIds] })),
    lastChainSteps: state.lastChainSteps.map((wave) => wave.map((w) => ({ ...w }))),
    lastMoveInfo: state.lastMoveInfo ? { ...state.lastMoveInfo } : null,
    biggestChain: state.biggestChain,
    winnerIds: isEnd ? state.winnerIds : null,
    winReason: isEnd ? state.winReason : null,
    points: isEnd ? { ...state.points } : {},
  };
}
