
import assert from "node:assert/strict";
import test from "node:test";

import { createDeck } from "../src/game/deck.js";
import {
  startGame,
  getPlayerHand
} from "../src/game/game-manager.js";

test("deck contains exactly 216 unique cards", () => {
  const deck = createDeck();

  assert.equal(deck.length, 216);

  const ids = deck.map(card => card.id);
  assert.equal(new Set(ids).size, 216);
});

test("game deals seven cards to each player", () => {
  const game = startGame(["p1", "p2"]);

  assert.equal(getPlayerHand(game, "p1").length, 7);
  assert.equal(getPlayerHand(game, "p2").length, 7);

  // 216 cards - 14 dealt - 1 starting card
  assert.equal(game.drawPile.length, 201);
  assert.equal(game.discardPile.length, 1);
});

test("game rejects fewer than two players", () => {
  assert.throws(() => startGame(["p1"]));
});

test("game accepts up to twelve players", () => {
  const playerIds = Array.from(
    { length: 12 },
    (_, index) => `p${index + 1}`
  );

  const game = startGame(playerIds);

  assert.equal(game.players.length, 12);
  assert.equal(game.drawPile.length, 131);
});

test("game rejects more than twelve players", () => {
  const playerIds = Array.from(
    { length: 13 },
    (_, index) => `p${index + 1}`
  );

  assert.throws(() => startGame(playerIds));
});