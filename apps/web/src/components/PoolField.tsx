"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { fmtUsd, truncateAddress } from "@afterbuy/core";
import type { LivePool } from "@/lib/live";

const BONE = [211, 204, 191];
const FLARE = [255, 97, 39];

/** Deterministic noise, so the idle texture is the same on every draw. */
function noise(x: number, y: number) {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return n - Math.floor(n);
}

/**
 * One column per watched pool, drawn from its last five minutes on the CoinGecko stream:
 * bought volume grows up from the middle, sold volume grows down.
 */
export function PoolField({ pools, height = 400, className = "" }: { pools: LivePool[]; height?: number; className?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [hover, setHover] = useState<number | null>(null);

  // Busiest pool in the middle, quieter ones towards the edges.
  const cols = useMemo(() => {
    const out: LivePool[] = [];
    pools.forEach((p, i) => (i % 2 ? out.unshift(p) : out.push(p)));
    return out;
  }, [pools]);
  const state = useRef({ cols, hover, heights: new Map<string, [number, number]>() });
  state.current.cols = cols;
  state.current.hover = hover;

  useEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext("2d");
    if (!el || !ctx) return;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    let last = 0;
    let visible = true;
    const io = new IntersectionObserver(([e]) => (visible = !!e?.isIntersecting));
    io.observe(el);

    const draw = (t: number) => {
      raf = requestAnimationFrame(draw);
      if (!visible || t - last < 40) return;
      last = t;
      const { cols, hover, heights } = state.current;
      const dpr = Math.min(devicePixelRatio || 1, 2);
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (el.width !== Math.round(w * dpr) || el.height !== Math.round(h * dpr)) {
        el.width = Math.round(w * dpr);
        el.height = Math.round(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const n = Math.max(cols.length, 1);
      const step = w / n;
      // Wide charts split each column into several cells so the cells stay small.
      const sub = Math.max(1, Math.round(step / 11));
      const cell = step / sub;
      const gap = cell > 7 ? 2 : 1;
      const half = Math.max(4, Math.ceil(h / cell / 2));
      const mid = h / 2;
      const max = Math.max(1, ...cols.flatMap((p) => [p.m5?.bvo ?? 0, p.m5?.svo ?? 0]));
      const cells = (usd: number | null | undefined) => (usd ? Math.max(1, Math.sqrt(usd / max) * (half - 2)) : 0);
      const beat = still ? 0 : Math.floor(t / 420);

      cols.forEach((p, i) => {
        const goal: [number, number] = [cells(p.m5?.bvo), cells(p.m5?.svo)];
        const now = heights.get(p.address) ?? [0, 0];
        const k = still ? 1 : 0.09;
        now[0] += (goal[0] - now[0]) * k;
        now[1] += (goal[1] - now[1]) * k;
        heights.set(p.address, now);
        for (let r = 0; r < half; r++) {
          for (const up of [true, false]) {
            const size = up ? now[0] : now[1];
            const fill = Math.min(1, Math.max(0, size - r));
            const idle = 0.035 + noise(i + (up ? 0 : 91), r + (noise(i, r) > 0.8 ? beat : 0)) * 0.075;
            const c = up || fill === 0 ? BONE : FLARE;
            const dim = hover != null && hover !== i ? 0.4 : 1;
            const a = fill > 0 ? (0.55 + 0.45 * (1 - r / half) * fill) * Math.max(fill, 0.25) * dim : hover === i ? 0.16 : idle;
            ctx.fillStyle = `rgba(${c[0]},${c[1]},${c[2]},${a})`;
            const y = up ? mid - (r + 1) * cell + gap / 2 : mid + r * cell + gap / 2;
            for (let k = 0; k < sub; k++) ctx.fillRect(i * step + k * cell + gap / 2, y, cell - gap, cell - gap);
          }
        }
      });
    };
    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
    };
  }, []);

  const net = (p: LivePool) => (p.m5?.svo ?? 0) - (p.m5?.bvo ?? 0);
  const top = pools.filter((p) => p.m5).sort((a, b) => net(b) - net(a))[0];
  const shown = hover != null ? cols[hover] : top && net(top) > 0 ? top : undefined;
  return (
    <figure className={`panel ${className}`}>
      <canvas
        ref={canvas}
        role="img"
        aria-label={`Bought and sold volume over the last five minutes in ${pools.length} watched pools`}
        className="block w-full cursor-crosshair"
        style={{ height }}
        onPointerMove={(e) => {
          const b = e.currentTarget.getBoundingClientRect();
          setHover(Math.min(cols.length - 1, Math.max(0, Math.floor(((e.clientX - b.left) / b.width) * cols.length))));
        }}
        onPointerLeave={() => setHover(null)}
      />
      <figcaption className="space-y-1 border-t border-line px-5 py-3.5 text-sm">
        <div className="flex min-h-6 flex-wrap items-baseline justify-between gap-x-4">
          {shown ? (
            <>
              <span><span className="text-muted">{hover != null ? "Pool" : "Most net selling"}</span> <span className="font-medium">{shown.symbol ?? truncateAddress(shown.address)}</span></span>
              <span className="tabular text-[13px]"><span className="text-buy">{fmtUsd(shown.m5?.bvo)} bought</span> <span className="text-sell">{fmtUsd(shown.m5?.svo)} sold</span></span>
            </>
          ) : (
            <span className="text-muted">{pools.length ? "Buyers are ahead in every pool right now" : "Waiting for pool data"}</span>
          )}
        </div>
        <p className="text-xs text-faint">One column per pool, last 5 minutes. Bought above the middle, sold below. Square-root scale.</p>
      </figcaption>
    </figure>
  );
}
