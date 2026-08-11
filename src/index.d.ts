/* eslint-disable @typescript-eslint/no-explicit-any */

// Core types
export interface Credentials {
  baseUrl: string;
  projectCode: string;
  projectToken: string;
  // Carried in the downloaded credentials file; the SDK does not read it.
  projectName?: string;
  createdAt?: string;
  downloadedAt?: string;
}

export interface ApiResponse<T = any> {
  ok: boolean;
  status: number;
  data?: T;
  message?: string;
  error?: string;
}

// Configuration options
export interface ApiClientOptions {
  timeout?: number;
  retryAttempts?: number;
  retryDelay?: number;
  getToken?: () => Promise<string | null> | string | null;
  onError?: (error: any) => void;
}

export type ConnectionState =
  | "connecting"
  | "connected"
  | "reconnecting"
  | "closed";

export interface SocketServiceOptions {
  timeout?: number;
  reconnectionAttempts?: number;
  reconnectionDelay?: number;
  reconnectionDelayMax?: number;
  chunkSize?: number;
  getToken?: () => Promise<string | null> | string | null;
  onConnect?: () => void;
  onDisconnect?: () => void;
  onStateChange?: (state: ConnectionState) => void;
  onError?: (error: any) => void;
}

export interface ServiceOptions {
  api?: ApiClientOptions;
  socket?: SocketServiceOptions;
}

// Upload types
export interface UploadOptions {
  baseUrl?: string;
  bucketId?: string | null;
  bucket?: string | null;
  autoDispose?: boolean;
}

export interface UploadProgress {
  file: File;
  key: string;
  progress: number;
  // "pending" is the state CustomUpload seeds before the socket reports back;
  // the rest come from SocketService.uploadFile.
  status: "pending" | "preparing" | "uploading" | "complete" | "error";
  error: string | null;
  url: string | null;
}

// Query types
export interface WhereOptions {
  isEqualTo?: any;
  isNotEqualTo?: any;
  isGreaterThan?: number;
  isGreaterThanOrEqualTo?: number;
  isLessThan?: number;
  isLessThanOrEqualTo?: number;
  arrayContains?: any;
  arrayContainsAny?: any[];
  whereIn?: any[];
  whereNotIn?: any[];
}

export interface CollectionChangeEvent {
  add?: any[];
  update?: any;
  delete?: any;
  error?: string;
}

export interface DocumentChangeEvent {
  action?: "update" | "delete";
  doc?: any;
  error?: string;
}

// Pagination types
export interface CollectionListResult {
  collections: Array<{ name: string; documentsCount: number }>;
  page: number;
  ipp: number;
  totalCount: number;
}

export interface BucketContentResult {
  totalCount: number;
  content: any[];
}

export interface BucketInfo {
  _id: string;
  name: string;
  type: "bucket";
  description: string;
  parentId: string | null;
  isPublic: boolean;
  createdAt: string;
}

// Auth types
export interface AuthResponse {
  uid: string;
  token: string;
  name: string;
  avatar: string;
  email: string;
  roles: string[];
  emailVerified: boolean;
}

export interface AnonymousAuthResponse {
  uid: string;
  token: string;
  name: string;
  avatar: string;
  isActive: boolean;
  lastLoginAt: string;
}

// Service shapes. The package exports no constructors — only the factory
// functions at the bottom of this file — so these describe returned objects
// and cannot be instantiated or subclassed.

// Auth Service
export interface AuthService {
  getUrl(): string;
  loginWithEmail(params: {
    email: string;
    password: string;
  }): Promise<ApiResponse<AuthResponse>>;
  /**
   * Roles are not settable here — the server ignores a client-supplied
   * `roles` field on anonymous self-registration.
   */
  registerWithEmail(params: {
    email: string;
    password: string;
    name?: string;
    avatar?: string;
  }): Promise<ApiResponse<AuthResponse>>;
  loginWithToken(params: {
    token: string;
  }): Promise<ApiResponse<AuthResponse>>;
  anonymousLogin(params?: {
    name?: string;
    avatar?: string;
  }): Promise<ApiResponse<AnonymousAuthResponse>>;
  changePassword(params: {
    oldPassword: string;
    newPassword: string;
  }): Promise<ApiResponse>;
  sendResetPasswordEmail(params: { email: string }): Promise<ApiResponse>;
  sendEmailVerification(): Promise<ApiResponse>;
  getCurrentUser(): Promise<any | null>;
  /**
   * Exchange the current token for a fresh one. Resolves to `null` when the
   * current token is expired or has been revoked — the cue to re-authenticate.
   */
  refreshToken(): Promise<string | null>;
  /**
   * Invalidate every token issued to the signed-in account, including the one
   * making this call. Discard your stored token immediately afterwards.
   */
  revokeTokens(): Promise<ApiResponse>;
  /**
   * @deprecated Use {@link AuthService.revokeTokens}. This called a `/logout`
   * route the server has never had and could only ever fail; it now delegates
   * to `revokeTokens()`, which ends EVERY session for the account, not just
   * this one.
   */
  logout(): Promise<ApiResponse>;
}

