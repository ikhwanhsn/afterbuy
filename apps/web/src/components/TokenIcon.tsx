"use client";
import { useState } from "react";

export function TokenIcon({ src, label }: { src: string | null; label?: string | null }) {
  const [broken, setBroken] = useState(false);
  if (!src || broken) return <span aria-hidden className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-edge bg-raised text-xs font-medium text-muted">{label?.[0]?.toUpperCase() ?? "?"}</span>;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt=""
      loading="lazy"
      className="h-7 w-7 shrink-0 rounded-full bg-raised"
      onError={() => setBroken(true)}
      // An image that failed before hydration never fires onError.
      ref={(el) => {
        if (el?.complete && el.naturalWidth === 0) setBroken(true);
      }}
    />
  );
}
