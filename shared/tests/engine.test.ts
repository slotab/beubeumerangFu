import assert from "node:assert/strict";
import test from "node:test";
import { GameEngine } from "../src/index.js";

const STEP = 1 / 60;

function advance(engine: GameEngine, seconds: number): void {
  const steps = Math.ceil(seconds / STEP);
  for (let index = 0; index < steps; index += 1) {
    engine.tick(STEP);
  }
}

test("solo : une cible rapporte exactement 100 points et le boomerang revient", () => {
  const engine = new GameEngine({ mode: "solo", random: () => 0.5 });
  engine.drainEvents();
  const initial = engine.snapshot();
  assert.equal(initial.targets.length, 8);
  assert.equal(initial.players[0]?.score, 0);

  // Le joueur solo est au centre ; la cible 4 est juste en dessous.
  assert.equal(engine.throwBoomerang("solo", { x: 0, y: 1 }), true);
  advance(engine, 0.2);
  const hit = engine.snapshot();
  assert.equal(hit.players[0]?.score, 100);
  assert.equal(hit.targets.find((target) => target.id === 4)?.active, false);
  assert.equal(
    engine.throwBoomerang("solo", { x: 0, y: 1 }),
    false,
    "un boomerang en vol ne peut pas être relancé",
  );

  advance(engine, 2);
  assert.equal(engine.snapshot().boomerangs[0]?.active, false);
});

test("solo : le boomerang ne peut pas être relancé et revient sans score parasite", () => {
  const engine = new GameEngine({ mode: "solo", random: () => 0.5 });
  engine.drainEvents();
  assert.equal(engine.throwBoomerang("solo", { x: 1, y: 0 }), true);
  advance(engine, 2);
  const snapshot = engine.snapshot();
  assert.equal(snapshot.boomerangs[0]?.active, false);
  assert.equal(snapshot.players[0]?.score, 0);
});

test("solo : toutes les cibles inactive déclenchent la vague suivante", () => {
  const engine = new GameEngine({ mode: "solo", random: () => 0.5 });
  const internals = engine as unknown as {
    targets: Array<{ active: boolean }>;
    players: Map<string, { boomerang: { hitTargets: Set<number> } }>;
  };
  internals.players.get("solo")?.boomerang.hitTargets.add(4);
  internals.targets.forEach((target) => {
    target.active = false;
  });
  advance(engine, 1.1);
  assert.equal(internals.players.get("solo")?.boomerang.hitTargets.size, 0);
  const snapshot = engine.snapshot();
  assert.equal(snapshot.wave, 2);
  assert.equal(snapshot.targets.length, 8);
  assert.ok(snapshot.targets.every((target) => target.active));
});

test("en ligne : un touché élimine, attribue le kill et termine le round", () => {
  const engine = new GameEngine({
    mode: "online",
    random: () => 0.5,
    roundStartInvulnerabilitySeconds: 0,
    roundRestDelaySeconds: 1,
  });
  const first = engine.addPlayer("Alice");
  const second = engine.addPlayer("Bob");
  engine.drainEvents();
  assert.equal(engine.snapshot().phase, "playing");
  assert.equal(engine.throwBoomerang(first, { x: 1, y: 0 }), true);
  advance(engine, 0.6);

  const finished = engine.snapshot();
  assert.equal(finished.players.find((player) => player.id === second)?.alive, false);
  assert.equal(finished.players.find((player) => player.id === first)?.kills, 1);
  assert.equal(finished.players.find((player) => player.id === first)?.score, 1);
  assert.equal(finished.phase, "roundOver");
  assert.equal(finished.winnerId, first);

  advance(engine, 1.1);
  const nextRound = engine.snapshot();
  assert.equal(nextRound.round, 2);
  assert.equal(nextRound.phase, "playing");
  assert.ok(nextRound.players.every((player) => player.alive));
});

test("en ligne : une déconnexion retire immédiatement le joueur", () => {
  const engine = new GameEngine({ mode: "online", random: () => 0.5 });
  const first = engine.addPlayer("Alice");
  const second = engine.addPlayer("Bob");
  engine.removePlayer(second);
  const snapshot = engine.snapshot();
  assert.deepEqual(
    snapshot.players.map((player) => player.id),
    [first],
  );
  assert.ok(!snapshot.players.some((player) => player.id === second));
});

test("en ligne : un nouveau joueur utilise un slot et une couleur libres", () => {
  const engine = new GameEngine({ mode: "online", random: () => 0.5 });
  engine.addPlayer("Alice");
  const removed = engine.addPlayer("Bob");
  engine.addPlayer("Charlie");
  engine.removePlayer(removed);
  const joined = engine.addPlayer("Dora");
  const players = engine.snapshot().players;
  const dora = players.find((player) => player.id === joined);
  const charlie = players.find((player) => player.name === "Charlie");
  assert.ok(dora && charlie);
  assert.notEqual(dora.color, charlie.color);
  assert.notDeepEqual({ x: dora.x, y: dora.y }, { x: charlie.x, y: charlie.y });
});
