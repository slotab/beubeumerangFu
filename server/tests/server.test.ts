import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import test from "node:test";
import WebSocket from "ws";
import { PROTOCOL_VERSION } from "@beumerang/shared";
import { createGameServer, type GameServer } from "../src/server.js";

interface TestMessage {
  type: string;
  [key: string]: unknown;
}

class TestClient {
  readonly socket: WebSocket;
  private readonly messages: TestMessage[] = [];
  private readonly waiters: Array<{
    predicate: (message: TestMessage) => boolean;
    resolve: (message: TestMessage) => void;
    reject: (error: Error) => void;
    timer: NodeJS.Timeout;
  }> = [];

  constructor(socket: WebSocket) {
    this.socket = socket;
    socket.on("message", (data) => {
      const message = JSON.parse(data.toString()) as TestMessage;
      const waiterIndex = this.waiters.findIndex((waiter) => waiter.predicate(message));
      if (waiterIndex >= 0) {
        const [waiter] = this.waiters.splice(waiterIndex, 1);
        clearTimeout(waiter.timer);
        waiter.resolve(message);
      } else {
        this.messages.push(message);
      }
    });
  }

  send(message: Record<string, unknown>): void {
    this.socket.send(JSON.stringify(message));
  }

  next(
    type: string,
    predicate: (message: TestMessage) => boolean = () => true,
    timeoutMs = 3000,
  ): Promise<TestMessage> {
    const matches = (message: TestMessage) => message.type === type && predicate(message);
    const queuedIndex = this.messages.findIndex(matches);
    if (queuedIndex >= 0) {
      const [message] = this.messages.splice(queuedIndex, 1);
      return Promise.resolve(message);
    }
    return new Promise<TestMessage>((resolve, reject) => {
      const timer = setTimeout(() => {
        const index = this.waiters.findIndex((waiter) => waiter.resolve === resolve);
        if (index >= 0) {
          this.waiters.splice(index, 1);
        }
        reject(new Error(`Timeout waiting for ${type}`));
      }, timeoutMs);
      this.waiters.push({ predicate: matches, resolve, reject, timer });
    });
  }

  close(): void {
    this.socket.close();
  }
}

async function listen(server: GameServer): Promise<number> {
  await new Promise<void>((resolve) => server.httpServer.listen(0, "127.0.0.1", resolve));
  const address = server.httpServer.address() as AddressInfo;
  return address.port;
}

async function connect(port: number): Promise<TestClient> {
  const socket = new WebSocket(`ws://127.0.0.1:${port}/ws`);
  await new Promise<void>((resolve, reject) => {
    socket.once("open", () => resolve());
    socket.once("error", reject);
  });
  return new TestClient(socket);
}

test("deux clients WebSocket se synchronisent, tirent et sont nettoyés", async (context) => {
  const server = createGameServer({
    roundStartInvulnerabilitySeconds: 0,
    roundRestDelaySeconds: 10,
  });
  const port = await listen(server);
  const clients: TestClient[] = [];
  context.after(async () => {
    clients.forEach((client) => client.close());
    await server.close();
  });

  const alice = await connect(port);
  const bob = await connect(port);
  clients.push(alice, bob);

  const aliceWelcomePromise = alice.next("welcome");
  alice.send({ v: PROTOCOL_VERSION, type: "join", name: "Alice", room: "test" });
  const aliceWelcome = await aliceWelcomePromise;
  const bobWelcomePromise = bob.next("welcome");
  bob.send({ v: PROTOCOL_VERSION, type: "join", name: "Bob", room: "test" });
  const bobWelcome = await bobWelcomePromise;
  assert.equal(aliceWelcome.room, "test");
  assert.equal(bobWelcome.maxPlayers, 6);

  const synchronized = await alice.next(
    "snapshot",
    (message) => {
      const snapshot = message.snapshot as {
        players: Array<{ id: string }>;
        phase: string;
      };
      return snapshot.players.length === 2 && snapshot.phase === "playing";
    },
  );
  const snapshot = synchronized.snapshot as {
    players: Array<{ id: string; alive: boolean }>;
  };
  assert.equal(snapshot.players.length, 2);
  assert.ok(snapshot.players.every((player) => player.alive));

  const pongPromise = alice.next("pong");
  alice.send({ v: PROTOCOL_VERSION, type: "ping", t: 42 });
  assert.equal((await pongPromise).t, 42);

  const eliminatedPromise = bob.next(
    "snapshot",
    (message) => {
      const current = message.snapshot as {
        players: Array<{ id: string; alive: boolean }>;
      };
      return current.players.find((player) => player.id === bobWelcome.playerId)?.alive === false;
    },
    4000,
  );
  alice.send({
    v: PROTOCOL_VERSION,
    type: "throw",
    seq: 1,
    aim: { x: 1, y: 0 },
  });
  const eliminated = await eliminatedPromise;
  const finished = eliminated.snapshot as {
    phase: string;
    winnerId: string;
    players: Array<{ id: string; kills: number; score: number }>;
  };
  assert.equal(finished.phase, "roundOver");
  assert.equal(finished.winnerId, aliceWelcome.playerId);
  assert.equal(
    finished.players.find((player) => player.id === aliceWelcome.playerId)?.kills,
    1,
  );

  const disconnectedPromise = alice.next(
    "snapshot",
    (message) => {
      const current = message.snapshot as { players: Array<{ id: string }> };
      return current.players.length === 1;
    },
  );
  bob.close();
  const disconnected = await disconnectedPromise;
  const remaining = disconnected.snapshot as { players: Array<{ id: string }> };
  assert.equal(remaining.players.length, 1);
  assert.equal(remaining.players[0]?.id, aliceWelcome.playerId);
});
