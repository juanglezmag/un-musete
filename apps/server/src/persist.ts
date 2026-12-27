import type { GameState } from "./engine/game.js";
import { defaultRng } from "./engine/cards.js";
import type { Room, RoomPlayer } from "./rooms.js";

export type StoredRoom = {
  roomCode: string;
  status: Room["status"];
  players: RoomPlayer[];
  seats: Room["seats"];
  game: Omit<GameState, "rng"> | null;
  lastActivity: number;
};

export function serializeRoom(room: Room): StoredRoom {
  const game = room.game
    ? (({ rng: _rng, ...rest }) => rest)(room.game)
    : null;
  return {
    roomCode: room.roomCode,
    status: room.status,
    players: [...room.players.values()],
    seats: [...room.seats],
    game,
    lastActivity: room.lastActivity,
  };
}

export function deserializeRoom(stored: StoredRoom): Room {
  const players = new Map(stored.players.map((player) => [player.playerId, { ...player }]));
  return {
    roomCode: stored.roomCode,
    status: stored.status,
    players,
    seats: [...stored.seats],
    game: stored.game ? { ...stored.game, rng: defaultRng } : null,
    lastActivity: stored.lastActivity,
  };
}
