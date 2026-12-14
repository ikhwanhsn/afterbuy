import { Attribution } from "@/components/Attribution";
import { ReplayPlayer } from "@/components/ReplayPlayer";
import { listRecordings } from "@/lib/recordings";

export const metadata = { title: "Replay · Afterbuy", description: "Real recorded CoinGecko stream data, replayed through the same detectors that run live." };
export const dynamic = "force-dynamic";

export default async function ReplayPage() {
  const recordings = await listRecordings();
  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-2xl space-y-3">
          <h1 className="display text-4xl md:text-5xl">Replay</h1>
          <p className="lede">Real recorded CoinGecko WebSocket and REST data, replayed through the same detectors Afterbuy runs live. Nothing here is simulated.</p>
        </div>
        <Attribution />
      </div>
      <ReplayPlayer recordings={recordings} />
    </div>
  );
}
