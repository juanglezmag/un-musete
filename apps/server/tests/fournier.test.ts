import type { Card, Lance, LanceScore, Seat, Team } from "@mus/shared";
import { describe, expect, it } from "vitest";
import { applyBet, legalActions, type GameState } from "../src/engine/index.js";
import { cutMus, gameWithHands, hand, pasoLance, pasoUntilScoring } from "./helpers.js";

/**
 * Reglamento de referencia: https://www.nhfournier.es/como-jugar/mus/
 * "Si un jugador envida y nadie acepta su envite, se lleva en el acto una piedra por deje, pero al
 * final del juego parcial se llevará también el valor de su jugada, más el valor de la de su compañero,
 * aunque sus cartas fueran peores que las de cualquier otro jugador contrario."
 */
type Hands = [Card[], Card[], Card[], Card[]];

function reach(state: GameState, lance: Lance): void {
  cutMus(state);
  while (state.phase !== lance) pasoLance(state);
}

function refuse(state: GameState): void {
  const lance = state.lance;
  while (state.lance === lance && state.pendingResponse) {
    applyBet(state, state.turnSeat!, { type: "no_quiero" });
  }
}

// Copas (1 y 3) tiene mejores pares y mejor juego; Oros (0 y 2) envida.
const paresHands: Hands = [
  hand([7, 7, 6, 4]),
  hand([12, 12, 11, 11]),
  hand([5, 5, 5, 4]),
  hand([10, 7, 6, 4]),
];
const juegoHands: Hands = [
  hand([12, 11, 10, 7]),
  hand([12, 11, 10, 1]),
  hand([12, 11, 7, 6]),
  hand([10, 6, 5, 4]),
];
const puntoHands: Hands = [
  hand([12, 7, 5, 4]),
  hand([12, 11, 6, 4]),
  hand([11, 6, 5, 4]),
  hand([10, 7, 6, 1]),
];

describe("reglas Fournier: envite no querido", () => {
  it("pares: cobra el deje en el acto y al final las jugadas de los dos compañeros, aunque sean peores", () => {
    const state = gameWithHands(paresHands);
    reach(state, "pares");
    applyBet(state, 0, { type: "envido", amount: 2 });
    refuse(state);
    expect(state.lanceRecords.pares?.dejePaid).toBe(1);
    pasoUntilScoring(state);
    expect(state.roundSummary?.pares).toMatchObject({
      winnerTeam: 0,
      points: 4,
      betPoints: 0,
      handPoints: 3,
      deje: true,
      wonByMano: false,
      reason: "Deje (+1) + Par (+1) + Medias (+2)",
      handBreakdown: [
        { seat: 0, label: "Par", points: 1 },
        { seat: 2, label: "Medias", points: 2 },
      ],
    });
  });

  it("pares: si se rechaza una subida cobra el envite anterior más las jugadas", () => {
    const state = gameWithHands(paresHands);
    reach(state, "pares");
    applyBet(state, 0, { type: "envido", amount: 2 });
    applyBet(state, 1, { type: "envido", amount: 4 });
    refuse(state);
    expect(state.lanceRecords.pares?.dejePaid).toBe(2);
    pasoUntilScoring(state);
    expect(state.roundSummary?.pares).toMatchObject({ winnerTeam: 1, points: 5, handPoints: 3 });
  });

  it("juego: cobra el deje y el juego de los dos compañeros; el 31 contrario no cuenta", () => {
    const state = gameWithHands(juegoHands);
    reach(state, "juego");
    applyBet(state, 0, { type: "envido", amount: 2 });
    refuse(state);
    expect(state.roundSummary?.juego).toMatchObject({ winnerTeam: 0, points: 5, handPoints: 4 });
    expect(state.roundSummary?.juego?.reason).toBe("Deje (+1) + 37 (+2) + 33 (+2)");
  });

  it("punto: cobra el deje y otra piedra de punto", () => {
    const state = gameWithHands(puntoHands);
    reach(state, "punto");
    applyBet(state, 0, { type: "envido", amount: 2 });
    refuse(state);
    expect(state.roundSummary?.punto).toMatchObject({ winnerTeam: 0, points: 2, handPoints: 1 });
    expect(state.roundSummary?.punto?.reason).toBe("Deje (+1) + Punto (+1)");
  });

  it("grande y chica: el deje da por cobrada la jugada", () => {
    for (const lance of ["grande", "chica"] as const) {
      const state = gameWithHands(puntoHands);
      reach(state, lance);
      applyBet(state, 0, { type: "envido", amount: 2 });
      refuse(state);
      pasoUntilScoring(state);
      expect(state.roundSummary?.[lance]).toMatchObject({ winnerTeam: 0, points: 1, handPoints: 0 });
    }
  });

  it("gana el juego si las jugadas tras un deje llegan a 40", () => {
    const state = gameWithHands(paresHands, { piedras: [36, 0] });
    reach(state, "pares");
    applyBet(state, 0, { type: "envido", amount: 2 });
    refuse(state);
    pasoUntilScoring(state);
    expect(state.juegos).toEqual([1, 0]);
  });
});

