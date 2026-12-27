
import cors from "cors";
import authRoutes from "./routes/auth.js";
import express from "express";
import "dotenv/config";
import { connectDB } from "./config/database.js";
import http from "http";

import { Server, Socket } from "socket.io";
import { randomBytes } from "crypto";

import {
  startGame,
  getPublicGameState,
  getPlayerHand,
  getSpectatorGameState,
  removePlayerFromGame,
  chooseFinishOption,
  type GameState,
  type FinishChoice
} from "./game/game-manager.js";

import {
  playCard,
  drawCard,
  callUno,
  catchUno,
  challengeWildDrawFour,
  acceptWildDrawFour
} from "./game/game-actions.js";

 
 // SERVER SETUP
// =====================================

const app = express();

// Allow React frontend to access backend APIs

const allowedOrigins = [
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "https://unoverse-frontened.onrender.com"
];

app.use(cors({
  origin: allowedOrigins,
  methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"]
}));


app.use(express.json());

// Authentication routes
app.use("/api/auth", authRoutes);

const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    origin: allowedOrigins,
    methods: ["GET", "POST"]
  }
});

const PORT = Number(process.env.PORT) || 3000;

app.get("/health", (_req, res) => {
  res.json({
    success: true,
    game: "UNO Online",
    message: "Server is running"
  });
});

// =====================================
// TYPES
// =====================================

interface Player {
  id: string;
  socketId: string | null;
  name: string;
  reconnectToken: string;
  disconnectedAt: number | null;
}

interface GameRoom {
  code: string;
  hostId: string;
  players: Player[];
  maxPlayers: number;
  game?: GameState;
}

// =====================================
// ROOM STORAGE
// =====================================

const rooms = new Map<string, GameRoom>();

const RECONNECT_GRACE_PERIOD = 60_000;

// =====================================
// HELPER FUNCTIONS
// =====================================

function generateRoomCode(): string {
  let code = "";

  do {
    code = randomBytes(3)
      .toString("hex")
      .toUpperCase();
  } while (rooms.has(code));

  return code;
}

function generatePlayerId(): string {
  return randomBytes(8).toString("hex");
}

function generateReconnectToken(): string {
  return randomBytes(24).toString("hex");
}

function getRoomByPlayer(socketId: string): GameRoom | undefined {
  return [...rooms.values()].find(room =>
    room.players.some(player => player.socketId === socketId)
  );
}

function getPlayerBySocket(
  room: GameRoom,
  socketId: string
): Player | undefined {
  return room.players.find(
    player => player.socketId === socketId
  );
}

function isActivePlayer(
  room: GameRoom,
  playerId: string
): boolean {
  return Boolean(
    room.game?.players.some(
      player => player.playerId === playerId
    )
  );
}

// =====================================
// ROOM UPDATE
// =====================================

function emitRoomUpdate(room: GameRoom): void {
  io.to(room.code).emit("room-updated", {
    code: room.code,
    hostId: room.hostId,
    maxPlayers: room.maxPlayers,
    players: room.players.map(player => ({
      id: player.id,
      name: player.name,
      connected: player.socketId !== null,
      isHost: player.id === room.hostId
    }))
  });
}

// =====================================
// GAME STATE UPDATE
// =====================================

function emitGameState(room: GameRoom): void {
  if (!room.game) return;

  // Public game information
  io.to(room.code).emit(
    "game-state",
    getPublicGameState(room.game)
  );

  // Send private cards only to active players
  for (const player of room.players) {
    if (!player.socketId) continue;

    if (isActivePlayer(room, player.id)) {
      io.to(player.socketId).emit("hand-updated", {
        cards: getPlayerHand(room.game, player.id)
      });
    }
  }

  // Send all actual cards only to authorized spectators
  for (const spectatorId of room.game.spectators) {
    const spectator = room.players.find(
      player => player.id === spectatorId
    );

    if (!spectator?.socketId) continue;

    io.to(spectator.socketId).emit(
      "spectator-game-state",
      getSpectatorGameState(room.game)
    );
  }

  // Game finished
  if (room.game.winnerId) {
    io.to(room.code).emit("game-ended", {
      winnerId: room.game.winnerId,
      message: "Game over!"
    });
  }
}

// =====================================
// REMOVE PLAYER
// =====================================

function removePlayerFromRoom(
  room: GameRoom,
  playerId: string
): void {
  if (room.game) {
    removePlayerFromGame(room.game, playerId);
  }

  room.players = room.players.filter(
    player => player.id !== playerId
  );

  // Transfer host
  if (room.hostId === playerId && room.players.length > 0) {
    const connectedPlayer = room.players.find(
      player => player.socketId !== null
    );

    room.hostId =
      connectedPlayer?.id ?? room.players[0].id;
  }

  if (room.players.length === 0) {
    rooms.delete(room.code);
    return;
  }

  emitRoomUpdate(room);
  emitGameState(room);
}

