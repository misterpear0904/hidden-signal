import { useState } from 'react';
import type { RoomState, ChromaOptions, TerritoryOptions, LiarOptions, ZeroHourOptions, CriticalMassOptions, DeadDropOptions, MissileCommandOptions } from '../types/game';
import GameSelect, { GAME_CATALOGUE } from './GameSelect';
import { avatarColor, avatarInitial } from '../constants';
import { BUILD_ID } from '../buildInfo';

interface Props {
  roomState: RoomState;
  myId: string;
  connected?: boolean;
  connectionStatus?: 'disconnected' | 'connecting' | 'connected' | 'reconnecting' | 'server_sleeping' | 'failed';
  onRetryConnection?: () => void;
  onSelectGame: (gameId: string) => void;
  onUpdateChromaOptions: (options: Partial<ChromaOptions>) => void;
  onUpdateTerritoryOptions: (options: Partial<TerritoryOptions>) => void;
  onUpdateLiarOptions: (options: Partial<LiarOptions>) => void;
  onUpdateZeroHourOptions: (options: Partial<ZeroHourOptions>) => void;
  onUpdateCriticalMassOptions: (options: Partial<CriticalMassOptions>) => void;
  onUpdateDeadDropOptions: (options: Partial<DeadDropOptions>) => void;
  onUpdateMissileCommandOptions: (options: Partial<MissileCommandOptions>) => void;
  onSetPlayerDifficulty: (difficulty: 'easy' | 'medium' | 'hard') => void;
  onKickPlayer: (targetId: string) => void;
  onStartGame: () => void;
  onLeaveRoom?: () => void;
}

