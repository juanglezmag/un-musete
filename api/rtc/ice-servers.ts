import { hostedHasSession } from "../../apps/server/src/hostedStore.js";
import { iceServersResponse } from "../../apps/server/src/iceServers.js";
import { json } from "../handler.js";

export async function GET(request: Request): Promise<Response> {
  const sessionToken = request.headers.get("x-mus-session") ?? "";
  const includeTurn = sessionToken ? await hostedHasSession(sessionToken) : false;
  return json(200, iceServersResponse(includeTurn));
}
