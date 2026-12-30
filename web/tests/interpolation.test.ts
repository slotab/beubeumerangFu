import assert from "node:assert/strict";
import test from "node:test";
import type { GameSnapshot } from "@beumerang/shared";
import { SnapshotInterpolator } from "../src/interpolation.js";

function snapshot(round = 1, wave = 1, x = 0): GameSnapshot {
  return {
    mode: "online",
    phase: "playing",
    tick: 0,
    round,
    wave,
    players: [
      {
        id: "p1",
        name: "Player",
        x,
        y: 20,
        aim: { x: 1, y: 0 },
        color: "#ffffff",
        score: 0,
        kills: 0,
        alive: true,
        invulnerable: 0,
      },
    ],
    boomerangs: [],
    targets: [],
    winnerId: null,
  };
}

test("interpolation : les positions sont lissées entre deux snapshots", () => {
  const interpolator = new SnapshotInterpolator();
  interpolator.push(snapshot(1, 1, 0), 0);
  interpolator.push(snapshot(1, 1, 100), 50);
  assert.equal(interpolator.get(75)?.players[0]?.x, 50);
});

test("interpolation : un changement de round ne glisse pas les téléportations", () => {
  const interpolator = new SnapshotInterpolator();
  interpolator.push(snapshot(1, 1, 0), 0);
  interpolator.push(snapshot(2, 1, 100), 50);
  assert.equal(interpolator.get(75)?.players[0]?.x, 100);
});

test("interpolation : un changement de vague réinitialise aussi le lissage", () => {
  const interpolator = new SnapshotInterpolator();
  interpolator.push(snapshot(1, 1, 0), 0);
  interpolator.push(snapshot(1, 2, 100), 50);
  assert.equal(interpolator.get(75)?.players[0]?.x, 100);
});
