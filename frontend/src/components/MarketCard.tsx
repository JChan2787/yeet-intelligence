import { useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowDown,
  ArrowUp,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Loader2,
  MessageCircle,
  Minus,
  Plus,
  RefreshCw,
  Sparkles,
  TrendingUp,
  X,
} from "lucide-react";
import Markdown from "react-markdown";
import type { Market } from "../api/markets";
import type { SentimentResult } from "../api/sentiment";
import {
  useMarketSentiment,
  useAnalyzeSentiment,
} from "../api/sentiment";

interface MarketCardProps {
  market: Market;
  onWatch?: () => void;
  onRemove?: () => void;
  isWatched?: boolean;
  isAdding?: boolean;
  sentiment?: SentimentResult | null;
}

function formatVolume(v: number | undefined): string {
  if (!v) return "$0";
  if (v >= 1_000_000) return `$${(v / 1_000_000).toFixed(1)}M`;
  if (v >= 1_000) return `$${(v / 1_000).toFixed(0)}K`;
  return `$${v.toFixed(0)}`;
}

function getPrices(market: Market): { yes: number; no: number } {
  if (market.parsed_prices?.yes != null && market.parsed_prices?.no != null) {
    return { yes: market.parsed_prices.yes, no: market.parsed_prices.no };
  }
  if (market.outcomePrices) {
    try {
      const parsed = JSON.parse(market.outcomePrices);
      const yes = parseFloat(parsed[0]) || 0;
      const no = parseFloat(parsed[1]) || (1 - yes);
      return { yes, no };
    } catch {
      return { yes: 0, no: 0 };
    }
  }
  return { yes: 0, no: 0 };
}

