import type {
  BetActionType,
  BetState,
  Card,
  GamePhase,
  Lance,
  LanceBetInfo,
  LanceScore,
  RoundSummary,
  Scores,
  Seat,
  Team,
} from "@mus/shared";
import { HAND_SIZE, TARGET_JUEGOS, TARGET_PIEDRAS } from "@mus/shared";
import { randomInt } from "node:crypto";
import { hasJuego, shuffledDeck, shuffle } from "./cards.js";
import { GameError } from "./errors.js";
import {
  analyzePares,
  bestSeat,
  compareChica,
  compareGrande,
  compareJuego,
  comparePares,
  comparePunto,
  teamJuegoPoints,
  teamOf,
  teamParesPoints,
  teamsWithJuego,
  teamsWithPares,
} from "./ranking.js";

export type LanceRecord = {
  lance: Lance;
  skippedBetting: boolean;
  passed: boolean;
  acceptedAmount: number;
  rejected: boolean;
  foldWinner: Team | null;
  dejePaid: number;
  proposingTeam: Team | null;
  isOrdago: boolean;
};

export type GameState = {
  phase: GamePhase;
  hands: [Card[], Card[], Card[], Card[]];
  deck: Card[];
  discardPile: Card[];
  manoSeat: Seat;
  turnSeat: Seat | null;
  lance: Lance | null;
  musSpoken: number;
  discarded: [boolean, boolean, boolean, boolean];
  pendingDiscards: [Card[], Card[], Card[], Card[]];
  pasoCount: number;
  betAmount: number;
  proposingTeam: Team | null;
  pendingResponse: boolean;
  isOrdago: boolean;
  previousAmount: number;
  lanceRecords: Partial<Record<Lance, LanceRecord>>;
  acceptedBets: Record<Lance, LanceBetInfo | null>;
  piedras: [number, number];
  juegos: [number, number];
  roundSummary: RoundSummary | null;
  winnerTeam: Team | null;
  lastCalls: [string | undefined, string | undefined, string | undefined, string | undefined];
  rng: () => number;
};

export type BetAction = { type: BetActionType; amount?: number };

export function emptyScores(): Scores {
  return {
    piedras: [0, 0],
    juegos: [0, 0],
    targetPiedras: TARGET_PIEDRAS,
    targetJuegos: TARGET_JUEGOS,
  };
}

export function startMatch(rng: () => number = defaultRng, manoSeat: Seat = 0): GameState {
  const state = blankState(rng, manoSeat);
  dealNewHand(state);
  beginMus(state);
  return state;
}

export function startMatchWithHands(
  hands: [Card[], Card[], Card[], Card[]],
  options: { manoSeat?: Seat; deck?: Card[]; rng?: () => number; piedras?: [number, number]; juegos?: [number, number] } = {},
): GameState {
  const rng = options.rng ?? defaultRng;
  const state = blankState(rng, options.manoSeat ?? 0);
  state.hands = hands.map((hand) => hand.slice()) as GameState["hands"];
  state.deck = (options.deck ?? []).slice();
  if (options.piedras) state.piedras = [...options.piedras];
  if (options.juegos) state.juegos = [...options.juegos];
  beginMus(state);
  return state;
}

export function applyMus(state: GameState, seat: Seat, mus: boolean): void {
  requirePhase(state, "mus");
  requireTurn(state, seat);
  state.lastCalls[seat] = mus ? "mus" : "no mus";
  if (!mus) {
    beginLance(state, "grande");
    return;
  }
  state.musSpoken += 1;
  if (state.musSpoken === 4) {
    state.phase = "discard";
    state.lance = null;
    state.turnSeat = null;
    state.discarded = [false, false, false, false];
    state.pendingDiscards = [[], [], [], []];
    return;
  }
  state.turnSeat = nextSeat(seat);
}

export function applyDiscard(state: GameState, seat: Seat, cardIndices: number[]): void {
  requirePhase(state, "discard");
  if (state.discarded[seat]) {
    throw new GameError("ALREADY_DISCARDED", "You already discarded this round.");
  }
  const unique = [...new Set(cardIndices)];
  if (unique.length < 1 || unique.length > 4 || unique.length !== cardIndices.length) {
    throw new GameError("INVALID_DISCARD", "Discard 1 to 4 distinct cards.");
  }
  const hand = state.hands[seat];
  for (const index of unique) {
    if (!Number.isInteger(index) || index < 0 || index >= hand.length) {
      throw new GameError("INVALID_DISCARD", "Card index is out of range.");
    }
  }

  const sorted = unique.slice().sort((a, b) => b - a);
  const removed: Card[] = [];
  for (const index of sorted) {
    removed.push(hand.splice(index, 1)[0]!);
  }
  state.pendingDiscards[seat] = removed;
  state.discarded[seat] = true;
  state.lastCalls[seat] = `descartes ${removed.length}`;

  if (state.discarded.every(Boolean)) {
    finishDiscard(state);
  }
}

