export interface Vec2 {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type GameMode = "solo" | "online";
export type GamePhase = "waiting" | "playing" | "roundOver";
export type BoomerangState = "idle" | "outbound" | "returning";

export interface PlayerSnapshot {
  id: string;
  name: string;
  x: number;
  y: number;
  aim: Vec2;
  color: string;
  /** Nombre de rounds gagnés. */
  score: number;
  /** Nombre d’éliminations PvP. */
  kills: number;
  alive: boolean;
  /** Temps d’invulnérabilité restant, en secondes. */
  invulnerable: number;
}

export interface BoomerangSnapshot {
  owner: string;
  x: number;
  y: number;
  rotation: number;
  state: BoomerangState;
  active: boolean;
}

export interface TargetSnapshot {
  id: number;
  x: number;
  y: number;
  color: string;
  active: boolean;
  radius: number;
}

export interface GameSnapshot {
  mode: GameMode;
  phase: GamePhase;
  tick: number;
  round: number;
  wave: number;
  players: PlayerSnapshot[];
  boomerangs: BoomerangSnapshot[];
  targets: TargetSnapshot[];
  winnerId: string | null;
}

export type GameEvent =
  | { type: "targetHit"; targetId: number; playerId: string; points: number }
  | { type: "wave"; wave: number }
  | { type: "throw"; playerId: string }
  | { type: "playerJoined"; playerId: string; name: string }
  | { type: "playerLeft"; playerId: string; name: string }
  | { type: "playerEliminated"; playerId: string; killerId: string }
  | { type: "roundStart"; round: number }
  | { type: "roundOver"; round: number; winnerId: string | null };

export interface EngineOptions {
  mode: GameMode;
  playerName?: string;
  playerId?: string;
  random?: () => number;
  roundStartInvulnerabilitySeconds?: number;
  roundRestDelaySeconds?: number;
}
