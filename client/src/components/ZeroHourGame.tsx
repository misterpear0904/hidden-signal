import { useEffect, useRef, useState } from 'react';
import type { RoomState } from '../types/game';
import type { ActionAck } from '../hooks/useSocket';
import { serverNow } from '../utils/serverClock';
import { avatarColor, avatarInitial, TOTAL_ROUNDS } from '../constants';

interface Props {
  roomState: RoomState;
  myId: string;
  isHost: boolean;
  isLastRound: boolean;
  onLock: () => Promise<ActionAck>;
  onFakePulse: () => Promise<ActionAck>;
  onNextRound: () => void;
}

function fmtSec(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms)) return '—';
  return `${(ms / 1000).toFixed(2)}s`;
}

function displayTimeAt(realMs: number, v0: number, accel: number): number {
  if (realMs <= 0) return 0;
  const sec = realMs / 1000;
  return v0 * realMs + 0.5 * accel * sec * sec * 1000;
}

export default function ZeroHourGame({
  roomState,
  myId,
  isHost,
  isLastRound,
  onLock,
  onFakePulse,
  onNextRound,
}: Props) {
  const zh = roomState.zeroHourState;
  const isReveal = roomState.phase === 'zero-hour-reveal';
  const [elapsedMs, setElapsedMs] = useState(0);
  const [pulseFlash, setPulseFlash] = useState(false);
  const [busy, setBusy] = useState(false);
  const prevPulseCountRef = useRef<number>(0);

  // Trigger a screen ripple flash whenever a new pulse arrives
  const pulseCount = zh?.pulses?.length ?? 0;
  useEffect(() => {
    if (isReveal) {
      prevPulseCountRef.current = pulseCount;
      return;
    }
    if (pulseCount > prevPulseCountRef.current) {
      prevPulseCountRef.current = pulseCount;
      setPulseFlash(true);
      const t = window.setTimeout(() => setPulseFlash(false), 450);
      return () => window.clearTimeout(t);
    }
    if (pulseCount < prevPulseCountRef.current) {
      prevPulseCountRef.current = pulseCount;
    }
  }, [pulseCount, isReveal]);

  // Jitter-free rAF clock synced to serverNow()
  const startedAt = zh?.startedAt ?? null;
  useEffect(() => {
    if (startedAt === null || isReveal) return;
    let raf = 0;
    const tick = () => {
      setElapsedMs(serverNow() - startedAt);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [startedAt, isReveal]);

  const isReadyCountdown = Boolean(zh && elapsedMs < 0);
  const isBlackout = Boolean(zh && elapsedMs >= zh.blackoutAtMs);
  const canLock = Boolean(zh && !isReveal && isBlackout && !zh.myLocked && !busy);
  const canFakePulse = Boolean(zh && !isReveal && zh.extremeMode && isBlackout && !zh.myLocked && !zh.myPulseUsed && !busy);

  const handleLock = async () => {
    if (!canLock) return;
    setBusy(true);
    try {
      await onLock();
    } finally {
      setBusy(false);
    }
  };

  const handleFakePulse = async () => {
    if (!canFakePulse) return;
    setBusy(true);
    try {
      await onFakePulse();
    } finally {
      setBusy(false);
    }
  };

  // Keyboard shortcut: Space / Enter to lock in
  useEffect(() => {
    if (!canLock) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.code === 'Enter') {
        e.preventDefault();
        void handleLock();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  if (!zh) {
    return (
      <div className="page">
        <div className="spinner" />
      </div>
    );
  }

  const visibleClockMs = isBlackout
    ? zh.blackoutAtMs
    : Math.max(0, displayTimeAt(elapsedMs, zh.v0, zh.accel));
  const tempoLabel =
    zh.tempoMode === 'fast'
      ? `FAST (${zh.v0.toFixed(2)}×)`
      : zh.tempoMode === 'slow'
        ? `SLOW (${zh.v0.toFixed(2)}×)`
        : zh.tempoMode === 'accel'
          ? `ACCELERATING`
          : 'LINEAR';

  const readySecs = Math.max(1, Math.ceil(-elapsedMs / 1000));

  return (
    <div
      className="page-top"
      style={{
        transition: 'box-shadow 0.25s ease',
        boxShadow: pulseFlash ? 'inset 0 0 120px rgba(34,211,238,0.45)' : 'none',
      }}
    >
      <div className="container animate-fade-up" style={{ maxWidth: 640 }}>
        {/* Header */}
        <div className="text-center" style={{ marginBottom: 20 }}>
          <div className="flex items-center justify-center gap-8 mb-12" style={{ flexWrap: 'wrap' }}>
            <span className="badge badge-cyan">⏱️ Zero Hour</span>
            <span className="badge badge-muted">
              Round {roomState.round} / {TOTAL_ROUNDS}
            </span>
            {zh.extremeMode && (
              <span className="badge badge-rose">🔥 {tempoLabel}</span>
            )}
          </div>
          <h1 className="heading-lg">
            Target: <span className="gradient-cyan text-mono">{fmtSec(zh.targetMs)}</span>
          </h1>
          <p className="text-xs text-muted mt-4">
            {isReveal
              ? `Exact target arrived at ${fmtSec(zh.realTargetMs)} real time`
              : isReadyCountdown
                ? `Syncing clock — get ready!`
                : isBlackout
                  ? 'Clock is dark — tap LOCK IN right at the target without going over!'
                  : `Clock blacks out at ${fmtSec(zh.blackoutAtMs)} — watch the pace!`}
          </p>
        </div>

        {/* Play Phase */}
        {!isReveal && (
          <div
            className="glass text-center"
            style={{
              padding: '32px 24px',
              marginBottom: 20,
              position: 'relative',
              overflow: 'hidden',
              border: pulseFlash
                ? '2px solid rgba(34,211,238,0.9)'
                : isBlackout
                  ? '1px solid rgba(139,92,246,0.4)'
                  : '1px solid var(--border)',
              background: pulseFlash
                ? 'rgba(34,211,238,0.12)'
                : isBlackout
                  ? 'rgba(8,11,20,0.85)'
                  : 'var(--bg-card)',
              transition: 'background 0.2s ease, border-color 0.2s ease',
            }}
          >
            {/* Pulse indicator pill */}
            <div style={{ display: 'flex', justifyContent: 'center', gap: 8, marginBottom: 18, flexWrap: 'wrap' }}>
              <span
                className="badge"
                style={{
                  background: pulseFlash ? 'rgba(34,211,238,0.28)' : 'rgba(255,255,255,0.06)',
                  color: pulseFlash ? '#fff' : 'var(--cyan-400)',
                  border: '1px solid rgba(34,211,238,0.35)',
                }}
              >
                📡 {pulseCount} {zh.extremeMode ? 'Pulse' : 'Lock'}{pulseCount === 1 ? '' : 's'}
              </span>
              {!zh.extremeMode && zh.realLockCount !== null && (
                <span className="badge badge-muted">
                  🔒 {zh.realLockCount} / {roomState.players.length} locked
                </span>
              )}
              {zh.extremeMode && (
                <span className="badge badge-amber">
                  🌀 Pace visible for {(zh.blackoutAtMs / 1000).toFixed(1)}s
                </span>
              )}
            </div>

            {/* Big Clock Readout */}
            <div
              className="text-mono"
              style={{
                fontSize: 'clamp(3.2rem, 12vw, 5.2rem)',
                fontWeight: 800,
                lineHeight: 1.05,
                letterSpacing: '0.04em',
                marginBottom: 12,
                color: isReadyCountdown
                  ? 'var(--amber-400)'
                  : isBlackout
                    ? 'var(--purple-400)'
                    : 'var(--cyan-400)',
                textShadow: pulseFlash ? '0 0 36px rgba(34,211,238,0.9)' : 'none',
              }}
            >
              {isReadyCountdown
                ? `${readySecs}...`
                : isBlackout
                  ? '??.??s'
                  : fmtSec(visibleClockMs)}
            </div>

            <div className="text-xs text-muted" style={{ marginBottom: 24 }}>
              {isReadyCountdown
                ? 'Clock starts in a moment'
                : isBlackout
                  ? zh.myLocked
                    ? 'Locked in! Waiting for everyone else...'
                    : 'Count silently — press Space or tap below'
                  : zh.extremeMode
                    ? `Watch closely (${tempoLabel})!`
                    : 'Memorize the rhythm'}
            </div>

            {/* Main Lock Button */}
            <button
              type="button"
              id="zero-hour-lock-btn"
              className={`btn btn-lg btn-full ${zh.myLocked ? 'btn-secondary' : 'btn-cyan'}`}
              disabled={!canLock}
              onClick={() => void handleLock()}
              style={{
                minHeight: 72,
                fontSize: '1.25rem',
                fontWeight: 800,
                marginBottom: zh.extremeMode ? 12 : 0,
              }}
            >
              {zh.myLocked
                ? '✓ Locked In — Waiting...'
                : !isBlackout
                  ? '⏳ Wait for Blackout...'
                  : '⏱️ LOCK IN!'}
            </button>

            {/* Extreme Fake Pulse Button */}
            {zh.extremeMode && !zh.myLocked && (
              <button
                type="button"
                id="zero-hour-pulse-btn"
                className="btn btn-sm btn-secondary btn-full"
                disabled={!canFakePulse}
                onClick={() => void handleFakePulse()}
                style={{
                  borderColor: canFakePulse ? 'rgba(251,191,36,0.45)' : undefined,
                  color: zh.myPulseUsed ? 'var(--text-muted)' : 'var(--amber-400)',
                }}
              >
                {zh.myPulseUsed
                  ? 'Fake Pulse Used'
                  : '📡 Send Fake Pulse (1 left — rattle rivals!)'}
              </button>
            )}
          </div>
        )}

        {/* Reveal Phase */}
        {isReveal && zh.results && (
          <div className="glass p-24" style={{ marginBottom: 20 }}>
            <h2 className="heading-md mb-16">Round {roomState.round} Results</h2>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {zh.results.map((r, idx) => {
                const pIdx = roomState.players.findIndex((p) => p.id === r.playerId);
                const isMe = r.playerId === myId;
                const diffStr = r.timedOut
                  ? 'TIMEOUT'
                  : r.diffMs === 0
                    ? 'EXACT 0.00s!'
                    : r.busted
                      ? `+${(r.diffMs! / 1000).toFixed(2)}s BUST`
                      : `-${(Math.abs(r.diffMs!) / 1000).toFixed(2)}s`;
                // Position bar: 0% = 3s early, 100% = target (clamped)
                const barPct =
                  r.lockedDisplayMs === null
                    ? 0
                    : r.busted
                      ? 100
                      : Math.max(4, Math.min(100, (r.lockedDisplayMs / zh.targetMs) * 100));

                return (
                  <div
                    key={r.playerId}
                    style={{
                      padding: '12px 14px',
                      borderRadius: 'var(--radius-lg)',
                      background: r.winner
                        ? 'rgba(74,222,128,0.1)'
                        : r.busted
                          ? 'rgba(244,63,94,0.08)'
                          : 'rgba(255,255,255,0.03)',
                      border: `1px solid ${
                        r.winner
                          ? 'rgba(74,222,128,0.45)'
                          : r.busted
                            ? 'rgba(244,63,94,0.3)'
                            : isMe
                              ? 'rgba(34,211,238,0.45)'
                              : 'var(--border)'
                      }`,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
                      <div
                        className="player-avatar"
                        style={{
                          width: 34,
                          height: 34,
                          fontSize: '0.9rem',
                          background: avatarColor(pIdx >= 0 ? pIdx : idx),
                          flexShrink: 0,
                        }}
                      >
                        {avatarInitial(r.playerName)}
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          <span style={{ fontWeight: 700, fontSize: '0.95rem' }}>{r.playerName}</span>
                          {isMe && <span className="badge badge-cyan" style={{ fontSize: '0.55rem' }}>You</span>}
                          {r.bullseye && <span className="badge badge-amber" style={{ fontSize: '0.55rem' }}>🎯 Bullseye</span>}
                          {r.winner && !r.bullseye && <span className="badge badge-green" style={{ fontSize: '0.55rem' }}>👑 Closest</span>}
                          {r.earlySafe && <span className="badge badge-muted" style={{ fontSize: '0.55rem' }}>Early Cap</span>}
                          {r.close && <span className="badge badge-cyan" style={{ fontSize: '0.55rem' }}>Close</span>}
                          {r.usedFakePulse && <span className="badge badge-purple" style={{ fontSize: '0.55rem' }}>📡 Faked</span>}
                        </div>
                        <div className="text-xs text-muted text-mono">
                          {r.timedOut ? 'No lock submitted' : `${fmtSec(r.lockedDisplayMs)} (${diffStr})`}
                        </div>
                      </div>
                      <div
                        className="text-mono"
                        style={{
                          fontWeight: 800,
                          fontSize: '1.1rem',
                          color: r.points > 0 ? 'var(--green-400)' : r.points < 0 ? 'var(--rose-400)' : 'var(--text-secondary)',
                        }}
                      >
                        {r.points > 0 ? `+${r.points}` : r.points}
                      </div>
                    </div>
                    <div
                      style={{
                        height: 6,
                        borderRadius: 999,
                        background: 'rgba(255,255,255,0.08)',
                        overflow: 'hidden',
                      }}
                    >
                      <div
                        style={{
                          width: `${barPct}%`,
                          height: '100%',
                          borderRadius: 999,
                          background: r.busted
                            ? 'var(--rose-500)'
                            : r.winner
                              ? 'var(--green-400)'
                              : 'var(--cyan-400)',
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            <div style={{ marginTop: 20 }}>
              {isHost ? (
                <button
                  type="button"
                  id="zero-hour-next-btn"
                  className="btn btn-primary btn-lg btn-full"
                  onClick={onNextRound}
                >
                  {isLastRound ? '🏆 View Final Standings' : 'Next Round →'}
                </button>
              ) : (
                <p className="text-center text-sm text-muted">
                  Waiting for host to start {isLastRound ? 'final standings' : 'next round'}...
                </p>
              )}
            </div>
          </div>
        )}

        {/* Scoreboard strip */}
        <div className="glass p-16" style={{ borderRadius: 'var(--radius-lg)' }}>
          <div className="flex justify-between items-center mb-8">
            <span className="text-xs text-muted" style={{ fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
              Standings
            </span>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {[...roomState.players]
              .sort((a, b) => b.score - a.score)
              .map((p) => (
                <div
                  key={p.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '6px 10px',
                    borderRadius: 999,
                    background: p.id === myId ? 'rgba(34,211,238,0.12)' : 'rgba(255,255,255,0.04)',
                    border: `1px solid ${p.id === myId ? 'rgba(34,211,238,0.4)' : 'var(--border)'}`,
                    fontSize: '0.8rem',
                  }}
                >
                  <span style={{ fontWeight: 600 }}>{p.name}</span>
                  <span className="text-mono" style={{ color: 'var(--amber-400)', fontWeight: 700 }}>
                    {p.score}
                  </span>
                </div>
              ))}
          </div>
        </div>
      </div>
    </div>
  );
}
