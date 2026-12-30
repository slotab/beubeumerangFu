import Phaser from "phaser";
import {
  ARENA,
  BOOMERANG_RADIUS,
  GameEngine,
  PLAYER_RADIUS,
  VIEW,
  normalizeVector,
  type GameEvent,
  type GameMode,
  type GameSnapshot,
  type Vec2,
} from "@beumerang/shared";
import { SnapshotInterpolator } from "./interpolation.js";
import type { WebSocketClient } from "./network.js";

export interface GameSceneOptions {
  mode: GameMode;
  playerName: string;
  network?: WebSocketClient;
  onExit: () => void;
}

type GameKey =
  | "W"
  | "A"
  | "S"
  | "D"
  | "UP"
  | "DOWN"
  | "LEFT"
  | "RIGHT"
  | "SPACE"
  | "E"
  | "R";
type GameKeys = Partial<Record<GameKey, Phaser.Input.Keyboard.Key>>;

const TEXT_STYLE: Phaser.Types.GameObjects.Text.TextStyle = {
  fontFamily: "monospace",
  fontSize: "22px",
  color: "#f4f7ff",
};

function colorValue(hex: string): number {
  const value = Number.parseInt(hex.replace("#", ""), 16);
  return Number.isFinite(value) ? value : 0xffffff;
}

export class GameScene extends Phaser.Scene {
  private readonly network: WebSocketClient | null;
  private engine: GameEngine | null = null;
  private graphics!: Phaser.GameObjects.Graphics;
  private scoreText!: Phaser.GameObjects.Text;
  private phaseText!: Phaser.GameObjects.Text;
  private messageText!: Phaser.GameObjects.Text;
  private keys: GameKeys = {};
  private readonly labels = new Map<string, Phaser.GameObjects.Text>();
  private readonly interpolator = new SnapshotInterpolator();
  private latestSnapshot: GameSnapshot | null = null;
  private accumulator = 0;
  private inputAccumulator = 0;
  private throwRequested = false;
  private messageTimer = 0;

  constructor(private readonly options: GameSceneOptions) {
    super("game");
    this.network = options.network ?? null;
  }

