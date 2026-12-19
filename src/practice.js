// Practice against a bot. Same rules (js/game.js) and questions as online,
// but everything stays in this browser. Works as a backup without internet.
import { buildView } from './view.js';

const muno = globalThis;
const ME = 'me';
const BOT = 'bot';

// wait can be replaced in tests to make the bot fast.
export function createPractice(name, handlers, wait = ms => ms) {
  const players = [
    { id: ME, name: name.trim(), isHost: true },
    { id: BOT, name: 'Noor (bot)', isHost: false },
  ];
  let game = {
    roomCode: 'PRACTICE', status: 'waiting', direction: 1, activeColor: 'green', currentPlayerIndex: 0,
    players: players.map(p => ({ ...p, cardCount: 0, isConnected: true, hasCalledMuNo: false })),
    discardPile: [], drawPile: [], hands: { [ME]: [], [BOT]: [] }, currentChallenge: null, winner: null, lastAction: null,
  };
  let question = null;
  let challenge = null;
  let answers = {};
  let closed = false;
  let botTimer = null;
  let challengeTimers = [];

  function need(result) {
    if (!result.success) throw new Error(result.error);
    return result.data;
  }
  function stopTimers() {
    clearTimeout(botTimer);
    challengeTimers.forEach(clearTimeout);
    challengeTimers = [];
  }
  function show() {
    if (closed) return;
    handlers.onRoom(buildView({ mode: 'practice', state: { ...game }, hand: [...game.hands[ME]], myId: ME, challenge }));
    clearTimeout(botTimer);
    if (game.status === 'playing' && !game.currentChallenge && game.players[game.currentPlayerIndex].id === BOT) {
      botTimer = setTimeout(botTurn, wait(1600));
    }
  }

  async function beginChallenge() {
    const current = game.currentChallenge;
    const picked = await muno.getRandomQuestion(current.type);
    if (closed || game.currentChallenge !== current) return;
    if (!picked.success) { // never get stuck because of a missing question
      need(muno.resolveChallenge(game, true));
      show();
      return;
    }
    question = picked.data;
    answers = {};
    const endsAt = Date.now() + current.timeLimit * 1000;
    const answerers = muno.getAnswerers(current);
    challenge = {
      id: current.id, type: current.type, challengerId: current.challengerId, targetPlayerId: current.targetPlayerId,
      question: question.question, options: question.options, canAnswer: answerers.includes(ME), timeLimit: current.timeLimit,
      secondsLeft: () => Math.max(0, Math.ceil((endsAt - Date.now()) / 1000)),
    };
    challengeTimers = [setTimeout(() => finishChallenge(true), wait(current.timeLimit * 1000))];
    if (answerers.includes(BOT)) {
      challengeTimers.push(setTimeout(() => {
        const wrong = (question.correctAnswer + 1) % question.options.length;
        answer(BOT, Math.random() < 0.7 ? question.correctAnswer : wrong);
      }, wait(3000)));
    }
    show();
  }
  function answer(playerId, optionIndex) {
    answers[playerId] = optionIndex;
    if (muno.getAnswerers(game.currentChallenge).every(id => answers[id] !== undefined)) finishChallenge(false);
    else show();
  }
  function finishChallenge(timedOut) {
    stopTimers();
    const ended = game.currentChallenge;
    const isCorrect = !timedOut && muno.getAnswerers(ended).every(id => muno.isAnswerCorrect(question, answers[id]));
    const { cardsGiven } = need(muno.resolveChallenge(game, isCorrect));
    challenge = null;
    show();
    handlers.onResult({
      id: ended.id, type: ended.type, challengerId: ended.challengerId, targetPlayerId: ended.targetPlayerId,
      question: question.question, isCorrect, timedOut, correctAnswer: question.options[question.correctAnswer],
      explanation: question.explanation, reference: question.reference, penaltyCards: cardsGiven,
    });
  }

  function play(playerId, cardId, options) {
    const result = need(muno.playCard(game, playerId, cardId, options));
    if (game.currentChallenge) beginChallenge();
    return result;
  }
  function botTurn() {
    if (closed || game.status !== 'playing' || game.currentChallenge) return;
    if (game.muNoWindow?.playerId === ME && Math.random() < 0.6) {
      need(muno.checkMuNoPenalty(game, BOT, ME));
      show();
      return;
    }
    const hand = game.hands[BOT];
    const playable = hand.filter(card => muno.canPlayCard(game, hand, card));
    let card = playable.find(c => c.type !== 'wild') || playable[0];
    if (!card) {
      const drawn = need(muno.drawCard(game, BOT));
      if (drawn.playable) card = drawn.card;
    }
    if (card) {
      const colours = hand.filter(c => c.color && c.id !== card.id).map(c => c.color);
      const count = colour => colours.filter(c => c === colour).length;
      const chosenColor = ['green', 'blue', 'amber', 'purple'].sort((a, b) => count(b) - count(a))[0];
      play(BOT, card.id, { chosenColor, targetPlayerId: ME });
      if (game.status === 'playing' && hand.length === 1 && Math.random() < 0.7) need(muno.callMuNo(game, BOT));
    }
    show();
  }

  show();
  return {
    start: async () => {
      stopTimers();
      challenge = null;
      game = need(muno.createGameState('PRACTICE', players));
      show();
    },
    leave: async () => { closed = true; stopTimers(); },
    action: async action => {
      switch (action.type) {
        case 'play': play(ME, action.cardId, action); break;
        case 'draw': need(muno.drawCard(game, ME)); break;
        case 'pass': need(muno.passTurn(game, ME)); break;
        case 'muno': need(muno.callMuNo(game, ME)); break;
        case 'catch': need(muno.checkMuNoPenalty(game, ME, action.playerId)); break;
        case 'answer':
          if (!challenge || challenge.id !== action.challengeId) throw new Error('Challenge has expired');
          challenge = { ...challenge, canAnswer: false };
          answer(ME, action.optionIndex);
          return;
        default: throw new Error('Unknown action.');
      }
      show();
    },
  };
}
