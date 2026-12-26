
import { startGame } from "./game-manager.js";

const game = startGame(["player1", "player2"]);

console.log("UNO GAME STARTED!");
console.log("------------------");

game.players.forEach(player => {
  console.log(
    `${player.playerId}: ${player.cards.length} cards`
  );
});

console.log("Draw pile:", game.drawPile.length);
console.log("Discard pile:", game.discardPile.length);
console.log("Starting card:", game.discardPile[0]);
console.log("Current player:", game.players[game.currentPlayerIndex].playerId);

console.log("\nGAME TEST COMPLETED!");
