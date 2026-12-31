"use client";

import { useState } from "react";
import { ImageOff, Store } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * An image with a neutral placeholder when there is no picture (new shops and products often have none)
 * or the picture fails to load. Never shows a broken-image icon.
 */
export function ImageWithFallback({ src, alt, className, kind = "product" }: { src?: string | null; alt: string; className?: string; kind?: "product" | "shop" }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    const Icon = kind === "shop" ? Store : ImageOff;
    return (
      <div role="img" aria-label={alt || "No picture"} className={cn("flex items-center justify-center bg-muted text-muted-foreground", className)}>
        <Icon className="h-8 w-8 opacity-60" />
      </div>
    );
  }
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt={alt} className={className} onError={() => setFailed(true)} />;
}
