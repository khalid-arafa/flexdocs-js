# Changelog

## Version 2.1.0 - 2026-08-11

Additive apart from three deliberate behaviour changes, all listed below. No
export is removed and every rejection is still an `Error`, so existing
`try/catch` code keeps working.

### Added
- **`auth.refreshToken()`** exchanges the current token for a fresh one,
  resolving to `null` when the current one is expired or has been revoked from
  another device — the cue to send the user back to a login screen. Deliberately
  not an exception: an expired session is an ordinary outcome. The server
  re-verifies signature, project binding and the revocation counter before
  issuing a replacement, so it cannot launder an already-invalidated token.
  There is no background refresh timer by design — the SDK stores no tokens and
  so has nothing to refresh on your behalf. Call it from your `getToken`
  callback, or when a request comes back 401.
- **`auth.revokeTokens()`** invalidates every token issued to the signed-in
  account, including the one making the call. Backed by a counter on the
  account rather than a session store, so it is all-or-nothing.
- **Typed errors**, exported from the package root: `FlexDocsError` plus
  `FlexDocsAuthError`, `FlexDocsPermissionError`, `FlexDocsNotFoundError`,
  `FlexDocsValidationError`, `FlexDocsRateLimitError`, `FlexDocsServerError`,
  `FlexDocsNetworkError` and `FlexDocsUploadError`. Each carries `status` and
  the server's stable `code` (`NOT_FOUND`, `UNAUTHORIZED`, ...), so callers can
  branch with `instanceof` instead of matching on message text:

  ```js
  import { FlexDocsAuthError, FlexDocsNetworkError } from "flexdocs";

  try {
    await auth.loginWithEmail({ email, password });
  } catch (err) {
    if (err instanceof FlexDocsAuthError) return res.status(401).json(...);
    if (err instanceof FlexDocsNetworkError) return retryLater();
    throw err;
  }
  ```
  `code` is `null` against an API build predating typed error responses, which
  is why the HTTP status remains the primary signal.

### Fixed
- **Error messages are no longer doubled.** Every method threw an error and
  then caught its own throw and prefixed it a second time, so a login failure
  with no server message surfaced as `"Login failed: Login failed: 401"`.
- **Server errors are actually retried now.** `validateStatus` is configured so
  axios resolves for every status, which meant the retry check — which lived in
  the `catch` and tested `error.response.status >= 500` — guarded a branch
  nothing could ever reach. The README has promised 5xx retries since 1.0.
  Retries are limited to `GET`: FlexDocs `add` is not idempotent, so replaying
  a write that had already inserted would silently duplicate a user's data.

### Changed
- **`auth.logout()` is deprecated and now delegates to `revokeTokens()`.** It
  called `POST /auth/logout`, a route the server has never had, so it could
  only ever fail with a 404 wrapped in `"Logout failed"`. Note the difference
  in scope: `revokeTokens()` ends **every** session for the account, not just
  the local one. If you only meant to end the local session, discard the token
  your app holds and do not call this.
- **Error messages no longer carry an operation prefix.** `"Registration
  failed: Invalid email format"` is now `"Invalid email format"`; the error's
  class carries the context that string used to, and removing it is what stops
  the doubling above. Nothing should be matching on this text — that is what
  `instanceof` and `code` are for.
- **A network failure now reports `status: 0` rather than `500`.** Nothing on
  the server happened, which is exactly what distinguishes it from a server
  error: a request that provably never arrived is safe to retry even when it
  was a write.

## Version 2.0.0 - 2026-07-30

### Breaking Changes
- TypeScript definitions no longer declare `AuthService`, `StorageService`,
  `DbService`, `CollectionRef`, `DocumentRef`, `CustomUpload`, `ApiClient` and
  `SocketService` as classes — the package never exported those values, so
  importing them as values compiled and then crashed at runtime. They are
  interfaces now. `Logger`, `LogLevel` and `logger` were removed for the same
  reason.
- `auth.registerWithEmail()` no longer accepts `roles`. Self-registration is
  anonymous and the server ignores a client-supplied `roles` field, so passing
  it only ever looked like it worked. Assign roles from an admin context.
- `UploadProgress.status` is `"pending" | "preparing" | "uploading" |
  "complete" | "error"`, the values the implementation actually emits.
- Socket reconnection now retries indefinitely by default instead of giving up
  after 5 attempts.

### Fixed
- Socket subscriptions are replayed after every reconnect. Subscriptions are
  per-connection on the server, so previously every `watch()` went permanently
  silent once the connection dropped.
- A token set via `setUserToken()` is re-applied on reconnect, before the
  replayed subscriptions.
