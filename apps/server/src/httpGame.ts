import type { BetActionType, ClientEvent, Seat } from "@mus/shared";
import { GameError } from "./engine/errors.js";
import { RoomManager, type Room } from "./rooms.js";

const BET_ACTIONS: readonly BetActionType[] = ["paso", "envido", "ordago", "quiero", "no_quiero"];

export type SignalNote = { fromPlayerId: string; payload: unknown };

export type SignalQueue = {
  push: (roomCode: string, toPlayerId: string, fromPlayerId: string, payload: unknown) => void;
  take: (roomCode: string, playerId: string) => SignalNote[];
};

export function memorySignals(): SignalQueue {
  const queues = new Map<string, SignalNote[]>();
  return {
    push(roomCode, toPlayerId, fromPlayerId, payload) {
      const key = `${roomCode}:${toPlayerId}`;
      const list = queues.get(key) ?? [];
      list.push({ fromPlayerId, payload });
      queues.set(key, list);
    },
    take(roomCode, playerId) {
      const key = `${roomCode}:${playerId}`;
      const list = queues.get(key) ?? [];
      queues.delete(key);
      return list;
    },
  };
}

export function markFresh(room: Room, playerId: string, now = Date.now()): void {
  const player = room.players.get(playerId);
  if (!player) return;
  player.connected = true;
  player.lastSeen = now;
  player.httpSeen = true;
  player.transportDroppedAt = undefined;
}

export function joinOverHttp(
  rooms: RoomManager,
  roomCode: string,
  name: string,
  sessionToken?: string,
): { playerId: string; seat: Seat | null; sessionToken: string; state: ReturnType<RoomManager["clientState"]> } {
  const { room, player } = rooms.join(roomCode, name, sessionToken);
  markFresh(room, player.playerId);
  rooms.tick(room);
  return {
    playerId: player.playerId,
    seat: player.seat,
    sessionToken: player.sessionToken,
    state: rooms.clientState(room, player.playerId),
  };
}

export function stateOverHttp(rooms: RoomManager, roomCode: string, sessionToken: string) {
  const room = rooms.getRoom(roomCode);
  if (!room) throw new GameError("ROOM_NOT_FOUND", "No se encuentra la sala.");
  const player = [...room.players.values()].find((entry) => entry.sessionToken === sessionToken);
  if (!player) throw new GameError("PLAYER_NOT_FOUND", "No se encuentra el jugador.");
  markFresh(room, player.playerId);
  rooms.tick(room);
  return rooms.clientState(room, player.playerId);
}

export function actOverHttp(
  rooms: RoomManager,
  signals: SignalQueue,
  roomCode: string,
  sessionToken: string,
  event: ClientEvent,
): ReturnType<RoomManager["clientState"]> {
  const room = rooms.getRoom(roomCode);
  if (!room) throw new GameError("ROOM_NOT_FOUND", "No se encuentra la sala.");
  const player = [...room.players.values()].find((entry) => entry.sessionToken === sessionToken);
  if (!player) throw new GameError("PLAYER_NOT_FOUND", "No se encuentra el jugador.");
  markFresh(room, player.playerId);
  rooms.tick(room);

  switch (event.type) {
    case "pick_seat":
      rooms.pickSeat(room, player.playerId, event.seat);
      break;
    case "start":
      rooms.start(room, player.playerId);
      break;
    case "mus_decision":
      rooms.mus(room, player.playerId, event.mus);
      break;
    case "discard":
      rooms.discard(room, player.playerId, event.cardIndices);
      break;
    case "bet_action":
      rooms.bet(room, player.playerId, { action: event.action, amount: event.amount });
      break;
    case "next_round":
      rooms.nextRound(room, player.playerId, event.roundNumber);
      break;
    case "rtc:media_state":
      rooms.setMedia(room, player.playerId, event.video, event.audio);
      break;
    case "rtc:signal":
      if (!room.players.has(event.toPlayerId)) {
        throw new GameError("PLAYER_NOT_FOUND", "Ese jugador no está en la sala.");
      }
      signals.push(room.roomCode, event.toPlayerId, player.playerId, event.payload);
      break;
    default:
      throw new GameError("UNKNOWN_EVENT", "Evento desconocido.");
  }

  return rooms.clientState(room, player.playerId);
}

export function parseClientEvent(data: unknown): ClientEvent {
  if (!data || typeof data !== "object" || !("type" in data) || typeof data.type !== "string") {
    throw new GameError("BAD_EVENT", "El mensaje debe incluir un tipo.");
  }
  const record = data as Record<string, unknown>;
  switch (record.type) {
    case "pick_seat":
      return { type: "pick_seat", seat: record.seat as Seat };
    case "start":
      return { type: "start" };
    case "mus_decision":
      return { type: "mus_decision", mus: Boolean(record.mus) };
    case "discard":
      return {
        type: "discard",
        cardIndices: Array.isArray(record.cardIndices) ? record.cardIndices.map(Number) : [],
      };
    case "bet_action": {
      const action = record.action;
      if (typeof action !== "string" || !BET_ACTIONS.includes(action as BetActionType)) {
        throw new GameError("INVALID_ACTION", "Esa jugada no es válida.");
      }
      const event: ClientEvent = { type: "bet_action", action: action as BetActionType };
      if (typeof record.amount === "number") event.amount = record.amount;
      return event;
    }
    case "next_round": {
      const event: ClientEvent = { type: "next_round" };
      if (typeof record.roundNumber === "number") event.roundNumber = record.roundNumber;
      return event;
    }
    case "rtc:signal":
      return { type: "rtc:signal", toPlayerId: String(record.toPlayerId ?? ""), payload: record.payload };
    case "rtc:media_state":
      return { type: "rtc:media_state", video: Boolean(record.video), audio: Boolean(record.audio) };
    default:
      throw new GameError("UNKNOWN_EVENT", "Evento desconocido.");
  }
}
