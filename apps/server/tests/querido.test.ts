import type { Card, Lance } from "@mus/shared";
import { describe, expect, it } from "vitest";
import { applyBet, type GameState } from "../src/engine/index.js";
import { deserializeRoom, serializeRoom } from "../src/persist.js";
import { RoomManager } from "../src/rooms.js";
import { cutMus, gameWithHands, hand, pasoLance, pasoUntilScoring } from "./helpers.js";

type Hands = [Card[], Card[], Card[], Card[]];

/** Same trip the hosted game makes to the database between two plays. */
function throughStorage(state: GameState): GameState {
  const rooms = new RoomManager();
  const room = rooms.getRoom(rooms.createRoom())!;
  room.game = state;
  return deserializeRoom(JSON.parse(JSON.stringify(serializeRoom(room)))).game!;
}

function acceptedAt(hands: Hands, lance: Lance, raise = false): GameState {
  let state = gameWithHands(hands);
  cutMus(state);
  while (state.phase !== lance) pasoLance(state);
  applyBet(state, state.turnSeat!, { type: "envido", amount: 2 });
  state = throughStorage(state);
  if (raise) applyBet(state, state.turnSeat!, { type: "envido", amount: 4 });
  applyBet(state, state.turnSeat!, { type: "quiero" });
  state = throughStorage(state);
  pasoUntilScoring(state);
  return state;
}

describe("envite querido: se cobra el envite y además las jugadas", () => {
  // Oros: medias de reyes y par de sotas. Copas: par de caballos.
  const medias: Hands = [hand([12, 12, 12, 4]), hand([11, 11, 5, 4]), hand([10, 10, 5, 4]), hand([7, 6, 5, 4])];
  // Oros: 31 y 33. Copas: 32.
  const treintaYUna: Hands = [
    hand([12, 11, 10, 1]),
    hand([12, 11, 7, 5]),
    hand([12, 11, 7, 6]),
    hand([7, 6, 5, 4]),
  ];

  it("pares: envite 2 + medias 2 + par del compañero 1", () => {
    const state = acceptedAt(medias, "pares");
    expect(state.roundSummary?.pares).toMatchObject({ winnerTeam: 0, points: 5, betPoints: 2, handPoints: 3 });
  });

  it("pares: con subida, envite 6 + medias 2 + par 1", () => {
    const state = acceptedAt(medias, "pares", true);
    expect(state.roundSummary?.pares).toMatchObject({ winnerTeam: 0, points: 9, betPoints: 6, handPoints: 3 });
  });

  it("juego: envite 2 + la 31 (3) + juego del compañero (2)", () => {
    const state = acceptedAt(treintaYUna, "juego");
    expect(state.roundSummary?.juego).toMatchObject({ winnerTeam: 0, points: 7, betPoints: 2, handPoints: 5 });
  });

  it("suma al marcador lo mismo que enseña el resumen, y nada a la pareja que pierde el lance", () => {
    for (const [hands, lance] of [[medias, "pares"], [treintaYUna, "juego"]] as const) {
      const state = acceptedAt(hands, lance);
      const summary = state.roundSummary!;
      const sum = [0, 0];
      for (const score of [summary.grande, summary.chica, summary.pares, summary.juego, summary.punto]) {
        if (score?.winnerTeam != null) sum[score.winnerTeam]! += score.points;
      }
      expect(state.piedras).toEqual(sum);
      expect(summary[lance]?.handBreakdown.every((row) => row.seat % 2 === 0)).toBe(true);
    }
  });
});
