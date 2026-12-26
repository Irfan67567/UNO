
import { createDeck, shuffleDeck } from "./deck.js";

console.log("UNO CARD ENGINE TEST");
console.log("--------------------");

const deck = createDeck();

console.log("Total cards:", deck.length);

console.log(
  "Unique cards:",
  new Set(deck.map(card => card.id)).size
);

const shuffled = shuffleDeck(deck);

console.log("Shuffled cards:", shuffled.length);

console.log("\nFirst 10 cards:");

console.log(shuffled.slice(0, 10));

console.log("\nTEST COMPLETED!");
