import type { ClientRoomState } from "@mus/shared";
import { sql, withTransaction, type SqlQuery } from "./db.js";
import { GameError } from "./engine/errors.js";
import {
  actOverHttp,
  joinOverHttp,
  markStale,
  parseClientEvent,
  stateOverHttp,
  type SignalNote,
} from "./httpGame.js";
import { deserializeRoom, serializeRoom, type StoredRoom } from "./persist.js";
import { normalizeRoomCode, RoomManager, type Room } from "./rooms.js";

const ROOM_TTL_MS = 2 * 60 * 60 * 1000;

export async function hostedCreateRoom(): Promise<string> {
  const rooms = new RoomManager();
  await sweepExpired();
  const roomCode = rooms.createRoom();
  const room = rooms.getRoom(roomCode)!;
  await sql(
    "insert into mus_rooms (room_code, payload, last_activity) values ($1, $2::jsonb, now())",
    [roomCode, JSON.stringify(serializeRoom(room))],
  );
  return roomCode;
}

export async function hostedRoomInfo(roomCode: string) {
  const room = await loadRoom(normalizeRoomCode(roomCode));
  if (!room) return { exists: false, playerCount: 0, status: "lobby" as const };
  return { exists: true, playerCount: room.players.size, status: room.status };
}

export async function hostedJoin(roomCode: string, name: string, sessionToken?: string) {
  return mutate(roomCode, (rooms, room) => joinOverHttp(rooms, room.roomCode, name, sessionToken));
}

export async function hostedState(roomCode: string, sessionToken: string): Promise<{
  state: ClientRoomState;
  signals: SignalNote[];
}> {
  return mutate(roomCode, async (rooms, room, query) => {
    const state = stateOverHttp(rooms, room.roomCode, sessionToken);
    const player = [...room.players.values()].find((entry) => entry.sessionToken === sessionToken);
    const signals = player ? await takeSignals(query, room.roomCode, player.playerId) : [];
    return { state, signals };
  });
}

export async function hostedAction(roomCode: string, sessionToken: string, rawEvent: unknown) {
  const event = parseClientEvent(rawEvent);
  return mutate(roomCode, async (rooms, room, query) => {
    const signals = {
      push: (code: string, toPlayerId: string, fromPlayerId: string, payload: unknown) => {
        pendingSignals.push({ code, toPlayerId, fromPlayerId, payload });
      },
      take: () => [],
    };
    const pendingSignals: { code: string; toPlayerId: string; fromPlayerId: string; payload: unknown }[] = [];
    const state = actOverHttp(rooms, signals, room.roomCode, sessionToken, event);
    for (const signal of pendingSignals) {
      await query(
        "insert into mus_signals (room_code, to_player_id, from_player_id, payload) values ($1, $2, $3, $4::jsonb)",
        [signal.code, signal.toPlayerId, signal.fromPlayerId, JSON.stringify(signal.payload ?? null)],
      );
    }
    return state;
  });
}

async function mutate<T>(
  roomCode: string,
  fn: (rooms: RoomManager, room: Room, query: SqlQuery) => T | Promise<T>,
): Promise<T> {
  const code = normalizeRoomCode(roomCode);
  return withTransaction(async (query) => {
    const rows = await query<{ payload: StoredRoom }>(
      "select payload from mus_rooms where room_code = $1 for update",
      [code],
    );
    const stored = rows[0]?.payload;
    if (!stored) throw new GameError("ROOM_NOT_FOUND", "Room not found.");
    const room = deserializeRoom(typeof stored === "string" ? JSON.parse(stored) as StoredRoom : stored);
    if (Date.now() - room.lastActivity > ROOM_TTL_MS) {
      await query("delete from mus_rooms where room_code = $1", [code]);
      throw new GameError("ROOM_NOT_FOUND", "Room not found.");
    }
    markStale(room);
    const rooms = new RoomManager();
    rooms.rooms.set(room.roomCode, room);
    const result = await fn(rooms, room, query);
    const saved = rooms.getRoom(code) ?? room;
    await query(
      "update mus_rooms set payload = $2::jsonb, last_activity = now() where room_code = $1",
      [code, JSON.stringify(serializeRoom(saved))],
    );
    return result;
  });
}

async function loadRoom(roomCode: string): Promise<Room | null> {
  const rows = await sql<{ payload: StoredRoom }>("select payload from mus_rooms where room_code = $1", [roomCode]);
  const stored = rows[0]?.payload;
  if (!stored) return null;
  const room = deserializeRoom(typeof stored === "string" ? JSON.parse(stored) as StoredRoom : stored);
  if (Date.now() - room.lastActivity > ROOM_TTL_MS) return null;
  return room;
}

async function takeSignals(query: SqlQuery, roomCode: string, playerId: string): Promise<SignalNote[]> {
  const rows = await query<{ from_player_id: string; payload: unknown }>(
    "delete from mus_signals where room_code = $1 and to_player_id = $2 returning from_player_id, payload",
    [roomCode, playerId],
  );
  return rows.map((row) => ({ fromPlayerId: row.from_player_id, payload: row.payload }));
}

async function sweepExpired(): Promise<void> {
  await sql("delete from mus_rooms where last_activity < now() - interval '2 hours'");
  await sql("delete from mus_signals where created_at < now() - interval '2 hours'");
}
