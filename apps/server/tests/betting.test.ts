import { describe, expect, it } from "vitest";
import { applyBet, GameError, legalActions } from "../src/engine/index.js";
import { cutMus, gameWithHands, hand, pasoLance } from "./helpers.js";

function bettingGame() {
  const state = gameWithHands([
    hand([12, 11, 7, 6]),
    hand([10, 5, 4, 1]),
    hand([12, 7, 6, 5]),
    hand([11, 10, 4, 2]),
  ]);
  cutMus(state);
  return state;
}

describe("betting", () => {
  it("lets four pasos close grande and open chica", () => {
    const state = bettingGame();
    expect(state.phase).toBe("grande");
    expect(legalActions(state, 0)).toEqual(["paso", "envido", "ordago"]);
    pasoLance(state);
    expect(state.phase).toBe("chica");
    expect(state.lanceRecords.grande?.passed).toBe(true);
  });

  it("pays 1 piedra immediately when the first envido is refused", () => {
    const state = bettingGame();
    applyBet(state, 0, { type: "envido", amount: 2 });
    expect(state.pendingResponse).toBe(true);
    expect(legalActions(state, 1)).toEqual(["quiero", "no_quiero", "envido", "ordago"]);
    applyBet(state, 1, { type: "no_quiero" });
    expect(state.phase).toBe("grande");
    expect(state.turnSeat).toBe(3);
    expect(state.piedras).toEqual([0, 0]);
    applyBet(state, 3, { type: "no_quiero" });
    expect(state.piedras).toEqual([1, 0]);
    expect(state.phase).toBe("chica");
    expect(state.lanceRecords.grande?.dejePaid).toBe(1);
  });

  it("pays the previous stake when a raise is refused", () => {
    const state = bettingGame();
    applyBet(state, 0, { type: "envido", amount: 2 });
    applyBet(state, 1, { type: "envido", amount: 2 });
    expect(state.betAmount).toBe(4);
    expect(state.turnSeat).toBe(0);
    applyBet(state, 0, { type: "no_quiero" });
    expect(state.turnSeat).toBe(2);
    expect(state.piedras).toEqual([0, 0]);
    applyBet(state, 2, { type: "no_quiero" });
    expect(state.piedras).toEqual([0, 2]);
    expect(state.lanceRecords.grande?.dejePaid).toBe(2);
  });

  it("stores an accepted envido for scoring", () => {
    const state = bettingGame();
    applyBet(state, 0, { type: "envido", amount: 5 });
    applyBet(state, 1, { type: "quiero" });
    expect(state.lanceRecords.grande?.acceptedAmount).toBe(5);
    expect(state.piedras).toEqual([0, 0]);
    expect(state.phase).toBe("chica");
  });

  it("resolves an accepted órdago as a juego win", () => {
    const state = bettingGame();
    applyBet(state, 0, { type: "ordago" });
    applyBet(state, 1, { type: "quiero" });
    expect(state.juegos[0] + state.juegos[1]).toBe(1);
    expect(state.roundSummary?.ordagoWinner).toBeDefined();
    expect(state.phase === "scoring" || state.phase === "finished").toBe(true);
    expect(state.roundSummary?.revealedHands.every((cards) => cards?.length === 4)).toBe(true);
  });

  it("treats a refused órdago as a deje", () => {
    const state = bettingGame();
    applyBet(state, 0, { type: "ordago" });
    applyBet(state, 1, { type: "no_quiero" });
    expect(state.turnSeat).toBe(3);
    applyBet(state, 3, { type: "no_quiero" });
    expect(state.piedras).toEqual([1, 0]);
    expect(state.juegos).toEqual([0, 0]);
    expect(state.phase).toBe("chica");
  });

  it("rejects illegal betting actions", () => {
    const state = bettingGame();
    expect(() => applyBet(state, 1, { type: "paso" })).toThrow(GameError);
    applyBet(state, 0, { type: "envido", amount: 2 });
    expect(() => applyBet(state, 1, { type: "paso" })).toThrow(GameError);
    expect(() => applyBet(state, 0, { type: "quiero" })).toThrow(GameError);
  });

  it("scores an accepted grande envido at the stake, not stake plus one", () => {
    const state = bettingGame();
    applyBet(state, 0, { type: "envido", amount: 5 });
    applyBet(state, 1, { type: "quiero" });
    pasoLance(state);
    pasoLance(state);
    pasoLance(state);
    expect(state.phase).toBe("scoring");
    expect(state.roundSummary?.grande.points).toBe(5);
    expect(state.roundSummary?.grande.winnerTeam).toBe(0);
  });

  it("only lets players with pares open pares betting", () => {
    const state = gameWithHands([
      hand([12, 12, 7, 6]),
      hand([11, 11, 5, 4]),
      hand([7, 6, 5, 1]),
      hand([10, 7, 6, 4]),
    ]);
    cutMus(state);
    pasoLance(state);
    pasoLance(state);
    expect(state.phase).toBe("pares");
    expect(legalActions(state, 0)).toEqual(["paso", "envido", "ordago"]);
    applyBet(state, 0, { type: "paso" });
    expect(legalActions(state, 1)).toEqual(["paso", "envido", "ordago"]);
    applyBet(state, 1, { type: "paso" });
    expect(state.phase).not.toBe("pares");
    expect(state.turnSeat).not.toBe(2);
    expect(() => applyBet(state, 2, { type: "envido", amount: 2 })).toThrow(GameError);
  });
});
