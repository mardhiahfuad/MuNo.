// ============================================
// MuNo - cards.js  (Owner: Member 2)
// Deck creation, shuffling and dealing
// ============================================

const CARD_COLORS = ["green", "blue", "amber", "purple"];
const ACTION_CARDS = ["SABR", "UKHUWWAH", "UJIAN"];
const CHALLENGE_CARDS = ["ILM", "AMANAH", "TABAYYUN", "TAKAFUL"];
const WILD_CARDS = ["HIJRAH", "FITNAH"];
const CARDS_PER_PLAYER = 7;

// Creates all 124 MuNo cards (not shuffled)
function createDeck() {
    const deck = [];
    let counter = 1;

    function addCard(color, type, value) {
        deck.push({
            id: "card" + String(counter).padStart(3, "0"),
            color: color,
            type: type,
            value: value
        });
        counter++;
    }

    CARD_COLORS.forEach(function (color) {
        // Number cards: one 0, two of each 1-9  => 19 per colour (76 total)
        addCard(color, "number", 0);
        for (let n = 1; n <= 9; n++) {
            addCard(color, "number", n);
            addCard(color, "number", n);
        }

        // Action cards: two of each per colour => 6 per colour (24 total)
        ACTION_CARDS.forEach(function (name) {
            addCard(color, "action", name);
            addCard(color, "action", name);
        });

        // Challenge cards: one of each per colour => 4 per colour (16 total)
        CHALLENGE_CARDS.forEach(function (name) {
            addCard(color, "challenge", name);
        });
    });

    // Wild cards: four of each, no colour => 8 total
    WILD_CARDS.forEach(function (name) {
        for (let i = 0; i < 4; i++) {
            addCard(null, "wild", name);
        }
    });

    return deck;
}

// Fisher-Yates shuffle. Returns a NEW array, doesn't modify the original.
function shuffleDeck(deck) {
    const shuffled = deck.slice();
    for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const temp = shuffled[i];
        shuffled[i] = shuffled[j];
        shuffled[j] = temp;
    }
    return shuffled;
}

// Deals cards to each player.
// players = array of player objects (each has an .id)
// Returns { success, data: { hands, drawPile }, error }
//   hands    = { playerId: [cards], ... }
//   drawPile = remaining cards
function dealCards(deck, players, cardsPerPlayer) {
    if (!players || players.length < 2 || players.length > 4) {
        return { success: false, data: null, error: "Game needs 2-4 players" };
    }
    if (deck.length < players.length * cardsPerPlayer + 1) {
        return { success: false, data: null, error: "Not enough cards in deck" };
    }

    const remaining = deck.slice();
    const hands = {};

    players.forEach(function (player) {
        hands[player.id] = remaining.splice(0, cardsPerPlayer);
    });

    return { success: true, data: { hands: hands, drawPile: remaining }, error: null };
}

// Lets this file be tested in Node.js too (ignored in the browser)
if (typeof module !== "undefined") {
    module.exports = {
        CARD_COLORS, ACTION_CARDS, CHALLENGE_CARDS, WILD_CARDS, CARDS_PER_PLAYER,
        createDeck, shuffleDeck, dealCards
    };
}