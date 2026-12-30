import { ARENA } from "./constants.js";
import type { Rect, Vec2 } from "./types.js";

export function isFiniteVec2(value: unknown): value is Vec2 {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const candidate = value as Partial<Vec2>;
  return Number.isFinite(candidate.x) && Number.isFinite(candidate.y);
}

export function normalizeVector(value: Vec2, fallback: Vec2 = { x: 1, y: 0 }): Vec2 {
  const length = Math.hypot(value.x, value.y);
  if (!Number.isFinite(length) || length < 0.000001) {
    return { ...fallback };
  }
  return { x: value.x / length, y: value.y / length };
}

export function limitVector(value: Vec2): Vec2 {
  const length = Math.hypot(value.x, value.y);
  if (length > 1) {
    return { x: value.x / length, y: value.y / length };
  }
  return { x: value.x, y: value.y };
}

export function clampToArena(
  point: Vec2,
  radius: number,
  arena: Readonly<Rect> = ARENA,
): Vec2 {
  const minimumX = arena.x + radius;
  const maximumX = arena.x + arena.width - radius;
  const minimumY = arena.y + radius;
  const maximumY = arena.y + arena.height - radius;

  if (maximumX < minimumX || maximumY < minimumY) {
    return {
      x: arena.x + arena.width / 2,
      y: arena.y + arena.height / 2,
    };
  }

  return {
    x: Math.min(Math.max(point.x, minimumX), maximumX),
    y: Math.min(Math.max(point.y, minimumY), maximumY),
  };
}

/** Test de collision segment/cercle, utilisé pour éviter les tunnels à 60 Hz. */
export function segmentHitsCircle(
  start: Vec2,
  end: Vec2,
  center: Vec2,
  radius: number,
): boolean {
  const segment = { x: end.x - start.x, y: end.y - start.y };
  const lengthSquared = segment.x * segment.x + segment.y * segment.y;
  let amount = 0;

  if (lengthSquared > 0.0001) {
    amount = Math.min(
      1,
      Math.max(
        0,
        ((center.x - start.x) * segment.x + (center.y - start.y) * segment.y) /
          lengthSquared,
      ),
    );
  }

  const closest = {
    x: start.x + segment.x * amount,
    y: start.y + segment.y * amount,
  };
  return Math.hypot(center.x - closest.x, center.y - closest.y) <= radius;
}

export function pointInExpandedArena(point: Vec2, expansion = 24): boolean {
  return (
    point.x >= ARENA.x - expansion &&
    point.x <= ARENA.x + ARENA.width + expansion &&
    point.y >= ARENA.y - expansion &&
    point.y <= ARENA.y + ARENA.height + expansion
  );
}
