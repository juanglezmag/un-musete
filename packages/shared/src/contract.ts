/**
 * Frozen UI ↔ API contract for Spanish Mus.
 * Frontend and backend must treat these types and event names as the source of truth.
 *
 * Wire format (WebSocket JSON):
 *   client → server: `{ "type": "<event>", ...payload }`
 *   server → client: `{ "type": "<event>", ...payload }`
 *   `room:state` is `{ "type": "room:state", "state": ClientRoomState }`
 *   `bet_action` is `{ "type": "bet_action", "action": BetActionType, "amount"?: number }`
 *   because the payload field `type` would collide with the event name.
 *
 * Betting amounts:
 *   - Opening `envido`: `amount` is the stake (default 2, minimum 2, maximum 39).
 *   - Raise `envido`: `amount` is how many piedras to ADD (default 2, minimum 2).
 *     The resulting stake must stay at or below 39; a stake of 40 is an `ordago`.
 *   - `BetState.maxAmount` is the highest legal `amount` for the next `envido`.
 *     On a raise it is `39 - currentStake`. If that is below `minAmount`, only `ordago` can raise.
 *
 * Seats 0 & 2 = Team 0 "Oros". Seats 1 & 3 = Team 1 "Copas".
 * Turn order and mano rotation: next seat = (seat + 1) % 4.
 */

export type Suit = "oros" | "copas" | "espadas" | "bastos";

export type CardRank = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 10 | 11 | 12;

export type Card = { suit: Suit; rank: CardRank };

export type Seat = 0 | 1 | 2 | 3;

export type Team = 0 | 1;

export type RoomStatus = "lobby" | "playing" | "finished";

export type GamePhase =
  | "lobby"
  | "mus"
  | "discard"
  | "grande"
  | "chica"
  | "pares"
  | "juego"
  | "punto"
  | "scoring"
  | "finished";

export type Lance = "grande" | "chica" | "pares" | "juego" | "punto";

export type BetActionType = "paso" | "envido" | "ordago" | "quiero" | "no_quiero";

export type SeatPlayer = {
  playerId: string;
  name: string;
  connected: boolean;
  video: boolean;
  audio: boolean;
  lastCall?: string;
};

export type LanceBetInfo = {
  amount: number;
  proposingTeam: Team | null;
  isOrdago: boolean;
  accepted: boolean;
  rejected: boolean;
  dejePaid: number;
};

export type BetState = {
  amount: number;
  proposingTeam: Team | null;
  pendingResponse: boolean;
  isOrdago: boolean;
  acceptedBets: Record<Lance, LanceBetInfo | null>;
  /** 0 if no bet is on the table, otherwise the total stake for the active lance. */
  currentStake: number;
  /** Piedras paid immediately if the responding team says `no_quiero`. */
  dejePoints: number;
  /** Minimum legal `envido` amount. */
  minAmount: number;
  /** Maximum legal `envido` amount (opening stake, or raise increment). */
  maxAmount: number;
};

export type HandBreakdown = {
  seat: Seat;
  label: string;
  points: number;
};

export type LanceScore = {
  winnerTeam: Team | null;
  points: number;
  detail: string;
  /** Points from an accepted envido, or 0. */
  betPoints: number;
  /** Bonus points from hands, jugadas, or paso, or 0. */
  handPoints: number;
  handBreakdown: HandBreakdown[];
  /** True if the lance was resolved immediately by `no_quiero`. */
  deje: boolean;
  /** True if an exact tie was broken by proximity to `manoSeat`. */
  wonByMano: boolean;
  /** Concise Spanish breakdown of the lance. */
  reason: string;
};

export type RoundSummary = {
  grande: LanceScore;
  chica: LanceScore;
  pares: LanceScore;
  juego: LanceScore | null;
  punto: LanceScore | null;
  revealedHands: (Card[] | null)[];
  ordagoWinner?: Team;
  /** Piedras at the start of this hand, before dejes and end-of-hand scoring. */
  scoreBefore: [number, number];
  /** Piedras after this hand, including a reset to 0 when a juego is won. */
  scoreAfter: [number, number];
  /** Team that won a 40-piedra juego on this hand; otherwise null. */
  juegoWinner: Team | null;
};

export type Scores = {
  piedras: [number, number];
  juegos: [number, number];
  targetPiedras: 40;
  targetJuegos: 3;
};

export type ClientRoomState = {
  roomCode: string;
  status: RoomStatus;
  seats: (SeatPlayer | null)[];
  myPlayerId: string;
  mySeat: Seat | null;
  myHand: Card[];
  phase: GamePhase;
  lance: Lance | null;
  manoSeat: Seat;
  turnSeat: Seat | null;
  betState: BetState | null;
  legalActions: string[];
  scores: Scores;
  roundSummary: RoundSummary | null;
  winnerTeam: Team | null;
  /** 1 on the first dealt hand; increments when the next hand is dealt. */
  roundNumber: number;
  /** Epoch ms when a disconnected player's turn is auto-played; otherwise null. */
  turnTimeoutAt: number | null;
  /** Seats that confirmed `next_round` during scoring; empty in other phases. */
  readyForNext: Seat[];
};

/** GET /api/rtc/ice-servers */
export type RtcIceServersResponse = {
  iceServers: Array<{ urls: string | string[]; username?: string; credential?: string }>;
  hasTurn: boolean;
};

/** POST /api/rooms */
export type CreateRoomResponse = { roomCode: string };

/** GET /api/rooms/:roomCode */
export type RoomInfoResponse = {
  exists: boolean;
  playerCount: number;
  status: RoomStatus;
};

/** GET /health */
export type HealthResponse = { ok: true };

export type RoomJoinPayload = {
  roomCode: string;
  name: string;
  sessionToken?: string;
};

export type PickSeatPayload = { seat: Seat };

export type StartPayload = { [key: string]: never };

export type MusDecisionPayload = { mus: boolean };

export type DiscardPayload = { cardIndices: number[] };

export type BetActionPayload = { action: BetActionType; amount?: number };

export type NextRoundPayload = { roundNumber?: number };

export type RtcSignalPayload = { toPlayerId: string; payload: unknown };

export type RtcMediaStatePayload = { video: boolean; audio: boolean };

export type RoomJoinedPayload = {
  playerId: string;
  seat: Seat | null;
  sessionToken: string;
};

export type RtcSignalRelayPayload = { fromPlayerId: string; payload: unknown };

export type ErrorPayload = { code: string; message: string };

export type ClientEvent =
  | ({ type: "room:join" } & RoomJoinPayload)
  | ({ type: "pick_seat" } & PickSeatPayload)
  | { type: "start" }
  | ({ type: "mus_decision" } & MusDecisionPayload)
  | ({ type: "discard" } & DiscardPayload)
  | ({ type: "bet_action" } & BetActionPayload)
  | ({ type: "next_round" } & NextRoundPayload)
  | ({ type: "rtc:signal" } & RtcSignalPayload)
  | ({ type: "rtc:media_state" } & RtcMediaStatePayload);

export type ServerEvent =
  | ({ type: "room:joined" } & RoomJoinedPayload)
  | { type: "room:state"; state: ClientRoomState }
  | ({ type: "rtc:signal" } & RtcSignalRelayPayload)
  | ({ type: "error" } & ErrorPayload);

export const HTTP = {
  createRoom: "POST /api/rooms",
  roomInfo: "GET /api/rooms/:roomCode",
  health: "GET /health",
} as const;

export const WS_PATH = "/ws";
