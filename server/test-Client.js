

import { io } from "socket.io-client";
import readline from "node:readline";

const mode = process.argv[2];
const roomCode = process.argv[3];
const playerName = process.argv[4] || "Player";

if (!["create", "join"].includes(mode)) {
  console.log("Usage:");
  console.log("node test-client.js create - Irfan");
  console.log("node test-client.js join ROOMCODE Player2");
  process.exit(1);
}

const socket = io("http://localhost:3000");
 
process.stdin.setEncoding("utf8");
process.stdin.resume();

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
  terminal: true
});

socket.on("connect", () => {
  console.log("\nConnected to UNO Online!");
  console.log("Player:", playerName);

  if (mode === "create") {
    socket.emit("create-room", { playerName });
  } else {
    socket.emit("join-room", { roomCode, playerName });
  }
});

socket.on("server:ready", data => {
  console.log(data.message);
});

socket.on("room-created", data => {
  console.log("\nROOM CREATED:", data.roomCode);
});

socket.on("room-joined", data => {
  console.log("\nROOM JOINED:", data.roomCode);
});

socket.on("room-updated", data => {
  console.log("\nLOBBY:");
  data.players.forEach((player, index) => {
    console.log(`${index + 1}. ${player.name} (${player.id})`);
  });
});

socket.on("game-started", data => {
  console.log("\nGAME STARTED!");
  console.table(data.cards);
});

socket.on("game-state", data => {
  console.log("\nPUBLIC GAME STATE:");
  console.log(JSON.stringify(data, null, 2));
});

socket.on("hand-updated", data => {
  console.log("\nYOUR HAND:");
  console.table(data.cards);
});

socket.on("card-drawn", data => {
  console.log("\nCARD DRAWN:");
  console.log(data.card);
});

socket.on("game-ended", data => {
  console.log("\nGAME ENDED:", data.message);
  console.log("Winner:", data.winnerId);
});

socket.on("room-error", data => {
  console.log("\nERROR:", data.message);
});

socket.on("disconnect", () => {
  console.log("\nDisconnected from server.");
});

console.log(`
COMMANDS
--------
start
draw
play CARD_ID
play CARD_ID red
uno
catch PLAYER_ID
challenge
leave
exit
`);



rl.on("line", (line) => {
  const input = line.trim();

  if (!input) return;

  const [command, ...args] = input.split(/\s+/);

  console.log("Command received:", command);

  switch (command.toLowerCase()) {
    case "start":
      socket.emit("start-game");
      break;

    case "draw":
      socket.emit("draw-card");
      break;

    case "play":
      if (!args[0]) {
        console.log("Usage: play CARD_ID");
        break;
      }

      socket.emit("play-card", {
        cardId: args[0],
        chosenColor: args[1]
      });
      break;

    case "uno":
      socket.emit("call-uno");
      break;

    case "catch":
      socket.emit("catch-uno", {
        playerId: args[0]
      });
      break;

    case "challenge":
      socket.emit("challenge-wild-draw-four");
      break;

    case "leave":
      socket.emit("leave-room");
      break;

    case "exit":
      socket.disconnect();
      rl.close();
      process.exit(0);
      break;

    default:
      console.log("Unknown command. Type a valid command.");
  }
});
