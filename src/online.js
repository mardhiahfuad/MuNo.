// Online games, using js/firebase.js, js/questions.js and js/multiplayer.js.
import { buildView } from './view.js';

const muno = globalThis;
const SAVED_ROOM = 'muno-online-room';

// False when the Firebase scripts could not be downloaded (no internet).
export const onlineAvailable = typeof muno.firebase !== 'undefined';

function need(result) {
  if (!result.success) throw new Error(result.error);
  return result.data;
}

// sessionStorage belongs to one tab, so two tabs can be two players.
const savedRoom = {
  get: () => { try { return sessionStorage.getItem(SAVED_ROOM); } catch { return null; } },
  set: code => { try { sessionStorage.setItem(SAVED_ROOM, code); } catch { /* optional */ } },
  clear: () => { try { sessionStorage.removeItem(SAVED_ROOM); } catch { /* optional */ } },
};

export const createOnline = async (name, handlers) => openRoom(need(await muno.createRoom(name)), handlers);
export const joinOnline = async (code, name, handlers) => openRoom(need(await muno.joinRoom(code, name)), handlers);

// After a refresh, go back to the same room. Returns null if that is not possible.
export async function resumeOnline(handlers) {
  const code = savedRoom.get();
  if (!code) return null;
  const joined = await muno.joinRoom(code, '');
  if (!joined.success) { savedRoom.clear(); return null; }
  return openRoom(joined.data, handlers);
}

// handlers = { onRoom(view), onResult(challengeResult), onClosed(message) }
async function openRoom({ roomCode, playerId }, handlers) {
  let state = null;
  let hand = [];
  let challenge = null;
  let closed = false;
  const stops = [];
  savedRoom.set(roomCode);

  const show = () => {
    if (state && !closed) handlers.onRoom(buildView({ mode: 'online', state, hand, myId: playerId, challenge }));
  };
  const close = () => {
    closed = true;
    stops.forEach(stop => stop());
    savedRoom.clear();
  };

  stops.push(need(await muno.subscribeToGameState(roomCode, next => {
    if (closed) return;
    if (!next || !next.players.some(p => p.id === playerId)) {
      close();
      handlers.onClosed(next ? 'You were removed because you were offline when the game started.' : 'This room was closed.');
      return;
    }
    state = next;
    show();
  })));
  stops.push(need(await muno.subscribeToPlayerHand(roomCode, cards => { hand = cards; show(); })));
  stops.push(need(await muno.subscribeToChallenges(roomCode,
    next => { challenge = { ...next, secondsLeft: () => muno.getSecondsLeft(next) }; show(); },
    result => { challenge = null; show(); if (!closed) handlers.onResult(result); })));

  return {
    start: async () => { need(await muno.startGame(roomCode)); },
    leave: async () => { close(); await muno.leaveRoom(roomCode, playerId); },
    action: async action => {
      switch (action.type) {
        case 'play': return need(await muno.playMyCard(action.cardId, action));
        case 'draw': return need(await muno.drawMyCard());
        case 'pass': return need(await muno.passMyTurn());
        case 'muno': return need(await muno.callMyMuNo());
        case 'catch': return need(await muno.catchForgottenMuNo(action.playerId));
        case 'answer': {
          const id = action.challengeId;
          const sent = need(await muno.submitChallengeAnswer(id, playerId, action.optionIndex));
          if (challenge?.id === id) { challenge = { ...challenge, canAnswer: false }; show(); }
          return sent;
        }
        default: throw new Error('Unknown action.');
      }
    },
  };
}
