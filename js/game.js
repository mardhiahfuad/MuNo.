// ============================================
// MuNo - game.js  (Owner: Member 2)
// Core game rules
// ============================================

// In the browser, cards.js is loaded first, so its functions are global.
// In Node (testing), we load it with require.
// cards.js must be loaded BEFORE game.js in the HTML (its functions are global).

// Standard result format agreed with the team
function ok(data) {
    return { success: true, data: data, error: null };
}
function fail(message) {
    return { success: false, data: null, error: message };
}

// ---------- Setup ----------

// Builds a brand new game.
// players = [{ id, name, isHost, ... }]  (2 to 4 players)
// Returns ok(gameState) where gameState also has a LOCAL field "hands".
// NOTE: "hands" is private. Member 3 must save it separately from public data.
function createGameState(roomCode, players) {
    if (!players || players.length < 2 || players.length > 4) {
        return fail("Game needs 2-4 players");
    }

    const deck = shuffleDeck(createDeck());
    const dealt = dealCards(deck, players, CARDS_PER_PLAYER);
    if (!dealt.success) {
        return fail(dealt.error);
    }

    const hands = dealt.data.hands;
    let drawPile = dealt.data.drawPile;

    // Find a plain number card for the starting discard
    const startIndex = drawPile.findIndex(function (c) {
        return c.type === "number";
    });
    const startCard = drawPile.splice(startIndex, 1)[0];

    // Build the public player list
    const publicPlayers = players.map(function (p) {
        return {
            id: p.id,
            name: p.name,
            isHost: !!p.isHost,
            isConnected: true,
            cardCount: hands[p.id].length,
            hasCalledMuNo: false,
            joinedAt: p.joinedAt || Date.now()
        };
    });

    const gameState = {
        roomCode: roomCode,
        status: "playing",
        players: publicPlayers,
        currentPlayerIndex: Math.floor(Math.random() * publicPlayers.length),
        direction: 1,
        activeColor: startCard.color,
        discardPile: [startCard],
        drawPile: drawPile,
        currentChallenge: null,
        winner: null,
        drawnCardId: null,
        muNoWindow: null,
        lastAction: null,
        createdAt: Date.now(),
        updatedAt: Date.now(),

        // LOCAL ONLY (private). Never put this in public Firebase data.
        hands: hands
    };

    return ok(gameState);
}

// ---------- Helpers ----------

function getTopCard(gameState) {
    return gameState.discardPile[gameState.discardPile.length - 1];
}

function getCurrentPlayer(gameState) {
    return gameState.players[gameState.currentPlayerIndex];
}

function findPlayerIndex(gameState, playerId) {
    return gameState.players.findIndex(function (p) {
        return p.id === playerId;
    });
}

// ---------- Matching ----------

// Can "card" be played on top of "topCard" given the active colour?
function isValidMove(card, topCard, activeColor) {
    if (!card || !topCard) return false;

    // Wild cards can always be played (FITNAH extra rule is checked in playCard)
    if (card.type === "wild") return true;

    // Same colour as the active colour
    if (card.color === activeColor) return true;

    // Same number or same name (e.g. 5 on 5, SABR on SABR)
    if (card.value === topCard.value) return true;

    return false;
}

// Returns true if the player holds at least one card matching the active colour
// (needed later for the FITNAH rule)
function hasMatchingColor(hand, activeColor) {
    return hand.some(function (c) {
        return c.color === activeColor;
    });
}

// ---------- Turn management ----------

// Index of the player "steps" places away in the current direction.
// Does NOT change the game. steps = 1 means the next player.
function getNextPlayerIndex(gameState, steps) {
    const n = gameState.players.length;
    const s = (steps === undefined) ? 1 : steps;
    return ((gameState.currentPlayerIndex + gameState.direction * s) % n + n) % n;
}

// Moves the turn to the next player
function nextTurn(gameState) {
    gameState.currentPlayerIndex = getNextPlayerIndex(gameState, 1);
    gameState.updatedAt = Date.now();
    return ok(gameState);
}

