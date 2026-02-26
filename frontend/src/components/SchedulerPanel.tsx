import { useState } from "react";
import { Clock, Loader2, Power, RefreshCw, Timer } from "lucide-react";
import {
  usePipelineStatus,
  useRunDiscovery,
  useStartScheduler,
  useStopScheduler,
  useConfigureScheduler,
  useKillServer,
} from "../api/pipeline";

function formatRelativeTime(isoString: string): string {
  const diff = new Date(isoString).getTime() - Date.now();
  if (diff < 0) return "overdue";
  const hours = Math.floor(diff / 3600000);
  const minutes = Math.floor((diff % 3600000) / 60000);
  if (hours > 0) return `in ${hours}h ${minutes}m`;
  return `in ${minutes}m`;
}

function formatTimeAgo(isoString: string): string {
  const diff = Date.now() - new Date(isoString).getTime();
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ${minutes % 60}m ago`;
  return new Date(isoString).toLocaleString();
}

export default function SchedulerPanel() {
  const { data: status } = usePipelineStatus();
  const discovery = useRunDiscovery();
  const startScheduler = useStartScheduler();
  const stopScheduler = useStopScheduler();
  const configureScheduler = useConfigureScheduler();
  const killServer = useKillServer();

  const [editingInterval, setEditingInterval] = useState(false);
  const [intervalValue, setIntervalValue] = useState("");

  const isScheduled = status?.scheduler_enabled ?? false;
  const isRunning = status?.running ?? false;
  const isPending =
    startScheduler.isPending ||
    stopScheduler.isPending ||
    configureScheduler.isPending;

  function handleToggleScheduler() {
    if (isScheduled) {
      stopScheduler.mutate();
    } else {
      startScheduler.mutate(undefined);
    }
  }

  function handleApplyInterval() {
    const parsed = parseInt(intervalValue, 10);
    if (parsed >= 1 && parsed <= 168) {
      configureScheduler.mutate(parsed);
      setEditingInterval(false);
    }
  }

  function handleEditInterval() {
    setIntervalValue(String(status?.interval_hours ?? 6));
    setEditingInterval(true);
  }

  return (
    <div className="border border-border rounded-lg p-6">
      {/* Header */}
      <div className="flex items-center gap-2 mb-4">
        <Timer size={16} className="text-accent" />
        <h2 className="text-sm font-semibold tracking-wider uppercase text-text-secondary">
          Pipeline Control
        </h2>
      </div>

      {/* Status badges */}
      <div className="flex items-center gap-4 mb-4">
        <div className="flex items-center gap-1.5">
          <div
            className={`w-2 h-2 rounded-full ${isRunning ? "bg-warning animate-pulse" : "bg-text-muted/40"}`}
          />
          <span
            className={`text-xs font-medium ${isRunning ? "text-warning" : "text-text-muted"}`}
          >
            {isRunning ? "Running" : "Idle"}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <Clock
            size={12}
            className={isScheduled ? "text-positive" : "text-text-muted"}
          />
          <span
            className={`text-xs font-medium ${isScheduled ? "text-positive" : "text-text-muted"}`}
          >
            {isScheduled ? "Scheduled" : "Manual"}
          </span>
        </div>

        {isScheduled && status?.next_run && (
          <span className="text-xs text-accent/70">
            Next run {formatRelativeTime(status.next_run)}
          </span>
        )}
      </div>

      {/* Controls */}
      <div className="flex items-center gap-3">
        {/* Run Now */}
        <button
          onClick={() => discovery.mutate()}
          disabled={isRunning || discovery.isPending}
          className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-accent/10 text-accent hover:bg-accent/20 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {discovery.isPending ? (
            <Loader2 size={12} className="animate-spin" />
          ) : (
            <RefreshCw size={12} />
          )}
          Run Now
        </button>

        {/* Scheduler ON/OFF toggle */}
        <button
          onClick={handleToggleScheduler}
          disabled={isPending}
          className="flex items-center gap-2 disabled:opacity-50"
          title={isScheduled ? "Stop scheduler" : "Start scheduler"}
        >
          <div
            className={`relative w-9 h-5 rounded-full transition-colors ${
              isScheduled ? "bg-positive" : "bg-text-muted/30"
            }`}
          >
            <div
              className={`absolute top-0.5 w-4 h-4 rounded-full bg-white shadow-sm transition-transform ${
                isScheduled ? "translate-x-[18px]" : "translate-x-0.5"
              }`}
            />
          </div>
          <span className="text-xs text-text-muted">
            {isPending ? "..." : isScheduled ? "ON" : "OFF"}
          </span>
        </button>

        {/* Interval config */}
        {editingInterval ? (
          <div className="flex items-center gap-1.5">
            <input
              type="number"
              min={1}
              max={168}
              value={intervalValue}
              onChange={(e) => setIntervalValue(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleApplyInterval()}
              className="w-16 px-2 py-1 text-xs rounded-md bg-surface-hover border border-border text-text-primary focus:outline-none focus:border-accent"
              autoFocus
            />
            <span className="text-xs text-text-muted">hours</span>
            <button
              onClick={handleApplyInterval}
              disabled={configureScheduler.isPending}
              className="px-2 py-1 text-xs font-medium rounded-md bg-accent/10 text-accent hover:bg-accent/20 transition-colors"
            >
              Apply
            </button>
            <button
              onClick={() => setEditingInterval(false)}
              className="px-2 py-1 text-xs text-text-muted hover:text-text-primary transition-colors"
            >
              Cancel
            </button>
          </div>
        ) : (
          <button
            onClick={handleEditInterval}
            className="text-xs text-text-muted hover:text-text-primary transition-colors"
          >
            Every {status?.interval_hours ?? 6}h
          </button>
        )}

        {/* Spacer */}
        <div className="flex-1" />

        {/* Kill server */}
        <button
          onClick={() => {
            if (confirm("Kill the backend server?")) {
              killServer.mutate();
            }
          }}
          className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md text-red-400/70 hover:bg-red-500/10 hover:text-red-400 transition-colors"
          title="Force kill backend (use when Ctrl+C hangs)"
        >
          <Power size={12} />
          Kill
        </button>
      </div>

      {/* Discovery error */}
      {discovery.error && (
        <div className="mt-3 bg-negative/10 border border-negative/20 rounded px-3 py-2">
          <p className="text-xs text-negative">{discovery.error.message}</p>
        </div>
      )}

      {/* Last run info */}
      {status?.last_run && (
        <div className="mt-3 pt-3 border-t border-border/50 flex items-center gap-3 text-xs text-text-muted">
          <span>
            Last run:{" "}
            {status.last_run.started_at
              ? formatTimeAgo(status.last_run.started_at)
              : "—"}
          </span>
          {status.last_run.markets_scanned != null && (
            <span>{status.last_run.markets_scanned} markets</span>
          )}
          <span
            className={
              status.last_run.status === "completed"
                ? "text-positive"
                : status.last_run.status === "failed"
                  ? "text-warning"
                  : "text-text-muted"
            }
          >
            {status.last_run.status}
          </span>
        </div>
      )}
    </div>
  );
}
