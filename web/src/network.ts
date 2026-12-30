import {
  PROTOCOL_VERSION,
  type ClientMessage,
  type GameEvent,
  type GameSnapshot,
  type ServerMessage,
  type Vec2,
  type WelcomeMessage,
} from "@beumerang/shared";

export interface WebSocketCallbacks {
  onStatus: (message: string) => void;
  onWelcome: (message: WelcomeMessage) => void;
  onSnapshot: (snapshot: GameSnapshot) => void;
  onEvent: (event: GameEvent) => void;
  onLatency?: (milliseconds: number) => void;
  onClose?: () => void;
}

/** Client WebSocket JSON du prototype. Les positions ne sont jamais envoyées. */
export class WebSocketClient {
  private socket: WebSocket | null = null;
  private sequence = 0;
  private pingTimer: number | undefined;
  private intentionalClose = false;
  private joinedPlayerId: string | null = null;

  constructor(
    private readonly url: string,
    private readonly playerName: string,
    private readonly callbacks: WebSocketCallbacks,
  ) {}

  get playerId(): string | null {
    return this.joinedPlayerId;
  }

  get connected(): boolean {
    return this.joinedPlayerId !== null && this.socket?.readyState === WebSocket.OPEN;
  }

  connect(): void {
    this.intentionalClose = false;
    this.clearPing();
    // Invalide les listeners d’un éventuel ancien socket avant d’en créer un.
    const previous = this.socket;
    this.socket = null;
    previous?.close();

    this.callbacks.onStatus("Connexion au serveur…");
    const socket = new WebSocket(this.url);
    this.socket = socket;
    const isCurrent = () => this.socket === socket;

    socket.addEventListener("open", () => {
      if (!isCurrent()) {
        return;
      }
      this.callbacks.onStatus("Connexion établie, rejoindre la room…");
      this.send({ v: PROTOCOL_VERSION, type: "join", name: this.playerName, room: "default" });
      this.pingTimer = window.setInterval(() => {
        this.send({ v: PROTOCOL_VERSION, type: "ping", t: Date.now() });
      }, 5000);
    });

    socket.addEventListener("message", (event) => {
      if (!isCurrent()) {
        return;
      }
      try {
        const message = JSON.parse(String(event.data)) as ServerMessage;
        if (message.v !== PROTOCOL_VERSION) {
          this.callbacks.onStatus("Version de protocole incompatible");
          return;
        }
        this.handleMessage(message);
      } catch {
        this.callbacks.onStatus("Message serveur illisible");
      }
    });

    socket.addEventListener("error", () => {
      if (isCurrent()) {
        this.callbacks.onStatus("Erreur WebSocket");
      }
    });

    socket.addEventListener("close", () => {
      if (!isCurrent()) {
        return;
      }
      this.socket = null;
      this.clearPing();
      this.joinedPlayerId = null;
      if (!this.intentionalClose) {
        this.callbacks.onStatus("Déconnecté du serveur");
      }
      this.callbacks.onClose?.();
    });
  }

  sendInput(move: Vec2, aim: Vec2): void {
    this.sequence += 1;
    this.send({ v: PROTOCOL_VERSION, type: "input", seq: this.sequence, move, aim });
  }

  sendThrow(aim: Vec2): void {
    this.sequence += 1;
    this.send({ v: PROTOCOL_VERSION, type: "throw", seq: this.sequence, aim });
  }

  close(): void {
    this.intentionalClose = true;
    this.clearPing();
    const socket = this.socket;
    // Le listener de close vérifie l’identité du socket : une fermeture
    // volontaire ne doit pas notifier une ancienne partie.
    this.socket = null;
    this.joinedPlayerId = null;
    socket?.close();
  }

  private clearPing(): void {
    if (this.pingTimer !== undefined) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = undefined;
    }
  }

  private handleMessage(message: ServerMessage): void {
    switch (message.type) {
      case "welcome":
        this.joinedPlayerId = message.playerId;
        this.callbacks.onStatus(`Connecté — ${message.room}`);
        this.callbacks.onWelcome(message);
        break;
      case "snapshot":
        this.callbacks.onSnapshot(message.snapshot);
        break;
      case "event":
        this.callbacks.onEvent(message.event);
        break;
      case "pong":
        this.callbacks.onLatency?.(Math.max(0, Date.now() - message.t));
        break;
      case "error":
        this.callbacks.onStatus(`Erreur : ${message.message}`);
        break;
    }
  }

  private send(message: ClientMessage): void {
    if (this.socket?.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify(message));
    }
  }
}
