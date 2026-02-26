import { useNavigate } from "react-router-dom";
import { Activity, Search, Settings } from "lucide-react";
import { usePipelineStatus } from "../api/pipeline";

export default function Header() {
  const { data: status, error } = usePipelineStatus();
  const navigate = useNavigate();

  const statusColor = error
    ? "text-red-400"
    : status?.running
      ? "text-warning"
      : status?.last_run?.status === "completed"
        ? "text-positive"
        : "text-text-muted";

  const statusText = error
    ? "Unreachable"
    : status?.running
      ? "Running"
      : status?.last_run?.status === "completed"
        ? "Ready"
        : "Idle";

  return (
    <header className="border-b border-border px-6 py-4 flex items-center justify-between">
      <div className="flex items-center gap-4">
        <h1
          className="text-xl font-bold tracking-wider text-text-primary cursor-pointer"
          onClick={() => navigate("/")}
        >
          YEET INTELLIGENCE
        </h1>
        <div className="flex items-center gap-2 text-sm">
          <Activity size={14} className={statusColor} />
          <span className={statusColor}>{statusText}</span>
          {!error && status?.last_run?.markets_scanned != null && (
            <span className="text-text-muted">
              | {status.last_run.markets_scanned} markets tracked
            </span>
          )}
        </div>
      </div>

      {/* Search bar — disabled pending Gamma API key */}
      <div className="relative flex items-center gap-3">
        <div className="relative">
          <Search
            size={14}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted pointer-events-none"
          />
          <input
            type="text"
            disabled
            placeholder="Search (requires Gamma API key)"
            className="w-64 pl-9 pr-3 py-1.5 rounded-lg bg-surface border border-border text-sm text-text-muted placeholder:text-text-muted cursor-not-allowed opacity-50"
          />
        </div>

        <button className="p-2 rounded-lg hover:bg-surface-hover transition-colors text-text-secondary hover:text-text-primary">
          <Settings size={18} />
        </button>
      </div>
    </header>
  );
}
