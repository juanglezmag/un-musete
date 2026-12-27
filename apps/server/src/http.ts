import type { IncomingMessage, ServerResponse } from "node:http";
import { createReadStream, existsSync, statSync } from "node:fs";
import path from "node:path";
import type { RoomManager } from "./rooms.js";
import { normalizeRoomCode } from "./rooms.js";

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".map": "application/json; charset=utf-8",
};

export function handleHttp(
  req: IncomingMessage,
  res: ServerResponse,
  rooms: RoomManager,
  webDist: string | null,
): void {
  const url = new URL(req.url ?? "/", "http://localhost");

  if (req.method === "GET" && url.pathname === "/health") {
    sendJson(res, 200, { ok: true });
    return;
  }

  if (req.method === "POST" && url.pathname === "/api/rooms") {
    const roomCode = rooms.createRoom();
    sendJson(res, 201, { roomCode });
    return;
  }

  const roomMatch = url.pathname.match(/^\/api\/rooms\/([^/]+)$/);
  if (req.method === "GET" && roomMatch) {
    const roomCode = normalizeRoomCode(decodeURIComponent(roomMatch[1]!));
    sendJson(res, 200, rooms.roomInfo(roomCode));
    return;
  }

  if (url.pathname.startsWith("/api/")) {
    sendJson(res, 404, { code: "NOT_FOUND", message: "Unknown API route." });
    return;
  }

  if (webDist && (req.method === "GET" || req.method === "HEAD")) {
    serveStatic(req, res, webDist, url.pathname);
    return;
  }

  sendJson(res, 404, { code: "NOT_FOUND", message: "Not found." });
}

function serveStatic(req: IncomingMessage, res: ServerResponse, webDist: string, pathname: string): void {
  const safePath = pathname === "/" ? "/index.html" : pathname;
  const resolved = path.normalize(path.join(webDist, safePath));
  if (!resolved.startsWith(webDist)) {
    sendJson(res, 403, { code: "FORBIDDEN", message: "Forbidden." });
    return;
  }

  const filePath = existsSync(resolved) && statSync(resolved).isFile()
    ? resolved
    : path.join(webDist, "index.html");

  if (!existsSync(filePath)) {
    sendJson(res, 404, { code: "NOT_FOUND", message: "Web app is not built." });
    return;
  }

  const ext = path.extname(filePath);
  res.writeHead(200, { "content-type": MIME[ext] ?? "application/octet-stream" });
  if (req.method === "HEAD") {
    res.end();
    return;
  }
  createReadStream(filePath).pipe(res);
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(payload),
  });
  res.end(payload);
}
