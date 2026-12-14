"use client";
import { useState } from "react";

export function TokenIcon({ src }: { src: string | null }) {
  const [broken, setBroken] = useState(false);
  if (!src || broken) return <span className="h-6 w-6 shrink-0 rounded-full bg-line" />;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt=""
      loading="lazy"
      className="h-6 w-6 shrink-0 rounded-full bg-line"
      onError={() => setBroken(true)}
      // An image that failed before hydration never fires onError.
      ref={(el) => {
        if (el?.complete && el.naturalWidth === 0) setBroken(true);
      }}
    />
  );
}
