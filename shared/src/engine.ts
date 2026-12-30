import {
  ARENA,
  BOOMERANG_CATCH_DISTANCE,
  BOOMERANG_RADIUS,
  BOOMERANG_SPAWN_OFFSET,
  INPUT_TIMEOUT_SECONDS,
  MAX_BOOMERANG_DISTANCE,
  MAX_NAME_LENGTH,
  MAX_PLAYERS,
  OUTBOUND_SPEED,
  PLAYER_COLORS,
  PLAYER_RADIUS,
  PLAYER_SPEED,
  RETURN_SPEED,
  ROUND_REST_DELAY_SECONDS,
  ROUND_START_INVULNERABILITY_SECONDS,
  SPAWNS,
  TARGET_COLORS,
  TARGET_LAYOUT,
  TARGET_POINTS,
  TARGET_RADIUS,
  WAVE_REST_DELAY_SECONDS,
} from "./constants.js";
import {
  clampToArena,
  isFiniteVec2,
  limitVector,
  normalizeVector,
  pointInExpandedArena,
  segmentHitsCircle,
} from "./math.js";
import type {
  BoomerangSnapshot,
  BoomerangState,
  EngineOptions,
  GameEvent,
  GameMode,
  GamePhase,
  GameSnapshot,
  PlayerSnapshot,
  TargetSnapshot,
  Vec2,
} from "./types.js";

interface Boomerang {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  rotation: number;
  state: BoomerangState;
  distance: number;
  hitTargets: Set<number>;
  hitPlayers: Set<string>;
}

interface Player {
  id: string;
  slot: number;
  name: string;
  color: string;
  x: number;
  y: number;
  aim: Vec2;
  move: Vec2;
  inputAge: number;
  score: number;
  kills: number;
  alive: boolean;
  invulnerable: number;
  boomerang: Boomerang;
}

interface Target {
  id: number;
  x: number;
  y: number;
  color: string;
  active: boolean;
}

const ZERO: Vec2 = { x: 0, y: 0 };
const RIGHT: Vec2 = { x: 1, y: 0 };

function cleanName(name: string, slot: number): string {
  const cleaned = name
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_NAME_LENGTH);
  return cleaned.length > 0 ? cleaned : `Joueur ${slot + 1}`;
}

