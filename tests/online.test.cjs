// Plays whole online games with the real files in js/ and a stand-in Firebase.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { createServer } = require("./fake-firebase.cjs");

const read = (file) => fs.readFileSync(path.join(__dirname, "..", file), "utf8");
const scripts = ["firebase", "questions", "cards", "game", "multiplayer"].map((name) => read(`js/${name}.js`));
const bankText = read("data/islamic-questions.json");
const bank = JSON.parse(bankText);
const good = (result) => { assert.ok(result.success, result.error); return result.data; };
const copy = (value) => JSON.parse(JSON.stringify(value));

async function until(check, what) {
  const end = Date.now() + 5000;
  while (!check()) {
    if (Date.now() > end) throw new Error("timed out: " + what);
    await new Promise((resolve) => setImmediate(resolve));
  }
}

// One browser tab.
// fast shortens the waiting times, for tests where players go offline.
const FAST = [
  ["OFFLINE_GRACE_MS = 10000", "OFFLINE_GRACE_MS = 60"],
  ["CHALLENGE_SECONDS = 15", "CHALLENGE_SECONDS = 0.02"],
  ["ANSWER_GRACE_MS = 700", "ANSWER_GRACE_MS = 10"],
  ["2000 + Math.random() * 1000", "10"]
];
const fastScripts = scripts.map((script) => FAST.reduce((text, [from, to]) => text.replace(from, to), script));
for (const [from] of FAST) assert.ok(scripts.some((script) => script.includes(from)), "missing: " + from);

function openTab(server, fast = false) {
  const tab = vm.createContext({
    firebase: server.client(), console, setTimeout, clearTimeout,
    fetch: async () => ({ ok: true, json: async () => JSON.parse(bankText) })
  });
  (fast ? fastScripts : scripts).forEach((script) => vm.runInContext(script, tab));
  tab.hand = [];
  tab.results = [];
  return tab;
}

async function startRoom(count, server = createServer(), fast = false) {
  const tabs = Array.from({ length: count }, () => openTab(server, fast));
  const code = good(await tabs[0].createRoom("P0")).roomCode;
  for (let i = 1; i < count; i++) good(await tabs[i].joinRoom(code, "P" + i));
  good(await tabs[0].startGame(code));
  for (const tab of tabs) {
    tab.id = tab.getMyPlayerId();
    good(await tab.subscribeToGameState(code, (state) => { tab.state = state; }));
    good(await tab.subscribeToPlayerHand(code, (hand) => { tab.hand = hand; }));
    good(await tab.subscribeToChallenges(code, () => {}, (result) => tab.results.push(result)));
  }
  const room = { server, tabs, code };
  room.state = () => tabs[0].state;
  room.current = () => tabs.find((tab) => tab.id === room.state().players[room.state().currentPlayerIndex].id);
  // Waits until every tab agrees, then checks that no card is lost or doubled.
  room.sync = async () => {
    const saved = () => server.data.muno.rooms[code].gameState.moveNumber;
    await until(() => tabs.every((tab) => tab.state?.moveNumber === saved()
      && tab.hand.length === tab.state.players.find((p) => p.id === tab.id).cardCount), "all tabs in sync");
    const state = room.state();
    const ids = [...tabs.flatMap((tab) => tab.hand), ...state.drawPile, ...state.discardPile].map((card) => card.id);
    assert.equal(ids.length, 124);
    assert.equal(new Set(ids).size, 124);
  };
  await room.sync();
  return room;
}

