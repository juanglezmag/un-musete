import type { Card, CardRank, Suit } from "./contract.js";

export const SUITS: readonly Suit[] = ["oros", "copas", "espadas", "bastos"];

export const RANKS: readonly CardRank[] = [1, 2, 3, 4, 5, 6, 7, 10, 11, 12];

export const DECK_SIZE = 40;

export const HAND_SIZE = 4;

export const TEAM_NAMES = ["Oros", "Copas"] as const;

export const TARGET_PIEDRAS = 40;

export const TARGET_JUEGOS = 3;

/** Seat 0 and 2 are Team 0 (Oros). Seat 1 and 3 are Team 1 (Copas). */
export function teamOfSeat(seat: 0 | 1 | 2 | 3): 0 | 1 {
  return (seat % 2) as 0 | 1;
}

export function createDeck(): Card[] {
  const deck: Card[] = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) {
      deck.push({ suit, rank });
    }
  }
  return deck;
}
