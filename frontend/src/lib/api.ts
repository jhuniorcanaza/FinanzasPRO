import { createClient } from "@/lib/supabase/client";

const API_BASE_URL = (process.env.NEXT_PUBLIC_API_URL || "/api").replace(
  /\/$/,
  "",
);

const DEFAULT_FRESH_TTL_MS = 25_000; // 25s fresh window
const MAX_STALE_TTL_MS = 300_000; // 5 min instant SWR hydration window
const MAX_CLIENT_CACHE_ENTRIES = 120;

interface CachedGetEntry {
  data: unknown;
  fetchedAt: number;
  freshUntil: number;
  staleUntil: number;
}

const getCache = new Map<string, CachedGetEntry>();
const inFlightGets = new Map<string, Promise<unknown>>();

let cachedSession: {
  token: string | null;
  userId: string | null;
  expiresAtMs: number;
} | null = null;
let authListenerAttached = false;

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export function getBrowserTimeZone(): string {
  try {
    return (
      Intl.DateTimeFormat().resolvedOptions().timeZone || "America/La_Paz"
    );
  } catch {
    return "America/La_Paz";
  }
}

export function clearApiCache(): void {
  getCache.clear();
  inFlightGets.clear();
}

export function getCachedApi<T>(path: string): T | null {
  const entry = getCache.get(path);
  if (!entry) return null;
  if (Date.now() > entry.staleUntil) {
    getCache.delete(path);
    return null;
  }
  return entry.data as T;
}

function attachAuthListener() {
  if (authListenerAttached || typeof window === "undefined") return;
  authListenerAttached = true;
  try {
    const supabase = createClient();
    supabase.auth.onAuthStateChange((event, session) => {
      const nextUserId = session?.user?.id ?? null;
      if (
        event === "SIGNED_OUT" ||
        (cachedSession?.userId && cachedSession.userId !== nextUserId)
      ) {
        clearApiCache();
      }
      if (session?.access_token) {
        cachedSession = {
          token: session.access_token,
          userId: nextUserId,
          expiresAtMs: (session.expires_at ?? 0) * 1000,
        };
      } else {
        cachedSession = null;
      }
    });
  } catch {
    // Ignore SSR/non-browser environments
  }
}

async function getFastAccessToken(): Promise<string | null> {
  attachAuthListener();
  const now = Date.now();
  if (
    cachedSession?.token &&
    cachedSession.expiresAtMs > now + 30_000
  ) {
    return cachedSession.token;
  }

  const supabase = createClient();
  const {
    data: { session },
  } = await supabase.auth.getSession();

  const nextUserId = session?.user?.id ?? null;
  if (cachedSession?.userId && cachedSession.userId !== nextUserId) {
    clearApiCache();
  }

  if (session?.access_token) {
    cachedSession = {
      token: session.access_token,
      userId: nextUserId,
      expiresAtMs: (session.expires_at ?? 0) * 1000,
    };
    return session.access_token;
  }

  cachedSession = null;
  return null;
}

export interface ApiFetchOptions extends RequestInit {
  /** Skip fresh client cache and force a network fetch */
  forceRefresh?: boolean;
  /** Override fresh cache window (ms) for GET requests */
  cacheTtlMs?: number;
}

async function executeNetworkFetch<T>(
  path: string,
  options: RequestInit,
): Promise<T> {
  const token = await getFastAccessToken();

  const headers = new Headers(options.headers);
  if (!headers.has("Content-Type") && options.body) {
    headers.set("Content-Type", "application/json");
  }
  headers.set("X-Timezone", getBrowserTimeZone());
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      headers,
    });
  } catch {
    throw new ApiError(
      `No se pudo conectar con el servidor backend (${API_BASE_URL}). Verifica que el backend esté encendido.`,
      0,
    );
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const body = await response.json().catch(() => null);

  if (!response.ok) {
    if (response.status === 401) {
      cachedSession = null;
    }
    const rawMsg = body?.message;
    const formattedMsg = Array.isArray(rawMsg)
      ? rawMsg.join(" · ")
      : typeof rawMsg === "string"
        ? rawMsg
        : `Error del servidor (HTTP ${response.status})`;
    throw new ApiError(formattedMsg, response.status);
  }

  return body as T;
}

export async function apiFetch<T>(
  path: string,
  options: ApiFetchOptions = {},
): Promise<T> {
  const { forceRefresh = false, cacheTtlMs = DEFAULT_FRESH_TTL_MS, ...fetchOptions } =
    options;
  const method = (fetchOptions.method || "GET").toUpperCase();
  const isGet = method === "GET";

  if (isGet) {
    const now = Date.now();
    if (!forceRefresh) {
      const cached = getCache.get(path);
      if (cached && cached.freshUntil > now) {
        return cached.data as T;
      }
    }

    const existingFlight = inFlightGets.get(path);
    if (existingFlight) {
      return existingFlight as Promise<T>;
    }

    const promise = executeNetworkFetch<T>(path, fetchOptions)
      .then((data) => {
        if (getCache.size >= MAX_CLIENT_CACHE_ENTRIES) {
          const oldestKey = getCache.keys().next().value;
          if (oldestKey) getCache.delete(oldestKey);
        }
        const doneAt = Date.now();
        getCache.set(path, {
          data,
          fetchedAt: doneAt,
          freshUntil: doneAt + cacheTtlMs,
          staleUntil: doneAt + MAX_STALE_TTL_MS,
        });
        return data;
      })
      .finally(() => {
        inFlightGets.delete(path);
      });

    inFlightGets.set(path, promise);
    return promise;
  }

  // Mutating request (POST/PATCH/PUT/DELETE): run and invalidate GET cache
  const result = await executeNetworkFetch<T>(path, fetchOptions);
  clearApiCache();
  return result;
}

/**
 * Precarga silenciosa en segundo plano (ej. al pasar el cursor sobre el menú lateral).
 */
export function prefetchApi(path: string): void {
  if (typeof window === "undefined") return;
  const cached = getCache.get(path);
  if (cached && cached.freshUntil > Date.now()) return;
  if (inFlightGets.has(path)) return;
  void apiFetch(path).catch(() => {});
}