async function playGame(count, server) {
  const room = await startRoom(count, server);
  const { tabs } = room;
  for (let turn = 0; room.state().status === "playing"; turn++) {
    assert.ok(turn < 2000, "the game never ended");
    const me = room.current();
    const other = tabs[(tabs.indexOf(me) + 1) % count];
    const before = copy(room.state());
    const index = before.currentPlayerIndex;
    const step = (n) => (((index + before.direction * n) % count) + count) % count;
    const playable = me.getPlayableCardIds(me.state, me.hand);

    if (playable.length === 0) {
      const drawn = good(await me.drawMyCard());
      await room.sync();
      if (drawn.playable && Math.random() < 0.3) { good(await me.passMyTurn()); await room.sync(); }
      continue;
    }
    const id = playable[Math.floor(Math.random() * playable.length)];
    const card = copy(me.hand.find((c) => c.id === id));
    const played = good(await me.playMyCard(id, { chosenColor: "amber", targetPlayerId: other.id }));
    if (played.won) {
      await room.sync();
      assert.equal(room.state().winner.id, me.id);
      break;
    }
    if (card.type === "challenge") {
      await until(() => tabs.every((tab) => tab.isChallengeActive(tab.state)), "challenge shown");
      const challenge = room.state().currentChallenge;
      const question = bank.find((q) => q.id === challenge.questionId);
      const right = Math.random() < 0.5;
      const answer = right ? question.correctAnswer : (question.correctAnswer + 1) % question.options.length;
      for (const tab of card.value === "TAKAFUL" ? [me, other] : [other]) {
        good(await tab.submitChallengeAnswer(challenge.id, tab.id, answer));
      }
      await until(() => tabs.every((tab) => !tab.isChallengeActive(tab.state)), "challenge over");
      await room.sync();
      const target = before.players.findIndex((p) => p.id === other.id);
      assert.equal(room.state().players[target].cardCount, before.players[target].cardCount + (right ? 0 : 2));
      assert.equal(room.state().currentPlayerIndex, step(1));
    } else {
      await room.sync();
      const skips = ["SABR", "UJIAN", "FITNAH"].includes(card.value);
      const expected = card.value === "UKHUWWAH" ? (count === 2 ? index : step(-1)) : step(skips ? 2 : 1);
      assert.equal(room.state().currentPlayerIndex, expected, "turn after " + card.value);
      const extra = { UJIAN: 2, FITNAH: 4 }[card.value] || 0;
      assert.equal(room.state().players[step(1)].cardCount, before.players[step(1)].cardCount + extra);
      assert.equal(room.state().activeColor, card.type === "wild" ? "amber" : card.color);
    }
    if (me.hand.length === 1) {
      if (Math.random() < 0.5) good(await me.callMyMuNo());
      else good(await other.catchForgottenMuNo(me.id));
      await room.sync();
    }
  }
  assert.equal(room.state().status, "finished");
  return room;
}

for (const count of [2, 3, 4]) {
  test(`full online games with ${count} players`, async () => {
    for (let i = 0; i < 4; i++) await playGame(count);
  });
}

test("moves are safe when the connection drops and they are sent twice", async () => {
  for (let i = 0; i < 12; i++) {
    const server = createServer();
    server.resend = () => Math.random() < 0.3;
    await playGame(2 + (i % 3), server);
  }
});

test("two players acting at the same moment never take the same card", async () => {
  const room = await startRoom(3);
  const { tabs, server, code } = room;
  const me = room.current();
  const others = tabs.filter((tab) => tab !== me);
  // Make it look as if one player forgot MuNo!, then both others act at once.
  good(await me.updateGameState(code, { muNoWindow: { playerId: others[0].id }, moveNumber: me.state.moveNumber + 1 }));
  await room.sync();
  const before = server.data.muno.rooms[code].gameState.moveNumber;
  const results = await Promise.all([
    others[1].catchForgottenMuNo(others[0].id),
    me.catchForgottenMuNo(others[0].id)
  ]);
  assert.equal(results.filter((r) => r.success).length, 1);
  await room.sync();
  assert.equal(server.data.muno.rooms[code].gameState.moveNumber, before + 1);
});

test("a double click plays only one card", async () => {
  const room = await startRoom(2);
  const me = room.current();
  const state = copy(me.state);
  const card = state.drawPile.find((c) => c.type === "number" && c.color === state.activeColor);
  good(await me.updateGameState(room.code, {
    drawPile: state.drawPile.filter((c) => c.id !== card.id), moveNumber: state.moveNumber + 1
  }, { [me.id]: { add: [card] } }));
  await room.sync();
  const results = await Promise.all([me.playMyCard(card.id), me.playMyCard(card.id)]);
  assert.deepEqual(results.map((r) => r.success), [true, false]);
  await room.sync();
});

