import { describe, expect, it } from "vitest";
import { applyBet, currentBetState, GameError } from "../src/engine/index.js";
import { cutMus, gameWithHands, hand, pasoLance, pasoUntilScoring } from "./helpers.js";

function openGrande(
  hands: [ReturnType<typeof hand>, ReturnType<typeof hand>, ReturnType<typeof hand>, ReturnType<typeof hand>],
  piedras?: [number, number],
) {
  const state = gameWithHands(hands, piedras ? { piedras } : {});
  cutMus(state);
  return state;
}

const grandeHands: [ReturnType<typeof hand>, ReturnType<typeof hand>, ReturnType<typeof hand>, ReturnType<typeof hand>] = [
  hand([12, 11, 7, 6]),
  hand([10, 5, 4, 1]),
  hand([12, 7, 6, 5]),
  hand([11, 10, 4, 2]),
];

describe("official counting", () => {
  it("adds both partners' pares bonuses", () => {
    const state = gameWithHands([
      hand([11, 11, 5, 5]),
      hand([10, 7, 6, 4]),
      hand([12, 12, 7, 1]),
      hand([10, 6, 4, 2]),
    ]);
    cutMus(state);
    pasoUntilScoring(state);
    expect(state.lanceRecords.pares?.skippedBetting).toBe(true);
    expect(state.roundSummary?.pares.handPoints).toBe(4);
    expect(state.roundSummary?.pares.points).toBe(4);
    expect(state.roundSummary?.pares.handBreakdown).toEqual([
      { seat: 0, label: "Duples", points: 3 },
      { seat: 2, label: "Par", points: 1 },
    ]);
    expect(state.roundSummary?.pares.reason).toBe("Duples (+3) + Par (+1)");
  });

  it("adds both partners' juego bonuses for 31 and 32", () => {
    const state = gameWithHands([
      hand([12, 11, 10, 1]),
      hand([12, 7, 6, 5]),
      hand([12, 11, 7, 5]),
      hand([11, 7, 5, 4]),
    ]);
    cutMus(state);
    pasoUntilScoring(state);
    expect(state.lanceRecords.juego?.skippedBetting).toBe(true);
    expect(state.roundSummary?.juego?.handPoints).toBe(5);
    expect(state.roundSummary?.juego?.points).toBe(5);
    expect(state.roundSummary?.juego?.reason).toBe("31 (+3) + 32 (+2)");
    expect(state.roundSummary?.juego?.handBreakdown).toEqual([
      { seat: 0, label: "31", points: 3 },
      { seat: 2, label: "32", points: 2 },
    ]);
  });

  it("adds an accepted pares envido on top of both partners' hand points", () => {
    const state = gameWithHands([
      hand([11, 11, 5, 5]),
      hand([7, 7, 6, 4]),
      hand([12, 12, 7, 1]),
      hand([10, 6, 4, 2]),
    ]);
    cutMus(state);
    pasoLance(state);
    pasoLance(state);
    expect(state.phase).toBe("pares");
    applyBet(state, 0, { type: "envido", amount: 4 });
    applyBet(state, 1, { type: "quiero" });
    pasoUntilScoring(state);
    expect(state.roundSummary?.pares.betPoints).toBe(4);
    expect(state.roundSummary?.pares.handPoints).toBe(4);
    expect(state.roundSummary?.pares.points).toBe(8);
    expect(state.roundSummary?.pares.reason).toBe("Envido 4 + Duples (+3) + Par (+1)");
  });

  it("stops scoring at 40 and does not add later lances", () => {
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
    expect(state.roundSummary?.grande.reason).toBe("En paso (+1)");
    expect(state.roundSummary?.chica.winnerTeam).toBeNull();
    expect(state.roundSummary?.chica.reason).toBe("Parado al llegar a 40");
    expect(state.roundSummary?.pares.reason).toBe("Parado al llegar a 40");
    expect(state.roundSummary?.juego).toBeNull();
    expect(state.roundSummary?.punto).toBeNull();
  });

  it("pays a deje of 1 immediately and does not add hand points later", () => {
    const state = openGrande(grandeHands);
    applyBet(state, 0, { type: "envido", amount: 2 });
    expect(currentBetState(state)?.dejePoints).toBe(1);
    applyBet(state, 1, { type: "no_quiero" });
    applyBet(state, 3, { type: "no_quiero" });
    expect(state.piedras).toEqual([1, 0]);
    pasoUntilScoring(state);
    expect(state.roundSummary?.grande.deje).toBe(true);
    expect(state.roundSummary?.grande.points).toBe(1);
    expect(state.roundSummary?.grande.betPoints).toBe(0);
    expect(state.roundSummary?.grande.handPoints).toBe(0);
    expect(state.roundSummary?.grande.reason).toBe("Deje (+1)");
    expect(state.piedras[0]).toBeGreaterThanOrEqual(1);
  });

  it("pays the previous stake when a raise is refused", () => {
    const state = openGrande(grandeHands);
    applyBet(state, 0, { type: "envido", amount: 2 });
    applyBet(state, 1, { type: "envido", amount: 4 });
    expect(state.betAmount).toBe(6);
    expect(state.turnSeat).toBe(0);
    expect(currentBetState(state)).toMatchObject({
      currentStake: 6,
      dejePoints: 2,
      minAmount: 2,
      maxAmount: 33,
    });
    applyBet(state, 0, { type: "no_quiero" });
    applyBet(state, 2, { type: "no_quiero" });
    expect(state.piedras).toEqual([0, 2]);
    expect(state.lanceRecords.grande?.dejePaid).toBe(2);
    pasoUntilScoring(state);
    expect(state.roundSummary?.grande.reason).toBe("Deje (+2)");
    expect(state.roundSummary?.grande.deje).toBe(true);
  });

  it("ends the juego immediately when a deje reaches 40", () => {
    const state = openGrande(grandeHands, [39, 0]);
    applyBet(state, 0, { type: "envido", amount: 5 });
    applyBet(state, 1, { type: "no_quiero" });
    applyBet(state, 3, { type: "no_quiero" });
    expect(state.juegos).toEqual([1, 0]);
    expect(state.piedras).toEqual([0, 0]);
    expect(state.phase).toBe("scoring");
    expect(state.lanceRecords.chica).toBeUndefined();
    expect(state.roundSummary?.grande.deje).toBe(true);
    expect(state.roundSummary?.grande.reason).toBe("Deje (+1)");
    expect(state.roundSummary?.chica.reason).toBe("Parado al llegar a 40");
    expect(state.roundSummary?.scoreBefore).toEqual([39, 0]);
    expect(state.roundSummary?.scoreAfter).toEqual([0, 0]);
    expect(state.roundSummary?.juegoWinner).toBe(0);
  });

  it("ends the juego when a refused raise pays the previous stake up to 40", () => {
    const state = openGrande(grandeHands, [36, 0]);
    applyBet(state, 0, { type: "envido", amount: 2 });
    applyBet(state, 1, { type: "envido", amount: 2 });
    expect(state.turnSeat).toBe(0);
    applyBet(state, 0, { type: "envido", amount: 2 });
    expect(state.turnSeat).toBe(1);
    expect(currentBetState(state)?.dejePoints).toBe(4);
    applyBet(state, 1, { type: "no_quiero" });
    applyBet(state, 3, { type: "no_quiero" });
    expect(state.piedras).toEqual([0, 0]);
    expect(state.juegos).toEqual([1, 0]);
    expect(state.phase).toBe("scoring");
    expect(state.roundSummary?.grande.reason).toBe("Deje (+4)");
    expect(state.lanceRecords.chica).toBeUndefined();
  });

  it("scores grande, chica, and punto en paso as 1 piedra", () => {
    const state = gameWithHands([
      hand([12, 7, 6, 5]),
      hand([11, 7, 5, 4]),
      hand([10, 6, 5, 4]),
      hand([7, 6, 4, 1]),
    ]);
    cutMus(state);
    pasoUntilScoring(state);
    expect(state.roundSummary?.grande.reason).toBe("En paso (+1)");
    expect(state.roundSummary?.grande.handPoints).toBe(1);
    expect(state.roundSummary?.chica.reason).toBe("En paso (+1)");
    expect(state.roundSummary?.punto?.reason).toBe("En paso (+1)");
    expect(state.roundSummary?.punto?.points).toBe(1);
  });
});

