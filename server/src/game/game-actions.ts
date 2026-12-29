
import {
  shuffleDeck,
  type Card,
  type CardColor
} from "./deck.js";

import type { GameState } from "./game-manager.js";

const COLORS: CardColor[] = ["red", "blue", "green", "yellow"];

// =====================================
// TURN HELPERS
// =====================================

function nextIndex(game: GameState, steps = 1): number {
  const total = game.players.length;

  if (total === 0) return 0;

  return (
    (game.currentPlayerIndex + game.direction * steps + total * 10) %
    total
  );
}

function advanceTurn(game: GameState, steps = 1): void {
  if (game.players.length > 0) {
    game.currentPlayerIndex = nextIndex(game, steps);
  }
}
// =====================================
// RECORD PLAYER FINISH POSITION
// =====================================

function recordFinisher(
  game: GameState,
  playerId: string
): void {
  if (!game.rankings.includes(playerId)) {
    game.rankings.push(playerId);
  }
}

// =====================================
// FINISH PENDING UNO CATCH
// =====================================

function finishPendingUnoCatch(game: GameState): boolean {
  if (!game.pendingUnoCatch) return false;

  const offenderId = game.pendingUnoCatch;

  game.pendingUnoCatch = null;
  game.pendingFinishPlayerId = offenderId;

  // The catch window expired without a successful catch.
  recordFinisher(game, offenderId);

  game.lastAction =
    `${offenderId} finished. Choose Go Back or Spectate.`;

  return true;
}

// =====================================
// CARD VALIDATION
// =====================================

export function canPlayCard(
  card: Card,
  topCard: Card,
  currentColor: CardColor
): boolean {
  if (card.color === "wild") return true;

  return (
    card.color === currentColor ||
    card.value === topCard.value
  );
}

// =====================================
// DRAW PILE
// =====================================

function refillDrawPile(game: GameState): void {
  if (game.drawPile.length > 0 || game.discardPile.length <= 1) {
    return;
  }

  const topCard = game.discardPile.pop()!;

  game.drawPile = shuffleDeck(game.discardPile);
  game.discardPile = [topCard];
}

// =====================================
// DRAW CARD
// =====================================

export function drawCard(
  game: GameState,
  playerId: string
): Card | null {
  if (finishPendingUnoCatch(game)) return null;

  if (
    game.winnerId ||
    game.pendingFinishPlayerId ||
    game.pendingChallenge
  ) {
    return null;
  }

  const player = game.players[game.currentPlayerIndex];

  if (!player || player.playerId !== playerId) return null;

  refillDrawPile(game);

  const card = game.drawPile.pop();

  if (!card) return null;

  player.cards.push(card);
  advanceTurn(game);

  game.lastAction = `${playerId} drew a card`;

  return card;
}

// =====================================
// PLAY CARD
// =====================================

export function playCard(
  game: GameState,
  playerId: string,
  cardId: string,
  chosenColor?: CardColor
): boolean {
  if (finishPendingUnoCatch(game)) return false;

  if (
    game.winnerId ||
    game.pendingFinishPlayerId ||
    game.pendingChallenge
  ) {
    return false;
  }

  const player = game.players[game.currentPlayerIndex];

  if (!player || player.playerId !== playerId) return false;

  const cardIndex = player.cards.findIndex(
    card => card.id === cardId
  );

  if (cardIndex === -1) return false;

  const card = player.cards[cardIndex];
  const topCard = game.discardPile[game.discardPile.length - 1];

  if (!canPlayCard(card, topCard, game.currentColor)) return false;

  if (
    card.color === "wild" &&
    (!chosenColor || !COLORS.includes(chosenColor))
  ) {
    return false;
  }

  const hadMatchingColor = player.cards.some(
    (other, index) =>
      index !== cardIndex &&
      other.color === game.currentColor
  );

  const hadCalledUno = player.unoCalled;

  player.cards.splice(cardIndex, 1);
  game.discardPile.push(card);

  if (card.color === "wild") {
    game.currentColor = chosenColor!;
  } else {
    game.currentColor = card.color;
  }

  // =====================================
  // PLAYER FINISHED
  // =====================================

  if (player.cards.length === 0) {
    player.unoCalled = false;

    if (!hadCalledUno) {
      game.pendingUnoCatch = playerId;
      advanceTurn(game);

      game.lastAction =
        `${playerId} played their last card without calling UNO. Catch them!`;

      return true;
    }

   game.pendingFinishPlayerId = playerId;

// Record the official finishing position.
recordFinisher(game, playerId);

game.lastAction =
  `${playerId} finished. Choose Go Back or Spectate.`;

return true;
  }

  // =====================================
  // NORMAL CARD PLAY
  // =====================================

  player.unoCalled = false;

  switch (card.value) {
    case "skip":
      advanceTurn(game, 2);
      break;

    case "reverse":
      game.direction = game.direction === 1 ? -1 : 1;

      if (game.players.length === 2) {
        advanceTurn(game, 2);
      } else {
        advanceTurn(game);
      }
      break;

    case "draw-two": {
      advanceTurn(game);

      const target = game.players[game.currentPlayerIndex];

      for (let i = 0; i < 2; i++) {
        refillDrawPile(game);

        const drawn = game.drawPile.pop();

        if (drawn) target.cards.push(drawn);
      }

      advanceTurn(game);
      break;
    }

    case "wild-draw-four": {
      advanceTurn(game);

      game.pendingChallenge = {
        offenderId: playerId,
        challengerId: game.players[game.currentPlayerIndex].playerId,
        hadMatchingColor,
        chosenColor: game.currentColor
      };

      break;
    }

    default:
      advanceTurn(game);
  }

  game.lastAction = `${playerId} played ${card.value}`;

  return true;
}

