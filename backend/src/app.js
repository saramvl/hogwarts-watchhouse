import path from "node:path";
import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import { REPO_ROOT, config } from "./config.js";
import { errorHandler, notFoundHandler } from "./lib/errors.js";
import { attachAuth } from "./middleware/auth.js";
import adminRoutes from "./routes/admin.routes.js";
import authRoutes from "./routes/auth.routes.js";
import { createChatRouter } from "./routes/chat.routes.js";
import hubRoutes from "./routes/hub.routes.js";
import meRoutes from "./routes/me.routes.js";
import questsRoutes from "./routes/quests.routes.js";
import riddleRoutes from "./routes/riddle.routes.js";
import scrollsRoutes from "./routes/scrolls.routes.js";
import sortingRoutes from "./routes/sorting.routes.js";

export function createApp({ getRealtime = () => null } = {}) {
  const app = express();

  if (config.trustProxy) {
    app.set("trust proxy", 1);
  }

  app.use(
    helmet({
      // Allow inline scripts/styles on existing static HTML pages when served directly by Express
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
    })
  );

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin) {
          callback(null, true);
          return;
        }
        if (config.frontendOrigins.includes(origin)) {
          callback(null, true);
          return;
        }
        callback(new Error(`CORS: origin ${origin} not allowed`));
      },
      credentials: true,
    })
  );

  app.use(express.json({ limit: "256kb" }));
  app.use(cookieParser());
  app.use(attachAuth);

  app.get("/api/v1/health", (_req, res) => {
    res.json({ ok: true, status: "healthy", time: new Date().toISOString() });
  });

  app.use("/api/v1/auth", authRoutes);
  app.use("/api/v1/me", meRoutes);
  app.use("/api/v1/sorting", sortingRoutes);
  app.use("/api/v1/hub", hubRoutes);
  app.use("/api/v1/quests", questsRoutes);
  app.use("/api/v1/riddle", riddleRoutes);
  app.use("/api/v1/chat", createChatRouter(getRealtime));
  app.use("/api/v1/scrolls", scrollsRoutes);
  app.use("/api/v1/admin", adminRoutes);

  // Never fall through to static files for unknown API paths
  app.use("/api", notFoundHandler);

  if (config.serveFrontend) {
    // Block access to /backend and dotfiles when serving repo root statically
    app.use((req, res, next) => {
      if (/^\/(backend|tools|\.git|\.github)(\/|$)/i.test(req.path)) {
        res.status(404).end();
        return;
      }
      next();
    });
    app.use(express.static(REPO_ROOT, { extensions: ["html"] }));
    app.get("/", (_req, res) => {
      res.sendFile(path.join(REPO_ROOT, "index.html"));
    });
  }

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