// =====================================
// DISCONNECT HANDLING
// =====================================

function handlePlayerDisconnect(socketId: string): void {
  const room = getRoomByPlayer(socketId);

  if (!room) return;

  const player = getPlayerBySocket(room, socketId);

  if (!player) return;

  player.socketId = null;
  player.disconnectedAt = Date.now();
// Transfer host role immediately when the host disconnects
if (room.hostId === player.id) {
  const nextHost = room.players.find(
    item =>
      item.id !== player.id &&
      item.socketId !== null
  );

  if (nextHost) {
    room.hostId = nextHost.id;
  }
}
  emitRoomUpdate(room);
  emitGameState(room);

  console.log(
    `${player.name} disconnected from room ${room.code}`
  );

  setTimeout(() => {
    const currentRoom = rooms.get(room.code);

    if (!currentRoom) return;

    const currentPlayer = currentRoom.players.find(
      item => item.id === player.id
    );

    if (
      currentPlayer &&
      currentPlayer.socketId === null &&
      currentPlayer.disconnectedAt !== null &&
      Date.now() - currentPlayer.disconnectedAt >=
        RECONNECT_GRACE_PERIOD
    ) {
      console.log(
        `${currentPlayer.name} reconnect period expired`
      );

      removePlayerFromRoom(currentRoom, currentPlayer.id);
    }
  }, RECONNECT_GRACE_PERIOD);
}

// =====================================
// SOCKET CONNECTION
// =====================================

