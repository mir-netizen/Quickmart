/**
 * Store synchronisation helpers.
 *
 * Fetches data from the real backend and populates the reactive store.
 * Imported by the StoreProvider and by service files after mutations.
 *
 * Uses api-client directly (not through service files) to avoid circular deps.
 */
import { api, hasTokens } from "@/lib/api-client";
import { mockStore, getAuthSession, setAuthSession } from "@/services/mock/store";
import type {
  Category, Shop, CatalogProduct, ShopListing,
  Cart, Address, Order, User, PaymentRecord, Refund,
} from "@/types";

/* ── Public data (no auth required) ──────────────────────────── */

export async function syncCategories() {
  try {
    const categories = await api.get<Category[]>("/categories", { skipAuth: true });
    mockStore.set({ categories });
  } catch (e) {
    console.warn("syncCategories failed:", e);
  }
}

export async function syncShops(includePending = false) {
  try {
    const path = includePending ? "/shops?includePending=true" : "/shops";
    // Viewer-aware: a signed-in merchant also receives their own (e.g. pending) shop.
    const shops = await api.get<Shop[]>(path);
    mockStore.set({ shops });
  } catch (e) {
    console.warn("syncShops failed:", e);
  }
}

export async function syncCatalog() {
  try {
    const catalog = await api.get<CatalogProduct[]>("/catalog/products", { skipAuth: true });
    mockStore.set({ catalog });
  } catch (e) {
    console.warn("syncCatalog failed:", e);
  }
}

export async function syncListings() {
  try {
    // Viewer-aware: owners get exact physical/reserved stock for their own shop only.
    const listings = await api.get<ShopListing[]>("/listings");
    mockStore.set({ listings });
  } catch (e) {
    console.warn("syncListings failed:", e);
  }
}

/** Fetch all non-authenticated data in parallel. */
export async function syncPublicData() {
  await Promise.all([syncCategories(), syncShops(), syncCatalog(), syncListings()]);
}

/* ── User-specific data (requires auth) ──────────────────────── */

export async function syncCart() {
  if (!hasTokens()) return;
  try {
    const cart = await api.get<Cart>("/cart");
    mockStore.set({ cart });
  } catch (e) {
    console.warn("syncCart failed:", e);
  }
}

export async function syncAddresses() {
  if (!hasTokens()) return;
  try {
    const addresses = await api.get<Address[]>("/addresses");
    mockStore.set({ addresses });
    if (addresses.length > 0 && !mockStore.get().selectedAddressId) {
      const defaultAddr = addresses.find((a) => a.isDefault) || addresses[0];
      mockStore.set({ selectedAddressId: defaultAddr.id });
    }
  } catch (e) {
    console.warn("syncAddresses failed:", e);
  }
}

export async function syncOrders() {
  if (!hasTokens()) return;
  try {
    const session = getAuthSession();
    let path = "/orders";
    if (session?.role === "merchant") {
      // A merchant who hasn't created a shop yet has no orders to load.
      const me = mockStore.get().users.find((u) => u.id === session.userId);
      if (!me?.shopId) return;
      path = "/merchant/orders";
    } else if (session?.role === "admin") {
      path = "/admin/orders";
    }
    const orders = await api.get<Order[]>(path);
    mockStore.set({ orders });
    // Populate customer details into store.users so merchant/admin can render customer names
    mockStore.update((s) => {
      for (const o of orders) {
        const anyO = o as unknown as { customerId: string; customerName?: string; customerPhone?: string };
        if (anyO.customerId && !s.users.some(u => u.id === anyO.customerId)) {
          s.users.push({
            id: anyO.customerId,
            name: anyO.customerName || "Customer",
            email: "",
            phone: anyO.customerPhone || "",
            role: "customer",
            status: "active",
            createdAt: o.createdAt,
            avatarInitials: (anyO.customerName || "C").slice(0, 2).toUpperCase(),
          });
        }
      }
    });
  } catch (e) {
    console.warn("syncOrders failed:", e);
  }
}

export async function syncCurrentUser() {
  if (!hasTokens()) return;
  try {
    const user = await api.get<User>("/auth/me");
    mockStore.update((s) => {
      const idx = s.users.findIndex((u) => u.id === user.id);
      if (idx >= 0) s.users[idx] = user;
      else s.users.push(user);
    });
    setAuthSession({ userId: user.id, role: user.role });
    return user;
  } catch (e) {
    console.warn("syncCurrentUser failed:", e);
  }
}

/** Fetch all user-scoped data in parallel. */
export async function syncUserData() {
  await syncCurrentUser();
  await Promise.all([syncCart(), syncAddresses(), syncOrders()]);
}

/* ── Admin / Merchant data ───────────────────────────────────── */

export async function syncAdminUsers() {
  if (!hasTokens()) return;
  try {
    const users = await api.get<User[]>("/admin/users");
    mockStore.set({ users });
  } catch (e) {
    console.warn("syncAdminUsers failed:", e);
  }
}

export async function syncAllShops() {
  try {
    const shops = await api.get<Shop[]>("/shops?includePending=true");
    mockStore.set({ shops });
  } catch (e) {
    console.warn("syncAllShops failed:", e);
  }
}

export async function syncPayments() {
  if (!hasTokens()) return;
  try {
    const payments = await api.get<PaymentRecord[]>("/payments");
    mockStore.set({ payments });
  } catch (e) {
    console.warn("syncPayments failed:", e);
  }
}

export async function syncRefunds() {
  if (!hasTokens()) return;
  try {
    const refunds = await api.get<Refund[]>("/payments/refunds");
    mockStore.set({ refunds });
  } catch (e) {
    console.warn("syncRefunds failed:", e);
  }
}

/* ── Full sync (initial app load) ────────────────────────────── */

export async function syncAll() {
  await syncPublicData();
  if (hasTokens()) {
    await syncUserData();
  }
}
