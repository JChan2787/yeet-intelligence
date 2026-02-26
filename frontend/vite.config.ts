import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { createConnection } from "net";

const BACKEND_PORTS = [8000, 8001, 8002];

function probePort(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const sock = createConnection({ host: "127.0.0.1", port }, () => {
      sock.destroy();
      resolve(true);
    });
    sock.on("error", () => resolve(false));
    sock.setTimeout(200, () => {
      sock.destroy();
      resolve(false);
    });
  });
}

async function findBackendPort(): Promise<number> {
  for (const port of BACKEND_PORTS) {
    if (await probePort(port)) {
      console.log(`[vite] Backend found on port ${port}`);
      return port;
    }
  }
  console.warn(
    `[vite] No backend found on ports ${BACKEND_PORTS.join(", ")}. Defaulting to ${BACKEND_PORTS[0]}.`,
  );
  return BACKEND_PORTS[0];
}

export default defineConfig(async () => {
  const backendPort = await findBackendPort();
  return {
    plugins: [react(), tailwindcss()],
    server: {
      port: 5173,
      proxy: {
        "/api": {
          target: `http://localhost:${backendPort}`,
          changeOrigin: true,
        },
      },
    },
  };
});
