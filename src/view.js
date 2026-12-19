// Turns the shared gameState into what the screens need.
// Online and practice both use this, so they look and behave the same.
import { cardName, SPECIALS } from './themes.js';

const muno = globalThis; // functions from the js/ folder are global

function describe(state, myId) {
  const action = state.lastAction;
  if (!action) return 'Match the current colour, number or card name.';
  const name = id => id === myId ? 'You' : state.players.find(p => p.id === id)?.name || 'A player';
  const who = name(action.playerId);
  const target = name(action.targetPlayerId);
  const cards = n => n + (n === 1 ? ' card' : ' cards');
  switch (action.type) {
    case 'play': {
      const effect = action.card.type === 'action' || action.card.type === 'wild' ? ' ' + SPECIALS[action.card.value].rule : '';
      return who + ' played ' + cardName({ color: null, ...action.card }) + '.' + effect;
    }
    case 'draw': return who + ' drew a card.';
    case 'challenge': return who + ' played ' + action.challengeType + ' Challenge on ' + target + '.';
    case 'challengeResult': return action.isCorrect ? action.challengeType + ' Challenge passed. No penalty!' : action.challengeType + ' Challenge not passed. ' + target + ' drew ' + cards(action.cardsGiven) + '.';
    case 'skipOffline': return who + (who === 'You' ? ' were' : ' was') + ' offline, so the turn was skipped.';
    case 'muno': return who + ' called MuNo!';
    case 'muNoPenalty': return who + ' caught ' + target + ' forgetting MuNo! ' + target + ' drew ' + cards(action.cardsGiven) + '.';
    default: return '';
  }
}

export function buildView({ mode, state, hand, myId, challenge }) {
  const playing = state.status === 'playing';
  const turnId = playing ? state.players[state.currentPlayerIndex]?.id : null;
  const challengeRunning = playing && muno.isChallengeActive(state);
  const playableIds = playing ? muno.getPlayableCardIds(state, hand, myId) : [];
  const drewCard = turnId === myId && Boolean(state.drawnCardId);
  return {
    mode,
    code: state.roomCode,
    phase: { waiting: 'lobby', playing: 'game', finished: 'finished' }[state.status],
    playerId: myId,
    hostId: state.players.find(p => p.isHost)?.id,
    players: state.players.map(p => ({
      id: p.id, name: p.name, count: p.cardCount, isConnected: p.isConnected !== false, calledMuno: p.hasCalledMuNo,
    })),
    hand,
    playableIds,
    topCard: state.discardPile.at(-1) || null,
    deckCount: state.drawPile.length,
    activeColor: state.activeColor,
    direction: state.direction,
    turnId,
    challengeRunning,
    challenge: challengeRunning ? challenge : null,
    canDraw: turnId === myId && !challengeRunning && !drewCard && playableIds.length === 0,
    canPass: drewCard && !challengeRunning,
    forgotMunoId: playing && state.muNoWindow && state.muNoWindow.playerId !== myId ? state.muNoWindow.playerId : null,
    winner: state.winner,
    message: describe(state, myId),
  };
}
