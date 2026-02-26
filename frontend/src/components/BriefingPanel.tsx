import { FileText, RefreshCw } from "lucide-react";
import Markdown from "react-markdown";
import { useLatestBriefing, useComposeBriefing } from "../api/briefings";

export default function BriefingPanel() {
  const { data: briefing, isLoading } = useLatestBriefing();
  const compose = useComposeBriefing();

  return (
    <div className="border border-border rounded-lg p-6">
      <div className="flex items-center gap-2 mb-4">
        <FileText size={16} className="text-accent" />
        <h2 className="text-sm font-semibold tracking-wider uppercase text-text-secondary">
          Latest Briefing
        </h2>
        {briefing?.created_at && (
          <span className="text-xs text-accent/70 ml-auto">
            {new Date(briefing.created_at).toLocaleString()}
          </span>
        )}
        <button
          onClick={() => compose.mutate()}
          disabled={compose.isPending}
          className="p-1.5 rounded text-text-muted hover:text-accent hover:bg-accent/10 transition-colors disabled:opacity-50"
          title="Regenerate briefing"
        >
          <RefreshCw
            size={14}
            className={compose.isPending ? "animate-spin" : ""}
          />
        </button>
      </div>

      {isLoading ? (
        <div className="text-center py-8">
          <p className="text-text-muted text-sm">Loading...</p>
        </div>
      ) : briefing?.content_markdown ? (
        <div className="briefing-content">
          <Markdown>{briefing.content_markdown}</Markdown>
        </div>
      ) : (
        <div className="text-center py-8">
          <p className="text-text-muted text-sm">
            No briefings yet. Run a discovery pipeline with watched markets to
            generate intelligence.
          </p>
        </div>
      )}
    </div>
  );
}
