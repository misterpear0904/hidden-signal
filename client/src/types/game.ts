// Shared game types for Hidden Signal

export type GamePhase =
  | 'lobby'
  | 'role-reveal'
  | 'signal'
  | 'discuss'
  | 'guess'
  | 'reveal'
  | 'end'
  | 'chroma-play'
  | 'chroma-reveal'
  | 'territory-turn'
  | 'territory-reveal'
  | 'blend-word'
  | 'blend-vote'
  | 'blend-guess'
  | 'blend-reveal'
  | 'liar-bid'
  | 'liar-reveal'
  | 'bluff-bet'
  | 'bluff-reveal'
  | 'zero-hour-play'
  | 'zero-hour-reveal'
  | 'critical-mass-play'
  | 'critical-mass-reveal'
  | 'dead-drop-bluff'
  | 'dead-drop-pick'
  | 'dead-drop-reveal'
  | 'missile-command-build'
  | 'missile-command-play'
  | 'missile-command-end';

export interface ChromaOptions {
  difficulty: 'easy' | 'medium' | 'hard';
  playerDifficulties: Record<string, 'easy' | 'medium' | 'hard'>;
  fairPoints: boolean;
  extremeMode: boolean;
  colorShift?: 'small' | 'medium' | 'large';
}

export interface TerritoryOptions {
  extremeMode: boolean;
}

export interface LiarOptions {
  extremeMode: boolean;
}

// ─── Zero Hour Types ──────────────────────────────────────
export interface ZeroHourOptions {
  extremeMode: boolean;
}

export interface ZeroHourPulse {
  id: string;
  at: number;
}

export interface ZeroHourPlayerResult {
  playerId: string;
  playerName: string;
  lockedDisplayMs: number | null;
  realElapsedMs: number | null;
  diffMs: number | null;
  busted: boolean;
  timedOut: boolean;
  winner: boolean;
  bullseye: boolean;
  close: boolean;
  earlySafe: boolean;
  usedFakePulse: boolean;
  points: number;
}

export interface ZeroHourState {
  round: number;
  targetMs: number;
  blackoutAtMs: number;
  startedAt: number;
  realTargetMs: number | null;
  roundEndsAt: number;
  extremeMode: boolean;
  tempoMode: 'linear' | 'fast' | 'slow' | 'accel';
  v0: number;
  accel: number;
  pulses: ZeroHourPulse[];
  myLocked: boolean;
  myPulseUsed: boolean;
  realLockCount: number | null;
  results: ZeroHourPlayerResult[] | null;
}

// ─── Critical Mass Types ──────────────────────────────────
export interface CriticalMassOptions {
  extremeMode: boolean;
}

export interface CriticalMassCell {
  owner: string | null;
  count: number;
}

export interface CriticalMassClash {
  row: number;
  col: number;
  playerIds: string[];
}

export interface CriticalMassWaveEntry {
  row: number;
  col: number;
  owner: string;
}

export interface CriticalMassState {
  rows: number;
  cols: number;
  extremeMode: boolean;
  volatileCells: Array<[number, number]>;
  grid: CriticalMassCell[][];
  turnOrder: string[];
  currentTurnId: string | null;
  round: number;
  maxRounds: number;
  eliminatedOrder: string[];
  orbCounts: Record<string, number>;
  cellCounts: Record<string, number>;
  submittedIds: string[];
  myMove: { row: number; col: number } | null;
  lastClashes: CriticalMassClash[];
  lastChainSteps: CriticalMassWaveEntry[][];
  lastMoveInfo: {
    simultaneous: boolean;
    playerId?: string;
    row?: number;
    col?: number;
    placedCount?: number;
    clashCount?: number;
    waves: number;
  } | null;
  biggestChain: number;
  winnerIds: string[] | null;
  winReason: 'last_standing' | 'max_rounds' | null;
  points: Record<string, number>;
}

