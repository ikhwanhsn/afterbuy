"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LogoMark } from "./Logo";

const links = [
  ["/live", "Live", "Live"],
  ["/check", "Check a wallet", "Check"],
  ["/replay", "Replay", "Replay"],
  ["/roadmap", "Roadmap", "Roadmap"],
] as const;

export function Nav() {
  const path = usePathname();
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-bg/90 backdrop-blur">
      <nav className="shell flex h-16 items-center gap-3 sm:gap-8" aria-label="Main">
        <Link href="/" className="flex items-center gap-2.5 text-xl font-semibold tracking-[-0.035em]" aria-label="Afterbuy home">
          <LogoMark className="h-[22px] w-auto" />
          <span className="hidden min-[470px]:inline">Afterbuy</span>
        </Link>
        <div className="flex h-full flex-1 items-center justify-center gap-3 text-[13px] sm:justify-start sm:gap-5 sm:text-sm md:gap-6">
          {links.map(([href, label, short]) => {
            const on = path === href;
            return (
              <Link
                key={href}
                href={href}
                aria-current={on ? "page" : undefined}
                className={`h-full items-center border-b-2 pt-0.5 transition-colors ${href === "/roadmap" ? "hidden min-[375px]:flex" : "flex"} ${on ? "border-flare text-fg" : "border-transparent text-muted hover:text-fg"}`}
              >
                <span className="hidden sm:inline">{label}</span>
                <span className="sm:hidden">{short}</span>
              </Link>
            );
          })}
        </div>
        <Link href="/dashboard" className="btn btn-sm btn-primary">My tokens</Link>
      </nav>
    </header>
  );
}
