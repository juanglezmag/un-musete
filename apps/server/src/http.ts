import type { IncomingMessage, ServerResponse } from "node:http";
import { createReadStream, existsSync, statSync } from "node:fs";
import path from "node:path";
import { GameError } from "./engine/errors.js";
import { iceServersResponse } from "./iceServers.js";
import {
  actOverHttp,
  joinOverHttp,
  memorySignals,
  parseClientEvent,
  stateOverHttp,
} from "./httpGame.js";
import type { RoomManager } from "./rooms.js";
import { normalizeRoomCode } from "./rooms.js";

const signals = memorySignals();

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
  void handleHttpAsync(req, res, rooms, webDist).catch((error: unknown) => {
    if (res.headersSent) return;
    if (error instanceof GameError) {
      sendJson(res, statusFor(error.code), { code: error.code, message: error.message });
      return;
    }
    sendJson(res, 500, { code: "INTERNAL", message: "Error inesperado del servidor." });
  });
}

async function handleHttpAsync(
  req: IncomingMessage,
  res: ServerResponse,
  rooms: RoomManager,
  webDist: string | null,
): Promise<void> {
  const url = new URL(req.url ?? "/", "http://localhost");

  if (req.method === "GET" && url.pathname === "/health") {
    sendJson(res, 200, { ok: true });
    return;
  }

  if (req.method === "GET" && url.pathname === "/api/rtc/ice-servers") {
    const sessionToken = header(req, "x-mus-session");
    sendJson(res, 200, iceServersResponse(rooms.hasSession(sessionToken)));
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

  const joinMatch = url.pathname.match(/^\/api\/rooms\/([^/]+)\/join$/);
  if (req.method === "POST" && joinMatch) {
    const body = await readJson(req);
    const sessionToken = typeof body.sessionToken === "string" ? body.sessionToken : undefined;
    const joined = joinOverHttp(
      rooms,
      decodeURIComponent(joinMatch[1]!),
      String(body.name ?? ""),
      sessionToken,
    );
    sendJson(res, 200, joined);
    return;
  }

  const stateMatch = url.pathname.match(/^\/api\/rooms\/([^/]+)\/state$/);
  if (req.method === "GET" && stateMatch) {
    const sessionToken = header(req, "x-mus-session");
    if (!sessionToken) {
      sendJson(res, 401, { code: "NOT_JOINED", message: "Primero entra en una sala." });
      return;
    }
    const roomCode = decodeURIComponent(stateMatch[1]!);
    const state = stateOverHttp(rooms, roomCode, sessionToken);
    sendJson(res, 200, { state, signals: signals.take(normalizeRoomCode(roomCode), state.myPlayerId) });
    return;
  }

  const actionMatch = url.pathname.match(/^\/api\/rooms\/([^/]+)\/action$/);
  if (req.method === "POST" && actionMatch) {
    const body = await readJson(req);
    const sessionToken = typeof body.sessionToken === "string" ? body.sessionToken : "";
    if (!sessionToken) {
      sendJson(res, 401, { code: "NOT_JOINED", message: "Primero entra en una sala." });
      return;
    }
    const state = actOverHttp(
      rooms,
      signals,
      decodeURIComponent(actionMatch[1]!),
      sessionToken,
      parseClientEvent(body.event),
    );
    sendJson(res, 200, { state });
    return;
  }

  if (url.pathname.startsWith("/api/")) {
    sendJson(res, 404, { code: "NOT_FOUND", message: "Ruta de API desconocida." });
    return;
  }

  if (webDist && (req.method === "GET" || req.method === "HEAD")) {
    serveStatic(req, res, webDist, url.pathname);
    return;
  }

  sendJson(res, 404, { code: "NOT_FOUND", message: "No encontrado." });
}

function serveStatic(req: IncomingMessage, res: ServerResponse, webDist: string, pathname: string): void {
  const safePath = pathname === "/" ? "/index.html" : pathname;
  const resolved = path.normalize(path.join(webDist, safePath));
  if (!resolved.startsWith(webDist)) {
    sendJson(res, 403, { code: "FORBIDDEN", message: "Prohibido." });
    return;
  }

  const filePath = existsSync(resolved) && statSync(resolved).isFile()
    ? resolved
    : path.join(webDist, "index.html");

  if (!existsSync(filePath)) {
    sendJson(res, 404, { code: "NOT_FOUND", message: "La aplicación web no está compilada." });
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

async function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.length;
    if (size > 32_768) {
      throw new GameError("BAD_JSON", "El cuerpo de la petición es demasiado grande.");
    }
    chunks.push(buffer);
  }
  if (chunks.length === 0) return {};
  try {
    const parsed = JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
    if (!parsed || typeof parsed !== "object") {
      throw new GameError("BAD_JSON", "El mensaje debe ser JSON.");
    }
    return parsed as Record<string, unknown>;
  } catch (error) {
    if (error instanceof GameError) throw error;
    throw new GameError("BAD_JSON", "El mensaje debe ser JSON.");
  }
}

function header(req: IncomingMessage, name: string): string {
  const value = req.headers[name];
  return typeof value === "string" ? value : "";
}

function statusFor(code: string): number {
  if (code === "ROOM_NOT_FOUND" || code === "PLAYER_NOT_FOUND") return 404;
  if (code === "NOT_JOINED") return 401;
  return 400;
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(payload),
  });
  res.end(payload);
}
