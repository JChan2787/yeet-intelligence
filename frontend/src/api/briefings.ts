import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiGet, apiPost } from "./client";

export interface Briefing {
  id: number;
  briefing_type: string;
  content_json: {
    generated_at: string;
    sections: string[];
    [key: string]: unknown;
  } | null;
  content_markdown: string | null;
  run_id: string | null;
  created_at: string | null;
}

export function useLatestBriefing() {
  return useQuery<Briefing | null>({
    queryKey: ["briefing-latest"],
    queryFn: () => apiGet("/briefings/latest"),
    staleTime: 60 * 1000,
  });
}

export function useBriefings(limit = 10) {
  return useQuery<Briefing[]>({
    queryKey: ["briefings", limit],
    queryFn: () => apiGet("/briefings/", { limit: String(limit) }),
    staleTime: 60 * 1000,
  });
}

export function useComposeBriefing() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => apiPost<Briefing>("/briefings/compose"),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["briefing-latest"] });
      qc.invalidateQueries({ queryKey: ["briefings"] });
    },
  });
}
