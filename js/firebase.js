// MuNo - Firebase connection and rooms (owner: Member 3)
//
// index.html loads the Firebase scripts first, then this file.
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

function okResult(data) {
  return { success: true, data: data, error: null };
}

function failResult(error) {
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

// The room this tab is in. Set by createRoom and joinRoom.
let currentRoomCode = null;

// Device clocks can be wrong, so timers use Firebase's clock instead.
let serverTimeOffset = 0;
db.ref(".info/serverTimeOffset").on("value", (snapshot) => {
  serverTimeOffset = snapshot.val() || 0;
});

function serverNow() {
  return Date.now() + serverTimeOffset;
}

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
// Extra fields: drawnCardId and muNoWindow belong to Member 2's rules, and
// moveNumber and recentMoves keep saves safe (see js/multiplayer.js).
function toCards(stored) {
  // Firebase drops color: null from Wild cards, so put it back.
  return Object.values(stored || {}).map((card) => ({ color: null, ...card }));
}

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
    discardPile: toCards(game.discardPile),
    drawPile: toCards(game.drawPile),
    currentChallenge: game.currentChallenge || null,
    winner: game.winner || null,
    lastAction: game.lastAction || null,
    drawnCardId: game.drawnCardId || null,
    muNoWindow: game.muNoWindow || null,
    moveNumber: game.moveNumber || 0,
    recentMoves: Object.values(game.recentMoves || {}),
    createdAt: room.createdAt,
    updatedAt: game.updatedAt || room.createdAt
  };
}

// ---------- Online / offline status ----------

let stopPresence = null;

// Keeps isConnected correct, even if the tab closes or the internet drops.
function startPresence(roomCode, playerId) {
  if (stopPresence) stopPresence();
  currentRoomCode = roomCode;
  // Pages that load questions.js also keep challenge timers running.
  const stopWatching =
    typeof watchChallenges === "function" ? watchChallenges(roomCode, playerId) : null;
  // multiplayer.js skips the turn of a player who has gone offline.
  const stopSkipping =
    typeof watchOfflineTurns === "function" ? watchOfflineTurns(roomCode, playerId) : null;
  const connectedRef = db.ref(".info/connected");
  const flagRef = roomRef(roomCode).child("players/" + playerId + "/isConnected");
  let connected = false;
  const onChange = (snapshot) => {
    connected = snapshot.val() === true;
    if (!connected) return;
    flagRef.onDisconnect().set(false)
      .then(() => flagRef.set(true))
      .catch(() => {}); // the player has already left the room
  };
  // After switching networks, the old connection can time out late and mark
  // us offline while we are still here. If so, correct it.
  const onFlag = (snapshot) => {
    if (connected && snapshot.val() === false) flagRef.set(true).catch(() => {});
  };
  connectedRef.on("value", onChange);
  flagRef.on("value", onFlag, () => {});
  stopPresence = () => {
    connectedRef.off("value", onChange);
    flagRef.off("value", onFlag);
    if (stopWatching) stopWatching();
    if (stopSkipping) stopSkipping();
    stopPresence = null;
    currentRoomCode = null;
    return flagRef.onDisconnect().cancel();
  };
}

// ---------- Rooms ----------

// Creates a room with you as host. data = { roomCode, playerId }
async function createRoom(playerName) {
  const name = cleanName(playerName);
  if (!name) return failResult("Please enter your name");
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
      }).catch(async (err) => {
        // After a dropped connection, Firebase may send this twice and refuse
        // the second one. If the room is ours, the first one worked.
        const room = (await roomRef(roomCode).get()).val();
        if (!room || room.hostId !== playerId) throw err;
      });
      startPresence(roomCode, playerId);
      return okResult({ roomCode: roomCode, playerId: playerId });
    }
    return failResult("Could not create a room, please try again");
  } catch (err) {
    return failResult(err);
  }
}