function rounded(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function freshBoomerang(x: number, y: number): Boomerang {
  return {
    active: false,
    x,
    y,
    vx: 0,
    vy: 0,
    rotation: 0,
    state: "idle",
    distance: 0,
    hitTargets: new Set<number>(),
    hitPlayers: new Set<string>(),
  };
}

function resetBoomerang(boomerang: Boomerang, x: number, y: number): void {
  boomerang.active = false;
  boomerang.x = x;
  boomerang.y = y;
  boomerang.vx = 0;
  boomerang.vy = 0;
  boomerang.rotation = 0;
  boomerang.state = "idle";
  boomerang.distance = 0;
  boomerang.hitTargets.clear();
  boomerang.hitPlayers.clear();
}

function deactivateBoomerang(boomerang: Boomerang): void {
  boomerang.active = false;
  boomerang.vx = 0;
  boomerang.vy = 0;
  boomerang.state = "idle";
}

/**
 * Moteur pur, sans API navigateur ou Node.js.
 * Le serveur l'exécute à 60 Hz ; le client solo utilise le même pas de temps.
 */
export class GameEngine {
  readonly mode: GameMode;

  private readonly players = new Map<string, Player>();
  private targets: Target[] = [];
  private phase: GamePhase;
  private round: number;
  private wave = 1;
  private tickCount = 0;
  private winnerId: string | null = null;
  private events: GameEvent[] = [];
  private waveTimer = -1;
  private roundTimer = 0;
  private nextPlayerNumber = 1;
  private readonly random: () => number;
  private readonly roundStartInvulnerability: number;
  private readonly roundRestDelay: number;

  constructor(options: EngineOptions) {
    this.mode = options.mode;
    this.random = options.random ?? Math.random;
    this.roundStartInvulnerability = Math.max(
      0,
      options.roundStartInvulnerabilitySeconds ?? ROUND_START_INVULNERABILITY_SECONDS,
    );
    this.roundRestDelay = Math.max(
      0,
      options.roundRestDelaySeconds ?? ROUND_REST_DELAY_SECONDS,
    );
    this.phase = options.mode === "solo" ? "playing" : "waiting";
    this.round = options.mode === "solo" ? 1 : 0;

    if (options.mode === "solo") {
      this.addPlayer(options.playerName ?? "Joueur", options.playerId ?? "solo");
      this.startSoloState();
    }
  }

  /** Ajoute un joueur et retourne son identifiant autoritaire. */
  addPlayer(name: string, requestedId?: string): string {
    if (this.mode === "solo" && this.players.size >= 1) {
      throw new Error("soloFull");
    }
    if (this.mode === "online" && this.players.size >= MAX_PLAYERS) {
      throw new Error("roomFull");
    }

    let id = requestedId?.trim();
    if (!id) {
      do {
        id = `p${this.nextPlayerNumber}`;
        this.nextPlayerNumber += 1;
      } while (this.players.has(id));
    } else if (this.players.has(id)) {
      throw new Error("playerExists");
    }

    const usedSlots = new Set([...this.players.values()].map((player) => player.slot));
    let slot = 0;
    while (usedSlots.has(slot)) {
      slot += 1;
    }
    const spawn = SPAWNS[slot % SPAWNS.length];
    const player: Player = {
      id,
      slot,
      name: cleanName(name, slot),
      color: PLAYER_COLORS[slot % PLAYER_COLORS.length],
      x: spawn.x,
      y: spawn.y,
      aim: { ...RIGHT },
      move: { ...ZERO },
      inputAge: 0,
      score: 0,
      kills: 0,
      // Un nouveau joueur en cours de round attend le round suivant.
      alive: this.mode === "solo" || this.phase === "waiting",
      invulnerable: 0,
      boomerang: freshBoomerang(spawn.x, spawn.y),
    };
    this.players.set(id, player);
    this.events.push({ type: "playerJoined", playerId: id, name: player.name });

    if (this.mode === "online" && this.phase === "waiting" && this.players.size >= 2) {
      this.startRound();
    }
    return id;
  }

  removePlayer(id: string): void {
    const player = this.players.get(id);
    if (!player) {
      return;
    }
    this.players.delete(id);
    this.events.push({ type: "playerLeft", playerId: id, name: player.name });

    if (this.mode !== "online") {
      return;
    }
    if (this.players.size === 0) {
      this.phase = "waiting";
      this.winnerId = null;
      this.roundTimer = 0;
    } else if (this.phase === "playing") {
      this.checkRoundEnd();
    }
  }

  setInput(id: string, move: Vec2, aim: Vec2): void {
    const player = this.players.get(id);
    if (!player) {
      return;
    }
    player.move = isFiniteVec2(move) ? limitVector(move) : { ...ZERO };
    if (isFiniteVec2(aim) && Math.hypot(aim.x, aim.y) > 0.000001) {
      player.aim = normalizeVector(aim, player.aim);
    }
    player.inputAge = 0;
  }

  throwBoomerang(id: string, aim?: Vec2): boolean {
    const player = this.players.get(id);
    if (!player || !player.alive || this.phase !== "playing" || player.boomerang.active) {
      return false;
    }

    const direction =
      aim && isFiniteVec2(aim) && Math.hypot(aim.x, aim.y) > 0.000001
        ? normalizeVector(aim, player.aim)
        : { ...player.aim };
    player.aim = direction;
    const origin = clampToArena(
      {
        x: player.x + direction.x * BOOMERANG_SPAWN_OFFSET,
        y: player.y + direction.y * BOOMERANG_SPAWN_OFFSET,
      },
      BOOMERANG_RADIUS,
    );
    const boomerang = player.boomerang;
    boomerang.active = true;
    boomerang.x = origin.x;
    boomerang.y = origin.y;
    boomerang.vx = direction.x * OUTBOUND_SPEED;
    boomerang.vy = direction.y * OUTBOUND_SPEED;
    boomerang.rotation = 0;
    boomerang.state = "outbound";
    boomerang.distance = 0;
    boomerang.hitTargets.clear();
    boomerang.hitPlayers.clear();
    this.events.push({ type: "throw", playerId: id });
    return true;
  }

  /** Avance la simulation d’un pas. Le serveur appelle cette méthode à 60 Hz. */
  tick(deltaSeconds: number): void {
    const delta = Math.min(Math.max(deltaSeconds, 0), 0.1);
    this.tickCount += 1;

    for (const player of this.players.values()) {
      player.inputAge += delta;
      if (player.inputAge > INPUT_TIMEOUT_SECONDS) {
        player.move = { ...ZERO };
      }
      player.invulnerable = Math.max(0, player.invulnerable - delta);
    }

    if (this.mode === "solo") {
      this.updateSolo(delta);
    } else {
      this.updateOnline(delta);
    }
  }

  reset(): void {
    if (this.mode !== "solo") {
      return;
    }
    for (const player of this.players.values()) {
      player.score = 0;
      player.kills = 0;
    }
    this.events = [];
    this.startSoloState();
  }

  drainEvents(): GameEvent[] {
    return this.events.splice(0, this.events.length);
  }

  snapshot(): GameSnapshot {
    const players: PlayerSnapshot[] = [...this.players.values()].map((player) => ({
      id: player.id,
      name: player.name,
      x: rounded(player.x),
      y: rounded(player.y),
      aim: { x: rounded(player.aim.x), y: rounded(player.aim.y) },
      color: player.color,
      score: player.score,
      kills: player.kills,
      alive: player.alive,
      invulnerable: rounded(player.invulnerable),
    }));
    const boomerangs: BoomerangSnapshot[] = [...this.players.values()].map((player) => ({
      owner: player.id,
      x: rounded(player.boomerang.x),
      y: rounded(player.boomerang.y),
      rotation: rounded(player.boomerang.rotation),
      state: player.boomerang.state,
      active: player.boomerang.active,
    }));
    const targets: TargetSnapshot[] = this.targets.map((target) => ({
      id: target.id,
      x: rounded(target.x),
      y: rounded(target.y),
      color: target.color,
      active: target.active,
      radius: TARGET_RADIUS,
    }));

    return {
      mode: this.mode,
      phase: this.phase,
      tick: this.tickCount,
      round: this.round,
      wave: this.wave,
      players,
      boomerangs,
      targets,
      winnerId: this.winnerId,
    };
  }

  private startSoloState(): void {
    this.phase = "playing";
    this.round = 1;
    this.wave = 1;
    this.winnerId = null;
    this.waveTimer = -1;
    this.roundTimer = 0;
    this.targets = [];

    const player = this.players.values().next().value as Player | undefined;
    if (player) {
      player.x = ARENA.x + ARENA.width / 2;
      player.y = ARENA.y + ARENA.height / 2;
      player.aim = { ...RIGHT };
      player.move = { ...ZERO };
      player.inputAge = 0;
      player.alive = true;
      player.invulnerable = 0;
      resetBoomerang(player.boomerang, player.x, player.y);
    }
    this.spawnTargets();
  }

  private startRound(): void {
    this.round += 1;
    this.phase = "playing";
    this.winnerId = null;
    this.roundTimer = 0;
    this.targets = [];

    for (const player of this.players.values()) {
      const spawn = SPAWNS[player.slot % SPAWNS.length];
      player.x = spawn.x;
      player.y = spawn.y;
      player.aim = { ...RIGHT };
      player.move = { ...ZERO };
      player.inputAge = 0;
      player.alive = true;
      player.invulnerable = this.roundStartInvulnerability;
      resetBoomerang(player.boomerang, spawn.x, spawn.y);
    }
    this.events.push({ type: "roundStart", round: this.round });
  }

  private updateSolo(delta: number): void {
    for (const player of this.players.values()) {
      if (!player.alive) {
        continue;
      }
      this.updatePlayer(player, delta);
      this.updateBoomerang(player, delta);
    }

    if (this.targets.length > 0 && this.targets.every((target) => !target.active)) {
      if (this.waveTimer < 0) {
        this.waveTimer = WAVE_REST_DELAY_SECONDS;
      }
    }

    if (this.waveTimer >= 0) {
      this.waveTimer -= delta;
      if (this.waveTimer <= 0) {
        this.wave += 1;
        this.waveTimer = -1;
        this.spawnTargets();
        this.events.push({ type: "wave", wave: this.wave });
      }
    }
  }

  private updateOnline(delta: number): void {
    if (this.phase === "waiting") {
      if (this.players.size >= 2) {
        this.startRound();
      }
      return;
    }

    if (this.phase === "roundOver") {
      this.roundTimer -= delta;
      if (this.roundTimer <= 0) {
        if (this.players.size >= 2) {
          this.startRound();
        } else {
          this.phase = "waiting";
          this.winnerId = null;
          for (const player of this.players.values()) {
            player.alive = true;
            resetBoomerang(player.boomerang, player.x, player.y);
          }
        }
      }
      return;
    }

    for (const player of this.players.values()) {
      if (!player.alive) {
        continue;
      }
      this.updatePlayer(player, delta);
      this.updateBoomerang(player, delta);
    }
    this.checkRoundEnd();
  }

  private updatePlayer(player: Player, delta: number): void {
    const next = {
      x: player.x + player.move.x * PLAYER_SPEED * delta,
      y: player.y + player.move.y * PLAYER_SPEED * delta,
    };
    const clamped = clampToArena(next, PLAYER_RADIUS);
    player.x = clamped.x;
    player.y = clamped.y;
  }

  private updateBoomerang(player: Player, delta: number): void {
    const boomerang = player.boomerang;
    if (!boomerang.active) {
      return;
    }

    const previous = { x: boomerang.x, y: boomerang.y };
    if (boomerang.state === "outbound") {
      boomerang.x += boomerang.vx * delta;
      boomerang.y += boomerang.vy * delta;
      boomerang.distance += Math.hypot(boomerang.vx, boomerang.vy) * delta;
      boomerang.rotation += delta * 14;
      if (
        boomerang.distance >= MAX_BOOMERANG_DISTANCE ||
        !pointInExpandedArena(boomerang)
      ) {
        boomerang.state = "returning";
      }
    } else if (boomerang.state === "returning") {
      const toPlayer = { x: player.x - boomerang.x, y: player.y - boomerang.y };
      const distance = Math.hypot(toPlayer.x, toPlayer.y);
      if (distance <= BOOMERANG_CATCH_DISTANCE) {
        deactivateBoomerang(boomerang);
        return;
      }
      const direction = normalizeVector(toPlayer, RIGHT);
      boomerang.vx = direction.x * RETURN_SPEED;
      boomerang.vy = direction.y * RETURN_SPEED;
      boomerang.x += boomerang.vx * delta;
      boomerang.y += boomerang.vy * delta;
      boomerang.rotation += delta * 18;
    }

    const current = { x: boomerang.x, y: boomerang.y };
    if (this.mode === "solo") {
      this.checkTargetCollisions(player, previous, current);
    } else {
      this.checkPlayerCollisions(player, previous, current);
    }
  }

  private checkTargetCollisions(player: Player, start: Vec2, end: Vec2): void {
    const boomerang = player.boomerang;
    for (const target of this.targets) {
      if (!target.active || boomerang.hitTargets.has(target.id)) {
        continue;
      }
      if (
        segmentHitsCircle(start, end, target, TARGET_RADIUS + BOOMERANG_RADIUS)
      ) {
        target.active = false;
        boomerang.hitTargets.add(target.id);
        player.score += TARGET_POINTS;
        this.events.push({
          type: "targetHit",
          playerId: player.id,
          targetId: target.id,
          points: TARGET_POINTS,
        });
      }
    }
  }

  private checkPlayerCollisions(owner: Player, start: Vec2, end: Vec2): void {
    const boomerang = owner.boomerang;
    for (const other of this.players.values()) {
      if (
        other.id === owner.id ||
        !other.alive ||
        other.invulnerable > 0 ||
        boomerang.hitPlayers.has(other.id)
      ) {
        continue;
      }
      if (
        segmentHitsCircle(
          start,
          end,
          other,
          PLAYER_RADIUS + BOOMERANG_RADIUS,
        )
      ) {
        boomerang.hitPlayers.add(other.id);
        other.alive = false;
        other.invulnerable = 0;
        deactivateBoomerang(other.boomerang);
        owner.kills += 1;
        this.events.push({
          type: "playerEliminated",
          playerId: other.id,
          killerId: owner.id,
        });
      }
    }
  }

  private checkRoundEnd(): void {
    if (this.phase !== "playing") {
      return;
    }
    const alive = [...this.players.values()].filter((player) => player.alive);
    if (alive.length > 1) {
      return;
    }
    if (this.players.size === 0) {
      this.phase = "waiting";
      this.winnerId = null;
      return;
    }

    const winner = alive[0] ?? null;
    if (winner) {
      winner.score += 1;
    }
    this.winnerId = winner?.id ?? null;
    this.phase = "roundOver";
    this.roundTimer = this.roundRestDelay;
    for (const player of this.players.values()) {
      deactivateBoomerang(player.boomerang);
    }
    this.events.push({
      type: "roundOver",
      round: this.round,
      winnerId: this.winnerId,
    });
  }

  private spawnTargets(): void {
    // Les IDs des cibles sont réutilisés à chaque vague : un boomerang encore
    // en vol doit pouvoir les toucher à nouveau.
    for (const player of this.players.values()) {
      player.boomerang.hitTargets.clear();
    }
    this.targets = TARGET_LAYOUT.map((normalized, index) => {
      const jitter =
        this.wave > 1
          ? { x: this.random() * 48 - 24, y: this.random() * 48 - 24 }
          : { x: 0, y: 0 };
      const point = clampToArena(
        {
          x: ARENA.x + normalized.x * ARENA.width + jitter.x,
          y: ARENA.y + normalized.y * ARENA.height + jitter.y,
        },
        30,
      );
      return {
        id: index,
        x: point.x,
        y: point.y,
        color: TARGET_COLORS[index % TARGET_COLORS.length],
        active: true,
      };
    });
  }
}
