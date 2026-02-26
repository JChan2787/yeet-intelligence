import { useQuery } from "@tanstack/react-query";
import { apiGet } from "./client";

export interface MarketPrices {
  yes: number;
  no: number;
}

export interface Market {
  id: string;
  slug?: string;
  question: string;
  category?: string;
  description?: string;
  volume?: number;
  volume_24h?: number;
  volume_1w?: number;
  volume_1m?: number;
  liquidity?: number;
  spread?: number;
  best_bid?: number;
  best_ask?: number;
  last_trade_price?: number;
  price_change_24h?: number;
  price_change_1w?: number;
  price_change_1m?: number;
  depth_bid_10pct?: number;
  depth_ask_10pct?: number;
  book_imbalance?: number;
  parsed_prices?: MarketPrices;
  clob_token_ids?: { yes: string; no: string };
  end_date?: string;
  image_url?: string;
  active?: boolean;
  last_updated?: string;
  // Raw fields from live API
  outcomePrices?: string;
  volume24hr?: number;
  volumeClob24hr?: number;
}

export interface PaginatedMarkets {
  items: Market[];
  total: number;
}

export function useMarkets(limit = 10, offset = 0) {
  return useQuery<PaginatedMarkets>({
    queryKey: ["markets", limit, offset],
    queryFn: () =>
      apiGet("/markets/", { limit: String(limit), offset: String(offset) }),
  });
}

export function useMarket(id: string | undefined) {
  return useQuery<Market>({
    queryKey: ["market", id],
    queryFn: () => apiGet(`/markets/${id}`),
    enabled: !!id,
  });
}

export interface PriceHistoryPoint {
  t: number;
  p: number;
}

export function usePriceHistory(
  clobTokenId: string | undefined,
  interval = "1w",
  fidelity = 60,
) {
  return useQuery<{ history: PriceHistoryPoint[] }>({
    queryKey: ["price-history", clobTokenId, interval, fidelity],
    queryFn: () =>
      apiGet(`/markets/price-history/${clobTokenId}`, {
        interval,
        fidelity: String(fidelity),
      }),
    enabled: !!clobTokenId,
  });
}

export function useSearchMarkets(query: string) {
  return useQuery<Market[]>({
    queryKey: ["markets", "search", query],
    queryFn: () => apiGet("/markets/search", { query }),
    enabled: query.length >= 2,
  });
}
