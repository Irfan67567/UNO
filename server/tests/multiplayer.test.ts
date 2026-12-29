
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { io, type Socket } from "socket.io-client";

const PORT = 3101;
const URL = `http://127.0.0.1:${PORT}`;

let server: ChildProcess;

function waitForEvent(
  socket: Socket,
  event: string,
  timeout = 5000
): Promise<any> {
  return new Promise((resolve, reject) => {
    const handler = (data: any) => {
      clearTimeout(timer);
      socket.off(event, handler);
      resolve(data);
    };

    const timer = setTimeout(() => {
      socket.off(event, handler);
      reject(new Error(`Timeout waiting for ${event}`));
    }, timeout);

    socket.on(event, handler);
  });
}

function waitForEventMatching(
  socket: Socket,
  event: string,
  predicate: (data: any) => boolean,
  timeout = 5000
): Promise<any> {
  return new Promise((resolve, reject) => {
    const handler = (data: any) => {
      if (!predicate(data)) return;

      clearTimeout(timer);
      socket.off(event, handler);
      resolve(data);
    };

    const timer = setTimeout(() => {
      socket.off(event, handler);
      reject(new Error(`Timeout waiting for matching ${event}`));
    }, timeout);

    socket.on(event, handler);
  });
}

async function connectClient(): Promise<Socket> {
  const socket = io(URL, {
    transports: ["websocket"],
    reconnection: false
  });

  await new Promise<void>((resolve, reject) => {
    socket.once("connect", () => resolve());

    socket.once("connect_error", (error) => {
      reject(error);
    });
  });

  return socket;
}

async function expectRoomError(
  socket: Socket,
  action: () => void,
  expectedMessage: string
): Promise<void> {
  const errorPromise = waitForEvent(socket, "room-error");

  action();

  const error = await errorPromise;

  assert.equal(error.message, expectedMessage);
}

async function createRoom(
  socket: Socket,
  playerName: string
): Promise<any> {
  const createdPromise = waitForEvent(socket, "room-created");

  socket.emit("create-room", { playerName });

  return createdPromise;
}

async function joinRoom(
  socket: Socket,
  roomCode: string,
  playerName: string
): Promise<any> {
  const joinedPromise = waitForEvent(socket, "room-joined");

  socket.emit("join-room", {
    roomCode,
    playerName
  });

  return joinedPromise;
}

function disconnectClients(clients: Socket[]): void {
  for (const client of clients) {
    if (client.connected) {
      client.disconnect();
    }
  }
}

before(async () => {
  server = spawn(
    process.execPath,
    ["--import", "tsx", "src/index.ts"],
    {
      cwd: process.cwd(),
      env: {
        ...process.env,
        PORT: String(PORT)
      },
      stdio: "inherit"
    }
  );

  const startTime = Date.now();

  while (Date.now() - startTime < 15000) {
    try {
      const response = await fetch(`${URL}/health`);

      if (response.ok) return;
    } catch {
      // Server is still starting.
    }

    await new Promise(resolve => setTimeout(resolve, 200));
  }

  throw new Error("Test server failed to start.");
});

after(() => {
  server?.kill();
});

// =====================================
// TEST 1: MULTIPLAYER INTEGRATION
// =====================================