// ─── Dead Drop Types ──────────────────────────────────────
export interface DeadDropOptions {
  extremeMode: boolean;
}

export interface DeadDropVault {
  id: string;
  label: string;
  icon: string;
  mystery: boolean;
  value: number | null;
  isBomb: boolean;
}

export interface DeadDropBluff {
  vaultId: string | null;
  ready: boolean;
}

export interface DeadDropPick {
  vaultId: string;
  action: 'loot' | 'trap';
}

export interface DeadDropVaultOutcome {
  vaultId: string;
  status: 'empty' | 'uncontested' | 'clash' | 'trapped' | 'jammed' | 'trap-missed';
  looters: string[];
  trappers: string[];
  awards: Record<string, number>;
}

export interface DeadDropState {
  round: number;
  extremeMode: boolean;
  playerCount: number;
  vaults: DeadDropVault[];
  bluffs: Record<string, DeadDropBluff>;
  submittedIds: string[];
  myPick: DeadDropPick | null;
  picks: Record<string, DeadDropPick> | null;
  trapsRemaining: Record<string, number | null>;
  canTrap: boolean;
  outcomes: DeadDropVaultOutcome[] | null;
  points: Record<string, number>;
  bluffVerdicts: Record<string, 'truth' | 'lie' | 'silent'>;
}

export interface TerritoryShotEvent {
  id: string;
  playerId: string;
  playerName: string;
  team: 'red' | 'blue';
  col: number;
  timestamp: number;
  delta: number;
}

export interface ChromaSolver {
  playerId: string;
  playerName: string;
  points: number;
}

export interface ChromaRoundState {
  targetTileIndex: number;
  baseGradient: [string, string];
  targetGradient: [string, string];
  roundWinnerId: string | null;
  roundWinnerName: string | null;
  pointsAwarded: number;
  shiftDurationSec: number;
  roundEndsAt?: number | null;
  seed: number;
  // 10s race after first finder: others can solve for half points
  raceEndAt: number | null;
  firstFinderId: string | null;
  firstFinderName: string | null;
  firstFinderPoints: number;
  solvers: ChromaSolver[];
}

export interface TerritoryColumnResolution {
  col: number;
  redPicks: string[];   // player names
  bluePicks: string[];  // player names
  oldFrontier: number;
  newFrontier: number;
  defenderAdvantageApplied: 'red' | 'blue' | null;
  clashResult: string;  // descriptive message
}

export interface TerritoryBonusSquare {
  row: number;
  col: number;
  initialTeam: 'red' | 'blue';
}

export interface TerritoryMine {
  playerId: string;
  playerName: string;
  team: 'red' | 'blue';
  row: number;
  col: number;
  placedAt: number;
}

export interface TerritoryMineExplosion {
  id: string;
  minePlayerId: string;
  minePlayerName: string;
  team: 'red' | 'blue';
  row: number;
  col: number;
  timestamp: number;
  affectedCols: number[];
  destroyedMines?: Array<{ playerId: string; playerName: string; team: 'red' | 'blue'; row: number; col: number }>;
  message: string;
}

export interface TerritoryGameState {
  teams: {
    red: string[];  // player IDs
    blue: string[]; // player IDs
  };
  board: number[]; // 10 elements: frontier row index for Red (0 to 9 or 0 to 19).
  extremeMode?: boolean;
  boardHeight?: number; // 10 or 20
  bonusSquares?: TerritoryBonusSquare[];
  mines?: Record<string, TerritoryMine>; // playerId -> mine
  recentExplosions?: TerritoryMineExplosion[];
  energy?: Record<string, { shots: number; nextChargeTime: number | null; lastChargeMs: number; chargeIntervalMs?: number }>;
  recentShots?: TerritoryShotEvent[];
  submittedPicks: Record<string, number>; // playerId -> col (0..9)
  lastResolutions: TerritoryColumnResolution[] | null;
  turnHistory: Array<{ turn: number; resolutions: TerritoryColumnResolution[] }>;
  winnerTeam: 'red' | 'blue' | null;
  turn: number;
}

