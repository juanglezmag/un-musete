import { describe, expect, it } from "vitest";
import { createServer } from "node:http";
import { WebSocketServer, WebSocket } from "ws";
import { WS_PATH } from "@mus/shared";
import { handleHttp } from "../src/http.js";
import { RoomManager } from "../src/rooms.js";
import { attachSocket } from "../src/ws.js";
import { GameError } from "../src/engine/index.js";

function sitFour(rooms: RoomManager, roomCode: string) {
  const players = ["Ana", "Luis", "Mara", "Paco"].map((name, seat) => {
    const joined = rooms.join(roomCode, name);
    rooms.pickSeat(joined.room, joined.player.playerId, seat as 0 | 1 | 2 | 3);
    return joined.player;
  });
  return players;
}

describe("rooms", () => {
  it("creates a 6-character room code and reports info", () => {
    const rooms = new RoomManager();
    const roomCode = rooms.createRoom();
    expect(roomCode).toMatch(/^[A-Z2-9]{6}$/);
    expect(rooms.roomInfo(roomCode)).toEqual({
      exists: true,
      playerCount: 0,
      status: "lobby",
    });
    expect(rooms.roomInfo("ZZZZZZ").exists).toBe(false);
  });

  it("lets a session token reclaim the same seat and hand", () => {
    const rooms = new RoomManager();
    const roomCode = rooms.createRoom();
    const players = sitFour(rooms, roomCode);
    const room = rooms.getRoom(roomCode)!;
    rooms.start(room, players[0]!.playerId);

    const before = rooms.clientState(room, players[1]!.playerId);
    expect(before.myHand).toHaveLength(4);
    expect(before.mySeat).toBe(1);

    rooms.disconnect(roomCode, players[1]!.playerId);
    const disconnected = rooms.clientState(room, players[0]!.playerId);
    expect(disconnected.seats[1]?.connected).toBe(false);

    const rejoined = rooms.join(roomCode, "Luis", players[1]!.sessionToken);
    expect(rejoined.rejoined).toBe(true);
    expect(rejoined.player.playerId).toBe(players[1]!.playerId);
    expect(rejoined.player.seat).toBe(1);

    const after = rooms.clientState(room, rejoined.player.playerId);
    expect(after.mySeat).toBe(1);
    expect(after.myHand).toEqual(before.myHand);
    expect(after.seats[1]?.connected).toBe(true);
  });

  it("hides other players' hands until scoring", () => {
    const rooms = new RoomManager();
    const roomCode = rooms.createRoom();
    const players = sitFour(rooms, roomCode);
    const room = rooms.getRoom(roomCode)!;
    rooms.start(room, players[0]!.playerId);
    const view = rooms.clientState(room, players[0]!.playerId);
    expect(view.myHand).toHaveLength(4);
    expect(view.roundSummary).toBeNull();
    expect(JSON.stringify(view)).not.toContain(JSON.stringify(rooms.clientState(room, players[1]!.playerId).myHand));
  });

  it("expires idle rooms after the TTL", () => {
    let now = 1_000;
    const rooms = new RoomManager({ ttlMs: 50, now: () => now });
    const roomCode = rooms.createRoom();
    now = 1_060;
    expect(rooms.getRoom(roomCode)).toBeUndefined();
  });

  it("rejects a fifth player and a taken seat", () => {
    const rooms = new RoomManager();
    const roomCode = rooms.createRoom();
    sitFour(rooms, roomCode);
    expect(() => rooms.join(roomCode, "Extra")).toThrow(GameError);
    const room = rooms.getRoom(roomCode)!;
    const first = [...room.players.values()][0]!;
    expect(() => rooms.pickSeat(room, first.playerId, 1)).toThrow(GameError);
  });
});

describe("http and websocket", () => {
  it("serves health, rooms, and reconnection over the wire", async () => {
    const rooms = new RoomManager();
    const server = createServer((req, res) => handleHttp(req, res, rooms, null));
    const wss = new WebSocketServer({ noServer: true });
    server.on("upgrade", (req, socket, head) => {
      wss.handleUpgrade(req, socket, head, (ws) => attachSocket(ws, rooms));
    });

    await new Promise<void>((resolve) => server.listen(0, resolve));
    const address = server.address();
    if (!address || typeof address === "string") {
      throw new Error("No port");
    }
    const base = `http://127.0.0.1:${address.port}`;

    const health = await fetch(`${base}/health`);
    expect(await health.json()).toEqual({ ok: true });

    const created = await fetch(`${base}/api/rooms`, { method: "POST" });
    const { roomCode } = (await created.json()) as { roomCode: string };
    expect(roomCode).toHaveLength(6);

    const info = await fetch(`${base}/api/rooms/${roomCode}`);
    expect(await info.json()).toMatchObject({ exists: true, playerCount: 0, status: "lobby" });

    const socket = new WebSocket(`ws://127.0.0.1:${address.port}${WS_PATH}`);
    const joined = await waitFor(socket, "room:joined", () => {
      socket.send(JSON.stringify({ type: "room:join", roomCode, name: "Ana" }));
    });
    expect(joined.playerId).toBeTruthy();
    expect(joined.sessionToken).toBeTruthy();

    socket.close();
    await new Promise((resolve) => socket.once("close", resolve));

    const again = new WebSocket(`ws://127.0.0.1:${address.port}${WS_PATH}`);
    const rejoined = await waitFor(again, "room:joined", () => {
      again.send(JSON.stringify({
        type: "room:join",
        roomCode,
        name: "Ana",
        sessionToken: joined.sessionToken,
      }));
    });
    expect(rejoined.playerId).toBe(joined.playerId);

    again.close();
    wss.close();
    await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
  });
});

function waitFor(socket: WebSocket, type: string, start: () => void): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timed out waiting for ${type}`)), 3000);
    socket.on("message", (raw) => {
      const event = JSON.parse(String(raw)) as Record<string, unknown>;
      if (event.type === type) {
        clearTimeout(timer);
        resolve(event);
      }
    });
    socket.on("open", start);
    if (socket.readyState === socket.OPEN) start();
  });
}