test("UNO multiplayer Socket.IO integration", async () => {
  const clients: Socket[] = [];

  try {
    const host = await connectClient();
    clients.push(host);

    const created = await createRoom(host, "Irfan");

    const roomCode = created.roomCode;

    assert.ok(roomCode);
    assert.ok(created.playerId);
    assert.ok(created.reconnectToken);

    const hostId = created.playerId;

    await expectRoomError(
      host,
      () => host.emit("create-room", {
        playerName: " "
      }),
      "Enter a valid player name."
    );

    const player2 = await connectClient();
    clients.push(player2);

    await expectRoomError(
      player2,
      () => player2.emit("join-room", {
        roomCode: "INVALID",
        playerName: "Player2"
      }),
      "Invalid room code or player name."
    );

    const joined = await joinRoom(
      player2,
      roomCode,
      "Player2"
    );

    assert.equal(joined.roomCode, roomCode);
    assert.ok(joined.playerId);
    assert.ok(joined.reconnectToken);
    assert.equal(joined.players.length, 2);

    const player2Id = joined.playerId;

    const player3 = await connectClient();
    clients.push(player3);

    await expectRoomError(
      player3,
      () => player3.emit("join-room", {
        roomCode,
        playerName: "irfan"
      }),
      "Name already exists in this room."
    );

    await expectRoomError(
      player2,
      () => player2.emit("start-game"),
      "Only the host can start the game."
    );

    const hostStarted = waitForEvent(host, "game-started");
    const player2Started = waitForEvent(player2, "game-started");

    host.emit("start-game");

    const [hostGame, player2Game] = await Promise.all([
      hostStarted,
      player2Started
    ]);

    assert.equal(hostGame.cards.length, 7);
    assert.equal(player2Game.cards.length, 7);

    assert.ok(hostGame.gameState);
    assert.equal(hostGame.gameState.players.length, 2);

    assert.equal(
      hostGame.gameState.currentPlayerId,
      hostId
    );

    // Verify that an invalid card is rejected.
    const wrongPlayer =
      hostGame.gameState.currentPlayerId === hostId
        ? player2
        : host;

    await expectRoomError(
      wrongPlayer,
      () => wrongPlayer.emit("play-card", {
        cardId: "invalid-card"
      }),
      "Invalid card or move."
    );

    // Disconnect host.
 // Listen on player2 because the host is disconnecting.
const roomUpdatePromise = waitForEventMatching(
  player2,
  "room-updated",
  (data: any) =>
    data.players?.some(
      (p: any) =>
        p.id === created.playerId &&
        p.connected === false
    )
);

// Disconnect the host.
host.disconnect();

// Wait for room update.
const updatedRoom = await roomUpdatePromise;

// Disconnected player keeps their seat.
assert.equal(updatedRoom.players.length, 2);

// Host transfers to the connected player.
assert.equal(updatedRoom.hostId, player2Id);
    console.log("Multiplayer integration test completed.");
  } finally {
    disconnectClients(clients);
  }
});
// TEST 2: ROOM CAPACITY
// =====================================

test("room accepts twelve players and rejects the thirteenth", async () => {
  const clients: Socket[] = [];

  try {
    const host = await connectClient();
    clients.push(host);

    const created = await createRoom(host, "Host");
    const roomCode = created.roomCode;

    // Join players 2 through 12.
    for (let i = 2; i <= 12; i++) {
      const player = await connectClient();
      clients.push(player);

      const joined = await joinRoom(
        player,
        roomCode,
        `Player${i}`
      );

      assert.equal(joined.players.length, i);
    }

    assert.equal(clients.length, 12);

    // The thirteenth player must be rejected.
    const thirteenthPlayer = await connectClient();
    clients.push(thirteenthPlayer);

    await expectRoomError(
      thirteenthPlayer,
      () => thirteenthPlayer.emit("join-room", {
        roomCode,
        playerName: "Player13"
      }),
      "Room is full."
    );

    console.log("12-player room capacity test completed.");
  } finally {
    disconnectClients(clients);
  }
});
 
   

// =====================================
// TEST 3: HOST RECONNECTION
// =====================================

test("host reconnects and restores their game hand", async () => {
  const clients: Socket[] = [];

  try {
    const host = await connectClient();
    clients.push(host);

    const created = await createRoom(host, "Host");

    const roomCode = created.roomCode;
    const hostId = created.playerId;
    const hostToken = created.reconnectToken;

    const player2 = await connectClient();
    clients.push(player2);

    const joined = await joinRoom(
      player2,
      roomCode,
      "Player2"
    );

    const player2Id = joined.playerId;

    const hostStarted = waitForEvent(host, "game-started");
    const player2Started = waitForEvent(player2, "game-started");

    host.emit("start-game");

    await Promise.all([
      hostStarted,
      player2Started
    ]);

    // Listen for host disconnection.
    const disconnectedPromise = waitForEventMatching(
      player2,
      "room-updated",
      data =>
        data.players.some(
          (player: any) =>
            player.id === hostId &&
            !player.connected
        )
    );

    host.disconnect();

    const disconnectedRoom = await disconnectedPromise;

    assert.equal(disconnectedRoom.players.length, 2);
    assert.equal(disconnectedRoom.hostId, player2Id);

    // Reconnect using the original credentials.
    const reconnectedHost = await connectClient();
    clients.push(reconnectedHost);

    const reconnectPromise = waitForEvent(
      reconnectedHost,
      "room-reconnected"
    );

    reconnectedHost.emit("reconnect-room", {
      roomCode,
      playerId: hostId,
      reconnectToken: hostToken
    });

    const restored = await reconnectPromise;

    assert.equal(restored.playerId, hostId);
    assert.equal(restored.gameStarted, true);
    assert.equal(restored.cards.length, 7);
    assert.ok(restored.gameState);

    assert.equal(restored.room.players.length, 2);

    assert.ok(
      restored.room.players.find(
        (player: any) =>
          player.id === hostId &&
          player.connected
      )
    );

    console.log("Host reconnection test completed.");
  } finally {
    disconnectClients(clients);
  }
});

