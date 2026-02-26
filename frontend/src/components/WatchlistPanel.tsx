import { AlertTriangle, ChevronLeft, ChevronRight, Eye, Loader2, RefreshCw } from "lucide-react";
import { useBatchSentiment } from "../api/sentiment";
import type { WatchlistItem } from "../api/watchlist";
import MarketCard from "./MarketCard";

interface WatchlistPanelProps {
  items: WatchlistItem[];
  onRemove: (itemId: number) => void;
  isProcessing?: boolean;
  page: number;
  totalItems: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  error?: Error;
  onRetry?: () => void;
}

export default function WatchlistPanel({
  items,
  onRemove,
  isProcessing,
  page,
  totalItems,
  pageSize,
  onPageChange,
  error,
  onRetry,
}: WatchlistPanelProps) {
  const marketIds = items.map((w) => w.market_id);
  const { data: sentimentMap } = useBatchSentiment(marketIds);

  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const hasPrev = page > 0;
  const hasNext = page < totalPages - 1;

  return (
    <div>
      <div className="flex items-center gap-2 mb-4">
        <Eye size={16} className="text-accent" />
        <h2 className="text-sm font-semibold tracking-wider uppercase text-text-secondary">
          Watchlist
        </h2>
        <span className="text-xs text-text-muted">({totalItems})</span>
      </div>
      <div className="relative space-y-3 max-h-[calc(100vh-320px)] overflow-y-auto pr-1">
        {/* Processing overlay */}
        {isProcessing && items.length > 0 && (
          <div className="absolute inset-0 z-10 bg-black/50 backdrop-blur-[1px] rounded-lg flex items-center justify-center">
            <div className="flex items-center gap-2 px-4 py-2 rounded-md bg-surface border border-border">
              <Loader2 size={14} className="animate-spin text-accent" />
              <span className="text-sm text-text-primary font-medium">Processing...</span>
            </div>
          </div>
        )}
        {error ? (
          <div className="border border-red-500/20 rounded-lg p-6 text-center">
            <AlertTriangle size={20} className="text-red-400 mx-auto mb-2" />
            <p className="text-text-secondary text-sm mb-1">Failed to load watchlist</p>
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
        ) : totalItems === 0 ? (
          <div className="border border-dashed border-border rounded-lg p-8 text-center">
            <p className="text-text-muted text-sm">
              No markets watched yet. Click{" "}
              <span className="text-accent">+ Watch</span> on a market to track
              it.
            </p>
          </div>
        ) : (
          items.map((item) => (
            <MarketCard
              key={item.id}
              market={
                item.market || {
                  id: item.market_id,
                  question: item.market_id,
                }
              }
              isWatched
              onRemove={() => onRemove(item.id)}
              sentiment={sentimentMap?.[item.market_id] ?? null}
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
