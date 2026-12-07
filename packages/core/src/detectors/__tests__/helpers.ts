// Synthetic test inputs. These exist only to unit-test the math; they are never shown as real incidents.
import type { PoolStatsWindow } from "../../coingecko/ws-types";
import type { EvidenceRef } from "../../types";

export const ref = (id: string, at = 0): EvidenceRef => ({ id, kind: "ws", source: "test", at: new Date(at).toISOString() });
export const win = (p: Partial<PoolStatsWindow>): PoolStatsWindow => ({ b: 0, s: 0, by: 0, sl: 0, bvo: 0, svo: 0, ...p });
