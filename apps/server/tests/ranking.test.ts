import { describe, expect, it } from "vitest";
import {
  analyzePares,
  compareChica,
  compareGrande,
  compareJuego,
  comparePares,
  comparePunto,
  effectiveRank,
  handSum,
  hasJuego,
  juegoValue,
} from "../src/engine/index.js";
import { bestSeat } from "../src/engine/ranking.js";
import { hand } from "./helpers.js";

describe("8 reyes ranking", () => {
  it("treats 3 as rey and 2 as as", () => {
    expect(effectiveRank(3)).toBe(12);
    expect(effectiveRank(2)).toBe(1);
    expect(effectiveRank(12)).toBe(12);
    expect(effectiveRank(1)).toBe(1);
  });

  it("scores juego values with 8 reyes", () => {
    expect(juegoValue(3)).toBe(10);
    expect(juegoValue(12)).toBe(10);
    expect(juegoValue(11)).toBe(10);
    expect(juegoValue(10)).toBe(10);
    expect(juegoValue(2)).toBe(1);
    expect(juegoValue(1)).toBe(1);
    expect(juegoValue(7)).toBe(7);
    expect(handSum(hand([3, 12, 2, 1]))).toBe(22);
    expect(hasJuego(hand([12, 11, 10, 1]))).toBe(true);
    expect(hasJuego(hand([12, 11, 7, 1]))).toBe(false);
  });
});

describe("grande and chica", () => {
  it("compares grande lexicographically from the highest card", () => {
    const kingsAndThree = hand([12, 3, 4, 4]);
    const reyAndCaballos = hand([12, 11, 11, 11]);
    expect(compareGrande(kingsAndThree, reyAndCaballos)).toBeGreaterThan(0);
  });

  it("compares chica lexicographically from the lowest card", () => {
    const low = hand([1, 4, 5, 12]);
    const higher = hand([1, 4, 6, 7]);
    expect(compareChica(low, higher)).toBeGreaterThan(0);
  });

  it("treats 2 as as for chica", () => {
    expect(compareChica(hand([2, 4, 5, 6]), hand([1, 4, 5, 7]))).toBeGreaterThan(0);
  });

  it("breaks grande ties by proximity to mano", () => {
    const hands: [ReturnType<typeof hand>, ReturnType<typeof hand>, ReturnType<typeof hand>, ReturnType<typeof hand>] = [
      hand([12, 11, 7, 6]),
      hand([12, 11, 7, 6]),
      hand([10, 5, 4, 1]),
      hand([10, 5, 4, 2]),
    ];
    expect(bestSeat(hands, compareGrande, 1)).toBe(1);
    expect(bestSeat(hands, compareGrande, 0)).toBe(0);
  });

  it("breaks chica ties by proximity to mano", () => {
    const hands = [
      hand([4, 5, 6, 7]),
      hand([1, 4, 5, 6]),
      hand([4, 5, 6, 7]),
      hand([1, 4, 5, 6]),
    ] as const;
    expect(bestSeat([...hands], compareChica, 3)).toBe(3);
  });
});

describe("pares", () => {
  it("classifies par, medias, and duples including 8 reyes", () => {
    expect(analyzePares(hand([12, 3, 7, 5]))).toMatchObject({ kind: "par", points: 1 });
    expect(analyzePares(hand([7, 7, 7, 4]))).toMatchObject({ kind: "medias", points: 2 });
    expect(analyzePares(hand([11, 11, 5, 5]))).toMatchObject({ kind: "duples", points: 3 });
    expect(analyzePares(hand([1, 2, 1, 2]))).toMatchObject({ kind: "duples", points: 3, ranks: [1, 1] });
    expect(analyzePares(hand([12, 12, 12, 12])).kind).toBe("duples");
    expect(analyzePares(hand([12, 11, 7, 5])).kind).toBe("none");
  });

  it("ranks duples over medias over par, then by rank", () => {
    expect(comparePares(hand([4, 4, 4, 4]), hand([12, 12, 12, 5]))).toBeGreaterThan(0);
    expect(comparePares(hand([12, 12, 12, 5]), hand([12, 3, 7, 5]))).toBeGreaterThan(0);
    expect(comparePares(hand([11, 11, 5, 5]), hand([10, 10, 10, 10]))).toBeGreaterThan(0);
    expect(comparePares(hand([12, 3, 4, 5]), hand([7, 7, 4, 5]))).toBeGreaterThan(0);
  });
});

describe("juego and punto", () => {
  it("ranks juego as 31 > 32 > 40 > 37 > 33", () => {
    const j31 = hand([12, 11, 10, 1]);
    const j32 = hand([12, 11, 7, 5]);
    const j40 = hand([12, 11, 10, 3]);
    const j37 = hand([12, 11, 10, 7]);
    const j33 = hand([12, 11, 7, 6]);
    expect(handSum(j31)).toBe(31);
    expect(handSum(j32)).toBe(32);
    expect(handSum(j40)).toBe(40);
    expect(compareJuego(j31, j32)).toBeGreaterThan(0);
    expect(compareJuego(j32, j40)).toBeGreaterThan(0);
    expect(compareJuego(j40, j37)).toBeGreaterThan(0);
    expect(compareJuego(j37, j33)).toBeGreaterThan(0);
  });

  it("ranks punto by the highest sum under 31", () => {
    expect(comparePunto(hand([12, 10, 6, 4]), hand([12, 11, 7, 1]))).toBeGreaterThan(0);
    expect(handSum(hand([12, 10, 6, 4]))).toBe(30);
    expect(handSum(hand([12, 11, 7, 1]))).toBe(28);
  });
});
