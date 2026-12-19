> **Out of date:** the app now talks to Firebase directly, so this REST backend is not needed. See README.md.

# MuNo — Member 2 & Member 3 integration handoff

## Responsibility boundary

Member 1 owns the web interface, a functional browser-only practice demo, and `src/api.js` as the REST adapter. Member 2 owns authoritative card rules. Member 3 owns Firebase multiplayer and a server-side Nebius AI integration. A backend was not supplied, so the live adapter is **proposed**, not pre-connected.

Pair with the teammates and either implement these routes or modify `src/api.js` to match their contract. All room state must be validated server-side; do not trust any client role, IDs, scores, card values or turn eligibility.

## API base

`VITE_API_BASE_URL=https://YOUR-BACKEND.example/api`

The frontend sends JSON and attaches `Authorization: Bearer <token>` on subsequent requests. Token should identify just the participant and session, short-lived where possible. Use HTTPS and allow only the deployed frontend origin in CORS (including local dev origin for testing). Create/join should be rate limited. Return an appropriate HTTP error status and `{"error":"Human-readable message"}` on failure.

## Routes

| Method | Path (relative to base) | Request | Response |
|---|---|---|---|
| POST | /rooms | {name} | {room, token} |
| POST | /rooms/:code/join | {name} | {room, token} |
| GET | /rooms/:code | no body; bearer token | {room} |
| POST | /rooms/:code/start | no body; bearer token | {room} |
| POST | /rooms/:code/actions | {type, ...} | {room} |

The UI refreshes live room state every ~2.2 seconds. Firebase snapshots/listeners may replace polling later without changing the screen components. For this initial sprint, the backend can use Firebase internally and expose HTTP routes. Authenticate and authorize each request. Return only the requesting player's hand.

## Player-specific room response

```json
{
  "room": {
    "code": "MUN123",
    "phase": "game",
    "hostId": "p1",
    "playerId": "p1",
    "players": [
      {"id": "p1", "name": "Ika", "count": 3, "wisdom": 1},
      {"id": "p2", "name": "Noor", "count": 4, "wisdom": 0}
    ],
    "hand": [
      {"id": "c1", "category": "ibadah", "value": 3, "challenge": true},
      {"id": "c2", "category": "ilm", "value": 5, "challenge": false},
      {"id": "c3", "category": "ummah", "value": 1, "challenge": false}
    ],
    "topCard": {"id": "c9", "category": "ibadah", "value": 2, "challenge": false},
    "deckCount": 14,
    "turnId": "p1",
    "calledMuno": false,
    "pendingChallenge": null,
    "winnerId": null,
    "message": "Your turn. Pick a matching card."
  }
}
```

- phase: `lobby`, `game`, or `finished`.
- category: `ibadah`, `ilm`, `akhlaq`, `ummah` (lowercase).
- `playerId` and `hand` change per authenticated player; `calledMuno` refers to that player.
- Use nonempty unique IDs and valid player objects. In the lobby return `hand: []`, `topCard: null`, `turnId: null`, `deckCount: 0`.
- Start is host-only and requires at least two players. Start again from `finished` to reset the round.
- Keep answer secrets, other players' hands, complete deck order and admin credentials server-side.
- Server should handle disconnects, turn timeouts, room expiration, repeated actions and concurrency; use a transaction to prevent simultaneous conflicting actions.

### Actions (POST /rooms/:code/actions)

```json
{"type":"play","cardId":"c1"}
```
```json
{"type":"draw"}
```
```json
{"type":"muno"}
```
```json
{"type":"answer","optionIndex":1}
```

The server applies the action and returns updated room state. A play should match the current card by theme or value under the demo rules (coordinate with Member 2 if different). If valid challenge card is played, freeze regular card input by including the following object in the response:

```json
{
  "id": "q_123",
  "playerId": "p1",
  "category": "ilm",
  "source": "nebius",
  "question": "What is a respectful way to learn about a new topic?",
  "options": ["Ignore advice", "Ask thoughtful questions", "Make fun of others"]
}
```

Do not send the correct answer or explanation before submission. On answer, validate index using server-side stored question, award points if correct, clear `pendingChallenge` and return feedback in `message`. A challenge on the last card should resolve before announcing the winner.

## Nebius AI approach (backend only)

When a valid challenge card is played, Member 3's server should fetch/generate a short age-appropriate values question, 3 options and a correct answer index from their Nebius AI service. The model response is untrusted: validate category, option lengths/count, correct answer bounds and review religious claims. If the model fails, timeouts occur, or the content is unsuitable, return a curated fallback question. Keep the model/API key in the server's environment, never pass it to React or commit it. The demo uses local example values prompts; no network AI call is performed.

Avoid sending participant names or private data to the model because the challenge only needs the card category and difficulty. Use the model selected by Member 3 and their current Nebius documentation.

## Acceptance checklist

- Host and guest on separate browsers join same room.
- Server returns player-specific hand and all public counts.
- Valid and invalid actions are checked server-side.
- Both clients see new turn and discard state.
- Challenge only opens for affected player; answer never revealed in pre-answer state.
- Correct and incorrect responses handled, including final-card challenge.
- Winner state and host restart work.
- Backend URL configured in deployed Vite build; no private credentials in browser bundle.
- If backend is unavailable, judges can still open Demo and play against Noor.
