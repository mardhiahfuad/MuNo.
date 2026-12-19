import { applyAction, botAction, createRoom, startGame, toPublicState } from './game.js';

const base = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');
export const onlineAvailable = Boolean(base);
const STORE = 'muno-demo-room-v1';

export function saveDemo(room) {
  try { localStorage.setItem(STORE, JSON.stringify(room)); } catch { /* storage is optional */ }
  return room;
}
export function loadDemo(code) {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE) || 'null');
    if (saved && saved.code === code.toUpperCase()) return saved;
  } catch { /* ignore bad or unavailable browser storage */ }
  throw new Error('No saved demo has that code in this browser. Create a new room.');
}
export const demoApi = {
  create: name => saveDemo(createRoom(name)),
  join: code => loadDemo(code),
  start: room => saveDemo(startGame(room)),
  action: (room, action) => saveDemo(applyAction(room, action)),
  bot: room => saveDemo(applyAction(room, botAction(room))),
  view: toPublicState,
};

// Member 3: host this REST contract (see BACKEND_HANDOFF.md).
// Only an opaque player/session token belongs here. Nebius keys stay on the server.
async function request(path, { method = 'GET', body, token } = {}) {
  if (!onlineAvailable) throw new Error('Online play is not configured.');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(base + path, {
      method,
      headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: 'Bearer ' + token } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'Backend request failed (' + response.status + ').');
    if (!data.room || typeof data.room !== 'object') throw new Error('Backend response is missing its room object.');
    return data;
  } catch (err) {
    if (err.name === 'AbortError') throw new Error('Backend request timed out. Please try again.');
    if (err instanceof TypeError) throw new Error('Cannot reach the backend. Check its URL, connectivity and CORS.');
    throw err;
  } finally { clearTimeout(timeout); }
}
const path = code => '/rooms/' + encodeURIComponent(code);
export const liveApi = {
  create: name => request('/rooms', { method: 'POST', body: { name } }),
  join: (code, name) => request(path(code) + '/join', { method: 'POST', body: { name } }),
  state: (code, token) => request(path(code), { token }),
  start: (code, token) => request(path(code) + '/start', { method: 'POST', token }),
  action: (code, token, action) => request(path(code) + '/actions', { method: 'POST', token, body: action }),
};
