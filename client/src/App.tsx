
import { useEffect, useRef, useState, type CSSProperties } from "react";
import {
  Users, Plus, ArrowRight, Zap, Trophy, ShieldCheck, Copy,
  Crown, LogOut, Play, Wifi, WifiOff, RotateCcw
} from "lucide-react";
import { socket } from "./socket/socket";
import AuthPage from "./AuthPage";
import "./App.css";

type RoomPlayer = {
  id: string;
  name: string;
  connected: boolean;
};

type RoomData = {
  code: string;
  hostId: string;
  players: RoomPlayer[];
  maxPlayers: number;
  gameStarted: boolean;
};

type CreatedRoom = {
  code: string;
  playerId: string;
  reconnectToken: string;
};

type CardColor = "red" | "blue" | "green" | "yellow";

type Card = {
  id: string;
  color: CardColor | "wild";
  value:
    | "0" | "1" | "2" | "3" | "4" | "5"
    | "6" | "7" | "8" | "9"
    | "skip" | "reverse" | "draw-two"
    | "wild" | "wild-draw-four";
};

type PublicGameState = {
  currentPlayerIndex: number;
  currentPlayerId: string;
  direction: 1 | -1;
  topCard: Card;
  currentColor: CardColor;
  drawPileCount: number;
  discardPileCount: number;
  pendingUnoCatch: string | null;
  pendingFinishPlayerId: string | null;
  players: {
    playerId: string;
    cardCount: number;
    unoCalled: boolean;
  }[];
  rankings: string[];
  finishedPlayers: string[];
spectators: string[];
  winnerId: string | null;
  pendingChallenge: {
    offenderId: string;
    challengerId: string;
    hadMatchingColor: boolean;
    chosenColor: CardColor;
  } | null;
  lastAction: string;
};

const CARD_COLORS: CardColor[] = [
  "red", "blue", "green", "yellow"
];

const CARD_COLOR_HEX: Record<CardColor, string> = {
  red: "#ef4444",
  blue: "#3b82f6",
  green: "#22c55e",
  yellow: "#eab308"
};

function cardLabel(value: Card["value"]) {
  if (value === "draw-two") return "+2";
  if (value === "wild-draw-four") return "+4";
  if (value === "reverse") return "↻";
  if (value === "skip") return "⊘";
  if (value === "wild") return "WILD";
  return value;
}

function cardBackground(card: Card) {
  return card.color === "wild"
    ? "linear-gradient(135deg,#ef4444,#eab308 34%,#22c55e 67%,#3b82f6)"
    : CARD_COLOR_HEX[card.color];
}

