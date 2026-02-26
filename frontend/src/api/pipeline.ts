import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiGet, apiPost } from "./client";
import type { Market } from "./markets";

export interface DiscoveryResult {
  run_id: string;
  status: string;
  markets_scanned: number;
  movers?: Market[];
  error?: string;
}

export interface PipelineStatus {
  running: boolean;
  scheduler_enabled: boolean;
  interval_hours: number;
  next_run?: string;
  last_run?: {
    id: string;
    mode: string;
    status: string;
    markets_scanned?: number;
    started_at?: string;
    completed_at?: string;
  };
}

export interface SchedulerActionResult {
  status: string;
  interval_hours?: number;
  next_run?: string;
  enabled?: boolean;
  reason?: string;
}

export function usePipelineStatus() {
  return useQuery<PipelineStatus>({
    queryKey: ["pipeline", "status"],
    queryFn: () => apiGet("/pipeline/status"),
    refetchInterval: 5000,
  });
}

export function useRunDiscovery() {
  const queryClient = useQueryClient();
  return useMutation<DiscoveryResult>({
    mutationFn: () =>
      apiPost("/pipeline/discover", { limit: 50, volume_min: 100000 }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["markets"] });
      queryClient.invalidateQueries({ queryKey: ["pipeline", "status"] });
      queryClient.invalidateQueries({ queryKey: ["briefing-latest"] });
      queryClient.invalidateQueries({ queryKey: ["watchlist"] });
      queryClient.invalidateQueries({ queryKey: ["sentiment-batch"] });
    },
  });
}

export interface EnrichResult {
  status: string;
  market_id: string;
  depth: {
    depth_bid_10pct: number | null;
    depth_ask_10pct: number | null;
    book_imbalance: number | null;
  };
  snapshots_captured: number;
}

export function useEnrichMarket() {
  const queryClient = useQueryClient();
  return useMutation<EnrichResult, Error, string>({
    mutationFn: (marketId: string) =>
      apiPost<EnrichResult>(`/pipeline/enrich/${marketId}`),
    onSuccess: (_data, marketId) => {
      queryClient.invalidateQueries({ queryKey: ["market", marketId] });
      queryClient.invalidateQueries({ queryKey: ["snapshots", marketId] });
      queryClient.invalidateQueries({ queryKey: ["watchlist"] });
    },
  });
}

export function useStartScheduler() {
  const queryClient = useQueryClient();
  return useMutation<SchedulerActionResult, Error, number | undefined>({
    mutationFn: (intervalHours) =>
      apiPost(
        "/pipeline/scheduler/start",
        intervalHours != null ? { interval_hours: intervalHours } : undefined,
      ),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["pipeline", "status"] });
    },
  });
}

export function useStopScheduler() {
  const queryClient = useQueryClient();
  return useMutation<SchedulerActionResult>({
    mutationFn: () => apiPost("/pipeline/scheduler/stop"),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["pipeline", "status"] });
    },
  });
}

export function useConfigureScheduler() {
  const queryClient = useQueryClient();
  return useMutation<SchedulerActionResult, Error, number>({
    mutationFn: (intervalHours) =>
      apiPost("/pipeline/scheduler/configure", {
        interval_hours: intervalHours,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["pipeline", "status"] });
    },
  });
}

export function useKillServer() {
  return useMutation<void>({
    mutationFn: () => apiPost("/pipeline/kill"),
  });
}
