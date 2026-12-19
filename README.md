<img src="public/logo.svg" alt="MuNo logo" width="96">

# MuNo

**Where Islamic knowledge meets the game.** An online card game for 2 to 4 players, with 124 cards and Islamic knowledge challenges.

**Play it now: https://muno-card-game.web.app**

## Start a game

1. Enter your name and click **Create room**.
2. Share the 6-character room code with your friends. They click **Join with a room code**.
3. The host starts the game when at least 2 players are in the room.

Playing alone? Choose **Practice** to play against Noor, our bot.

## How to play

- Everyone starts with 7 cards. On your turn, play a card that matches the current colour, number or card name.
- If you cannot play, draw one card. If it can be played, play it or keep it.
- With one card left, press **MuNo!** If another player catches you forgetting, you draw 2 cards.
- The first player with no cards left wins.

### Four colours

| Colour |  Theme | Meaning   |
|--------|--------|-----------|
| Green  | IBADAH | Worship   |
| Blue   | ILM    | Knowledge |
| Amber  | AKHLAQ | Character |
| Purple | UMMAH  | Community |

### Special cards

| Card          | What it does  |
|---------------|---------------|
| SABR          | The next player loses their turn. |
| UKHUWWAH      | The direction of play reverses. |
| UJIAN         | The next player draws 2 cards and loses their turn. |
| HIJRAH (wild) | Choose the next colour. |
| FITNAH (wild) | Choose the next colour. The next player draws 4 and loses their turn. Only allowed when you have no card of the current colour. |

### Islamic challenge cards

Choose an opponent, who has 15 seconds to answer. A wrong or late answer means they draw 2 cards.

| Card | Challenge |
|---|---|
| ILM | Answer an Islamic knowledge question. |
| AMANAH | Respond to an ethical scenario. |
| TABAYYUN | Decide if a statement is true, false or needs checking. |
| TAKAFUL | Both players answer. If either is wrong, the opponent draws 2. |

The 35 questions come from a fixed question bank reviewed by the team. They are not generated during the game.

## Built with

- **React** and **Vite** for the screens
- **Firebase Realtime Database** for rooms, turns and cards
- **Firebase Anonymous Authentication**, so players do not need an account
- **Firebase Hosting** for the live site

## For developers

### Run it on your computer

You need [Node.js](https://nodejs.org/en/download) 22 or newer. In the project folder:

```powershell
npm ci
npm run dev
```

Open http://localhost:5173. Each browser tab is a separate player, so you can test multiplayer with two tabs.

### Test and publish

```powershell
npm test
firebase deploy --only hosting
```

The deploy command builds the site, then publishes it. It needs the [Firebase CLI](https://firebase.google.com/docs/cli) and access to the Firebase project.

If `database.rules.json` changes, paste it into Firebase under **Realtime Database > Rules** and click **Publish**.

### Who made what

| Part | Files |
|---|---|
| Member 1: screens and design | `index.html`, `src/App.jsx`, `src/styles.css`, `src/themes.js`, `public/logo.svg` |
| Member 2: cards and rules | `js/cards.js`, `js/game.js` |
| Member 3: Firebase, multiplayer and challenges | `js/firebase.js`, `js/questions.js`, `js/multiplayer.js`, `data/`, `database.rules.json` |
| Connecting the parts | `src/online.js`, `src/practice.js`, `src/view.js` |
| Automatic tests | `tests/` |

### How a move works

1. `src/App.jsx` calls an action, such as playing a card.
2. `js/game.js` decides what the move does.
3. `js/multiplayer.js` and `js/firebase.js` save it for everyone in one step.
4. Every player's screen updates.

## Good to know

- Players can only read their own cards. The draw pile is in the shared room data, so the prototype is not cheat-proof.
- If a player leaves mid-game, their turns are skipped after about 10 seconds.
- Give any new question `"reviewed": false` until someone knowledgeable has checked it.
- MuNo is a learning game. It is not a religious authority and does not give fatwas.
