import { ATTRIBUTION_TEXT, ATTRIBUTION_URL } from "@afterbuy/core";

export function Attribution({ className = "" }: { className?: string }) {
  return (
    <a href={`${ATTRIBUTION_URL}?utm_source=afterbuy&utm_medium=referral`} target="_blank" rel="noreferrer" className={`text-xs text-muted hover:text-white ${className}`}>
      {ATTRIBUTION_TEXT}
    </a>
  );
}
