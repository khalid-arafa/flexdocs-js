import test from "node:test";
import assert from "node:assert/strict";

import AuthService from "../src/authService.js";
import { FlexDocsValidationError } from "../src/errors.js";

const creds = {
  baseUrl: "https://api.example.com",
  projectCode: "project_123",
  projectToken: "token_123",
};

test("loginWithEmail sends expected payload and returns response", async () => {
  const calls = [];
  const api = {
    async post(payload) {
      calls.push(payload);
      return { ok: true, status: 200, data: { userId: "u1" } };
    },
  };

  const auth = new AuthService({ creds, api });
  const result = await auth.loginWithEmail({
    email: "user@example.com",
    password: "secret123",
  });

  assert.equal(result.ok, true);
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0], {
    url: "https://api.example.com/projects/project_123/auth/login-with-email",
    data: { email: "user@example.com", password: "secret123" },
  });
});

test("registerWithEmail validates input before calling API", async () => {
  let called = false;
  const api = {
    async post() {
      called = true;
      return { ok: true, status: 200, data: {} };
    },
  };

  const auth = new AuthService({ creds, api });

  await assert.rejects(
    auth.registerWithEmail({
      name: "User",
      email: "bad-email",
      password: "secret123",
    }),
    // Since typed errors landed, the operation prefix is gone: the class
    // carries the context that the "Registration failed: " string used to,
    // and dropping it is what stops a server-message-less failure coming out
    // as "Registration failed: Registration failed: 400".
    (error) => {
      assert.ok(error instanceof FlexDocsValidationError);
      assert.equal(error.message, "Invalid email format");
      return true;
    }
  );

  assert.equal(called, false);
});

test("registerWithEmail sends avatar but drops client-supplied roles", async () => {
  const calls = [];
  const api = {
    async post(payload) {
      calls.push(payload);
      return { ok: true, status: 200, data: { uid: "u1" } };
    },
  };

  const auth = new AuthService({ creds, api });
  await auth.registerWithEmail({
    email: "user@example.com",
    password: "secret123",
    name: "User",
    avatar: "https://example.com/avatar.jpg",
    roles: ["editor"],
  });

  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].data, {
    email: "user@example.com",
    password: "secret123",
    name: "User",
    avatar: "https://example.com/avatar.jpg",
  });
});

test("registerWithEmail works without optional fields", async () => {
  const calls = [];
  const api = {
    async post(payload) {
      calls.push(payload);
      return { ok: true, status: 200, data: { uid: "u1" } };
    },
  };

  const auth = new AuthService({ creds, api });
  await auth.registerWithEmail({
    email: "user@example.com",
    password: "secret123",
  });

  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].data, {
    email: "user@example.com",
    password: "secret123",
  });
});

test("loginWithToken sends token payload", async () => {
  const calls = [];
  const api = {
    async post(payload) {
      calls.push(payload);
      return { ok: true, status: 200, data: { uid: "u1", token: "new-jwt" } };
    },
  };

  const auth = new AuthService({ creds, api });
  const result = await auth.loginWithToken({ token: "existing-jwt" });

  assert.equal(result.ok, true);
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0], {
    url: "https://api.example.com/projects/project_123/auth/login-with-token",
    data: { token: "existing-jwt" },
  });
});

test("loginWithToken rejects empty token", async () => {
  const api = { async post() { return { ok: true, status: 200, data: {} }; } };
  const auth = new AuthService({ creds, api });

  await assert.rejects(
    auth.loginWithToken({ token: "" }),
    (error) => {
      assert.ok(error instanceof FlexDocsValidationError);
      assert.equal(error.message, "Token is required");
      return true;
    }
  );
});

test("anonymousLogin sends optional params", async () => {
  const calls = [];
  const api = {
    async post(payload) {
      calls.push(payload);
      return { ok: true, status: 200, data: { uid: "u1", token: "jwt" } };
    },
  };

  const auth = new AuthService({ creds, api });
  const result = await auth.anonymousLogin({ name: "Guest" });

  assert.equal(result.ok, true);
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0], {
    url: "https://api.example.com/projects/project_123/auth/anonymous-login",
    data: { name: "Guest" },
  });
});

test("anonymousLogin works with no params", async () => {
  const calls = [];
  const api = {
    async post(payload) {
      calls.push(payload);
      return { ok: true, status: 200, data: { uid: "u1" } };
    },
  };

  const auth = new AuthService({ creds, api });
  await auth.anonymousLogin();

  assert.deepEqual(calls[0].data, {});
});

test("getCurrentUser returns null on non-ok response", async () => {
  const api = {
    async get() {
      return { ok: false, status: 401, data: { message: "Unauthorized" } };
    },
  };

  const auth = new AuthService({ creds, api });
  const user = await auth.getCurrentUser();

  assert.equal(user, null);
});
