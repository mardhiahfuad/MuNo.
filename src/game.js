// A small self-contained demo engine. Member 2 can replace this module.
export const THEMES = {
  ibadah: { name: 'IBADAH', meaning: 'Worship', icon: '☾', colors: 'Purple', prompt: 'Practice gratitude' },
  ilm: { name: 'ILM', meaning: 'Knowledge', icon: '✦', colors: 'Gold', prompt: 'Seek knowledge' },
  akhlaq: { name: 'AKHLAQ', meaning: 'Character', icon: '❋', colors: 'Green', prompt: 'Choose kindness' },
  ummah: { name: 'UMMAH', meaning: 'Community', icon: '◎', colors: 'Blue', prompt: 'Build together' },
};

const QUESTIONS = [
  { id: 'q1', category: 'ibadah', question: 'Which habit helps us remember and appreciate our blessings?', options: ['Practicing gratitude', 'Boasting to others', 'Ignoring others'], correctIndex: 0, explanation: 'Gratitude encourages us to value the blessings we receive.' },
  { id: 'q2', category: 'ilm', question: 'What should you do when you do not understand something?', options: ['Pretend to understand', 'Ask respectfully and learn', 'Give up immediately'], correctIndex: 1, explanation: 'Asking thoughtful questions is a positive way to seek knowledge.' },
  { id: 'q3', category: 'akhlaq', question: 'A friend makes a mistake. What response shows good character?', options: ['Embarrass them', 'Spread the story', 'Respond with kindness and patience'], correctIndex: 2, explanation: 'Gentleness and patience help us treat others with dignity.' },
  { id: 'q4', category: 'ummah', question: 'What is a good way to strengthen your community?', options: ['Offer help to someone in need', 'Exclude new neighbours', 'Keep useful knowledge secret'], correctIndex: 0, explanation: 'Supporting others builds a caring and connected community.' },
];

