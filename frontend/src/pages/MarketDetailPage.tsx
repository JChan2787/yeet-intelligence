import { useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Eye,
  EyeOff,
  Loader2,
  MessageCircle,
  RefreshCw,
  Save,
  Sparkles,
  TrendingUp,
  Zap,
} from "lucide-react";
import Markdown from "react-markdown";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";
import { useMarket, usePriceHistory } from "../api/markets";
import { useEnrichMarket } from "../api/pipeline";
import { useMarketSentiment, useAnalyzeSentiment, useSentimentHistory } from "../api/sentiment";
import { useSnapshots } from "../api/snapshots";
import {
  useWatchlist,
  useAddToWatchlist,
  useRemoveFromWatchlist,
  useUpdateWatchlistItem,
} from "../api/watchlist";

function formatVolume(v: number | undefined): string {
  if (!v) return "$0";
  if (v >= 1_000_000) return `$${(v / 1_000_000).toFixed(1)}M`;
  if (v >= 1_000) return `$${(v / 1_000).toFixed(0)}K`;
  return `$${v.toFixed(0)}`;
}

function formatEndDate(raw: string | undefined): string | null {
  if (!raw) return null;
  try {
    const d = new Date(raw);
    if (isNaN(d.getTime())) return null;
    return d.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  } catch {
    return null;
  }
}

function getVibeColor(summary: string): string {
  const lower = summary.toLowerCase();
  if (lower.includes("bullish") || lower.includes("optimistic") || lower.includes("confident"))
    return "text-green-400";
  if (lower.includes("bearish") || lower.includes("pessimistic") || lower.includes("negative"))
    return "text-red-400";
  if (lower.includes("skeptic") || lower.includes("mixed") || lower.includes("heated") || lower.includes("uncertain"))
    return "text-yellow-400";
  return "text-text-muted";
}

function parseCitations(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((u: unknown) => typeof u === "string") : [];
  } catch {
    return [];
  }
}

function citationHostname(url: string): string {
  try {
    return new URL(url).hostname.replace("www.", "");
  } catch {
    return url;
  }
}

