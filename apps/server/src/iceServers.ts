import type { RtcIceServersResponse } from "@mus/shared";

const DEFAULT_STUN = ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"];

export function iceServersResponse(): RtcIceServersResponse {
  const iceServers: RtcIceServersResponse["iceServers"] = [{ urls: [...DEFAULT_STUN] }];
  const turnUrls = (process.env.TURN_URL ?? "")
    .split(",")
    .map((url) => url.trim())
    .filter(Boolean);
  if (turnUrls.length === 0) {
    return { iceServers, hasTurn: false };
  }
  iceServers.push({
    urls: turnUrls.length === 1 ? turnUrls[0]! : turnUrls,
    username: process.env.TURN_USERNAME,
    credential: process.env.TURN_CREDENTIAL,
  });
  return { iceServers, hasTurn: true };
}