// Storage Service
export interface StorageService {
  getUrl(): string;
  upload(params: {
    files: File | File[];
    options?: UploadOptions;
  }): CustomUpload;
  deleteFile(params: { fileId: string }): Promise<boolean>;
  getBucketContent(params: {
    bucketId: string;
    page?: number;
    ipp?: number;
  }): Promise<BucketContentResult>;
  search(params: {
    searchTerm: string;
    bucketId?: string;
    page?: number;
    ipp?: number;
  }): Promise<BucketContentResult>;
  createBucket(params: {
    name: string;
    description?: string;
    parentId?: string;
  }): Promise<BucketInfo>;
  updateBucket(params: {
    bucketId: string;
    name?: string;
    description?: string;
  }): Promise<any>;
  deleteBucket(params: { bucketId: string }): Promise<boolean>;
  getFileUrl(params: {
    fileId: string;
    filename: string;
    size?: "small" | "medium" | "large";
    token?: string;
  }): string;
}

export interface CustomUpload {
  onProgress(cb: (progress: UploadProgress[]) => void): () => void;
  cancel(): void;
  then<TResult1 = string[], TResult2 = never>(
    onfulfilled?:
      | ((value: string[]) => TResult1 | PromiseLike<TResult1>)
      | undefined
      | null,
    onrejected?:
      | ((reason: any) => TResult2 | PromiseLike<TResult2>)
      | undefined
      | null,
  ): Promise<TResult1 | TResult2>;
  catch<TResult = never>(
    onrejected?:
      | ((reason: any) => TResult | PromiseLike<TResult>)
      | undefined
      | null,
  ): Promise<string[] | TResult>;
  finally(onfinally?: (() => void) | undefined | null): Promise<string[]>;
}

// Database Service
export interface DbService {
  doc(docPath: string): DocumentRef;
  col(colPath: string): CollectionRef;
  collections(params?: {
    where?: Record<string, any>;
    page?: number;
    limit?: number;
  }): Promise<CollectionListResult>;
  createCollection(params: { name: string }): Promise<{ success: boolean }>;
  renameCollection(params: { oldName: string; newName: string }): Promise<{ success: boolean }>;
}

export interface CollectionRef {
  getUrl(): string;
  get(): Promise<any[]>;
  add(data: any): Promise<any>;
  updateMany(params: {
    filter: Record<string, any>;
    newData: Record<string, any>;
  }): Promise<any>;
  deleteMany(params: { filter: Record<string, any> }): Promise<any>;
  getFilters(): Promise<{ fields: string[] }>;
  sort(sortObj: Record<string, 1 | -1>): this;
  select(selectObj: Record<string, 1 | 0> | string | string[]): this;
  limit(count: number): this;
  skip(count: number): this;
  page(num: number): this;
  where(field: string, opts: WhereOptions): this;
  watch(cb: (change: CollectionChangeEvent) => void): () => void;
  doc(docPath: string): DocumentRef;
}

export interface DocumentRef {
  getUrl(): string;
  get(): Promise<any>;
  update(data: any): Promise<boolean>;
  replace(data: any): Promise<boolean>;
  delete(): Promise<boolean>;
  watch(cb: (change: DocumentChangeEvent) => void): () => void;
}

// API Client
export interface ApiClient {
  test(): Promise<boolean>;
  post(params: { url: string; data: any; config?: any }): Promise<ApiResponse>;
  get(params: { url: string; config?: any }): Promise<ApiResponse>;
  put(params: { url: string; data: any; config?: any }): Promise<ApiResponse>;
  delete(params: { url: string; config?: any }): Promise<ApiResponse>;
}

// Socket Service
export interface SocketService {
  setUserToken(token: string | null): void;
  isConnected(): boolean;
  getConnectionState(): ConnectionState;
  waitForConnection(timeout?: number): Promise<boolean>;
  watchCol(
    colPath: string,
    cb: (change: CollectionChangeEvent) => void,
  ): () => void;
  watchDoc(
    docPath: string,
    cb: (change: DocumentChangeEvent) => void,
  ): () => void;
  uploadFile(
    file: File,
    options: { bucketId?: string; bucketName?: string },
    onProgressUpdate?: (progress: any) => void,
  ): () => void;
  cancelUpload(uploadKey: string): void;
  getUploadStatus(uploadKey: string): {
    status: string;
    progress: number;
    error: string | null;
    url: string | null;
  } | null;
  getAllUploads(): Array<{
    key: string;
    name: string;
    size: number;
    status: string;
    progress: number;
    error: string | null;
    url: string | null;
  }>;
  close(): void;
}

// Errors. Every rejection from this package is one of these, so a caller can
// branch with `instanceof` instead of matching on message text.
export class FlexDocsError extends Error {
  /** Stable machine-readable identifier from the server, e.g. `NOT_FOUND`. */
  readonly code: string | null;
  /** HTTP status, or 0 when the request never reached the server. */
  readonly status: number | null;
  readonly cause?: unknown;
}
/** Not authenticated — no token, or one expired, malformed, or revoked. */
export class FlexDocsAuthError extends FlexDocsError {}
/** Authenticated, but not allowed. Usually a rules denial. */
export class FlexDocsPermissionError extends FlexDocsError {}
export class FlexDocsNotFoundError extends FlexDocsError {}
export class FlexDocsValidationError extends FlexDocsError {}
export class FlexDocsRateLimitError extends FlexDocsError {}
export class FlexDocsServerError extends FlexDocsError {}
/** The request never reached the server. Safe to retry, even for writes. */
export class FlexDocsNetworkError extends FlexDocsError {}
export class FlexDocsUploadError extends FlexDocsError {}

// Main exports
export function getDatabase(
  creds: Credentials,
  options?: ServiceOptions,
): DbService;
export function getAuth(
  creds: Credentials,
  options?: ServiceOptions,
): AuthService;
export function getStorage(
  creds: Credentials,
  options?: ServiceOptions,
): StorageService;
export function dispose(): void;