function App() {
  const [isAuthenticated, setIsAuthenticated] = useState(false);

  const [roomCode, setRoomCode] = useState("");
  const [playerName, setPlayerName] = useState("");
  const [activeMode, setActiveMode] = useState<"create" | "join">("create");

  const [message, setMessage] = useState("");
  const [gameMessage, setGameMessage] = useState("");
  const [serverConnected, setServerConnected] = useState(false);
  const [isCreating, setIsCreating] = useState(false);

  const [createdRoom, setCreatedRoom] = useState<CreatedRoom | null>(null);
  const [roomData, setRoomData] = useState<RoomData | null>(null);
  const [myPlayerId, setMyPlayerId] = useState("");

  const [myCards, setMyCards] = useState<Card[]>([]);
  const [gameState, setGameState] = useState<PublicGameState | null>(null);

  const [pendingWildCard, setPendingWildCard] = useState<Card | null>(null);
  const [pendingWildOrigin, setPendingWildOrigin] = useState<{
    x: number;
    y: number;
    width: number;
    height: number;
  } | null>(null);

  const [cardFlight, setCardFlight] = useState<{
    card: Card;
    x: number;
    y: number;
    width: number;
    height: number;
    dx: number;
    dy: number;
  } | null>(null);

  const discardCardRef = useRef<HTMLDivElement | null>(null);
  const flightTimer = useRef<number | null>(null);
  const requestTimeout = useRef<number | null>(null);

  const isInLobby = Boolean(createdRoom && roomData);

  const isInGame = Boolean(gameState && createdRoom);

  const isMyTurn = Boolean(
    gameState &&
    gameState.currentPlayerId === myPlayerId &&
    !gameState.winnerId
  );

  const myGamePlayer = gameState?.players.find(
    player => player.playerId === myPlayerId
  );

  const canCallUno =
    myCards.length === 1 &&
    Boolean(myGamePlayer && !myGamePlayer.unoCalled);

  const isHost =
    roomData !== null && roomData.hostId === myPlayerId;

  const canStartGame =
    roomData !== null &&
    roomData.players.length >= 2 &&
    roomData.players.every(player => player.connected);

  const topCard = gameState?.topCard;

  const playerNameFor = (id: string) =>
    roomData?.players.find(player => player.id === id)?.name ?? "Player";

  // =========================================
  // SOCKET CONNECTION
  // =========================================

   
  // =========================================
  // SOCKET CONNECTION
  // =========================================

  useEffect(() => {
    const handleConnect = () => {
      setServerConnected(true);
      console.log("Connected to UNO server:", socket.id);
    };

    const handleDisconnect = () => {
      setServerConnected(false);
      console.log("Disconnected from UNO server");
    };

    const handleRoomUpdate = (data: RoomData) => {
      setRoomData(data);
    };

    const handleRoomError = (data: { message?: string } | string) => {
      if (requestTimeout.current !== null) {
        window.clearTimeout(requestTimeout.current);
        requestTimeout.current = null;
      }

      const error =
        typeof data === "string"
          ? data
          : data.message || "Something went wrong.";

      setMessage(error);
      setGameMessage(error);
      setIsCreating(false);
    };

    const handleGameStarted = (data: {
      cards: Card[];
      gameState: PublicGameState;
    }) => {
      setMyCards(data.cards ?? []);
      setGameState(data.gameState);
      setGameMessage("Game started! Good luck!");
      setMessage("");
      setPendingWildCard(null);
      setPendingWildOrigin(null);
    };

    const handleGameState = (data: PublicGameState) => {
      setGameState(data);
    };

    const handleHandUpdated = (data: { cards: Card[] }) => {
      setMyCards(data.cards ?? []);
    };

    const handleCardDrawn = (data: { card: Card }) => {
      if (data?.card) setGameMessage("You drew a card.");
    };

    const handleGameEnded = (data: {
      winnerId: string;
      message?: string;
    }) => {
      setGameMessage(data.message || "Game over!");
    };

    const handleFinishOptionSelected = (data: {
      choice: "go-back" | "spectate";
    }) => {
      if (data.choice === "go-back") {
        setCreatedRoom(null);
        setRoomData(null);
        setMyPlayerId("");
        setMyCards([]);
        setGameState(null);
        setPendingWildCard(null);
        setPendingWildOrigin(null);
        setCardFlight(null);
        setGameMessage("");
        setMessage("");
      }
    };

    socket.on("connect", handleConnect);
    socket.on("disconnect", handleDisconnect);
    socket.on("room-updated", handleRoomUpdate);
    socket.on("room-error", handleRoomError);
    socket.on("game-started", handleGameStarted);
    socket.on("game-state", handleGameState);
    socket.on("hand-updated", handleHandUpdated);
    socket.on("card-drawn", handleCardDrawn);
    socket.on("game-ended", handleGameEnded);
    socket.on("finish-option-selected", handleFinishOptionSelected);

    socket.connect();

    return () => {
      socket.off("connect", handleConnect);
      socket.off("disconnect", handleDisconnect);
      socket.off("room-updated", handleRoomUpdate);
      socket.off("room-error", handleRoomError);
      socket.off("game-started", handleGameStarted);
      socket.off("game-state", handleGameState);
      socket.off("hand-updated", handleHandUpdated);
      socket.off("card-drawn", handleCardDrawn);
      socket.off("game-ended", handleGameEnded);
      socket.off("finish-option-selected", handleFinishOptionSelected);

      socket.disconnect();

      if (requestTimeout.current !== null) {
        window.clearTimeout(requestTimeout.current);
      }

      if (flightTimer.current !== null) {
        window.clearTimeout(flightTimer.current);
      }
    };
  }, []);

  // =========================================
  // CREATE / JOIN ROOM
  // =========================================

  const handleContinue = () => {
    if (!playerName.trim()) {
      setMessage("Please enter your player name.");
      return;
    }

    if (!serverConnected) {
      setMessage("Server is not connected. Please try again.");
      return;
    }

    if (activeMode === "join" && roomCode.trim().length !== 6) {
      setMessage("Please enter a valid 6-character room code.");
      return;
    }

    setIsCreating(true);
    setMessage("");
    setCreatedRoom(null);
    setRoomData(null);
    setGameState(null);
    setMyCards([]);

    const handleRoomResponse = (data: {
      code?: string;
      roomCode?: string;
      playerId: string;
      reconnectToken: string;
    }) => {
      if (requestTimeout.current !== null) {
        window.clearTimeout(requestTimeout.current);
        requestTimeout.current = null;
      }

      const code = data.code ?? data.roomCode;

      if (!code) {
        setMessage("Room code was not received.");
        setIsCreating(false);
        return;
      }

      setCreatedRoom({
        code,
        playerId: data.playerId,
        reconnectToken: data.reconnectToken
      });

      setMyPlayerId(data.playerId);
      setMessage("Successfully entered the room!");
      setIsCreating(false);
    };

    const handleTimeout = () => {
      socket.off("room-created", handleRoomResponse);
      socket.off("room-joined", handleRoomResponse);

      setMessage("Server did not respond. Please try again.");
      setIsCreating(false);
      requestTimeout.current = null;
    };

    requestTimeout.current = window.setTimeout(handleTimeout, 8000);

    if (activeMode === "create") {
      socket.once("room-created", handleRoomResponse);
      socket.emit("create-room", {
        playerName: playerName.trim()
      });
    } else {
      socket.once("room-joined", handleRoomResponse);
      socket.emit("join-room", {
        roomCode: roomCode.trim().toUpperCase(),
        playerName: playerName.trim()
      });
    }
  };

  const copyRoomCode = async () => {
    if (!createdRoom) return;

    try {
      await navigator.clipboard.writeText(createdRoom.code);
      setMessage("Room code copied successfully!");
    } catch {
      setMessage("Could not copy code. Please copy it manually.");
    }
  };

  const handleStartGame = () => {
    if (!roomData || roomData.hostId !== myPlayerId) {
      setMessage("Only the host can start the game.");
      return;
    }

    if (roomData.players.length < 2) {
      setMessage("At least 2 players are required.");
      return;
    }

    if (roomData.players.some(player => !player.connected)) {
      setMessage("Wait until all players are connected.");
      return;
    }

    setMessage("Starting game...");
    socket.emit("start-game");
  };

  const handleLeaveRoom = () => {
    socket.emit("leave-room");

    setCreatedRoom(null);
    setRoomData(null);
    setMyPlayerId("");
    setMyCards([]);
    setGameState(null);
    setPendingWildCard(null);
    setPendingWildOrigin(null);
    setCardFlight(null);

    setMessage("");
    setGameMessage("");
    setRoomCode("");
    setActiveMode("create");

    if (flightTimer.current !== null) {
      window.clearTimeout(flightTimer.current);
      flightTimer.current = null;
    }
  };

  // =========================================
  // CARD ANIMATION
  // =========================================

  const animateCardPlay = (
    card: Card,
    origin: { x: number; y: number; width: number; height: number },
    chosenColor?: CardColor
  ) => {
    if (!discardCardRef.current || cardFlight) return;

    const destination = discardCardRef.current.getBoundingClientRect();

    setCardFlight({
      card,
      x: origin.x,
      y: origin.y,
      width: origin.width,
      height: origin.height,
      dx:
        destination.left + destination.width / 2 -
        (origin.x + origin.width / 2),
      dy:
        destination.top + destination.height / 2 -
        (origin.y + origin.height / 2)
    });

    flightTimer.current = window.setTimeout(() => {
      socket.emit("play-card", {
        cardId: card.id,
        ...(chosenColor ? { color: chosenColor } : {})
      });

      setGameMessage("Playing card...");
      setCardFlight(null);
      flightTimer.current = null;
    }, 450);
  };

  const playCard = (card: Card, element: HTMLButtonElement) => {
    if (!isMyTurn) {
      setGameMessage("Wait for your turn.");
      return;
    }

    if (cardFlight) return;

    const rect = element.getBoundingClientRect();

    const origin = {
      x: rect.left,
      y: rect.top,
      width: rect.width,
      height: rect.height
    };

    if (card.color === "wild") {
      setPendingWildCard(card);
      setPendingWildOrigin(origin);
      return;
    }

    animateCardPlay(card, origin);
  };

  const chooseWildColor = (color: CardColor) => {
    if (!pendingWildCard || !pendingWildOrigin) return;

    animateCardPlay(pendingWildCard, pendingWildOrigin, color);

    setPendingWildCard(null);
    setPendingWildOrigin(null);
    setGameMessage(`Playing Wild. Color selected: ${color}.`);
  };

  // =========================================
  // GAME ACTIONS
  // =========================================

  const drawCard = () => {
    if (!isMyTurn) {
      setGameMessage("Wait for your turn.");
      return;
    }

    if (gameState?.pendingChallenge || pendingWildCard) return;

    socket.emit("draw-card");
    setGameMessage("Drawing card...");
  };

  const callUno = () => {
    socket.emit("call-uno");
    setGameMessage("UNO called!");
  };

  const catchUno = (playerId: string, name: string) => {
    socket.emit("catch-uno", {
      targetPlayerId: playerId
    });

    setGameMessage(`Catching ${name} for missing UNO!`);
  };

  const challengeWildDrawFour = () => {
    socket.emit("challenge-wild-draw-four");
    setGameMessage("Challenging the Wild Draw Four...");
  };

  const acceptWildDrawFour = () => {
    socket.emit("accept-wild-draw-four");
    setGameMessage("Accepting +4 penalty...");
  };

  // =========================================
  // AUTHENTICATION
  // =========================================

  if (!isAuthenticated) {
    return (
      <AuthPage
        onContinue={(name) => {
          setPlayerName(name);
          setIsAuthenticated(true);
        }}
      />
    );
  }

  // =========================================
  // UI
  // =========================================

  return (
    <main className="app">

      {/* NAVBAR */}

      <nav className="navbar">
        <a className="brand" href="/">
          <div className="brand-icon">U</div>
          <span>
            UNO<span className="brand-highlight">VERSE</span>
          </span>
        </a>

        <div className="nav-right">
          <span
            className="online-indicator"
            style={{
              background: serverConnected ? "#39e58c" : "#ef4444"
            }}
          />

          <span className="online-text">
            {serverConnected ? "SERVER CONNECTED" : "CONNECTING..."}
          </span>

          <div className="nav-avatar">
            {playerName.slice(0, 1).toUpperCase() || "U"}
          </div>
        </div>
      </nav>

      {/* HERO */}

      {!isInGame && (
        <section className="hero">
          <div className="hero-content">
            <div className="eyebrow">
              <Zap size={14} />
              THE ULTIMATE CARD BATTLE
            </div>

            <h1>
              PLAY YOUR
              <br />
              <span className="gradient-text">NEXT MOVE.</span>
            </h1>

            <p className="hero-description">
              Challenge your friends, play your cards,
              and become the ultimate UNO champion.
            </p>

            <div className="hero-stats">
              <div className="stat">
                <Users size={19} />
                <div>
                  <strong>2–12</strong>
                  <span>PLAYERS</span>
                </div>
              </div>

              <div className="stat-divider" />

              <div className="stat">
                <Trophy size={19} />
                <div>
                  <strong>216</strong>
                  <span>CARDS</span>
                </div>
              </div>

              <div className="stat-divider" />

              <div className="stat">
                <ShieldCheck size={19} />
                <div>
                  <strong>LIVE</strong>
                  <span>MULTIPLAYER</span>
                </div>
              </div>
            </div>
          </div>

          <div className="card-art" aria-hidden="true">
            <div className="playing-card card-blue">7</div>
            <div className="playing-card card-yellow">2</div>
            <div className="playing-card card-green">5</div>
            <div className="playing-card card-red">
              <span>UNO</span>
            </div>
            <div className="card-glow" />
          </div>
        </section>
      )}

      {/* HOME SCREEN */}

      {!isInLobby && !isInGame && (
        <section className="game-section">
          <div className="section-heading">
            <div>
              <span className="section-label">GET STARTED</span>
              <h2>Enter the game</h2>
            </div>
            <span className="mode-tag">QUICK PLAY</span>
          </div>

          <div className="game-panel">
            <div className="mode-switch">
              <button
                className={activeMode === "create" ? "mode-button active" : "mode-button"}
                onClick={() => {
                  setActiveMode("create");
                  setMessage("");
                }}
              >
                <Plus size={17} />
                Create Room
              </button>

              <button
                className={activeMode === "join" ? "mode-button active" : "mode-button"}
                onClick={() => {
                  setActiveMode("join");
                  setMessage("");
                }}
              >
                <Users size={17} />
                Join Room
              </button>
            </div>

            <div className="form-content">
              <label htmlFor="playerName">YOUR PLAYER NAME</label>

              <input
                id="playerName"
                type="text"
                maxLength={16}
                placeholder="Enter your nickname"
                value={playerName}
                onChange={event => setPlayerName(event.target.value)}
              />

              {activeMode === "join" && (
                <>
                  <label htmlFor="roomCode">ROOM CODE</label>

                  <div className="room-input">
                    <input
                      id="roomCode"
                      type="text"
                      maxLength={6}
                      placeholder="e.g. A8K2P1"
                      value={roomCode}
                      onChange={event =>
                        setRoomCode(event.target.value.toUpperCase())
                      }
                    />
                    <Copy size={18} />
                  </div>
                </>
              )}

              <button
                className="play-button"
                onClick={handleContinue}
                disabled={isCreating || !serverConnected}
              >
                {isCreating
                  ? "PLEASE WAIT..."
                  : activeMode === "create"
                    ? "CREATE GAME"
                    : "JOIN GAME"}
                <ArrowRight size={19} />
              </button>

              {message && (
                <p className="form-message">{message}</p>
              )}

              <p className="form-note">
                <ShieldCheck size={14} />
                Your multiplayer game is powered by UNOVERSE.
              </p>
            </div>
          </div>
        </section>
      )}

      {/* MULTIPLAYER LOBBY */}

      {isInLobby && !isInGame && roomData && createdRoom && (
        <section className="game-section">
          <div className="section-heading">
            <div>
              <span className="section-label">MULTIPLAYER</span>
              <h2>Game Lobby</h2>
            </div>
            <span className="mode-tag">WAITING FOR PLAYERS</span>
          </div>

          <div className="game-panel">
            <div className="room-code-panel">
              <span className="section-label">YOUR ROOM CODE</span>
              <h1>{roomData.code}</h1>
              <button className="mode-button active" onClick={copyRoomCode}>
                <Copy size={16} />
                Copy Room Code
              </button>
            </div>

            <div className="lobby-heading">
              <h2>Players in Room</h2>
              <span className="mode-tag">
                {roomData.players.length}/{roomData.maxPlayers} PLAYERS
              </span>
            </div>

            <div className="lobby-grid">
              {Array.from(
                { length: roomData.maxPlayers },
                (_, index) => {
                  const player = roomData.players[index];

                  return (
                    <div
                      key={player?.id ?? `empty-${index}`}
                      className={`lobby-player ${player ? "occupied" : "empty"}`}
                    >
                      {player ? (
                        <>
                          <div className="lobby-player-top">
                            <Users size={22} />
                            {player.id === roomData.hostId && (
                              <Crown size={19} color="#facc15" />
                            )}
                          </div>

                          <strong>
                            {player.name}
                            {player.id === myPlayerId && " (You)"}
                          </strong>

                          <div className={`connection-status ${player.connected ? "connected" : "disconnected"}`}>
                            {player.connected
                              ? <Wifi size={13} />
                              : <WifiOff size={13} />}
                            {player.connected ? "Connected" : "Disconnected"}
                          </div>

                          {player.id === roomData.hostId && (
                            <span className="host-label">ROOM HOST</span>
                          )}
                        </>
                      ) : (
                        <div className="empty-player">
                          <Users size={22} />
                          <p>Waiting for player...</p>
                        </div>
                      )}
                    </div>
                  );
                }
              )}
            </div>

            {message && <p className="form-message">{message}</p>}

            <button
              className="play-button"
              onClick={handleStartGame}
              disabled={!isHost || !canStartGame || roomData.gameStarted}
            >
              <Play size={18} />
              {roomData.gameStarted
                ? "GAME STARTED"
                : !isHost
                  ? "WAITING FOR HOST"
                  : !canStartGame
                    ? "WAITING FOR PLAYERS"
                    : "START GAME"}
              <ArrowRight size={19} />
            </button>

            {!canStartGame && !roomData.gameStarted && (
              <p className="form-note">
                At least 2 connected players are required to start.
              </p>
            )}

            <button className="mode-button leave-room-button" onClick={handleLeaveRoom}>
              <LogOut size={17} />
              Leave Room
            </button>
          </div>
        </section>
      )}

      {/* LIVE GAME */}

      {isInGame && gameState && createdRoom && (
        <section className="game-section live-game-section">

          <div className="arena-heading">
            <div>
              <span className="section-label">
                ROOM {createdRoom.code}
              </span>
              <h2>UNO Battle Arena</h2>
              <p className="arena-subtitle">
                Every card counts. Every move matters.
              </p>
            </div>

            <span className={isMyTurn ? "turn-pill my-turn" : "turn-pill"}>
              <span className="turn-dot" />
              {gameState.winnerId
                ? "GAME FINISHED"
                : isMyTurn
                  ? "YOUR TURN"
                  : "OPPONENT'S TURN"}
            </span>
          </div>

          <div className="game-panel arena-panel">

            {/* STATUS BAR */}

            <div className="arena-statusbar">
              <div className="turn-copy">
                <span className="section-label">CURRENT TURN</span>
                <strong>
                  {gameState.winnerId
                    ? `${playerNameFor(gameState.winnerId)} wins!`
                    : gameState.currentPlayerId === myPlayerId
                      ? "It's your turn!"
                      : `${playerNameFor(gameState.currentPlayerId)} is playing`}
                </strong>
              </div>

              <div className="active-color-chip">
                <span className="active-color-label">ACTIVE COLOR</span>
                <span className="active-color-value">
                  <i
                    style={{
                      background: CARD_COLOR_HEX[gameState.currentColor],
                      boxShadow: `0 0 14px ${CARD_COLOR_HEX[gameState.currentColor]}`
                    }}
                  />
                  {gameState.currentColor}
                </span>
              </div>
            </div>

            {/* TABLE AND PLAYERS */}

            <div className="table-seating-area">

              {gameState.players.map((player, index) => {
                const isCurrent =
                  player.playerId === gameState.currentPlayerId;

                const isYou = player.playerId === myPlayerId;
                const totalPlayers = gameState.players.length;

                const angle =
                  (index / totalPlayers) * Math.PI * 2 - Math.PI / 2;

                const seatX = 50 + Math.cos(angle) * 36;
                const seatY = 50 + Math.sin(angle) * 35;

                return (
                  <div
                    key={player.playerId}
                    className={[
                      "table-seat",
                      isCurrent ? "is-current-player" : "",
                      isYou ? "is-you" : ""
                    ].filter(Boolean).join(" ")}
                    style={{
                      left: `${seatX}%`,
                      top: `${seatY}%`
                    }}
                  >
                    <div className="opponent-card-top">
                      <span className="opponent-avatar">
                        {playerNameFor(player.playerId)
                          .slice(0, 1).toUpperCase()}
                      </span>

                      <span className="seat-number">
                        SEAT {index + 1}
                      </span>

                      {isCurrent && (
                        <span className="playing-indicator">LIVE</span>
                      )}
                    </div>

                    <strong className="opponent-name">
                      {playerNameFor(player.playerId)}
                      {isYou ? " (You)" : ""}
                    </strong>

                    <div className="mini-player-hand">
                      {Array.from(
                        { length: Math.min(player.cardCount, 5) },
                        (_, cardIndex) => (
                          <span
                            key={cardIndex}
                            className="mini-uno-card"
                            style={{
                              left: `${cardIndex * 13}px`,
                              transform: `rotate(${(cardIndex - 2) * 7}deg)`
                            }}
                          >
                            UNO
                          </span>
                        )
                      )}
                    </div>

                    <div className="opponent-card-bottom">
                      <span>{player.cardCount} cards</span>
                      {player.unoCalled && (
                        <span className="uno-mini-badge">UNO!</span>
                      )}
                    </div>

                    {gameState.pendingUnoCatch === player.playerId && !isYou && (
                      <button
                        className="catch-uno-button"
                        onClick={() =>
                          catchUno(
                            player.playerId,
                            playerNameFor(player.playerId)
                          )
                        }
                      >
                        CATCH UNO
                      </button>
                    )}
                  </div>
                );
              })}

              {/* CENTRAL TABLE */}

              <div className="uno-table">

                <div className="table-topline">
                  <span>UNOVERSE ARENA</span>
                  <span className="table-direction">
                    {gameState.direction === 1
                      ? "↻ CLOCKWISE"
                      : "↺ REVERSE"}
                  </span>
                </div>

                <div className="table-play-area">

                  {/* DRAW PILE */}

                  <div className="draw-pile-wrap">
                    <span className="pile-label">DRAW PILE</span>

                    <button
                      className="draw-pile"
                      onClick={drawCard}
                      disabled={
                        !isMyTurn ||
                        Boolean(gameState.winnerId) ||
                        Boolean(gameState.pendingChallenge) ||
                        Boolean(pendingWildCard)
                      }
                      aria-label="Draw a card"
                    >
                      <span className="draw-card-logo">UNO</span>
                      <span className="draw-card-count">
                        {gameState.drawPileCount}
                      </span>
                    </button>

                    <span className="pile-hint">Tap to draw</span>
                  </div>

                  {/* TABLE CENTER */}

                  <div className="table-center-mark">
                    <span>U</span>
                    <small>YOUR NEXT MOVE</small>
                  </div>

                  {/* DISCARD PILE */}

                  <div className="discard-pile-wrap">
                    <span className="pile-label">TOP DISCARD</span>

                    {topCard && (
                      <div
                        ref={discardCardRef}
                        className="discard-card"
                        style={{ background: cardBackground(topCard) }}
                      >
                        <span className="discard-card-corner">
                          {cardLabel(topCard.value)}
                        </span>
                        <strong>{cardLabel(topCard.value)}</strong>
                        <span className="discard-card-bottom">
                          UNOVERSE
                        </span>
                      </div>
                    )}

                    <span className="pile-hint">
                      {gameState.discardPileCount} cards played
                    </span>
                  </div>
                </div>

                <div className="table-bottomline">
                  <span>
                    <i className="table-live-dot" />
                    LIVE MULTIPLAYER
                  </span>
                  <span>
                    {gameState.players.length} PLAYERS CONNECTED
                  </span>
                </div>

                {/* WILD DRAW FOUR CHALLENGE */}

                {gameState.pendingChallenge?.challengerId === myPlayerId && (
                  <div className="wild-draw-four-overlay">
                    <div className="challenge-icon">+4</div>
                    <span className="section-label">SPECIAL ACTION</span>
                    <h2>WILD DRAW FOUR!</h2>

                    <p>
                      {playerNameFor(gameState.pendingChallenge.offenderId)}
                      {" "}played +4. Challenge the move or accept the penalty?
                    </p>

                    <div className="challenge-actions">
                      <button
                        className="challenge-button"
                        onClick={challengeWildDrawFour}
                      >
                        CHALLENGE +4
                      </button>

                      <button
                        className="accept-button"
                        onClick={acceptWildDrawFour}
                      >
                        ACCEPT +4
                      </button>
                    </div>
                  </div>
                )}

                {/* WILD COLOR SELECTOR */}

                {pendingWildCard && (
                  <div className="wild-color-picker">
                    <span className="section-label">SPECIAL CARD</span>
                    <strong>CHOOSE YOUR COLOR</strong>

                    <div className="wild-color-options">
                      {CARD_COLORS.map(color => (
                        <button
                          key={color}
                          className={`wild-color-button wild-${color}`}
                          onClick={() => chooseWildColor(color)}
                        >
                          {color.toUpperCase()}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

              </div>
            </div>

            {/* YOUR HAND */}

            <div className="player-hand-section">
              <div className="hand-heading">
                <div>
                  <span className="section-label">YOUR HAND</span>
                  <h2>
                    {myCards.length} <span>CARDS</span>
                  </h2>
                </div>

                <div className="hand-actions">
                  {canCallUno && (
                    <button className="uno-call-button" onClick={callUno}>
                      CALL UNO!
                    </button>
                  )}

                  <button
                    className="draw-small-button"
                    onClick={drawCard}
                    disabled={
                      !isMyTurn ||
                      Boolean(gameState.winnerId) ||
                      Boolean(gameState.pendingChallenge) ||
                      Boolean(pendingWildCard)
                    }
                  >
                    DRAW CARD
                  </button>
                </div>
              </div>

              <div className="hand-cards">
                {myCards.map(card => (
                  <button
                    key={card.id}
                    className={`hand-card hand-card-${card.color}`}
                    onClick={event =>
                      playCard(card, event.currentTarget)
                    }
                    disabled={
                      !isMyTurn ||
                      Boolean(gameState.winnerId) ||
                      Boolean(pendingWildCard) ||
                      Boolean(gameState.pendingChallenge) ||
                      Boolean(cardFlight)
                    }
                    title={`${card.color} ${card.value}`}
                    style={{ background: cardBackground(card) }}
                  >
                    <span className="hand-card-corner">
                      {cardLabel(card.value)}
                    </span>
                    <strong>{cardLabel(card.value)}</strong>
                    <span className="hand-card-bottom">UNO</span>
                  </button>
                ))}

                {myCards.length === 0 && (
                  <p className="empty-hand-message">
                    No cards left. Waiting for the winner update...
                  </p>
                )}
              </div>

              {!isMyTurn && !gameState.winnerId && (
                <p className="form-note hand-wait-note">
                  Wait for your turn to play or draw.
                </p>
              )}
            </div>

            {/* CARD FLIGHT ANIMATION */}

            {cardFlight && (
              <div
                className="card-flight"
                style={{
                  left: cardFlight.x,
                  top: cardFlight.y,
                  width: cardFlight.width,
                  height: cardFlight.height,
                  "--flight-x": `${cardFlight.dx}px`,
                  "--flight-y": `${cardFlight.dy}px`,
                  background: cardBackground(cardFlight.card)
                } as CSSProperties & {
                  "--flight-x": string;
                  "--flight-y": string;
                }}
              >
                <span className="hand-card-corner">
                  {cardLabel(cardFlight.card.value)}
                </span>
                <strong>{cardLabel(cardFlight.card.value)}</strong>
                <span className="hand-card-bottom">UNO</span>
              </div>
            )}

          </div>

          {/* FINISH CHOICE */}

          gameState.finishedPlayers.includes(myPlayerId) &&
!gameState.spectators.includes(myPlayerId) &&
!gameState.winnerId && (
            <div className="winner-panel">
              <Trophy size={38} color="#facc15" />
              <span className="section-label">ROUND FINISHED</span>
              <h2>You finished your cards!</h2>
              <p>Choose what you want to do next.</p>

              <button
                className="play-button"
                onClick={() =>
                  socket.emit("choose-finish-option", {
                    choice: "go-back"
                  })
                }
              >
                GO BACK
              </button>

              <button
                className="mode-button"
                onClick={() =>
                  socket.emit("choose-finish-option", {
                    choice: "spectate"
                  })
                }
              >
                SPECTATE
              </button>
            </div>
          )

          {/* GAME FEEDBACK */}

          {(gameMessage || gameState.lastAction) && (
            <p className="form-message arena-feedback">
              {gameMessage || gameState.lastAction}
            </p>
          )}

          {/* WINNER */}

{/* FINAL RESULTS LEADERBOARD */}

{gameState.winnerId && (
  <div className="winner-panel results-panel">
    <Trophy size={42} color="#facc15" />

    <span className="section-label">UNOVERSE FINAL RESULTS</span>

    <h2>GAME OVER</h2>

    <p>
      {playerNameFor(gameState.winnerId)} is the UNO champion!
    </p>

    <div className="results-table">
      <div className="results-table-heading">
        <span>POSITION</span>
        <span>PLAYER</span>
        <span>RESULT</span>
      </div>

      {gameState.rankings.map((playerId, index) => {
        const lastPlace =
          index === gameState.rankings.length - 1;

        const position = index + 1;

        const result = lastPlace
          ? "LOSER"
          : position === 1
            ? "WINNER"
            : `${position}${position === 2 ? "ND" : position === 3 ? "RD" : "TH"} PLACE`;

        return (
          <div
            key={playerId}
            className={`results-row ${
              lastPlace ? "loser-row" : index === 0 ? "first-place-row" : ""
            }`}
          >
            <strong>
              {position === 1
                ? "🥇 1ST"
                : position === 2
                  ? "🥈 2ND"
                  : position === 3
                    ? "🥉 3RD"
                    : `${position}TH`}
            </strong>

            <span>
              {playerNameFor(playerId)}
              {playerId === myPlayerId ? " (You)" : ""}
            </span>

            <span className="result-label">
              {result}
            </span>
          </div>
        );
      })}
    </div>

    <button className="play-button" onClick={handleLeaveRoom}>
      <RotateCcw size={17} />
      BACK TO HOME
    </button>
  </div>
)}

                 </section>
      )}
         

      <footer>
        <span>© 2026 UNOVERSE</span>
        <span>MADE FOR THE LOVE OF THE GAME.</span>
      </footer>
    </main>
  );
}

export default App;