// ─── Missile Command Types ────────────────────────────────

export type MissileBuildingType = 'economy' | 'shield' | 'shield_heavy' | 'healer' | 'launcher' | 'core';
export type MissileLauncherType = 'single' | 'scatter';
export type PlayerSide = 'top' | 'bottom';

export interface MissileBuilding {
  id: string;
  type: MissileBuildingType;
  side: PlayerSide;
  gx: number;       // grid column 0..gridCols-1
  gy: number;       // grid row 0..gridRows-1
  level: number;    // 1-5
  ownerId: string;  // player ID
  hp?: number;
  maxHp?: number;
  
  // Economy building
  incomePerSec?: number;
  
  // Shield generator (Manhattan coverage: shieldTiles range)
  shieldHp?: number;
  maxShieldHp?: number;
  shieldTiles?: number; // aura radius (Manhattan): 3 for shield, 2 for shield_heavy
  
  // Healer (Manhattan coverage: healerTiles range, one shield at a time)
  healPerSec?: number;
  healTargetId?: string | null;
  
  // Launcher (bankable stockpile, max 3 — firing launches the whole volley)
  launcherType?: MissileLauncherType;
  missileCost?: number;
  missileDamage?: number;
  blast?: number; // blast tiles (Manhattan radius)
  missileSpeed?: number;
  stock?: number;
  maxStock?: number;
  loadingUntil?: number; // timestamp — a missile finishes building at this time
  autobuild?: boolean; // legacy flag — always true now (auto-load has no toggle)
  cooldownMs?: number;
  lastFiredAt?: number;
  
  // Core
  coreHp?: number;
  maxCoreHp?: number;
  coreRegenPerSec?: number;
}

export interface MissileInFlight {
  id: string;
  ownerId: string;
  launcherId: string | null; // null for desperation / supply barrage launches
  launcherType: MissileLauncherType;
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  targetGx: number;
  targetGy: number;
  currentX: number;
  currentY: number;
  damage: number;
  blast: number;
  speed: number; // normalized units per second
  createdAt: number;
  deployAt?: number; // volley stagger — missile holds at launcher until this time
  lane?: number; // visual spread lane (-2..2), display only
  desperation?: boolean; // one-time comeback warhead — rendered distinctly
  pierce?: number; // fraction of damage bypassing shield pools
  // For cluster missiles
  subMissiles?: Array<{ gx: number; gy: number; x: number; y: number; damage: number }>;
}

export interface ConstructionSite {
  id: string;
  kind: 'build' | 'upgrade' | 'sell';
  type: MissileBuildingType;
  launcherType?: MissileLauncherType;
  side: PlayerSide;
  gx: number;
  gy: number;
  ownerId: string;
  targetLevel?: number; // absent for pending sells
  completeAt: number;
  upgradeOf?: string; // building id, when kind === 'upgrade'
  sellOf?: string; // building id, when kind === 'sell'
  refund?: number; // credits paid out when kind === 'sell' completes
}

export interface MissileRubble {
  id: string;
  side: PlayerSide;
  gx: number;
  gy: number;
  ownerId: string;
  type: MissileBuildingType; // what stood here — rebuild restores this instantly
  launcherType?: MissileLauncherType;
  createdAt: number;
}

export interface MissilePlayerStats {
  damageDealt: number;
  shieldAbsorbedByEnemy: number;
  shieldBlocked: number;
  structureDamage: number;
  coreDamage: number;
  missilesLaunched: number;
  volleys: number;
  buildingsBuilt: number;
  buildingsLost: number;
  buildingsDestroyed: number;
  buildingsSold: number;
  incomeEconomy: number;
  incomeCore: number;
  incomeSupply: number;
  supplyClaims: number;
  shieldHealed: number;
}

