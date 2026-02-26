import { AlertTriangle, ChevronLeft, ChevronRight, RefreshCw, TrendingUp } from "lucide-react";
import type { Market } from "../api/markets";
import { useBatchSentiment } from "../api/sentiment";
import MarketCard from "./MarketCard";

interface MoversPanelProps {
  markets: Market[];
  watchedIds: Set<string>;
  onWatch: (marketId: string) => void;
  addingId: string | null;
  page: number;
  totalItems: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  error?: Error;
  onRetry?: () => void;
}

export default function MoversPanel({
  markets,
  watchedIds,
  onWatch,
  addingId,
  page,
  totalItems,
  pageSize,
  onPageChange,
  error,
  onRetry,
}: MoversPanelProps) {
  const unwatched = markets.filter((m) => !watchedIds.has(m.id));
  const marketIds = unwatched.map((m) => m.id);
  const { data: sentimentMap } = useBatchSentiment(marketIds);

  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const hasPrev = page > 0;
  const hasNext = page < totalPages - 1;

  return (
    <div>
      <div className="flex items-center gap-2 mb-4">
        <TrendingUp size={16} className="text-accent" />
        <h2 className="text-sm font-semibold tracking-wider uppercase text-text-secondary">
          Movers
        </h2>
        <span className="text-xs text-text-muted">({totalItems})</span>
      </div>
      <div className="space-y-3 max-h-[calc(100vh-320px)] overflow-y-auto pr-1">
        {error ? (
          <div className="border border-red-500/20 rounded-lg p-6 text-center">
            <AlertTriangle size={20} className="text-red-400 mx-auto mb-2" />
            <p className="text-text-secondary text-sm mb-1">Failed to load markets</p>
            <p className="text-text-muted text-xs font-mono mb-3">{error.message}</p>
            {onRetry && (
              <button
                onClick={onRetry}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded bg-surface border border-border text-text-secondary hover:text-text-primary transition-colors"
              >
                <RefreshCw size={12} />
                Retry
              </button>
            )}
          </div>
        ) : unwatched.length === 0 ? (
          <p className="text-text-muted text-sm py-8 text-center">
            {totalItems === 0
              ? "No markets discovered yet."
              : "All markets on this page are in your watchlist."}
          </p>
        ) : (
          unwatched.map((market) => (
            <MarketCard
              key={market.id}
              market={market}
              onWatch={() => onWatch(market.id)}
              isAdding={addingId === market.id}
              sentiment={sentimentMap?.[market.id] ?? null}
            />
          ))
        )}
      </div>
      {totalPages > 1 && (
        <div className="flex items-center justify-between mt-3 pt-3 border-t border-border">
          <button
            onClick={() => onPageChange(page - 1)}
            disabled={!hasPrev}
            className="flex items-center gap-1 px-2 py-1 text-xs rounded text-text-muted hover:text-text-primary disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
          >
            <ChevronLeft size={12} />
            Prev
          </button>
          <span className="text-xs text-text-muted">
            {page + 1} / {totalPages}
          </span>
          <button
            onClick={() => onPageChange(page + 1)}
            disabled={!hasNext}
            className="flex items-center gap-1 px-2 py-1 text-xs rounded text-text-muted hover:text-text-primary disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
          >
            Next
            <ChevronRight size={12} />
          </button>
        </div>
      )}
    </div>
  );
}