// Skips players. Call this BEFORE nextTurn.
// Example: SABR => skipTurn(gameState); nextTurn(gameState);
function skipTurn(gameState, numberOfPlayers) {
    const count = (numberOfPlayers === undefined) ? 1 : numberOfPlayers;
    gameState.currentPlayerIndex = getNextPlayerIndex(gameState, count);
    gameState.updatedAt = Date.now();
    return ok(gameState);
}

// Flips direction between 1 and -1
function reverseDirection(gameState) {
    gameState.direction = gameState.direction * -1;
    gameState.updatedAt = Date.now();
    return ok(gameState);
}

// ---------- Drawing helpers ----------

// Takes one card from the draw pile. If the pile is empty, the discard pile
// (except the top card) is reshuffled into it. Returns a card, or null.
function drawFromPile(gameState) {
    if (gameState.drawPile.length === 0 && gameState.discardPile.length > 1) {
        const topCard = gameState.discardPile.pop();
        gameState.drawPile = shuffleDeck(gameState.discardPile);
        gameState.discardPile = [topCard];
    }
    if (gameState.drawPile.length === 0) return null;
    return gameState.drawPile.pop();
}

// Gives "count" cards to a player (used for penalties). Returns the cards given.
function giveCards(gameState, playerId, count) {
    const hand = gameState.hands[playerId];
    const index = findPlayerIndex(gameState, playerId);
    const given = [];
    for (let i = 0; i < count; i++) {
        const card = drawFromPile(gameState);
        if (!card) break;
        hand.push(card);
        given.push(card);
    }
    gameState.players[index].cardCount = hand.length;
    gameState.players[index].hasCalledMuNo = false;
    gameState.updatedAt = Date.now();
    return given;
}

// ---------- Playing ----------

// Full "can this card be played right now" check (includes the FITNAH rule)
function canPlayCard(gameState, hand, card) {
    if (!isValidMove(card, getTopCard(gameState), gameState.activeColor)) return false;
    if (card.value === "FITNAH" && hasMatchingColor(hand, gameState.activeColor)) return false;
    return true;
}

function hasPlayableCard(gameState, hand) {
    return hand.some(function (card) {
        return canPlayCard(gameState, hand, card);
    });
}

// Shared checks for any action that needs it to be the player's turn.
// On success: ok(playerIndex)
function checkTurn(gameState, playerId) {
    if (gameState.status !== "playing") return fail("Game is not in progress");
    if (gameState.currentChallenge) return fail("Challenge in progress");
    const index = findPlayerIndex(gameState, playerId);
    if (index === -1) return fail("Player not found");
    if (index !== gameState.currentPlayerIndex) return fail("Not your turn");
    return ok(index);
}

// Applies the effect of a card that was just played.
// Called by playCard AFTER the card is on the discard pile.
function applyCardEffect(gameState, card, playerId, options) {
    const numPlayers = gameState.players.length;
    const victimIndex = getNextPlayerIndex(gameState, 1);
    const victimId = gameState.players[victimIndex].id;

    // Player emptied their hand: Step 7 handles the win. No effect needed.
    if (gameState.hands[playerId].length === 0) {
        return ok(gameState);
    }

    if (card.type === "action") {
        if (card.value === "SABR") {
            skipTurn(gameState);
            nextTurn(gameState);
        } else if (card.value === "UKHUWWAH") {
            reverseDirection(gameState);
            if (numPlayers === 2) {
                // 2 players: reversing acts like a skip
                skipTurn(gameState);
            }
            nextTurn(gameState);
        } else if (card.value === "UJIAN") {
            giveCards(gameState, victimId, 2);
            skipTurn(gameState);
            nextTurn(gameState);
        }
    } else if (card.type === "wild") {
        if (card.value === "FITNAH") {
            giveCards(gameState, victimId, 4);
            skipTurn(gameState);
            nextTurn(gameState);
        } else {
            // HIJRAH: colour was already set in playCard
            nextTurn(gameState);
        }
    } else if (card.type === "challenge") {
        // Turn does NOT advance. resolveChallenge() will do that later.
        startChallenge(gameState, card, playerId, options.targetPlayerId);
    } else {
        // Number cards
        nextTurn(gameState);
    }

    return ok(gameState);
}

