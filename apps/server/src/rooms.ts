import type {
  BetActionPayload,
  Card,
  ClientRoomState,
  RoomStatus,
  Seat,
  SeatPlayer,
} from "@mus/shared";
import { randomBytes, randomUUID } from "node:crypto";
import {
  applyBet,
  applyDiscard,
  applyMus,
  applyNextRound,
  currentBetState,
  GameError,
  legalActions as gameLegalActions,
  scoresOf,
  startMatch,
  type GameState,
} from "./engine/index.js";

const ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const ROOM_CODE_LENGTH = 6;
const MAX_NAME_LENGTH = 24;

export type RoomPlayer = {
  playerId: string;
  name: string;
  sessionToken: string;
  seat: Seat | null;
  connected: boolean;
  video: boolean;
  audio: boolean;
  lastSeen?: number;
};

export type Room = {
  roomCode: string;
  status: RoomStatus;
  players: Map<string, RoomPlayer>;
  seats: [string | null, string | null, string | null, string | null];
  game: GameState | null;
  lastActivity: number;
};

export type RoomInfo = {
  exists: boolean;
  playerCount: number;
  status: RoomStatus;
};

export class RoomManager {
  readonly rooms = new Map<string, Room>();
  readonly ttlMs: number;
  private readonly now: () => number;

  constructor(options: { ttlMs?: number; now?: () => number } = {}) {
    this.ttlMs = options.ttlMs ?? 2 * 60 * 60 * 1000;
    this.now = options.now ?? Date.now;
  }

  createRoom(): string {
    this.sweep();
    let roomCode = makeRoomCode();
    while (this.rooms.has(roomCode)) {
      roomCode = makeRoomCode();
    }
    const room: Room = {
      roomCode,
      status: "lobby",
      players: new Map(),
      seats: [null, null, null, null],
      game: null,
      lastActivity: this.now(),
    };
    this.rooms.set(roomCode, room);
    return roomCode;
  }

  getRoom(roomCode: string): Room | undefined {
    this.sweep();
    return this.rooms.get(normalizeRoomCode(roomCode));
  }

  roomInfo(roomCode: string): RoomInfo {
    const room = this.getRoom(roomCode);
    if (!room) {
      return { exists: false, playerCount: 0, status: "lobby" };
    }
    return {
      exists: true,
      playerCount: room.players.size,
      status: room.status,
    };
  }

  join(
    roomCode: string,
    name: string,
    sessionToken?: string,
  ): { room: Room; player: RoomPlayer; rejoined: boolean } {
    const room = this.requireRoom(roomCode);
    this.touch(room);

    if (sessionToken) {
      const existing = [...room.players.values()].find((player) => player.sessionToken === sessionToken);
      if (existing) {
        existing.connected = true;
        existing.lastSeen = this.now();
        return { room, player: existing, rejoined: true };
      }
    }

    const trimmed = name.trim();
    if (trimmed.length < 1 || trimmed.length > MAX_NAME_LENGTH) {
      throw new GameError("INVALID_NAME", "Name must be 1 to 24 characters.");
    }
    if (room.players.size >= 4) {
      throw new GameError("ROOM_FULL", "This room already has 4 players.");
    }
    if (room.status !== "lobby") {
      throw new GameError("GAME_IN_PROGRESS", "This room is already playing.");
    }

    const player: RoomPlayer = {
      playerId: randomUUID(),
      name: trimmed,
      sessionToken: randomBytes(24).toString("hex"),
      seat: null,
      connected: true,
      video: false,
      audio: false,
      lastSeen: this.now(),
    };
    room.players.set(player.playerId, player);
    return { room, player, rejoined: false };
  }

  disconnect(roomCode: string, playerId: string): void {
    const room = this.rooms.get(normalizeRoomCode(roomCode));
    if (!room) return;
    const player = room.players.get(playerId);
    if (!player) return;
    player.connected = false;
    this.touch(room);
  }

  pickSeat(room: Room, playerId: string, seat: Seat): void {
    this.touch(room);
    if (room.status !== "lobby") {
      throw new GameError("INVALID_PHASE", "Seats can only be picked in the lobby.");
    }
    if (seat !== 0 && seat !== 1 && seat !== 2 && seat !== 3) {
      throw new GameError("INVALID_SEAT", "Seat must be 0, 1, 2, or 3.");
    }
    const player = this.requirePlayer(room, playerId);
    const occupant = room.seats[seat];
    if (occupant && occupant !== playerId) {
      throw new GameError("SEAT_TAKEN", "That seat is already taken.");
    }
    if (player.seat !== null) {
      room.seats[player.seat] = null;
    }
    player.seat = seat;
    room.seats[seat] = playerId;
  }

  start(room: Room, playerId: string): void {
    this.touch(room);
    this.requirePlayer(room, playerId);
    if (room.status !== "lobby") {
      throw new GameError("INVALID_PHASE", "The match has already started.");
    }
    if (room.seats.some((id) => id === null)) {
      throw new GameError("SEATS_INCOMPLETE", "All 4 seats must be filled.");
    }
    const allConnected = room.seats.every((id) => id !== null && room.players.get(id)?.connected);
    if (!allConnected) {
      throw new GameError("PLAYERS_DISCONNECTED", "All 4 seated players must be connected.");
    }
    room.game = startMatch();
    room.status = "playing";
  }

