import { useQuery } from "@tanstack/react-query";
import { apiGet } from "./client";

export interface SnapshotData {
  id: number;
  market_id: string;
  price: number;
  volume: number | null;
  volume_24h: number | null;
  liquidity: number | null;
  spread: number | null;
  best_bid: number | null;
  best_ask: number | null;
  depth_bid_10pct: number | null;
  depth_ask_10pct: number | null;
  book_imbalance: number | null;
  captured_at: string | null;
}

export function useSnapshots(marketId: string | undefined) {
  return useQuery<SnapshotData[]>({
    queryKey: ["snapshots", marketId],
    queryFn: () => apiGet(`/snapshots/${marketId}`),
    enabled: !!marketId,
  });
}
