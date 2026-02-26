import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiDelete, apiGet, apiPatch, apiPost } from "./client";
import type { Market } from "./markets";

export interface WatchlistItem {
  id: number;
  market_id: string;
  added_at: string;
  notes?: string;
  alert_threshold: number;
  last_price?: number;
  last_checked?: string;
  market?: Market;
}

export function useWatchlist() {
  return useQuery<WatchlistItem[]>({
    queryKey: ["watchlist"],
    queryFn: () => apiGet("/watchlist/"),
  });
}

export function useAddToWatchlist() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (marketId: string) =>
      apiPost("/watchlist/", { market_id: marketId }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["watchlist"] });
    },
  });
}

export function useRemoveFromWatchlist() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (itemId: number) => apiDelete(`/watchlist/${itemId}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["watchlist"] });
    },
  });
}

export function useUpdateWatchlistItem() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      itemId,
      ...body
    }: {
      itemId: number;
      notes?: string | null;
      alert_threshold?: number | null;
    }) => apiPatch(`/watchlist/${itemId}`, body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["watchlist"] });
    },
  });
}
