// Plays whole practice games with the real rules and a fast bot.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const read = file => fs.readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const bank = JSON.parse(read('data/islamic-questions.json'));
globalThis.fetch = async () => ({ ok: true, json: async () => bank });
// Firebase is not loaded here, the same as having no internet.
assert.throws(() => vm.runInThisContext(read('js/firebase.js')), /firebase is not defined/);
for (const file of ['questions', 'cards', 'game', 'multiplayer']) vm.runInThisContext(read(`js/${file}.js`));
const { createPractice } = await import('../src/practice.js');

function playGame({ answer }) {
  return new Promise((resolve, reject) => {
    const log = { results: [], moves: 0 };
    let session = null;
    let busy = false;
    let view = null;
    const limit = setTimeout(() => reject(new Error('game got stuck: ' + view.message)), 20000);
    const act = async () => {
      if (busy || !session || !view) return;
      busy = true;
      try {
        const v = view;
        if (v.phase === 'finished') { clearTimeout(limit); await session.leave(); resolve({ view: v, log }); return; }
        const total = v.hand.length + v.players[1].count + v.deckCount;
        assert.ok(total < 124 && v.players[0].count === v.hand.length);
        if (v.challenge?.canAnswer && answer) {
          const q = bank.find(x => x.question === v.challenge.question);
          await session.action({ type: 'answer', challengeId: v.challenge.id, optionIndex: q.correctAnswer });
        } else if (v.forgotMunoId) await session.action({ type: 'catch', playerId: v.forgotMunoId });
        else if (v.playableIds.length) {
          log.moves++;
          await session.action({ type: 'play', cardId: v.playableIds[0], chosenColor: 'blue', targetPlayerId: 'bot' });
        } else if (v.canDraw) await session.action({ type: 'draw' });
      } catch (err) { clearTimeout(limit); reject(err); } finally { busy = false; }
    };
    const ticker = setInterval(() => { if (view?.phase === 'finished') clearInterval(ticker); act(); }, 1);
    session = createPractice('Tester', {
      onRoom: v => { view = v; }, onResult: r => log.results.push(r), onClosed: reject,
    }, ms => ms / 1000);
    assert.equal(view.phase, 'lobby');
    session.start().catch(reject);
  });
}

test('practice games reach a winner, and right answers cost nothing', async () => {
  const games = await Promise.all(Array.from({ length: 8 }, () => playGame({ answer: true })));
  for (const { view, log } of games) {
    assert.ok(view.winner.name);
    for (const r of log.results) {
      assert.equal(r.penaltyCards, r.isCorrect ? 0 : 2);
      assert.ok(r.explanation && r.correctAnswer);
    }
  }
  assert.ok(games.some(g => g.log.results.length > 0));
});

test('not answering counts as wrong and the game continues', async () => {
  const games = await Promise.all(Array.from({ length: 8 }, () => playGame({ answer: false })));
  const missed = games.flatMap(g => g.log.results).filter(r => r.timedOut);
  assert.ok(missed.length > 0);
  for (const r of missed) assert.equal(r.isCorrect, false);
});
