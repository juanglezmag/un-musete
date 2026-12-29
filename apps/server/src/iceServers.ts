import type { RtcIceServersResponse } from "@mus/shared";

const DEFAULT_STUN = ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"];
const ICE_SCHEME = /^(stun|stuns|turn|turns):/i;

function turnUrlsFromEnv(raw: string): string[] {
  const urls: string[] = [];
  const seen = new Set<string>();
  const add = (url: string) => {
    if (seen.has(url)) return;
    seen.add(url);
    urls.push(url);
  };
  for (const entry of raw.split(",").map((url) => url.trim()).filter(Boolean)) {
    if (ICE_SCHEME.test(entry)) {
      add(entry);
      continue;
    }
    add(`turn:${entry}`);
    add(`turn:${entry}?transport=tcp`);
    add(`turns:${entry}?transport=tcp`);
  }
  return urls;
}

export function iceServersResponse(includeTurn = false): RtcIceServersResponse {
  const iceServers: RtcIceServersResponse["iceServers"] = [{ urls: [...DEFAULT_STUN] }];
  const turnUrls = includeTurn ? turnUrlsFromEnv(process.env.TURN_URL ?? "") : [];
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
