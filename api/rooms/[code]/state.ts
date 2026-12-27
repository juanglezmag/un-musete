import { hostedState } from "../../../apps/server/src/hostedStore.js";
import { errorResponse, json, roomCodeFrom } from "../../handler.js";

export async function GET(request: Request): Promise<Response> {
  try {
    const sessionToken = request.headers.get("x-mus-session") ?? "";
    if (!sessionToken) {
      return json(401, { code: "NOT_JOINED", message: "Join a room first." });
    }
    return json(200, await hostedState(roomCodeFrom(request), sessionToken));
  } catch (error) {
    return errorResponse(error);
  }
}
