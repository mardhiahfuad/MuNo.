import test from 'node:test';
import assert from 'node:assert/strict';
import { makeDeck, createRoom, startGame, applyAction, canPlay, toPublicState, botAction } from './game.js';

test('deck contains 28 unique cards across four themes', () => {
  const deck = makeDeck();
  assert.equal(deck.length, 28);
  assert.equal(new Set(deck.map(c => c.id)).size, 28);
  assert.equal(new Set(deck.map(c => c.category)).size, 4);
});
test('start distributes cards, with only the player hand in public view', () => {
  const room = startGame(createRoom('Ika'));
  const view = toPublicState(room);
  assert.equal(view.hand.length, 5);
  assert.equal(view.deckCount, 17);
  assert.equal(view.players[1].count, 5);
  assert.equal(view.turnId, 'me');
  assert.ok(!('hands' in view));
  assert.ok(!('deck' in view));
});
function setup(card) {
  const room = startGame(createRoom('Ika'));
  room.hands.me = [card];
  room.discard = [{ category: 'ilm', value: 1, id: 'top' }];
  return room;
}
test('matching rule validates category or number', () => {
  assert.ok(canPlay({ category: 'ilm', value: 2 }, { category: 'ilm', value: 1 }));
  assert.ok(canPlay({ category: 'ummah', value: 1 }, { category: 'ilm', value: 1 }));
  assert.ok(!canPlay({ category: 'ummah', value: 2 }, { category: 'ilm', value: 1 }));
});
test('invalid plays are rejected; a valid last card finishes', () => {
  const card = { category: 'ilm', value: 2, id: 'last', challenge: false };
  const room = setup(card);
  assert.throws(() => applyAction(room, { type: 'play', cardId: 'missing' }));
  const next = applyAction(room, { type: 'play', cardId: 'last' });
  assert.equal(next.winnerId, 'me');
  assert.equal(next.phase, 'finished');
});
test('challenge waits for answer and awards wisdom', () => {
  const room = setup({ category: 'ilm', value: 3, id: 'last', challenge: true });
  const pending = applyAction(room, { type: 'play', cardId: 'last' });
  assert.equal(pending.phase, 'game');
  assert.ok(pending.pendingChallenge);
  assert.ok(!('correctIndex' in pending.pendingChallenge));
  assert.throws(() => applyAction(pending, { type: 'draw' }));
  const answered = applyAction(pending, { type: 'answer', optionIndex: 1 });
  assert.equal(answered.phase, 'finished');
  assert.equal(answered.players[0].wisdom, 1);
});
test('draw passes turn; bot action returns turn or finishes', () => {
  let room = startGame(createRoom('Ika'));
  room = applyAction(room, { type: 'draw' });
  assert.equal(room.turnId, 'bot');
  assert.equal(room.hands.me.length, 6);
  room = applyAction(room, botAction(room));
  assert.ok(room.turnId === 'me' || room.phase === 'finished');
});
test('MuNo only awards once with one remaining card', () => {
  let room = setup({ category: 'ilm', value: 2, id: 'last' });
  room = applyAction(room, { type: 'muno' });
  room = applyAction(room, { type: 'muno' });
  assert.equal(room.players[0].wisdom, 1);
});
