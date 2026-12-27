import { createDeck, type Card, type CardRank } from "@mus/shared";
import { randomInt } from "node:crypto";

export function shuffle<T>(items: T[], rng: () => number = defaultRng): T[] {
  const copy = items.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const a = copy[i]!;
    copy[i] = copy[j]!;
    copy[j] = a;
  }
  return copy;
}

export function shuffledDeck(rng?: () => number): Card[] {
  return shuffle(createDeck(), rng);
}

export function defaultRng(): number {
  return randomInt(0, 1_000_000_000) / 1_000_000_000;
}

/** 8 Reyes: 3 counts as Rey (12), 2 counts as As (1). */
export function effectiveRank(rank: CardRank): number {
  if (rank === 3) return 12;
  if (rank === 2) return 1;
  return rank;
}

/** Juego point value: figures and 3s are 10; 1s and 2s are 1; 4–7 face value. */
export function juegoValue(rank: CardRank): number {
  const rankValue = effectiveRank(rank);
  if (rankValue >= 10) return 10;
  return rankValue;
}

export function handSum(hand: Card[]): number {
  return hand.reduce((sum, card) => sum + juegoValue(card.rank), 0);
}

export function hasJuego(hand: Card[]): boolean {
  return handSum(hand) >= 31;
}
