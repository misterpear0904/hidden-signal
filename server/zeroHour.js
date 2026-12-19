// zeroHour.js — Blind timing & nerve party game (2–12 players, 5 rounds)
// Standard: linear clock blacks out at 2.0s; lock in at target time without busting.
// Extreme: warped tempo (fast / slow / accelerating) blacks out at 2.5s + 1-use Fake Pulse.

export const ZERO_HOUR_ROUNDS = 5;
export const ZERO_HOUR_READY_MS = 1500;
export const ZERO_HOUR_GRACE_MS = 4500;
export const ZERO_HOUR_STANDARD_BLACKOUT_MS = 2000;
export const ZERO_HOUR_EXTREME_BLACKOUT_MS = 2500;
export const ZERO_HOUR_BULLSEYE_MS = 100;
export const ZERO_HOUR_CLOSE_MS = 500;
export const ZERO_HOUR_SAFE_WIN_MAX_MS = 1500;

const STANDARD_TARGETS_MS = [6000, 6500, 7000, 7500, 8000, 8500, 9000, 9500, 10000, 10500, 11000];
const FAST_V0_POOL = [1.25, 1.30, 1.35];
const FAST_TARGETS_MS = [7500, 8500, 9500, 10500, 11500];
const SLOW_V0_POOL = [0.72, 0.78, 0.84];
const SLOW_TARGETS_MS = [5000, 5500, 6000, 6500, 7000];
const ACCEL_V0 = 0.75;
const ACCEL_POOL = [0.08, 0.10, 0.12];
const ACCEL_TARGETS_MS = [7000, 8000, 9000, 10000];

