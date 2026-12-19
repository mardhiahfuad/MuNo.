# MuNo — Member 1 Frontend

**Play with purpose.** An original, values-based card game prototype for the hackathon.

Built with React, Vite and plain CSS. No Firebase setup, paid API, or design library is needed to launch the local demo. The original cards use four named themes: purple IBADAH (worship), gold ILM (knowledge), green AKHLAQ (character), and blue UMMAH (community).

## Fastest deployment (no installation)

1. Extract the ZIP.
2. Go to https://app.netlify.com/drop and sign in if prompted.
3. Drag the **MuNo/dist** folder onto the deployment area (not the whole ZIP or project).
4. Open the published `netlify.app` URL. Create a demo room, start, and play.

The supplied dist/ folder is a prebuilt **demo-only** production app. It does not require a backend or runtime keys. Online mode becomes available only after a backend URL is added and a new build is deployed.

## Run/edit with Visual Studio Code on Windows

Install these tools if you do not already have them:
- VS Code: https://code.visualstudio.com/download
- Node.js 22 LTS or newer: https://nodejs.org/en/download
- Git (optional): https://git-scm.com/downloads

In VS Code: **File > Open Folder > MuNo**, then **Terminal > New Terminal**.

Run one command at a time:

```powershell
npm ci
npm run dev
```

Open http://127.0.0.1:5173 in your browser. If PowerShell blocks npm.ps1, type `npm.cmd ci` and `npm.cmd run dev` instead (or select Command Prompt as terminal).

Stop the server with Ctrl+C. To make a new production build:

```powershell
npm run test
npm run build
npm run preview
```

Open the exact preview URL printed by Vite (normally http://127.0.0.1:4173). Upload the updated **dist/** folder to Netlify Drop. If publishing through GitHub and Vercel, import the repository, choose **Vite**, build command `npm run build`, install command `npm ci`, output directory `dist`. Use the MuNo folder as the project root.

## Demo flow (60–90 seconds)

1. Type your name and choose **Create room**.
2. Copy the local room code, show the player list, press **Start game**.
3. Play a highlighted card by matching the current colour/theme or number.
4. If no match is available, choose **Draw card**. Noor takes the next turn automatically.
5. Playing a card marked **Reflect** (3 or 6) opens a values question. Answer correctly for a wisdom point.
6. With one card left, press **MuNo!** for an additional wisdom point.
7. Clear your hand first to win, then show the score screen and Play again.

Demo is local practice against a bot, not connected multiplayer. The saved code only resumes the most recent demo in the same browser. There is no account system in demo mode.

## Connect Firebase / Nebius with Member 3

1. Member 3 implements the HTTP contract in BACKEND_HANDOFF.md. Their server owns multiplayer state, authentication, game validation and AI calls. Do not share answers or private hands.
2. Copy `.env.example` into `.env.local` in the project root.
3. Set `VITE_API_BASE_URL=https://YOUR-TEAM-BACKEND.example/api` (replace with your team's actual URL).
4. Restart `npm run dev`. Online mode becomes selectable.
5. For a public deployment, run `npm run build` and upload the new dist/ (or set the same environment variable in your hosting build settings and redeploy).

**Never place a Nebius API key or Firebase admin credential in VITE_* variables.** Frontend variables are compiled into public browser JavaScript. The API adapter's routes are a proposed interface; confirm route names and state format with teammates.

## File map

- `src/App.jsx`: all screens, card components and UI interaction
- `src/styles.css`: colour tokens, cards, responsive design
- `src/game.js`: local demo engine (swap for Member 2's validated rules if needed)
- `src/api.js`: demo storage + live REST adapter
- `src/game.test.js`: seven built-in logic tests
- `src/main.jsx`: React entry point
- `index.html`, `vite.config.js`, `package.json`, `package-lock.json`: setup
- `dist/`: ready-built static demo (no node_modules included)
- `BACKEND_HANDOFF.md`: JSON contract / example integration plan

## Suggested one-hour sprint

- 0–5 min: deploy the prebuilt dist and open the URL.
- 5–15 min: open source in VS Code, run npm ci + npm run dev.
- 15–25 min: validate mobile layout and show create room/gameplay.
- 25–45 min: agree on backend HTTP contract; connect and test if teammate is ready.
- 45–60 min: rebuild redeploy, collect URL and rehearse demo.

## Official hosting guides

- Netlify manual deploy: https://docs.netlify.com/start/choose-your-path/
- Vercel Vite: https://vercel.com/docs/frameworks/frontend/vite

## Scope / assumptions

A complete Member 1 UI and standalone demo are included. Since no full game rules/API schema were available, the demo implements simple original matching and reflection rules. The exact game logic and Firebase/Nebius integrations are teammate responsibilities. Local questions are example values prompts (not a live AI service or religious authority); have the team review any generated questions and display their source.

## Validation performed for this handoff

- Vite production build completed.
- All seven automated demo engine tests passed.
- Headless Chromium opened the production build, used How to Play, created a room, started the game, played cards and a reflection challenge, reached the winner screen, restarted, and left the room.
- Checked desktop (1280 px) and mobile (390 px) layouts with no page-width overflow or browser JavaScript page errors in the smoke test.
- The actual remote backend, multiplayer session, and Nebius API are not tested because they have not been provided.