export function shuffle(items, random = Math.random) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}
export function makeDeck(random = Math.random) {
  return shuffle(Object.keys(THEMES).flatMap(category =>
    Array.from({ length: 7 }, (_, i) => ({
      id: category + '-' + (i + 1), category, value: i + 1,
      challenge: [3, 6].includes(i + 1),
    }))
  ), random);
}
export function canPlay(card, topCard) {
  return !!card && !!topCard && (card.category === topCard.category || card.value === topCard.value);
}
export function createRoom(name, code = Math.random().toString(36).slice(2, 8).toUpperCase().padEnd(6, 'X')) {
  return {
    code, mode: 'demo', phase: 'lobby', hostId: 'me', playerId: 'me',
    players: [{ id: 'me', name: name.trim(), count: 0, wisdom: 0 }, { id: 'bot', name: 'Noor · bot', count: 0, wisdom: 0 }],
    hands: { me: [], bot: [] }, deck: [], discard: [], turnId: null,
    winnerId: null, pendingChallenge: null, calledMuno: false, message: 'Your room is ready. Start whenever you like.',
  };
}
function clone(room) {
  return JSON.parse(JSON.stringify(room));
}
function sync(room) {
  room.players.forEach(p => { p.count = room.hands[p.id]?.length ?? p.count; });
  return room;
}
function nextTurn(room) {
  room.turnId = room.turnId === 'me' ? 'bot' : 'me';
}
function top(room) { return room.discard.at(-1); }
function refuel(room, random = Math.random) {
  if (!room.deck.length && room.discard.length > 1) {
    room.deck = shuffle(room.discard.slice(0, -1), random);
    room.discard = room.discard.slice(-1);
  }
}
function settle(room, playerId) {
  if (!room.hands[playerId].length) {
    room.phase = 'finished';
    room.winnerId = playerId;
    room.message = playerId === 'me' ? 'Beautifully played! You cleared your hand.' : 'Noor cleared their hand. Try another round!';
  } else {
    nextTurn(room);
  }
  return sync(room);
}
export function startGame(current, random = Math.random) {
  const room = clone(current);
  if (room.phase === 'game') throw new Error('The round has already started.');
  room.deck = makeDeck(random);
  room.discard = [];
  room.hands = { me: room.deck.splice(0, 5), bot: room.deck.splice(0, 5) };
  room.discard.push(room.deck.pop());
  room.phase = 'game';
  room.turnId = 'me';
  room.winnerId = null;
  room.calledMuno = false;
  room.pendingChallenge = null;
  room.players.forEach(p => { p.wisdom = 0; });
  room.message = 'Your turn! Match the category or the number.';
  return sync(room);
}
export function applyAction(current, action, random = Math.random) {
  const room = clone(current);
  const actor = action.playerId || 'me';
  if (room.phase !== 'game') throw new Error('Start a round first.');
  if (action.type === 'muno') {
    if (actor !== 'me' || room.hands.me.length !== 1) throw new Error('Call MuNo when you have exactly one card left.');
    if (!room.calledMuno) {
      room.calledMuno = true;
      room.players.find(p => p.id === actor).wisdom += 1;
      room.message = 'MuNo! One card left — you earned a wisdom point.';
    }
    return room;
  }
  if (room.pendingChallenge) {
    if (action.type !== 'answer' || actor !== room.pendingChallenge.playerId) throw new Error('Finish the challenge before continuing.');
    const answer = QUESTIONS.find(q => q.id === room.pendingChallenge.id);
    if (!answer || !Number.isInteger(action.optionIndex) || action.optionIndex < 0 || action.optionIndex >= answer.options.length) throw new Error('Choose a valid answer.');
    const correct = action.optionIndex === answer.correctIndex;
    if (correct) room.players.find(p => p.id === actor).wisdom += 1;
    room.lastAnswer = { correct, explanation: answer.explanation };
    room.pendingChallenge = null;
    room.message = correct ? 'Correct! +1 wisdom. ' + answer.explanation : 'Keep learning! ' + answer.explanation;
    return settle(room, actor);
  }
  if (room.turnId !== actor) throw new Error('It is not your turn yet.');
  if (action.type === 'draw') {
    refuel(room, random);
    if (room.deck.length) {
      room.hands[actor].push(room.deck.pop());
      if (actor === 'me') room.calledMuno = false;
      room.message = actor === 'me' ? 'You drew a card. Noor’s turn.' : 'Noor drew a card. Your turn!';
    } else {
      room.message = 'No cards available to draw. Turn passed.';
    }
    nextTurn(room);
    return sync(room);
  }
  if (action.type === 'play') {
    const index = room.hands[actor].findIndex(c => c.id === action.cardId);
    const card = room.hands[actor][index];
    if (index === -1 || !canPlay(card, top(room))) throw new Error('Choose a card with a matching category or number.');
    room.hands[actor].splice(index, 1);
    room.discard.push(card);
    if (actor === 'me') room.message = 'You played ' + THEMES[card.category].name + ' ' + card.value + '.';
    else room.message = 'Noor played ' + THEMES[card.category].name + ' ' + card.value + '. Your turn!';
    if (card.challenge && actor === 'me') {
      const question = QUESTIONS.find(q => q.category === card.category);
      const { correctIndex, explanation, ...publicQuestion } = question;
      room.pendingChallenge = { ...publicQuestion, playerId: actor };
      room.message = 'A reflection challenge has appeared!';
      return sync(room);
    }
    return settle(room, actor);
  }
  throw new Error('Unknown action.');
}
export function botAction(room) {
  const match = room.hands.bot.find(card => canPlay(card, top(room)));
  return match ? { type: 'play', playerId: 'bot', cardId: match.id } : { type: 'draw', playerId: 'bot' };
}
export function toPublicState(room) {
  const { hands, deck, discard, ...safe } = room;
  return { ...safe, hand: hands.me, deckCount: deck.length, topCard: top(room) || null };
}
