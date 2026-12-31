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

/**
 * A merchant's OWN shop products and stock (one shop, so small). Customers and admins never download the whole
 * catalogue: their pages fetch one page at a time (productService.browse / getProducts).
 */
export async function syncShopInventory() {
  const me = currentUser();
  if (!me || me.role !== "merchant" || !me.shopId) {
    mockStore.set({ catalog: [], listings: [] });
    return;
  }
  try {
    const rows = await api.get<{ listing: ShopListing; product: CatalogProduct }[]>(`/inventory?shopId=${encodeURIComponent(me.shopId)}`);
    mockStore.set({ listings: rows.map((r) => r.listing), catalog: rows.map((r) => r.product) });
  } catch (e) {
    console.warn("syncShopInventory failed:", e);
  }
}

function currentUser(): User | undefined {
  const session = getAuthSession();
  return session ? mockStore.get().users.find((u) => u.id === session.userId) : undefined;
}

/** Small public data needed on almost every screen: categories and shops. */
export async function syncPublicData() {
  await Promise.all([syncCategories(), syncShops()]);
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
  await Promise.all([syncCart(), syncAddresses(), syncOrders(), syncShopInventory()]);
}

/* ── Admin / Merchant data ───────────────────────────────────── */

export async function syncAdminUsers() {
  if (!hasTokens()) return;
  try {
    const users = await api.get<User[]>("/admin/users?limit=100");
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
