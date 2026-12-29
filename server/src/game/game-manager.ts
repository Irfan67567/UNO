
import {
  createDeck,
  shuffleDeck,
  type Card,
  type CardColor
} from "./deck.js";

export interface PlayerHand {
  playerId: string;
  cards: Card[];
  unoCalled: boolean;
}

export interface WildDrawFourChallenge {
  offenderId: string;
  challengerId: string;
  hadMatchingColor: boolean;
  chosenColor: CardColor;
}

export type FinishChoice = "go-back" | "spectate";

export interface GameState {
  players: PlayerHand[];

  finishedPlayers: string[];
  finishedHands: PlayerHand[];

  spectators: string[];
  spectatorHands: PlayerHand[];

  // Players are recorded in the order they finish.
  rankings: string[];

  drawPile: Card[];
  discardPile: Card[];

  currentPlayerIndex: number;
  direction: 1 | -1;
  currentColor: CardColor;

  // First-place player ID, assigned when game ends.
  winnerId: string | null;

  pendingChallenge: WildDrawFourChallenge | null;
  pendingUnoCatch: string | null;
  pendingFinishPlayerId: string | null;

  lastAction: string;
}

// =====================================
// START GAME
// =====================================

export function startGame(playerIds: string[]): GameState {
  if (playerIds.length < 2 || playerIds.length > 12) {
    throw new Error("Game requires 2 to 12 players.");
  }

  if (new Set(playerIds).size !== playerIds.length) {
    throw new Error("Player IDs must be unique.");
  }

  const deck = shuffleDeck(createDeck());

  const players: PlayerHand[] = playerIds.map(playerId => ({
    playerId,
    cards: deck.splice(0, 7),
    unoCalled: false
  }));

  const startingIndex = deck.findIndex(card =>
    card.color !== "wild" &&
    /^\d$/.test(card.value)
  );

  if (startingIndex === -1) {
    throw new Error("Could not find a starting number card.");
  }

  const startingCard = deck.splice(startingIndex, 1)[0];

  return {
    players,

    finishedPlayers: [],
    finishedHands: [],

    spectators: [],
    spectatorHands: [],

    rankings: [],

    drawPile: deck,
    discardPile: [startingCard],

    currentPlayerIndex: 0,
    direction: 1,
    currentColor: startingCard.color as CardColor,

    winnerId: null,

    pendingChallenge: null,
    pendingUnoCatch: null,
    pendingFinishPlayerId: null,

    lastAction: "Game started"
  };
}

// =====================================
// PUBLIC GAME STATE
// =====================================

export function getPublicGameState(game: GameState) {
  const topCard = game.discardPile[
    game.discardPile.length - 1
  ];

  return {
    currentPlayerIndex: game.currentPlayerIndex,

    currentPlayerId:
      game.players[game.currentPlayerIndex]?.playerId ?? null,

    direction: game.direction,
    topCard,
    currentColor: game.currentColor,

    drawPileCount: game.drawPile.length,
    discardPileCount: game.discardPile.length,

    players: game.players.map(player => ({
      playerId: player.playerId,
      cardCount: player.cards.length,
      unoCalled: player.unoCalled
    })),

    finishedPlayers: game.finishedPlayers,
    spectators: game.spectators,

    rankings: game.rankings,

    winnerId: game.winnerId,
    pendingChallenge: game.pendingChallenge,
    pendingUnoCatch: game.pendingUnoCatch,
    pendingFinishPlayerId: game.pendingFinishPlayerId,

    lastAction: game.lastAction
  };
}

// =====================================
// PLAYER HAND
// =====================================

export function getPlayerHand(
  game: GameState,
  playerId: string
): Card[] {
  return (
    game.players.find(
      player => player.playerId === playerId
    )?.cards ?? []
  );
}

// =====================================
// SPECTATOR GAME STATE
// =====================================

export function getSpectatorGameState(game: GameState) {
  return {
    ...getPublicGameState(game),

    allPlayerHands: [
      ...game.players,
      ...game.finishedHands,
      ...game.spectatorHands
    ].map(player => ({
      playerId: player.playerId,
      cards: player.cards,
      unoCalled: player.unoCalled
    }))
  };
}
// =====================================
// AUTOMATIC PLAYER FINISH
// =====================================

