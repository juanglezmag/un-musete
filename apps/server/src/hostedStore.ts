import type { ClientRoomState } from "@mus/shared";
import { sql, withTransaction, type SqlQuery } from "./db.js";
import { GameError } from "./engine/errors.js";
import {
  actOverHttp,
  joinOverHttp,
  markFresh,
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

export async function hostedHasSession(sessionToken: string): Promise<boolean> {
  if (!sessionToken) return false;
  const rows = await sql<{ ok: number }>(
    `select 1 as ok
     from mus_rooms, jsonb_array_elements(payload->'players') elem
     where elem->>'sessionToken' = $1
     limit 1`,
    [sessionToken],
  );
  return rows.length > 0;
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
  const code = normalizeRoomCode(roomCode);
  const room = await loadRoom(code);
  if (!room) throw new GameError("ROOM_NOT_FOUND", "No se encuentra la sala.");
  const player = [...room.players.values()].find((entry) => entry.sessionToken === sessionToken);
  if (!player) throw new GameError("PLAYER_NOT_FOUND", "No se encuentra el jugador.");

  const now = Date.now();
  markFresh(room, player.playerId, now);
  const rooms = new RoomManager();
  rooms.rooms.set(room.roomCode, room);
  const before = clockSignature(room);
  rooms.refreshPresence(room);
  const timedOut = room.turnTimeoutAt !== null && now >= room.turnTimeoutAt;
  if (clockSignature(room) !== before || timedOut) {
    return mutate(code, async (lockedRooms, lockedRoom, query) => {
      const state = stateOverHttp(lockedRooms, lockedRoom.roomCode, sessionToken);
      const signals = await takeSignals(query, lockedRoom.roomCode, state.myPlayerId);
      return { state, signals };
    });
  }

  await touchLastSeen(code, sessionToken, now);
  const signals = await takeSignals(sql, code, player.playerId);
  return { state: rooms.clientState(room, player.playerId), signals };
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
    if (!stored) throw new GameError("ROOM_NOT_FOUND", "No se encuentra la sala.");
    const room = deserializeRoom(typeof stored === "string" ? JSON.parse(stored) as StoredRoom : stored);
    if (Date.now() - room.lastActivity > ROOM_TTL_MS) {
      await query("delete from mus_rooms where room_code = $1", [code]);
      throw new GameError("ROOM_NOT_FOUND", "No se encuentra la sala.");
    }
    const rooms = new RoomManager();
    rooms.rooms.set(room.roomCode, room);
    rooms.refreshPresence(room);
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

let signalTail = Promise.resolve();

function withSignalLock<T>(fn: () => Promise<T>): Promise<T> {
  const run = signalTail.then(fn, fn);
  signalTail = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

async function takeSignals(query: SqlQuery, roomCode: string, playerId: string): Promise<SignalNote[]> {
  return withSignalLock(async () => {
    const rows = await query<{ id: number | string; from_player_id: string; payload: unknown }>(
      "delete from mus_signals where room_code = $1 and to_player_id = $2 returning id, from_player_id, payload",
      [roomCode, playerId],
    );
    rows.sort((left, right) => Number(left.id) - Number(right.id));
    return rows.map((row) => ({ fromPlayerId: row.from_player_id, payload: row.payload }));
  });
}

async function touchLastSeen(roomCode: string, sessionToken: string, now: number): Promise<void> {
  await sql(
    `update mus_rooms
     set payload = jsonb_set(
       payload,
       '{players}',
       (
         select coalesce(jsonb_agg(
           case
             when elem->>'sessionToken' = $2
               then elem || jsonb_build_object('lastSeen', $3::bigint, 'connected', true)
             else elem
           end
           order by ord
         ), '[]'::jsonb)
         from jsonb_array_elements(payload->'players') with ordinality as t(elem, ord)
       )
     ),
     last_activity = now()
     where room_code = $1`,
    [roomCode, sessionToken, now],
  );
}

function clockSignature(room: Room): string {
  const connected = [...room.players.values()]
    .map((entry) => `${entry.playerId}:${entry.connected ? 1 : 0}`)
    .join("|");
  return `${connected}:${room.turnTimeoutAt ?? ""}:${room.timeoutSeat ?? ""}`;
}

async function sweepExpired(): Promise<void> {
  await sql("delete from mus_rooms where last_activity < now() - interval '2 hours'");
  await sql("delete from mus_signals where created_at < now() - interval '2 hours'");
}
