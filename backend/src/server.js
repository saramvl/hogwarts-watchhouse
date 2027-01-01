import http from "node:http";
import { getDb, closeDb } from "../db/index.js";
import { seedDatabase } from "../db/seed.js";
import { createApp } from "./app.js";
import { config } from "./config.js";
import { createRealtimeHub } from "./services/ws.js";

async function start() {
  const db = getDb();
  await seedDatabase(db, { quiet: true });

  let realtime = null;
  const app = createApp({ getRealtime: () => realtime });
  const server = http.createServer(app);
  realtime = createRealtimeHub(server);

  server.listen(config.port, config.host, () => {
    console.log(`[watchhouse-backend] listening at http://${config.host}:${config.port}`);
    console.log(`[watchhouse-backend] API base: http://${config.host}:${config.port}/api/v1`);
    console.log(`[watchhouse-backend] WebSocket: ws://${config.host}:${config.port}/ws`);
    if (config.serveFrontend) {
      console.log(`[watchhouse-backend] Frontend served at http://${config.host}:${config.port}/`);
    }
  });

  const shutdown = () => {
    server.close(() => {
      closeDb();
      process.exit(0);
    });
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

start().catch((err) => {
  console.error("[watchhouse-backend] failed to start:", err);
  process.exit(1);
});
