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
  applySkipDiscard,
  currentBetState,
  GameError,
  isDuplicateNextRound,
  legalActions as gameLegalActions,
  scoresOf,
  startMatch,
  type GameState,
} from "./engine/index.js";

const ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const ROOM_CODE_LENGTH = 6;
const MAX_NAME_LENGTH = 24;
export const DISCONNECT_GRACE_MS = 6_000;
export const TURN_TIMEOUT_MS = 30_000;

export type RoomPlayer = {
  playerId: string;
  name: string;
  sessionToken: string;
  seat: Seat | null;
  connected: boolean;
  video: boolean;
  audio: boolean;
  lastSeen?: number;
  socketLive?: boolean;
  httpSeen?: boolean;
  transportDroppedAt?: number;
};

export type Room = {
  roomCode: string;
  status: RoomStatus;
  players: Map<string, RoomPlayer>;
  seats: [string | null, string | null, string | null, string | null];
  game: GameState | null;
  lastActivity: number;
  turnTimeoutAt: number | null;
  timeoutSeat: Seat | null;
  timeoutKey: string | null;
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
      turnTimeoutAt: null,
      timeoutSeat: null,
      timeoutKey: null,
    };
    this.rooms.set(roomCode, room);
    return roomCode;
  }

  getRoom(roomCode: string): Room | undefined {
    this.sweep();
    return this.rooms.get(normalizeRoomCode(roomCode));
  }

  hasSession(sessionToken: string): boolean {
    if (!sessionToken) return false;
    for (const room of this.rooms.values()) {
      for (const player of room.players.values()) {
        if (player.sessionToken === sessionToken) return true;
      }
    }
    return false;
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
        this.markPresent(existing);
        if (existing.seat === null) this.autoSeat(room, existing);
        this.syncTurnClock(room);
        return { room, player: existing, rejoined: true };
      }
    }

    const trimmed = name.trim();
    if (trimmed.length < 1 || trimmed.length > MAX_NAME_LENGTH) {
      throw new GameError("INVALID_NAME", "El nombre debe tener entre 1 y 24 caracteres.");
    }
    if (room.players.size >= 4) {
      throw new GameError("ROOM_FULL", "Esta sala ya tiene 4 jugadores.");
    }
    if (room.status !== "lobby") {
      throw new GameError("GAME_IN_PROGRESS", "Esta sala ya está jugando.");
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
    this.autoSeat(room, player);
    return { room, player, rejoined: false };
  }

  disconnect(roomCode: string, playerId: string): void {
    const room = this.rooms.get(normalizeRoomCode(roomCode));
    if (!room) return;
    const player = room.players.get(playerId);
    if (!player) return;
    player.connected = false;
    player.socketLive = false;
    player.transportDroppedAt = this.now() - DISCONNECT_GRACE_MS;
    this.advanceIfReady(room);
    this.syncTurnClock(room);
    this.touch(room);
  }

  noteTransportDrop(roomCode: string, playerId: string): void {
    const room = this.rooms.get(normalizeRoomCode(roomCode));
    if (!room) return;
    const player = room.players.get(playerId);
    if (!player) return;
    player.socketLive = false;
    player.transportDroppedAt = this.now();
    this.touch(room);
  }

  markSocketLive(room: Room, playerId: string): void {
    const player = room.players.get(playerId);
    if (!player) return;
    player.socketLive = true;
    this.markPresent(player);
    this.syncTurnClock(room);
  }

  refreshPresence(room: Room): void {
    const now = this.now();
    for (const player of room.players.values()) {
      if (player.socketLive) {
        player.connected = true;
        continue;
      }
      if (player.transportDroppedAt !== undefined) {
        player.connected = now - player.transportDroppedAt < DISCONNECT_GRACE_MS;
        continue;
      }
      if (player.httpSeen && player.lastSeen !== undefined && now - player.lastSeen > DISCONNECT_GRACE_MS) {
        player.connected = false;
      }
    }
    this.syncTurnClock(room);
  }

  pickSeat(room: Room, playerId: string, seat: Seat): void {
    this.touch(room);
    if (room.status !== "lobby") {
      throw new GameError("INVALID_PHASE", "Solo se puede elegir asiento en el lobby.");
    }
    if (seat !== 0 && seat !== 1 && seat !== 2 && seat !== 3) {
      throw new GameError("INVALID_SEAT", "El asiento debe ser 0, 1, 2 o 3.");
    }
    const player = this.requirePlayer(room, playerId);
    const occupant = room.seats[seat];
    if (occupant && occupant !== playerId) {
      throw new GameError("SEAT_TAKEN", "Ese asiento ya está ocupado.");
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
      throw new GameError("INVALID_PHASE", "La partida ya ha empezado.");
    }
    if (room.seats.some((id) => id === null)) {
      throw new GameError("SEATS_INCOMPLETE", "Faltan jugadores en los 4 asientos.");
    }
    const allConnected = room.seats.every((id) => id !== null && room.players.get(id)?.connected);
    if (!allConnected) {
      throw new GameError("PLAYERS_DISCONNECTED", "Los 4 jugadores sentados deben estar conectados.");
    }
    room.game = startMatch();
    room.status = "playing";
    this.syncTurnClock(room);
  }

  mus(room: Room, playerId: string, mus: boolean): void {
    const { game, seat } = this.requireSeatedGame(room, playerId);
    applyMus(game, seat, mus);
    this.syncStatus(room);
    this.syncTurnClock(room);
    this.touch(room);
  }

  discard(room: Room, playerId: string, cardIndices: number[]): void {
    const { game, seat } = this.requireSeatedGame(room, playerId);
    applyDiscard(game, seat, cardIndices);
    this.syncTurnClock(room);
    this.touch(room);
  }

  bet(room: Room, playerId: string, action: BetActionPayload): void {
    const { game, seat } = this.requireSeatedGame(room, playerId);
    applyBet(game, seat, { type: action.action, amount: action.amount });
    this.syncStatus(room);
    this.syncTurnClock(room);
    this.touch(room);
  }

  nextRound(room: Room, playerId: string, roundNumber?: number): void {
    const { game, seat } = this.requireSeatedGame(room, playerId);
    if (isDuplicateNextRound(game, roundNumber)) {
      this.touch(room);
      return;
    }
    if (game.phase !== "scoring") {
      applyNextRound(game);
    }
    if (!game.readyForNext.includes(seat)) game.readyForNext.push(seat);
    this.advanceIfReady(room);
    this.touch(room);
  }

  setMedia(room: Room, playerId: string, video: boolean, audio: boolean): void {
    const player = this.requirePlayer(room, playerId);
    player.video = Boolean(video);
    player.audio = Boolean(audio);
    this.touch(room);
  }

  tick(room?: Room): boolean {
    const targets = room ? [room] : [...this.rooms.values()];
    let changed = false;
    for (const current of targets) {
      const before = presenceKey(current);
      this.refreshPresence(current);
      if (presenceKey(current) !== before) {
        this.advanceIfReady(current);
        changed = true;
      }
      if (current.turnTimeoutAt !== null && this.now() >= current.turnTimeoutAt && current.timeoutSeat !== null) {
        this.autoAct(current, current.timeoutSeat);
        this.syncStatus(current);
        this.syncTurnClock(current);
        changed = true;
      }
    }
    return changed;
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
      roundNumber: game?.roundNumber ?? 0,
      turnTimeoutAt: room.turnTimeoutAt,
      readyForNext: game?.phase === "scoring" ? [...(game.readyForNext ?? [])] : [],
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

  private autoSeat(room: Room, player: RoomPlayer): void {
    if (room.status !== "lobby" || player.seat !== null) return;
    const free = room.seats.findIndex((id) => id === null);
    if (free < 0) return;
    this.pickSeat(room, player.playerId, free as Seat);
  }

  private markPresent(player: RoomPlayer): void {
    player.connected = true;
    player.lastSeen = this.now();
    player.transportDroppedAt = undefined;
  }

  private autoAct(room: Room, seat: Seat): void {
    const game = room.game;
    if (!game) return;
    if (game.phase === "mus" && game.turnSeat === seat) {
      applyMus(game, seat, false);
      return;
    }
    if (game.phase === "discard" && !game.discarded[seat]) {
      applySkipDiscard(game, seat);
      return;
    }
    if (game.turnSeat !== seat) return;
    const legal = gameLegalActions(game, seat);
    if (legal.includes("paso")) {
      applyBet(game, seat, { type: "paso" });
      return;
    }
    if (legal.includes("no_quiero")) {
      applyBet(game, seat, { type: "no_quiero" });
    }
  }

  private advanceIfReady(room: Room): void {
    const game = room.game;
    if (!game || game.phase !== "scoring" || game.winnerTeam !== null) return;
    const waiting: Seat[] = [];
    for (const seat of [0, 1, 2, 3] as Seat[]) {
      const playerId = room.seats[seat];
      const player = playerId ? room.players.get(playerId) : undefined;
      if (player?.connected) waiting.push(seat);
    }
    if (waiting.length === 0 || waiting.some((seat) => !game.readyForNext.includes(seat))) return;
    applyNextRound(game);
    room.status = "playing";
    this.syncTurnClock(room);
  }

  private syncTurnClock(room: Room): void {
    const seat = this.pendingActor(room);
    if (seat === null || this.seatIsConnected(room, seat)) {
      room.turnTimeoutAt = null;
      room.timeoutSeat = null;
      room.timeoutKey = null;
      return;
    }
    const key = `${room.game?.phase ?? ""}:${seat}:${room.game?.turnSeat ?? ""}`;
    if (room.timeoutSeat === seat && room.timeoutKey === key && room.turnTimeoutAt !== null) return;
    room.timeoutSeat = seat;
    room.timeoutKey = key;
    room.turnTimeoutAt = this.now() + TURN_TIMEOUT_MS;
  }

  private pendingActor(room: Room): Seat | null {
    const game = room.game;
    if (!game || room.status === "lobby") return null;
    if (game.turnSeat !== null) return game.turnSeat;
    if (game.phase !== "discard") return null;
    for (const seat of [0, 1, 2, 3] as Seat[]) {
      if (!game.discarded[seat] && !this.seatIsConnected(room, seat)) return seat;
    }
    return null;
  }

  private seatIsConnected(room: Room, seat: Seat): boolean {
    const playerId = room.seats[seat];
    if (!playerId) return false;
    return room.players.get(playerId)?.connected === true;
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
      throw new GameError("ROOM_NOT_FOUND", "No se encuentra la sala.");
    }
    return room;
  }

  private requirePlayer(room: Room, playerId: string): RoomPlayer {
    const player = room.players.get(playerId);
    if (!player) {
      throw new GameError("PLAYER_NOT_FOUND", "No se encuentra el jugador.");
    }
    return player;
  }

  private requireSeatedGame(room: Room, playerId: string): { game: GameState; seat: Seat } {
    this.requireRoom(room.roomCode);
    const player = this.requirePlayer(room, playerId);
    if (room.status === "lobby" || !room.game) {
      throw new GameError("INVALID_PHASE", "La partida aún no ha empezado.");
    }
    if (player.seat === null) {
      throw new GameError("NOT_SEATED", "Primero tienes que sentarte.");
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

function presenceKey(room: Room): string {
  return [...room.players.values()].map((player) => `${player.playerId}:${player.connected ? 1 : 0}`).join("|");
}

export function handOf(room: Room, seat: Seat): Card[] {
  return room.game ? room.game.hands[seat].slice() : [];
}