export function finishPlayer(
  game: GameState,
  playerId: string
): boolean {
  const playerIndex = game.players.findIndex(
    player => player.playerId === playerId
  );

  if (playerIndex === -1) return false;

  const previousCurrentIndex = game.currentPlayerIndex;
  const wasCurrentPlayer = playerIndex === previousCurrentIndex;

  const [player] = game.players.splice(playerIndex, 1);

  // Preserve actual finishing order.
  if (!game.rankings.includes(playerId)) {
    game.rankings.push(playerId);
  }

  if (!game.finishedPlayers.includes(playerId)) {
    game.finishedPlayers.push(playerId);
  }

  game.finishedHands.push(player);

  game.pendingFinishPlayerId = null;

  if (game.pendingUnoCatch === playerId) {
    game.pendingUnoCatch = null;
  }

  // Last remaining player is the loser.
  if (game.players.length === 1) {
    const lastPlayerId = game.players[0].playerId;

    if (!game.rankings.includes(lastPlayerId)) {
      game.rankings.push(lastPlayerId);
    }

    game.currentPlayerIndex = 0;
    game.winnerId = game.rankings[0] ?? null;

    game.lastAction = "Game over! Final player is the loser.";

    return true;
  }

  // Adjust the next player's turn.
  if (playerIndex < previousCurrentIndex) {
    game.currentPlayerIndex--;
  } else if (wasCurrentPlayer) {
    game.currentPlayerIndex =
      game.direction === 1
        ? playerIndex % game.players.length
        : (playerIndex - 1 + game.players.length) %
          game.players.length;
  }

  game.lastAction = `${playerId} finished their cards.`;

  return true;
}
// =====================================
// FINISH PLAYER CHOICE
// GO BACK / SPECTATE
// =====================================

export function chooseFinishOption(
  game: GameState,
  playerId: string,
  choice: FinishChoice
): boolean {
  if (choice !== "go-back" && choice !== "spectate") {
    return false;
  }

  if (!game.finishedPlayers.includes(playerId)) {
    return false;
  }

  const handIndex = game.finishedHands.findIndex(
    player => player.playerId === playerId
  );

  if (handIndex === -1) return false;

  if (choice === "spectate") {
    const [player] = game.finishedHands.splice(handIndex, 1);

    game.spectators.push(playerId);
    game.spectatorHands.push(player);

    game.lastAction = `${playerId} is now spectating`;
  } else {
    game.lastAction = `${playerId} returned to the home screen`;
  }

  return true;
}
 
// =====================================
// REMOVE DISCONNECTED PLAYER
// =====================================

export function removePlayerFromGame(
  game: GameState,
  playerId: string
): void {
  const removedIndex = game.players.findIndex(
    player => player.playerId === playerId
  );

  if (removedIndex === -1) {
    const finishedIndex = game.finishedHands.findIndex(
      player => player.playerId === playerId
    );

    if (finishedIndex !== -1) {
      game.finishedHands.splice(finishedIndex, 1);
      game.finishedPlayers =
        game.finishedPlayers.filter(id => id !== playerId);
    }

    const spectatorIndex = game.spectatorHands.findIndex(
      player => player.playerId === playerId
    );

    if (spectatorIndex !== -1) {
      game.spectatorHands.splice(spectatorIndex, 1);
      game.spectators =
        game.spectators.filter(id => id !== playerId);
    }

    return;
  }

  const currentIndex = game.currentPlayerIndex;
  const wasCurrentPlayer = removedIndex === currentIndex;

  game.players.splice(removedIndex, 1);

  if (game.pendingUnoCatch === playerId) {
    game.pendingUnoCatch = null;
  }

  if (game.pendingFinishPlayerId === playerId) {
    game.pendingFinishPlayerId = null;
  }

  if (
    game.pendingChallenge?.offenderId === playerId ||
    game.pendingChallenge?.challengerId === playerId
  ) {
    game.pendingChallenge = null;
  }

  if (game.players.length === 0) {
    game.winnerId = null;
    game.currentPlayerIndex = 0;
    game.lastAction = "All players disconnected";
    return;
  }

  if (removedIndex < currentIndex) {
    game.currentPlayerIndex--;
  } else if (wasCurrentPlayer) {
    game.currentPlayerIndex %= game.players.length;
  }

  if (game.players.length === 1) {
    // A disconnected player is not automatically ranked
    // as a normal finisher.
    game.lastAction = "Other player disconnected";
    return;
  }

  game.lastAction = wasCurrentPlayer
    ? "Current player disconnected"
    : "Player disconnected";
}
