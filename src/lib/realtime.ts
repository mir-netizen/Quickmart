"use client";

import { io, type Socket } from "socket.io-client";
import { API_BASE, getAccessToken, refreshAccessToken } from "@/lib/api-client";

/** Server events (see backend/src/infrastructure/websocket). Rooms are assigned by the server, never chosen here. */
export type RealtimeEvent =
  | "ORDER_CREATED" | "ORDER_STATUS_UPDATED" | "PAYMENT_STATUS_UPDATED"
  | "SHOP_STATUS_UPDATED" | "INVENTORY_UPDATED" | "NOTIFICATION_CREATED"
  | "RECONNECTED";

/** Fired on window for every server event, so any open page can refresh what it shows. */
export const REALTIME_EVENT = "oneclick:realtime";
export type RealtimeDetail = { event: RealtimeEvent; payload: Record<string, unknown> };

const FORWARDED: RealtimeEvent[] = ["ORDER_CREATED", "ORDER_STATUS_UPDATED", "PAYMENT_STATUS_UPDATED", "SHOP_STATUS_UPDATED", "INVENTORY_UPDATED", "NOTIFICATION_CREATED"];

function emitLocal(event: RealtimeEvent, payload: Record<string, unknown> = {}) {
  window.dispatchEvent(new CustomEvent<RealtimeDetail>(REALTIME_EVENT, { detail: { event, payload } }));
}

/**
 * One live connection per signed-in tab.
 *  - The token is read fresh on every (re)connection attempt.
 *  - The server closes the socket when the access token expires or the account is suspended; we then refresh the
 *    token (same as an API call would) and reconnect. If the session can't be refreshed we stay disconnected.
 *  - After every reconnection a RECONNECTED event is fired so screens refetch anything missed while offline.
 */
export function connectRealtime(): () => void {
  let stopped = false;
  let retry = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let everConnected = false;

  const socket: Socket = io(new URL(API_BASE).origin, {
    path: "/socket.io",
    transports: ["websocket"],
    autoConnect: false,
    reconnection: true,
    reconnectionDelay: 1_000,
    reconnectionDelayMax: 15_000,
    auth: (cb) => cb({ token: getAccessToken() ?? "" }),
  });

  const scheduleReconnect = async () => {
    if (stopped) return;
    // Refresh first: the usual reason for a refused/closed connection is an expired access token.
    const ok = await refreshAccessToken();
    if (!ok || stopped) return;
    const delay = Math.min(15_000, 1_000 * 2 ** retry++);
    clearTimeout(timer);
    timer = setTimeout(() => !stopped && socket.connect(), delay);
  };

  socket.on("connect", () => {
    retry = 0;
    if (everConnected) emitLocal("RECONNECTED");
    everConnected = true;
  });
  // Refused by the server's auth check (expired/invalid token): socket.io won't retry on its own.
  socket.on("connect_error", () => void scheduleReconnect());
  socket.on("disconnect", (reason) => {
    // "io server disconnect" = the server closed it (token expiry, suspension). Network drops reconnect automatically.
    if (reason === "io server disconnect") void scheduleReconnect();
  });
  for (const event of FORWARDED) socket.on(event, (payload: Record<string, unknown>) => emitLocal(event, payload ?? {}));

  socket.connect();
  return () => {
    stopped = true;
    clearTimeout(timer);
    socket.removeAllListeners();
    socket.disconnect();
  };
}