// Joins a room. Also used to come back after a refresh, even mid-game.
// data = { roomCode, playerId }
async function joinRoom(roomCode, playerName) {
  roomCode = cleanRoomCode(roomCode);
  const name = cleanName(playerName);
  if (!isRoomCode(roomCode)) return failResult("Room not found");
  try {
    const playerId = await signIn();
    const room = (await roomRef(roomCode).get()).val();
    if (!room) return failResult("Room not found");

    const alreadyIn = room.players && room.players[playerId];
    if (!alreadyIn) {
      if (!name) return failResult("Please enter your name");
      if (room.status !== "waiting") return failResult("Game has already started");
      if (Object.keys(room.players || {}).length >= MAX_PLAYERS) return failResult("Room is full");

      // A transaction stops two people from taking the last seat together.
      const result = await roomRef(roomCode).child("players").transaction((players) => {
        if (!players) return players; // not downloaded yet, Firebase will retry
        if (players[playerId]) return players; // already saved, then sent again
        if (Object.keys(players).length >= MAX_PLAYERS) return undefined; // cancel
        players[playerId] = newPlayer(playerId, name, false);
        return players;
      });
      if (!result.committed) return failResult("Room is full");
      if (!result.snapshot.exists()) return failResult("Room not found");
    }
    startPresence(roomCode, playerId);
    return okResult({ roomCode: roomCode, playerId: playerId });
  } catch (err) {
    return failResult(err);
  }
}

// Leaves a room. In the lobby you are removed, and the next player becomes
// host if needed. Mid-game you are only marked as disconnected, because
// removing you would change everyone's turn order. Your turns are skipped.
async function leaveRoom(roomCode, playerId) {
  roomCode = cleanRoomCode(roomCode);
  if (!isRoomCode(roomCode)) return failResult("Room not found");
  // If two players leave together, our copy of the room can be slightly old
  // and Firebase refuses the change. Read the room again and retry.
  let result;
  for (let attempt = 0; attempt < 3; attempt++) {
    result = await tryLeaveRoom(roomCode, playerId);
    // Already gone on a retry? Then the first try worked after all.
    if (attempt > 0 && /^(Room|Player) not found$/.test(result.error)) return okResult({ roomCode: roomCode });
    if (result.success || !/permission.denied/i.test(result.error)) break;
  }
  return result;
}

async function tryLeaveRoom(roomCode, playerId) {
  try {
    await signIn();
    const room = (await roomRef(roomCode).get()).val();
    if (!room) return failResult("Room not found");
    if (!room.players || !room.players[playerId]) return failResult("Player not found");
    if (stopPresence) await stopPresence();

    const others = toGameState(room).players.filter((p) => p.id !== playerId);
    const updates = {};
    if (others.length === 0) {
      updates["rooms/" + roomCode] = null; // last one out deletes the room
      updates["privateHands/" + roomCode] = null;
    } else {
      const playing = room.status === "playing";
      const myPath = "rooms/" + roomCode + "/players/" + playerId;
      if (playing) updates[myPath + "/isConnected"] = false;
      else updates[myPath] = null;
      if (room.hostId === playerId) {
        const nextHost = others.find((p) => p.isConnected) || others[0];
        updates["rooms/" + roomCode + "/hostId"] = nextHost.id;
        updates["rooms/" + roomCode + "/players/" + nextHost.id + "/isHost"] = true;
        if (playing) updates[myPath + "/isHost"] = false;
      }
    }
    await db.ref("muno").update(updates);
    return okResult({ roomCode: roomCode });
  } catch (err) {
    return failResult(err);
  }
}

// ---------- Reading the game ----------

// Reads the room once. data = gameState
async function getGameState(roomCode) {
  roomCode = cleanRoomCode(roomCode);
  if (!isRoomCode(roomCode)) return failResult("Room not found");
  try {
    await signIn();
    const room = (await roomRef(roomCode).get()).val();
    return room ? okResult(toGameState(room)) : failResult("Room not found");
  } catch (err) {
    return failResult(err);
  }
}

