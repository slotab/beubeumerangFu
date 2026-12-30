import type { BoomerangSnapshot, GameSnapshot, PlayerSnapshot, TargetSnapshot, Vec2 } from "@beumerang/shared";

const SNAPSHOT_INTERVAL_MS = 50;

function lerp(start: number, end: number, amount: number): number {
  return start + (end - start) * amount;
}

function lerpPoint(start: Vec2, end: Vec2, amount: number): Vec2 {
  return { x: lerp(start.x, end.x, amount), y: lerp(start.y, end.y, amount) };
}

function interpolatePlayers(
  previous: PlayerSnapshot[],
  current: PlayerSnapshot[],
  amount: number,
): PlayerSnapshot[] {
  return current.map((player) => {
    const old = previous.find((candidate) => candidate.id === player.id);
    if (!old) {
      return player;
    }
    const point = lerpPoint(old, player, amount);
    return { ...player, x: point.x, y: point.y };
  });
}

function interpolateBoomerangs(
  previous: BoomerangSnapshot[],
  current: BoomerangSnapshot[],
  amount: number,
): BoomerangSnapshot[] {
  return current.map((boomerang) => {
    const old = previous.find((candidate) => candidate.owner === boomerang.owner);
    if (!old) {
      return boomerang;
    }
    const point = lerpPoint(old, boomerang, amount);
    return { ...boomerang, x: point.x, y: point.y };
  });
}

function interpolateTargets(
  previous: TargetSnapshot[],
  current: TargetSnapshot[],
  amount: number,
): TargetSnapshot[] {
  return current.map((target) => {
    const old = previous.find((candidate) => candidate.id === target.id);
    if (!old) {
      return target;
    }
    const point = lerpPoint(old, target, amount);
    return { ...target, x: point.x, y: point.y };
  });
}

/** Interpole entre deux snapshots sans prédiction client complète. */
export class SnapshotInterpolator {
  private previous: GameSnapshot | null = null;
  private current: GameSnapshot | null = null;
  private receivedAt = 0;

  push(snapshot: GameSnapshot, receivedAt = Date.now()): void {
    const discontinuous =
      this.current !== null &&
      (this.current.round !== snapshot.round ||
        this.current.wave !== snapshot.wave ||
        this.current.mode !== snapshot.mode);
    this.previous = discontinuous ? null : this.current;
    this.current = snapshot;
    this.receivedAt = receivedAt;
  }

  get(now = Date.now()): GameSnapshot | null {
    if (!this.current) {
      return null;
    }
    if (!this.previous) {
      return this.current;
    }
    const amount = Math.min(1, Math.max(0, (now - this.receivedAt) / SNAPSHOT_INTERVAL_MS));
    return {
      ...this.current,
      players: interpolatePlayers(this.previous.players, this.current.players, amount),
      boomerangs: interpolateBoomerangs(
        this.previous.boomerangs,
        this.current.boomerangs,
        amount,
      ),
      targets: interpolateTargets(this.previous.targets, this.current.targets, amount),
    };
  }
}
