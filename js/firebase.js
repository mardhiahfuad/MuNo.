// MuNo - Firebase connection and rooms (owner: Member 3)
//
// Every page that goes online needs these tags, in this order:
//   <script src="https://www.gstatic.com/firebasejs/13.5.1/firebase-app-compat.js"></script>
//   <script src="https://www.gstatic.com/firebasejs/13.5.1/firebase-auth-compat.js"></script>
//   <script src="https://www.gstatic.com/firebasejs/13.5.1/firebase-database-compat.js"></script>
//   <script src="js/firebase.js"></script>
//
// Functions return { success, data, error } as agreed by the team.

// This config only identifies the project. database.rules.json protects the data.
const firebaseConfig = {
  apiKey: "AIzaSyBB1p_a1NMOlLyQspuwT6sGzXnFNNZ-GAQ",
  authDomain: "muno-card-game.firebaseapp.com",
  databaseURL: "https://muno-card-game-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "muno-card-game",
  storageBucket: "muno-card-game.firebasestorage.app",
  messagingSenderId: "623426105964",
  appId: "1:623426105964:web:32157e34c9b3302590de49"
};

const MAX_PLAYERS = 4;
const ROOM_CODE_LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no 0/O or 1/I/L

const firebaseApp = firebase.initializeApp(firebaseConfig);
const auth = firebaseApp.auth();
const db = firebaseApp.database();

function ok(data) {
  return { success: true, data: data, error: null };
}

function fail(error) {
  const message = typeof error === "string" ? error : error.message;
  return { success: false, data: null, error: message };
}

// ---------- Sign-in ----------

let signInPromise = null;

// Signs in anonymously and returns this player's id.
// SESSION means each browser tab is its own player, and a refresh keeps the id.
function signIn() {
  if (!signInPromise) {
    signInPromise = (async () => {
      await auth.setPersistence(firebase.auth.Auth.Persistence.SESSION);
      const existingUser = await new Promise((resolve) => {
        const stop = auth.onAuthStateChanged((user) => {
          stop();
          resolve(user);
        });
      });
      const user = existingUser || (await auth.signInAnonymously()).user;
      return user.uid;
    })();
    // If sign-in fails (no internet), let the next call try again.
    signInPromise.catch(() => { signInPromise = null; });
  }
  return signInPromise;
}

// This player's id, or null before sign-in has finished.
function getMyPlayerId() {
  return auth.currentUser ? auth.currentUser.uid : null;
}

// ---------- Helpers ----------

function roomRef(roomCode) {
  return db.ref("muno/rooms/" + roomCode);
}

function cleanRoomCode(roomCode) {
  return String(roomCode || "").trim().toUpperCase();
}

function isRoomCode(roomCode) {
  return /^[A-Z0-9]{6}$/.test(roomCode);
}

function cleanName(playerName) {
  return String(playerName || "").trim().slice(0, 20);
}

function newRoomCode() {
  let code = "";
  for (let i = 0; i < 6; i++) {
    code += ROOM_CODE_LETTERS[Math.floor(Math.random() * ROOM_CODE_LETTERS.length)];
  }
  return code;
}

function newPlayer(id, name, isHost) {
  return {
    id: id,
    name: name,
    isHost: isHost,
    isConnected: true,
    cardCount: 0,
    hasCalledMuNo: false,
    joinedAt: firebase.database.ServerValue.TIMESTAMP
  };
}

// Firebase stores players as an object and drops empty lists and nulls.
// This turns a stored room back into the gameState the team agreed on.
function toGameState(room) {
  const game = room.gameState || {};
  const players = Object.values(room.players || {}).sort(
    (a, b) => a.joinedAt - b.joinedAt || (a.id < b.id ? -1 : 1)
  );
  return {
    roomCode: room.roomCode,
    status: room.status,
    players: players,
    currentPlayerIndex: game.currentPlayerIndex || 0,
    direction: game.direction || 1,
    activeColor: game.activeColor || "green",
    discardPile: Object.values(game.discardPile || {}),
    drawPile: Object.values(game.drawPile || {}),
    currentChallenge: game.currentChallenge || null,
    winner: game.winner || null,
    lastAction: game.lastAction || null,
    createdAt: room.createdAt,
    updatedAt: game.updatedAt || room.createdAt
  };
}

// ---------- Online / offline status ----------

let stopPresence = null;

// Keeps isConnected correct, even if the tab closes or the internet drops.
function startPresence(roomCode, playerId) {
  if (stopPresence) stopPresence();
  const connectedRef = db.ref(".info/connected");
  const flagRef = roomRef(roomCode).child("players/" + playerId + "/isConnected");
  const onChange = (snapshot) => {
    if (snapshot.val() !== true) return;
    flagRef.onDisconnect().set(false)
      .then(() => flagRef.set(true))
      .catch(() => {}); // the player has already left the room
  };
  connectedRef.on("value", onChange);
  stopPresence = () => {
    connectedRef.off("value", onChange);
    stopPresence = null;
    return flagRef.onDisconnect().cancel();
  };
}

// ---------- Rooms ----------