  create(): void {
    this.cameras.main.setBackgroundColor("#090c13");
    this.graphics = this.add.graphics();
    this.scoreText = this.add.text(36, 24, "", TEXT_STYLE);
    this.phaseText = this.add
      .text(1244, 24, "", { ...TEXT_STYLE, fontSize: "18px" })
      .setOrigin(1, 0);
    this.messageText = this.add
      .text(640, 126, "", {
        ...TEXT_STYLE,
        fontSize: "20px",
        color: "#ffd166",
        align: "center",
      })
      .setOrigin(0.5);
    this.add.text(
      36,
      684,
      "WASD / flèches : déplacer   Souris : viser   Clic / Espace : lancer   Échap : menu",
      { fontFamily: "monospace", fontSize: "16px", color: "#9fb0c8" },
    );

    const keyboard = this.input.keyboard;
    if (keyboard) {
      const codes: Record<GameKey, number> = {
        W: Phaser.Input.Keyboard.KeyCodes.W,
        A: Phaser.Input.Keyboard.KeyCodes.A,
        S: Phaser.Input.Keyboard.KeyCodes.S,
        D: Phaser.Input.Keyboard.KeyCodes.D,
        UP: Phaser.Input.Keyboard.KeyCodes.UP,
        DOWN: Phaser.Input.Keyboard.KeyCodes.DOWN,
        LEFT: Phaser.Input.Keyboard.KeyCodes.LEFT,
        RIGHT: Phaser.Input.Keyboard.KeyCodes.RIGHT,
        SPACE: Phaser.Input.Keyboard.KeyCodes.SPACE,
        E: Phaser.Input.Keyboard.KeyCodes.E,
        R: Phaser.Input.Keyboard.KeyCodes.R,
      };
      for (const [name, code] of Object.entries(codes) as Array<[GameKey, number]>) {
        this.keys[name] = keyboard.addKey(code);
      }
      keyboard.on("keydown-ESC", () => this.options.onExit());
    }
    this.input.on("pointerdown", () => {
      this.throwRequested = true;
    });

    if (this.options.mode === "solo") {
      this.engine = new GameEngine({ mode: "solo", playerName: this.options.playerName });
      this.engine.drainEvents();
      this.latestSnapshot = this.engine.snapshot();
    }

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.labels.clear();
    });
  }

  receiveSnapshot(snapshot: GameSnapshot): void {
    this.latestSnapshot = snapshot;
    this.interpolator.push(snapshot);
  }

  showEvent(event: GameEvent): void {
    if (!this.messageText) {
      return;
    }
    let message = "";
    switch (event.type) {
      case "targetHit":
        message = `+${event.points}`;
        break;
      case "wave":
        message = `Vague ${event.wave}`;
        break;
      case "playerJoined":
        message = `${event.name} a rejoint la partie`;
        break;
      case "playerLeft":
        message = `${event.name} a quitté la partie`;
        break;
      case "playerEliminated":
        message = `${this.playerName(event.playerId)} a été éliminé`;
        break;
      case "roundStart":
        message = `Round ${event.round}`;
        break;
      case "roundOver":
        message = event.winnerId
          ? `${this.playerName(event.winnerId)} gagne le round`
          : "Round nul";
        break;
      case "throw":
        return;
    }
    if (message) {
      this.messageText.setText(message);
      this.messageTimer = 2;
    }
  }

  update(_time: number, delta: number): void {
    if (this.messageTimer > 0) {
      this.messageTimer -= delta / 1000;
      if (this.messageTimer <= 0) {
        this.messageText.setText("");
      }
    }

    if (this.options.mode === "solo") {
      this.updateSolo(delta);
    } else {
      this.updateOnline(delta);
    }
    this.render();
  }

  private updateSolo(delta: number): void {
    const engine = this.engine;
    if (!engine) {
      return;
    }
    if (this.justDown("R")) {
      engine.reset();
    }
    const aim = this.readAim();
    engine.setInput("solo", this.readMove(), aim);
    if (this.consumeThrow()) {
      engine.throwBoomerang("solo", aim);
    }

    this.accumulator = Math.min(this.accumulator + Math.min(delta, 100) / 1000, 0.2);
    while (this.accumulator >= 1 / 60) {
      engine.tick(1 / 60);
      this.accumulator -= 1 / 60;
    }
    for (const event of engine.drainEvents()) {
      this.showEvent(event);
    }
    this.latestSnapshot = engine.snapshot();
  }

  private updateOnline(delta: number): void {
    const aim = this.readAim();
    const move = this.readMove();
    this.inputAccumulator += Math.min(delta, 100);
    const inputInterval = 1000 / 30;
    if (this.inputAccumulator >= inputInterval) {
      this.network?.sendInput(move, aim);
      this.inputAccumulator %= inputInterval;
    }
    if (this.consumeThrow()) {
      this.network?.sendThrow(aim);
    }
  }

  private readMove(): Vec2 {
    let x = 0;
    let y = 0;
    if (this.isDown("A") || this.isDown("LEFT")) x -= 1;
    if (this.isDown("D") || this.isDown("RIGHT")) x += 1;
    if (this.isDown("W") || this.isDown("UP")) y -= 1;
    if (this.isDown("S") || this.isDown("DOWN")) y += 1;
    return { x, y };
  }

  private readAim(): Vec2 {
    const pointer = this.input.activePointer;
    const world = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
    const playerId = this.options.mode === "solo" ? "solo" : this.network?.playerId;
    const player = this.latestSnapshot?.players.find((candidate) => candidate.id === playerId);
    const origin = player ?? { x: VIEW.width / 2, y: VIEW.height / 2 };
    return normalizeVector({ x: world.x - origin.x, y: world.y - origin.y });
  }

  private isDown(key: GameKey): boolean {
    return this.keys[key]?.isDown === true;
  }

  private justDown(key: GameKey): boolean {
    const object = this.keys[key];
    return object ? Phaser.Input.Keyboard.JustDown(object) : false;
  }

  private consumeThrow(): boolean {
    const requested = this.throwRequested || this.justDown("SPACE") || this.justDown("E");
    this.throwRequested = false;
    return requested;
  }

  private playerName(id: string | null): string {
    if (!id) {
      return "Personne";
    }
    return this.latestSnapshot?.players.find((player) => player.id === id)?.name ?? "Joueur";
  }

  private render(): void {
    this.graphics.clear();
    this.drawArena();
    const snapshot =
      this.options.mode === "solo"
        ? this.latestSnapshot
        : (this.interpolator.get() ?? this.latestSnapshot);
    if (!snapshot) {
      this.scoreText.setText("");
      this.phaseText.setText("Connexion…");
      return;
    }
    this.drawTargets(snapshot);
    this.drawBoomerangs(snapshot);
    this.drawPlayers(snapshot);
    this.updateHud(snapshot);
  }

  private drawArena(): void {
    const graphics = this.graphics;
    graphics.fillStyle(0x101927, 1);
    graphics.fillRect(ARENA.x, ARENA.y, ARENA.width, ARENA.height);
    graphics.lineStyle(1, 0x1d2b3d, 0.65);
    for (let x = ARENA.x + 48; x < ARENA.x + ARENA.width; x += 64) {
      graphics.lineBetween(x, ARENA.y, x, ARENA.y + ARENA.height);
    }
    for (let y = ARENA.y + 48; y < ARENA.y + ARENA.height; y += 64) {
      graphics.lineBetween(ARENA.x, y, ARENA.x + ARENA.width, y);
    }
    graphics.lineStyle(3, 0x40556b, 1);
    graphics.strokeRect(ARENA.x, ARENA.y, ARENA.width, ARENA.height);
  }

  private drawTargets(snapshot: GameSnapshot): void {
    for (const target of snapshot.targets) {
      if (!target.active) {
        continue;
      }
      const color = colorValue(target.color);
      this.graphics.fillStyle(0x000000, 0.25);
      this.graphics.fillCircle(target.x, target.y + 4, target.radius + 6);
      this.graphics.fillStyle(color, 1);
      this.graphics.fillCircle(target.x, target.y, target.radius);
      this.graphics.fillStyle(0xf5f1df, 1);
      this.graphics.fillCircle(target.x, target.y, target.radius * 0.55);
      this.graphics.fillStyle(color, 1);
      this.graphics.fillCircle(target.x, target.y, target.radius * 0.25);
    }
  }

  private drawBoomerangs(snapshot: GameSnapshot): void {
    for (const boomerang of snapshot.boomerangs) {
      if (!boomerang.active) {
        continue;
      }
      const dx = Math.cos(boomerang.rotation) * 15;
      const dy = Math.sin(boomerang.rotation) * 15;
      this.graphics.lineStyle(7, 0xffc857, 1);
      this.graphics.lineBetween(
        boomerang.x - dx,
        boomerang.y - dy,
        boomerang.x + dx,
        boomerang.y + dy,
      );
      this.graphics.fillStyle(0xfff0a6, 1);
      this.graphics.fillCircle(boomerang.x, boomerang.y, BOOMERANG_RADIUS * 0.3);
    }
  }

  private drawPlayers(snapshot: GameSnapshot): void {
    const seen = new Set<string>();
    for (const player of snapshot.players) {
      seen.add(player.id);
      let label: Phaser.GameObjects.Text | undefined;
      if (snapshot.mode === "online") {
        label = this.labels.get(player.id);
        if (!label) {
          label = this.add
            .text(0, 0, "", {
              fontFamily: "monospace",
              fontSize: "14px",
              color: player.color,
              align: "center",
            })
            .setOrigin(0.5, 1);
          this.labels.set(player.id, label);
        }
        label
          .setText(`${player.name}\n${player.score} r · ${player.kills} k`)
          .setPosition(player.x, player.y - PLAYER_RADIUS - 10)
          .setVisible(player.alive);
      }
      if (!player.alive) {
        continue;
      }
      const color = colorValue(player.color);
      this.graphics.fillStyle(0x000000, 0.3);
      this.graphics.fillCircle(player.x, player.y + 5, PLAYER_RADIUS + 4);
      this.graphics.fillStyle(0x1c2939, 1);
      this.graphics.fillCircle(player.x, player.y, PLAYER_RADIUS + 3);
      this.graphics.fillStyle(color, 1);
      this.graphics.fillCircle(player.x, player.y, PLAYER_RADIUS);
      this.graphics.lineStyle(3, 0xf4f7ff, 0.9);
      this.graphics.lineBetween(
        player.x + player.aim.x * 10,
        player.y + player.aim.y * 10,
        player.x + player.aim.x * 33,
        player.y + player.aim.y * 33,
      );
    }
    for (const [id, label] of this.labels) {
      if (!seen.has(id)) {
        label.destroy();
        this.labels.delete(id);
      }
    }
  }

  private updateHud(snapshot: GameSnapshot): void {
    const playerId = snapshot.mode === "solo" ? "solo" : this.network?.playerId;
    const player = snapshot.players.find((candidate) => candidate.id === playerId);
    if (snapshot.mode === "solo") {
      this.scoreText.setText(`SCORE ${player?.score ?? 0}   VAGUE ${String(snapshot.wave).padStart(2, "0")}`);
      this.phaseText.setText("MODE SOLO");
      return;
    }

    this.scoreText.setText(player ? `ROUNDS ${player.score}   KILLS ${player.kills}` : "EN LIGNE");
    if (snapshot.phase === "waiting") {
      this.phaseText.setText("En attente d’un autre joueur");
    } else if (snapshot.phase === "roundOver") {
      this.phaseText.setText(`Round ${snapshot.round} terminé`);
    } else {
      this.phaseText.setText(`Round ${snapshot.round}`);
    }
  }
}
