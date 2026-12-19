import { useMemo, useState } from 'react';
import type { RoomState } from '../types/game';
import type { ActionAck } from '../hooks/useSocket';
import TimerBar from './TimerBar';

interface Props {
  roomState: RoomState;
  myId: string;
  isHost: boolean;
  onMove: (row: number, col: number) => Promise<ActionAck>;
  onFinish: () => void;
}

const PLAYER_COLORS = [
  '#f43f5e', // Rose
  '#22d3ee', // Cyan
  '#fbbf24', // Amber
  '#4ade80', // Green
  '#a78bfa', // Purple
  '#fb923c', // Orange
  '#f472b6', // Pink
  '#38bdf8', // Sky
];

function baseCrit(r: number, c: number, rows: number, cols: number): number {
  let n = 0;
  if (r > 0) n++;
  if (r < rows - 1) n++;
  if (c > 0) n++;
  if (c < cols - 1) n++;
  return n;
}

function OrbDots({ count, color, armed }: { count: number; color: string; armed: boolean }) {
  const dots = Math.min(count, 4);
  const positions: Record<number, Array<[number, number]>> = {
    1: [[50, 50]],
    2: [[32, 50], [68, 50]],
    3: [[50, 30], [30, 68], [70, 68]],
    4: [[32, 32], [68, 32], [32, 68], [68, 68]],
  };
  const coords = positions[dots] || positions[1];
  return (
    <div style={{ position: 'relative', width: '100%', height: '100%', pointerEvents: 'none' }}>
      {coords.map(([x, y], i) => (
        <span
          key={i}
          style={{
            position: 'absolute',
            left: `${x}%`,
            top: `${y}%`,
            width: dots >= 3 ? '28%' : '32%',
            height: dots >= 3 ? '28%' : '32%',
            transform: 'translate(-50%, -50%)',
            borderRadius: '50%',
            background: `radial-gradient(circle at 35% 35%, #ffffff, ${color} 55%, ${color})`,
            boxShadow: armed ? `0 0 12px ${color}, 0 0 4px #fff` : `0 0 6px ${color}`,
            animation: armed ? 'pulse-dot 0.6s ease-in-out infinite alternate' : undefined,
          }}
        />
      ))}
    </div>
  );
}