describe("reglas Fournier: lo que no se cobra no sale como cobrado", () => {
  it("un órdago querido acaba el juego sin tantear los lances anteriores", () => {
    const state = gameWithHands(paresHands);
    cutMus(state);
    applyBet(state, 0, { type: "envido", amount: 5 });
    applyBet(state, 1, { type: "quiero" });
    applyBet(state, 0, { type: "ordago" });
    applyBet(state, 1, { type: "quiero" });
    expect(state.roundSummary?.grande).toMatchObject({ winnerTeam: null, points: 0 });
    expect(state.roundSummary?.chica.reason).toContain("Órdago");
    expect(state.roundSummary?.chica.winnerTeam).toBe(state.roundSummary?.ordagoWinner);
  });

  it("si un deje llega a 40, los lances pendientes no puntúan", () => {
    const state = gameWithHands(paresHands, { piedras: [39, 0] });
    cutMus(state);
    applyBet(state, 0, { type: "envido", amount: 5 });
    applyBet(state, 1, { type: "quiero" });
    applyBet(state, 0, { type: "envido", amount: 2 });
    refuse(state);
    expect(state.juegos).toEqual([1, 0]);
    expect(state.roundSummary?.grande).toMatchObject({ winnerTeam: null, points: 0 });
    expect(state.roundSummary?.chica).toMatchObject({ winnerTeam: 0, points: 1 });
  });
});

/** Tanteador independiente del motor: solo usa las cartas y lo que se cantó. */
const big = (card: Card) => (card.rank === 3 ? 12 : card.rank === 2 ? 1 : card.rank);
const total = (cards: Card[]) => cards.reduce((sum, card) => sum + Math.min(10, big(card)), 0);
const tally = (cards: Card[]) => {
  const counts = new Map<number, number>();
  for (const card of cards) counts.set(big(card), (counts.get(big(card)) ?? 0) + 1);
  return [...counts.entries()].filter(([, n]) => n > 1).sort(([a], [b]) => b - a);
};
const paresValue = (cards: Card[]) => {
  const groups = tally(cards);
  if (groups.length === 0) return 0;
  if (groups.length === 2 || groups[0]![1] === 4) return 3;
  return groups[0]![1] === 3 ? 2 : 1;
};
const juegoValue = (cards: Card[]) => (total(cards) < 31 ? 0 : total(cards) === 31 ? 3 : 2);
const digits = (ranks: number[]) => ranks.reduce((sum, rank) => sum * 20 + rank, 0);
const strength: Record<Lance, (cards: Card[]) => number> = {
  grande: (cards) => digits(cards.map(big).sort((a, b) => b - a)),
  chica: (cards) => -digits(cards.map(big).sort((a, b) => a - b)),
  pares: (cards) => {
    const groups = tally(cards);
    const ranks = groups.length === 1 && groups[0]![1] === 4 ? [groups[0]![0], groups[0]![0]] : groups.map(([r]) => r);
    return paresValue(cards) * 1000 + digits(ranks);
  },
  juego: (cards) => [33, 34, 35, 36, 37, 40, 32, 31].indexOf(total(cards)),
  punto: total,
};

