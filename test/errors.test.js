/**
 * N5 — typed errors, session lifetime, and the retry path that never ran.
 *
 * Before this, every failure was a bare Error carrying only a string, and
 * because each method caught its own thrown error and prefixed it a second
 * time on the way out, that string was routinely doubled:
 * "Login failed: Login failed: 401". Callers had nothing to branch on.
 */

import test from "node:test";
import assert from "node:assert/strict";

import AuthService from "../src/authService.js";
import ApiClient from "../src/apiClient.js";
import {
  errorFromResult,
  FlexDocsError,
  FlexDocsAuthError,
  FlexDocsPermissionError,
  FlexDocsNotFoundError,
  FlexDocsValidationError,
  FlexDocsRateLimitError,
  FlexDocsServerError,
  FlexDocsNetworkError,
} from "../src/errors.js";

const creds = {
  baseUrl: "https://api.example.com",
  projectCode: "project_123",
  projectToken: "token_123",
};

function failing(status, body = {}) {
  return {
    async post() {
      return { ok: false, status, data: body };
    },
    async get() {
      return { ok: false, status, data: body };
    },
  };
}

// ─── errorFromResult picks the subtype ────────────────────────────────────

test("errorFromResult maps each status to its subtype", () => {
  const cases = [
    [401, FlexDocsAuthError],
    [403, FlexDocsPermissionError],
    [404, FlexDocsNotFoundError],
    [400, FlexDocsValidationError],
    [422, FlexDocsValidationError],
    [429, FlexDocsRateLimitError],
    [500, FlexDocsServerError],
    [503, FlexDocsServerError],
  ];
  for (const [status, Type] of cases) {
    const error = errorFromResult({ status, data: {} }, "x");
    assert.ok(error instanceof Type, `${status} should be ${Type.name}`);
    assert.equal(error.status, status);
  }
});

// The distinction message-matching could never make reliably, and the only
// case where retrying a non-idempotent call is safe.
test("errorFromResult treats status 0 as a network failure", () => {
  const error = errorFromResult({ status: 0, error: "ECONNREFUSED" }, "x");
  assert.ok(error instanceof FlexDocsNetworkError);
  assert.equal(error.message, "ECONNREFUSED");
});

test("errorFromResult carries the server's stable code", () => {
  const error = errorFromResult(
    { status: 404, data: { message: "Document not found", code: "NOT_FOUND" } },
    "x",
  );
  assert.equal(error.code, "NOT_FOUND");
  assert.equal(error.message, "Document not found");
});

test("errorFromResult tolerates an API build that sends no code", () => {
  const error = errorFromResult({ status: 500, data: { message: "boom" } }, "x");
  assert.equal(error.code, null);
  assert.equal(error.message, "boom");
});

test("errorFromResult falls back to the supplied message", () => {
  assert.equal(errorFromResult({ status: 418, data: {} }, "Teapot").message, "Teapot");
});

test("every subtype is catchable as FlexDocsError, and as Error", () => {
  for (const status of [0, 400, 401, 403, 404, 429, 500]) {
    const error = errorFromResult({ status }, "x");
    assert.ok(error instanceof FlexDocsError);
    assert.ok(error instanceof Error);
  }
});

test("subtypes report their own name, not the base name", () => {
  assert.equal(errorFromResult({ status: 401 }, "x").name, "FlexDocsAuthError");
});

// ─── AuthService throws typed, and stops doubling messages ────────────────

test("loginWithEmail throws a typed auth error on 401", async () => {
  const auth = new AuthService({ creds, api: failing(401, { message: "Invalid email or password" }) });
  await assert.rejects(
    () => auth.loginWithEmail({ email: "a@b.com", password: "secret123" }),
    (error) => {
      assert.ok(error instanceof FlexDocsAuthError);
      assert.equal(error.status, 401);
      return true;
    },
  );
});

// The exact regression: the old code caught the error it had just thrown and
// prefixed it again on the way out.
test("a failed login is not double-prefixed", async () => {
  const auth = new AuthService({ creds, api: failing(401, { message: "Invalid email or password" }) });
  await assert.rejects(
    () => auth.loginWithEmail({ email: "a@b.com", password: "secret123" }),
    (error) => {
      assert.equal(error.message, "Invalid email or password");
      assert.doesNotMatch(error.message, /Login failed: Login failed/);
      return true;
    },
  );
});

test("client-side validation throws a validation error without calling the API", async () => {
  let called = false;
  const api = { async post() { called = true; return { ok: true, status: 200, data: {} }; } };
  const auth = new AuthService({ creds, api });

  await assert.rejects(
    () => auth.loginWithEmail({ email: "not-an-email", password: "secret123" }),
    (error) => {
      assert.ok(error instanceof FlexDocsValidationError);
      return true;
    },
  );
  assert.equal(called, false);
});

test("a non-FlexDocs failure is still wrapped, with its cause preserved", async () => {
  const boom = new Error("socket hang up");
  const auth = new AuthService({ creds, api: { async post() { throw boom; } } });

  await assert.rejects(
    () => auth.loginWithEmail({ email: "a@b.com", password: "secret123" }),
    (error) => {
      assert.ok(error instanceof FlexDocsError);
      assert.match(error.message, /^Login failed: socket hang up$/);
      assert.equal(error.cause, boom);
      return true;
    },
  );
});