export default function CriticalMassGame({ roomState, myId, isHost, onMove, onFinish }: Props) {
  const cm = roomState.criticalMassState;
  const [busy, setBusy] = useState(false);

  const colorMap = useMemo(() => {
    const map: Record<string, string> = {};
    const order = cm?.turnOrder ?? roomState.players.map((p) => p.id);
    order.forEach((pid, i) => {
      map[pid] = PLAYER_COLORS[i % PLAYER_COLORS.length];
    });
    return map;
  }, [cm?.turnOrder, roomState.players]);

  const volatileSet = useMemo(() => {
    const s = new Set<string>();
    for (const [r, c] of cm?.volatileCells ?? []) s.add(`${r},${c}`);
    return s;
  }, [cm?.volatileCells]);

  const clashSet = useMemo(() => {
    const s = new Set<string>();
    for (const cl of cm?.lastClashes ?? []) s.add(`${cl.row},${cl.col}`);
    return s;
  }, [cm?.lastClashes]);

  const explodedSet = useMemo(() => {
    const s = new Set<string>();
    for (const wave of cm?.lastChainSteps ?? []) {
      for (const w of wave) s.add(`${w.row},${w.col}`);
    }
    return s;
  }, [cm?.lastChainSteps]);

  if (!cm) {
    return (
      <div className="page">
        <div className="spinner" />
      </div>
    );
  }

  const isReveal = roomState.phase === 'critical-mass-reveal';
  const amEliminated = cm.eliminatedOrder.includes(myId);
  const myTurn = !isReveal && !amEliminated && (cm.extremeMode ? !cm.myMove : cm.currentTurnId === myId);
  const activePlayer = roomState.players.find((p) => p.id === cm.currentTurnId);
  const aliveCount = cm.turnOrder.length - cm.eliminatedOrder.length;
  const winners = (cm.winnerIds ?? []).map((id) => roomState.players.find((p) => p.id === id)?.name || 'Player');

  const handleCellClick = async (r: number, c: number) => {
    if (!myTurn || busy) return;
    const cell = cm.grid[r][c];
    if (cell.owner !== null && cell.owner !== myId) return;
    setBusy(true);
    try {
      await onMove(r, c);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page-top">
      <div className="container-wide animate-fade-up" style={{ maxWidth: 680 }}>
        {/* Header */}
        <div className="text-center" style={{ marginBottom: 16 }}>
          <div className="flex items-center justify-center gap-8 mb-8" style={{ flexWrap: 'wrap' }}>
            <span className="badge badge-amber">💥 Critical Mass</span>
            <span className="badge badge-muted">
              Round {Math.min(cm.round, cm.maxRounds)} / {cm.maxRounds}
            </span>
            {cm.extremeMode && <span className="badge badge-rose">🔥 Simultaneous + Volatile</span>}
          </div>
          {isReveal ? (
            <h1 className="heading-lg">
              {winners.length > 1 ? (
                <>Tie: <span className="gradient-amber">{winners.join(' & ')}</span></>
              ) : (
                <><span className="gradient-amber">{winners[0]}</span> Wins!</>
              )}
            </h1>
          ) : (
            <h1 className="heading-md">
              {amEliminated
                ? '💀 Eliminated — spectating'
                : cm.extremeMode
                  ? cm.myMove
                    ? `🔒 Move locked (${cm.submittedIds.length}/${aliveCount})`
                    : 'Drop your orb simultaneously!'
                  : myTurn
                    ? 'Your turn — drop an orb!'
                    : `Waiting for ${activePlayer?.name ?? 'opponent'}...`}
            </h1>
          )}
        </div>

        {/* Turn timer */}
        {!isReveal && roomState.timerEnd && (
          <div style={{ marginBottom: 14 }}>
            <TimerBar endTime={roomState.timerEnd} color="amber" />
          </div>
        )}

        {/* Player pills */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'center', marginBottom: 16 }}>
          {cm.turnOrder.map((pid) => {
            const p = roomState.players.find((pl) => pl.id === pid);
            if (!p) return null;
            const color = colorMap[pid];
            const eliminated = cm.eliminatedOrder.includes(pid);
            const isActive = !cm.extremeMode && !isReveal && cm.currentTurnId === pid;
            const locked = cm.extremeMode && !isReveal && cm.submittedIds.includes(pid);
            return (
              <div
                key={pid}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '6px 12px',
                  borderRadius: 999,
                  opacity: eliminated ? 0.45 : 1,
                  textDecoration: eliminated ? 'line-through' : 'none',
                  background: isActive ? `${color}28` : 'rgba(255,255,255,0.04)',
                  border: `2px solid ${isActive ? color : pid === myId ? 'rgba(255,255,255,0.35)' : 'var(--border)'}`,
                  fontSize: '0.8rem',
                }}
              >
                <span style={{ width: 10, height: 10, borderRadius: '50%', background: color, display: 'inline-block' }} />
                <span style={{ fontWeight: 700 }}>{p.name}</span>
                <span className="text-mono text-xs" style={{ color }}>
                  {cm.orbCounts[pid] ?? 0}
                </span>
                {locked && <span>✓</span>}
              </div>
            );
          })}
        </div>

        {/* Grid Board */}
        <div
          className="glass"
          style={{
            padding: 12,
            borderRadius: 'var(--radius-xl)',
            marginBottom: 16,
            border: myTurn ? `2px solid ${colorMap[myId]}` : '1px solid var(--border)',
          }}
        >
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: `repeat(${cm.cols}, 1fr)`,
              gap: cm.cols >= 8 ? 4 : 6,
              aspectRatio: '1 / 1',
              width: '100%',
              maxWidth: 520,
              margin: '0 auto',
            }}
          >
            {cm.grid.map((row, r) =>
              row.map((cell, c) => {
                const key = `${r},${c}`;
                const volatile = volatileSet.has(key);
                const crit = Math.max(2, baseCrit(r, c, cm.rows, cm.cols) - (volatile ? 1 : 0));
                const armed = cell.owner !== null && cell.count >= crit - 1;
                const ownerColor = cell.owner ? colorMap[cell.owner] : null;
                const legal = myTurn && (cell.owner === null || cell.owner === myId);
                const isMyPending = cm.myMove?.row === r && cm.myMove?.col === c;
                const isClash = clashSet.has(key);
                const didExplode = explodedSet.has(key);

                return (
                  <button
                    key={key}
                    type="button"
                    aria-label={`Row ${r + 1} Col ${c + 1}${volatile ? ' volatile' : ''} ${cell.count} orbs`}
                    disabled={!legal || busy}
                    onClick={() => void handleCellClick(r, c)}
                    style={{
                      position: 'relative',
                      borderRadius: 'var(--radius-sm)',
                      background: isClash
                        ? 'rgba(244,63,94,0.3)'
                        : ownerColor
                          ? `${ownerColor}22`
                          : volatile
                            ? 'rgba(251,191,36,0.1)'
                            : 'rgba(255,255,255,0.03)',
                      border: isMyPending
                        ? `2px solid ${colorMap[myId]}`
                        : isClash
                          ? '2px solid var(--rose-400)'
                          : didExplode
                            ? '1px solid rgba(251,191,36,0.55)'
                            : volatile
                              ? '1px solid rgba(251,191,36,0.45)'
                              : armed
                                ? `1px solid ${ownerColor ?? 'var(--border)'}`
                                : '1px solid rgba(255,255,255,0.08)',
                      cursor: legal ? 'pointer' : 'default',
                      aspectRatio: '1 / 1',
                      transition: 'transform 0.12s ease, border-color 0.2s ease',
                      padding: 0,
                      overflow: 'hidden',
                    }}
                  >
                    {volatile && (
                      <span
                        style={{
                          position: 'absolute',
                          top: 1,
                          right: 2,
                          fontSize: '0.6rem',
                          opacity: 0.85,
                          pointerEvents: 'none',
                        }}
                      >
                        ⚡
                      </span>
                    )}
                    {isMyPending && (
                      <span
                        style={{
                          position: 'absolute',
                          inset: 0,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: '0.9rem',
                          pointerEvents: 'none',
                        }}
                      >
                        🎯
                      </span>
                    )}
                    {isClash && cell.count === 0 && (
                      <span
                        style={{
                          position: 'absolute',
                          inset: 0,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: '0.8rem',
                          pointerEvents: 'none',
                        }}
                      >
                        💥
                      </span>
                    )}
                    {cell.count > 0 && ownerColor && (
                      <OrbDots count={cell.count} color={ownerColor} armed={armed} />
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Status / Reveal Footer */}
        {isReveal ? (
          <div className="glass p-20 text-center" style={{ borderRadius: 'var(--radius-xl)' }}>
            <p className="text-sm text-muted mb-12">
              {cm.winReason === 'last_standing' ? 'Last color standing!' : 'Max rounds reached — ranked by orbs!'}
              {cm.biggestChain > 0 ? ` • Biggest chain: ${cm.biggestChain} waves!` : ''}
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'center', marginBottom: 16 }}>
              {cm.turnOrder.map((pid) => {
                const p = roomState.players.find((pl) => pl.id === pid);
                const pts = cm.points[pid] ?? 0;
                return (
                  <div key={pid} className="badge badge-muted" style={{ fontSize: '0.78rem' }}>
                    {p?.name}: {pts > 0 ? `+${pts}` : pts} pts
                  </div>
                );
              })}
            </div>
            {isHost ? (
              <button
                type="button"
                id="critical-mass-finish-btn"
                className="btn btn-primary btn-lg btn-full"
                onClick={onFinish}
              >
                🏆 View Final Standings
              </button>
            ) : (
              <p className="text-xs text-muted">Waiting for host to open final standings...</p>
            )}
          </div>
        ) : (
          <div className="text-center text-xs text-muted">
            Corners burst at <strong>2</strong> • Edges at <strong>3</strong> • Center at <strong>4</strong>
            {cm.extremeMode ? ' • ⚡ Volatile tiles burst 1 earlier' : ''}
            {cm.lastClashes.length > 0 ? ` • Last turn: ${cm.lastClashes.length} collision(s) annihilated!` : ''}
            {cm.lastMoveInfo && cm.lastMoveInfo.waves > 0 ? ` • ${cm.lastMoveInfo.waves}-wave explosion!` : ''}
          </div>
        )}
      </div>
    </div>
  );
}
