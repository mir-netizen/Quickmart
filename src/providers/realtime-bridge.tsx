"use client";

import { useEffect, useRef } from "react";
import { connectRealtime, REALTIME_EVENT, type RealtimeDetail, type RealtimeEvent } from "@/lib/realtime";
import { hasTokens } from "@/lib/api-client";
import { useFeatures } from "@/lib/features";
import { useStoreSnapshot } from "@/hooks/use-async";
import { getAuthSession } from "@/services/mock/store";
import { syncAllShops, syncCurrentUser, syncOrders, syncShopInventory, syncShops } from "@/services/sync";

const SAFETY_REFRESH_MS = 60_000;
/** Without live updates (feedback pilot), screens refresh this often instead. */
const POLL_MS = 20_000;

/** Run `fn` at most once per `ms` burst (many events at once → one refetch). */
function debounce(fn: () => void, ms: number) {
  let t: ReturnType<typeof setTimeout> | undefined;
  return () => { clearTimeout(t); t = setTimeout(fn, ms); };
}

/**
 * Keeps the signed-in user's data live: listens to server events and refreshes only what changed.
 * Replaces the old "download everything every 4 seconds" polling. A slow safety refresh remains in case an event
 * was ever missed (e.g. the laptop slept).
 */
export function RealtimeBridge() {
  useStoreSnapshot(); // re-render on sign-in / sign-out
  const session = typeof window === "undefined" ? null : getAuthSession();
  const userId = session?.userId ?? null;
  const role = session?.role ?? null;
  const { realtime } = useFeatures();

  useEffect(() => {
    if (!userId || !hasTokens()) return;

    const refreshOrders = debounce(() => void syncOrders(), 300);
    const refreshStock = debounce(() => void syncShopInventory(), 500);
    const refreshShops = debounce(() => {
      if (role === "admin") void syncAllShops();
      else void Promise.all([syncCurrentUser(), syncShops()]);
    }, 300);

    const onEvent = (e: Event) => {
      const { event } = (e as CustomEvent<RealtimeDetail>).detail;
      if (event === "ORDER_CREATED" || event === "ORDER_STATUS_UPDATED" || event === "PAYMENT_STATUS_UPDATED") {
        refreshOrders();
        if (role === "merchant") refreshStock(); // orders reserve and release stock
      }
      if (event === "INVENTORY_UPDATED" && role === "merchant") refreshStock();
      if (event === "SHOP_STATUS_UPDATED") refreshShops();
      if (event === "RECONNECTED") {
        refreshOrders();
        refreshShops();
        if (role === "merchant") refreshStock();
      }
    };

    window.addEventListener(REALTIME_EVENT, onEvent);

    if (!realtime) {
      // No WebSocket on this deployment: act as if we just reconnected every POLL_MS, so lists and
      // payment panels refetch. Skipped while the tab is hidden; caught up as soon as it is visible again.
      const tick = () => {
        if (document.visibilityState !== "visible") return;
        window.dispatchEvent(new CustomEvent<RealtimeDetail>(REALTIME_EVENT, { detail: { event: "RECONNECTED", payload: {} } }));
      };
      const poll = setInterval(tick, POLL_MS);
      document.addEventListener("visibilitychange", tick);
      return () => {
        window.removeEventListener(REALTIME_EVENT, onEvent);
        clearInterval(poll);
        document.removeEventListener("visibilitychange", tick);
      };
    }

    const disconnect = connectRealtime();
    const safety = setInterval(() => void syncOrders(), SAFETY_REFRESH_MS);
    return () => {
      window.removeEventListener(REALTIME_EVENT, onEvent);
      clearInterval(safety);
      disconnect();
    };
  }, [userId, role, realtime]);

  return null;
}

/** Let a page react to live events (e.g. reload an order's payment panel when its payment changes). */
export function useRealtime(events: RealtimeEvent[], handler: (payload: Record<string, unknown>) => void) {
  const ref = useRef(handler);
  ref.current = handler;
  const key = events.join(",");
  useEffect(() => {
    const wanted = key.split(",");
    const onEvent = (e: Event) => {
      const { event, payload } = (e as CustomEvent<RealtimeDetail>).detail;
      if (wanted.includes(event)) ref.current(payload);
    };
    window.addEventListener(REALTIME_EVENT, onEvent);
    return () => window.removeEventListener(REALTIME_EVENT, onEvent);
  }, [key]);
}