describe("mano tiebreaks", () => {
  it("marks a grande tie broken by mano", () => {
    const state = gameWithHands(
      [
        hand([12, 11, 7, 6]),
        hand([12, 11, 7, 6]),
        hand([10, 5, 4, 1]),
        hand([10, 5, 4, 2]),
      ],
      { manoSeat: 1 },
    );
    cutMus(state);
    pasoUntilScoring(state);
    expect(state.roundSummary?.grande.winnerTeam).toBe(1);
    expect(state.roundSummary?.grande.wonByMano).toBe(true);
    expect(state.roundSummary?.grande.reason).toContain("Desempate por mano");
  });

  it("marks a chica tie broken by mano", () => {
    const state = gameWithHands(
      [
        hand([4, 5, 6, 12]),
        hand([1, 4, 5, 7]),
        hand([4, 5, 6, 11]),
        hand([1, 4, 5, 7]),
      ],
      { manoSeat: 3 },
    );
    cutMus(state);
    pasoUntilScoring(state);
    expect(state.roundSummary?.chica.winnerTeam).toBe(1);
    expect(state.roundSummary?.chica.wonByMano).toBe(true);
  });

  it("marks a pares tie broken by mano", () => {
    const state = gameWithHands(
      [
        hand([7, 7, 5, 4]),
        hand([7, 7, 6, 1]),
        hand([12, 11, 10, 6]),
        hand([6, 5, 4, 2]),
      ],
      { manoSeat: 1 },
    );
    cutMus(state);
    pasoUntilScoring(state);
    expect(state.roundSummary?.pares.winnerTeam).toBe(1);
    expect(state.roundSummary?.pares.wonByMano).toBe(true);
    expect(state.roundSummary?.pares.points).toBe(1);
  });

  it("marks a juego tie broken by mano", () => {
    const state = gameWithHands(
      [
        hand([12, 11, 10, 1]),
        hand([12, 11, 10, 1]),
        hand([7, 6, 5, 4]),
        hand([6, 5, 4, 1]),
      ],
      { manoSeat: 1 },
    );
    cutMus(state);
    pasoUntilScoring(state);
    expect(state.roundSummary?.juego?.winnerTeam).toBe(1);
    expect(state.roundSummary?.juego?.wonByMano).toBe(true);
    expect(state.roundSummary?.juego?.points).toBe(3);
  });

  it("marks a punto tie broken by mano", () => {
    const state = gameWithHands(
      [
        hand([12, 10, 6, 4]),
        hand([12, 10, 6, 4]),
        hand([11, 7, 5, 4]),
        hand([10, 6, 5, 4]),
      ],
      { manoSeat: 1 },
    );
    cutMus(state);
    pasoUntilScoring(state);
    expect(state.roundSummary?.punto?.winnerTeam).toBe(1);
    expect(state.roundSummary?.punto?.wonByMano).toBe(true);
    expect(state.roundSummary?.punto?.points).toBe(1);
  });
});