export default function Lobby({ roomState, myId, connected = true, connectionStatus = 'connected', onRetryConnection, onSelectGame, onUpdateChromaOptions, onUpdateTerritoryOptions, onUpdateLiarOptions, onUpdateZeroHourOptions, onUpdateCriticalMassOptions, onUpdateDeadDropOptions, onUpdateMissileCommandOptions, onSetPlayerDifficulty, onKickPlayer, onStartGame, onLeaveRoom }: Props) {
  const me = roomState.players.find(p => p.id === myId);
  const isHost = roomState.hostId ? roomState.hostId === myId : (me?.isHost ?? false);
  const playerCount = roomState.players.length;
  const [copied, setCopied] = useState(false);

  const liarOptions = roomState.liarOptions || { extremeMode: false };
  const zeroHourOptions = roomState.zeroHourOptions || { extremeMode: false };
  const criticalMassOptions = roomState.criticalMassOptions || { extremeMode: false };
  const deadDropOptions = roomState.deadDropOptions || { extremeMode: false };

  const copyCode = async () => {
    const done = () => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    };
    try {
      await navigator.clipboard.writeText(roomState.code);
      done();
    } catch {
      // Fallback for non-HTTPS / no clipboard permission
      const ta = document.createElement('textarea');
      ta.value = roomState.code;
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); done(); } catch { /* noop */ }
      document.body.removeChild(ta);
    }
  };

  const selectedGameId = roomState.selectedGameId || null;
  const selectedGame = GAME_CATALOGUE.find(g => g.id === selectedGameId) ?? null;
  
  const isTerritoryPush = selectedGameId === 'territory-push';
  const isEvenPlayers = playerCount % 2 === 0;
  const isMissileCommand = selectedGameId === 'missile-command';
  const missileAiOn = isMissileCommand && (roomState.missileCommandOptions?.aiOpponent === true);

  const canStart = selectedGame !== null &&
    (isMissileCommand && missileAiOn ? playerCount >= 1 : playerCount >= (selectedGame?.minPlayers ?? 2)) &&
    playerCount <= (selectedGame?.maxPlayers ?? 12) &&
    (!isTerritoryPush || isEvenPlayers) &&
    (!isMissileCommand || (missileAiOn ? playerCount === 1 : playerCount === 2));

  const startBlockedReason = !selectedGame
    ? 'Choose a game above to continue'
    : playerCount < (selectedGame.minPlayers) && !(isMissileCommand && missileAiOn && playerCount === 1)
    ? `Need at least ${selectedGame.minPlayers - playerCount} more player${selectedGame.minPlayers - playerCount !== 1 ? 's' : ''} for ${selectedGame.name}`
    : playerCount > (selectedGame.maxPlayers)
    ? `${selectedGame.name} supports at most ${selectedGame.maxPlayers} players`
    : isTerritoryPush && !isEvenPlayers
    ? 'Territory Push requires an EVEN number of players (e.g. 2, 4, 6, 8...)'
    : isMissileCommand && !(missileAiOn ? playerCount === 1 : playerCount === 2)
    ? 'Missile Command is a 1v1 duel — exactly 2 players required (or 1 with AI Opponent ON)'
    : null;

  const chromaOptions = roomState.chromaOptions || { difficulty: 'easy', playerDifficulties: {}, fairPoints: true, extremeMode: false, colorShift: 'medium' as const };
  const chromaColorShift = chromaOptions.colorShift || 'medium';
  const territoryOptions = roomState.territoryOptions || { extremeMode: false };
  const missileCommandOptions = roomState.missileCommandOptions || { startingResources: 200, fogOfWar: true, fogHistory: false, supplyShip: false, aiOpponent: false, aiDifficulty: 'hard', aiType: 'balanced' };
  const myDifficulty = chromaOptions.playerDifficulties?.[myId] || 'easy';

  return (
    <div className="page-top">
      <div className="container-wide animate-fade-up">
        {/* Header */}
        <div className="text-center" style={{ marginBottom: 32 }}>
          <div className="flex items-center justify-center gap-12 mb-16">
            <div className="badge badge-purple">Game Lounge Lobby</div>
            <div className="flex items-center gap-8">
              <div className={connected ? 'conn-dot online' : (connectionStatus === 'connecting' || connectionStatus === 'reconnecting' || connectionStatus === 'server_sleeping' ? 'conn-dot pulsing' : 'conn-dot offline')} />
              <span className="text-xs text-muted">{connected ? 'Live' : (connectionStatus === 'reconnecting' ? 'Reconnecting...' : connectionStatus === 'connecting' ? 'Connecting...' : connectionStatus === 'server_sleeping' ? 'Server waking...' : 'Disconnected')}</span>
              {!connected && onRetryConnection && (
                <button type="button" className="btn btn-sm" onClick={onRetryConnection} style={{ padding: '2px 8px', fontSize: '0.7rem' }}>Reconnect</button>
              )}
            </div>
          </div>
          <h1 className="heading-xl">
            Room <span className="gradient-purple">{roomState.code}</span>
          </h1>
          <p className="text-muted text-sm mt-8">
            Party lounge for deception, hidden knowledge & bluffing games • Share code with friends
          </p>
        </div>

        {/* Room Code Copy */}
        <div
          className="glass text-center"
          style={{
            padding: '20px 32px',
            borderRadius: 'var(--radius-xl)',
            marginBottom: 24,
            cursor: 'pointer',
            transition: 'all 0.2s',
          }}
          onClick={copyCode}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') copyCode(); }}
          tabIndex={0}
          role="button"
          aria-label={`Copy room code ${roomState.code}`}
          id="copy-code-btn"
          title="Click to copy"
        >
          <div style={{ fontFamily: 'var(--font-mono)', fontSize: '2.5rem', fontWeight: 700, letterSpacing: '0.3em', color: 'var(--amber-400)' }}>
            {roomState.code}
          </div>
          <div className="text-xs text-muted mt-8">{copied ? 'Copied!' : 'Click to copy code'}</div>
        </div>

        {/* Lobby Hub Guide */}
        <div
          className="glass p-20 animate-fade-up"
          style={{
            borderRadius: 'var(--radius-xl)',
            marginBottom: 24,
            background: 'linear-gradient(135deg, rgba(139,92,246,0.06), rgba(6,182,212,0.04))',
            border: '1px solid rgba(139,92,246,0.2)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
            <span style={{ fontSize: '1.3rem' }}>🎲</span>
            <div>
              <h3 className="heading-md" style={{ fontSize: '0.95rem', margin: 0 }}>
                Deception & Hidden Knowledge Games Lounge
              </h3>
              <p className="text-xs text-muted" style={{ marginTop: 2 }}>
                This lobby is your shared room for multiple bluffing, deduction, and perception games.
              </p>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10 }}>
            <div style={{ padding: '10px 14px', borderRadius: 'var(--radius-lg)', background: 'rgba(255,255,255,0.03)', border: '1px solid var(--border)' }}>
              <div style={{ fontWeight: 600, fontSize: '0.85rem', color: 'var(--purple-400)', marginBottom: 4 }}>
                🤫 Hidden Information
              </div>
              <div className="text-xs text-muted" style={{ lineHeight: 1.4 }}>
                Secret roles, hidden signals, visual changes & simultaneous blind choices.
              </div>
            </div>

            <div style={{ padding: '10px 14px', borderRadius: 'var(--radius-lg)', background: 'rgba(255,255,255,0.03)', border: '1px solid var(--border)' }}>
              <div style={{ fontWeight: 600, fontSize: '0.85rem', color: 'var(--cyan-400)', marginBottom: 4 }}>
                📖 Interactive Game Rules
              </div>
              <div className="text-xs text-muted" style={{ lineHeight: 1.4 }}>
                Host picks the game, and any player can click any game card to preview its rules.
              </div>
            </div>

            <div style={{ padding: '10px 14px', borderRadius: 'var(--radius-lg)', background: 'rgba(255,255,255,0.03)', border: '1px solid var(--border)' }}>
              <div style={{ fontWeight: 600, fontSize: '0.85rem', color: 'var(--amber-400)', marginBottom: 4 }}>
                🔄 Continuous Party Play
              </div>
              <div className="text-xs text-muted" style={{ lineHeight: 1.4 }}>
                Players stay connected together to play round after round or switch games seamlessly.
              </div>
            </div>
          </div>
        </div>

        {/* Players */}
        <div className="glass p-24" style={{ borderRadius: 'var(--radius-xl)', marginBottom: 24 }}>
          {(roomState.hostId
            ? !roomState.players.some(p => p.id === roomState.hostId)
            : !roomState.players.some(p => p.isHost)) && (
            <div role="alert" className="badge badge-amber" style={{ display: 'block', fontSize: '0.75rem', marginBottom: 12, padding: '8px 12px', whiteSpace: 'normal', textAlign: 'center' }}>
              ⚠ This room currently has no host (this shouldn&apos;t happen) — nobody can change settings, kick, or start the game. If it persists, all players should leave and create a new room.
            </div>
          )}
          <div className="flex justify-between items-center" style={{ marginBottom: 20 }}>
            <h2 className="heading-md">Players</h2>
            <div className="flex items-center gap-8">
              <span
                style={{
                  fontFamily: 'var(--font-mono)',
                  fontSize: '1.1rem',
                  fontWeight: 700,
                  color: playerCount >= (selectedGame?.minPlayers ?? 2) ? 'var(--green-400)' : 'var(--text-secondary)',
                }}
              >
                {playerCount}
              </span>
              <span className="text-muted text-sm">
                {selectedGame ? `/ ${selectedGame.maxPlayers} max` : '/ ? players'}
              </span>
            </div>
          </div>

          <div className="player-grid stagger">
            {roomState.players.map((p, i) => {
              const pDiff = chromaOptions.playerDifficulties?.[p.id] || 'easy';
              const kickable = isHost && p.id !== myId && !(roomState.hostId ? p.id === roomState.hostId : p.isHost);
              return (
                <div
                  key={p.id}
                  className={`player-card animate-fade-up ${!p.connected ? 'disconnected' : ''}`}
                  id={`player-card-${p.id}`}
                >
                  <div
                    className="player-avatar"
                    style={{ background: avatarColor(i) }}
                  >
                    {avatarInitial(p.name)}
                  </div>
                  <div className="player-name">{p.name}</div>
                  <div className="flex flex-wrap gap-4 justify-center">
                    {(roomState.hostId ? p.id === roomState.hostId : p.isHost) && <div className="badge badge-amber" style={{ fontSize: '0.6rem' }}>Host</div>}
                    {p.id === myId && <div className="badge badge-cyan" style={{ fontSize: '0.6rem' }}>You</div>}
                    {!p.connected && <div className="badge badge-rose" style={{ fontSize: '0.6rem', maxWidth: '100%', overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', whiteSpace: 'normal', textAlign: 'center' }}>⚠ Disconnected — waiting…</div>}
                    {selectedGameId === 'chroma-shift' && (
                      <div
                        className="badge"
                        style={{
                          fontSize: '0.6rem',
                          background: pDiff === 'easy' ? 'rgba(74,222,128,0.15)' : pDiff === 'medium' ? 'rgba(251,191,36,0.15)' : 'rgba(239,68,68,0.15)',
                          color: pDiff === 'easy' ? 'var(--green-400)' : pDiff === 'medium' ? 'var(--amber-400)' : 'var(--rose-400)',
                        }}
                      >
                        {pDiff === 'easy' ? '🟢 Easy' : pDiff === 'medium' ? '🟡 Medium' : '🔴 Hard'}
                      </div>
                    )}
                  </div>
                  {kickable && (
                    <button
                      type="button"
                      className="btn btn-sm btn-secondary"
                      aria-label={`Kick ${p.name} from lobby`}
                      title={`Kick ${p.name}`}
                      onClick={() => {
                        if (window.confirm(`Kick ${p.name} from the lobby?`)) onKickPlayer(p.id);
                      }}
                      style={{ marginTop: 8, fontSize: '0.7rem' }}
                    >
                      Kick
                    </button>
                  )}
                </div>
              );
            })}

            {/* Empty slots hint relative to selected game min */}
            {playerCount < (selectedGame?.minPlayers ?? 2) && Array.from({ length: (selectedGame?.minPlayers ?? 2) - playerCount }).map((_, i) => (
              <div
                key={`empty-${i}`}
                className="player-card"
                style={{ opacity: 0.25, borderStyle: 'dashed' }}
              >
                <div className="player-avatar" style={{ background: 'var(--bg-card)', fontSize: '1.4rem' }}>+</div>
                <div className="player-name text-muted">Waiting...</div>
              </div>
            ))}
          </div>
        </div>

        {/* ── Game Selection ── */}
        <div className="glass p-24" style={{ borderRadius: 'var(--radius-xl)', marginBottom: 24 }}>
          <div style={{ marginBottom: 16 }}>
            <h2 className="heading-md" style={{ marginBottom: 4 }}>Choose a Game</h2>
            <p className="text-xs text-muted">
              {isHost ? 'Select a deception or hidden knowledge game to launch' : 'Browse game rules below while the host chooses a game...'}
            </p>
          </div>
          <GameSelect
            selectedGameId={selectedGameId}
            playerCount={playerCount}
            isHost={isHost}
            onSelect={onSelectGame}
          />
        </div>

        {/* ── Chroma Shift Game Options Panel ── */}
        {selectedGameId === 'chroma-shift' && (
          <div className="glass p-24 animate-fade-up" style={{ borderRadius: 'var(--radius-xl)', marginBottom: 24, border: '1px solid rgba(6,182,212,0.3)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16 }}>
              <span style={{ fontSize: '1.4rem' }}>🎨</span>
              <div>
                <h3 className="heading-md" style={{ fontSize: '1.1rem', margin: 0 }}>Chroma Shift Settings</h3>
                <p className="text-xs text-muted">Each player can select their own difficulty mode!</p>
              </div>
            </div>

            {/* Per-Player Difficulty Selector */}
            <div style={{ marginBottom: 20 }}>
              <label className="text-xs text-muted" style={{ fontWeight: 700, letterSpacing: '0.05em', display: 'block', marginBottom: 8, textTransform: 'uppercase' }}>
                Your Difficulty Mode
              </label>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
                {(['easy', 'medium', 'hard'] as const).map((diff) => {
                  const isActive = myDifficulty === diff;
                  const ptsText = chromaOptions.fairPoints
                    ? diff === 'easy' ? '1 pt/rnd' : diff === 'medium' ? '2 pts/rnd' : '3 pts/rnd'
                    : '1 pt/rnd';

                  return (
                    <button
                      key={diff}
                      type="button"
                      id={`diff-btn-${diff}`}
                      onClick={() => onSetPlayerDifficulty(diff)}
                      style={{
                        padding: '12px 10px',
                        borderRadius: 'var(--radius-lg)',
                        background: isActive ? 'rgba(6,182,212,0.15)' : 'rgba(255,255,255,0.03)',
                        border: `2px solid ${isActive ? 'var(--cyan-400)' : 'var(--border)'}`,
                        color: isActive ? '#fff' : 'var(--text-muted)',
                        fontWeight: isActive ? 700 : 500,
                        cursor: 'pointer',
                        textAlign: 'center',
                        transition: 'all 0.2s',
                      }}
                    >
                      <div style={{ fontSize: '0.95rem', textTransform: 'capitalize', marginBottom: 2 }}>
                        {diff === 'easy' ? '🟢 Easy' : diff === 'medium' ? '🟡 Medium' : '🔴 Hard'}
                      </div>
                      <div className="text-xs text-muted" style={{ fontSize: '0.7rem' }}>
                        {diff === 'easy' ? 'Static grid' : diff === 'medium' ? 'Slow drift' : 'Fast + Resizing'}
                      </div>
                      <div style={{ fontSize: '0.65rem', color: isActive ? 'var(--cyan-400)' : 'var(--text-muted)', marginTop: 4, fontWeight: 700 }}>
                        {ptsText}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Color Change Size Host Selector */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', padding: '14px 16px', background: 'rgba(255,255,255,0.03)', borderRadius: 'var(--radius-lg)', border: '1px solid var(--border)', marginBottom: 12 }}>
              <div>
                <div style={{ fontWeight: 600, fontSize: '0.9rem', color: 'var(--text-primary)' }}>
                  🎨 Color Change Size
                </div>
                <div className="text-xs text-muted" style={{ marginTop: 2 }}>
                  {chromaColorShift === 'small'
                    ? 'Small: Subtle color shift — much harder to spot'
                    : chromaColorShift === 'large'
                    ? 'Large: High-contrast color shift — easier to spot'
                    : 'Medium: Standard color shift'}
                </div>
              </div>

              {isHost ? (
                <div style={{ display: 'flex', gap: 6 }}>
                  {(['small', 'medium', 'large'] as const).map((size) => {
                    const active = chromaColorShift === size;
                    return (
                      <button
                        key={size}
                        type="button"
                        id={`color-shift-${size}`}
                        onClick={() => onUpdateChromaOptions({ colorShift: size })}
                        style={{
                          padding: '6px 12px',
                          borderRadius: 'var(--radius-full)',
                          background: active ? 'var(--cyan-400)' : 'rgba(255,255,255,0.08)',
                          color: active ? '#000' : 'var(--text-muted)',
                          fontWeight: 700,
                          fontSize: '0.78rem',
                          textTransform: 'capitalize',
                          border: 'none',
                          cursor: 'pointer',
                          transition: 'all 0.2s',
                        }}
                      >
                        {size}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <span className="badge badge-cyan" style={{ textTransform: 'capitalize' }}>
                  {chromaColorShift} (Host Setting)
                </span>
              )}
            </div>

            {/* Fair Points Host Toggle */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 16px', background: 'rgba(255,255,255,0.03)', borderRadius: 'var(--radius-lg)', border: '1px solid var(--border)', marginBottom: 12 }}>
              <div>
                <div style={{ fontWeight: 600, fontSize: '0.9rem', color: 'var(--text-primary)' }}>
                  ⚖️ Fair Points Mode
                </div>
                <div className="text-xs text-muted" style={{ marginTop: 2 }}>
                  {chromaOptions.fairPoints
                    ? 'ON: Easy = 1 pt, Medium = 2 pts, Hard = 3 pts'
                    : 'OFF: All difficulty modes award 1 pt per round'}
                </div>
              </div>

              {isHost ? (
                <button
                  type="button"
                  id="fair-points-toggle"
                  onClick={() => onUpdateChromaOptions({ fairPoints: !chromaOptions.fairPoints })}
                  style={{
                    padding: '8px 16px',
                    borderRadius: 'var(--radius-full)',
                    background: chromaOptions.fairPoints ? 'var(--green-400)' : 'rgba(255,255,255,0.1)',
                    color: chromaOptions.fairPoints ? '#000' : 'var(--text-muted)',
                    fontWeight: 700,
                    fontSize: '0.8rem',
                    border: 'none',
                    cursor: 'pointer',
                    transition: 'all 0.2s',
                  }}
                >
                  {chromaOptions.fairPoints ? 'ON ✓' : 'OFF'}
                </button>
              ) : (
                <span className="badge" style={{ background: chromaOptions.fairPoints ? 'rgba(74,222,128,0.15)' : 'rgba(255,255,255,0.05)', color: chromaOptions.fairPoints ? 'var(--green-400)' : 'var(--text-muted)' }}>
                  {chromaOptions.fairPoints ? 'ON' : 'OFF'} (Host Setting)
                </span>
              )}
            </div>

            {/* Extreme Mode Host Toggle */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 16px', background: chromaOptions.extremeMode ? 'rgba(239,68,68,0.1)' : 'rgba(255,255,255,0.03)', borderRadius: 'var(--radius-lg)', border: `1px solid ${chromaOptions.extremeMode ? 'rgba(239,68,68,0.4)' : 'var(--border)'}`, transition: 'all 0.2s' }}>
              <div>
                <div style={{ fontWeight: 600, fontSize: '0.9rem', color: chromaOptions.extremeMode ? 'var(--rose-400)' : 'var(--text-primary)' }}>
                  🔥 Extreme Mode (10x10 Grid)
                </div>
                <div className="text-xs text-muted" style={{ marginTop: 2 }}>
                  {chromaOptions.extremeMode
                    ? 'ON: Extreme 10x10 Grid (100 Tiles total!)'
                    : 'OFF: Standard 5x5 Grid (25 Tiles)'}
                </div>
              </div>

              {isHost ? (
                <button
                  type="button"
                  id="extreme-mode-toggle"
                  onClick={() => onUpdateChromaOptions({ extremeMode: !chromaOptions.extremeMode })}
                  style={{
                    padding: '8px 16px',
                    borderRadius: 'var(--radius-full)',
                    background: chromaOptions.extremeMode ? 'var(--rose-400)' : 'rgba(255,255,255,0.1)',
                    color: chromaOptions.extremeMode ? '#fff' : 'var(--text-muted)',
                    fontWeight: 700,
                    fontSize: '0.8rem',
                    border: 'none',
                    cursor: 'pointer',
                    transition: 'all 0.2s',
                    boxShadow: chromaOptions.extremeMode ? '0 0 16px rgba(239,68,68,0.4)' : 'none',
                  }}
                >
                  {chromaOptions.extremeMode ? '10x10 ON 🔥' : 'OFF'}
                </button>
              ) : (
                <span className="badge" style={{ background: chromaOptions.extremeMode ? 'rgba(239,68,68,0.15)' : 'rgba(255,255,255,0.05)', color: chromaOptions.extremeMode ? 'var(--rose-400)' : 'var(--text-muted)' }}>
                  {chromaOptions.extremeMode ? '10x10 🔥' : '5x5'} (Host Setting)
                </span>
              )}
            </div>
          </div>
        )}

        {/* ── Liar's Dice Game Options Panel ── */}
        {selectedGameId === 'liar-dice' && (
          <div className="glass p-24 animate-fade-up" style={{ borderRadius: 'var(--radius-xl)', marginBottom: 24, border: '1px solid rgba(74,222,128,0.3)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16 }}>
              <span style={{ fontSize: '1.4rem' }}>🎲</span>
              <div>
                <h3 className="heading-md" style={{ fontSize: '1.1rem', margin: 0 }}>Liar's Dice Settings</h3>
                <p className="text-xs text-muted">Configure dice count and game intensity!</p>
              </div>
            </div>

            {/* Extreme Mode Host Toggle */}
            <div style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '16px 18px',
              background: liarOptions.extremeMode ? 'rgba(239,68,68,0.12)' : 'rgba(255,255,255,0.03)',
              borderRadius: 'var(--radius-lg)',
              border: `1px solid ${liarOptions.extremeMode ? 'rgba(239,68,68,0.45)' : 'var(--border)'}`,
              transition: 'all 0.2s',
            }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontWeight: 700, fontSize: '0.95rem', color: liarOptions.extremeMode ? 'var(--rose-400)' : 'var(--text-primary)' }}>
                    🔥 Extreme Mode (9 Dice Each)
                  </span>
                  {liarOptions.extremeMode && (
                    <span className="badge badge-rose" style={{ fontSize: '0.6rem' }}>3x Dice 🔥</span>
                  )}
                </div>
                <div className="text-xs text-muted" style={{ marginTop: 4, lineHeight: 1.4 }}>
                  {liarOptions.extremeMode
                    ? 'ON: 9 dice each (3x normal)! Bigger bluffs, wilder calls, more chaos!'
                    : 'OFF: Standard 3 dice each.'}
                </div>
              </div>

              {isHost ? (
                <button
                  type="button"
                  id="liar-extreme-mode-toggle"
                  onClick={() => onUpdateLiarOptions({ extremeMode: !liarOptions.extremeMode })}
                  style={{
                    padding: '8px 18px',
                    borderRadius: 'var(--radius-full)',
                    background: liarOptions.extremeMode ? 'var(--rose-400)' : 'rgba(255,255,255,0.1)',
                    color: liarOptions.extremeMode ? '#fff' : 'var(--text-muted)',
                    fontWeight: 700,
                    fontSize: '0.85rem',
                    border: 'none',
                    cursor: 'pointer',
                    transition: 'all 0.2s',
                    boxShadow: liarOptions.extremeMode ? '0 0 16px rgba(239,68,68,0.45)' : 'none',
                  }}
                >
                  {liarOptions.extremeMode ? '9 Dice ON 🔥' : 'OFF'}
                </button>
              ) : (
                <span className="badge" style={{ background: liarOptions.extremeMode ? 'rgba(239,68,68,0.15)' : 'rgba(255,255,255,0.05)', color: liarOptions.extremeMode ? 'var(--rose-400)' : 'var(--text-muted)' }}>
                  {liarOptions.extremeMode ? '9 Dice 🔥' : '3 Dice'} (Host Setting)
                </span>
              )}
            </div>
          </div>
        )}

        {/* ── Territory Push Game Options Panel ── */}
        {selectedGameId === 'territory-push' && (
          <div className="glass p-24 animate-fade-up" style={{ borderRadius: 'var(--radius-xl)', marginBottom: 24, border: '1px solid rgba(244,63,94,0.3)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16 }}>
              <span style={{ fontSize: '1.4rem' }}>⚔️</span>
              <div>
                <h3 className="heading-md" style={{ fontSize: '1.1rem', margin: 0 }}>Territory Push Settings</h3>
                <p className="text-xs text-muted">Configure match format and real-time intensity!</p>
              </div>
            </div>

            {/* Extreme Mode Host Toggle */}
            <div style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '16px 18px',
              background: territoryOptions.extremeMode ? 'rgba(244,63,94,0.12)' : 'rgba(255,255,255,0.03)',
              borderRadius: 'var(--radius-lg)',
              border: `1px solid ${territoryOptions.extremeMode ? 'rgba(244,63,94,0.45)' : 'var(--border)'}`,
              transition: 'all 0.2s',
            }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontWeight: 700, fontSize: '0.95rem', color: territoryOptions.extremeMode ? 'var(--rose-400)' : 'var(--text-primary)' }}>
                    🔥 Extreme Mode (Real-Time 10x20 Grid)
                  </span>
                  {territoryOptions.extremeMode && (
                    <span className="badge badge-rose" style={{ fontSize: '0.6rem' }}>20 Rows + Real-Time</span>
                  )}
                </div>
                <div className="text-xs text-muted" style={{ marginTop: 4, lineHeight: 1.4 }}>
                  {territoryOptions.extremeMode
                    ? '⚡ Real-time energy charging (+1 shot every ~3.5s, store up to 3) & 8 randomized booster squares (+10% team recharge speed each) on a 10x20 grid! Instant firing without turns.'
                    : 'OFF: Standard 10x10 grid with turn-based simultaneous column selection.'}
                </div>
              </div>

              {isHost ? (
                <button
                  type="button"
                  id="territory-extreme-mode-toggle"
                  onClick={() => onUpdateTerritoryOptions({ extremeMode: !territoryOptions.extremeMode })}
                  style={{
                    padding: '8px 18px',
                    borderRadius: 'var(--radius-full)',
                    background: territoryOptions.extremeMode ? 'var(--rose-400)' : 'rgba(255,255,255,0.1)',
                    color: territoryOptions.extremeMode ? '#fff' : 'var(--text-muted)',
                    fontWeight: 700,
                    fontSize: '0.85rem',
                    border: 'none',
                    cursor: 'pointer',
                    transition: 'all 0.2s',
                    boxShadow: territoryOptions.extremeMode ? '0 0 16px rgba(244,63,94,0.45)' : 'none',
                  }}
                >
                  {territoryOptions.extremeMode ? '20-Row ON 🔥' : 'OFF'}
                </button>
              ) : (
                <span className="badge" style={{ background: territoryOptions.extremeMode ? 'rgba(244,63,94,0.15)' : 'rgba(255,255,255,0.05)', color: territoryOptions.extremeMode ? 'var(--rose-400)' : 'var(--text-muted)' }}>
                  {territoryOptions.extremeMode ? '20-Row Extreme 🔥' : '10x10 Standard'} (Host Setting)
                </span>
              )}
            </div>
          </div>
        )}

        {/* ── Zero Hour Game Options Panel ── */}
        {selectedGameId === 'zero-hour' && (
          <div className="glass p-24 animate-fade-up" style={{ borderRadius: 'var(--radius-xl)', marginBottom: 24, border: '1px solid rgba(34,211,238,0.3)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16 }}>
              <span style={{ fontSize: '1.4rem' }}>⏱️</span>
              <div>
                <h3 className="heading-md" style={{ fontSize: '1.1rem', margin: 0 }}>Zero Hour Settings</h3>
                <p className="text-xs text-muted">Test everyone&apos;s internal clock & nerve!</p>
              </div>
            </div>
            <div style={{
              display: 'flex', alignItems: 'center', justifyContent: 'space-between',
              padding: '16px 18px',
              background: zeroHourOptions.extremeMode ? 'rgba(239,68,68,0.12)' : 'rgba(255,255,255,0.03)',
              borderRadius: 'var(--radius-lg)',
              border: `1px solid ${zeroHourOptions.extremeMode ? 'rgba(239,68,68,0.45)' : 'var(--border)'}`,
              transition: 'all 0.2s',
            }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontWeight: 700, fontSize: '0.95rem', color: zeroHourOptions.extremeMode ? 'var(--rose-400)' : 'var(--text-primary)' }}>
                    🔥 Extreme Mode (Warped Clock + Fake Pulse)
                  </span>
                </div>
                <div className="text-xs text-muted" style={{ marginTop: 4, lineHeight: 1.4 }}>
                  {zeroHourOptions.extremeMode
                    ? 'ON: Fast, slow, or accelerating clock blacks out at 2.5s + 1-use Fake Pulse to rattle rivals!'
                    : 'OFF: Standard linear clock blacks out at 2.0s.'}
                </div>
              </div>
              {isHost ? (
                <button
                  type="button"
                  id="zero-hour-extreme-mode-toggle"
                  onClick={() => onUpdateZeroHourOptions({ extremeMode: !zeroHourOptions.extremeMode })}
                  style={{
                    padding: '8px 18px', borderRadius: 'var(--radius-full)',
                    background: zeroHourOptions.extremeMode ? 'var(--rose-400)' : 'rgba(255,255,255,0.1)',
                    color: zeroHourOptions.extremeMode ? '#fff' : 'var(--text-muted)',
                    fontWeight: 700, fontSize: '0.85rem', border: 'none', cursor: 'pointer',
                    boxShadow: zeroHourOptions.extremeMode ? '0 0 16px rgba(239,68,68,0.45)' : 'none',
                  }}
                >
                  {zeroHourOptions.extremeMode ? 'Warped ON 🔥' : 'OFF'}
                </button>
              ) : (
                <span className="badge" style={{ background: zeroHourOptions.extremeMode ? 'rgba(239,68,68,0.15)' : 'rgba(255,255,255,0.05)', color: zeroHourOptions.extremeMode ? 'var(--rose-400)' : 'var(--text-muted)' }}>
                  {zeroHourOptions.extremeMode ? 'Warped 🔥' : 'Linear'} (Host Setting)
                </span>
              )}
            </div>
          </div>
        )}

        {/* ── Critical Mass Game Options Panel ── */}
        {selectedGameId === 'critical-mass' && (
          <div className="glass p-24 animate-fade-up" style={{ borderRadius: 'var(--radius-xl)', marginBottom: 24, border: '1px solid rgba(251,191,36,0.3)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16 }}>
              <span style={{ fontSize: '1.4rem' }}>💥</span>
              <div>
                <h3 className="heading-md" style={{ fontSize: '1.1rem', margin: 0 }}>Critical Mass Settings</h3>
                <p className="text-xs text-muted">Configure board chaos and turn structure!</p>
              </div>
            </div>
            <div style={{
              display: 'flex', alignItems: 'center', justifyContent: 'space-between',
              padding: '16px 18px',
              background: criticalMassOptions.extremeMode ? 'rgba(239,68,68,0.12)' : 'rgba(255,255,255,0.03)',
              borderRadius: 'var(--radius-lg)',
              border: `1px solid ${criticalMassOptions.extremeMode ? 'rgba(239,68,68,0.45)' : 'var(--border)'}`,
              transition: 'all 0.2s',
            }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontWeight: 700, fontSize: '0.95rem', color: criticalMassOptions.extremeMode ? 'var(--rose-400)' : 'var(--text-primary)' }}>
                    🔥 Extreme Mode (Simultaneous + Volatile Tiles)
                  </span>
                </div>
                <div className="text-xs text-muted" style={{ marginTop: 4, lineHeight: 1.4 }}>
                  {criticalMassOptions.extremeMode
                    ? 'ON: Everyone drops orbs simultaneously (collisions annihilate!) + symmetric ⚡ Volatile Tiles explode 1 orb earlier.'
                    : 'OFF: Classic turn-based chain-reaction strategy.'}
                </div>
              </div>
              {isHost ? (
                <button
                  type="button"
                  id="critical-mass-extreme-mode-toggle"
                  onClick={() => onUpdateCriticalMassOptions({ extremeMode: !criticalMassOptions.extremeMode })}
                  style={{
                    padding: '8px 18px', borderRadius: 'var(--radius-full)',
                    background: criticalMassOptions.extremeMode ? 'var(--rose-400)' : 'rgba(255,255,255,0.1)',
                    color: criticalMassOptions.extremeMode ? '#fff' : 'var(--text-muted)',
                    fontWeight: 700, fontSize: '0.85rem', border: 'none', cursor: 'pointer',
                    boxShadow: criticalMassOptions.extremeMode ? '0 0 16px rgba(239,68,68,0.45)' : 'none',
                  }}
                >
                  {criticalMassOptions.extremeMode ? 'Chaos ON 🔥' : 'OFF'}
                </button>
              ) : (
                <span className="badge" style={{ background: criticalMassOptions.extremeMode ? 'rgba(239,68,68,0.15)' : 'rgba(255,255,255,0.05)', color: criticalMassOptions.extremeMode ? 'var(--rose-400)' : 'var(--text-muted)' }}>
                  {criticalMassOptions.extremeMode ? 'Simultaneous 🔥' : 'Turn-based'} (Host Setting)
                </span>
              )}
            </div>
          </div>
        )}

        {/* ── Dead Drop Game Options Panel ── */}
        {selectedGameId === 'dead-drop' && (
          <div className="glass p-24 animate-fade-up" style={{ borderRadius: 'var(--radius-xl)', marginBottom: 24, border: '1px solid rgba(74,222,128,0.3)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16 }}>
              <span style={{ fontSize: '1.4rem' }}>💼</span>
              <div>
                <h3 className="heading-md" style={{ fontSize: '1.1rem', margin: 0 }}>Dead Drop Settings</h3>
                <p className="text-xs text-muted">High-stakes vault chicken & bluffing!</p>
              </div>
            </div>
            <div style={{
              display: 'flex', alignItems: 'center', justifyContent: 'space-between',
              padding: '16px 18px',
              background: deadDropOptions.extremeMode ? 'rgba(239,68,68,0.12)' : 'rgba(255,255,255,0.03)',
              borderRadius: 'var(--radius-lg)',
              border: `1px solid ${deadDropOptions.extremeMode ? 'rgba(239,68,68,0.45)' : 'var(--border)'}`,
              transition: 'all 0.2s',
            }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontWeight: 700, fontSize: '0.95rem', color: deadDropOptions.extremeMode ? 'var(--rose-400)' : 'var(--text-primary)' }}>
                    🔥 Extreme Mode (Bluff Signals + Decoy Bombs)
                  </span>
                </div>
                <div className="text-xs text-muted" style={{ marginTop: 4, lineHeight: 1.4 }}>
                  {deadDropOptions.extremeMode
                    ? 'ON: 10s Bluff Signal phase before picking, Mystery Vault can hide a -2 Bomb, and 3+ player rooms get 2 Trap charges each!'
                    : 'OFF: Direct simultaneous vault picks (2p gets unlimited Rig Trap).'}
                </div>
              </div>
              {isHost ? (
                <button
                  type="button"
                  id="dead-drop-extreme-mode-toggle"
                  onClick={() => onUpdateDeadDropOptions({ extremeMode: !deadDropOptions.extremeMode })}
                  style={{
                    padding: '8px 18px', borderRadius: 'var(--radius-full)',
                    background: deadDropOptions.extremeMode ? 'var(--rose-400)' : 'rgba(255,255,255,0.1)',
                    color: deadDropOptions.extremeMode ? '#fff' : 'var(--text-muted)',
                    fontWeight: 700, fontSize: '0.85rem', border: 'none', cursor: 'pointer',
                    boxShadow: deadDropOptions.extremeMode ? '0 0 16px rgba(239,68,68,0.45)' : 'none',
                  }}
                >
                  {deadDropOptions.extremeMode ? 'Bluff ON 🔥' : 'OFF'}
                </button>
              ) : (
                <span className="badge" style={{ background: deadDropOptions.extremeMode ? 'rgba(239,68,68,0.15)' : 'rgba(255,255,255,0.05)', color: deadDropOptions.extremeMode ? 'var(--rose-400)' : 'var(--text-muted)' }}>
                  {deadDropOptions.extremeMode ? 'Bluff + Bombs 🔥' : 'Standard'} (Host Setting)
                </span>
              )}
            </div>
          </div>
        )}

        {/* ── Missile Command Options Panel ── */}
        {selectedGameId === 'missile-command' && (
          <div className="glass p-24 animate-fade-up" style={{ borderRadius: 'var(--radius-xl)', marginBottom: 24, border: '1px solid rgba(251,191,36,0.3)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16 }}>
              <span style={{ fontSize: '1.4rem' }}>🚀</span>
              <div>
                <h3 className="heading-md" style={{ fontSize: '1.1rem', margin: 0 }}>Missile Command Settings</h3>
                <p className="text-xs text-muted">1v1 island war — economy snowballs, shields are cheap, missiles are expensive!</p>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 16px', background: 'rgba(255,255,255,0.03)', borderRadius: 'var(--radius-lg)', border: '1px solid var(--border)' }}>
              <div>
                <div style={{ fontWeight: 600, fontSize: '0.9rem', color: 'var(--text-primary)' }}>
                  💰 Starting Credits: {missileCommandOptions.startingResources}
                </div>
                <div className="text-xs text-muted" style={{ marginTop: 2 }}>
                  Both players start with this many credits. Generators cost 50cr, shields 40cr, missiles 30–360cr/shot, upgrades steepen fast.
                </div>
              </div>
              {isHost ? (
                <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  <button
                    type="button"
                    onClick={() => onUpdateMissileCommandOptions({ startingResources: Math.max(50, missileCommandOptions.startingResources - 25) })}
                    className="btn btn-sm btn-secondary"
                  >
                    −
                  </button>
                  <button
                    type="button"
                    onClick={() => onUpdateMissileCommandOptions({ startingResources: Math.min(500, missileCommandOptions.startingResources + 25) })}
                    className="btn btn-sm btn-secondary"
                  >
                    +
                  </button>
                </div>
              ) : (
                <span className="badge badge-muted">(Host Setting)</span>
              )}
            </div>

            {/* Fog of War Toggle */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 16px', background: 'rgba(255,255,255,0.03)', borderRadius: 'var(--radius-lg)', border: '1px solid var(--border)', marginTop: 10 }}>
              <div>
                <div style={{ fontWeight: 600, fontSize: '0.9rem', color: 'var(--text-primary)' }}>
                  🌫️ Fog of War
                </div>
                <div className="text-xs text-muted" style={{ marginTop: 2 }}>
                  Enemy island hidden except core. Missiles reveal impact zone for 5s. Like StarCraft fog of war!
                </div>
              </div>
              {isHost ? (
                <button
                  type="button"
                  onClick={() => onUpdateMissileCommandOptions({ fogOfWar: !missileCommandOptions.fogOfWar })}
                  className={`btn btn-sm ${missileCommandOptions.fogOfWar ? 'btn-primary' : 'btn-secondary'}`}
                  style={{ minWidth: 80 }}
                >
                  {missileCommandOptions.fogOfWar ? 'ON' : 'OFF'}
                </button>
              ) : (
                <span className="badge badge-muted">(Host Setting)</span>
              )}
            </div>
            {/* Fog history: only meaningful while fog of war is on */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 16px', background: 'rgba(255,255,255,0.03)', borderRadius: 'var(--radius-lg)', border: '1px solid var(--border)', marginTop: 10, opacity: missileCommandOptions.fogOfWar ? 1 : 0.5 }}>
              <div>
                <div style={{ fontWeight: 600, fontSize: '0.9rem', color: 'var(--text-primary)' }}>
                  🗺️ Fog History
                </div>
                <div className="text-xs text-muted" style={{ marginTop: 2 }}>
                  {missileCommandOptions.fogOfWar
                    ? 'Keep dimmed last-known buildings visible after vision fades. Off: fogged tiles go fully dark.'
                    : 'Enable Fog of War above to use this.'}
                </div>
              </div>
              {isHost ? (
                <button
                  type="button"
                  disabled={!missileCommandOptions.fogOfWar}
                  onClick={() => onUpdateMissileCommandOptions({ fogHistory: !missileCommandOptions.fogHistory })}
                  className={`btn btn-sm ${missileCommandOptions.fogHistory ? 'btn-primary' : 'btn-secondary'}`}
                  style={{ minWidth: 80 }}
                >
                  {missileCommandOptions.fogHistory ? 'ON' : 'OFF'}
                </button>
              ) : (
                <span className="badge badge-muted">(Host Setting)</span>
              )}
            </div>
            {/* Neutral supply freighter: sails the channel, tap to claim.
                Payouts scale with how far behind you are on buildings. */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 16px', background: 'rgba(255,255,255,0.03)', borderRadius: 'var(--radius-lg)', border: '1px solid var(--border)', marginTop: 10 }}>
              <div>
                <div style={{ fontWeight: 600, fontSize: '0.9rem', color: 'var(--text-primary)' }}>
                  🚢 Supply Ship
                </div>
                <div className="text-xs text-muted" style={{ marginTop: 2 }}>
                  A freighter crosses the channel — tap it for credits, a missile rain, or 2x build speed. Bigger rewards when behind!
                </div>
              </div>
              {isHost ? (
                <button
                  type="button"
                  onClick={() => onUpdateMissileCommandOptions({ supplyShip: !missileCommandOptions.supplyShip })}
                  className={`btn btn-sm ${missileCommandOptions.supplyShip ? 'btn-primary' : 'btn-secondary'}`}
                  style={{ minWidth: 80 }}
                >
                  {missileCommandOptions.supplyShip ? 'ON' : 'OFF'}
                </button>
              ) : (
                <span className="badge badge-muted">(Host Setting)</span>
              )}
            </div>
            {/* AI Opponent toggle */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 16px', background: missileCommandOptions.aiOpponent ? 'rgba(239,68,68,0.1)' : 'rgba(255,255,255,0.03)', borderRadius: 'var(--radius-lg)', border: `1px solid ${missileCommandOptions.aiOpponent ? 'rgba(239,68,68,0.4)' : 'var(--border)'}`, marginTop: 10 }}>
              <div>
                <div style={{ fontWeight: 600, fontSize: '0.9rem', color: missileCommandOptions.aiOpponent ? 'var(--rose-400)' : 'var(--text-primary)' }}>
                  🤖 AI Opponent (single player)
                </div>
                <div className="text-xs text-muted" style={{ marginTop: 2 }}>
                  {missileCommandOptions.aiOpponent
                    ? 'ON: play solo vs an AI commander — no second player needed'
                    : 'OFF: 1v1 duel, exactly 2 players required'}
                </div>
              </div>
              {isHost ? (
                <button
                  type="button"
                  id="ai-opponent-toggle"
                  onClick={() => onUpdateMissileCommandOptions({ aiOpponent: !missileCommandOptions.aiOpponent })}
                  style={{
                    padding: '8px 16px',
                    borderRadius: 'var(--radius-full)',
                    background: missileCommandOptions.aiOpponent ? 'var(--rose-400)' : 'rgba(255,255,255,0.1)',
                    color: missileCommandOptions.aiOpponent ? '#fff' : 'var(--text-muted)',
                    fontWeight: 700,
                    fontSize: '0.8rem',
                    border: 'none',
                    cursor: 'pointer',
                    transition: 'all 0.2s',
                  }}
                >
                  {missileCommandOptions.aiOpponent ? 'ON ✓' : 'OFF'}
                </button>
              ) : (
                <span className="badge" style={{ background: missileCommandOptions.aiOpponent ? 'rgba(239,68,68,0.15)' : 'rgba(255,255,255,0.05)', color: missileCommandOptions.aiOpponent ? 'var(--rose-400)' : 'var(--text-muted)' }}>
                  {missileCommandOptions.aiOpponent ? 'ON' : 'OFF'} (Host Setting)
                </span>
              )}
            </div>
            {missileCommandOptions.aiOpponent && (
              <>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 16px', background: 'rgba(255,255,255,0.03)', borderRadius: 'var(--radius-lg)', border: '1px solid var(--border)', marginTop: 10 }}>
                  <div>
                    <div style={{ fontWeight: 600, fontSize: '0.9rem', color: 'var(--text-primary)' }}>🤖 AI Difficulty</div>
                    <div className="text-xs text-muted" style={{ marginTop: 2 }}>Easy = slow & timid · Hard = normal · Cheater = fast & boosted</div>
                  </div>
                  {isHost ? (
                    <select
                      value={missileCommandOptions.aiDifficulty ?? 'hard'}
                      onChange={e => onUpdateMissileCommandOptions({ aiDifficulty: e.target.value as 'easy' | 'hard' | 'cheater' })}
                      className="btn btn-sm btn-secondary"
                      style={{ minWidth: 100 }}
                    >
                      <option value="easy">Easy</option>
                      <option value="hard">Hard</option>
                      <option value="cheater">Cheater</option>
                    </select>
                  ) : (
                    <span className="badge badge-muted">{missileCommandOptions.aiDifficulty ?? 'hard'}</span>
                  )}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 16px', background: 'rgba(255,255,255,0.03)', borderRadius: 'var(--radius-lg)', border: '1px solid var(--border)', marginTop: 10 }}>
                  <div>
                    <div style={{ fontWeight: 600, fontSize: '0.9rem', color: 'var(--text-primary)' }}>🤖 AI Type</div>
                    <div className="text-xs text-muted" style={{ marginTop: 2 }}>Aggressive = launchers · Defensive = shields · Economic = generators · Balanced = mix</div>
                  </div>
                  {isHost ? (
                    <select
                      value={missileCommandOptions.aiType ?? 'balanced'}
                      onChange={e => onUpdateMissileCommandOptions({ aiType: e.target.value as 'aggressive' | 'defensive' | 'balanced' | 'economic' })}
                      className="btn btn-sm btn-secondary"
                      style={{ minWidth: 120 }}
                    >
                      <option value="aggressive">Aggressive</option>
                      <option value="defensive">Defensive</option>
                      <option value="balanced">Balanced</option>
                      <option value="economic">Economic</option>
                    </select>
                  ) : (
                    <span className="badge badge-muted">{missileCommandOptions.aiType ?? 'balanced'}</span>
                  )}
                </div>
              </>
            )}
            <p className="text-xs text-muted" style={{ marginTop: 10, lineHeight: 1.5 }}>
              🏝️ Top vs Bottom islands — you can only build on your own side. ⭐ Core has 4000 HP + slow regen. Destroy it to win!
            </p>
          </div>
        )}

        {/* Start / Waiting */}
        {isHost ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <button
              className={`btn btn-lg btn-full ${canStart ? 'btn-primary' : 'btn-secondary'}`}
              disabled={!canStart}
              onClick={onStartGame}
              id="start-game-btn"
            >
              {canStart ? `🚀 Start ${selectedGame!.name}` : '⏳ Not ready yet'}
            </button>
            {startBlockedReason && (
              <p className="text-center text-xs text-muted">{startBlockedReason}</p>
            )}
          </div>
        ) : (
          <div
            className="glass text-center"
            style={{ padding: '20px', borderRadius: 'var(--radius-lg)' }}
          >
            <div className="spinner" style={{ margin: '0 auto 12px' }} />
            <p className="text-muted text-sm">
              {selectedGame
                ? `Host selected ${selectedGame.emoji} ${selectedGame.name} — waiting to start...`
                : 'Waiting for the host to choose a game...'}
            </p>
          </div>
        )}

        <div className="text-center" style={{ marginTop: 16 }}>
          <button
            type="button"
            className="btn btn-sm btn-secondary"
            id="leave-room-btn"
            onClick={onLeaveRoom}
            disabled={!onLeaveRoom}
          >
            🚪 Leave Room
          </button>
        </div>
        {/* Build stamp — proves which client version this browser is running */}
        <p className="text-center text-xs text-muted" style={{ marginTop: 16, opacity: 0.5 }} title="Client build ID">
          build {BUILD_ID.slice(0, 8)}
        </p>
      </div>
    </div>
  );
}
