import { Rocket } from "lucide-react";

interface EmptyStateProps {
  onLaunchDiscovery: () => void;
  isLoading: boolean;
}

export default function EmptyState({
  onLaunchDiscovery,
  isLoading,
}: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center h-[70vh] text-center px-4">
      <div className="w-16 h-16 rounded-full bg-accent-dim flex items-center justify-center mb-6">
        <Rocket size={28} className="text-accent-light" />
      </div>
      <h2 className="text-2xl font-bold text-text-primary mb-3">
        No intelligence data yet.
      </h2>
      <p className="text-text-secondary mb-8 max-w-md">
        Hit the button to scan Polymarket and see what people are yeeting on.
      </p>
      <button
        onClick={onLaunchDiscovery}
        disabled={isLoading}
        className="px-8 py-3 bg-accent hover:bg-accent-dark disabled:opacity-50 disabled:cursor-not-allowed text-white font-semibold rounded-lg transition-colors flex items-center gap-2"
      >
        <Rocket size={18} />
        {isLoading ? "Scanning..." : "Launch Discovery"}
      </button>
    </div>
  );
}
