// A small in-memory stand-in for Firebase, so online games can be tested
// without internet or sign-ins. It copies only what js/firebase.js uses.
// It checks the most important rules, not all of database.rules.json.

const clone = (value) => (value === undefined ? null : JSON.parse(JSON.stringify(value)));
const split = (path) => path.split("/").filter(Boolean);
const tick = () => new Promise((resolve) => setImmediate(resolve));

function read(data, path) {
  let node = data;
  for (const key of split(path)) node = node == null ? undefined : node[key];
  return node === undefined ? null : node;
}

// Like Firebase: fills in server values, and drops nulls and empty lists.
function prepare(value, old) {
  if (value === null || typeof value !== "object") return value === undefined ? null : value;
  if (value[".sv"] === "timestamp") return Date.now();
  if (value[".sv"]) return (old || 0) + value[".sv"].increment;
  const result = Array.isArray(value) ? [] : {};
  for (const key of Object.keys(value)) {
    const child = prepare(value[key], old && old[key]);
    if (child !== null) result[key] = child;
  }
  return Object.keys(result).length ? result : null;
}

function write(data, path, value) {
  const keys = split(path);
  const last = keys.pop();
  let node = data;
  for (const key of keys) {
    if (node[key] == null) node[key] = {};
    node = node[key];
  }
  const ready = prepare(value, node[last]);
  if (ready === null) delete node[last];
  else node[last] = ready;
}

function createServer() {
  const server = {
    data: {},
    listeners: new Set(),
    // Return true to act as if the connection dropped right after a save:
    // the save worked, but the browser sends it again.
    resend: () => false
  };

  function allowed(uid, changes, before, after) {
    return Object.keys(changes).every((path) => {
      const [, area, code, playerId, , cardId] = split(path);
      const room = read(before, "muno/rooms/" + code);
      if (area === "privateHands") {
        if (!room) return false;
        if (room.hostId === uid && !playerId) return true;
        if (!room.players[uid]) return false;
        return playerId === uid || (cardId && read(before, path) === null);
      }
      if (!room) return read(after, "muno/rooms/" + code + "/hostId") === uid;
      if (split(path).length === 3) return room.hostId === uid && read(after, path) === null;
      const member = room.players[uid] || (room.status === "waiting" && read(after, "muno/rooms/" + code + "/players/" + uid));
      if (!member) return false;
      const move = read(after, "muno/rooms/" + code + "/gameState/moveNumber");
      const touchesMove = path.endsWith("/gameState") || path.endsWith("/moveNumber");
      return !touchesMove || move === 0 || move === (room.gameState?.moveNumber ?? 0) + 1;
    });
  }

  function save(uid, changes) {
    const after = clone(server.data);
    for (const [path, value] of Object.entries(changes)) write(after, path, value);
    if (!allowed(uid, changes, server.data, after)) throw new Error("PERMISSION_DENIED: Permission denied");
    server.data = after;
    for (const listener of server.listeners) listener.check();
  }

  async function send(uid, changes) {
    await tick();
    save(uid, changes);
    if (server.resend()) save(uid, changes);
    await tick();
  }

  let nextId = 1;
  function client() {
    const uid = "player" + nextId++;
    const snapshot = (path, value) => ({ val: () => clone(value), exists: () => value !== null, key: split(path).pop() });

    function ref(path) {
      const canRead = () => {
        const [, area, , playerId] = split(path);
        return area !== "privateHands" || playerId === uid;
      };
      return {
        key: split(path).pop(),
        child: (name) => ref(path + "/" + name),
        push: () => ref(path + "/id" + nextId++),
        get: async () => {
          await tick();
          if (!canRead()) throw new Error("Permission denied");
          return snapshot(path, read(server.data, path));
        },
        set: (value) => send(uid, { [path]: value }),
        update: (changes) => send(uid, Object.fromEntries(
          Object.entries(changes).map(([name, value]) => [path + "/" + name, value])
        )),
        transaction: async (change) => {
          await tick();
          const attempt = () => {
            const next = change(clone(read(server.data, path)));
            if (next === undefined) return false;
            save(uid, { [path]: next });
            return true;
          };
          let committed = attempt();
          if (committed && server.resend()) committed = attempt();
          const value = read(server.data, path);
          await tick();
          return { committed: committed, snapshot: snapshot(path, value) };
        },
        onDisconnect: () => ({ set: async () => {}, cancel: async () => {} }),
        on: (event, callback) => {
          if (path.startsWith(".info")) {
            setImmediate(() => callback(snapshot(path, path === ".info/connected" ? true : 0)));
            return;
          }
          let last;
          const listener = {
            path: path,
            callback: callback,
            check: () => {
              const value = clone(read(server.data, path));
              const text = JSON.stringify(value);
              if (text === last) return;
              last = text;
              setImmediate(() => { if (server.listeners.has(listener)) callback(snapshot(path, value)); });
            }
          };
          server.listeners.add(listener);
          listener.check();
        },
        off: (event, callback) => {
          for (const listener of server.listeners) {
            if (listener.path === path && listener.callback === callback) server.listeners.delete(listener);
          }
        }
      };
    }

    const user = { uid: uid };
    const auth = {
      currentUser: user,
      setPersistence: async () => {},
      onAuthStateChanged: (callback) => { setImmediate(() => callback(user)); return () => {}; },
      signInAnonymously: async () => ({ user: user })
    };
    const database = () => ({ ref: (path = "") => ref(path) });
    database.ServerValue = { TIMESTAMP: { ".sv": "timestamp" }, increment: (n) => ({ ".sv": { increment: n } }) };
    const authApi = () => auth;
    authApi.Auth = { Persistence: { SESSION: "session" } };
    return { initializeApp: () => ({ auth: () => auth, database: database }), auth: authApi, database: database };
  }

  server.client = client;
  return server;
}

module.exports = { createServer };
