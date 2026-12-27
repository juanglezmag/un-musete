import type {
  BetActionType,
  BetState,
  Card,
  GamePhase,
  HandBreakdown,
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
import { handSum, hasJuego, shuffledDeck, shuffle } from "./cards.js";
import { GameError } from "./errors.js";
import {
  analyzePares,
  compareChica,
  compareGrande,
  compareJuego,
  comparePares,
  comparePunto,
  juegoPoints,
  lanceWinner,
  teamOf,
  teamsWithJuego,
  teamsWithPares,
} from "./ranking.js";

const MIN_ENVIDO = 2;
const MAX_ENVIDO_STAKE = 39;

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
      if (!state.isOrdago && envidoMaxAmount(state) >= MIN_ENVIDO) actions.push("envido");
      if (!state.isOrdago) actions.push("ordago");
    }
    return actions;
  }
  const actions = ["paso"];
  if (canOpenBet(state, seat)) {
    if (envidoMaxAmount(state) >= MIN_ENVIDO) actions.push("envido");
    actions.push("ordago");
  }
  return actions;
}

export function currentBetState(state: GameState): BetState | null {
  if (!isBettingPhase(state.phase) || state.lance === null) return null;
  const currentStake = state.betAmount;
  return {
    amount: state.betAmount,
    proposingTeam: state.proposingTeam,
    pendingResponse: state.pendingResponse,
    isOrdago: state.isOrdago,
    acceptedBets: { ...state.acceptedBets },
    currentStake,
    dejePoints: dejePointsFor(state),
    minAmount: MIN_ENVIDO,
    maxAmount: envidoMaxAmount(state),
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
  if (state.isOrdago) {
    throw new GameError("INVALID_ACTION", "An órdago must be answered with quiero or no quiero.");
  }
  if (!state.pendingResponse) {
    const stake = amount ?? MIN_ENVIDO;
    if (!Number.isInteger(stake) || stake < MIN_ENVIDO) {
      throw new GameError("INVALID_AMOUNT", "An opening envido must be an integer of at least 2.");
    }
    if (stake > MAX_ENVIDO_STAKE) {
      throw new GameError("INVALID_AMOUNT", "An opening envido cannot exceed 39. Use órdago to play for the juego.");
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

  const raise = amount ?? MIN_ENVIDO;
  if (!Number.isInteger(raise) || raise < MIN_ENVIDO) {
    throw new GameError("INVALID_AMOUNT", "A raise must add an integer of at least 2.");
  }
  if (state.betAmount + raise > MAX_ENVIDO_STAKE) {
    throw new GameError("INVALID_AMOUNT", "That raise reaches 40 or more. Use órdago.");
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
  if (applyLanceScore(state, "grande", grande)) {
    return partialSummary(state, { grande });
  }
  const chica = scoreLance(state, "chica");
  if (applyLanceScore(state, "chica", chica)) {
    return partialSummary(state, { grande, chica });
  }
  const pares = scoreLance(state, "pares");
  if (applyLanceScore(state, "pares", pares)) {
    return partialSummary(state, { grande, chica, pares });
  }
  const lastLance: Lance = state.lanceRecords.juego ? "juego" : "punto";
  const last = scoreLance(state, lastLance);
  applyLanceScore(state, lastLance, last);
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
    return emptyLanceScore("No jugado");
  }
  if (record.rejected && record.foldWinner !== null) {
    const reason = `Deje (+${record.dejePaid})`;
    return {
      winnerTeam: record.foldWinner,
      points: record.dejePaid,
      detail: reason,
      betPoints: 0,
      handPoints: 0,
      handBreakdown: [],
      deje: true,
      wonByMano: false,
      reason,
    };
  }
  if (record.isOrdago) {
    return ordagoLanceScore(state, lance);
  }

  const outcome = winnerForLance(state, lance);
  if (outcome === null) {
    return emptyLanceScore(`Nadie anotó ${lance}.`);
  }
  const winnerTeam = teamOf(outcome.seat);
  const betPoints = record.acceptedAmount;
  const handBreakdown = handBreakdownFor(state, lance, winnerTeam, outcome.seat);
  const handPoints = handPointsFor(lance, handBreakdown, record);
  const points = betPoints + handPoints;
  const reason = withMano(lanceReason(lance, record, handBreakdown, handPoints), outcome.wonByMano);
  return {
    winnerTeam,
    points,
    detail: reason,
    betPoints,
    handPoints,
    handBreakdown,
    deje: false,
    wonByMano: outcome.wonByMano,
    reason,
  };
}

function handPointsFor(lance: Lance, breakdown: HandBreakdown[], record: LanceRecord): number {
  if (lance === "grande" || lance === "chica") {
    return record.acceptedAmount > 0 ? 0 : 1;
  }
  if (lance === "punto") return 1;
  return breakdown.reduce((sum, row) => sum + row.points, 0);
}

function handBreakdownFor(state: GameState, lance: Lance, team: Team, winnerSeat: Seat): HandBreakdown[] {
  if (lance === "pares") {
    const rows: HandBreakdown[] = [];
    for (const seat of [0, 1, 2, 3] as Seat[]) {
      if (teamOf(seat) !== team) continue;
      const info = analyzePares(state.hands[seat]);
      if (info.kind === "none") continue;
      rows.push({ seat, label: paresLabel(info.kind), points: info.points });
    }
    return rows;
  }
  if (lance === "juego") {
    const rows: HandBreakdown[] = [];
    for (const seat of [0, 1, 2, 3] as Seat[]) {
      if (teamOf(seat) !== team) continue;
      const sum = handSum(state.hands[seat]);
      const points = juegoPoints(state.hands[seat]);
      if (points <= 0) continue;
      rows.push({ seat, label: String(sum), points });
    }
    return rows;
  }
  if (lance === "punto") {
    return [{ seat: winnerSeat, label: "Punto", points: 1 }];
  }
  return [];
}

function lanceReason(
  lance: Lance,
  record: LanceRecord,
  breakdown: HandBreakdown[],
  handPoints: number,
): string {
  const parts: string[] = [];
  if (record.acceptedAmount > 0) parts.push(`Envido ${record.acceptedAmount}`);
  if (lance === "grande" || lance === "chica" || lance === "punto") {
    if (record.acceptedAmount === 0) return "En paso (+1)";
    if (lance === "punto") parts.push("Punto (+1)");
    else parts[0] = `Envido ${record.acceptedAmount} (+${record.acceptedAmount})`;
    return parts.join(" + ");
  }
  for (const row of breakdown) parts.push(`${row.label} (+${row.points})`);
  if (parts.length === 0) return `Sin tantos (+${handPoints})`;
  return parts.join(" + ");
}

function applyLanceScore(state: GameState, lance: Lance, score: LanceScore): boolean {
  if (state.lanceRecords[lance]?.rejected) return false;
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
  const stopped = "Parado al llegar a 40";
  state.roundSummary = {
    grande: state.lanceRecords.grande ? scoreLance(state, "grande") : emptyLanceScore(stopped),
    chica: state.lanceRecords.chica ? scoreLance(state, "chica") : emptyLanceScore(stopped),
    pares: state.lanceRecords.pares ? scoreLance(state, "pares") : emptyLanceScore(stopped),
    juego: state.lanceRecords.juego ? scoreLance(state, "juego") : null,
    punto: state.lanceRecords.punto ? scoreLance(state, "punto") : null,
    revealedHands: revealHands(state),
  };
  state.phase = state.winnerTeam !== null ? "finished" : "scoring";
  state.lance = null;
  state.turnSeat = null;
  resetBet(state);
}

function buildRoundSummary(state: GameState, ordagoWinner: Team): RoundSummary {
  const lanceScore = (lance: Lance): LanceScore =>
    state.lanceRecords[lance] ? scoreLance(state, lance) : emptyLanceScore("No jugado");
  return {
    grande: lanceScore("grande"),
    chica: lanceScore("chica"),
    pares: lanceScore("pares"),
    juego: state.lanceRecords.juego || state.lance === "juego" ? lanceScore("juego") : null,
    punto: state.lanceRecords.punto || state.lance === "punto" ? lanceScore("punto") : null,
    revealedHands: revealHands(state),
    ordagoWinner,
  };
}

function partialSummary(
  state: GameState,
  parts: { grande: LanceScore; chica?: LanceScore; pares?: LanceScore },
): RoundSummary {
  const stopped = emptyLanceScore("Parado al llegar a 40");
  return {
    grande: parts.grande,
    chica: parts.chica ?? stopped,
    pares: parts.pares ?? stopped,
    juego: null,
    punto: null,
    revealedHands: revealHands(state),
  };
}

function winnerSeatForLance(state: GameState, lance: Lance): Seat | null {
  return winnerForLance(state, lance)?.seat ?? null;
}

function winnerForLance(state: GameState, lance: Lance) {
  if (lance === "grande") return lanceWinner(state.hands, compareGrande, state.manoSeat);
  if (lance === "chica") return lanceWinner(state.hands, compareChica, state.manoSeat);
  if (lance === "pares") {
    return lanceWinner(state.hands, comparePares, state.manoSeat, (hand) => analyzePares(hand).kind !== "none");
  }
  if (lance === "juego") {
    return lanceWinner(state.hands, compareJuego, state.manoSeat, hasJuego);
  }
  return lanceWinner(state.hands, comparePunto, state.manoSeat);
}

function ordagoLanceScore(state: GameState, lance: Lance): LanceScore {
  const outcome = winnerForLance(state, lance);
  const reason = withMano("Órdago", outcome?.wonByMano ?? false);
  return {
    winnerTeam: outcome ? teamOf(outcome.seat) : state.lanceRecords[lance]?.proposingTeam ?? null,
    points: 0,
    detail: reason,
    betPoints: 0,
    handPoints: 0,
    handBreakdown: [],
    deje: false,
    wonByMano: outcome?.wonByMano ?? false,
    reason,
  };
}

function emptyLanceScore(reason: string): LanceScore {
  return {
    winnerTeam: null,
    points: 0,
    detail: reason,
    betPoints: 0,
    handPoints: 0,
    handBreakdown: [],
    deje: false,
    wonByMano: false,
    reason,
  };
}

function paresLabel(kind: "par" | "medias" | "duples"): string {
  if (kind === "duples") return "Duples";
  if (kind === "medias") return "Medias";
  return "Par";
}

function withMano(reason: string, wonByMano: boolean): string {
  return wonByMano ? `${reason} · Desempate por mano` : reason;
}

function dejePointsFor(state: GameState): number {
  if (!state.pendingResponse) return 0;
  return state.previousAmount === 0 ? 1 : state.previousAmount;
}

function envidoMaxAmount(state: GameState): number {
  if (!state.pendingResponse) return MAX_ENVIDO_STAKE;
  return Math.max(0, MAX_ENVIDO_STAKE - state.betAmount);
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