describe("selectable envido", () => {
  it("accepts opening stakes of 2, 5, and 10", () => {
    for (const amount of [2, 5, 10]) {
      const state = openGrande(grandeHands);
      expect(currentBetState(state)).toMatchObject({
        currentStake: 0,
        dejePoints: 0,
        minAmount: 2,
        maxAmount: 39,
      });
      applyBet(state, 0, { type: "envido", amount });
      expect(state.betAmount).toBe(amount);
      expect(currentBetState(state)?.currentStake).toBe(amount);
      expect(currentBetState(state)?.dejePoints).toBe(1);
      expect(currentBetState(state)?.maxAmount).toBe(39 - amount);
    }
  });

  it("defaults an omitted opening amount to 2", () => {
    const state = openGrande(grandeHands);
    applyBet(state, 0, { type: "envido" });
    expect(state.betAmount).toBe(2);
  });

  it("raises 2 by 4 to a stake of 6", () => {
    const state = openGrande(grandeHands);
    applyBet(state, 0, { type: "envido", amount: 2 });
    applyBet(state, 1, { type: "envido", amount: 4 });
    expect(state.betAmount).toBe(6);
    expect(currentBetState(state)?.dejePoints).toBe(2);
    applyBet(state, 0, { type: "quiero" });
    expect(state.lanceRecords.grande?.acceptedAmount).toBe(6);
  });

  it("rejects invalid opening and raise amounts", () => {
    const state = openGrande(grandeHands);
    expect(() => applyBet(state, 0, { type: "envido", amount: 1 })).toThrow(GameError);
    expect(() => applyBet(state, 0, { type: "envido", amount: 40 })).toThrow(/órdago/i);
    expect(() => applyBet(state, 0, { type: "envido", amount: 2.5 })).toThrow(GameError);

    applyBet(state, 0, { type: "envido", amount: 36 });
    expect(currentBetState(state)?.maxAmount).toBe(3);
    expect(() => applyBet(state, 1, { type: "envido", amount: 1 })).toThrow(GameError);
    expect(() => applyBet(state, 1, { type: "envido", amount: 4 })).toThrow(/órdago/i);
    applyBet(state, 1, { type: "envido", amount: 3 });
    expect(state.betAmount).toBe(39);
    expect(currentBetState(state)?.maxAmount).toBe(0);
    expect(state.turnSeat).toBe(0);
  });
});