// options = { chosenColor: "green"|"blue"|"amber"|"purple", targetPlayerId: "..." }
function playCard(gameState, playerId, cardId, options) {
    const opts = options || {};

    const turn = checkTurn(gameState, playerId);
    if (!turn.success) return turn;

    const hand = gameState.hands[playerId];
    const cardIndex = hand.findIndex(function (c) { return c.id === cardId; });
    if (cardIndex === -1) return fail("Card not found");
    const card = hand[cardIndex];

    if (gameState.drawnCardId && gameState.drawnCardId !== cardId) {
        return fail("You can only play the card you just drew, or keep it");
    }
    if (!isValidMove(card, getTopCard(gameState), gameState.activeColor)) {
        return fail("Invalid move");
    }
    if (card.value === "FITNAH" && hasMatchingColor(hand, gameState.activeColor)) {
        return fail("FITNAH can only be played when you have no card matching the active colour");
    }
    if (card.type === "wild" && CARD_COLORS.indexOf(opts.chosenColor) === -1) {
        return fail("Choose a colour");
    }
        if (card.type === "challenge") {
        const targetIndex = findPlayerIndex(gameState, opts.targetPlayerId);
        if (targetIndex === -1) return fail("Choose an opponent");
        if (opts.targetPlayerId === playerId) return fail("You cannot challenge yourself");
    }

    // ----- All checks passed: now change the game -----
    hand.splice(cardIndex, 1);
    gameState.discardPile.push(card);
    gameState.activeColor = (card.type === "wild") ? opts.chosenColor : card.color;
    gameState.drawnCardId = null;
    gameState.players[turn.data].cardCount = hand.length;
    gameState.lastAction = { type: "play", playerId: playerId, card: card, at: Date.now() };
    gameState.updatedAt = Date.now();

    // Window for catching a forgotten MuNo!. A new play closes the old window.
    gameState.muNoWindow = null;

    // Player emptied their hand: they win
    const winResult = checkWinner(gameState);
    if (winResult.data) {
        return ok({ card: card, won: true, gameState: gameState });
    }

    applyCardEffect(gameState, card, playerId, opts);

    // Player is left with 1 card: they must press MuNo!
    if (hand.length === 1) {
        gameState.players[turn.data].hasCalledMuNo = false;
        gameState.muNoWindow = { playerId: playerId };
    }

    return ok({ card: card, won: false, gameState: gameState });
}

// ---------- Drawing and passing ----------

function drawCard(gameState, playerId) {
    const turn = checkTurn(gameState, playerId);
    if (!turn.success) return turn;

    if (gameState.drawnCardId) return fail("You already drew a card this turn");
    gameState.muNoWindow = null;

    const hand = gameState.hands[playerId];
    if (hasPlayableCard(gameState, hand)) return fail("You have a playable card");

    const given = giveCards(gameState, playerId, 1);
    if (given.length === 0) {
        // Nothing left anywhere to draw: just end the turn
        nextTurn(gameState);
        return ok({ card: null, playable: false, gameState: gameState });
    }

    const card = given[0];
    gameState.lastAction = { type: "draw", playerId: playerId, at: Date.now() };

    if (canPlayCard(gameState, hand, card)) {
        // Turn does NOT end. Player must play this card or call passTurn.
        gameState.drawnCardId = card.id;
        return ok({ card: card, playable: true, gameState: gameState });
    }

    nextTurn(gameState);
    return ok({ card: card, playable: false, gameState: gameState });
}

// Keep the drawn (playable) card and end the turn
function passTurn(gameState, playerId) {
    const turn = checkTurn(gameState, playerId);
    if (!turn.success) return turn;
    if (!gameState.drawnCardId) return fail("You can only pass after drawing a playable card");

    gameState.drawnCardId = null;
    nextTurn(gameState);
    return ok(gameState);
}

// ---------- Challenges ----------

