import { WebSocketServer } from "ws";
import { config } from "../config.js";
import { findSessionUser } from "./sessions.js";

function parseCookieHeader(header = "") {
  const map = {};
  for (const part of String(header).split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) map[key] = decodeURIComponent(val);
  }
  return map;
}

export function createRealtimeHub(httpServer) {
  const wss = new WebSocketServer({ server: httpServer, path: "/ws" });
  const clients = new Set();

  wss.on("connection", (ws, req) => {
    const cookies = parseCookieHeader(req.headers.cookie || "");
    const session = findSessionUser(cookies[config.sessionCookieName]);
    if (!session) {
      ws.close(4401, "Unauthorized");
      return;
    }

    const user = session.user;
    const effectiveHouse =
      user.role !== "member" && user.admin_house ? user.admin_house : user.house;

    const meta = {
      ws,
      userId: user.id,
      house: effectiveHouse || "",
      role: user.role || "member",
    };
    clients.add(meta);

    ws.on("close", () => {
      clients.delete(meta);
    });
    ws.on("error", () => {
      clients.delete(meta);
    });
    ws.send(JSON.stringify({ type: "ready", userId: user.id }));
  });

  function broadcastChat(payload) {
    const serialized = JSON.stringify({ type: "chat:message", ...payload });
    for (const client of clients) {
      if (client.ws.readyState !== 1) continue;
      if (payload.channel === "global") {
        client.ws.send(serialized);
      } else if (payload.channel === "house") {
        if (client.house === payload.house || client.role === "full") {
          client.ws.send(serialized);
        }
      } else if (payload.channel === "private") {
        if (client.userId === payload.senderId || client.userId === payload.recipientId) {
          client.ws.send(serialized);
        }
      }
    }
  }

  function broadcastEvent(type, data = {}) {
    const serialized = JSON.stringify({ type, ...data });
    for (const client of clients) {
      if (client.ws.readyState === 1) client.ws.send(serialized);
    }
  }

  return { wss, broadcastChat, broadcastEvent };
}
