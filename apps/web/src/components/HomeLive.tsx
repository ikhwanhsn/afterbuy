"use client";
import Link from "next/link";
import type { ReactNode } from "react";
import type { LiveData } from "@/lib/live";
import { AlertRow, WatchStatus } from "./LiveBoard";
import { PoolField } from "./PoolField";
import { useLive } from "./useLive";

/** Hero and latest alerts share one live feed. */
export function HomeLive({ initial, children }: { initial: LiveData; children: ReactNode }) {
  const { data, stale } = useLive(initial);
  return (
    <>
      <div className="grid items-center gap-12 lg:min-h-[calc(100vh-19rem)] lg:grid-cols-[1.05fr_1fr] lg:gap-16">
        <section>{children}</section>
        <div className="space-y-3">
          <PoolField pools={data.pools} height={380} />
          <WatchStatus data={data} stale={stale} />
        </div>
      </div>
      <section className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <h2 className="title text-3xl">What it caught most recently</h2>
          <Link href="/live" className="link text-muted hover:text-fg">All alerts and how they turned out</Link>
        </div>
        {data.alerts.length ? (
          <ul className="panel grid divide-y divide-line lg:grid-cols-3 lg:divide-x lg:divide-y-0">
            {data.alerts.slice(0, 3).map((a) => <AlertRow key={a.id} a={a} now={Date.parse(data.serverTime)} />)}
          </ul>
        ) : (
          <p className="panel p-5 text-muted">No alerts yet. The pools are being watched.</p>
        )}
      </section>
    </>
  );
}
