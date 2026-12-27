import type { Card, CardRank, Seat, Suit } from "@mus/shared";
import {
  applyBet,
  applyMus,
  startMatchWithHands,
  type GameState,
} from "../src/engine/index.js";

export function c(rank: CardRank, suit: Suit = "oros"): Card {
  return { suit, rank };
}

export function hand(ranks: CardRank[]): Card[] {
  return ranks.map((rank, index) => c(rank, (["oros", "copas", "espadas", "bastos"] as Suit[])[index]!));
}

export function gameWithHands(
  hands: [Card[], Card[], Card[], Card[]],
  options?: Parameters<typeof startMatchWithHands>[1],
): GameState {
  return startMatchWithHands(hands, options);
}

export function cutMus(state: GameState): void {
  applyMus(state, state.manoSeat, false);
}

export function allMus(state: GameState): void {
  for (let i = 0; i < 4; i++) {
    applyMus(state, state.turnSeat!, true);
  }
}

export function pasoLance(state: GameState): void {
  for (let i = 0; i < 4; i++) {
    if (state.phase === "scoring" || state.phase === "finished") return;
    if (state.turnSeat === null) return;
    applyBet(state, state.turnSeat, { type: "paso" });
  }
}

export function pasoUntilScoring(state: GameState): void {
  let guard = 0;
  while (state.phase !== "scoring" && state.phase !== "finished" && guard < 20) {
    if (state.turnSeat === null) break;
    applyBet(state, state.turnSeat, { type: "paso" });
    guard += 1;
  }
}

export function nextTurn(state: GameState): Seat {
  if (state.turnSeat === null) {
    throw new Error("No turn seat");
  }
  return state.turnSeat;
}