  mus(room: Room, playerId: string, mus: boolean): void {
    const { game, seat } = this.requireSeatedGame(room, playerId);
    applyMus(game, seat, mus);
    this.syncStatus(room);
    this.touch(room);
  }

  discard(room: Room, playerId: string, cardIndices: number[]): void {
    const { game, seat } = this.requireSeatedGame(room, playerId);
    applyDiscard(game, seat, cardIndices);
    this.touch(room);
  }

  bet(room: Room, playerId: string, action: BetActionPayload): void {
    const { game, seat } = this.requireSeatedGame(room, playerId);
    applyBet(game, seat, { type: action.action, amount: action.amount });
    this.syncStatus(room);
    this.touch(room);
  }

  nextRound(room: Room, playerId: string): void {
    const { game } = this.requireSeatedGame(room, playerId);
    applyNextRound(game);
    room.status = "playing";
    this.touch(room);
  }

  setMedia(room: Room, playerId: string, video: boolean, audio: boolean): void {
    const player = this.requirePlayer(room, playerId);
    player.video = Boolean(video);
    player.audio = Boolean(audio);
    this.touch(room);
  }

  clientState(room: Room, playerId: string): ClientRoomState {
    const player = this.requirePlayer(room, playerId);
    const game = room.game;
    const mySeat = player.seat;
    const myHand = game && mySeat !== null ? game.hands[mySeat].slice() : [];

    return {
      roomCode: room.roomCode,
      status: room.status,
      seats: room.seats.map((id, index) => seatPlayer(room, id, index as Seat)),
      myPlayerId: player.playerId,
      mySeat,
      myHand,
      phase: game?.phase ?? "lobby",
      lance: game?.lance ?? null,
      manoSeat: game?.manoSeat ?? 0,
      turnSeat: game?.turnSeat ?? null,
      betState: game ? currentBetState(game) : null,
      legalActions: this.legalActions(room, player),
      scores: game ? scoresOf(game) : {
        piedras: [0, 0],
        juegos: [0, 0],
        targetPiedras: 40,
        targetJuegos: 3,
      },
      roundSummary: game?.roundSummary ?? null,
      winnerTeam: game?.winnerTeam ?? null,
    };
  }

  sweep(): void {
    const cutoff = this.now() - this.ttlMs;
    for (const [code, room] of this.rooms) {
      if (room.lastActivity < cutoff) {
        this.rooms.delete(code);
      }
    }
  }

  private legalActions(room: Room, player: RoomPlayer): string[] {
    if (room.status === "lobby") {
      const actions = ["pick_seat"];
      if (room.seats.every((id) => id !== null) && player.seat !== null) {
        actions.push("start");
      }
      return actions;
    }
    if (!room.game || player.seat === null) return [];
    return gameLegalActions(room.game, player.seat);
  }

  private requireRoom(roomCode: string): Room {
    const room = this.getRoom(roomCode);
    if (!room) {
      throw new GameError("ROOM_NOT_FOUND", "Room not found.");
    }
    return room;
  }

  private requirePlayer(room: Room, playerId: string): RoomPlayer {
    const player = room.players.get(playerId);
    if (!player) {
      throw new GameError("PLAYER_NOT_FOUND", "Player not found.");
    }
    return player;
  }

  private requireSeatedGame(room: Room, playerId: string): { game: GameState; seat: Seat } {
    this.requireRoom(room.roomCode);
    const player = this.requirePlayer(room, playerId);
    if (room.status === "lobby" || !room.game) {
      throw new GameError("INVALID_PHASE", "The match has not started.");
    }
    if (player.seat === null) {
      throw new GameError("NOT_SEATED", "You must sit down first.");
    }
    return { game: room.game, seat: player.seat };
  }

  private syncStatus(room: Room): void {
    if (room.game?.phase === "finished" || room.game?.winnerTeam !== null) {
      room.status = "finished";
    } else if (room.game) {
      room.status = "playing";
    }
  }

  private touch(room: Room): void {
    room.lastActivity = this.now();
  }
}

export function normalizeRoomCode(roomCode: string): string {
  return roomCode.trim().toUpperCase();
}

function makeRoomCode(): string {
  const bytes = randomBytes(ROOM_CODE_LENGTH);
  let code = "";
  for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
    code += ROOM_CODE_ALPHABET[bytes[i]! % ROOM_CODE_ALPHABET.length];
  }
  return code;
}

function seatPlayer(room: Room, playerId: string | null, seat: Seat): SeatPlayer | null {
  if (!playerId) return null;
  const player = room.players.get(playerId);
  if (!player) return null;
  const lastCall = room.game?.lastCalls[seat];
  const view: SeatPlayer = {
    playerId: player.playerId,
    name: player.name,
    connected: player.connected,
    video: player.video,
    audio: player.audio,
  };
  if (lastCall) view.lastCall = lastCall;
  return view;
}

export function handOf(room: Room, seat: Seat): Card[] {
  return room.game ? room.game.hands[seat].slice() : [];
}