export function applyBet(state: GameState, seat: Seat, action: BetAction): void {
  if (!isBettingPhase(state.phase) || state.lance === null) {
    throw new GameError("INVALID_PHASE", "Betting is not open.");
  }
  requireTurn(state, seat);

  switch (action.type) {
    case "paso":
      applyPaso(state, seat);
      return;
    case "envido":
      applyEnvido(state, seat, action.amount);
      return;
    case "ordago":
      applyOrdago(state, seat);
      return;
    case "quiero":
      applyQuiero(state, seat);
      return;
    case "no_quiero":
      applyNoQuiero(state, seat);
      return;
    default:
      throw new GameError("INVALID_ACTION", "Unknown bet action.");
  }
}

export function applyNextRound(state: GameState): void {
  if (state.phase !== "scoring") {
    throw new GameError("INVALID_PHASE", "The next round can start only after scoring.");
  }
  if (state.winnerTeam !== null) {
    throw new GameError("MATCH_OVER", "The match is already finished.");
  }
  state.manoSeat = nextSeat(state.manoSeat);
  dealNewHand(state);
  beginMus(state);
}

export function legalActions(state: GameState, seat: Seat | null): string[] {
  if (seat === null) return [];
  if (state.phase === "scoring" && state.winnerTeam === null) return ["next_round"];
  if (state.phase === "discard") {
    return state.discarded[seat] ? [] : ["discard"];
  }
  if (state.phase === "mus") {
    return state.turnSeat === seat ? ["mus", "no_mus"] : [];
  }
  if (!isBettingPhase(state.phase) || state.turnSeat !== seat || state.lance === null) {
    return [];
  }
  if (state.pendingResponse) {
    const actions = ["quiero", "no_quiero"];
    if (canOpenBet(state, seat)) {
      actions.push("envido", "ordago");
    }
    return actions;
  }
  const actions = ["paso"];
  if (canOpenBet(state, seat)) {
    actions.push("envido", "ordago");
  }
  return actions;
}

export function currentBetState(state: GameState): BetState | null {
  if (!isBettingPhase(state.phase) || state.lance === null) return null;
  return {
    amount: state.betAmount,
    proposingTeam: state.proposingTeam,
    pendingResponse: state.pendingResponse,
    isOrdago: state.isOrdago,
    acceptedBets: { ...state.acceptedBets },
  };
}

export function scoresOf(state: GameState): Scores {
  return {
    piedras: [...state.piedras],
    juegos: [...state.juegos],
    targetPiedras: TARGET_PIEDRAS,
    targetJuegos: TARGET_JUEGOS,
  };
}

function blankState(rng: () => number, manoSeat: Seat): GameState {
  return {
    phase: "mus",
    hands: [[], [], [], []],
    deck: [],
    discardPile: [],
    manoSeat,
    turnSeat: manoSeat,
    lance: null,
    musSpoken: 0,
    discarded: [false, false, false, false],
    pendingDiscards: [[], [], [], []],
    pasoCount: 0,
    betAmount: 0,
    proposingTeam: null,
    pendingResponse: false,
    isOrdago: false,
    previousAmount: 0,
    lanceRecords: {},
    acceptedBets: emptyAcceptedBets(),
    piedras: [0, 0],
    juegos: [0, 0],
    roundSummary: null,
    winnerTeam: null,
    lastCalls: [undefined, undefined, undefined, undefined],
    rng,
  };
}

function dealNewHand(state: GameState): void {
  const deck = shuffledDeck(state.rng);
  state.hands = [[], [], [], []];
  for (let i = 0; i < HAND_SIZE; i++) {
    for (const seat of [0, 1, 2, 3] as Seat[]) {
      state.hands[seat].push(deck.pop()!);
    }
  }
  state.deck = deck;
  state.discardPile = [];
  state.roundSummary = null;
  state.lanceRecords = {};
  state.acceptedBets = emptyAcceptedBets();
  state.lastCalls = [undefined, undefined, undefined, undefined];
}

