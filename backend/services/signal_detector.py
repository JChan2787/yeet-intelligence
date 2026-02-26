from typing import Any


class SignalDetector:
    def detect_movers(
        self, markets: list[dict[str, Any]], top_n: int = 20
    ) -> list[dict[str, Any]]:
        """Return top N markets sorted by 24h volume (proxy for activity)."""
        return sorted(
            markets,
            key=lambda m: float(m.get("volume24hr", 0) or m.get("volumeClob24hr", 0) or 0),
            reverse=True,
        )[:top_n]

    def detect_volume_spikes(
        self, markets: list[dict[str, Any]], multiplier: float = 3.0
    ) -> list[dict[str, Any]]:
        """Flag markets where 24h volume is disproportionately high vs total."""
        flagged = []
        for m in markets:
            total = float(m.get("volume", 0) or 0)
            daily = float(m.get("volume24hr", 0) or m.get("volumeClob24hr", 0) or 0)
            if total > 0 and daily > 0:
                ratio = daily / max(total, 1)
                if ratio > (1.0 / 30) * multiplier:
                    m["signal_volume_spike"] = True
                    m["volume_spike_ratio"] = round(ratio * 30, 2)
                    flagged.append(m)
        return flagged


signal_detector = SignalDetector()
