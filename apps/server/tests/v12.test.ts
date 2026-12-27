import { describe, expect, it } from "vitest";
import { applyBet, applyMus } from "../src/engine/index.js";
import { RoomManager, TURN_TIMEOUT_MS } from "../src/rooms.js";
import { cutMus, gameWithHands, hand, pasoLance } from "./helpers.js";

function grandeGame() {
  const state = gameWithHands([
    hand([12, 11, 7, 6]),
    hand([10, 5, 4, 1]),
    hand([12, 7, 6, 5]),
    hand([11, 10, 4, 2]),
  ]);
  cutMus(state);
  return state;
}

function sitAndStart(rooms: RoomManager, roomCode: string) {
  const players = ["Ana", "Luis", "Mara", "Paco"].map((name) => rooms.join(roomCode, name).player);
  const room = rooms.getRoom(roomCode)!;
  rooms.start(room, players[0]!.playerId);
  return { room, players };
}

describe("v1.2 engine sync", () => {
  it("keeps the lance alive when the first partner says no quiero and the second says quiero", () => {
    const state = grandeGame();
    applyBet(state, 0, { type: "envido", amount: 2 });
    applyBet(state, 1, { type: "no_quiero" });
    expect(state.phase).toBe("grande");
    expect(state.pendingResponse).toBe(true);
    expect(state.turnSeat).toBe(3);
    expect(state.piedras).toEqual([0, 0]);
    applyBet(state, 3, { type: "quiero" });
    expect(state.lanceRecords.grande?.acceptedAmount).toBe(2);
    expect(state.phase).toBe("chica");
  });

  it("awards the deje only after both eligible partners say no quiero", () => {
    const state = grandeGame();
    applyBet(state, 0, { type: "envido", amount: 4 });
    applyBet(state, 1, { type: "no_quiero" });
    applyBet(state, 3, { type: "no_quiero" });
    expect(state.piedras).toEqual([1, 0]);
    expect(state.lanceRecords.grande?.dejePaid).toBe(1);
    expect(state.phase).toBe("chica");
  });

  it("skips players without pares and without juego", () => {
    const pares = gameWithHands([
      hand([12, 12, 7, 6]),
      hand([11, 11, 5, 4]),
      hand([7, 6, 5, 1]),
      hand([10, 7, 6, 4]),
    ]);
    cutMus(pares);
    pasoLance(pares);
    pasoLance(pares);
    expect(pares.phase).toBe("pares");
    expect(pares.turnSeat).toBe(0);
    expect(pares.turnSeat).not.toBe(2);
    applyBet(pares, 0, { type: "paso" });
    expect(pares.turnSeat).toBe(1);
    applyBet(pares, 1, { type: "paso" });
    expect(pares.phase).not.toBe("pares");

    const juego = gameWithHands([
      hand([12, 11, 10, 1]),
      hand([12, 11, 10, 7]),
      hand([12, 7, 6, 5]),
      hand([11, 7, 5, 4]),
    ]);
    cutMus(juego);
    pasoLance(juego);
    pasoLance(juego);
    expect(juego.phase).toBe("juego");
    expect(juego.turnSeat).toBe(0);
    applyBet(juego, 0, { type: "paso" });
    expect(juego.turnSeat).toBe(1);
  });

  it("treats a duplicate next_round as a silent no-op", () => {
    const rooms = new RoomManager();
    const roomCode = rooms.createRoom();
    const { room, players } = sitAndStart(rooms, roomCode);
    applyMus(room.game!, 0, false);
    for (let i = 0; i < 16; i++) {
      if (room.game!.phase === "scoring") break;
      rooms.bet(room, players[room.game!.turnSeat!]!.playerId, { action: "paso" });
    }
    expect(room.game!.phase).toBe("scoring");
    const finishedRound = room.game!.roundNumber;
    for (const player of players) rooms.nextRound(room, player.playerId, finishedRound);
    expect(room.game!.roundNumber).toBe(finishedRound + 1);
    expect(room.game!.phase).toBe("mus");
    expect(() => rooms.nextRound(room, players[1]!.playerId, finishedRound)).not.toThrow();
    expect(() => rooms.nextRound(room, players[2]!.playerId)).not.toThrow();
    expect(room.game!.roundNumber).toBe(finishedRound + 1);
    expect(room.game!.phase).toBe("mus");
  });

  it("auto-seats a new lobby player on the first free seat", () => {
    const rooms = new RoomManager();
    const roomCode = rooms.createRoom();
    const ana = rooms.join(roomCode, "Ana");
    const luis = rooms.join(roomCode, "Luis");
    expect(ana.player.seat).toBe(0);
    expect(luis.player.seat).toBe(1);
    expect(ana.room.seats).toEqual([ana.player.playerId, luis.player.playerId, null, null]);
    rooms.pickSeat(ana.room, luis.player.playerId, 3);
    expect(luis.player.seat).toBe(3);
  });

  it("auto-plays a disconnected turn after 30 seconds", () => {
    let now = 1_000;
    const rooms = new RoomManager({ now: () => now });
    const roomCode = rooms.createRoom();
    const { room, players } = sitAndStart(rooms, roomCode);
    expect(room.game!.phase).toBe("mus");
    expect(room.game!.turnSeat).toBe(0);
    rooms.disconnect(roomCode, players[0]!.playerId);
    const waiting = rooms.clientState(room, players[1]!.playerId);
    expect(waiting.turnTimeoutAt).toBe(now + TURN_TIMEOUT_MS);
    now += TURN_TIMEOUT_MS;
    rooms.tick(room);
    expect(room.game!.phase).toBe("grande");
    expect(room.game!.lastCalls[0]).toBe("no mus");
    expect(room.game!.turnSeat).toBe(0);
    expect(rooms.clientState(room, players[1]!.playerId).turnTimeoutAt).toBe(now + TURN_TIMEOUT_MS);
    now += TURN_TIMEOUT_MS;
    rooms.tick(room);
    expect(room.game!.lastCalls[0]).toBe("paso");
    expect(room.game!.turnSeat).toBe(1);
    expect(rooms.clientState(room, players[1]!.playerId).turnTimeoutAt).toBeNull();
  });
});