// The players still online keep playing until someone wins.
async function finishWith(room, online) {
  const state = () => online[0].state;
  for (let i = 0; state().status === "playing"; i++) {
    assert.ok(i < 3000, "the game never ended");
    const saved = room.server.data.muno.rooms[room.code].gameState.moveNumber;
    await until(() => online.every((tab) => tab.state.moveNumber >= saved), "in sync");
    const me = online.find((tab) => tab.id === state().players[state().currentPlayerIndex].id);
    if (!me || me.isChallengeActive(me.state)) {
      const stuckAt = state().moveNumber;
      await until(() => state().moveNumber > stuckAt, "the game to move on");
      continue;
    }
    const ids = me.getPlayableCardIds(me.state, me.hand);
    // Very rarely the offline players end up holding nearly every card, so
    // there is nothing left to play or draw. Nobody can win that game.
    const nothingLeft = !me.state.drawPile.length && me.state.discardPile.length === 1;
    if (nothingLeft && online.every((tab) => !tab.getPlayableCardIds(tab.state, tab.hand, tab.id).length)) break;
    const target = me.state.players.find((p) => p.id !== me.id && p.isConnected)
      || me.state.players.find((p) => p.id !== me.id);
    if (ids.length) good(await me.playMyCard(ids[0], { chosenColor: "green", targetPlayerId: target.id }));
    else good(await me.drawMyCard());
  }
  const game = toCounts(room);
  assert.equal(game.total, 124);
  assert.equal(game.unique, 124);
}
function toCounts(room) {
  const { rooms, privateHands } = room.server.data.muno;
  const game = rooms[room.code].gameState;
  const hands = Object.values(privateHands[room.code]).flatMap((hand) => Object.values(hand.cards || {}));
  const ids = [...hands, ...Object.values(game.drawPile || {}), ...Object.values(game.discardPile)].map((c) => c.id);
  return { total: ids.length, unique: new Set(ids).size };
}

test("a player leaving on their turn is skipped once and the game goes on", async () => {
  for (const count of [3, 4]) {
    const room = await startRoom(count, createServer(), true);
    const leaver = room.current();
    const online = room.tabs.filter((tab) => tab !== leaver);
    const before = copy(online[0].state);
    good(await leaver.leaveRoom(room.code, leaver.id));
    await until(() => online.every((tab) => tab.state.moveNumber === before.moveNumber + 1), "the skip");
    assert.equal(online[0].state.currentPlayerIndex, (before.currentPlayerIndex + 1) % count);
    assert.equal(online[0].state.lastAction.type, "skipOffline");
    // Wait past every browser's turn to act: nobody may skip a second time.
    await new Promise((resolve) => setTimeout(resolve, 120));
    assert.equal(online[0].state.moveNumber, before.moveNumber + 1);
    await finishWith(room, online);
  }
});

test("the last player online can still finish the game", async () => {
  for (let i = 0; i < 6; i++) {
    const room = await startRoom(2, createServer(), true);
    good(await room.tabs[1].leaveRoom(room.code, room.tabs[1].id));
    await finishWith(room, [room.tabs[0]]);
  }
});

test("a player who comes back in time keeps their turn", async () => {
  const room = await startRoom(2, createServer(), true);
  const me = room.current();
  const other = room.tabs.find((tab) => tab !== me);
  const before = other.state.moveNumber;
  good(await me.leaveRoom(room.code, me.id));
  good(await me.joinRoom(room.code, ""));
  await until(() => other.state.players.every((p) => p.isConnected), "back online");
  await new Promise((resolve) => setTimeout(resolve, 150));
  assert.equal(other.state.moveNumber, before);
  assert.equal(room.current().id, me.id);
});

test("if the host leaves mid-game, another player can start the next round", async () => {
  const room = await startRoom(3, createServer(), true);
  const [host, ...online] = room.tabs;
  good(await host.leaveRoom(room.code, host.id));
  await until(() => online[0].state.players.filter((p) => p.isHost).length === 1 && !online[0].state.players[0].isHost, "new host");
  const newHost = online.find((tab) => tab.state.players.find((p) => p.id === tab.id).isHost);
  await finishWith(room, online);
  good(await newHost.startGame(room.code));
  await until(() => online.every((tab) => tab.state.status === "playing" && tab.state.players.length === 2), "next round");
});

test("a late 'offline' mark is corrected while the player is still here", async () => {
  const room = await startRoom(2);
  const [a, b] = room.tabs;
  room.server.data.muno.rooms[room.code].players[a.id].isConnected = false;
  for (const listener of room.server.listeners) listener.check();
  await until(() => room.server.data.muno.rooms[room.code].players[a.id].isConnected, "correction");
  await until(() => b.state.players.every((p) => p.isConnected), "seen by the other player");
});

test("the last seat can be taken even if the join is sent twice", async () => {
  const server = createServer();
  const tabs = Array.from({ length: 5 }, () => openTab(server));
  const code = good(await tabs[0].createRoom("P0")).roomCode;
  server.resend = () => true;
  for (const i of [1, 2, 3]) good(await tabs[i].joinRoom(code, "P" + i));
  assert.equal((await tabs[4].joinRoom(code, "P4")).error, "Room is full");
  assert.equal(Object.keys(server.data.muno.rooms[code].players).length, 4);
});