function pickRandom(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

/**
 * Compute displayed clock time (ms) at a given real elapsed time (ms).
 * Strictly monotonically increasing for v0 > 0 and accel >= 0.
 * accel is expressed in (display-seconds / real-second^2).
 */
export function displayTimeAt(realMs, v0 = 1, accel = 0) {
  if (realMs <= 0) return 0;
  const sec = realMs / 1000;
  return v0 * realMs + 0.5 * accel * sec * sec * 1000;
}

/**
 * Invert displayTimeAt to find the real elapsed time (ms) when display hits targetMs.
 */
export function realTimeForTarget(targetMs, v0 = 1, accel = 0) {
  if (targetMs <= 0) return 0;
  if (!accel) return targetMs / v0;
  const a = accel / 1000; // coef in 0.5 * a * t^2 + v0 * t - targetMs = 0
  return (-v0 + Math.sqrt(v0 * v0 + 2 * a * targetMs)) / a;
}

export function createZeroHourRoundState(players, options = {}, round = 1, now = Date.now()) {
  const extremeMode = options?.extremeMode === true;
  let tempoMode = 'linear';
  let v0 = 1;
  let accel = 0;
  let targetMs = pickRandom(STANDARD_TARGETS_MS);
  let blackoutAtMs = ZERO_HOUR_STANDARD_BLACKOUT_MS;

  if (extremeMode) {
    tempoMode = pickRandom(['fast', 'slow', 'accel']);
    blackoutAtMs = ZERO_HOUR_EXTREME_BLACKOUT_MS;
    if (tempoMode === 'fast') {
      v0 = pickRandom(FAST_V0_POOL);
      accel = 0;
      const valid = FAST_TARGETS_MS.filter((t) => {
        const r = realTimeForTarget(t, v0, 0);
        return r >= 5500 && r <= 9500;
      });
      targetMs = pickRandom(valid.length ? valid : [8500]);
    } else if (tempoMode === 'slow') {
      v0 = pickRandom(SLOW_V0_POOL);
      accel = 0;
      const valid = SLOW_TARGETS_MS.filter((t) => {
        const r = realTimeForTarget(t, v0, 0);
        return r >= 6000 && r <= 10000;
      });
      targetMs = pickRandom(valid.length ? valid : [6000]);
    } else {
      v0 = ACCEL_V0;
      accel = pickRandom(ACCEL_POOL);
      const valid = ACCEL_TARGETS_MS.filter((t) => {
        const r = realTimeForTarget(t, v0, accel);
        return r >= 6000 && r <= 9500;
      });
      targetMs = pickRandom(valid.length ? valid : [8000]);
    }
  }

  const startedAt = now + ZERO_HOUR_READY_MS;
  const realTargetMs = Math.round(realTimeForTarget(targetMs, v0, accel));
  const roundEndsAt = startedAt + realTargetMs + ZERO_HOUR_GRACE_MS;

  return {
    round,
    targetMs,
    blackoutAtMs,
    startedAt,
    realTargetMs,
    roundEndsAt,
    extremeMode,
    tempoMode,
    v0,
    accel,
    locks: {},          // playerId -> { realElapsedMs, lockedDisplayMs, diffMs, at }
    fakePulsesUsed: {}, // playerId -> true
    pulses: [],         // Array<{ id, at }>
    results: null,      // Array<ZeroHourPlayerResult> on reveal
    resolved: false,
  };
}

export function allConnectedLocked(state, players) {
  const connected = players.filter((p) => p.connected);
  if (connected.length === 0) return false;
  return connected.every((p) => Boolean(state.locks[p.id]));
}

export function zeroHourLock(state, players, playerId, now = Date.now()) {
  if (!state || state.resolved) return { error: 'Round already resolved' };
  const player = players.find((p) => p.id === playerId);
  if (!player) return { error: 'Not in this room' };
  if (state.locks[playerId]) return { error: 'You already locked in!' };
  if (now < state.startedAt + state.blackoutAtMs) {
    return { error: 'Wait until the clock blacks out!' };
  }

  const realElapsedMs = Math.max(0, now - state.startedAt);
  const lockedDisplayMs = Math.round(displayTimeAt(realElapsedMs, state.v0, state.accel));
  const diffMs = lockedDisplayMs - state.targetMs;

  state.locks[playerId] = { realElapsedMs, lockedDisplayMs, diffMs, at: now };
  state.pulses.push({ id: `p-${state.pulses.length}`, at: now });

  const resolvedNow = allConnectedLocked(state, players);
  if (resolvedNow) {
    resolveZeroHourRound(state, players);
  }
  return { ok: true, resolved: resolvedNow };
}

export function zeroHourFakePulse(state, players, playerId, now = Date.now()) {
  if (!state || state.resolved) return { error: 'Round already resolved' };
  if (!state.extremeMode) return { error: 'Fake Pulse is only available in Extreme Mode' };
  const player = players.find((p) => p.id === playerId);
  if (!player) return { error: 'Not in this room' };
  if (state.locks[playerId]) return { error: 'Already locked in' };
  if (state.fakePulsesUsed[playerId]) return { error: 'Fake Pulse already used this round' };
  if (now < state.startedAt + state.blackoutAtMs) {
    return { error: 'Wait until the clock blacks out!' };
  }

  state.fakePulsesUsed[playerId] = true;
  state.pulses.push({ id: `p-${state.pulses.length}`, at: now });
  return { ok: true };
}

export function resolveZeroHourRound(state, players) {
  if (!state || state.resolved) return state;

  const entries = players.map((p) => {
    const lock = state.locks[p.id];
    const usedFakePulse = Boolean(state.fakePulsesUsed[p.id]);
    if (!lock) {
      return {
        playerId: p.id,
        playerName: p.name,
        lockedDisplayMs: null,
        realElapsedMs: null,
        diffMs: null,
        busted: true,
        timedOut: true,
        winner: false,
        bullseye: false,
        close: false,
        earlySafe: false,
        usedFakePulse,
        points: -1,
      };
    }
    const busted = lock.diffMs > 0;
    return {
      playerId: p.id,
      playerName: p.name,
      lockedDisplayMs: lock.lockedDisplayMs,
      realElapsedMs: lock.realElapsedMs,
      diffMs: lock.diffMs,
      busted,
      timedOut: false,
      winner: false,
      bullseye: false,
      close: false,
      earlySafe: false,
      usedFakePulse,
      points: busted ? -1 : 0,
    };
  });

  const safe = entries.filter((e) => !e.busted);
  if (safe.length > 0) {
    // Best non-busted is closest to 0 (smallest abs(diffMs), i.e. largest diffMs <= 0)
    const bestDiff = Math.max(...safe.map((e) => e.diffMs));
    for (const e of safe) {
      const under = Math.abs(e.diffMs);
      if (e.diffMs === bestDiff) {
        e.winner = true;
        if (under <= ZERO_HOUR_BULLSEYE_MS) {
          e.bullseye = true;
          e.points = 3;
        } else if (under <= ZERO_HOUR_SAFE_WIN_MAX_MS) {
          e.points = 2;
        } else {
          e.earlySafe = true;
          e.points = 1;
        }
      } else if (under <= ZERO_HOUR_BULLSEYE_MS) {
        e.bullseye = true;
        e.points = 2;
      } else if (under <= ZERO_HOUR_CLOSE_MS) {
        e.close = true;
        e.points = 1;
      } else {
        e.points = 0;
      }
    }
  }

  for (const e of entries) {
    const p = players.find((pl) => pl.id === e.playerId);
    if (p) p.score += e.points;
  }

  entries.sort((a, b) => {
    if (a.winner !== b.winner) return a.winner ? -1 : 1;
    if (a.busted !== b.busted) return a.busted ? 1 : -1;
    if (!a.busted && !b.busted) return Math.abs(a.diffMs) - Math.abs(b.diffMs);
    if (a.timedOut !== b.timedOut) return a.timedOut ? 1 : -1;
    if (!a.timedOut && !b.timedOut) return a.diffMs - b.diffMs;
    return 0;
  });

  state.results = entries;
  state.resolved = true;
  return state;
}

export function filterZeroHourStateForPlayer(state, phase, forPlayerId) {
  if (!state) return null;
  const isReveal = phase === 'zero-hour-reveal' || phase === 'end' || state.resolved;
  return {
    round: state.round,
    targetMs: state.targetMs,
    blackoutAtMs: state.blackoutAtMs,
    startedAt: state.startedAt,
    realTargetMs: isReveal ? state.realTargetMs : null,
    roundEndsAt: state.roundEndsAt,
    extremeMode: state.extremeMode,
    tempoMode: state.tempoMode,
    v0: state.v0,
    accel: state.accel,
    pulses: state.pulses.map((p) => ({ id: p.id, at: p.at })),
    myLocked: forPlayerId ? Boolean(state.locks[forPlayerId]) : false,
    myPulseUsed: forPlayerId ? Boolean(state.fakePulsesUsed[forPlayerId]) : false,
    // In Extreme Mode, never expose realLockCount during play so Fake Pulses stay indistinguishable.
    realLockCount: isReveal || !state.extremeMode ? Object.keys(state.locks).length : null,
    results: isReveal ? state.results : null,
  };
}
