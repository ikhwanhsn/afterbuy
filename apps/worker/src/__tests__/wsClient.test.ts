// Mock CoinGecko-style server to test the protocol flow. Messages here are synthetic test data.
import { afterEach, describe, expect, it } from "vitest";
import { WebSocketServer, type WebSocket } from "ws";
import type { RecordedLine } from "@afterbuy/core";
import { StreamManager } from "../wsClient";

let server: WebSocketServer | null = null;
afterEach(() => new Promise<void>((r) => (server ? server.close(() => r()) : r())));

function start(onConn: (ws: WebSocket, headers: Record<string, unknown>, received: unknown[]) => void) {
  return new Promise<number>((resolve) => {
    server = new WebSocketServer({ port: 0 }, () => resolve((server!.address() as { port: number }).port));
    server.on("connection", (ws, req) => {
      const received: unknown[] = [];
      ws.send(JSON.stringify({ code: 3000, message: "Connection established" }));
      ws.on("message", (b) => {
        const m = JSON.parse(b.toString());
        received.push(m);
        if (m.command === "subscribe") ws.send(JSON.stringify({ type: "confirm_subscription", identifier: m.identifier }));
        if (m.command === "message") ws.send(JSON.stringify({ code: 2000, message: "Subscription successful" }));
      });
      onConn(ws, req.headers, received);
    });
  });
}

const waitFor = async (fn: () => boolean, ms = 3000) => {
  const t = Date.now();
  while (!fn()) {
    if (Date.now() - t > ms) throw new Error("timeout");
    await new Promise((r) => setTimeout(r, 20));
  }
};

describe("StreamManager", () => {
  it("authenticates by header, subscribes, sets pools, and routes G5 data", async () => {
    let headers: Record<string, unknown> = {};
    let received: unknown[] = [];
    let sock: WebSocket | null = null;
    const port = await start((ws, h, r) => {
      headers = h;
      received = r;
      sock = ws;
    });
    const lines: RecordedLine[] = [];
    const mgr = new StreamManager({ url: `ws://127.0.0.1:${port}`, apiKey: "test-key", maxSockets: 2, poolsPerSocket: 100 }, (l) => lines.push(l), () => {});
    mgr.update(["PoolA", "PoolB"], ["PoolA"]);
    await waitFor(() => received.filter((m) => (m as { command: string }).command === "message").length >= 2);
    expect(headers["x-cg-pro-api-key"]).toBe("test-key");
    const setPools = received
      .filter((m) => (m as { command: string }).command === "message")
      .map((m) => ({ ch: JSON.parse((m as { identifier: string }).identifier).channel, data: JSON.parse((m as { data: string }).data) }));
    const stats = setPools.find((s) => s.ch === "OnchainPoolStats")!;
    expect(stats.data).toEqual({ "network_id:pool_addresses": ["solana:PoolA", "solana:PoolB"], action: "set_pools" });
    expect(setPools.find((s) => s.ch === "OnchainTrade")!.data["network_id:pool_addresses"]).toEqual(["solana:PoolA"]);

    sock!.send(JSON.stringify({ c: "G5", n: "solana", pa: "PoolA", m5: { b: 1, s: 2, by: 1, sl: 2, bvo: 10, svo: 20 }, t: 1 }));
    await waitFor(() => lines.length === 1);
    expect(lines[0]!.source).toBe("OnchainPoolStats");
    expect(mgr.poolState("PoolA")).toBe("live");

    mgr.update(["PoolB"], []);
    await waitFor(() => received.some((m) => (m as { data?: string }).data?.includes("unset_pools")));
    mgr.close();
  });

  it("reconnects after the server drops the connection", async () => {
    let conns = 0;
    const port = await start((ws) => {
      conns++;
      if (conns === 1) setTimeout(() => ws.terminate(), 50);
    });
    const mgr = new StreamManager({ url: `ws://127.0.0.1:${port}`, apiKey: "k", maxSockets: 1, poolsPerSocket: 100 }, () => {}, () => {});
    mgr.update(["P"], []);
    await waitFor(() => conns >= 2, 6000);
    mgr.close();
  }, 10_000);

  it("shards over sockets and reports overflow", async () => {
    const port = await start(() => {});
    const mgr = new StreamManager({ url: `ws://127.0.0.1:${port}`, apiKey: "k", maxSockets: 2, poolsPerSocket: 2 }, () => {}, () => {});
    const { overflow } = mgr.update(["a", "b", "c", "d", "e"], []);
    expect(mgr.shards.length).toBe(2);
    expect(overflow).toEqual(["e"]);
    expect(mgr.poolState("e")).toBe("degraded");
    mgr.close();
  });
});
