"use client";

import { useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { LayoutDashboard, ShoppingBag, Package, Boxes, Store, TrendingUp, Settings, ClipboardCheck, RotateCcw } from "lucide-react";
import { OpsShell, type NavItem } from "@/components/ops/ops-shell";
import { PortalGuard } from "@/components/shared/portal-guard";
import { useAuth } from "@/hooks/use-auth";
import { useStoreSnapshot } from "@/hooks/use-async";
import { syncOrders } from "@/services/sync";

const merchantNavItems: NavItem[] = [
  { href: "/merchant", label: "Dashboard", icon: <LayoutDashboard className="h-4 w-4" /> },
  { href: "/merchant/orders", label: "Orders", icon: <ShoppingBag className="h-4 w-4" /> },
  { href: "/merchant/products", label: "Products", icon: <Package className="h-4 w-4" /> },
  { href: "/merchant/inventory", label: "Inventory", icon: <Boxes className="h-4 w-4" /> },
  { href: "/merchant/refunds", label: "Refunds", icon: <RotateCcw className="h-4 w-4" /> },
  { href: "/merchant/shop", label: "Shop Profile", icon: <Store className="h-4 w-4" /> },
  { href: "/merchant/onboarding", label: "Shop Setup & UPI", icon: <ClipboardCheck className="h-4 w-4" /> },
  { href: "/merchant/earnings", label: "Earnings", icon: <TrendingUp className="h-4 w-4" /> },
  { href: "/merchant/settings", label: "Settings", icon: <Settings className="h-4 w-4" /> },
];

/** Pages reachable without being signed in as a merchant. */
const PUBLIC_PATHS = ["/merchant/login", "/merchant/register"];

const BANNERS: Record<string, string> = {
  draft: "Your shop isn't live yet. Upload your documents and submit it for review.",
  pending: "Your shop is under review. Customers will see it once an admin approves it.",
  rejected: "Your shop application needs changes before it can go live.",
  suspended: "Your shop is suspended and hidden from customers.",
};

/** A merchant without a shop goes to setup; a shop that isn't live shows a status banner everywhere. */
function ShopGate({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const store = useStoreSnapshot();
  const pathname = usePathname();
  const router = useRouter();
  const onSetup = pathname === "/merchant/onboarding";
  const needsShop = Boolean(user && user.role === "merchant" && !user.shopId);

  useEffect(() => {
    if (needsShop && !onSetup) router.replace("/merchant/onboarding");
  }, [needsShop, onSetup, router]);

  if (needsShop && !onSetup) return <div className="p-10 text-sm text-muted-foreground">Opening shop setup…</div>;

  const shop = store.shops.find((s) => s.id === user?.shopId);
  const banner = shop && shop.status !== "active" && !onSetup ? BANNERS[shop.status] : null;
  return (
    <>
      {banner ? (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          <span>{banner}</span>
          <Link href="/merchant/onboarding" className="font-medium underline">Open shop setup</Link>
        </div>
      ) : null}
      {children}
    </>
  );
}

export default function MerchantLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isPublic = PUBLIC_PATHS.includes(pathname);

  useEffect(() => {
    if (!isPublic) {
      void syncOrders();
      const interval = setInterval(() => {
        void syncOrders();
      }, 4000);
      return () => clearInterval(interval);
    }
  }, [isPublic]);

  if (isPublic) {
    return <div className="theme-merchant min-h-screen bg-background text-foreground">{children}</div>;
  }

  return (
    <div className="theme-merchant min-h-screen bg-background text-foreground">
      <PortalGuard allow={["merchant"]}>
        <OpsShell homeHref="/merchant" brand="Merchant Hub" items={merchantNavItems}>
          <ShopGate>{children}</ShopGate>
        </OpsShell>
      </PortalGuard>
    </div>
  );
}
