/**
 * Reactive application store.
 *
 * Previously backed by localStorage mock data.
 * Now acts as a client-side cache populated from the real backend API.
 * The interface (get / update / subscribe) is unchanged so every existing
 * useStoreSnapshot() call in page components works without modification.
 */
import { AUTH_KEY } from "@/lib/constants";
import type { AppStore, AuthSession } from "@/types";

type Listener = () => void;

function emptyStore(): AppStore {
  return {
    users: [],
    addresses: [],
    categories: [],
    shops: [],
    catalog: [],
    listings: [],
    cart: { shopId: null, items: [], couponCode: null },
    selectedAddressId: null,
    coupons: [],
    orders: [],
    payments: [],
    refunds: [],
    reviews: [],
  };
}

let memory: AppStore = emptyStore();
const listeners = new Set<Listener>();

function notify() {
  listeners.forEach((fn) => fn());
}

export const mockStore = {
  /** Return current in-memory store (synchronous). */
  get(): AppStore {
    return memory;
  },

  /** Mutate the store and notify subscribers. */
  update(mutator: (draft: AppStore) => void) {
    mutator(memory);
    notify();
  },

  /** Merge partial data into the store and notify subscribers. */
  set(partial: Partial<AppStore>) {
    Object.assign(memory, partial);
    notify();
  },

  /** Reset store to empty state. */
  reset() {
    memory = emptyStore();
    notify();
  },

  /** Subscribe to changes (used by useSyncExternalStore). */
  subscribe(listener: Listener) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};

/* ── Auth session helpers (unchanged interface) ──────────────── */

function canUseStorage() {
  return typeof window !== "undefined";
}

export function getAuthSession(): AuthSession | null {
  if (!canUseStorage()) return null;
  try {
    const raw = localStorage.getItem(AUTH_KEY);
    return raw ? (JSON.parse(raw) as AuthSession) : null;
  } catch {
    return null;
  }
}

export function setAuthSession(session: AuthSession | null) {
  if (!canUseStorage()) return;
  if (!session) localStorage.removeItem(AUTH_KEY);
  else localStorage.setItem(AUTH_KEY, JSON.stringify(session));
  notify();
}
