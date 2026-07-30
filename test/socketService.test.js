import test from "node:test";
import assert from "node:assert/strict";

import SocketService from "../src/socketService.js";

const creds = {
  baseUrl: "https://api.example.com",
  projectCode: "project_123",
  projectToken: "token_123",
};

function createFakeSocket() {
  const handlers = new Map();

  return {
    connected: false,
    emitted: [],
    on(event, cb) {
      if (!handlers.has(event)) {
        handlers.set(event, new Set());
      }
      handlers.get(event).add(cb);
    },
    once(event, cb) {
      const wrapped = (...args) => {
        this.off(event, wrapped);
        cb(...args);
      };
      // socket.io's emitter lets off() match a once() listener by the original
      // callback, so the fake has to carry it the same way.
      wrapped.fn = cb;
      this.on(event, wrapped);
    },
    off(event, cb) {
      const set = handlers.get(event);
      if (!set) return;
      Array.from(set).forEach((handler) => {
        if (handler === cb || handler.fn === cb) set.delete(handler);
      });
    },
    emit(event, payload) {
      this.emitted.push({ event, payload });
    },
    close() {
      this.connected = false;
      this.fire("disconnect", "io client disconnect");
    },
    // Test-side trigger for events the real socket would receive
    fire(event, ...args) {
      const set = handlers.get(event);
      if (set) Array.from(set).forEach((cb) => cb(...args));
    },
    handlerCount(event) {
      const set = handlers.get(event);
      return set ? set.size : 0;
    },
  };
}

function createService(options = {}) {
  const socket = createFakeSocket();
  const ioCalls = [];
  const service = new SocketService(creds, {
    io: (url, opts) => {
      ioCalls.push({ url, opts });
      return socket;
    },
    ...options,
  });

  const connect = () => {
    socket.connected = true;
    socket.fire("connect");
  };
  const drop = () => {
    socket.connected = false;
    socket.fire("disconnect", "transport close");
  };

  return { socket, service, ioCalls, connect, drop };
}

const emitsOf = (socket, event) =>
  socket.emitted.filter((e) => e.event === event);

test("watch subscribes once and is not duplicated by the first connect", () => {
  const { socket, service, connect } = createService();

  service.watchCol("users", () => {});
  service.watchDoc("users/user_1", () => {});
  connect();

  assert.equal(emitsOf(socket, "watch-col-updates").length, 1);
  assert.equal(emitsOf(socket, "watch-doc").length, 1);
});

test("subscriptions are replayed on reconnect", () => {
  const { socket, service, connect, drop } = createService();

  service.watchCol("users", () => {});
  service.watchDoc("users/user_1", () => {});
  connect();

  socket.emitted.length = 0;
  drop();
  connect();

  assert.deepEqual(emitsOf(socket, "watch-col-updates"), [
    { event: "watch-col-updates", payload: { col: "users" } },
  ]);
  assert.deepEqual(emitsOf(socket, "watch-doc"), [
    { event: "watch-doc", payload: { path: "users/user_1" } },
  ]);
});

test("every reconnect replays, not just the first one", () => {
  const { socket, service, connect, drop } = createService();

  service.watchCol("users", () => {});
  connect();
  drop();
  connect();
  drop();
  connect();

  assert.equal(emitsOf(socket, "watch-col-updates").length, 3);
});

test("unsubscribed watches are not replayed", () => {
  const { socket, service, connect, drop } = createService();

  const unwatchCol = service.watchCol("users", () => {});
  service.watchDoc("users/user_1", () => {});
  connect();
  unwatchCol();

  socket.emitted.length = 0;
  drop();
  connect();

  assert.equal(emitsOf(socket, "watch-col-updates").length, 0);
  assert.equal(emitsOf(socket, "watch-doc").length, 1);
});

test("a watch with several callbacks replays a single subscribe", () => {
  const { socket, service, connect, drop } = createService();

  const first = service.watchCol("users", () => {});
  service.watchCol("users", () => {});
  connect();
  first();

  socket.emitted.length = 0;
  drop();
  connect();

  assert.equal(emitsOf(socket, "unwatch-col-updates").length, 0);
  assert.equal(emitsOf(socket, "watch-col-updates").length, 1);
});

test("closed service replays nothing", () => {
  const { socket, service, connect } = createService();

  service.watchCol("users", () => {});
  connect();
  service.close();

  socket.emitted.length = 0;
  socket.fire("connect");

  assert.equal(emitsOf(socket, "watch-col-updates").length, 0);
});

