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
 *   - Opening `envido`: `amount` is the stake (default 2, minimum 2).
 *   - Raise `envido`: `amount` is how many piedras to ADD (default 2, minimum 2).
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
};

export type LanceScore = {
  winnerTeam: Team | null;
  points: number;
  detail: string;
};

export type RoundSummary = {
  grande: LanceScore;
  chica: LanceScore;
  pares: LanceScore;
  juego: LanceScore | null;
  punto: LanceScore | null;
  revealedHands: (Card[] | null)[];
  ordagoWinner?: Team;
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

export type NextRoundPayload = { [key: string]: never };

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
  | { type: "next_round" }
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
