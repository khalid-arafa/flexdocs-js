/**
 * Typed errors for the FlexDocs JS SDK.
 *
 * Every failure used to surface as a bare `Error` carrying only a string, and
 * because each method wrapped its own thrown error a second time on the way
 * out, that string was routinely doubled — `"Login failed: Login failed: 401"`.
 * A caller wanting to tell "wrong password" from "server unreachable" had
 * nothing to work with but that text.
 *
 * These still extend `Error` and are still thrown from the same places, so
 * existing `try/catch` code keeps working untouched. What's new is that the
 * thrown object now carries `status` and the server's stable `code`, and has a
 * class you can branch on:
 *
 * ```js
 * try {
 *   await auth.loginWithEmail({ email, password });
 * } catch (err) {
 *   if (err instanceof FlexDocsAuthError) return res.status(401).json(...);
 *   if (err instanceof FlexDocsNetworkError) return retryLater();
 *   throw err;
 * }
 * ```
 */

export class FlexDocsError extends Error {
  /**
   * @param {string} message
   * @param {{ code?: string|null, status?: number|null, cause?: unknown }} [meta]
   */
  constructor(message, { code = null, status = null, cause } = {}) {
    super(message);
    this.name = new.target.name;
    /** Stable machine-readable identifier from the server, e.g. `NOT_FOUND`. */
    this.code = code;
    /** HTTP status, or 0 when the request never reached the server. */
    this.status = status;
    if (cause !== undefined) this.cause = cause;
    // Without this, `instanceof` still works but stack traces name Error.
    if (Error.captureStackTrace) Error.captureStackTrace(this, new.target);
  }
}

/** Not authenticated — no token, or one expired, malformed, or revoked. */
export class FlexDocsAuthError extends FlexDocsError {}

/** Authenticated, but not allowed. Usually a dbRules/storageRules denial. */
export class FlexDocsPermissionError extends FlexDocsError {}

/** The document, collection, or project does not exist. */
export class FlexDocsNotFoundError extends FlexDocsError {}

/** Malformed or failed validation, client-side or server-side. */
export class FlexDocsValidationError extends FlexDocsError {}

/** Too many requests. Back off before retrying. */
export class FlexDocsRateLimitError extends FlexDocsError {}

/** The server failed to handle a well-formed request. Retryable. */
export class FlexDocsServerError extends FlexDocsError {}

/**
 * The request never reached the server, or its reply never arrived.
 *
 * Distinct from every other subtype in that nothing on the server happened,
 * so a retry is safe even for a non-idempotent call.
 */
export class FlexDocsNetworkError extends FlexDocsError {}

/** A file upload failed or was cancelled. Carries no HTTP status. */
export class FlexDocsUploadError extends FlexDocsError {}

/**
 * Builds the most specific error a failed `ApiClient` result justifies.
 *
 * @param {{ status?: number, data?: any, error?: string }} result
 * @param {string} fallbackMessage used when the server sent no message
 */
export function errorFromResult(result = {}, fallbackMessage = "Request failed") {
  const status = typeof result.status === "number" ? result.status : 0;
  const body = result.data || {};
  const message = body.message || result.error || fallbackMessage;
  // Present on every error body the API produces; absent against an older
  // build, which is why the status switch below is the real decision.
  const code = typeof body.code === "string" ? body.code : null;
  const meta = { code, status };

  if (status === 0) return new FlexDocsNetworkError(message, meta);
  switch (status) {
    case 400:
    case 422:
      return new FlexDocsValidationError(message, meta);
    case 401:
      return new FlexDocsAuthError(message, meta);
    case 403:
      return new FlexDocsPermissionError(message, meta);
    case 404:
      return new FlexDocsNotFoundError(message, meta);
    case 429:
      return new FlexDocsRateLimitError(message, meta);
    default:
      break;
  }
  if (status >= 500) return new FlexDocsServerError(message, meta);
  return new FlexDocsError(message, meta);
}

/**
 * Rethrows preserving type, wrapping only what isn't already ours.
 *
 * This is what kills the doubled messages: the old code caught its own thrown
 * error and prefixed it a second time, so a 401 came out as
 * `"Login failed: Login failed: 401"`. A FlexDocsError is already fully
 * described and passes straight through.
 *
 * @param {unknown} error
 * @param {string} context short description of the operation, e.g. "Login failed"
 * @returns {never}
 */
export function rethrowAsFlexDocsError(error, context) {
  if (error instanceof FlexDocsError) throw error;
  const message = error instanceof Error ? error.message : String(error);
  throw new FlexDocsError(`${context}: ${message}`, { cause: error });
}
