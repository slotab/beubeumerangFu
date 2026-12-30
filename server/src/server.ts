import { createServer, type Server as HttpServer } from "node:http";
import {
  ARENA,
  DEFAULT_ROOM,
  GameEngine,
  MAX_PLAYERS,
  PROTOCOL_VERSION,
  isFiniteVec2,
  type ClientMessage,
  type ServerMessage,
} from "@beumerang/shared";
import { WebSocket, WebSocketServer, type RawData } from "ws";

interface Room {
  name: string;
  engine: GameEngine;
}

interface Connection {
  socket: WebSocket;
  roomName: string | null;
  playerId: string | null;
  alive: boolean;
}

export interface GameServerOptions {
  tickRate?: number;
  snapshotRate?: number;
  roundStartInvulnerabilitySeconds?: number;
  roundRestDelaySeconds?: number;
}

export interface GameServer {
  httpServer: HttpServer;
  webSocketServer: WebSocketServer;
  close: () => Promise<void>;
}

function send(socket: WebSocket, message: ServerMessage): void {
  if (socket.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify(message));
  }
}

function errorMessage(code: string, message: string): ServerMessage {
  return { v: PROTOCOL_VERSION, type: "error", code, message };
}

function parseData(data: RawData): unknown {
  const text = Array.isArray(data) ? Buffer.concat(data).toString("utf8") : data.toString();
  return JSON.parse(text) as unknown;
}

function cleanRoomName(value: unknown): string {
  if (typeof value !== "string") {
    return DEFAULT_ROOM;
  }
  const cleaned = value
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, "")
    .slice(0, 32);
  return cleaned || DEFAULT_ROOM;
}

/**
 * Crée le serveur sans l'écouter. Cela permet aux tests d'utiliser un port éphémère.
 */