// =====================================
// WILD DRAW FOUR CHALLENGE
// =====================================

export function challengeWildDrawFour(
  game: GameState,
  challengerId: string
): boolean {
  if (game.winnerId || game.pendingFinishPlayerId) return false;

  const challenge = game.pendingChallenge;

  if (!challenge || challenge.challengerId !== challengerId) {
    return false;
  }

  const offender = game.players.find(
    player => player.playerId === challenge.offenderId
  );

  const challenger = game.players.find(
    player => player.playerId === challenge.challengerId
  );

  if (!offender || !challenger) return false;

  if (challenge.hadMatchingColor) {
    for (let i = 0; i < 4; i++) {
      refillDrawPile(game);

      const card = game.drawPile.pop();

      if (card) offender.cards.push(card);
    }

    game.currentPlayerIndex = game.players.findIndex(
      player => player.playerId === challengerId
    );

    game.lastAction = "Wild Draw Four challenge successful";
  } else {
    for (let i = 0; i < 6; i++) {
      refillDrawPile(game);

      const card = game.drawPile.pop();

      if (card) challenger.cards.push(card);
    }

    advanceTurn(game);

    game.lastAction = "Wild Draw Four challenge failed";
  }

  game.pendingChallenge = null;

  return true;
}

 // =====================================
// ACCEPT WILD DRAW FOUR
// =====================================

export function acceptWildDrawFour(
  game: GameState,
  playerId: string
): boolean {
  if (game.winnerId || game.pendingFinishPlayerId) {
    return false;
  }

  const challenge = game.pendingChallenge;

  if (!challenge || challenge.challengerId !== playerId) {
    return false;
  }

  const challenger = game.players.find(
    player => player.playerId === playerId
  );

  if (!challenger) return false;

  // Give the challenger four penalty cards.
  for (let i = 0; i < 4; i++) {
    refillDrawPile(game);

    const card = game.drawPile.pop();

    if (card) {
      challenger.cards.push(card);
    }
  }

  // Clear the challenge and skip the challenger's turn.
  game.pendingChallenge = null;
  advanceTurn(game);

  game.lastAction =
    `${playerId} accepted Wild Draw Four and drew 4 cards`;

  return true;
}

// =====================================
// CALL UNO
// =====================================

export function callUno(
  game: GameState,
  playerId: string
): boolean {
  if (
    game.winnerId ||
    game.pendingUnoCatch ||
    game.pendingFinishPlayerId
  ) {
    return false;
  }

  const player = game.players.find(
    item => item.playerId === playerId
  );

  if (!player || player.cards.length !== 1) {
    return false;
  }

  player.unoCalled = true;

  game.lastAction = `${playerId} called UNO`;

  return true;
}

// =====================================
// CATCH UNO
// =====================================

export function catchUno(
  game: GameState,
  caughtPlayerId: string
): boolean {
  if (
    game.winnerId ||
    game.pendingChallenge ||
    game.pendingFinishPlayerId
  ) {
    return false;
  }

  if (game.pendingUnoCatch !== caughtPlayerId) {
    return false;
  }

  const caughtPlayer = game.players.find(
    player => player.playerId === caughtPlayerId
  );

  if (!caughtPlayer || caughtPlayer.cards.length !== 0) {
    return false;
  }

  // Give the offender two penalty cards.
  for (let i = 0; i < 2; i++) {
    refillDrawPile(game);

    const card = game.drawPile.pop();

    if (card) caughtPlayer.cards.push(card);
  }

  game.pendingUnoCatch = null;

  game.lastAction =
    `${caughtPlayerId} was caught without calling UNO and received 2 cards`;

  return true;
}
