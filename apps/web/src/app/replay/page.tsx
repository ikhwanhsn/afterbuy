import { Attribution } from "@/components/Attribution";
import { ReplayPlayer } from "@/components/ReplayPlayer";
import { listRecordings } from "@/lib/recordings";

export const metadata = { title: "Replay · Afterbuy", description: "Real recorded CoinGecko stream data, replayed through the same detectors that run live." };
export const dynamic = "force-dynamic";

export default async function ReplayPage() {
  const recordings = await listRecordings();
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold">Replay</h1>
          <p className="text-sm text-muted">Real recorded CoinGecko WebSocket and REST data, replayed through the same detectors Afterbuy runs live. Nothing here is simulated.</p>
        </div>
        <Attribution />
      </div>
      <ReplayPlayer recordings={recordings} />
    </div>
  );
}