export interface MissileCommandState {
  sides: { top: string; bottom: string };
  gridCols: number;
  gridRows: number;
  shieldTiles: number;
  healerTiles: number;
  coreIncomePerSec?: number;
  buildings: Record<string, MissileBuilding>;
  pending: Record<string, ConstructionSite>;
  // Rubble from destroyed buildings. Tap your own to rebuild instantly
  // (same type, level 1, half cost) or build something else over it.
  rubble?: Record<string, MissileRubble>;
  missiles: MissileInFlight[];
  keepFire?: Record<string, KeepFireLock | null>;
  desperation?: Record<string, { unlocked: boolean; used: boolean }>;
  resources: Record<string, number>;
  gameStartTime: number;
  gameEndTime?: number | null;
  stats?: Record<string, MissilePlayerStats>;
  // Income-rate history for the post-game chart (score screen only — the
  // server withholds it during live play so it can't leak through fog).
  // samples: [secondsSinceStart, topIncomePerSec, bottomIncomePerSec].
  incomeHistory?: { samples: Array<[number, number, number]>; lastSampleAt?: number } | null;
  lastEconomyTick: number;
  winnerId: string | null;
  winReason: 'core_destroyed' | 'draw' | 'timeout' | null;
  fogOfWar: boolean;
  fogHistory: boolean;
  supplyShipEnabled?: boolean;
  supplyShip?: { id: string; dir: number; fromX: number; toX: number; y: number; startAt: number; endAt: number } | null;
  buildSurge?: Record<string, number>; // playerId -> ms timestamp a 2x build-speed window expires
  lastSupply?: { ownerId: string; kind: string; detail: Record<string, number>; at: number } | null;
  exploredTiles?: Record<string, Record<string, number>>; // playerId -> tileKey -> expiresAt (0 = permanent)
}

export interface MissileBuildAction {
  buildingType: MissileBuildingType;
  launcherType?: MissileLauncherType;
  gx: number;
  gy: number;
}

export interface MissileUpgradeAction {
  buildingId: string;
}

export interface MissileLaunchAction {
  launcherId: string;
  targetGx: number;
  targetGy: number;
}

export interface MissileTypeLaunchAction {
  launcherType: MissileLauncherType;
  targetGx: number;
  targetGy: number;
}

export interface MissileLoadAction {
  launcherId: string;
}

// A locked "keep firing" target. While set, every missile that finishes
// loading is auto-launched at (targetGx, targetGy) by the server tick.
export interface KeepFireLock {
  targetGx: number;
  targetGy: number;
  launcherType: MissileLauncherType;
  since: number;
}

export interface MissileKeepFireAction {
  armed: boolean;
  targetGx?: number;
  targetGy?: number;
  launcherType?: MissileLauncherType;
}

export interface MissileDesperationAction {
  targetGx: number;
  targetGy: number;
}

export interface MissileCommandOptions {
  startingResources: number;
  fogOfWar: boolean;
  fogHistory: boolean;
  supplyShip: boolean;
  aiOpponent?: boolean;
  aiDifficulty?: 'easy' | 'hard' | 'cheater';
  aiType?: 'aggressive' | 'defensive' | 'balanced' | 'economic';
}

export interface Player {
  id: string;
  name: string;
  score: number;
  isHost: boolean;
  connected: boolean;
}

export interface RoleData {
  playerId: string;
  role: 'hidden' | 'neutral';
  secretCode: string | null;
}

export interface Signal {
  playerId: string;
  signal?: string;
  submitted?: boolean; // during signal phase, only submitted flag is shown
}

export interface Guess {
  playerId: string;
  guessedPartnerId?: string;       // for hidden pair
  guessedPlayerId?: string;        // for neutral players (single pick)
}

export interface EndVoteState {
  initiatorId: string;
  initiatorName: string;
  yesIds: string[];                // players who agreed (initiator auto-yes)
  startedAt: number;
}

export interface BlendClue {
  playerId: string;
  word?: string;                   // hidden during word phase (submitted flag only)
}

export interface BlendVote {
  playerId: string;
  targetId: string;
}

