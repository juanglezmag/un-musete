import { afterEach, describe, expect, it } from "vitest";
import { iceServersResponse } from "../src/iceServers.js";

const previous = {
  url: process.env.TURN_URL,
  user: process.env.TURN_USERNAME,
  credential: process.env.TURN_CREDENTIAL,
};

afterEach(() => {
  if (previous.url === undefined) delete process.env.TURN_URL;
  else process.env.TURN_URL = previous.url;
  if (previous.user === undefined) delete process.env.TURN_USERNAME;
  else process.env.TURN_USERNAME = previous.user;
  if (previous.credential === undefined) delete process.env.TURN_CREDENTIAL;
  else process.env.TURN_CREDENTIAL = previous.credential;
});

describe("ice servers", () => {
  it("returns default STUN servers when TURN_URL is unset", () => {
    delete process.env.TURN_URL;
    expect(iceServersResponse()).toEqual({
      iceServers: [{ urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] }],
      hasTurn: false,
    });
  });

  it("keeps TURN urls that already include a scheme", () => {
    process.env.TURN_URL = "turn:turn.example:80,turns:turn.example:443";
    process.env.TURN_USERNAME = "mus";
    process.env.TURN_CREDENTIAL = "secret";
    expect(iceServersResponse()).toEqual({
      iceServers: [{ urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] }],
      hasTurn: false,
    });
    expect(iceServersResponse(true)).toMatchObject({
      hasTurn: true,
      iceServers: [
        { urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] },
        { urls: ["turn:turn.example:80", "turns:turn.example:443"], username: "mus", credential: "secret" },
      ],
    });
  });

  it("expands a TURN host that has no scheme", () => {
    process.env.TURN_URL = "standard.relay.metered.ca:443";
    process.env.TURN_USERNAME = "mus";
    process.env.TURN_CREDENTIAL = "secret";
    expect(iceServersResponse(true)).toMatchObject({
      hasTurn: true,
      iceServers: [
        { urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] },
        {
          urls: [
            "turn:standard.relay.metered.ca:443",
            "turn:standard.relay.metered.ca:443?transport=tcp",
            "turns:standard.relay.metered.ca:443?transport=tcp",
          ],
          username: "mus",
          credential: "secret",
        },
      ],
    });
  });
});