function beginMus(state: GameState): void {
  state.phase = "mus";
  state.lance = null;
  state.turnSeat = state.manoSeat;
  state.musSpoken = 0;
  state.discarded = [false, false, false, false];
  resetBet(state);
}

function finishDiscard(state: GameState): void {
  const currentDiscards: Card[] = [];
  for (const seat of [0, 1, 2, 3] as Seat[]) {
    currentDiscards.push(...state.pendingDiscards[seat]);
  }
  for (const seat of [0, 1, 2, 3] as Seat[]) {
    const need = HAND_SIZE - state.hands[seat].length;
    for (let i = 0; i < need; i++) {
      state.hands[seat].push(drawCard(state, currentDiscards));
    }
  }
  state.discardPile.push(...currentDiscards);
  beginMus(state);
}

function drawCard(state: GameState, heldBack: Card[]): Card {
  if (state.deck.length === 0) {
    if (state.discardPile.length > 0) {
      state.deck = shuffle(state.discardPile, state.rng);
      state.discardPile = [];
    } else if (heldBack.length > 0) {
      state.deck = shuffle(heldBack.splice(0, heldBack.length), state.rng);
    } else {
      throw new GameError("DECK_EMPTY", "No cards left to deal.");
    }
  }
  const card = state.deck.pop();
  if (!card) {
    throw new GameError("DECK_EMPTY", "No cards left to deal.");
  }
  return card;
}

function beginLance(state: GameState, lance: Lance): void {
  state.lance = lance;
  state.phase = lance;
  resetBet(state);
  state.turnSeat = state.manoSeat;

  if (lance === "pares") {
    const teams = teamsWithPares(state.hands);
    if (teams.size < 2) {
      skipBetting(state, lance);
      beginJuegoOrPunto(state);
      return;
    }
  }

  if (lance === "juego") {
    const teams = teamsWithJuego(state.hands);
    if (teams.size < 2) {
      skipBetting(state, lance);
      enterScoring(state);
      return;
    }
  }
}

function beginJuegoOrPunto(state: GameState): void {
  const anyJuego = state.hands.some((hand) => hasJuego(hand));
  beginLance(state, anyJuego ? "juego" : "punto");
}

function skipBetting(state: GameState, lance: Lance): void {
  state.lanceRecords[lance] = {
    lance,
    skippedBetting: true,
    passed: true,
    acceptedAmount: 0,
    rejected: false,
    foldWinner: null,
    dejePaid: 0,
    proposingTeam: null,
    isOrdago: false,
  };
  state.acceptedBets[lance] = {
    amount: 0,
    proposingTeam: null,
    isOrdago: false,
    accepted: false,
    rejected: false,
    dejePaid: 0,
  };
}

function applyPaso(state: GameState, seat: Seat): void {
  if (state.pendingResponse) {
    throw new GameError("INVALID_ACTION", "A pending bet must be answered.");
  }
  state.lastCalls[seat] = "paso";
  state.pasoCount += 1;
  if (state.pasoCount === 4) {
    closeLancePassed(state);
    return;
  }
  state.turnSeat = nextSeat(seat);
}

function applyEnvido(state: GameState, seat: Seat, amount?: number): void {
  if (!canOpenBet(state, seat)) {
    throw new GameError("CANNOT_BET", "You cannot envidar this lance.");
  }
  if (!state.pendingResponse) {
    const stake = amount ?? 2;
    if (!Number.isInteger(stake) || stake < 2) {
      throw new GameError("INVALID_AMOUNT", "An opening envido must be at least 2.");
    }
    state.previousAmount = 0;
    state.betAmount = stake;
    state.proposingTeam = teamOf(seat);
    state.pendingResponse = true;
    state.isOrdago = false;
    state.pasoCount = 0;
    state.lastCalls[seat] = `envido ${stake}`;
    state.turnSeat = nextSeat(seat);
    return;
  }

  const raise = amount ?? 2;
  if (!Number.isInteger(raise) || raise < 2) {
    throw new GameError("INVALID_AMOUNT", "A raise must add at least 2.");
  }
  state.previousAmount = state.betAmount;
  state.betAmount = state.betAmount + raise;
  state.proposingTeam = teamOf(seat);
  state.pendingResponse = true;
  state.isOrdago = false;
  state.lastCalls[seat] = `envido ${raise} más`;
  state.turnSeat = nextSeat(seat);
}

