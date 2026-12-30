import type { Rect, Vec2 } from "./types.js";

export const PROTOCOL_VERSION = 1 as const;
export const DEFAULT_ROOM = "default";
export const MAX_PLAYERS = 6;
export const MAX_NAME_LENGTH = 16;

export const VIEW: Readonly<Rect> = Object.freeze({
  x: 0,
  y: 0,
  width: 1280,
  height: 720,
});

/** Rectangle Godot de référence, exprimé dans le repère 1280 × 720. */
export const ARENA: Readonly<Rect> = Object.freeze({
  x: 36,
  y: 96,
  width: 1208,
  height: 560,
});

export const PLAYER_RADIUS = 18;
export const PLAYER_SPEED = 270;
export const BOOMERANG_RADIUS = 13;
export const OUTBOUND_SPEED = 650;
export const RETURN_SPEED = 720;
export const MAX_BOOMERANG_DISTANCE = 430;
export const BOOMERANG_SPAWN_OFFSET = 30;
export const BOOMERANG_CATCH_DISTANCE = 30;
export const TARGET_RADIUS = 18;
export const TARGET_POINTS = 100;
export const TARGET_COUNT = 8;

export const SIMULATION_RATE = 60;
export const INPUT_RATE = 30;
export const SNAPSHOT_RATE = 20;
export const INPUT_TIMEOUT_SECONDS = 0.5;
export const WAVE_REST_DELAY_SECONDS = 1;
export const ROUND_REST_DELAY_SECONDS = 3;
export const ROUND_START_INVULNERABILITY_SECONDS = 0.8;

export const TARGET_LAYOUT: readonly Readonly<Vec2>[] = Object.freeze([
  { x: 0.16, y: 0.22 },
  { x: 0.5, y: 0.16 },
  { x: 0.84, y: 0.24 },
  { x: 0.2, y: 0.74 },
  { x: 0.5, y: 0.58 },
  { x: 0.8, y: 0.76 },
  { x: 0.34, y: 0.42 },
  { x: 0.66, y: 0.4 },
]);

export const TARGET_COLORS: readonly string[] = Object.freeze([
  "#ff6b7a",
  "#a68cff",
  "#59d9a6",
  "#ffad40",
]);

export const PLAYER_COLORS: readonly string[] = Object.freeze([
  "#40d1eb",
  "#ff6b7a",
  "#a68cff",
  "#59d9a6",
  "#ffad40",
  "#f2d94e",
]);

export const SPAWNS: readonly Readonly<Vec2>[] = Object.freeze([
  { x: 500, y: 360 },
  { x: 780, y: 360 },
  { x: 640, y: 250 },
  { x: 640, y: 470 },
  { x: 420, y: 360 },
  { x: 860, y: 360 },
]);
