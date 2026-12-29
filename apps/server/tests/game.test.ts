import { describe, expect, it } from "vitest";
import { createDeck } from "@mus/shared";
import {
  applyDiscard,
  applyMus,
  applyNextRound,
  GameError,
} from "../src/engine/index.js";
import { allMus, c, cutMus, gameWithHands, hand, pasoUntilScoring } from "./helpers.js";

describe("mus and discard", () => {
  it("enters discard only when all four say mus", () => {
    const state = gameWithHands([
      hand([12, 11, 7, 6]),
      hand([10, 5, 4, 1]),
      hand([12, 7, 6, 5]),
      hand([11, 10, 4, 2]),
    ]);
    applyMus(state, 0, true);
    applyMus(state, 1, true);
    applyMus(state, 2, true);
    expect(state.phase).toBe("mus");
    applyMus(state, 3, true);
    expect(state.phase).toBe("discard");
  });

  it("cuts mus as soon as a player says no mus", () => {
    const state = gameWithHands([
      hand([12, 11, 7, 6]),
      hand([10, 5, 4, 1]),
      hand([12, 7, 6, 5]),
      hand([11, 10, 4, 2]),
    ]);
    applyMus(state, 0, true);
    applyMus(state, 1, false);
    expect(state.phase).toBe("grande");
  });

  it("refills hands after discard and returns to mus", () => {
    const deck = createDeck().slice(16);
    const state = gameWithHands(
      [
        hand([12, 11, 7, 6]),
        hand([10, 5, 4, 1]),
        hand([12, 7, 6, 5]),
        hand([11, 10, 4, 2]),
      ],
      { deck },
    );
    allMus(state);
    applyDiscard(state, 0, [0, 1]);
    applyDiscard(state, 1, [3]);
    applyDiscard(state, 2, [0, 1, 2, 3]);
    applyDiscard(state, 3, [2]);
    expect(state.hands.every((cards) => cards.length === 4)).toBe(true);
    expect(state.phase).toBe("mus");
    expect(state.turnSeat).toBe(0);
  });

  it("deals the remaining deck from mano before reshuffling the discard", () => {
    const state = gameWithHands(
      [
        hand([12, 11, 7, 6]),
        hand([10, 5, 4, 1]),
        hand([12, 7, 6, 5]),
        hand([11, 10, 4, 2]),
      ],
      { manoSeat: 2, deck: [c(1, "bastos"), c(6, "bastos"), c(5, "bastos"), c(4, "bastos")] },
    );
    allMus(state);
    for (const seat of [0, 1, 2, 3] as const) {
      applyDiscard(state, seat, [0, 1]);
    }
    expect(state.hands[2]).toContainEqual(c(4, "bastos"));
    expect(state.hands[3]).toContainEqual(c(5, "bastos"));
    expect(state.hands[0]).toContainEqual(c(6, "bastos"));
    expect(state.hands[1]).toContainEqual(c(1, "bastos"));
    expect(state.hands.every((cards) => cards.length === 4)).toBe(true);
  });

  it("reshuffles the discard pile when the deck runs low", () => {
    const state = gameWithHands(
      [
        hand([12, 11, 7, 6]),
        hand([10, 5, 4, 1]),
        hand([12, 7, 6, 5]),
        hand([11, 10, 4, 2]),
      ],
      { deck: createDeck().slice(0, 2), rng: () => 0.3 },
    );
    allMus(state);
    for (const seat of [0, 1, 2, 3] as const) {
      applyDiscard(state, seat, [0, 1, 2, 3]);
    }
    expect(state.hands.every((cards) => cards.length === 4)).toBe(true);
    expect(state.phase).toBe("mus");
  });

  it("rejects empty or oversized discards", () => {
    const state = gameWithHands([
      hand([12, 11, 7, 6]),
      hand([10, 5, 4, 1]),
      hand([12, 7, 6, 5]),
      hand([11, 10, 4, 2]),
    ]);
    allMus(state);
    expect(() => applyDiscard(state, 0, [])).toThrow(GameError);
    expect(() => applyDiscard(state, 0, [0, 1, 2, 3, 0])).toThrow(GameError);
  });
});