function applyOrdago(state: GameState, seat: Seat): void {
  if (!canOpenBet(state, seat)) {
    throw new GameError("CANNOT_BET", "You cannot throw an órdago on this lance.");
  }
  if (state.pendingResponse) {
    state.previousAmount = state.betAmount;
  } else {
    state.previousAmount = 0;
  }
  state.betAmount = TARGET_PIEDRAS;
  state.proposingTeam = teamOf(seat);
  state.pendingResponse = true;
  state.isOrdago = true;
  state.pasoCount = 0;
  state.lastCalls[seat] = "órdago";
  state.turnSeat = nextSeat(seat);
}

function applyQuiero(state: GameState, seat: Seat): void {
  if (!state.pendingResponse || state.proposingTeam === null || state.lance === null) {
    throw new GameError("INVALID_ACTION", "There is no bet to accept.");
  }
  if (teamOf(seat) === state.proposingTeam) {
    throw new GameError("INVALID_ACTION", "Your team proposed this bet.");
  }
  state.lastCalls[seat] = "quiero";
  if (state.isOrdago) {
    resolveOrdago(state);
    return;
  }
  closeLanceAccepted(state);
}

function applyNoQuiero(state: GameState, seat: Seat): void {
  if (!state.pendingResponse || state.proposingTeam === null || state.lance === null) {
    throw new GameError("INVALID_ACTION", "There is no bet to refuse.");
  }
  if (teamOf(seat) === state.proposingTeam) {
    throw new GameError("INVALID_ACTION", "Your team proposed this bet.");
  }
  const deje = state.previousAmount === 0 ? 1 : state.previousAmount;
  const winner = state.proposingTeam;
  state.lastCalls[seat] = "no quiero";
  addPiedras(state, winner, deje);
  state.lanceRecords[state.lance] = {
    lance: state.lance,
    skippedBetting: false,
    passed: false,
    acceptedAmount: 0,
    rejected: true,
    foldWinner: winner,
    dejePaid: deje,
    proposingTeam: winner,
    isOrdago: state.isOrdago,
  };
  state.acceptedBets[state.lance] = {
    amount: state.betAmount,
    proposingTeam: winner,
    isOrdago: state.isOrdago,
    accepted: false,
    rejected: true,
    dejePaid: deje,
  };
  if (checkJuegoWin(state)) {
    finishEarly(state);
    return;
  }
  advanceAfterLance(state);
}

function closeLancePassed(state: GameState): void {
  const lance = state.lance!;
  state.lanceRecords[lance] = {
    lance,
    skippedBetting: false,
    passed: true,
    acceptedAmount: 0,
    rejected: false,
    foldWinner: null,
    dejePaid: 0,
    proposingTeam: null,
    isOrdago: false,
  };
  state.acceptedBets[lance] = {
    amount: 0,
    proposingTeam: null,
    isOrdago: false,
    accepted: false,
    rejected: false,
    dejePaid: 0,
  };
  advanceAfterLance(state);
}

function closeLanceAccepted(state: GameState): void {
  const lance = state.lance!;
  state.lanceRecords[lance] = {
    lance,
    skippedBetting: false,
    passed: false,
    acceptedAmount: state.betAmount,
    rejected: false,
    foldWinner: null,
    dejePaid: 0,
    proposingTeam: state.proposingTeam,
    isOrdago: false,
  };
  state.acceptedBets[lance] = {
    amount: state.betAmount,
    proposingTeam: state.proposingTeam,
    isOrdago: false,
    accepted: true,
    rejected: false,
    dejePaid: 0,
  };
  advanceAfterLance(state);
}

function resolveOrdago(state: GameState): void {
  const lance = state.lance!;
  const winnerSeat = winnerSeatForLance(state, lance);
  const winnerTeam = winnerSeat === null ? state.proposingTeam! : teamOf(winnerSeat);
  state.lanceRecords[lance] = {
    lance,
    skippedBetting: false,
    passed: false,
    acceptedAmount: TARGET_PIEDRAS,
    rejected: false,
    foldWinner: null,
    dejePaid: 0,
    proposingTeam: state.proposingTeam,
    isOrdago: true,
  };
  awardJuego(state, winnerTeam);
  state.roundSummary = buildRoundSummary(state, winnerTeam);
  state.phase = state.winnerTeam !== null ? "finished" : "scoring";
  state.lance = lance;
  state.turnSeat = null;
  resetBet(state);
}

