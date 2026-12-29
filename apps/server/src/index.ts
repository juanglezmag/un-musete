import { createServer } from "node:http";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { WebSocketServer } from "ws";
import { WS_PATH } from "@mus/shared";
import { handleHttp } from "./http.js";
import { RoomManager } from "./rooms.js";
import { attachSocket, broadcastState } from "./ws.js";

const PORT = Number(process.env.PORT ?? 3001);
const ROOM_TTL_MS = Number(process.env.ROOM_TTL_MS ?? 2 * 60 * 60 * 1000);

const rooms = new RoomManager({ ttlMs: ROOM_TTL_MS });
const webDist = resolveWebDist();

const server = createServer((req, res) => {
  handleHttp(req, res, rooms, webDist);
});

const wss = new WebSocketServer({ noServer: true });

server.on("upgrade", (req, socket, head) => {
  const url = new URL(req.url ?? "/", "http://localhost");
  if (url.pathname !== WS_PATH) {
    socket.destroy();
    return;
  }
  wss.handleUpgrade(req, socket, head, (ws) => {
    attachSocket(ws, rooms);
  });
});

const sweeper = setInterval(() => rooms.sweep(), 60_000);
sweeper.unref();

const ticker = setInterval(() => {
  for (const room of rooms.rooms.values()) {
    if (rooms.tick(room)) broadcastState(room, rooms);
  }
}, 1_000);
ticker.unref();

server.listen(PORT, () => {
  const mode = webDist ? `serving ${webDist}` : "API only (web dist not found)";
  console.log(`Mus server listening on ${PORT} (${mode})`);
});

function resolveWebDist(): string | null {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const serverRoot = path.basename(here) === "dist" || path.basename(here) === "src"
    ? path.resolve(here, "..")
    : here;
  const dist = path.resolve(serverRoot, "../web/dist");
  return existsSync(dist) ? dist : null;
}
