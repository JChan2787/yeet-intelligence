import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiGet, apiPost } from "./client";

export interface SentimentResult {
  id: number;
  market_id: string;
  sentiment_summary: string;
  divergence_note: string | null;
  analysis_text: string | null;
  citations: string | null;
  sources_used: number | null;
  timeframe: string | null;
  created_at: string | null;
}

export type BatchSentimentMap = Record<string, SentimentResult>;

export function useMarketSentiment(marketId: string | undefined) {
  return useQuery({
    queryKey: ["sentiment", marketId],
    queryFn: () => apiGet<SentimentResult | null>(`/sentiment/market/${marketId}`),
    enabled: !!marketId,
    staleTime: 5 * 60 * 1000,
  });
}

export function useBatchSentiment(marketIds: string[]) {
  const ids = marketIds.join(",");
  return useQuery({
    queryKey: ["sentiment-batch", ids],
    queryFn: () => apiGet<BatchSentimentMap>(`/sentiment/batch`, { market_ids: ids }),
    enabled: marketIds.length > 0,
    staleTime: 5 * 60 * 1000,
  });
}

export function useSentimentHistory(marketId: string | undefined) {
  return useQuery<SentimentResult[]>({
    queryKey: ["sentiment-history", marketId],
    queryFn: () => apiGet(`/sentiment/market/${marketId}/history`),
    enabled: !!marketId,
  });
}

export function useAnalyzeSentiment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (marketId: string) =>
      apiPost<SentimentResult>(`/sentiment/analyze/${marketId}`),
    onSuccess: (_data, marketId) => {
      qc.invalidateQueries({ queryKey: ["sentiment", marketId] });
      qc.invalidateQueries({ queryKey: ["sentiment-batch"] });
    },
  });
}