function advanceAfterLance(state: GameState): void {
  const lance = state.lance!;
  resetBet(state);
  if (lance === "grande") {
    beginLance(state, "chica");
    return;
  }
  if (lance === "chica") {
    beginLance(state, "pares");
    return;
  }
  if (lance === "pares") {
    beginJuegoOrPunto(state);
    return;
  }
  enterScoring(state);
}

function enterScoring(state: GameState): void {
  const summary = scoreRound(state);
  state.roundSummary = summary;
  state.phase = state.winnerTeam !== null ? "finished" : "scoring";
  state.lance = null;
  state.turnSeat = null;
  resetBet(state);
}

function scoreRound(state: GameState): RoundSummary {
  const grande = scoreLance(state, "grande");
  if (applyLanceScore(state, grande)) {
    return partialSummary(state, { grande });
  }
  const chica = scoreLance(state, "chica");
  if (applyLanceScore(state, chica)) {
    return partialSummary(state, { grande, chica });
  }
  const pares = scoreLance(state, "pares");
  if (applyLanceScore(state, pares)) {
    return partialSummary(state, { grande, chica, pares });
  }
  const lastLance: Lance = state.lanceRecords.juego ? "juego" : "punto";
  const last = scoreLance(state, lastLance);
  applyLanceScore(state, last);
  return {
    grande,
    chica,
    pares,
    juego: lastLance === "juego" ? last : null,
    punto: lastLance === "punto" ? last : null,
    revealedHands: revealHands(state),
  };
}

function scoreLance(state: GameState, lance: Lance): LanceScore {
  const record = state.lanceRecords[lance];
  if (!record) {
    return { winnerTeam: null, points: 0, detail: "Lance not played." };
  }
  if (record.rejected && record.foldWinner !== null) {
    const extra = foldBonus(state, lance, record.foldWinner);
    return {
      winnerTeam: record.foldWinner,
      points: extra,
      detail: extra > 0
        ? `No quiero: deje ${record.dejePaid} already paid; ${lance} jugadas ${extra}.`
        : `No quiero: deje ${record.dejePaid} already paid.`,
    };
  }

  const winnerSeat = winnerSeatForLance(state, lance);
  if (winnerSeat === null) {
    return { winnerTeam: null, points: 0, detail: `Nobody scored ${lance}.` };
  }
  const winnerTeam = teamOf(winnerSeat);
  const points = pasoOrAcceptedPoints(state, lance, winnerTeam, record);
  return {
    winnerTeam,
    points,
    detail: describeLance(lance, winnerSeat, record, points),
  };
}

function foldBonus(state: GameState, lance: Lance, team: Team): number {
  if (lance === "pares") return teamParesPoints(state.hands, team);
  if (lance === "juego") return teamJuegoPoints(state.hands, team);
  if (lance === "punto") return 1;
  return 0;
}

function pasoOrAcceptedPoints(state: GameState, lance: Lance, team: Team, record: LanceRecord): number {
  if (lance === "grande" || lance === "chica") {
    return record.acceptedAmount > 0 ? record.acceptedAmount : 1;
  }
  if (lance === "pares") {
    return teamParesPoints(state.hands, team) + record.acceptedAmount;
  }
  if (lance === "juego") {
    return teamJuegoPoints(state.hands, team) + record.acceptedAmount;
  }
  return 1 + record.acceptedAmount;
}

function applyLanceScore(state: GameState, score: LanceScore): boolean {
  if (score.winnerTeam === null || score.points <= 0) return false;
  addPiedras(state, score.winnerTeam, score.points);
  return checkJuegoWin(state);
}

function addPiedras(state: GameState, team: Team, amount: number): void {
  state.piedras[team] += amount;
}

function checkJuegoWin(state: GameState): boolean {
  for (const team of [0, 1] as Team[]) {
    if (state.piedras[team] >= TARGET_PIEDRAS) {
      awardJuego(state, team);
      return true;
    }
  }
  return false;
}

function awardJuego(state: GameState, team: Team): void {
  state.juegos[team] += 1;
  state.piedras = [0, 0];
  if (state.juegos[team] >= TARGET_JUEGOS) {
    state.winnerTeam = team;
  }
}