test("user token is re-applied before the replayed subscriptions", () => {
  const { socket, service, connect, drop } = createService();

  service.watchCol("users", () => {});
  connect();
  service.setUserToken("jwt_123");

  socket.emitted.length = 0;
  drop();
  connect();

  assert.deepEqual(socket.emitted, [
    { event: "set-user-token", payload: "jwt_123" },
    { event: "watch-col-updates", payload: { col: "users" } },
  ]);
});

test("user token is not replayed when setUserToken was never called", () => {
  const { socket, service, connect, drop } = createService();

  service.watchCol("users", () => {});
  connect();

  socket.emitted.length = 0;
  drop();
  connect();

  assert.equal(emitsOf(socket, "set-user-token").length, 0);
});

test("cleared user token stays cleared across a reconnect", () => {
  const { socket, service, connect, drop } = createService();

  service.setUserToken("jwt_123");
  connect();
  service.setUserToken(null);

  socket.emitted.length = 0;
  drop();
  connect();

  assert.deepEqual(emitsOf(socket, "set-user-token"), [
    { event: "set-user-token", payload: null },
  ]);
});

test("waitForConnection removes its connect listener on timeout", async () => {
  const { socket, service } = createService();

  const before = socket.handlerCount("connect");
  await assert.rejects(service.waitForConnection(5), /Connection timeout/);
  await assert.rejects(service.waitForConnection(5), /Connection timeout/);

  assert.equal(socket.handlerCount("connect"), before);
});

test("waitForConnection resolves on connect and removes its listener", async () => {
  const { socket, service, connect } = createService();

  const before = socket.handlerCount("connect");
  const pending = service.waitForConnection(1000);
  connect();

  assert.equal(await pending, true);
  assert.equal(socket.handlerCount("connect"), before);
});

test("connection state is observable", () => {
  const states = [];
  const { service, connect, drop } = createService({
    onStateChange: (state) => states.push(state),
  });

  assert.equal(service.getConnectionState(), "connecting");
  connect();
  assert.equal(service.getConnectionState(), "connected");
  drop();
  assert.equal(service.getConnectionState(), "reconnecting");
  connect();
  service.close();

  assert.equal(service.getConnectionState(), "closed");
  assert.deepEqual(states, [
    "connected",
    "reconnecting",
    "connected",
    "closed",
  ]);
});

test("reconnection retries indefinitely with a capped delay by default", () => {
  const { ioCalls } = createService();

  assert.equal(ioCalls.length, 1);
  assert.equal(ioCalls[0].opts.reconnectionAttempts, Infinity);
  assert.equal(ioCalls[0].opts.reconnectionDelay, 1000);
  assert.equal(ioCalls[0].opts.reconnectionDelayMax, 10000);
});

test("reconnection options can be overridden", () => {
  const { ioCalls } = createService({
    reconnectionAttempts: 3,
    reconnectionDelayMax: 2000,
  });

  assert.equal(ioCalls[0].opts.reconnectionAttempts, 3);
  assert.equal(ioCalls[0].opts.reconnectionDelayMax, 2000);
});


// --- regressions found in adversarial review -------------------------------

test("waitForConnection timeout survives the socket being closed underneath it", async () => {
  const { service } = createService();

  const pending = service.waitForConnection(10);
  // close()/dispose() nulls the socket while the timer is still armed. The
  // timer fires inside a callback nothing can catch, so an unguarded access
  // there takes the whole process down.
  service.socket = null;

  await assert.rejects(pending, /Connection timeout/);
});

test("documents sharing an id across collections both survive a reconnect", () => {
  const { socket, service, connect, drop } = createService();

  service.watchDoc("users/1", () => {});
  service.watchDoc("posts/1", () => {});
  connect();

  // Only the emits produced by the reconnect count — the initial subscribes
  // always emit both paths regardless of how the replay registry is keyed.
  const beforeReconnect = socket.emitted.length;
  drop();
  connect();

  const replayed = socket.emitted
    .slice(beforeReconnect)
    .filter((e) => e.event === "watch-doc")
    .map((e) => e.payload.path)
    .sort();
  assert.deepStrictEqual(replayed, ["posts/1", "users/1"]);
});

test("unwatching one of two same-id documents keeps the other subscribed", () => {
  const { socket, service, connect, drop } = createService();

  const stopUsers = service.watchDoc("users/1", () => {});
  service.watchDoc("posts/1", () => {});
  connect();
  stopUsers();

  const beforeReconnect = socket.emitted.length;
  drop();
  connect();

  const replayed = socket.emitted
    .slice(beforeReconnect)
    .filter((e) => e.event === "watch-doc")
    .map((e) => e.payload.path);
  assert.deepStrictEqual(replayed, ["posts/1"]);
});