// Calls callback(gameState) now and after every change.
// Calls callback(null) if the room no longer exists.
// data = a function that stops listening.
async function subscribeToGameState(roomCode, callback) {
  roomCode = cleanRoomCode(roomCode);
  if (!isRoomCode(roomCode)) return failResult("Room not found");
  try {
    await signIn();
    const ref = roomRef(roomCode);
    const onChange = (snapshot) => {
      callback(snapshot.exists() ? toGameState(snapshot.val()) : null);
    };
    ref.on("value", onChange, (err) => console.error("MuNo sync stopped:", err.message));
    return okResult(() => ref.off("value", onChange));
  } catch (err) {
    return failResult(err);
  }
}

// ---------- Starting a game ----------

const STARTING_CARDS = 7;

// Member 2's functions may return plain data or { success, data, error }.
function unwrap(result) {
  if (!result || typeof result.success !== "boolean") return result;
  if (!result.success) throw new Error(result.error);
  return result.data;
}

// Cards are stored by id, so one card can be added or removed on its own.
function cardsById(cards) {
  const map = {};
  cards.forEach((card) => { map[card.id] = card; });
  return map;
}

// Host only. Deals the cards and starts. Also used for Play Again.
// Needs createDeck, shuffleDeck and dealCards from js/cards.js (Member 2).
// Players who are offline when the game starts are removed from the room.
async function startGame(roomCode) {
  roomCode = cleanRoomCode(roomCode);
  if (!isRoomCode(roomCode)) return failResult("Room not found");
  try {
    const myId = await signIn();
    const room = (await roomRef(roomCode).get()).val();
    if (!room) return failResult("Room not found");
    if (room.hostId !== myId) return failResult("Only the host can start the game");
    if (room.status === "playing") return failResult("Game has already started");

    const everyone = toGameState(room).players;
    const players = everyone.filter((p) => p.isConnected);
    if (players.length < 2) return failResult("At least 2 players are needed");

    const deck = unwrap(createDeck());
    const shuffled = unwrap(shuffleDeck(deck)) || deck;
    const dealt = unwrap(dealCards(shuffled, players, STARTING_CARDS));
    const drawPile = dealt.drawPile.slice();
    const allCards = drawPile.slice();
    for (const player of players) {
      const hand = dealt.hands[player.id];
      if (!hand || hand.length !== STARTING_CARDS) return failResult("dealCards did not give every player 7 cards");
      allCards.push(...hand);
    }
    if (new Set(allCards.map((c) => c.id)).size !== allCards.length) return failResult("Two cards have the same id");

    // Start on a number card, so no effect is needed before the first turn.
    const firstIndex = drawPile.findIndex((c) => c.type === "number");
    if (firstIndex === -1) return failResult("No number card to start with");
    const firstCard = drawPile.splice(firstIndex, 1)[0];

    const roomPath = "rooms/" + roomCode + "/";
    const hands = {};
    const updates = {};
    everyone.forEach((p) => {
      if (!p.isConnected) updates[roomPath + "players/" + p.id] = null;
    });
    players.forEach((p) => {
      hands[p.id] = { cards: cardsById(dealt.hands[p.id]) };
      updates[roomPath + "players/" + p.id + "/cardCount"] = STARTING_CARDS;
      updates[roomPath + "players/" + p.id + "/hasCalledMuNo"] = false;
    });
    updates["privateHands/" + roomCode] = hands;
    updates[roomPath + "status"] = "playing";
    updates[roomPath + "gameState"] = {
      currentPlayerIndex: Math.floor(Math.random() * players.length),
      direction: 1,
      activeColor: firstCard.color,
      discardPile: [firstCard],
      drawPile: drawPile,
      moveNumber: 0,
      updatedAt: firebase.database.ServerValue.TIMESTAMP
    };
    await db.ref("muno").update(updates); // all of it is saved, or none of it
    return okResult({ roomCode: roomCode });
  } catch (err) {
    return failResult(err);
  }
}

// ---------- Syncing the game ----------

const GAME_FIELDS = [
  "currentPlayerIndex", "direction", "activeColor", "discardPile",
  "drawPile", "currentChallenge", "winner", "lastAction",
  "drawnCardId", "muNoWindow", "moveNumber", "recentMoves"
];
const READ_ONLY_FIELDS = ["roomCode", "createdAt", "updatedAt"];

