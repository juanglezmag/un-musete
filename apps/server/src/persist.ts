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
  turnTimeoutAt?: number | null;
  timeoutSeat?: Room["timeoutSeat"];
  timeoutKey?: string | null;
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
    turnTimeoutAt: room.turnTimeoutAt,
    timeoutSeat: room.timeoutSeat,
    timeoutKey: room.timeoutKey,
  };
}

export function deserializeRoom(stored: StoredRoom): Room {
  const players = new Map(stored.players.map((player) => [player.playerId, { ...player }]));
  return {
    roomCode: stored.roomCode,
    status: stored.status,
    players,
    seats: [...stored.seats],
    game: stored.game
      ? {
          ...stored.game,
          roundNumber: stored.game.roundNumber ?? 1,
          refusedSeats: stored.game.refusedSeats ?? [],
          readyForNext: stored.game.readyForNext ?? [],
          scoreBefore: stored.game.scoreBefore ?? [0, 0],
          juegoWinnerThisHand: stored.game.juegoWinnerThisHand ?? null,
          rng: defaultRng,
        }
      : null,
    lastActivity: stored.lastActivity,
    turnTimeoutAt: stored.turnTimeoutAt ?? null,
    timeoutSeat: stored.timeoutSeat ?? null,
    timeoutKey: stored.timeoutKey ?? null,
  };
}