// Creates a room with you as host. data = { roomCode, playerId }
async function createRoom(playerName) {
  const name = cleanName(playerName);
  if (!name) return fail("Please enter your name");
  try {
    const playerId = await signIn();
    for (let attempt = 0; attempt < 5; attempt++) {
      const roomCode = newRoomCode();
      if ((await roomRef(roomCode).get()).exists()) continue;
      await roomRef(roomCode).set({
        roomCode: roomCode,
        status: "waiting",
        hostId: playerId,
        createdAt: firebase.database.ServerValue.TIMESTAMP,
        players: { [playerId]: newPlayer(playerId, name, true) }
      });
      startPresence(roomCode, playerId);
      return ok({ roomCode: roomCode, playerId: playerId });
    }
    return fail("Could not create a room, please try again");
  } catch (err) {
    return fail(err);
  }
}

// Joins a room. Also used to come back after a refresh, even mid-game.
// data = { roomCode, playerId }
async function joinRoom(roomCode, playerName) {
  roomCode = cleanRoomCode(roomCode);
  const name = cleanName(playerName);
  if (!isRoomCode(roomCode)) return fail("Room not found");
  try {
    const playerId = await signIn();
    const room = (await roomRef(roomCode).get()).val();
    if (!room) return fail("Room not found");

    const alreadyIn = room.players && room.players[playerId];
    if (!alreadyIn) {
      if (!name) return fail("Please enter your name");
      if (room.status !== "waiting") return fail("Game has already started");
      if (Object.keys(room.players || {}).length >= MAX_PLAYERS) return fail("Room is full");

      // A transaction stops two people from taking the last seat together.
      const result = await roomRef(roomCode).child("players").transaction((players) => {
        if (!players) return players; // not downloaded yet, Firebase will retry
        if (Object.keys(players).length >= MAX_PLAYERS) return undefined; // cancel
        players[playerId] = newPlayer(playerId, name, false);
        return players;
      });
      if (!result.committed) return fail("Room is full");
      if (!result.snapshot.exists()) return fail("Room not found");
    }
    startPresence(roomCode, playerId);
    return ok({ roomCode: roomCode, playerId: playerId });
  } catch (err) {
    return fail(err);
  }
}

// Leaves a room. In the lobby you are removed, and the next player becomes
// host if needed. Mid-game you are only marked as disconnected, because
// removing you would change everyone's turn order.
async function leaveRoom(roomCode, playerId) {
  roomCode = cleanRoomCode(roomCode);
  if (!isRoomCode(roomCode)) return fail("Room not found");
  // If two players leave together, our copy of the room can be slightly old
  // and Firebase refuses the change. Read the room again and retry.
  let result;
  for (let attempt = 0; attempt < 3; attempt++) {
    result = await tryLeaveRoom(roomCode, playerId);
    if (result.success || !/permission.denied/i.test(result.error)) break;
  }
  return result;
}

async function tryLeaveRoom(roomCode, playerId) {
  try {
    await signIn();
    const room = (await roomRef(roomCode).get()).val();
    if (!room) return fail("Room not found");
    if (!room.players || !room.players[playerId]) return fail("Player not found");
    if (stopPresence) await stopPresence();

    const others = toGameState(room).players.filter((p) => p.id !== playerId);
    const updates = {};
    if (others.length === 0) {
      updates["rooms/" + roomCode] = null; // last one out deletes the room
      updates["privateHands/" + roomCode] = null;
    } else if (room.status === "playing") {
      updates["rooms/" + roomCode + "/players/" + playerId + "/isConnected"] = false;
    } else {
      updates["rooms/" + roomCode + "/players/" + playerId] = null;
      if (room.hostId === playerId) {
        const nextHost = others.find((p) => p.isConnected) || others[0];
        updates["rooms/" + roomCode + "/hostId"] = nextHost.id;
        updates["rooms/" + roomCode + "/players/" + nextHost.id + "/isHost"] = true;
      }
    }
    await db.ref("muno").update(updates);
    return ok({ roomCode: roomCode });
  } catch (err) {
    return fail(err);
  }
}

// ---------- Reading the game ----------

// Reads the room once. data = gameState
async function getGameState(roomCode) {
  roomCode = cleanRoomCode(roomCode);
  if (!isRoomCode(roomCode)) return fail("Room not found");
  try {
    await signIn();
    const room = (await roomRef(roomCode).get()).val();
    return room ? ok(toGameState(room)) : fail("Room not found");
  } catch (err) {
    return fail(err);
  }
}

// Calls callback(gameState) now and after every change.
// Calls callback(null) if the room no longer exists.
// data = a function that stops listening.
async function subscribeToGameState(roomCode, callback) {
  roomCode = cleanRoomCode(roomCode);
  if (!isRoomCode(roomCode)) return fail("Room not found");
  try {
    await signIn();
    const ref = roomRef(roomCode);
    const onChange = (snapshot) => {
      callback(snapshot.exists() ? toGameState(snapshot.val()) : null);
    };
    ref.on("value", onChange, (err) => console.error("MuNo sync stopped:", err.message));
    return ok(() => ref.off("value", onChange));
  } catch (err) {
    return fail(err);
  }
}