function finishEarly(state: GameState): void {
  state.roundSummary = {
    grande: scoredOrEmpty(state, "grande"),
    chica: scoredOrEmpty(state, "chica"),
    pares: scoredOrEmpty(state, "pares"),
    juego: state.lanceRecords.juego ? scoredOrEmpty(state, "juego") : null,
    punto: state.lanceRecords.punto ? scoredOrEmpty(state, "punto") : null,
    revealedHands: revealHands(state),
  };
  state.phase = state.winnerTeam !== null ? "finished" : "scoring";
  state.lance = null;
  state.turnSeat = null;
  resetBet(state);
}

function scoredOrEmpty(state: GameState, lance: Lance): LanceScore {
  const record = state.lanceRecords[lance];
  if (!record) return { winnerTeam: null, points: 0, detail: "Lance not played." };
  if (record.rejected) {
    return {
      winnerTeam: record.foldWinner,
      points: record.dejePaid,
      detail: `No quiero: deje ${record.dejePaid}.`,
    };
  }
  return { winnerTeam: null, points: 0, detail: "Stopped before showdown." };
}

function buildRoundSummary(state: GameState, ordagoWinner: Team): RoundSummary {
  return {
    grande: scoredOrEmpty(state, "grande"),
    chica: scoredOrEmpty(state, "chica"),
    pares: scoredOrEmpty(state, "pares"),
    juego: state.lanceRecords.juego || state.lance === "juego" ? scoredOrEmpty(state, "juego") : null,
    punto: state.lanceRecords.punto || state.lance === "punto" ? scoredOrEmpty(state, "punto") : null,
    revealedHands: revealHands(state),
    ordagoWinner,
  };
}

function partialSummary(
  state: GameState,
  parts: { grande: LanceScore; chica?: LanceScore; pares?: LanceScore },
): RoundSummary {
  return {
    grande: parts.grande,
    chica: parts.chica ?? { winnerTeam: null, points: 0, detail: "Stopped at 40." },
    pares: parts.pares ?? { winnerTeam: null, points: 0, detail: "Stopped at 40." },
    juego: null,
    punto: null,
    revealedHands: revealHands(state),
  };
}

function winnerSeatForLance(state: GameState, lance: Lance): Seat | null {
  if (lance === "grande") return bestSeat(state.hands, compareGrande, state.manoSeat);
  if (lance === "chica") return bestSeat(state.hands, compareChica, state.manoSeat);
  if (lance === "pares") {
    return bestSeat(state.hands, comparePares, state.manoSeat, (hand) => analyzePares(hand).kind !== "none");
  }
  if (lance === "juego") {
    return bestSeat(state.hands, compareJuego, state.manoSeat, hasJuego);
  }
  return bestSeat(state.hands, comparePunto, state.manoSeat);
}

function describeLance(lance: Lance, winnerSeat: Seat, record: LanceRecord, points: number): string {
  const how = record.acceptedAmount > 0 ? `accepted ${record.acceptedAmount}` : "paso";
  return `${lance} won by seat ${winnerSeat} (${how}): ${points} piedras.`;
}

function canOpenBet(state: GameState, seat: Seat): boolean {
  if (state.lance === "pares") {
    return analyzePares(state.hands[seat]).kind !== "none";
  }
  if (state.lance === "juego") {
    return hasJuego(state.hands[seat]);
  }
  return true;
}

function isBettingPhase(phase: GamePhase): boolean {
  return phase === "grande" || phase === "chica" || phase === "pares" || phase === "juego" || phase === "punto";
}

function requirePhase(state: GameState, phase: GamePhase): void {
  if (state.phase !== phase) {
    throw new GameError("INVALID_PHASE", `Expected phase ${phase}.`);
  }
}

function requireTurn(state: GameState, seat: Seat): void {
  if (state.turnSeat !== seat) {
    throw new GameError("NOT_YOUR_TURN", "It is not your turn.");
  }
}

function nextSeat(seat: Seat): Seat {
  return ((seat + 1) % 4) as Seat;
}

function resetBet(state: GameState): void {
  state.pasoCount = 0;
  state.betAmount = 0;
  state.proposingTeam = null;
  state.pendingResponse = false;
  state.isOrdago = false;
  state.previousAmount = 0;
}

function emptyAcceptedBets(): Record<Lance, LanceBetInfo | null> {
  return { grande: null, chica: null, pares: null, juego: null, punto: null };
}

function revealHands(state: GameState): (Card[] | null)[] {
  return state.hands.map((hand) => hand.slice());
}

function defaultRng(): number {
  return randomInt(0, 1_000_000_000) / 1_000_000_000;
}
