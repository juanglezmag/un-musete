import type { BetActionType, ClientEvent, Seat, ServerEvent } from "@mus/shared";
import type { WebSocket } from "ws";
import { GameError } from "./engine/errors.js";
import type { Room, RoomManager } from "./rooms.js";

type Session = {
  roomCode: string;
  playerId: string;
};

const sessions = new WeakMap<WebSocket, Session>();
const sockets = new Map<string, WebSocket>();

const BET_ACTIONS: readonly BetActionType[] = ["paso", "envido", "ordago", "quiero", "no_quiero"];

export function attachSocket(ws: WebSocket, rooms: RoomManager): void {
  ws.on("message", (raw) => {
    try {
      const event = parseEvent(raw.toString());
      handleEvent(ws, rooms, event);
    } catch (error) {
      sendError(ws, error);
    }
  });

  ws.on("close", () => {
    const session = sessions.get(ws);
    if (!session) return;
    if (sockets.get(session.playerId) === ws) {
      sockets.delete(session.playerId);
      rooms.noteTransportDrop(session.roomCode, session.playerId);
    }
  });
}

function handleEvent(ws: WebSocket, rooms: RoomManager, event: ClientEvent): void {
  if (event.type === "room:join") {
    joinRoom(ws, rooms, event.roomCode, event.name, event.sessionToken);
    return;
  }

  const session = sessions.get(ws);
  if (!session) {
    throw new GameError("NOT_JOINED", "Primero entra en una sala.");
  }
  const room = rooms.getRoom(session.roomCode);
  if (!room) {
    throw new GameError("ROOM_NOT_FOUND", "No se encuentra la sala.");
  }
  rooms.markSocketLive(room, session.playerId);

  switch (event.type) {
    case "pick_seat":
      rooms.pickSeat(room, session.playerId, event.seat);
      broadcastState(room, rooms);
      return;
    case "start":
      rooms.start(room, session.playerId);
      broadcastState(room, rooms);
      return;
    case "mus_decision":
      rooms.mus(room, session.playerId, event.mus);
      broadcastState(room, rooms);
      return;
    case "discard":
      rooms.discard(room, session.playerId, event.cardIndices);
      broadcastState(room, rooms);
      return;
    case "bet_action":
      rooms.bet(room, session.playerId, { action: event.action, amount: event.amount });
      broadcastState(room, rooms);
      return;
    case "next_round":
      rooms.nextRound(room, session.playerId, event.roundNumber);
      broadcastState(room, rooms);
      return;
    case "rtc:signal":
      relaySignal(room, session.playerId, event.toPlayerId, event.payload);
      return;
    case "rtc:media_state":
      rooms.setMedia(room, session.playerId, event.video, event.audio);
      broadcastState(room, rooms);
      return;
    default:
      throw new GameError("UNKNOWN_EVENT", "Evento desconocido.");
  }
}

function joinRoom(
  ws: WebSocket,
  rooms: RoomManager,
  roomCode: string,
  name: string,
  sessionToken?: string,
): void {
  const previous = sessions.get(ws);
  if (previous && sockets.get(previous.playerId) === ws) {
    sockets.delete(previous.playerId);
  }

  const { room, player } = rooms.join(roomCode, name, sessionToken);
  rooms.markSocketLive(room, player.playerId);
  sessions.set(ws, { roomCode: room.roomCode, playerId: player.playerId });
  sockets.set(player.playerId, ws);

  send(ws, {
    type: "room:joined",
    playerId: player.playerId,
    seat: player.seat,
    sessionToken: player.sessionToken,
  });
  broadcastState(room, rooms);
}

function relaySignal(room: Room, fromPlayerId: string, toPlayerId: string, payload: unknown): void {
  if (!room.players.has(fromPlayerId) || !room.players.has(toPlayerId)) {
    throw new GameError("PLAYER_NOT_FOUND", "Ese jugador no está en la sala.");
  }
  const target = sockets.get(toPlayerId);
  if (!target || target.readyState !== target.OPEN) {
    throw new GameError("PLAYER_OFFLINE", "Ese jugador no está conectado.");
  }
  send(target, { type: "rtc:signal", fromPlayerId, payload });
}

export function broadcastState(room: Room, rooms: RoomManager): void {
  for (const player of room.players.values()) {
    const socket = sockets.get(player.playerId);
    if (!socket || socket.readyState !== socket.OPEN) continue;
    send(socket, { type: "room:state", state: rooms.clientState(room, player.playerId) });
  }
}

function parseEvent(raw: string): ClientEvent {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new GameError("BAD_JSON", "El mensaje debe ser JSON.");
  }
  if (!data || typeof data !== "object" || !("type" in data) || typeof data.type !== "string") {
    throw new GameError("BAD_EVENT", "El mensaje debe incluir un tipo.");
  }
  return normalizeClientEvent(data as Record<string, unknown>);
}

function normalizeClientEvent(data: Record<string, unknown>): ClientEvent {
  switch (data.type) {
    case "room:join": {
      const event: ClientEvent = {
        type: "room:join",
        roomCode: String(data.roomCode ?? ""),
        name: String(data.name ?? ""),
      };
      if (typeof data.sessionToken === "string") {
        event.sessionToken = data.sessionToken;
      }
      return event;
    }
    case "pick_seat":
      return { type: "pick_seat", seat: data.seat as Seat };
    case "start":
      return { type: "start" };
    case "mus_decision":
      return { type: "mus_decision", mus: Boolean(data.mus) };
    case "discard":
      return {
        type: "discard",
        cardIndices: Array.isArray(data.cardIndices) ? data.cardIndices.map(Number) : [],
      };
    case "bet_action": {
      const action = data.action;
      if (typeof action !== "string" || !BET_ACTIONS.includes(action as BetActionType)) {
        throw new GameError("INVALID_ACTION", "Esa jugada no es válida.");
      }
      const event: ClientEvent = { type: "bet_action", action: action as BetActionType };
      if (typeof data.amount === "number") {
        event.amount = data.amount;
      }
      return event;
    }
    case "next_round": {
      const event: ClientEvent = { type: "next_round" };
      if (typeof data.roundNumber === "number") event.roundNumber = data.roundNumber;
      return event;
    }
    case "rtc:signal":
      return { type: "rtc:signal", toPlayerId: String(data.toPlayerId ?? ""), payload: data.payload };
    case "rtc:media_state":
      return { type: "rtc:media_state", video: Boolean(data.video), audio: Boolean(data.audio) };
    default:
      throw new GameError("UNKNOWN_EVENT", "Evento desconocido.");
  }
}

function send(ws: WebSocket, event: ServerEvent): void {
  ws.send(JSON.stringify(event));
}

function sendError(ws: WebSocket, error: unknown): void {
  if (error instanceof GameError) {
    send(ws, { type: "error", code: error.code, message: error.message });
    return;
  }
  send(ws, { type: "error", code: "INTERNAL", message: "Error inesperado del servidor." });
}
