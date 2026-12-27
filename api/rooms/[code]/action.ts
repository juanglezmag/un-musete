import { hostedAction } from "../../../apps/server/src/hostedStore.js";
import { errorResponse, json, readBody, roomCodeFrom } from "../../handler.js";

export async function POST(request: Request): Promise<Response> {
  try {
    const body = await readBody(request);
    const sessionToken = typeof body.sessionToken === "string" ? body.sessionToken : "";
    if (!sessionToken) {
      return json(401, { code: "NOT_JOINED", message: "Join a room first." });
    }
    const state = await hostedAction(roomCodeFrom(request), sessionToken, body.event);
    return json(200, { state });
  } catch (error) {
    return errorResponse(error);
  }
}