describe("round scoring", () => {
  it("scores a full paso round and reveals hands", () => {
    const state = gameWithHands([
      hand([12, 11, 10, 7]),
      hand([1, 4, 5, 6]),
      hand([12, 12, 3, 10]),
      hand([2, 2, 4, 5]),
    ]);
    cutMus(state);
    pasoUntilScoring(state);
    expect(state.phase).toBe("scoring");
    expect(state.roundSummary).not.toBeNull();
    expect(state.roundSummary?.revealedHands).toHaveLength(4);
    expect(state.roundSummary?.grande.winnerTeam).toBe(0);
    expect(state.roundSummary?.chica.winnerTeam).toBe(1);
    expect(state.roundSummary?.pares.winnerTeam).toBe(0);
    expect(state.roundSummary?.juego?.winnerTeam).toBe(0);
    expect(state.piedras[0]).toBeGreaterThan(state.piedras[1]);
  });

  it("skips pares betting when only one team has pares", () => {
    const state = gameWithHands([
      hand([12, 12, 7, 6]),
      hand([11, 10, 5, 4]),
      hand([7, 6, 5, 1]),
      hand([10, 7, 6, 4]),
    ]);
    cutMus(state);
    pasoUntilScoring(state);
    expect(state.lanceRecords.pares?.skippedBetting).toBe(true);
    expect(state.roundSummary?.pares.winnerTeam).toBe(0);
    expect(state.roundSummary?.pares.points).toBe(1);
  });

  it("skips juego betting when only one team has juego", () => {
    const state = gameWithHands([
      hand([12, 11, 10, 7]),
      hand([1, 4, 5, 6]),
      hand([12, 12, 3, 10]),
      hand([2, 2, 4, 5]),
    ]);
    cutMus(state);
    pasoUntilScoring(state);
    expect(state.lanceRecords.juego?.skippedBetting).toBe(true);
    expect(state.roundSummary?.juego?.points).toBe(4);
  });

  it("plays punto when nobody has juego", () => {
    const state = gameWithHands([
      hand([12, 7, 6, 5]),
      hand([11, 7, 5, 4]),
      hand([10, 6, 5, 4]),
      hand([7, 6, 4, 1]),
    ]);
    cutMus(state);
    pasoUntilScoring(state);
    expect(state.roundSummary?.juego).toBeNull();
    expect(state.roundSummary?.punto?.winnerTeam).toBe(0);
    expect(state.roundSummary?.punto?.points).toBe(1);
  });

  it("stops scoring as soon as a team reaches 40 piedras", () => {
    const state = gameWithHands(
      [
        hand([12, 12, 12, 12]),
        hand([1, 4, 5, 6]),
        hand([11, 11, 11, 11]),
        hand([2, 2, 4, 5]),
      ],
      { piedras: [39, 0] },
    );
    cutMus(state);
    pasoUntilScoring(state);
    expect(state.juegos[0]).toBe(1);
    expect(state.piedras).toEqual([0, 0]);
    expect(state.roundSummary?.grande.points).toBe(1);
    expect(state.roundSummary?.chica.points).toBe(0);
    expect(state.roundSummary?.chica.reason).toBe("Parado al llegar a 40");
    expect(state.roundSummary?.pares.points).toBe(0);
  });

  it("wins the vaca at 3 juegos", () => {
    const state = gameWithHands(
      [
        hand([12, 12, 12, 12]),
        hand([1, 4, 5, 6]),
        hand([11, 11, 11, 11]),
        hand([2, 2, 4, 5]),
      ],
      { piedras: [39, 10], juegos: [2, 1] },
    );
    cutMus(state);
    pasoUntilScoring(state);
    expect(state.winnerTeam).toBe(0);
    expect(state.phase).toBe("finished");
    expect(state.juegos[0]).toBe(3);
  });

  it("rotates mano and deals a fresh hand on next_round", () => {
    const state = gameWithHands([
      hand([12, 11, 10, 7]),
      hand([1, 4, 5, 6]),
      hand([12, 12, 3, 10]),
      hand([2, 2, 4, 5]),
    ]);
    cutMus(state);
    pasoUntilScoring(state);
    const previous = state.hands.map((cards) => cards.map((card) => `${card.suit}${card.rank}`).join(","));
    applyNextRound(state);
    expect(state.manoSeat).toBe(1);
    expect(state.phase).toBe("mus");
    expect(state.hands.every((cards) => cards.length === 4)).toBe(true);
    const next = state.hands.map((cards) => cards.map((card) => `${card.suit}${card.rank}`).join(","));
    expect(next).not.toEqual(previous);
  });
});
