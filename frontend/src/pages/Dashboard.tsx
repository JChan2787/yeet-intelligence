import { useState } from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { useMarkets } from "../api/markets";
import { usePipelineStatus, useRunDiscovery } from "../api/pipeline";
import { useAddToWatchlist, useRemoveFromWatchlist, useWatchlist } from "../api/watchlist";
import BriefingPanel from "../components/BriefingPanel";
import EmptyState from "../components/EmptyState";
import MoversPanel from "../components/MoversPanel";
import SchedulerPanel from "../components/SchedulerPanel";
import WatchlistPanel from "../components/WatchlistPanel";

const PAGE_SIZE = 10;

export default function Dashboard() {
  const [moversPage, setMoversPage] = useState(0);
  const [watchlistPage, setWatchlistPage] = useState(0);

  const {
    data: marketsData,
    isLoading: marketsLoading,
    error: marketsError,
    refetch: refetchMarkets,
  } = useMarkets(PAGE_SIZE, moversPage * PAGE_SIZE);
  const { data: watchlist, error: watchlistError, refetch: refetchWatchlist } = useWatchlist();
  const { data: pipelineStatus } = usePipelineStatus();
  const discovery = useRunDiscovery();
  const addToWatchlist = useAddToWatchlist();
  const removeFromWatchlist = useRemoveFromWatchlist();
  const [addingId, setAddingId] = useState<string | null>(null);

  const markets = marketsData?.items || [];
  const marketsTotal = marketsData?.total || 0;
  const hasData = markets.length > 0 || marketsTotal > 0;

  const allWatchlistItems = watchlist || [];
  const watchedIds = new Set(allWatchlistItems.map((w) => w.market_id));

  // Client-side pagination for watchlist
  const watchlistTotal = allWatchlistItems.length;
  const watchlistSlice = allWatchlistItems.slice(
    watchlistPage * PAGE_SIZE,
    (watchlistPage + 1) * PAGE_SIZE,
  );

  function handleDiscovery() {
    discovery.mutate();
  }

  function handleWatch(marketId: string) {
    setAddingId(marketId);
    addToWatchlist.mutate(marketId, {
      onSettled: () => setAddingId(null),
    });
  }

  function handleRemove(itemId: number) {
    removeFromWatchlist.mutate(itemId);
  }

  // API unreachable — both queries failed
  if (marketsError && watchlistError && !marketsLoading) {
    return (
      <div className="flex flex-col items-center justify-center h-[70vh] text-center px-4">
        <div className="w-16 h-16 rounded-full bg-red-500/10 flex items-center justify-center mb-6">
          <AlertTriangle size={28} className="text-red-400" />
        </div>
        <h2 className="text-xl font-bold text-text-primary mb-3">
          Backend unreachable
        </h2>
        <p className="text-text-secondary mb-2 max-w-md">
          Could not connect to the API. Make sure the backend is running.
        </p>
        <p className="text-text-muted text-xs mb-8 font-mono">
          {marketsError.message}
        </p>
        <button
          onClick={() => { refetchMarkets(); refetchWatchlist(); }}
          className="px-6 py-2.5 bg-accent hover:bg-accent-dark text-white font-semibold rounded-lg transition-colors flex items-center gap-2"
        >
          <RefreshCw size={16} />
          Retry
        </button>
      </div>
    );
  }

  if (!hasData && !marketsLoading) {
    return (
      <EmptyState
        onLaunchDiscovery={handleDiscovery}
        isLoading={discovery.isPending}
      />
    );
  }

  if (marketsLoading) {
    return (
      <div className="flex items-center justify-center h-[70vh]">
        <div className="text-text-muted">Loading...</div>
      </div>
    );
  }

  return (
    <div className="p-6 space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <MoversPanel
          markets={markets}
          watchedIds={watchedIds}
          onWatch={handleWatch}
          addingId={addingId}
          page={moversPage}
          totalItems={marketsTotal}
          pageSize={PAGE_SIZE}
          onPageChange={setMoversPage}
          error={marketsError ?? undefined}
          onRetry={refetchMarkets}
        />
        <WatchlistPanel
          items={watchlistSlice}
          onRemove={handleRemove}
          isProcessing={pipelineStatus?.running || discovery.isPending}
          page={watchlistPage}
          totalItems={watchlistTotal}
          pageSize={PAGE_SIZE}
          onPageChange={setWatchlistPage}
          error={watchlistError ?? undefined}
          onRetry={refetchWatchlist}
        />
      </div>
      <BriefingPanel />
      <SchedulerPanel />
    </div>
  );
}
