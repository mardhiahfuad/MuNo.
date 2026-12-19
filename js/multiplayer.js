// MuNo - connects the game rules to Firebase (owner: Member 3)
//
// js/game.js (Member 2) decides what a move does. js/firebase.js saves it.
// This file joins them, so the game page only needs these:
//
//   playMyCard(cardId, { chosenColor, targetPlayerId })
//   drawMyCard()
//   passMyTurn()                  keep a playable card you just drew
//   callMyMuNo()
//   catchForgottenMuNo(playerId)
//   getPlayableCardIds(gameState, myCards)
//
// index.html loads the scripts in the right order. src/online.js calls these.

// Wild cards need chosenColor. Challenge cards need targetPlayerId.
// data = { card, won }
function playMyCard(cardId, options) {
  return makeMove((game, myId) => playCard(game, myId, cardId, options));
}

// data = { card, playable }. If playable is true, play that card or pass.
function drawMyCard() {
  return makeMove((game, myId) => drawCard(game, myId));
}

function passMyTurn() {
  return makeMove((game, myId) => passTurn(game, myId));
}

function callMyMuNo() {
  return makeMove((game, myId) => callMuNo(game, myId));
}

function catchForgottenMuNo(targetPlayerId) {
  return makeMove((game, myId) => checkMuNoPenalty(game, myId, targetPlayerId));
}

// Ids of the cards you may play right now. Empty when it is not your turn.
function getPlayableCardIds(gameState, myCards, playerId = getMyPlayerId()) {
  const game = withoutFinishedChallenge(gameState);
  if (!checkTurn(game, playerId).success) return [];
  return myCards
    .filter((card) => !game.drawnCardId || game.drawnCardId === card.id)
    .filter((card) => canPlayCard(game, myCards, card))
    .map((card) => card.id);
}

// ---------- How a move is saved ----------

// A finished challenge stays in the database so everyone can see the result.
// The rules expect null when no challenge is running.
function withoutFinishedChallenge(gameState) {
  return isChallengeActive(gameState) ? gameState : { ...gameState, currentChallenge: null };
}

let lastMove = Promise.resolve();

// Runs moves one at a time, so a double click cannot play two cards.
function makeMove(rule) {
  const move = lastMove.then(async () => {
    let result;
    const ticket = { id: Math.random().toString(36).slice(2), data: null };
    // Every save raises moveNumber by one. If someone else moved first,
    // Firebase refuses ours, and we try again with the new game state.
    for (let attempt = 0; attempt < 4; attempt++) {
      result = await tryMove(rule, ticket).catch((err) => failResult(err));
      if (result.success || !/permission.denied/i.test(result.error)) break;
    }
    return result;
  });
  lastMove = move;
  return move;
}

// ticket marks this move. After a dropped connection, Firebase may send a
// saved move again and refuse the copy. Finding our ticket in recentMoves
// tells us the move was saved, so we must not play it twice.
async function tryMove(rule, ticket) {
  if (!currentRoomCode) return failResult("Room not found");
  const roomCode = currentRoomCode;
  const myId = await signIn();
  const current = await getGameState(roomCode);
  if (!current.success) return current;
  if (current.data.recentMoves.includes(ticket.id)) return okResult(ticket.data);
  const before = withoutFinishedChallenge(current.data);
  const stored = await db.ref("muno/privateHands/" + roomCode + "/" + myId + "/cards").get();
  const myCards = toCards(stored.val());

  // The rules change the game directly, so give them a copy. We cannot see
  // other players' cards, so those hands are filled with face-down cards.
  const game = JSON.parse(JSON.stringify(before));
  game.hands = {};
  game.players.forEach((player) => {
    game.hands[player.id] = player.id === myId
      ? myCards.slice()
      : Array.from({ length: player.cardCount }, () => ({ faceDown: true }));
  });

  const result = rule(game, myId);
  if (!result.success) return result;

  // Work out which cards moved.
  const handChanges = {};
  const myOldIds = new Set(myCards.map((card) => card.id));
  const myNewIds = new Set(game.hands[myId].map((card) => card.id));
  const remove = [...myOldIds].filter((id) => !myNewIds.has(id));
  game.players.forEach((player) => {
    const add = game.hands[player.id].filter(
      (card) => !card.faceDown && !(player.id === myId && myOldIds.has(card.id))
    );
    const change = player.id === myId ? { add: add, remove: remove } : { add: add };
    if (add.length || (change.remove && change.remove.length)) handChanges[player.id] = change;
  });

  // Save only what changed.
  const updates = {
    moveNumber: before.moveNumber + 1,
    recentMoves: [...before.recentMoves, ticket.id].slice(-8)
  };
  const changed = (a, b) => JSON.stringify(a) !== JSON.stringify(b);
  for (const field of ["status", ...GAME_FIELDS]) {
    if (["moveNumber", "recentMoves", "currentChallenge"].includes(field)) continue;
    if (changed(before[field], game[field])) updates[field] = game[field];
  }
  const changedPlayers = game.players.filter(
    (player, i) => player.hasCalledMuNo !== before.players[i].hasCalledMuNo
  );
  if (changedPlayers.length) updates.players = changedPlayers;

  const { card = null, playable = false, won = false, cardsGiven = 0 } = result.data || {};
  ticket.data = { card: card, playable: playable, won: won, cardsGiven: cardsGiven };

  const startedChallenge = !before.currentChallenge && game.currentChallenge;
  const saved = startedChallenge
    ? await createChallenge(startedChallenge.type, myId, startedChallenge.targetPlayerId, updates, handChanges)
    : await updateGameState(roomCode, updates, handChanges);
  return saved.success ? okResult(ticket.data) : saved;
}
