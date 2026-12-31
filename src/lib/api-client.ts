import { AUTH_KEY } from "@/lib/constants";

export const API_BASE =
  typeof process !== "undefined" && process.env?.NEXT_PUBLIC_API_URL
    ? process.env.NEXT_PUBLIC_API_URL
    : "http://localhost:8000/api/v1";

/* ── Token storage (SSR-safe) ─────────────────────────────────── */
let accessToken: string | null = null;
let refreshToken: string | null = null;

function storage() {
  return typeof window !== "undefined" ? window.localStorage : null;
}

export function setTokens(access: string, refresh: string) {
  accessToken = access;
  refreshToken = refresh;
  storage()?.setItem("qm_access_token", access);
  storage()?.setItem("qm_refresh_token", refresh);
}

export function getAccessToken(): string | null {
  if (accessToken) return accessToken;
  accessToken = storage()?.getItem("qm_access_token") ?? null;
  return accessToken;
}

export function getRefreshToken(): string | null {
  if (refreshToken) return refreshToken;
  refreshToken = storage()?.getItem("qm_refresh_token") ?? null;
  return refreshToken;
}

export function clearTokens() {
  accessToken = null;
  refreshToken = null;
  storage()?.removeItem("qm_access_token");
  storage()?.removeItem("qm_refresh_token");
}

/** Fired when the session can no longer be recovered (refresh failed / token revoked). */
export const AUTH_LOST_EVENT = "oneclick:auth-lost";

function signalAuthLost() {
  clearTokens();
  if (typeof window !== "undefined") {
    try { window.localStorage.removeItem(AUTH_KEY); } catch { /* ignore */ }
    window.dispatchEvent(new Event(AUTH_LOST_EVENT));
  }
}

export function hasTokens(): boolean {
  return !!getAccessToken();
}

/* ── Error class ─────────────────────────────────────────────── */
export class ApiError extends Error {
  code: string;
  status: number;
  details?: unknown;
  constructor(message: string, code: string, status: number, details?: unknown) {
    super(message);
    this.code = code;
    this.status = status;
    this.details = details;
    this.name = "ApiError";
  }
}

/**
 * Validation errors come back as { field: [messages] }. Turn them into a message that says WHAT is wrong
 * ("Phone: Enter a 10-digit phone number") instead of the generic "Request validation failed".
 * The per-field details stay on ApiError.details for forms that show errors under each input.
 */
function describeError(err: { code?: string; message?: string; details?: unknown }): string {
  if (err.code === "VALIDATION_ERROR" && err.details && typeof err.details === "object") {
    const parts = Object.entries(err.details as Record<string, unknown>)
      .filter(([, v]) => Array.isArray(v) && v.length)
      .map(([field, v]) => {
        const label = field === "_root" ? "" : field.split(".").map((p) => p.replace(/([A-Z])/g, " $1")).join(" ").replace(/^./, (c) => c.toUpperCase());
        return label ? `${label}: ${(v as string[])[0]}` : (v as string[])[0];
      });
    if (parts.length) return parts.join(" · ");
  }
  return err.message || "Request failed";
}

/** Per-field messages from a validation error, keyed by field name ("hours.open" → "hours.open"). */
export function fieldErrors(error: unknown): Record<string, string> {
  if (!(error instanceof ApiError) || error.code !== "VALIDATION_ERROR" || !error.details || typeof error.details !== "object") return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(error.details as Record<string, unknown>)) {
    if (Array.isArray(v) && typeof v[0] === "string") out[k] = v[0];
  }
  return out;
}

/* ── Refresh helper ──────────────────────────────────────────── */
let refreshPromise: Promise<boolean> | null = null;

export async function refreshAccessToken(): Promise<boolean> {
  const rt = getRefreshToken();
  if (!rt) return false;
  if (refreshPromise) return refreshPromise;
  refreshPromise = (async () => {
    try {
      const res = await fetch(`${API_BASE}/auth/refresh`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refreshToken: rt }),
      });
      if (!res.ok) return false;
      const json = await res.json();
      if (json.success && json.data) {
        setTokens(json.data.accessToken, json.data.refreshToken);
        return true;
      }
      return false;
    } catch {
      return false;
    } finally {
      refreshPromise = null;
    }
  })();
  return refreshPromise;
}

/* ── Core request function ───────────────────────────────────── */
async function request<T>(
  method: string,
  path: string,
  body?: unknown,
  opts?: { skipAuth?: boolean; retry401?: boolean; headers?: Record<string, string> },
): Promise<T> {
  const headers: Record<string, string> = { ...(opts?.headers ?? {}) };
  const isForm = typeof FormData !== "undefined" && body instanceof FormData;
  // For FormData the browser sets the multipart Content-Type (with its boundary) itself.
  if (body !== undefined && !isForm) headers["Content-Type"] = "application/json";

  const token = getAccessToken();
  if (token && !opts?.skipAuth) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : isForm ? (body as FormData) : JSON.stringify(body),
      signal: AbortSignal.timeout(isForm ? 60_000 : 20_000),
    });
  } catch {
    throw new ApiError("Could not reach the server. Check your connection and try again.", "NETWORK_ERROR", 0);
  }

  // Only attempt a refresh for calls that actually carried a session token.
  if (res.status === 401 && token && !opts?.skipAuth && opts?.retry401 !== false) {
    const ok = await refreshAccessToken();
    if (ok) return request<T>(method, path, body, { ...opts, retry401: false });
    signalAuthLost();
  }

  const json = await res
    .json()
    .catch(() => ({ success: false, error: { code: "PARSE_ERROR", message: "Invalid server response" } }));

  if (!res.ok || !json.success) {
    const err = json.error ?? { code: "UNKNOWN", message: "Request failed" };
    throw new ApiError(describeError(err), err.code, res.status, err.details ?? err);
  }

  return json.data as T;
}

/* ── Public API ──────────────────────────────────────────────── */
export const api = {
  get: <T>(path: string, opts?: { skipAuth?: boolean }) => request<T>("GET", path, undefined, opts),
  post: <T>(path: string, body?: unknown, opts?: { skipAuth?: boolean; headers?: Record<string, string> }) => request<T>("POST", path, body, opts),
  patch: <T>(path: string, body?: unknown) => request<T>("PATCH", path, body),
  put: <T>(path: string, body?: unknown) => request<T>("PUT", path, body),
  delete: <T>(path: string) => request<T>("DELETE", path),
  /** Any method, with a body (e.g. DELETE with a confirmation payload). */
  request: <T>(method: string, path: string, body?: unknown) => request<T>(method, path, body),
  /** Upload one file as multipart/form-data in the "file" field. */
  upload: <T>(method: "POST" | "PUT", path: string, file: File) => {
    const form = new FormData();
    form.append("file", file);
    return request<T>(method, path, form);
  },
};

/**
 * Fetch a protected file (shop document, payment QR) with the user's token and return a temporary object URL
 * for an <img> or a new tab. Plain <img src> can't send the Authorization header. Revoke the URL when done.
 */
export async function fetchFileUrl(path: string): Promise<string> {
  const doFetch = () => {
    const token = getAccessToken();
    return fetch(`${API_BASE}${path}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  };
  let res = await doFetch();
  if (res.status === 401 && (await refreshAccessToken())) res = await doFetch();
  if (!res.ok) throw new ApiError("File not available", "RESOURCE_NOT_FOUND", res.status);
  return URL.createObjectURL(await res.blob());
}
