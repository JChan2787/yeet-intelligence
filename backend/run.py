"""Auto-port startup script. Tries 8000 → 8001 → 8002."""

import os
import signal
import socket
import sys
from pathlib import Path

import uvicorn

# Always run from the backend/ directory regardless of where this script is invoked
os.chdir(Path(__file__).resolve().parent)


def _force_exit(signum, frame):
    """Bypass uvicorn/gRPC graceful shutdown — they hang forever."""
    print("\n[Yeet] Caught Ctrl+C — force killing.")
    os._exit(0)


signal.signal(signal.SIGINT, _force_exit)
signal.signal(signal.SIGTERM, _force_exit)

PORTS = [8000, 8001, 8002]


def find_open_port() -> int:
    for port in PORTS:
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            try:
                s.bind(("127.0.0.1", port))
                if port == PORTS[0]:
                    print(f"[Yeet] Port {port} available")
                else:
                    print(f"[Yeet] Port {PORTS[0]} occupied — using port {port}")
                return port
            except OSError:
                print(f"[Yeet] Port {port} occupied")
    print(f"[Yeet] All ports {PORTS} occupied. Cannot start.", file=sys.stderr)
    sys.exit(1)


if __name__ == "__main__":
    port = find_open_port()
    print(f"[Yeet] Starting Yeet Intelligence on http://127.0.0.1:{port}")
    uvicorn.run("main:app", host="127.0.0.1", port=port, reload=True)