export function createGameServer(options: GameServerOptions = {}): GameServer {
  const tickRate = options.tickRate ?? 60;
  const snapshotRate = options.snapshotRate ?? 20;
  const rooms = new Map<string, Room>();
  const connections = new Set<Connection>();

  const httpServer = createServer((request, response) => {
    if (request.url === "/health") {
      response.writeHead(200, { "content-type": "application/json; charset=utf-8" });
      response.end(JSON.stringify({ ok: true, rooms: rooms.size }));
      return;
    }
    response.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
    response.end("Not found");
  });

  const webSocketServer = new WebSocketServer({
    server: httpServer,
    path: "/ws",
    maxPayload: 16 * 1024,
  });

  function broadcast(roomName: string, message: ServerMessage): void {
    for (const connection of connections) {
      if (connection.roomName === roomName) {
        send(connection.socket, message);
      }
    }
  }

  function flushEvents(room: Room): void {
    for (const event of room.engine.drainEvents()) {
      broadcast(room.name, { v: PROTOCOL_VERSION, type: "event", room: room.name, event });
    }
  }

  function broadcastSnapshot(room: Room): void {
    broadcast(room.name, {
      v: PROTOCOL_VERSION,
      type: "snapshot",
      room: room.name,
      serverTime: Date.now(),
      snapshot: room.engine.snapshot(),
    });
  }

  function getRoom(name: string): Room {
    let room = rooms.get(name);
    if (!room) {
      room = {
        name,
        engine: new GameEngine({
          mode: "online",
          roundStartInvulnerabilitySeconds: options.roundStartInvulnerabilitySeconds,
          roundRestDelaySeconds: options.roundRestDelaySeconds,
        }),
      };
      rooms.set(name, room);
    }
    return room;
  }

  function handleDisconnect(connection: Connection): void {
    if (!connections.delete(connection)) {
      return;
    }
    if (!connection.roomName || !connection.playerId) {
      return;
    }
    const room = rooms.get(connection.roomName);
    if (!room) {
      return;
    }
    room.engine.removePlayer(connection.playerId);
    flushEvents(room);
    if (room.engine.snapshot().players.length === 0) {
      rooms.delete(room.name);
    } else {
      broadcastSnapshot(room);
    }
  }

  function handleMessage(connection: Connection, data: RawData): void {
    let message: ClientMessage;
    try {
      const parsed = parseData(data) as Partial<ClientMessage>;
      if (
        typeof parsed !== "object" ||
        parsed === null ||
        parsed.v !== PROTOCOL_VERSION ||
        typeof parsed.type !== "string"
      ) {
        send(connection.socket, errorMessage("invalidMessage", "Message de protocole invalide"));
        return;
      }
      message = parsed as ClientMessage;
    } catch {
      send(connection.socket, errorMessage("invalidJson", "JSON invalide"));
      return;
    }

    if (message.type === "ping") {
      if (Number.isFinite(message.t)) {
        send(connection.socket, { v: PROTOCOL_VERSION, type: "pong", t: message.t });
      }
      return;
    }

    if (message.type === "join") {
      if (connection.playerId) {
        send(connection.socket, errorMessage("alreadyJoined", "Cette connexion a déjà rejoint une room"));
        return;
      }
      const roomName = cleanRoomName(message.room);
      const room = getRoom(roomName);
      let playerId: string;
      try {
        playerId = room.engine.addPlayer(typeof message.name === "string" ? message.name : "");
      } catch (error) {
        const code = error instanceof Error ? error.message : "joinFailed";
        send(
          connection.socket,
          errorMessage(code, code === "roomFull" ? "La room est complète" : "Impossible de rejoindre la room"),
        );
        connection.socket.close(1008, code);
        return;
      }
      connection.roomName = roomName;
      connection.playerId = playerId;
      send(connection.socket, {
        v: PROTOCOL_VERSION,
        type: "welcome",
        playerId,
        room: roomName,
        mode: "online",
        arena: { ...ARENA },
        maxPlayers: MAX_PLAYERS,
      });
      flushEvents(room);
      broadcastSnapshot(room);
      return;
    }

    if (!connection.roomName || !connection.playerId) {
      send(connection.socket, errorMessage("notJoined", "Rejoignez d’abord une room"));
      return;
    }
    const room = rooms.get(connection.roomName);
    if (!room) {
      send(connection.socket, errorMessage("roomMissing", "La room n’existe plus"));
      return;
    }

    if (message.type === "input") {
      if (!isFiniteVec2(message.move) || !isFiniteVec2(message.aim)) {
        send(connection.socket, errorMessage("invalidInput", "Direction ou visée invalide"));
        return;
      }
      room.engine.setInput(connection.playerId, message.move, message.aim);
      return;
    }

    if (message.type === "throw") {
      if (message.aim !== undefined && !isFiniteVec2(message.aim)) {
        send(connection.socket, errorMessage("invalidThrow", "Visée invalide"));
        return;
      }
      room.engine.throwBoomerang(connection.playerId, message.aim);
      flushEvents(room);
      broadcastSnapshot(room);
    }
  }

  webSocketServer.on("connection", (socket) => {
    const connection: Connection = {
      socket,
      roomName: null,
      playerId: null,
      alive: true,
    };
    connections.add(connection);
    socket.on("pong", () => {
      connection.alive = true;
    });
    socket.on("message", (data) => {
      connection.alive = true;
      handleMessage(connection, data);
    });
    socket.on("close", () => handleDisconnect(connection));
    socket.on("error", () => {
      // Le événement close performs le nettoyage autoritaire.
    });
  });

  const tickInterval = setInterval(() => {
    for (const room of rooms.values()) {
      room.engine.tick(1 / tickRate);
      flushEvents(room);
    }
  }, 1000 / tickRate);

  const snapshotInterval = setInterval(() => {
    for (const room of rooms.values()) {
      broadcastSnapshot(room);
    }
  }, 1000 / snapshotRate);

  const heartbeatInterval = setInterval(() => {
    for (const connection of connections) {
      if (!connection.alive) {
        connection.socket.terminate();
        continue;
      }
      connection.alive = false;
      connection.socket.ping();
    }
  }, 30_000);

  let closed = false;
  return {
    httpServer,
    webSocketServer,
    close: async () => {
      if (closed) {
        return;
      }
      closed = true;
      clearInterval(tickInterval);
      clearInterval(snapshotInterval);
      clearInterval(heartbeatInterval);
      for (const client of webSocketServer.clients) {
        client.terminate();
      }
      await new Promise<void>((resolve) => {
        webSocketServer.close(() => resolve());
      });
      if (httpServer.listening) {
        await new Promise<void>((resolve, reject) => {
          httpServer.close((error) => (error ? reject(error) : resolve()));
        });
      }
    },
  };
}
