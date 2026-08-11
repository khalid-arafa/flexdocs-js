import ApiClient from "./apiClient.js";
import {
  errorFromResult,
  rethrowAsFlexDocsError,
  FlexDocsValidationError,
} from "./errors.js";

export default class AuthService {
  #creds;

  constructor({ creds, api }) {
    this.#creds = creds;
    /** @type {ApiClient} */
    this.api = api;
  }

  /**
   * Get base auth URL
   * @returns {string}
   */
  getUrl() {
    return `${this.#creds.baseUrl}/projects/${this.#creds.projectCode}/auth`;
  }

  /**
   * Validate email format
   * @param {string} email
   * @private
   */
  #validateEmail(email) {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!email || !emailRegex.test(email)) {
      throw new FlexDocsValidationError("Invalid email format");
    }
  }

  /**
   * Validate password
   * @param {string} password
   * @private
   */
  #validatePassword(password) {
    if (!password || typeof password !== "string" || password.length < 6) {
      throw new FlexDocsValidationError("Password must be at least 6 characters");
    }
  }

  /**
   * Login with email and password
   * @param {Object} params
   * @param {string} params.email - User email
   * @param {string} params.password - User password
   * @returns {Promise<Object>}
   */
  async loginWithEmail({ email, password }) {
    try {
      this.#validateEmail(email);
      this.#validatePassword(password);

      const result = await this.api.post({
        url: `${this.getUrl()}/login-with-email`,
        data: { email, password },
      });

      if (!result.ok) throw errorFromResult(result, "Login failed");

      return result;
    } catch (error) {
      rethrowAsFlexDocsError(error, "Login failed");
    }
  }

  /**
   * Register with email and password
   * @param {Object} params
   * @param {string} params.email - User email
   * @param {string} params.password - User password
   * @param {string} [params.name] - User name (optional, max 100 chars)
   * @param {string} [params.avatar] - Avatar URL (optional, max 500 chars)
   * @returns {Promise<Object>}
   *
   * Note: roles are not settable here. Self-registration is anonymous, and the
   * server ignores a client-supplied `roles` field. Assign roles from an
   * admin-authenticated context instead.
   */
  async registerWithEmail({ email, password, name, avatar }) {
    try {
      this.#validateEmail(email);
      this.#validatePassword(password);

      const data = { email, password };
      if (name != null) data.name = String(name).trim();
      if (avatar != null) data.avatar = avatar;

      const result = await this.api.post({
        url: `${this.getUrl()}/register-with-email`,
        data,
      });

      if (!result.ok) throw errorFromResult(result, "Registration failed");

      return result;
    } catch (error) {
      rethrowAsFlexDocsError(error, "Registration failed");
    }
  }

  /**
   * Login with an existing JWT token
   * @param {Object} params
   * @param {string} params.token - Existing JWT token
   * @returns {Promise<Object>}
   */
  async loginWithToken({ token }) {
    try {
      if (!token || typeof token !== "string") {
        throw new FlexDocsValidationError("Token is required");
      }

      const result = await this.api.post({
        url: `${this.getUrl()}/login-with-token`,
        data: { token },
      });

      if (!result.ok) throw errorFromResult(result, "Token login failed");

      return result;
    } catch (error) {
      rethrowAsFlexDocsError(error, "Token login failed");
    }
  }

  /**
   * Login anonymously (no email/password required)
   * @param {Object} [params] - Optional params
   * @param {string} [params.name] - Guest display name
   * @param {string} [params.avatar] - Avatar URL
   * @returns {Promise<Object>}
   */
  async anonymousLogin(params = {}) {
    try {
      const data = {};
      if (params.name != null) data.name = params.name;
      if (params.avatar != null) data.avatar = params.avatar;

      const result = await this.api.post({
        url: `${this.getUrl()}/anonymous-login`,
        data,
      });

      if (!result.ok) throw errorFromResult(result, "Anonymous login failed");

      return result;
    } catch (error) {
      rethrowAsFlexDocsError(error, "Anonymous login failed");
    }
  }

  /**
   * Change password
   * @param {Object} params
   * @param {string} params.oldPassword - Current password
   * @param {string} params.newPassword - New password
   * @returns {Promise<Object>}
   */
  async changePassword({ oldPassword, newPassword }) {
    try {
      this.#validatePassword(oldPassword);
      this.#validatePassword(newPassword);

      if (oldPassword === newPassword) {
        throw new FlexDocsValidationError(
          "New password must be different from old password",
        );
      }

      const result = await this.api.post({
        url: `${this.getUrl()}/change-password`,
        data: { oldPassword, newPassword },
      });

      if (!result.ok) throw errorFromResult(result, "Password change failed");

      return result;
    } catch (error) {
      rethrowAsFlexDocsError(error, "Password change failed");
    }
  }

  /**
   * Send reset password email
   * @param {Object} params
   * @param {string} params.email - User email
   * @returns {Promise<Object>}
   */
  async sendResetPasswordEmail({ email }) {
    try {
      this.#validateEmail(email);

      const result = await this.api.post({
        url: `${this.getUrl()}/send-reset-password-email`,
        data: { email },
      });

      if (!result.ok) throw errorFromResult(result, "Send reset password email failed");

      return result;
    } catch (error) {
      rethrowAsFlexDocsError(error, "Send reset password email failed");
    }
  }

  /**
   * Send email verification
   * @returns {Promise<Object>}
   */
  async sendEmailVerification() {
    try {
      const result = await this.api.get({
        url: `${this.getUrl()}/send-email-verification`,
      });

      if (!result.ok) throw errorFromResult(result, "Send email verification failed");

      return result;
    } catch (error) {
      rethrowAsFlexDocsError(error, "Send email verification failed");
    }
  }

  /**
   * Get current user
   * @returns {Promise<Object|null>}
   */
  async getCurrentUser() {
    try {
      const result = await this.api.get({
        url: `${this.getUrl()}/current-user`,
      });

      if (!result.ok) {
        return null;
      }

      return result.data;
    } catch (error) {
      rethrowAsFlexDocsError(error, "Get current user failed");
    }
  }

  /**
   * Exchange the current token for a fresh one with a full expiry window.
   *
   * Returns the new token, or `null` if the current one is no longer valid —
   * expired, or revoked by a {@link revokeTokens} call from another device. A
   * null return is the signal to send the user back to a login screen; it is
   * deliberately not an exception, because an expired session is an ordinary
   * outcome rather than a failure.
   *
   * The server re-verifies the presented token in full (signature, project
   * binding, and the revocation counter) before issuing a replacement, so this
   * can never launder a token that has already been invalidated.
   *
   * Call it from your `getToken` callback, or when a request comes back 401.
   * The SDK stores no tokens and so has nothing to refresh on your behalf —
   * there is no background timer by design.
   *
   * @returns {Promise<string|null>} the fresh token, or null to re-authenticate
   */
  async refreshToken() {
    try {
      const result = await this.api.post({
        url: `${this.getUrl()}/refresh-token`,
        data: {},
      });

      if (!result.ok) return null;
      const token = result.data?.token;
      return typeof token === "string" ? token : null;
    } catch (error) {
      rethrowAsFlexDocsError(error, "Token refresh failed");
    }
  }

  /**
   * Invalidate every token ever issued to the signed-in account.
   *
   * This is "log out everywhere", and it deliberately includes the token used
   * to make the call — there is no carve-out for the current session. Discard
   * whatever token your app holds immediately afterwards; every subsequent
   * request with it will be rejected.
   *
   * Backed by a counter on the account rather than a session store, so it is
   * all-or-nothing: individual sessions cannot be revoked separately.
   *
   * @returns {Promise<Object>}
   */
  async revokeTokens() {
    try {
      const result = await this.api.post({
        url: `${this.getUrl()}/revoke-tokens`,
        data: {},
      });

      if (!result.ok) throw errorFromResult(result, "Revoke tokens failed");

      return result;
    } catch (error) {
      rethrowAsFlexDocsError(error, "Revoke tokens failed");
    }
  }

  /**
   * @deprecated Use {@link revokeTokens}, and note the difference in scope.
   *
   * This called `POST /auth/logout`, a route the server has never had, so it
   * could only ever fail with a 404 wrapped in "Logout failed". It now
   * delegates to {@link revokeTokens}, which is the only session-ending
   * primitive the backend offers — but that ends **every** session for the
   * account, not just this one. If you only meant to end the local session,
   * discard the token your app holds and do not call this.
   *
   * @returns {Promise<Object>}
   */
  async logout() {
    return this.revokeTokens();
  }
}