test("a 403 from a rules denial is distinguishable from a 401", async () => {
  const auth = new AuthService({ creds, api: failing(403, { message: "Access denied", code: "FORBIDDEN" }) });
  await assert.rejects(
    () => auth.changePassword({ oldPassword: "oldpass1", newPassword: "newpass1" }),
    (error) => {
      assert.ok(error instanceof FlexDocsPermissionError);
      assert.ok(!(error instanceof FlexDocsAuthError));
      assert.equal(error.code, "FORBIDDEN");
      return true;
    },
  );
});

// ─── refreshToken / revokeTokens ──────────────────────────────────────────

test("refreshToken posts to the project-scoped route and returns the new token", async () => {
  const calls = [];
  const api = {
    async post(payload) {
      calls.push(payload);
      return { ok: true, status: 200, data: { token: "fresh-jwt" } };
    },
  };
  const auth = new AuthService({ creds, api });

  assert.equal(await auth.refreshToken(), "fresh-jwt");
  assert.equal(
    calls[0].url,
    "https://api.example.com/projects/project_123/auth/refresh-token",
  );
});

// An expired or revoked session is an ordinary outcome, not an exception —
// it's the app's cue to show a login screen.
test("refreshToken returns null rather than throwing when the token is dead", async () => {
  const auth = new AuthService({ creds, api: failing(401, { message: "Invalid or expired token" }) });
  assert.equal(await auth.refreshToken(), null);
});

test("refreshToken returns null when the body carries no token", async () => {
  const api = { async post() { return { ok: true, status: 200, data: { ok: true } }; } };
  assert.equal(await new AuthService({ creds, api }).refreshToken(), null);
});

test("revokeTokens posts to the project-scoped route", async () => {
  const calls = [];
  const api = {
    async post(payload) {
      calls.push(payload);
      return { ok: true, status: 200, data: { success: true } };
    },
  };
  const auth = new AuthService({ creds, api });

  const result = await auth.revokeTokens();
  assert.equal(result.ok, true);
  assert.equal(
    calls[0].url,
    "https://api.example.com/projects/project_123/auth/revoke-tokens",
  );
});

test("revokeTokens throws typed on failure", async () => {
  const auth = new AuthService({ creds, api: failing(401, { message: "No token was provided" }) });
  await assert.rejects(() => auth.revokeTokens(), (error) => error instanceof FlexDocsAuthError);
});

// logout() called POST /auth/logout — a route the server has never had, so it
// could only ever 404. It now delegates to the one real primitive.
test("logout delegates to revoke-tokens instead of the route that never existed", async () => {
  const calls = [];
  const api = {
    async post(payload) {
      calls.push(payload.url);
      return { ok: true, status: 200, data: { success: true } };
    },
  };
  await new AuthService({ creds, api }).logout();

  assert.equal(calls.length, 1);
  assert.match(calls[0], /\/revoke-tokens$/);
  assert.doesNotMatch(calls[0], /\/logout$/);
});

// ─── ApiClient retry semantics ────────────────────────────────────────────

test("a 5xx GET is retried, since replaying a read is harmless", async () => {
  const client = new ApiClient(creds, { retryAttempts: 2, retryDelay: 0 });
  let attempts = 0;
  client.api = {
    async get() {
      attempts++;
      return attempts < 3 ? { status: 503, data: {} } : { status: 200, data: { ok: 1 } };
    },
  };

  const result = await client.handleRequest("get", "/x", null);
  assert.equal(attempts, 3);
  assert.equal(result.ok, true);
});

// The reason the retry is method-scoped: FlexDocs `add` is not idempotent, so
// replaying a write that already inserted would duplicate the user's data.
test("a 5xx POST is NOT retried", async () => {
  const client = new ApiClient(creds, { retryAttempts: 3, retryDelay: 0 });
  let attempts = 0;
  client.api = {
    async post() {
      attempts++;
      return { status: 500, data: { message: "boom" } };
    },
  };

  const result = await client.handleRequest("post", "/x", {});
  assert.equal(attempts, 1);
  assert.equal(result.status, 500);
});

test("a network failure reports status 0, not 500", async () => {
  const client = new ApiClient(creds, { retryAttempts: 0, retryDelay: 0 });
  client.api = {
    async get() {
      const error = new Error("connect ECONNREFUSED");
      error.code = "ECONNREFUSED";
      throw error;
    },
  };

  const result = await client.handleRequest("get", "/x", null);
  assert.equal(result.status, 0);
  // Which is what lets a caller tell "never reached the server" from "the
  // server failed" — the two need opposite retry decisions.
  assert.ok(errorFromResult(result, "x") instanceof FlexDocsNetworkError);
});

test("a network failure is retried for a write, because it provably never arrived", async () => {
  const client = new ApiClient(creds, { retryAttempts: 2, retryDelay: 0 });
  let attempts = 0;
  client.api = {
    async post() {
      attempts++;
      if (attempts < 3) {
        const error = new Error("socket hang up");
        throw error;
      }
      return { status: 200, data: { ok: 1 } };
    },
  };

  const result = await client.handleRequest("post", "/x", {});
  assert.equal(attempts, 3);
  assert.equal(result.ok, true);
});
