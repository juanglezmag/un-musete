import { describe, expect, it } from "vitest";
import { createServer } from "node:http";
import { applyBet } from "../src/engine/index.js";
import { handleHttp } from "../src/http.js";
import { hostedAction, hostedCreateRoom, hostedJoin, hostedState } from "../src/hostedStore.js";
import { iceServersResponse } from "../src/iceServers.js";
import { RoomManager } from "../src/rooms.js";
import { cutMus, gameWithHands, hand } from "./helpers.js";

function sitAndStart(rooms: RoomManager, roomCode: string) {
  const players = ["Ana", "Luis", "Mara", "Paco"].map((name) => rooms.join(roomCode, name).player);
  const room = rooms.getRoom(roomCode)!;
  rooms.start(room, players[0]!.playerId);
  return { room, players };
}

function scoreHand(rooms: RoomManager, roomCode: string) {
  const room = rooms.getRoom(roomCode)!;
  rooms.mus(room, room.seats[0]!, false);
  for (let i = 0; i < 16; i++) {
    if (room.game!.phase === "scoring" || room.game!.phase === "finished") break;
    const seat = room.game!.turnSeat!;
    rooms.bet(room, room.seats[seat]!, { action: "paso" });
  }
  return room;
}

describe("v1.3 bet ready", () => {
  it("passes a partner envido to the first opposing seat in mano order", () => {
    const state = gameWithHands([
      hand([12, 11, 7, 6]),
      hand([10, 5, 4, 1]),
      hand([12, 7, 6, 5]),
      hand([11, 10, 4, 2]),
    ]);
    cutMus(state);
    applyBet(state, 0, { type: "paso" });
    applyBet(state, 1, { type: "paso" });
    applyBet(state, 2, { type: "envido", amount: 2 });
    expect(state.pendingResponse).toBe(true);
    expect(state.proposingTeam).toBe(0);
    expect(state.turnSeat).toBe(1);
    expect(state.turnSeat).not.toBe(0);
    applyBet(state, 1, { type: "no_quiero" });
    expect(state.turnSeat).toBe(3);
    expect(state.turnSeat).not.toBe(0);
    expect(state.piedras).toEqual([0, 0]);
  });

  it("waits for every connected player before leaving scoring", () => {
    const rooms = new RoomManager();
    const roomCode = rooms.createRoom();
    const { room, players } = sitAndStart(rooms, roomCode);
    scoreHand(rooms, roomCode);
    expect(room.game!.phase).toBe("scoring");
    const round = room.game!.roundNumber;
    const summary = rooms.clientState(room, players[0]!.playerId).roundSummary;
    expect(summary?.scoreBefore).toEqual([0, 0]);
    expect(summary?.scoreAfter).toEqual(room.game!.piedras);
    expect(summary?.juegoWinner).toBeNull();

    rooms.nextRound(room, players[0]!.playerId);
    rooms.nextRound(room, players[0]!.playerId);
    expect(room.game!.phase).toBe("scoring");
    expect(room.game!.roundNumber).toBe(round);
    expect(rooms.clientState(room, players[0]!.playerId).readyForNext).toEqual([0]);

    for (const player of players.slice(1)) rooms.nextRound(room, player.playerId);
    expect(room.game!.phase).toBe("mus");
    expect(room.game!.roundNumber).toBe(round + 1);
    expect(rooms.clientState(room, players[0]!.playerId).readyForNext).toEqual([]);
  });

  it("advances scoring when the remaining connected players are ready", () => {
    const rooms = new RoomManager();
    const roomCode = rooms.createRoom();
    const { room, players } = sitAndStart(rooms, roomCode);
    scoreHand(rooms, roomCode);
    const round = room.game!.roundNumber;
    rooms.nextRound(room, players[0]!.playerId);
    rooms.nextRound(room, players[1]!.playerId);
    rooms.disconnect(roomCode, players[3]!.playerId);
    expect(room.game!.phase).toBe("scoring");
    rooms.nextRound(room, players[2]!.playerId);
    expect(room.game!.phase).toBe("mus");
    expect(room.game!.roundNumber).toBe(round + 1);
  });

  it("relays hosted rtc signals in order and only to the recipient", async () => {
    const roomCode = await hostedCreateRoom();
    const ana = await hostedJoin(roomCode, "Ana");
    const luis = await hostedJoin(roomCode, "Luis");
    await hostedAction(roomCode, ana.sessionToken, {
      type: "rtc:signal",
      toPlayerId: luis.playerId,
      payload: { n: 1 },
    });
    await hostedAction(roomCode, ana.sessionToken, {
      type: "rtc:signal",
      toPlayerId: luis.playerId,
      payload: { n: 2 },
    });
    await hostedAction(roomCode, ana.sessionToken, {
      type: "rtc:signal",
      toPlayerId: luis.playerId,
      payload: { n: 3 },
    });

    const senderView = await hostedState(roomCode, ana.sessionToken);
    expect(senderView.signals).toEqual([]);

    const [first, second] = await Promise.all([
      hostedState(roomCode, luis.sessionToken),
      hostedState(roomCode, luis.sessionToken),
    ]);
    const delivered = first.signals.length > 0 ? first.signals : second.signals;
    const leftover = first.signals.length > 0 ? second.signals : first.signals;
    expect(leftover).toEqual([]);
    expect(delivered.map((signal) => signal.payload)).toEqual([{ n: 1 }, { n: 2 }, { n: 3 }]);
    expect(delivered.every((signal) => signal.fromPlayerId === ana.playerId)).toBe(true);

    const again = await hostedState(roomCode, luis.sessionToken);
    expect(again.signals).toEqual([]);
  });

  it("returns default STUN servers and optional TURN urls", async () => {
    const previous = {
      url: process.env.TURN_URL,
      user: process.env.TURN_USERNAME,
      credential: process.env.TURN_CREDENTIAL,
    };
    delete process.env.TURN_URL;
    expect(iceServersResponse()).toEqual({
      iceServers: [{ urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] }],
      hasTurn: false,
    });

    process.env.TURN_URL = "turn:turn.example:80,turns:turn.example:443";
    process.env.TURN_USERNAME = "mus";
    process.env.TURN_CREDENTIAL = "secret";
    expect(iceServersResponse(true)).toMatchObject({
      hasTurn: true,
      iceServers: [
        { urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] },
        { urls: ["turn:turn.example:80", "turns:turn.example:443"], username: "mus", credential: "secret" },
      ],
    });

    const rooms = new RoomManager();
    const roomCode = rooms.createRoom();
    const joined = rooms.join(roomCode, "Ana");
    const server = createServer((req, res) => handleHttp(req, res, rooms, null));
    await new Promise<void>((resolve) => server.listen(0, resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("No port");
    const anonymous = await fetch(`http://127.0.0.1:${address.port}/api/rtc/ice-servers`);
    expect(anonymous.status).toBe(200);
    const anonymousBody = await anonymous.json();
    expect(anonymousBody).toMatchObject({ hasTurn: false });
    expect(JSON.stringify(anonymousBody)).not.toContain("credential");
    const response = await fetch(`http://127.0.0.1:${address.port}/api/rtc/ice-servers`, {
      headers: { "x-mus-session": joined.player.sessionToken },
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ hasTurn: true });
    await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));

    if (previous.url === undefined) delete process.env.TURN_URL;
    else process.env.TURN_URL = previous.url;
    if (previous.user === undefined) delete process.env.TURN_USERNAME;
    else process.env.TURN_USERNAME = previous.user;
    if (previous.credential === undefined) delete process.env.TURN_CREDENTIAL;
    else process.env.TURN_CREDENTIAL = previous.credential;
  });
});