function getVolume24h(market: Market): number {
  return market.volume_24h || market.volume24hr || market.volumeClob24hr || 0;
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

function isResolved(market: Market): boolean {
  if (market.active === false) return true;
  // Price at extreme AND end date has passed = effectively resolved
  const price = getPrices(market).yes;
  if ((price >= 0.99 || price <= 0.01) && market.end_date) {
    const end = new Date(market.end_date);
    return !isNaN(end.getTime()) && end.getTime() <= Date.now();
  }
  return false;
}

function formatEndDate(raw: string | undefined): string | null {
  if (!raw) return null;
  try {
    const d = new Date(raw);
    if (isNaN(d.getTime())) return null;
    const now = new Date();
    const diffMs = d.getTime() - now.getTime();
    const diffDays = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
    const formatted = d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
    if (diffDays < 0) return formatted;
    if (diffDays === 0) return `Today`;
    if (diffDays === 1) return `Tomorrow`;
    if (diffDays <= 7) return `${diffDays}d — ${formatted}`;
    return formatted;
  } catch {
    return null;
  }
}

function citationHostname(url: string): string {
  try {
    return new URL(url).hostname.replace("www.", "");
  } catch {
    return url;
  }
}

function getSpreadLabel(spread: number | undefined): { label: string; color: string } | null {
  if (spread == null) return null;
  const pct = spread * 100;
  if (pct <= 1) return { label: "Tight", color: "text-positive" };
  if (pct <= 5) return { label: "Normal", color: "text-text-muted" };
  return { label: "Wide", color: "text-warning" };
}

function getImbalanceIcon(imbalance: number | undefined) {
  if (imbalance == null) return null;
  if (imbalance > 0.55) return { Icon: ArrowUp, color: "text-positive", tip: "Buying pressure" };
  if (imbalance < 0.45) return { Icon: ArrowDown, color: "text-negative", tip: "Selling pressure" };
  return { Icon: Minus, color: "text-text-muted", tip: "Balanced" };
}

export default function MarketCard({
  market,
  onWatch,
  onRemove,
  isWatched,
  isAdding,
  sentiment,
}: MarketCardProps) {
  const [isExpanded, setIsExpanded] = useState(false);
  const navigate = useNavigate();

  const { data: fullSentiment, isLoading: sentimentLoading } = useMarketSentiment(
    isExpanded ? market.id : undefined
  );

  const analyzeMutation = useAnalyzeSentiment();
  const isAnalyzing = analyzeMutation.isPending && analyzeMutation.variables === market.id;

  function handleAnalyze(e: React.MouseEvent) {
    e.stopPropagation();
    analyzeMutation.mutate(market.id, {
      onSuccess: () => setIsExpanded(true),
    });
  }

  function handleCardClick() {
    navigate(`/market/${market.id}`);
  }

  const prices = getPrices(market);
  const yesPercent = Math.round(prices.yes * 100);
  const noPercent = Math.round(prices.no * 100);
  const vol24h = getVolume24h(market);
  const citations = fullSentiment ? parseCitations(fullSentiment.citations) : [];
  const resolved = isResolved(market);
  const endDate = formatEndDate(market.end_date);
  const spreadInfo = getSpreadLabel(market.spread);
  const imbalanceInfo = getImbalanceIcon(market.book_imbalance);
  const priceChange24h = market.price_change_24h;

  return (
    <div
      onClick={handleCardClick}
      className={`bg-surface border rounded-lg p-4 transition-colors group cursor-pointer ${resolved ? "border-border/50 opacity-70" : "border-border hover:border-accent/30"}`}
    >
      <div className="flex items-start justify-between gap-2 mb-3">
        <div className="flex-1 min-w-0">
          <h3 className="text-text-primary font-medium text-sm leading-tight line-clamp-2">
            {market.question}
          </h3>
          {resolved && (
            <span className="inline-flex items-center gap-1 mt-1 text-[10px] font-medium text-positive bg-positive/10 rounded px-1.5 py-0.5">
              <CheckCircle2 size={9} />
              Resolved
            </span>
          )}
        </div>
        {market.image_url && (
          <img
            src={market.image_url}
            alt=""
            className="w-8 h-8 rounded object-cover flex-shrink-0"
          />
        )}
      </div>

      <div className="flex items-end justify-between">
        <div>
          <div className="flex items-center gap-4">
            <div className="flex items-baseline gap-1.5">
              <span className="text-positive font-bold text-2xl">{yesPercent}%</span>
              <span className="text-text-muted text-xs uppercase">yes</span>
              <span className="text-text-muted text-xs">${prices.yes.toFixed(2)}</span>
            </div>
            <div className="flex items-baseline gap-1.5">
              <span className="text-negative font-bold text-2xl">{noPercent}%</span>
              <span className="text-text-muted text-xs uppercase">no</span>
              <span className="text-text-muted text-xs">${prices.no.toFixed(2)}</span>
            </div>
          </div>
          <div className="flex items-center gap-3 mt-1 text-xs text-text-muted flex-wrap">
            <span className="flex items-center gap-1">
              <TrendingUp size={10} />
              {formatVolume(vol24h)} 24h
            </span>
            <span>Vol: {formatVolume(market.volume)}</span>
            {endDate && (
              <span className="flex items-center gap-1">
                <Calendar size={10} />
                {endDate}
              </span>
            )}
            {priceChange24h != null && priceChange24h !== 0 && (
              <span className={`flex items-center gap-0.5 ${priceChange24h > 0 ? "text-positive" : "text-negative"}`}>
                {priceChange24h > 0 ? <ArrowUp size={10} /> : <ArrowDown size={10} />}
                {priceChange24h > 0 ? "+" : ""}{(priceChange24h * 100).toFixed(1)}%
              </span>
            )}
            {spreadInfo && (
              <span className={spreadInfo.color} title={`Spread: ${((market.spread ?? 0) * 100).toFixed(1)}%`}>
                {spreadInfo.label}
              </span>
            )}
            {imbalanceInfo && (
              <span className={`flex items-center gap-0.5 ${imbalanceInfo.color}`} title={imbalanceInfo.tip}>
                <imbalanceInfo.Icon size={10} />
                {market.book_imbalance!.toFixed(2)}
              </span>
            )}
          </div>

          {/* Sentiment error */}
          {analyzeMutation.error && analyzeMutation.variables === market.id && (
            <p className="mt-1.5 text-xs text-negative">{analyzeMutation.error.message}</p>
          )}

          {/* Sentiment badge — clickable to expand */}
          {sentiment ? (
            <button
              onClick={(e) => { e.stopPropagation(); setIsExpanded(!isExpanded); }}
              className={`flex items-center gap-1 mt-1.5 text-xs w-full ${getVibeColor(sentiment.sentiment_summary)} hover:opacity-80 transition-opacity`}
            >
              <MessageCircle size={10} className="flex-shrink-0" />
              <span className="line-clamp-1 flex-1 text-left">Overall Vibe on X</span>
              {isExpanded ? <ChevronUp size={10} className="flex-shrink-0" /> : <ChevronDown size={10} className="flex-shrink-0" />}
            </button>
          ) : (
            <button
              onClick={(e) => handleAnalyze(e)}
              disabled={isAnalyzing}
              className="flex items-center gap-1 mt-1.5 text-xs text-text-muted hover:text-accent transition-colors disabled:opacity-50"
            >
              {isAnalyzing ? (
                <Loader2 size={10} className="animate-spin" />
              ) : (
                <Sparkles size={10} />
              )}
              {isAnalyzing ? "Analyzing..." : "Analyze sentiment"}
            </button>
          )}
        </div>

        <div className="flex gap-1">
          {isWatched && onRemove ? (
            <button
              onClick={(e) => { e.stopPropagation(); onRemove(); }}
              className="p-1.5 rounded text-text-muted hover:text-negative hover:bg-negative/10 transition-colors opacity-0 group-hover:opacity-100"
              title="Remove from watchlist"
            >
              <X size={14} />
            </button>
          ) : onWatch ? (
            <button
              onClick={(e) => { e.stopPropagation(); onWatch(); }}
              disabled={isAdding}
              className="flex items-center gap-1 px-2 py-1 rounded text-xs text-accent hover:bg-accent/10 transition-colors disabled:opacity-50"
              title="Add to watchlist"
            >
              <Plus size={12} />
              Watch
            </button>
          ) : null}
        </div>
      </div>

      {/* Expanded sentiment details */}
      {isExpanded && (
        <div className="mt-3 pt-3 border-t border-border" onClick={(e) => e.stopPropagation()}>
          {sentimentLoading ? (
            <div className="flex items-center gap-2 py-4 justify-center">
              <Loader2 size={14} className="animate-spin text-accent" />
              <span className="text-xs text-text-muted">Loading analysis...</span>
            </div>
          ) : fullSentiment?.analysis_text ? (
            <div>
              {fullSentiment.divergence_note && (
                <div className="bg-warning/10 border border-warning/20 rounded px-3 py-2 mb-3">
                  <p className="text-xs text-warning font-medium">
                    {fullSentiment.divergence_note}
                  </p>
                </div>
              )}

              <div className="market-card-analysis">
                <div className="briefing-content">
                  <Markdown>{fullSentiment.analysis_text}</Markdown>
                </div>
              </div>

              {citations.length > 0 && (
                <div className="mt-3 pt-2 border-t border-border">
                  <p className="text-[10px] text-text-muted mb-1.5 font-medium uppercase tracking-wider">Sources</p>
                  <div className="flex flex-wrap gap-1.5">
                    {citations.map((url, i) => (
                      <a
                        key={i}
                        href={url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs text-accent/70 hover:text-accent transition-colors bg-accent/5 rounded px-2 py-0.5"
                      >
                        <ExternalLink size={8} />
                        {citationHostname(url)}
                      </a>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between mt-3 text-[10px] text-text-muted">
                <div className="flex items-center gap-3">
                  {fullSentiment.sources_used != null && (
                    <span>{fullSentiment.sources_used} sources searched</span>
                  )}
                  {fullSentiment.timeframe && (
                    <span>Timeframe: {fullSentiment.timeframe}</span>
                  )}
                  {fullSentiment.created_at && (
                    <span>{new Date(fullSentiment.created_at).toLocaleString()}</span>
                  )}
                </div>
                <button
                  onClick={(e) => handleAnalyze(e)}
                  disabled={isAnalyzing}
                  className="flex items-center gap-1 text-text-muted hover:text-accent transition-colors disabled:opacity-50"
                  title="Re-analyze sentiment"
                >
                  {isAnalyzing ? (
                    <Loader2 size={10} className="animate-spin" />
                  ) : (
                    <RefreshCw size={10} />
                  )}
                  <span>{isAnalyzing ? "Analyzing..." : "Re-analyze"}</span>
                </button>
              </div>
            </div>
          ) : (
            <p className="text-xs text-text-muted text-center py-3">
              No detailed analysis available.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
