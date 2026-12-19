import { useEffect, useState } from 'react';
import type { RoomState } from '../types/game';
import type { ActionAck } from '../hooks/useSocket';
import { TOTAL_ROUNDS } from '../constants';
import TimerBar from './TimerBar';

interface Props {
  roomState: RoomState;
  myId: string;
  isHost: boolean;
  isLastRound: boolean;
  onBluff: (vaultId: string | null, ready: boolean) => Promise<ActionAck>;
  onPick: (vaultId: string, action: 'loot' | 'trap') => Promise<ActionAck>;
  onNextRound: () => void;
}

export default function DeadDropGame({
  roomState,
  myId,
  isHost,
  isLastRound,
  onBluff,
  onPick,
  onNextRound,
}: Props) {
  const dd = roomState.deadDropState;
  const phase = roomState.phase;
  const isBluff = phase === 'dead-drop-bluff';
  const isPick = phase === 'dead-drop-pick';
  const isReveal = phase === 'dead-drop-reveal';

  const [selectedVaultId, setSelectedVaultId] = useState<string | null>(null);
  const [selectedAction, setSelectedAction] = useState<'loot' | 'trap'>('loot');
  const [bluffChoice, setBluffChoice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Reset selections each round
  useEffect(() => {
    setSelectedVaultId(null);
    setSelectedAction('loot');
    setBluffChoice(null);
  }, [roomState.round]);

  if (!dd) {
    return (
      <div className="page">
        <div className="spinner" />
      </div>
    );
  }

  const myBluff = dd.bluffs[myId];
  const myTrapCount = dd.trapsRemaining[myId];
  const trapsLabel =
    myTrapCount === null
      ? '∞'
      : typeof myTrapCount === 'number'
        ? String(myTrapCount)
        : '0';

  const handleSendBluff = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await onBluff(bluffChoice, true);
    } finally {
      setBusy(false);
    }
  };

  const handleLockPick = async () => {
    if (!selectedVaultId || dd.myPick || busy) return;
    setBusy(true);
    try {
      await onPick(selectedVaultId, dd.canTrap ? selectedAction : 'loot');
    } finally {
      setBusy(false);
    }
  };

  const playerName = (pid: string) => roomState.players.find((p) => p.id === pid)?.name ?? 'Player';

  const statusBadge = (status: string, isBomb: boolean) => {
    switch (status) {
      case 'uncontested':
        return isBomb
          ? { text: '💣 Decoy Bomb!', cls: 'badge-rose' }
          : { text: '✅ Claimed!', cls: 'badge-green' };
      case 'clash':
        return { text: '🚨 Alarm Clash!', cls: 'badge-rose' };
      case 'trapped':
        return { text: '🪤 Trapped!', cls: 'badge-amber' };
      case 'jammed':
        return { text: '💥 Traps Jammed!', cls: 'badge-purple' };
      case 'trap-missed':
        return { text: '🕳️ Trap Missed', cls: 'badge-muted' };
      default:
        return { text: 'Empty', cls: 'badge-muted' };
    }
  };

  return (
    <div className="page-top">
      <div className="container-wide animate-fade-up" style={{ maxWidth: 740 }}>
        {/* Header */}
        <div className="text-center" style={{ marginBottom: 16 }}>
          <div className="flex items-center justify-center gap-8 mb-8" style={{ flexWrap: 'wrap' }}>
            <span className="badge badge-green">💼 Dead Drop</span>
            <span className="badge badge-muted">
              Round {roomState.round} / {TOTAL_ROUNDS}
            </span>
            {dd.extremeMode && <span className="badge badge-rose">🔥 Bluff + Bombs</span>}
          </div>
          <h1 className="heading-lg">
            {isBluff
              ? 'Broadcast Your Bluff'
              : isPick
                ? dd.myPick
                  ? 'Locked In!'
                  : 'Pick a Vault'
                : 'Vault Reveal!'}
          </h1>
          <p className="text-xs text-muted mt-4">
            {isBluff
              ? 'Claim any vault (truth or lie!) or stay silent to rattle the room.'
              : isPick
                ? `Uncontested takes the payout. Shared vaults trip the alarm (0 pts). ${dd.submittedIds.length}/${roomState.players.length} locked.`
                : 'See who escaped rich and who triggered the alarms!'}
          </p>
        </div>

        {/* Timer */}
        {!isReveal && roomState.timerEnd && (
          <div style={{ marginBottom: 16 }}>
            <TimerBar endTime={roomState.timerEnd} color={isBluff ? 'purple' : 'amber'} />
          </div>
        )}

        {/* Vault Cards Grid */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
            gap: 12,
            marginBottom: 20,
          }}
        >
          {dd.vaults.map((v) => {
            const isSelected = isBluff
              ? bluffChoice === v.id
              : isPick
                ? (dd.myPick ? dd.myPick.vaultId === v.id : selectedVaultId === v.id)
                : false;

            const outcome = isReveal ? dd.outcomes?.find((o) => o.vaultId === v.id) : null;
            const claimants = Object.entries(dd.bluffs)
              .filter(([, b]) => b.vaultId === v.id)
              .map(([pid]) => playerName(pid));
            const badge = outcome ? statusBadge(outcome.status, v.isBomb) : null;

            return (
              <button
                key={v.id}
                type="button"
                id={`dead-drop-vault-${v.id}`}
                disabled={isReveal || (isPick && Boolean(dd.myPick)) || (isBluff && Boolean(myBluff?.ready))}
                onClick={() => {
                  if (isBluff) setBluffChoice(v.id);
                  else if (isPick && !dd.myPick) setSelectedVaultId(v.id);
                }}
                style={{
                  padding: '18px 14px',
                  borderRadius: 'var(--radius-xl)',
                  background: isSelected
                    ? 'rgba(74,222,128,0.14)'
                    : v.mystery && isReveal && v.isBomb
                      ? 'rgba(244,63,94,0.14)'
                      : 'rgba(255,255,255,0.04)',
                  border: `2px solid ${
                    isSelected
                      ? 'var(--green-400)'
                      : outcome?.status === 'uncontested' && !v.isBomb
                        ? 'rgba(74,222,128,0.5)'
                        : outcome?.status === 'trapped'
                          ? 'rgba(251,191,36,0.5)'
                          : v.mystery
                            ? 'rgba(139,92,246,0.45)'
                            : 'var(--border)'
                  }`,
                  textAlign: 'center',
                  cursor: isReveal || (isPick && dd.myPick) || (isBluff && myBluff?.ready) ? 'default' : 'pointer',
                  transition: 'all 0.18s ease',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <div style={{ fontSize: '2rem', lineHeight: 1 }}>
                  {v.mystery && isReveal && v.isBomb ? '💣' : v.icon}
                </div>
                <div style={{ fontWeight: 700, fontSize: '0.9rem', color: 'var(--text-primary)' }}>
                  {v.label}
                </div>
                <div
                  className="text-mono"
                  style={{
                    fontSize: '1.35rem',
                    fontWeight: 800,
                    color: v.value === null
                      ? 'var(--purple-400)'
                      : v.value < 0
                        ? 'var(--rose-400)'
                        : 'var(--amber-400)',
                  }}
                >
                  {v.value === null ? '???' : `${v.value > 0 ? '+' : ''}${v.value} pts`}
                </div>

                {/* Bluff claim chips */}
                {dd.extremeMode && claimants.length > 0 && !isReveal && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, justifyContent: 'center', marginTop: 4 }}>
                    {claimants.map((name) => (
                      <span key={name} className="badge badge-purple" style={{ fontSize: '0.55rem' }}>
                        💬 {name}
                      </span>
                    ))}
                  </div>
                )}

                {/* Reveal outcome details */}
                {isReveal && outcome && (
                  <div style={{ marginTop: 6, width: '100%', display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {badge && <span className={`badge ${badge.cls}`} style={{ fontSize: '0.55rem', justifyContent: 'center' }}>{badge.text}</span>}
                    {outcome.looters.map((pid) => (
                      <div key={pid} className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                        💰 {playerName(pid)} ({(outcome.awards[pid] ?? 0) > 0 ? '+' : ''}{outcome.awards[pid] ?? 0})
                      </div>
                    ))}
                    {outcome.trappers.map((pid) => (
                      <div key={pid} className="text-xs" style={{ color: 'var(--amber-400)' }}>
                        🪤 {playerName(pid)} ({(outcome.awards[pid] ?? 0) > 0 ? '+' : ''}{outcome.awards[pid] ?? 0})
                      </div>
                    ))}
                  </div>
                )}
              </button>
            );
          })}
        </div>

        {/* Bluff Controls */}
        {isBluff && (
          <div className="glass p-20" style={{ borderRadius: 'var(--radius-xl)', marginBottom: 16 }}>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
              <button
                type="button"
                className={`btn btn-sm ${bluffChoice === null ? 'btn-amber' : 'btn-secondary'}`}
                disabled={Boolean(myBluff?.ready) || busy}
                onClick={() => setBluffChoice(null)}
              >
                🤫 Stay Silent
              </button>
              <button
                type="button"
                id="dead-drop-bluff-ready-btn"
                className="btn btn-primary btn-sm"
                disabled={Boolean(myBluff?.ready) || busy}
                onClick={() => void handleSendBluff()}
              >
                {myBluff?.ready
                  ? '✓ Signal Sent — Waiting...'
                  : bluffChoice
                    ? `Broadcast ${dd.vaults.find((v) => v.id === bluffChoice)?.label} & Ready`
                    : 'Stay Silent & Ready'}
              </button>
            </div>
          </div>
        )}

        {/* Pick Controls */}
        {isPick && (
          <div className="glass p-20" style={{ borderRadius: 'var(--radius-xl)', marginBottom: 16 }}>
            {dd.canTrap && !dd.myPick && (
              <div style={{ display: 'flex', gap: 8, justifyContent: 'center', marginBottom: 14 }}>
                <button
                  type="button"
                  id="dead-drop-action-loot"
                  className={`btn btn-sm ${selectedAction === 'loot' ? 'btn-cyan' : 'btn-secondary'}`}
                  onClick={() => setSelectedAction('loot')}
                >
                  💰 LOOT
                </button>
                <button
                  type="button"
                  id="dead-drop-action-trap"
                  className={`btn btn-sm ${selectedAction === 'trap' ? 'btn-rose' : 'btn-secondary'}`}
                  onClick={() => setSelectedAction('trap')}
                >
                  🪤 RIG TRAP ({trapsLabel})
                </button>
              </div>
            )}
            <button
              type="button"
              id="dead-drop-lock-btn"
              className={`btn btn-lg btn-full ${dd.myPick ? 'btn-secondary' : 'btn-primary'}`}
              disabled={!selectedVaultId || Boolean(dd.myPick) || busy}
              onClick={() => void handleLockPick()}
            >
              {dd.myPick
                ? `✓ Locked ${dd.vaults.find((v) => v.id === dd.myPick?.vaultId)?.label} (${dd.myPick.action.toUpperCase()})`
                : selectedVaultId
                  ? `🔒 Lock ${dd.vaults.find((v) => v.id === selectedVaultId)?.label} (${(dd.canTrap ? selectedAction : 'loot').toUpperCase()})`
                  : 'Select a Vault Above'}
            </button>
          </div>
        )}

        {/* Reveal Summary & Next Round */}
        {isReveal && (
          <div className="glass p-20" style={{ borderRadius: 'var(--radius-xl)', marginBottom: 16 }}>
            <h2 className="heading-md mb-12">Round {roomState.round} Scores</h2>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 16 }}>
              {[...roomState.players]
                .sort((a, b) => (dd.points[b.id] ?? 0) - (dd.points[a.id] ?? 0))
                .map((p) => {
                  const delta = dd.points[p.id] ?? 0;
                  const verdict = dd.bluffVerdicts[p.id];
                  return (
                    <div
                      key={p.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '8px 12px',
                        borderRadius: 'var(--radius-md)',
                        background: 'rgba(255,255,255,0.03)',
                        border: '1px solid var(--border)',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span style={{ fontWeight: 700 }}>{p.name}</span>
                        {dd.extremeMode && verdict === 'truth' && <span className="badge badge-green" style={{ fontSize: '0.55rem' }}>Truth</span>}
                        {dd.extremeMode && verdict === 'lie' && <span className="badge badge-rose" style={{ fontSize: '0.55rem' }}>Lie</span>}
                        {dd.extremeMode && verdict === 'silent' && <span className="badge badge-muted" style={{ fontSize: '0.55rem' }}>Silent</span>}
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                        <span
                          className="text-mono"
                          style={{
                            fontWeight: 700,
                            color: delta > 0 ? 'var(--green-400)' : delta < 0 ? 'var(--rose-400)' : 'var(--text-muted)',
                          }}
                        >
                          {delta > 0 ? `+${delta}` : delta}
                        </span>
                        <span className="text-mono text-xs text-muted">Total: {p.score}</span>
                      </div>
                    </div>
                  );
                })}
            </div>
            {isHost ? (
              <button
                type="button"
                id="dead-drop-next-btn"
                className="btn btn-primary btn-lg btn-full"
                onClick={onNextRound}
              >
                {isLastRound ? '🏆 View Final Standings' : 'Next Round →'}
              </button>
            ) : (
              <p className="text-center text-sm text-muted">
                Waiting for host to advance...
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
