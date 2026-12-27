import type { Card, Seat, Team } from "@mus/shared";
import { teamOfSeat } from "@mus/shared";
import { effectiveRank, handSum, hasJuego } from "./cards.js";

export const JUEGO_ORDER = [31, 32, 40, 37, 36, 35, 34, 33] as const;

export type ParesKind = "none" | "par" | "medias" | "duples";

export type ParesInfo = {
  kind: ParesKind;
  points: number;
  ranks: number[];
};

export function grandeKey(hand: Card[]): number[] {
  return hand.map((card) => effectiveRank(card.rank)).sort((a, b) => b - a);
}

export function chicaKey(hand: Card[]): number[] {
  return hand.map((card) => effectiveRank(card.rank)).sort((a, b) => a - b);
}

/** Positive if `a` beats `b` at Grande. */
export function compareGrande(a: Card[], b: Card[]): number {
  return compareKeys(grandeKey(a), grandeKey(b), true);
}

/** Positive if `a` beats `b` at Chica. */
export function compareChica(a: Card[], b: Card[]): number {
  return compareKeys(chicaKey(a), chicaKey(b), false);
}

export function analyzePares(hand: Card[]): ParesInfo {
  const counts = new Map<number, number>();
  for (const card of hand) {
    const rank = effectiveRank(card.rank);
    counts.set(rank, (counts.get(rank) ?? 0) + 1);
  }

  const pairs: number[] = [];
  let medias: number | null = null;
  for (const [rank, count] of counts) {
    if (count === 4) {
      return { kind: "duples", points: 3, ranks: [rank, rank] };
    }
    if (count === 3) medias = rank;
    if (count === 2) pairs.push(rank);
  }
  pairs.sort((a, b) => b - a);

  if (pairs.length === 2) {
    return { kind: "duples", points: 3, ranks: pairs };
  }
  if (medias !== null) {
    return { kind: "medias", points: 2, ranks: [medias] };
  }
  if (pairs.length === 1) {
    return { kind: "par", points: 1, ranks: pairs };
  }
  return { kind: "none", points: 0, ranks: [] };
}

const PARES_KIND_RANK: Record<ParesKind, number> = {
  none: 0,
  par: 1,
  medias: 2,
  duples: 3,
};

/** Positive if `a` beats `b` at Pares. Hands without pares lose to any pares. */
export function comparePares(a: Card[], b: Card[]): number {
  const left = analyzePares(a);
  const right = analyzePares(b);
  if (PARES_KIND_RANK[left.kind] !== PARES_KIND_RANK[right.kind]) {
    return PARES_KIND_RANK[left.kind] - PARES_KIND_RANK[right.kind];
  }
  return compareKeys(left.ranks, right.ranks, true);
}

export function juegoPoints(hand: Card[]): number {
  const sum = handSum(hand);
  if (sum < 31) return 0;
  return sum === 31 ? 3 : 2;
}

/** Positive if `a` beats `b` at Juego. Non-juego loses to any juego. */
export function compareJuego(a: Card[], b: Card[]): number {
  const left = juegoStrength(handSum(a));
  const right = juegoStrength(handSum(b));
  return left - right;
}

/** Positive if `a` beats `b` at Punto (higher sum, max 30). */
export function comparePunto(a: Card[], b: Card[]): number {
  return handSum(a) - handSum(b);
}

export function manoDistance(seat: Seat, manoSeat: Seat): number {
  return (seat - manoSeat + 4) % 4;
}

export function teamOf(seat: Seat): Team {
  return teamOfSeat(seat);
}

/**
 * Best seat for a lance. Ties go to the player closest to mano
 * in turn order (mano, then next seat).
 */
export function bestSeat(
  hands: [Card[], Card[], Card[], Card[]],
  compare: (a: Card[], b: Card[]) => number,
  manoSeat: Seat,
  eligible: (hand: Card[]) => boolean = () => true,
): Seat | null {
  let best: Seat | null = null;
  for (const seat of [0, 1, 2, 3] as Seat[]) {
    const hand = hands[seat];
    if (!eligible(hand)) continue;
    if (best === null) {
      best = seat;
      continue;
    }
    const cmp = compare(hand, hands[best]);
    if (cmp > 0 || (cmp === 0 && manoDistance(seat, manoSeat) < manoDistance(best, manoSeat))) {
      best = seat;
    }
  }
  return best;
}

export type LanceWinner = {
  seat: Seat;
  wonByMano: boolean;
};

/**
 * Winning seat for a lance, plus whether an exact hand tie was broken
 * by proximity to mano.
 */
export function lanceWinner(
  hands: [Card[], Card[], Card[], Card[]],
  compare: (a: Card[], b: Card[]) => number,
  manoSeat: Seat,
  eligible: (hand: Card[]) => boolean = () => true,
): LanceWinner | null {
  const seat = bestSeat(hands, compare, manoSeat, eligible);
  if (seat === null) return null;
  let tied = 0;
  for (const other of [0, 1, 2, 3] as Seat[]) {
    if (!eligible(hands[other])) continue;
    if (compare(hands[other], hands[seat]) === 0) tied += 1;
  }
  return { seat, wonByMano: tied > 1 };
}

export function teamsWithPares(hands: [Card[], Card[], Card[], Card[]]): Set<Team> {
  const teams = new Set<Team>();
  for (const seat of [0, 1, 2, 3] as Seat[]) {
    if (analyzePares(hands[seat]).kind !== "none") {
      teams.add(teamOf(seat));
    }
  }
  return teams;
}

export function teamsWithJuego(hands: [Card[], Card[], Card[], Card[]]): Set<Team> {
  const teams = new Set<Team>();
  for (const seat of [0, 1, 2, 3] as Seat[]) {
    if (hasJuego(hands[seat])) {
      teams.add(teamOf(seat));
    }
  }
  return teams;
}

export function teamParesPoints(hands: [Card[], Card[], Card[], Card[]], team: Team): number {
  let points = 0;
  for (const seat of [0, 1, 2, 3] as Seat[]) {
    if (teamOf(seat) === team) {
      points += analyzePares(hands[seat]).points;
    }
  }
  return points;
}

export function teamJuegoPoints(hands: [Card[], Card[], Card[], Card[]], team: Team): number {
  let points = 0;
  for (const seat of [0, 1, 2, 3] as Seat[]) {
    if (teamOf(seat) === team) {
      points += juegoPoints(hands[seat]);
    }
  }
  return points;
}

function juegoStrength(sum: number): number {
  const index = JUEGO_ORDER.indexOf(sum as (typeof JUEGO_ORDER)[number]);
  if (index === -1) return 0;
  return JUEGO_ORDER.length - index;
}

function compareKeys(a: number[], b: number[], higherWins: boolean): number {
  const length = Math.max(a.length, b.length);
  for (let i = 0; i < length; i++) {
    const left = a[i] ?? 0;
    const right = b[i] ?? 0;
    if (left !== right) {
      return higherWins ? left - right : right - left;
    }
  }
  return 0;
}
