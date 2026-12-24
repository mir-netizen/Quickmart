"use client";

import { useEffect, useState } from "react";
import { fetchFileUrl } from "@/lib/api-client";
import { Button } from "@/components/ui/button";

/** Load a protected file (with the user's token) as an object URL; revoked automatically. */
export function useSecureFileUrl(path: string | null) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!path) return;
    let objectUrl: string | null = null;
    let cancelled = false;
    setFailed(false);
    fetchFileUrl(path)
      .then((u) => { if (cancelled) URL.revokeObjectURL(u); else { objectUrl = u; setUrl(u); } })
      .catch(() => { if (!cancelled) setFailed(true); });
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      setUrl(null);
    };
  }, [path]);
  return { url, failed };
}

export function SecureImage({ path, alt, className }: { path: string | null; alt: string; className?: string }) {
  const { url, failed } = useSecureFileUrl(path);
  if (failed) return <p className="text-xs text-muted-foreground">Image unavailable</p>;
  if (!url) return <div className={`animate-pulse rounded-lg bg-muted ${className ?? ""}`} />;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={url} alt={alt} className={className} />;
}

/** Opens a protected document in a new tab. */
export function SecureFileButton({ path, label = "View file" }: { path: string; label?: string }) {
  const [busy, setBusy] = useState(false);
  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      disabled={busy}
      onClick={async () => {
        // Open the tab synchronously (popup blockers), then point it at the file.
        const tab = window.open("", "_blank");
        setBusy(true);
        try {
          const url = await fetchFileUrl(path);
          if (tab) tab.location.href = url;
          setTimeout(() => URL.revokeObjectURL(url), 60_000);
        } catch {
          tab?.close();
        } finally {
          setBusy(false);
        }
      }}
    >
      {busy ? "Opening..." : label}
    </Button>
  );
}