- `waitForConnection()` no longer leaks a `connect` listener when it times out,
  and no longer throws from inside its timer when the socket has been closed
  while the wait was pending — that threw where nothing could catch it, taking
  the process down and leaving the promise unsettled.
- Two documents with the same id in different collections (`users/1` and
  `posts/1`) no longer overwrite each other in the replay registry. Previously
  only the second survived a reconnect and the first went silently dead.

### Added
- Socket `reconnectionDelayMax` option (backoff cap, default 10s) and
  `onStateChange` callback.
- `SocketService.getConnectionState()`: `"connecting"`, `"connected"`,
  `"reconnecting"` or `"closed"`.
- Tests for `socketService`, which previously had none.

## Version 1.0.0 (Improved) - 2026-02-11

### Breaking Changes
- TypeScript definitions now match actual implementation
- `StorageService.uploadFiles()` renamed to `upload()`
- All methods now throw errors instead of returning error objects
- Removed platform-specific code (getUserToken) - now uses callback pattern

### Added

#### Core Features
- **Singleton disposal**: Added `dispose()` function to cleanup all resources
- **Connection lifecycle**: Socket now has `isConnected()` and `waitForConnection()`
- **Configuration options**: API and Socket services accept configuration objects
- **Retry logic**: API client automatically retries failed requests with exponential backoff
- **Upload cancellation**: Can now cancel individual uploads via `upload.cancel()`
- **Additional auth methods**: `getCurrentUser()` and `logout()`
- **Storage methods**: `delete()` and `getFileInfo()`
- **Document delete method**: `doc().delete()` now available

#### Validation
- Credentials validation on initialization
- Input validation for all public methods
- Email format validation
- Password strength validation (min 6 characters)
- File validation for uploads
- Path validation for collections/documents

#### Error Handling
- Proper error throwing with descriptive messages
- Try-catch blocks in all async operations
- Error propagation with context
- Cleanup on upload failures
- Socket error callbacks

#### Logging
- Log levels (DEBUG, INFO, WARN, ERROR, NONE)
- Configurable logger with prefix
- Logger exports for custom instances

### Changed

#### API Improvements
- `getUserToken` now accepts callback via options
- Consistent method naming (`delete()` instead of `del()`)
- Better TypeScript types with strict mode compliance
- Improved JSDoc comments
- Socket listeners properly tracked and cleaned up

#### Performance
- Configurable chunk size for uploads
- Configurable timeouts and retry attempts
- Better memory management in uploads
- Proper cleanup of event listeners

#### Developer Experience
- Comprehensive README with examples
- TypeScript definitions match implementation
- Better error messages
- Removed all `console.log` debug statements

### Removed
- Platform-specific cookie handling (moved to callback)
- Unused code and commented sections
- Debug console.log statements

### Fixed
- Memory leaks in upload tracking
- Socket listener cleanup
- Type mismatches between .d.ts and .js
- Missing error handling in singleton creation
- Upload progress tracking edge cases
- Socket connection state management

### Documentation
- Complete README with examples
- API documentation in TypeScript definitions
- JSDoc comments for all public methods
- Configuration options documented
- Best practices section added

## Migration Guide

### From Original to Improved Version

1. **Credentials validation**: Ensure all required fields are present
   ```javascript
   // Before: Would fail silently
   const db = getDatabase({});
   
   // After: Throws descriptive error
   const db = getDatabase({
     baseUrl: 'https://...',
     projectCode: 'xxx',
     projectToken: 'yyy'
   });
   ```

2. **Error handling**: Wrap calls in try-catch
   ```javascript
   // Before: Check result.ok
   const result = await auth.loginWithEmail({...});
   if (result.ok) { ... }
   
   // After: Use try-catch
   try {
     await auth.loginWithEmail({...});
   } catch (error) {
     console.error(error.message);
   }
   ```

3. **Storage upload**: Method renamed
   ```javascript
   // Before
   storage.uploadFiles({ files, bucketId, options })
   
   // After
   storage.upload({ files, options: { bucketId } })
   ```

4. **Token provider**: Use callback pattern
   ```javascript
   // Before: Hard-coded cookie handling
   
   // After: Custom callback
   const db = getDatabase(creds, {
     api: {
       getToken: async () => {
         return yourCustomTokenGetter();
       }
     }
   });
   ```

5. **Document delete**: Use delete() method
   ```javascript
   // Before
   db.doc('users/123').del()
   
   // After
   db.doc('users/123').delete()
   ```

6. **Cleanup**: Call dispose when done
   ```javascript
   import { dispose } from 'flexdocs';
   
   // When shutting down
   dispose();
   ```
