
export type CardColor = "red" | "blue" | "green" | "yellow";
export type WildColor = "wild";

export type CardValue =
  | "0" | "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9"
  | "skip" | "reverse" | "draw-two"
  | "wild" | "wild-draw-four";

export interface Card {
  id: string;
  color: CardColor | WildColor;
  value: CardValue;
}

const COLORS: CardColor[] = ["red", "blue", "green", "yellow"];

export function createDeck(): Card[] {
  const deck: Card[] = [];

  // Combine two standard 108-card UNO decks.
  for (let deckNumber = 1; deckNumber <= 2; deckNumber++) {
    const suffix = deckNumber === 1 ? "" : "-deck-2";

    for (const color of COLORS) {
      deck.push({
        id: `${color}-0${suffix}`,
        color,
        value: "0"
      });

      for (let n = 1; n <= 9; n++) {
        for (let copy = 1; copy <= 2; copy++) {
          deck.push({
            id: `${color}-${n}-${copy}${suffix}`,
            color,
            value: String(n) as CardValue
          });
        }
      }

      for (const value of ["skip", "reverse", "draw-two"] as const) {
        for (let copy = 1; copy <= 2; copy++) {
          deck.push({
            id: `${color}-${value}-${copy}${suffix}`,
            color,
            value
          });
        }
      }
    }

    for (let copy = 1; copy <= 4; copy++) {
      deck.push({
        id: `wild-${copy}${suffix}`,
        color: "wild",
        value: "wild"
      });

      deck.push({
        id: `wild-draw-four-${copy}${suffix}`,
        color: "wild",
        value: "wild-draw-four"
      });
    }
  }

  return deck;
}

export function shuffleDeck(cards: Card[]): Card[] {
  const shuffled = [...cards];

  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }

  return shuffled;
}

export { COLORS };