io.on("connection", (socket: Socket) => {
  console.log("Player connected:", socket.id);

  // Notify client that server is ready
  socket.emit("server:ready", {
    success: true,
    message: "Server is ready"
  });

  // =====================================
  // CREATE ROOM
  // =====================================

  socket.on(
    "create-room",
    ({ playerName, maxPlayers } = {}) => {
      if (
        typeof playerName !== "string" ||
        !playerName.trim()
      ) {
        socket.emit("room-error", {
          message: "Enter a valid player name."
        });
        return;
      }

      const capacity = Number(maxPlayers ?? 12);

      if (
        !Number.isInteger(capacity) ||
        capacity < 2 ||
        capacity > 12
      ) {
        socket.emit("room-error", {
          message: "Room capacity must be between 2 and 12."
        });
        return;
      }

      const code = generateRoomCode();
      const playerId = generatePlayerId();
      const reconnectToken = generateReconnectToken();

      const player: Player = {
        id: playerId,
        socketId: socket.id,
        name: playerName.trim(),
        reconnectToken,
        disconnectedAt: null
      };

      const room: GameRoom = {
        code,
        hostId: playerId,
        players: [player],
        maxPlayers: capacity
      };

      rooms.set(code, room);

      socket.join(code);

    socket.emit("room-created", {
  roomCode: code,
  code,
  playerId,
  reconnectToken,
  hostId: playerId
});
      emitRoomUpdate(room);

      console.log("Room created:", code);
    }
  );

// =====================================
// JOIN ROOM
// =====================================

socket.on(
  "join-room",
  ({ roomCode, playerName } = {}) => {
    if (
      typeof roomCode !== "string" ||
      typeof playerName !== "string" ||
      !playerName.trim()
    ) {
      socket.emit("room-error", {
        message: "Invalid room code or player name."
      });
      return;
    }

   const code = roomCode.trim().toUpperCase();
const name = playerName.trim();

if (!/^[A-F0-9]{6}$/.test(code)) {
  socket.emit("room-error", {
    message: "Invalid room code or player name."
  });
  return;
}

const room = rooms.get(code);

    if (!room) {
      socket.emit("room-error", {
        message: "Room not found."
      });
      return;
    }

    if (room.game) {
      socket.emit("room-error", {
        message: "Game has already started."
      });
      return;
    }

    // Prevent duplicate player names
    const duplicateName = room.players.some(
      player =>
        player.name.toLowerCase() === name.toLowerCase()
    );

    if (duplicateName) {
      socket.emit("room-error", {
        message: "Name already exists in this room."
      });
      return;
    }

    if (room.players.length >= room.maxPlayers) {
      socket.emit("room-error", {
        message: "Room is full."
      });
      return;
    }

    const playerId = generatePlayerId();
    const reconnectToken = generateReconnectToken();

    const player: Player = {
      id: playerId,
      socketId: socket.id,
      name,
      reconnectToken,
      disconnectedAt: null
    };

    room.players.push(player);

    socket.join(code);

    socket.emit("room-joined", {
      roomCode: code,
      code,
      playerId,
      reconnectToken,
      hostId: room.hostId,
      players: room.players.map(item => ({
        id: item.id,
        name: item.name,
        connected: item.socketId !== null,
        isHost: item.id === room.hostId
      }))
    });

    emitRoomUpdate(room);

    console.log(`${player.name} joined room ${code}`);
  }
);
 
  // =====================================
  // RECONNECT ROOM
  // =====================================

  socket.on(
    "reconnect-room",
    ({ roomCode, playerId, reconnectToken } = {}) => {
      if (
        typeof roomCode !== "string" ||
        typeof playerId !== "string" ||
        typeof reconnectToken !== "string"
      ) {
        socket.emit("room-error", {
          message: "Invalid reconnect information."
        });
        return;
      }

      const room = rooms.get(roomCode.toUpperCase());

      if (!room) {
        socket.emit("room-error", {
          message: "Room not found."
        });
        return;
      }

      const player = room.players.find(
        item =>
          item.id === playerId &&
          item.reconnectToken === reconnectToken
      );

      if (!player) {
        socket.emit("room-error", {
          message: "Invalid reconnection credentials."
        });
        return;
      }

      // Restore the original player
      player.socketId = socket.id;
      player.disconnectedAt = null;

      socket.join(room.code);

      socket.emit("room-reconnected", {
        roomCode: room.code,
        code: room.code,
        playerId: player.id,
        hostId: room.hostId,
        gameStarted: Boolean(room.game),

        cards: room.game
          ? getPlayerHand(room.game, player.id)
          : [],

        gameState: room.game
          ? getPublicGameState(room.game)
          : null,

        room: {
          code: room.code,
          roomCode: room.code,
          hostId: room.hostId,
          maxPlayers: room.maxPlayers,
          players: room.players.map(item => ({
            id: item.id,
            name: item.name,
            connected: item.socketId !== null,
            isHost: item.id === room.hostId
          }))
        }
      });

      emitRoomUpdate(room);
      emitGameState(room);

      console.log(
        `${player.name} reconnected to room ${room.code}`
      );
    }
  );

  // =====================================
  // START GAME
  // =====================================

 
  socket.on("start-game", () => {
    const room = getRoomByPlayer(socket.id);

    if (!room) return;

    const player = getPlayerBySocket(room, socket.id);

    if (!player || player.id !== room.hostId) {
      socket.emit("room-error", {
        message: "Only the host can start the game."
      });
      return;
    }

    if (room.game) {
      socket.emit("room-error", {
        message: "Game has already started."
      });
      return;
    }

    if (room.players.length < 2) {
      socket.emit("room-error", {
        message: "At least 2 players are required."
      });
      return;
    }

    room.game = startGame(
      room.players.map(item => item.id)
    );

    // Send each player their own private cards
    for (const item of room.players) {
      const cards = getPlayerHand(room.game, item.id);

      io.to(item.socketId!).emit("game-started", {
        cards,
        gameState: getPublicGameState(room.game)
      });
    }

    emitGameState(room);

    console.log("Game started in room:", room.code);
  });


  // =====================================
  // PLAY CARD
  // =====================================

  socket.on(
    "play-card",
    ({ cardId, color } = {}) => {
      const room = getRoomByPlayer(socket.id);

      if (!room?.game) return;

      const player = getPlayerBySocket(room, socket.id);

      if (!player || !isActivePlayer(room, player.id)) {
        socket.emit("room-error", {
          message: "Spectators cannot perform game actions."
        });
        return;
      }

      const success = playCard(
        room.game,
        player.id,
        cardId,
        color
      );

      if (!success) {
        if (room.game.pendingFinishPlayerId) {
          emitGameState(room);
        }

        socket.emit("room-error", {
          message: "Invalid card or move."
        });
        return;
      }

      emitGameState(room);
    }
  );

  // =====================================
  // DRAW CARD
  // =====================================

  socket.on("draw-card", () => {
    const room = getRoomByPlayer(socket.id);

    if (!room?.game) return;

    const player = getPlayerBySocket(room, socket.id);

    if (!player || !isActivePlayer(room, player.id)) {
      socket.emit("room-error", {
        message: "Spectators cannot perform game actions."
      });
      return;
    }

    const card = drawCard(room.game, player.id);

    if (!card) {
      if (room.game.pendingFinishPlayerId) {
        emitGameState(room);
      }

      socket.emit("room-error", {
        message: "Cannot draw a card now."
      });
      return;
    }

    socket.emit("card-drawn", { card });

    emitGameState(room);
  });

  // =====================================
  // CALL UNO
  // =====================================

  socket.on("call-uno", () => {
    const room = getRoomByPlayer(socket.id);

    if (!room?.game) return;

    const player = getPlayerBySocket(room, socket.id);

    if (!player || !isActivePlayer(room, player.id)) {
      socket.emit("room-error", {
        message: "Spectators cannot perform game actions."
      });
      return;
    }

    const success = callUno(room.game, player.id);

    if (!success) {
      socket.emit("room-error", {
        message: "Cannot call UNO now."
      });
      return;
    }

    emitGameState(room);
  });

  // =====================================
  // CATCH UNO
  // =====================================

  socket.on(
    "catch-uno",
    ({ targetPlayerId } = {}) => {
      const room = getRoomByPlayer(socket.id);

      if (!room?.game) return;

      const player = getPlayerBySocket(room, socket.id);

      if (!player || !isActivePlayer(room, player.id)) {
        socket.emit("room-error", {
          message: "Spectators cannot perform game actions."
        });
        return;
      }

      const success = catchUno(
        room.game,
        targetPlayerId
      );

      if (!success) {
        socket.emit("room-error", {
          message: "UNO catch failed."
        });
        return;
      }

      emitGameState(room);
    }
  );

  // =====================================
  // +4 CHALLENGE
  // =====================================

  socket.on(
    "challenge-wild-draw-four",
    () => {
      const room = getRoomByPlayer(socket.id);

      if (!room?.game) return;

      const player = getPlayerBySocket(room, socket.id);

      if (!player || !isActivePlayer(room, player.id)) {
        socket.emit("room-error", {
          message: "Spectators cannot perform game actions."
        });
        return;
      }

      const success = challengeWildDrawFour(
        room.game,
        player.id
      );

      if (!success) {
        socket.emit("room-error", {
          message: "Challenge is not available."
        });
        return;
      }

      emitGameState(room);
    }
  );
  // =====================================
  // ACCEPT +4 PENALTY
  // =====================================

  socket.on("accept-wild-draw-four", () => {
    const room = getRoomByPlayer(socket.id);

    if (!room?.game) return;

    const player = getPlayerBySocket(room, socket.id);

    if (!player || !isActivePlayer(room, player.id)) {
      socket.emit("room-error", {
        message: "Spectators cannot perform game actions."
      });
      return;
    }

    const success = acceptWildDrawFour(
      room.game,
      player.id
    );

    if (!success) {
      socket.emit("room-error", {
        message: "Cannot accept the +4 penalty now."
      });
      return;
    }

    emitGameState(room);
  });
  // =====================================
  // FINISH OPTION
  // GO BACK / SPECTATE
  // =====================================

  socket.on(
    "choose-finish-option",
    ({ choice } = {}) => {
      const room = getRoomByPlayer(socket.id);

      if (!room?.game) {
        socket.emit("room-error", {
          message: "Game not found."
        });
        return;
      }

      const player = getPlayerBySocket(room, socket.id);

      if (!player) return;

      if (
        choice !== "go-back" &&
        choice !== "spectate"
      ) {
        socket.emit("room-error", {
          message: "Invalid finish option."
        });
        return;
      }

      if (
        room.game.pendingFinishPlayerId !== player.id
      ) {
        socket.emit("room-error", {
          message: "You do not have a pending finish choice."
        });
        return;
      }

      chooseFinishOption(
        room.game,
        player.id,
        choice as FinishChoice
      );

      if (choice === "go-back") {
        socket.leave(room.code);

        room.players = room.players.filter(
          item => item.id !== player.id
        );

        if (
          room.hostId === player.id &&
          room.players.length > 0
        ) {
          const connectedPlayer = room.players.find(
            item => item.socketId !== null
          );

          room.hostId =
            connectedPlayer?.id ?? room.players[0].id;
        }

        socket.emit("finish-option-selected", {
          choice: "go-back"
        });
      } else {
        socket.emit("finish-option-selected", {
          choice: "spectate"
        });
      }

      emitRoomUpdate(room);
      emitGameState(room);

      console.log(
        `${player.name} selected ${choice} in room ${room.code}`
      );
    }
  );

  // =====================================
  // LEAVE ROOM
  // =====================================

  socket.on("leave-room", () => {
    const room = getRoomByPlayer(socket.id);

    if (!room) return;

    const player = getPlayerBySocket(room, socket.id);

    if (!player) return;

    socket.leave(room.code);

    removePlayerFromRoom(room, player.id);

    socket.emit("room-left");
  });

  // =====================================
  // DISCONNECT
  // =====================================

  socket.on("disconnect", () => {
    console.log("Player disconnected:", socket.id);

    handlePlayerDisconnect(socket.id);
  });
});

// =====================================
// START SERVER
// =====================================

async function startServer() {
  try {
    if (process.env.MONGO_URI) {
      await connectDB();
    } else {
      console.warn("MongoDB URI not configured. Database features disabled.");
    }

    server.listen(PORT, () => {
      console.log(`UNO Online server running on port ${PORT}`);
    });
  } catch (error) {
    console.error("Server startup failed:", error);
    process.exit(1);
  }
}

void startServer();