// The mark is an "A" read as a price: the bone stroke is the climb, the flare stroke is what happens after you buy.
// Same geometry as public/icon.svg, src/app/icon.svg and src/app/apple-icon.png; change them together.
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="64 96 384 320" className={className} aria-hidden="true">
      <path fill="var(--color-fg)" d="M204 96h104L168 416H64z" />
      <path fill="var(--color-flare)" d="M323 130.3 448 416H344l-73-166.9z" />
    </svg>
  );
}
