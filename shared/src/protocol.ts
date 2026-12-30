import { PROTOCOL_VERSION } from "./constants.js";
import type { GameEvent, GameMode, GameSnapshot, Rect, Vec2 } from "./types.js";

export interface JoinMessage {
  v: typeof PROTOCOL_VERSION;
  type: "join";
  name: string;
  room?: string;
}

export interface InputMessage {
  v: typeof PROTOCOL_VERSION;
  type: "input";
  seq: number;
  move: Vec2;
  aim: Vec2;
}

export interface ThrowMessage {
  v: typeof PROTOCOL_VERSION;
  type: "throw";
  seq: number;
  aim?: Vec2;
}

export interface PingMessage {
  v: typeof PROTOCOL_VERSION;
  type: "ping";
  t: number;
}

export type ClientMessage = JoinMessage | InputMessage | ThrowMessage | PingMessage;

export interface WelcomeMessage {
  v: typeof PROTOCOL_VERSION;
  type: "welcome";
  playerId: string;
  room: string;
  mode: GameMode;
  arena: Rect;
  maxPlayers: number;
}

export interface SnapshotMessage {
  v: typeof PROTOCOL_VERSION;
  type: "snapshot";
  room: string;
  serverTime: number;
  snapshot: GameSnapshot;
}

export interface EventMessage {
  v: typeof PROTOCOL_VERSION;
  type: "event";
  room: string;
  event: GameEvent;
}

export interface PongMessage {
  v: typeof PROTOCOL_VERSION;
  type: "pong";
  t: number;
}

export interface ErrorMessage {
  v: typeof PROTOCOL_VERSION;
  type: "error";
  code: string;
  message: string;
}

export type ServerMessage =
  | WelcomeMessage
  | SnapshotMessage
  | EventMessage
  | PongMessage
  | ErrorMessage;