function formatChartDate(ts: number): string {
  const d = new Date(ts * 1000);
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function formatChartDateTime(ts: number): string {
  const d = new Date(ts * 1000);
  return d.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function formatSnapshotDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}

function formatSnapshotDateTime(iso: string): string {
  return new Date(iso).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export default function MarketDetailPage() {
  const { marketId } = useParams<{ marketId: string }>();
  const navigate = useNavigate();
  const { data: market, isLoading, error } = useMarket(marketId);

  // Sentiment
  const { data: sentiment, isLoading: sentimentLoading } = useMarketSentiment(marketId);
  const analyzeMutation = useAnalyzeSentiment();
  const isAnalyzing = analyzeMutation.isPending;

  // Watchlist
  const { data: watchlist } = useWatchlist();
  const addToWatchlist = useAddToWatchlist();
  const removeFromWatchlist = useRemoveFromWatchlist();
  const updateWatchlistItem = useUpdateWatchlistItem();

  // Enrichment
  const enrichMutation = useEnrichMarket();
  const isEnriching = enrichMutation.isPending;

  // Charts
  const { data: priceHistory, isLoading: priceLoading } = usePriceHistory(
    market?.clob_token_ids?.yes,
  );
  const { data: snapshots, isLoading: snapshotsLoading } = useSnapshots(marketId);
  const { data: sentimentHistory } = useSentimentHistory(marketId);

  // Sentiment timeline expand state
  const [expandedSentiment, setExpandedSentiment] = useState<number | null>(null);

  const watchlistItem = watchlist?.find((w) => w.market_id === marketId);
  const isWatched = !!watchlistItem;

  // Alert threshold editor
  const [editingThreshold, setEditingThreshold] = useState(false);
  const [thresholdValue, setThresholdValue] = useState("");

  function handleAnalyze() {
    if (marketId) analyzeMutation.mutate(marketId);
  }

  function handleEnrich() {
    if (marketId) enrichMutation.mutate(marketId);
  }

  function handleToggleWatch() {
    if (!marketId) return;
    if (isWatched && watchlistItem) {
      removeFromWatchlist.mutate(watchlistItem.id);
    } else {
      addToWatchlist.mutate(marketId);
    }
  }

  function handleEditThreshold() {
    if (watchlistItem) {
      setThresholdValue(String(Math.round(watchlistItem.alert_threshold * 100)));
      setEditingThreshold(true);
    }
  }

  function handleSaveThreshold() {
    if (!watchlistItem) return;
    const parsed = parseFloat(thresholdValue);
    if (!isNaN(parsed) && parsed >= 0 && parsed <= 100) {
      updateWatchlistItem.mutate({
        itemId: watchlistItem.id,
        alert_threshold: parsed / 100,
      });
    }
    setEditingThreshold(false);
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-[70vh]">
        <Loader2 size={24} className="animate-spin text-accent" />
      </div>
    );
  }

  if (error || !market) {
    return (
      <div className="p-6">
        <button
          onClick={() => navigate("/")}
          className="flex items-center gap-2 text-sm text-text-muted hover:text-text-primary transition-colors mb-6"
        >
          <ArrowLeft size={16} />
          Back to Dashboard
        </button>
        <div className="text-center py-12">
          <p className="text-text-muted">Market not found.</p>
        </div>
      </div>
    );
  }

  const prices = market.parsed_prices ?? { yes: 0, no: 0 };
  const yesPercent = Math.round(prices.yes * 100);
  const noPercent = Math.round(prices.no * 100);
  const endDate = formatEndDate(market.end_date);
  const resolved = market.active === false;
  const citations = sentiment ? parseCitations(sentiment.citations) : [];

  return (
    <div className="p-6 max-w-5xl mx-auto">
      {/* Back button */}
      <button
        onClick={() => navigate("/")}
        className="flex items-center gap-2 text-sm text-text-muted hover:text-text-primary transition-colors mb-6"
      >
        <ArrowLeft size={16} />
        Back to Dashboard
      </button>

      {/* Market header */}
      <div className="flex items-start gap-4 mb-6">
        {market.image_url && (
          <img
            src={market.image_url}
            alt=""
            className="w-16 h-16 rounded-lg object-cover flex-shrink-0"
          />
        )}
        <div className="flex-1 min-w-0">
          <h1 className="text-2xl font-bold text-text-primary leading-tight">
            {market.question}
          </h1>
          <div className="flex items-center gap-3 mt-2">
            {market.category && (
              <span className="text-xs bg-accent/10 text-accent rounded px-2 py-0.5">
                {market.category}
              </span>
            )}
            {resolved && (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-positive bg-positive/10 rounded px-2 py-0.5">
                <CheckCircle2 size={10} />
                Resolved
              </span>
            )}
            {endDate && (
              <span className="flex items-center gap-1 text-xs text-text-muted">
                <Calendar size={10} />
                {endDate}
              </span>
            )}
          </div>
        </div>

        {/* Enrich button (watched markets only) */}
        {isWatched && (
          <button
            onClick={handleEnrich}
            disabled={isEnriching}
            className="flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm transition-colors flex-shrink-0 disabled:opacity-50 bg-surface border border-border text-text-muted hover:text-accent hover:border-accent/30"
          >
            {isEnriching ? (
              <Loader2 size={14} className="animate-spin" />
            ) : (
              <Zap size={14} />
            )}
            {isEnriching ? "Enriching..." : "Enrich"}
          </button>
        )}

        {/* Watchlist toggle */}
        <button
          onClick={handleToggleWatch}
          disabled={addToWatchlist.isPending || removeFromWatchlist.isPending}
          className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm transition-colors flex-shrink-0 disabled:opacity-50 ${
            isWatched
              ? "bg-accent/10 text-accent hover:bg-negative/10 hover:text-negative"
              : "bg-surface border border-border text-text-muted hover:text-accent hover:border-accent/30"
          }`}
        >
          {isWatched ? <EyeOff size={14} /> : <Eye size={14} />}
          {isWatched ? "Remove" : "Watch"}
        </button>
      </div>

      {/* Alert threshold (if watched) */}
      {isWatched && watchlistItem && (
        <div className="bg-surface border border-border rounded-lg px-4 py-3 mb-6 flex items-center justify-between">
          <div className="flex items-center gap-3 text-sm">
            <span className="text-text-muted">Alert Threshold:</span>
            {editingThreshold ? (
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  value={thresholdValue}
                  onChange={(e) => setThresholdValue(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleSaveThreshold()}
                  min="0"
                  max="100"
                  className="w-16 px-2 py-0.5 rounded bg-background border border-border text-sm text-text-primary text-center focus:outline-none focus:border-accent/50"
                  autoFocus
                />
                <span className="text-text-muted">%</span>
                <button
                  onClick={handleSaveThreshold}
                  disabled={updateWatchlistItem.isPending}
                  className="flex items-center gap-1 text-xs text-accent hover:text-accent/80 transition-colors disabled:opacity-50"
                >
                  <Save size={12} />
                  Save
                </button>
              </div>
            ) : (
              <button
                onClick={handleEditThreshold}
                className="text-text-primary hover:text-accent transition-colors"
              >
                {Math.round(watchlistItem.alert_threshold * 100)}%
              </button>
            )}
          </div>
          <span className="text-xs text-text-muted">
            Added {new Date(watchlistItem.added_at).toLocaleDateString()}
          </span>
        </div>
      )}

      {/* Price display */}
      <div className="grid grid-cols-2 gap-4 mb-6">
        <div className="bg-surface border border-border rounded-lg p-4">
          <div className="text-xs text-text-muted uppercase mb-1">Yes</div>
          <div className="text-3xl font-bold text-positive">{yesPercent}%</div>
          <div className="text-sm text-text-muted">${prices.yes.toFixed(2)}</div>
        </div>
        <div className="bg-surface border border-border rounded-lg p-4">
          <div className="text-xs text-text-muted uppercase mb-1">No</div>
          <div className="text-3xl font-bold text-negative">{noPercent}%</div>
          <div className="text-sm text-text-muted">${prices.no.toFixed(2)}</div>
        </div>
      </div>

      {/* Data panels grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 mb-6">
        {/* Volume panel */}
        <div className="bg-surface border border-border rounded-lg p-4">
          <h3 className="text-xs text-text-muted uppercase tracking-wider mb-3">Volume</h3>
          <div className="space-y-2">
            <DataRow label="24h" value={formatVolume(market.volume_24h)} />
            <DataRow label="7d" value={formatVolume(market.volume_1w)} />
            <DataRow label="30d" value={formatVolume(market.volume_1m)} />
            <DataRow label="Total" value={formatVolume(market.volume)} />
          </div>
        </div>

        {/* Liquidity panel */}
        <div className="bg-surface border border-border rounded-lg p-4">
          <h3 className="text-xs text-text-muted uppercase tracking-wider mb-3">Liquidity</h3>
          <div className="space-y-2">
            <DataRow label="Liquidity" value={formatVolume(market.liquidity)} />
            <DataRow
              label="Spread"
              value={market.spread != null ? `${(market.spread * 100).toFixed(1)}%` : "—"}
            />
            <DataRow
              label="Best Bid"
              value={market.best_bid != null ? `$${market.best_bid.toFixed(3)}` : "—"}
            />
            <DataRow
              label="Best Ask"
              value={market.best_ask != null ? `$${market.best_ask.toFixed(3)}` : "—"}
            />
          </div>
        </div>

        {/* Depth panel */}
        <div className="bg-surface border border-border rounded-lg p-4">
          <h3 className="text-xs text-text-muted uppercase tracking-wider mb-3">Order Book Depth</h3>
          <div className="space-y-2">
            <DataRow label="Bid Depth (10%)" value={formatVolume(market.depth_bid_10pct)} />
            <DataRow label="Ask Depth (10%)" value={formatVolume(market.depth_ask_10pct)} />
            <DataRow
              label="Imbalance"
              value={market.book_imbalance != null ? market.book_imbalance.toFixed(2) : "—"}
              valueColor={
                market.book_imbalance != null
                  ? market.book_imbalance > 1 ? "text-positive" : market.book_imbalance < 1 ? "text-negative" : undefined
                  : undefined
              }
            />
          </div>
          {market.book_imbalance != null && (
            <ImbalanceBar value={market.book_imbalance} />
          )}
        </div>

        {/* Price changes panel */}
        <div className="bg-surface border border-border rounded-lg p-4">
          <h3 className="text-xs text-text-muted uppercase tracking-wider mb-3">Price Change</h3>
          <div className="space-y-2">
            <PriceChangeRow label="24h" value={market.price_change_24h} />
            <PriceChangeRow label="7d" value={market.price_change_1w} />
            <PriceChangeRow label="30d" value={market.price_change_1m} />
          </div>
        </div>
      </div>

      {/* Description */}
      {market.description && (
        <div className="bg-surface border border-border rounded-lg p-6 mb-6">
          <h3 className="text-xs text-text-muted uppercase tracking-wider mb-3">Description</h3>
          <div className="briefing-content">
            <Markdown>{market.description}</Markdown>
          </div>
        </div>
      )}

      {/* Price History Chart */}
      <div className="bg-surface border border-border rounded-lg p-6 mb-6">
        <div className="flex items-center gap-2 mb-4">
          <TrendingUp size={14} className="text-accent" />
          <h3 className="text-xs text-text-muted uppercase tracking-wider">Price History</h3>
        </div>
        {priceLoading ? (
          <div className="h-64 flex items-center justify-center">
            <Loader2 size={16} className="animate-spin text-accent" />
          </div>
        ) : priceHistory?.history?.length ? (
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={priceHistory.history}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1a1a1a" />
                <XAxis
                  dataKey="t"
                  tickFormatter={formatChartDate}
                  stroke="#525252"
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                />
                <YAxis
                  domain={[0, 1]}
                  tickFormatter={(v: number) => `${Math.round(v * 100)}%`}
                  stroke="#525252"
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                  width={45}
                />
                <Tooltip
                  content={({ active, payload, label }) => {
                    if (!active || !payload?.length) return null;
                    return (
                      <div className="bg-surface border border-border rounded px-3 py-2 shadow-lg">
                        <p className="text-xs text-text-muted mb-1">
                          {formatChartDateTime(label as number)}
                        </p>
                        <p className="text-sm font-medium text-text-primary">
                          YES: {Math.round((payload[0].value as number) * 100)}%
                        </p>
                      </div>
                    );
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="p"
                  stroke="#8b5cf6"
                  strokeWidth={2}
                  dot={false}
                  activeDot={{ r: 4, fill: "#8b5cf6", stroke: "#0a0a0a", strokeWidth: 2 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <div className="h-64 flex items-center justify-center text-text-muted text-sm">
            No price history available
          </div>
        )}
      </div>

      {/* Snapshot Charts — Volume & Liquidity */}
      {(snapshotsLoading || (snapshots && snapshots.length > 0)) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
          {/* Volume over time */}
          <div className="bg-surface border border-border rounded-lg p-6">
            <h3 className="text-xs text-text-muted uppercase tracking-wider mb-4">Volume Over Time</h3>
            {snapshotsLoading ? (
              <div className="h-48 flex items-center justify-center">
                <Loader2 size={16} className="animate-spin text-accent" />
              </div>
            ) : (
              <div className="h-48">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={snapshots}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1a1a1a" />
                    <XAxis
                      dataKey="captured_at"
                      tickFormatter={(v: string) => formatSnapshotDate(v)}
                      stroke="#525252"
                      fontSize={11}
                      tickLine={false}
                      axisLine={false}
                    />
                    <YAxis
                      tickFormatter={(v: number) => {
                        if (v >= 1_000_000) return `$${(v / 1_000_000).toFixed(1)}M`;
                        if (v >= 1_000) return `$${(v / 1_000).toFixed(0)}K`;
                        return `$${v.toFixed(0)}`;
                      }}
                      stroke="#525252"
                      fontSize={11}
                      tickLine={false}
                      axisLine={false}
                      width={55}
                    />
                    <Tooltip
                      content={({ active, payload, label }) => {
                        if (!active || !payload?.length) return null;
                        const vol = payload[0].value as number;
                        return (
                          <div className="bg-surface border border-border rounded px-3 py-2 shadow-lg">
                            <p className="text-xs text-text-muted mb-1">
                              {formatSnapshotDateTime(label as string)}
                            </p>
                            <p className="text-sm font-medium text-text-primary">
                              {formatVolume(vol)}
                            </p>
                          </div>
                        );
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="volume"
                      stroke="#8b5cf6"
                      strokeWidth={2}
                      fill="#8b5cf6"
                      fillOpacity={0.1}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          {/* Liquidity over time */}
          <div className="bg-surface border border-border rounded-lg p-6">
            <h3 className="text-xs text-text-muted uppercase tracking-wider mb-4">Liquidity Over Time</h3>
            {snapshotsLoading ? (
              <div className="h-48 flex items-center justify-center">
                <Loader2 size={16} className="animate-spin text-accent" />
              </div>
            ) : (
              <div className="h-48">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={snapshots}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1a1a1a" />
                    <XAxis
                      dataKey="captured_at"
                      tickFormatter={(v: string) => formatSnapshotDate(v)}
                      stroke="#525252"
                      fontSize={11}
                      tickLine={false}
                      axisLine={false}
                    />
                    <YAxis
                      tickFormatter={(v: number) => {
                        if (v >= 1_000_000) return `$${(v / 1_000_000).toFixed(1)}M`;
                        if (v >= 1_000) return `$${(v / 1_000).toFixed(0)}K`;
                        return `$${v.toFixed(0)}`;
                      }}
                      stroke="#525252"
                      fontSize={11}
                      tickLine={false}
                      axisLine={false}
                      width={55}
                    />
                    <Tooltip
                      content={({ active, payload, label }) => {
                        if (!active || !payload?.length) return null;
                        const liq = payload[0].value as number;
                        return (
                          <div className="bg-surface border border-border rounded px-3 py-2 shadow-lg">
                            <p className="text-xs text-text-muted mb-1">
                              {formatSnapshotDateTime(label as string)}
                            </p>
                            <p className="text-sm font-medium text-text-primary">
                              {formatVolume(liq)}
                            </p>
                          </div>
                        );
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="liquidity"
                      stroke="#8b5cf6"
                      strokeWidth={2}
                      fill="#8b5cf6"
                      fillOpacity={0.1}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Sentiment Timeline */}
      {sentimentHistory && sentimentHistory.length > 1 && (
        <div className="bg-surface border border-border rounded-lg p-6 mb-6">
          <h3 className="text-xs text-text-muted uppercase tracking-wider mb-4">Sentiment History</h3>
          <div className="space-y-3">
            {sentimentHistory.slice(0, 10).map((entry) => {
              const isExpanded = expandedSentiment === entry.id;
              return (
                <div key={entry.id} className="border border-border rounded-lg px-4 py-3">
                  <button
                    onClick={() => setExpandedSentiment(isExpanded ? null : entry.id)}
                    className="w-full flex items-center justify-between text-left"
                  >
                    <div className="flex items-center gap-3">
                      <span className={`text-xs font-medium ${getVibeColor(entry.sentiment_summary)}`}>
                        {entry.sentiment_summary}
                      </span>
                      {entry.timeframe && (
                        <span className="text-xs text-text-muted">{entry.timeframe}</span>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      {entry.created_at && (
                        <span className="text-xs text-text-muted">
                          {new Date(entry.created_at).toLocaleDateString("en-US", {
                            month: "short",
                            day: "numeric",
                            hour: "numeric",
                            minute: "2-digit",
                          })}
                        </span>
                      )}
                      {isExpanded ? (
                        <ChevronUp size={12} className="text-text-muted" />
                      ) : (
                        <ChevronDown size={12} className="text-text-muted" />
                      )}
                    </div>
                  </button>
                  {isExpanded && entry.analysis_text && (
                    <div className="mt-3 pt-3 border-t border-border">
                      <div className="briefing-content text-sm">
                        <Markdown>{entry.analysis_text}</Markdown>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Sentiment section */}
      <div className="bg-surface border border-border rounded-lg p-6">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <MessageCircle size={14} className="text-accent" />
            <h3 className="text-xs text-text-muted uppercase tracking-wider">Sentiment Analysis</h3>
            {sentiment && (
              <span className={`text-xs font-medium ${getVibeColor(sentiment.sentiment_summary)}`}>
                {sentiment.sentiment_summary}
              </span>
            )}
          </div>
          <button
            onClick={handleAnalyze}
            disabled={isAnalyzing}
            className="flex items-center gap-1.5 px-3 py-1 rounded text-xs text-text-muted hover:text-accent hover:bg-accent/10 transition-colors disabled:opacity-50"
          >
            {isAnalyzing ? (
              <Loader2 size={12} className="animate-spin" />
            ) : sentiment ? (
              <RefreshCw size={12} />
            ) : (
              <Sparkles size={12} />
            )}
            {isAnalyzing ? "Analyzing..." : sentiment ? "Re-analyze" : "Analyze"}
          </button>
        </div>

        {analyzeMutation.error && (
          <div className="bg-negative/10 border border-negative/20 rounded px-4 py-2.5 mb-4">
            <p className="text-sm text-negative">
              {analyzeMutation.error.message}
            </p>
          </div>
        )}

        {sentimentLoading ? (
          <div className="flex items-center gap-2 py-8 justify-center">
            <Loader2 size={14} className="animate-spin text-accent" />
            <span className="text-sm text-text-muted">Loading analysis...</span>
          </div>
        ) : sentiment?.analysis_text ? (
          <div>
            {sentiment.divergence_note && (
              <div className="bg-warning/10 border border-warning/20 rounded px-4 py-2.5 mb-4">
                <p className="text-sm text-warning font-medium">
                  {sentiment.divergence_note}
                </p>
              </div>
            )}

            <div className="briefing-content">
              <Markdown>{sentiment.analysis_text}</Markdown>
            </div>

            {citations.length > 0 && (
              <div className="mt-4 pt-3 border-t border-border">
                <p className="text-[10px] text-text-muted mb-2 font-medium uppercase tracking-wider">Sources</p>
                <div className="flex flex-wrap gap-2">
                  {citations.map((url, i) => (
                    <a
                      key={i}
                      href={url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs text-accent/70 hover:text-accent transition-colors bg-accent/5 rounded px-2.5 py-1"
                    >
                      <ExternalLink size={10} />
                      {citationHostname(url)}
                    </a>
                  ))}
                </div>
              </div>
            )}

            <div className="flex items-center gap-4 mt-4 pt-3 border-t border-border text-xs text-text-muted">
              {sentiment.sources_used != null && (
                <span>{sentiment.sources_used} sources searched</span>
              )}
              {sentiment.timeframe && (
                <span>Timeframe: {sentiment.timeframe}</span>
              )}
              {sentiment.created_at && (
                <span>{new Date(sentiment.created_at).toLocaleString()}</span>
              )}
            </div>
          </div>
        ) : (
          <div className="text-center py-8">
            <p className="text-sm text-text-muted mb-2">No sentiment analysis yet.</p>
            <p className="text-xs text-text-muted">
              Click "{sentiment ? "Re-analyze" : "Analyze"}" to run Grok-powered sentiment analysis on X posts.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

function DataRow({
  label,
  value,
  valueColor,
}: {
  label: string;
  value: string;
  valueColor?: string;
}) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-xs text-text-muted">{label}</span>
      <span className={`text-sm font-medium ${valueColor ?? "text-text-primary"}`}>
        {value}
      </span>
    </div>
  );
}

function PriceChangeRow({
  label,
  value,
}: {
  label: string;
  value: number | undefined | null;
}) {
  if (value == null) {
    return <DataRow label={label} value="—" />;
  }
  const pct = (value * 100).toFixed(1);
  const isPositive = value > 0;
  const color = isPositive ? "text-positive" : value < 0 ? "text-negative" : "text-text-primary";
  const prefix = isPositive ? "+" : "";
  return <DataRow label={label} value={`${prefix}${pct}%`} valueColor={color} />;
}

function ImbalanceBar({ value }: { value: number }) {
  const clamped = Math.min(Math.max(value, 0), 2);
  const pct = (clamped / 2) * 100;
  const label = value > 1 ? "Buying pressure" : value < 1 ? "Selling pressure" : "Balanced";
  const barColor = value > 1 ? "bg-positive" : value < 1 ? "bg-negative" : "bg-text-muted";

  return (
    <div className="mt-3">
      <div className="flex justify-between text-[10px] text-text-muted mb-1">
        <span>Sellers</span>
        <span className="text-text-secondary">{label}</span>
        <span>Buyers</span>
      </div>
      <div className="h-1.5 bg-border rounded-full relative">
        <div
          className={`absolute top-0 left-0 h-full rounded-full ${barColor} transition-all`}
          style={{ width: `${pct}%` }}
        />
        <div className="absolute top-0 left-1/2 -translate-x-px w-0.5 h-full bg-text-muted/50" />
      </div>
    </div>
  );
}