// Saves a move for everyone. updates can be a few fields or a whole gameState.
// handChanges moves cards in the same save, and fixes cardCount by itself:
//
//   updateGameState(code, { discardPile, activeColor, currentPlayerIndex }, {
//     [myId]:     { remove: ["card005"] },     // I played this card
//     [targetId]: { add: [cardA, cardB] }      // UJIAN: they draw 2
//   });
//
// You may add cards to anyone, but only remove cards from your own hand.
async function updateGameState(roomCode, updates, handChanges = {}) {
  roomCode = cleanRoomCode(roomCode);
  if (!isRoomCode(roomCode)) return failResult("Room not found");
  try {
    await signIn();
    const roomPath = "rooms/" + roomCode + "/";
    const changes = {};

    for (const [field, value] of Object.entries(updates || {})) {
      if (READ_ONLY_FIELDS.includes(field)) continue;
      if (field === "status") {
        changes[roomPath + "status"] = value;
      } else if (field === "players") {
        // Names, host and online status belong to the lobby functions.
        for (const player of value) {
          const path = roomPath + "players/" + player.id + "/";
          changes[path + "hasCalledMuNo"] = Boolean(player.hasCalledMuNo);
          if (!handChanges[player.id]) changes[path + "cardCount"] = player.cardCount;
        }
      } else if (GAME_FIELDS.includes(field)) {
        changes[roomPath + "gameState/" + field] = value;
      } else {
        return failResult("Unknown game state field: " + field);
      }
    }

    for (const [playerId, change] of Object.entries(handChanges)) {
      const added = change.add || [];
      const removed = change.remove || [];
      const handPath = "privateHands/" + roomCode + "/" + playerId + "/cards/";
      removed.forEach((cardId) => { changes[handPath + cardId] = null; });
      added.forEach((card) => { changes[handPath + card.id] = card; });
      changes[roomPath + "players/" + playerId + "/cardCount"] =
        firebase.database.ServerValue.increment(added.length - removed.length);
    }

    changes[roomPath + "gameState/updatedAt"] = firebase.database.ServerValue.TIMESTAMP;
    await db.ref("muno").update(changes);
    return okResult({ roomCode: roomCode });
  } catch (err) {
    return failResult(err);
  }
}

// Replaces your whole hand. During play, prefer handChanges above: it cannot
// lose cards that another player gives you at the same moment.
async function updatePlayerHand(roomCode, playerId, cards) {
  roomCode = cleanRoomCode(roomCode);
  if (!isRoomCode(roomCode)) return failResult("Room not found");
  try {
    if (playerId !== (await signIn())) return failResult("Not authorised to access this hand");
    await db.ref("muno").update({
      ["privateHands/" + roomCode + "/" + playerId + "/cards"]: cardsById(cards),
      ["rooms/" + roomCode + "/players/" + playerId + "/cardCount"]: cards.length
    });
    return okResult({ cardCount: cards.length });
  } catch (err) {
    return failResult(err);
  }
}

// Only needed if cardCount must be corrected by hand.
async function updatePlayerCardCount(roomCode, playerId, cardCount) {
  roomCode = cleanRoomCode(roomCode);
  if (!isRoomCode(roomCode)) return failResult("Room not found");
  try {
    await signIn();
    await roomRef(roomCode).child("players/" + playerId + "/cardCount").set(cardCount);
    return okResult({ cardCount: cardCount });
  } catch (err) {
    return failResult(err);
  }
}

// Calls callback(cards) with YOUR cards now and after every change.
// data = a function that stops listening.
async function subscribeToPlayerHand(roomCode, callback) {
  roomCode = cleanRoomCode(roomCode);
  if (!isRoomCode(roomCode)) return failResult("Room not found");
  try {
    const myId = await signIn();
    const ref = db.ref("muno/privateHands/" + roomCode + "/" + myId + "/cards");
    const onChange = (snapshot) => callback(toCards(snapshot.val()));
    ref.on("value", onChange, (err) => console.error("MuNo hand sync stopped:", err.message));
    return okResult(() => ref.off("value", onChange));
  } catch (err) {
    return failResult(err);
  }
}
