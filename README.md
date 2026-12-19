# MuNo

**Where Islamic knowledge meets the game.** An online card game for 2 to 4 players, with 124 cards and Islamic knowledge challenges.

Built with React, Vite and Firebase Realtime Database.

## Run it on your computer

You need [Node.js](https://nodejs.org/en/download) 22 or newer. In the project folder:

```powershell
npm ci
npm run dev
```

Open http://127.0.0.1:5173. Each browser tab is a separate player, so you can test multiplayer with two tabs.

## Test and publish

```powershell
npm test
npm run build
```

`npm run build` creates the finished site in `dist/`. To build and publish it to Firebase Hosting (needs the [Firebase CLI](https://firebase.google.com/docs/cli) and access to the project):

```powershell
firebase deploy --only hosting
```

The live game is at https://muno-card-game.web.app.

If `database.rules.json` changes, paste it into Firebase under **Realtime Database > Rules** and click **Publish**.

## Who owns what

| Part | Files |
|---|---|
| Member 1: screens and design | `index.html`, `src/App.jsx`, `src/styles.css`, `src/themes.js` |
| Member 2: cards and rules | `js/cards.js`, `js/game.js` |
| Member 3: Firebase, multiplayer and challenges | `js/firebase.js`, `js/questions.js`, `js/multiplayer.js`, `data/`, `database.rules.json` |
| Connecting the parts | `src/online.js`, `src/practice.js`, `src/view.js` |

## How a move works

1. `src/App.jsx` calls an action, such as playing a card.
2. `js/game.js` decides what the move does.
3. `js/multiplayer.js` and `js/firebase.js` save it for everyone in one step.
4. Every player's screen updates.

**Practice** plays against a bot with the same rules, without internet after the page has loaded.

## Good to know

- Players can only read their own cards. The draw pile is in the shared room data, so the prototype is not cheat-proof.
- The team has reviewed the questions in `data/islamic-questions.json`. Give any new question `"reviewed": false` until it has been checked.
- If a player leaves mid-game, their turns are skipped after about 10 seconds.
- MuNo is a learning game. It is not a religious authority and does not give fatwas.