// =====================================
// TEST 4: NON-CURRENT PLAYER DISCONNECT
// =====================================

test("non-current player disconnect does not change current turn", async () => {
  const clients: Socket[] = [];

  try {
    const host = await connectClient();
    clients.push(host);

    const created = await createRoom(host, "Host");

    const roomCode = created.roomCode;
    const hostId = created.playerId;

    const player2 = await connectClient();
    clients.push(player2);

    const joined2 = await joinRoom(
      player2,
      roomCode,
      "Player2"
    );

    const player2Id = joined2.playerId;

    const player3 = await connectClient();
    clients.push(player3);

    await joinRoom(
      player3,
      roomCode,
      "Player3"
    );

    const hostStarted = waitForEvent(host, "game-started");
    const player2Started = waitForEvent(player2, "game-started");
    const player3Started = waitForEvent(player3, "game-started");

    host.emit("start-game");

    const [hostGame] = await Promise.all([
      hostStarted,
      player2Started,
      player3Started
    ]);

    // Initial turn belongs to the host.
    assert.equal(
      hostGame.gameState.currentPlayerId,
      hostId
    );

    const roomUpdatePromise = waitForEventMatching(
      host,
      "room-updated",
      data =>
        data.players.some(
          (player: any) =>
            player.id === player2Id &&
            !player.connected
        )
    );

    player2.disconnect();

    const updatedRoom = await roomUpdatePromise;

    // Player keeps their seat during the grace period.
    assert.equal(updatedRoom.players.length, 3);

    const disconnectedPlayer = updatedRoom.players.find(
      (player: any) => player.id === player2Id
    );

    assert.equal(disconnectedPlayer.connected, false);

    // Current game state remains unchanged.
    assert.equal(
      hostGame.gameState.currentPlayerId,
      hostId
    );

    assert.equal(hostGame.gameState.winnerId, null);

    console.log("Non-current disconnect test completed.");
  } finally {
    disconnectClients(clients);
  }
});

// =====================================
// TEST 5: INVALID RECONNECTION TOKEN
// =====================================


test("server rejects invalid reconnection token", async () => {
  const clients: Socket[] = [];

  try {
    // Create host.
    const host = await connectClient();
    clients.push(host);

    const created = await createRoom(host, "Host");

    const roomCode = created.roomCode;
    const hostId = created.playerId;

    // Join another player so someone can receive room updates.
    const player2 = await connectClient();
    clients.push(player2);

    await joinRoom(player2, roomCode, "Player2");

    // Listen using the connected player.
    const disconnectedPromise = waitForEventMatching(
      player2,
      "room-updated",
      (data: any) =>
        data.players?.some(
          (player: any) =>
            player.id === hostId &&
            player.connected === false
        )
    );

    // Disconnect host.
    host.disconnect();

    await disconnectedPromise;

    // Attempt reconnection using an invalid token.
    const attacker = await connectClient();
    clients.push(attacker);

    await expectRoomError(
      attacker,
      () => attacker.emit("reconnect-room", {
        roomCode,
        playerId: hostId,
        reconnectToken: "wrong-token"
      }),
      "Invalid reconnection credentials."
    );

    console.log("Invalid token test completed.");
  } finally {
    disconnectClients(clients);
  }
});
