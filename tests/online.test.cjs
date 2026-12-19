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
function openTab(server) {
  const tab = vm.createContext({
    firebase: server.client(), console, setTimeout, clearTimeout,
    fetch: async () => ({ ok: true, json: async () => JSON.parse(bankText) })
  });
  scripts.forEach((script) => vm.runInContext(script, tab));
  tab.hand = [];
  tab.results = [];
  return tab;
}

async function startRoom(count, server = createServer()) {
  const tabs = Array.from({ length: count }, () => openTab(server));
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
