import { describe, expect, it } from "vitest";
import { hostedAction, hostedCreateRoom, hostedJoin, hostedState } from "../src/hostedStore.js";

describe("hosted http rooms", () => {
  it("creates a room, seats four players, and hides other hands", async () => {
    const roomCode = await hostedCreateRoom();
    const players = [];
    for (const name of ["Ana", "Luis", "Mara", "Paco"]) {
      players.push(await hostedJoin(roomCode, name));
    }

    for (const [seat, player] of players.entries()) {
      await hostedAction(roomCode, player.sessionToken, { type: "pick_seat", seat });
    }

    await hostedAction(roomCode, players[0]!.sessionToken, { type: "start" });
    const view = await hostedState(roomCode, players[0]!.sessionToken);
    expect(view.state.myHand).toHaveLength(4);
    expect(view.state.phase).toBe("mus");
    expect(JSON.stringify(view)).not.toContain(players[1]!.sessionToken);

    const other = await hostedState(roomCode, players[1]!.sessionToken);
    expect(other.state.myHand).toHaveLength(4);
    expect(other.state.myHand).not.toEqual(view.state.myHand);
  });
});