export interface BlendGameState {
  category: string;
  secretWord: string | null;       // null for the chameleon until reveal
  amChameleon: boolean;
  chameleonId: string | null;      // null until reveal
  chameleonName: string | null;    // null until reveal
  clues: BlendClue[];
  clueCount: number;
  votes: BlendVote[];              // only at reveal
  voteCount: number;
  accusedId: string | null;        // public once voting resolves
  caught: boolean | null;
  chameleonGuess: string | null;   // only at reveal
  stealSuccess: boolean | null;    // only at reveal
  points: Record<string, number>;  // only at reveal
}

export interface LiarBid {
  playerId: string;
  playerName: string;
  qty: number;
  face: number;
}

export interface LiarGameState {
  dice: Record<string, number[]>;  // only your own hand until reveal
  diceEach: number;
  bids: LiarBid[];
  toActId: string | null;
  starterId: string | null;
  winnerId: string | null;         // only at reveal
  winnerName: string | null;       // only at reveal
  loserId: string | null;          // only at reveal
  timedOutId?: string | null;      // only at reveal (timeout)
  winnerReason?: 'last-bidder' | 'next-in-rotation' | null;
  timeoutBidCount?: number;
  reason: 'liar' | 'exact' | 'timeout' | null;  // only at reveal
  challengedBid: { qty: number; face: number; bidderId: string } | null;
  actualCount: number | null;      // only at reveal
  points: Record<string, number>;  // only at reveal
}

export type BluffAction = 'check' | 'bet' | 'raise' | 'call' | 'fold';

export interface BluffHistoryEntry {
  playerId: string;
  playerName: string;
  action: BluffAction;
}

export interface BluffGameState {
  cards: Record<string, 'Joker' | 'J' | 'Q' | 'K'>;  // only your own card until reveal
  firstId: string | null;
  history: BluffHistoryEntry[];
  toActId: string | null;
  facingBet: boolean;
  betCount: number;   // bets + raises so far (cap forces a call)
  maxRaises: number;
  winnerId: string | null;         // only at reveal
  winnerName: string | null;       // only at reveal
  loserId: string | null;          // only at reveal
  reason: 'showdown' | 'fold' | 'timeout' | null;  // only at reveal
  bluffWin: boolean;
  showdownCards: Record<string, 'Joker' | 'J' | 'Q' | 'K'> | null;  // only at reveal
  points: Record<string, number>;  // only at reveal
}

export interface RoomState {
  serverTime?: number; // server epoch when this full snapshot was serialized
  code: string;
  hostId?: string | null;
  selectedGameId: string;
  chromaOptions: ChromaOptions;
  territoryOptions?: TerritoryOptions;
  liarOptions?: LiarOptions;
  zeroHourOptions?: ZeroHourOptions;
  criticalMassOptions?: CriticalMassOptions;
  deadDropOptions?: DeadDropOptions;
  chromaState: ChromaRoundState | null;
  territoryState: TerritoryGameState | null;
  blendState: BlendGameState | null;
  liarState: LiarGameState | null;
  bluffState: BluffGameState | null;
  zeroHourState: ZeroHourState | null;
  criticalMassState: CriticalMassState | null;
  deadDropState: DeadDropState | null;
  missileCommandState: MissileCommandState | null;
  missileCommandOptions: MissileCommandOptions;
  phase: GamePhase;
  round: number;
  players: Player[];
  signals: Signal[];
  guesses: Guess[];
  hiddenPairIds: string[];
  secretCode: string | null;
  timerEnd: number | null;
  endVote: EndVoteState | null;
  submittedSignalCount: number;
  submittedGuessCount: number;
  totalPlayers: number;
}

export interface RoundRevealData {
  hiddenPairIds: string[];
  secretCode: string;
  roles: RoleData[];
  signals: Signal[];
  guesses: Guess[];
  scoreDeltas: Record<string, number>;
  players: Player[];
}
