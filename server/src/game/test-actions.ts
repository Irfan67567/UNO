
import { startGame } from "./game-manager.js";
import { playCard } from "./game-actions.js";

const game = startGame(["player1", "player2"]);

const player = game.players[0];

const topCard =
  game.discardPile[game.discardPile.length - 1];

const playableCard = player.cards.find(
  card =>
    card.color === topCard.color ||
    card.value === topCard.value
);

console.log("TOP CARD:", topCard);
console.log("PLAYER HAND:", player.cards);

if (playableCard) {
  console.log("\nTrying to play:", playableCard);

  const result = playCard(
    game,
    "player1",
    playableCard.id
  );

  console.log("Card played:", result);
  console.log(
    "Remaining cards:",
    player.cards.length
  );
  console.log(
    "Next player:",
    game.players[game.currentPlayerIndex].playerId
  );
} else {
  console.log("\nNo playable card found. Draw required.");
}

console.log("\nCARD ACTION TEST COMPLETED!");