function expectedPoints(
  lance: Lance,
  hands: Hands,
  mano: Seat,
  bet: { accepted: number; deje: number; folded: Team | null },
): [number, number] {
  const out: [number, number] = [0, 0];
  const order = [0, 1, 2, 3].map((step) => (mano + step) % 4);
  let team = bet.folded;
  if (team === null) {
    const able = order.filter(
      (seat) => (lance !== "pares" || paresValue(hands[seat]!)) && (lance !== "juego" || juegoValue(hands[seat]!)),
    );
    if (able.length === 0) return out;
    const best = able.reduce((a, b) => (strength[lance](hands[b]!) > strength[lance](hands[a]!) ? b : a));
    team = (best % 2) as Team;
  }
  const mine = [hands[team]!, hands[team + 2]!];
  const bonus =
    lance === "pares"
      ? paresValue(mine[0]!) + paresValue(mine[1]!)
      : lance === "juego"
        ? juegoValue(mine[0]!) + juegoValue(mine[1]!)
        : lance === "punto"
          ? 1
          : bet.accepted || bet.folded !== null
            ? 0
            : 1;
  out[team] = bet.accepted + bet.deje + bonus;
  return out;
}

describe("tanteo cruzado contra un tanteador independiente", () => {
  it("coincide en 4000 manos al azar y solo cobra una pareja por lance", () => {
    let seed = 20260101;
    const rng = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648;
    };
    const ranks = [1, 2, 3, 4, 5, 6, 7, 10, 11, 12] as const;
    const suits = ["oros", "copas", "espadas", "bastos"] as const;
    const seen = { deje: 0, accepted: 0 };

    for (let game = 0; game < 4000; game++) {
      const deck = suits.flatMap((suit) => ranks.map((rank) => ({ suit, rank }) as Card));
      for (let i = deck.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [deck[i], deck[j]] = [deck[j]!, deck[i]!];
      }
      const hands = [0, 1, 2, 3].map((seat) => deck.slice(seat * 4, seat * 4 + 4)) as Hands;
      const mano = Math.floor(rng() * 4) as Seat;
      const state = gameWithHands(hands, { manoSeat: mano });
      cutMus(state);
      for (let guard = 0; guard < 80 && state.phase !== "scoring"; guard++) {
        const seat = state.turnSeat!;
        const legal = legalActions(state, seat).filter((action) => action !== "ordago");
        // Apuestas pequeñas: la mano nunca llega a 40 y se tantean todos los lances.
        const options = state.betAmount >= 4 ? legal.filter((action) => action !== "envido") : legal;
        applyBet(state, seat, { type: options[Math.floor(rng() * options.length)] as "paso", amount: 2 });
      }

      const sum: [number, number] = [0, 0];
      for (const lance of ["grande", "chica", "pares", "juego", "punto"] as Lance[]) {
        const score = state.roundSummary![lance] as LanceScore | null;
        if (!score) continue;
        const record = state.lanceRecords[lance]!;
        if (record.rejected) seen.deje += 1;
        if (record.acceptedAmount) seen.accepted += 1;
        const expected = expectedPoints(lance, hands, mano, {
          accepted: record.acceptedAmount,
          deje: record.dejePaid,
          folded: record.foldWinner,
        });
        const actual: [number, number] = [0, 0];
        if (score.winnerTeam !== null) actual[score.winnerTeam] = score.points;
        expect(actual, `${lance} mano ${mano} ${JSON.stringify(hands)}`).toEqual(expected);
        sum[0] += expected[0];
        sum[1] += expected[1];
      }
      expect(state.piedras).toEqual(sum);
    }
    expect(seen.deje).toBeGreaterThan(500);
    expect(seen.accepted).toBeGreaterThan(500);
  });
});