// Creates a pending challenge. Member 3 fills in questionId afterwards.
function startChallenge(gameState, card, challengerId, targetPlayerId) {
    gameState.currentChallenge = {
        id: "challenge" + Date.now(),
        type: card.value,              // ILM, AMANAH, TABAYYUN or TAKAFUL
        challengerId: challengerId,
        targetPlayerId: targetPlayerId,
        questionId: null,
        status: "pending",
        timeLimit: 15,
        startedAt: Date.now(),
        answer: null,
        isCorrect: null
    };
    gameState.lastAction = {
        type: "challenge", playerId: challengerId,
        targetPlayerId: targetPlayerId, challengeType: card.value, at: Date.now()
    };
    gameState.updatedAt = Date.now();
    return ok(gameState.currentChallenge);
}

// Called when a challenge is over. isCorrect = false for wrong answers AND timeouts.
function resolveChallenge(gameState, isCorrect) {
    const challenge = gameState.currentChallenge;
    if (!challenge) return fail("No challenge in progress");

    let cardsGiven = 0;
    if (!isCorrect) {
        cardsGiven = giveCards(gameState, challenge.targetPlayerId, 2).length;
    }

    gameState.lastAction = {
        type: "challengeResult", targetPlayerId: challenge.targetPlayerId,
        challengeType: challenge.type, isCorrect: !!isCorrect,
        cardsGiven: cardsGiven, at: Date.now()
    };
    gameState.currentChallenge = null;
    nextTurn(gameState);
    return ok({ isCorrect: !!isCorrect, cardsGiven: cardsGiven, gameState: gameState });
}

// ---------- Winning and MuNo! ----------

// If a player has no cards left, ends the game. Returns ok(winner) or ok(null).
function checkWinner(gameState) {
    for (let i = 0; i < gameState.players.length; i++) {
        const p = gameState.players[i];
        if (gameState.hands[p.id].length === 0) {
            gameState.status = "finished";
            gameState.winner = { id: p.id, name: p.name };
            gameState.currentChallenge = null;
            gameState.muNoWindow = null;
            gameState.lastAction = { type: "win", playerId: p.id, at: Date.now() };
            gameState.updatedAt = Date.now();
            return ok(gameState.winner);
        }
    }
    return ok(null);
}

// Player presses the MuNo! button
function callMuNo(gameState, playerId) {
    if (gameState.status !== "playing") return fail("Game is not in progress");
    const index = findPlayerIndex(gameState, playerId);
    if (index === -1) return fail("Player not found");
    if (gameState.hands[playerId].length !== 1) return fail("You can only call MuNo! with one card left");

    gameState.players[index].hasCalledMuNo = true;
    if (gameState.muNoWindow && gameState.muNoWindow.playerId === playerId) {
        gameState.muNoWindow = null;
    }
    gameState.lastAction = { type: "muno", playerId: playerId, at: Date.now() };
    gameState.updatedAt = Date.now();
    return ok(gameState);
}

// Another player catches someone who forgot MuNo!
function checkMuNoPenalty(gameState, accuserId, targetPlayerId) {
    if (gameState.status !== "playing") return fail("Game is not in progress");
    if (findPlayerIndex(gameState, accuserId) === -1) return fail("Player not found");
    if (findPlayerIndex(gameState, targetPlayerId) === -1) return fail("Player not found");
    if (accuserId === targetPlayerId) return fail("You cannot catch yourself");

    const w = gameState.muNoWindow;
    if (!w || w.playerId !== targetPlayerId) return fail("Too late or nothing to catch");

    gameState.muNoWindow = null;
    const given = giveCards(gameState, targetPlayerId, 2).length;
    gameState.lastAction = {
        type: "muNoPenalty", playerId: accuserId, targetPlayerId: targetPlayerId,
        cardsGiven: given, at: Date.now()
    };
    return ok({ cardsGiven: given, gameState: gameState });
}

if (typeof module !== "undefined") {
    module.exports = {
        ok, fail, createGameState, getTopCard, getCurrentPlayer,
        findPlayerIndex, isValidMove, hasMatchingColor,
        getNextPlayerIndex, nextTurn, skipTurn, reverseDirection,
        drawFromPile, giveCards, canPlayCard, hasPlayableCard, checkTurn,
        applyCardEffect, playCard, drawCard, passTurn,
        startChallenge, resolveChallenge
    };
}