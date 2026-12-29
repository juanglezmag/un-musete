import { hostedJoin } from "../../../apps/server/src/hostedStore.js";
import { errorResponse, json, readBody, roomCodeFrom } from "../../handler.js";

export async function POST(request: Request): Promise<Response> {
  try {
    const body = await readBody(request);
    const sessionToken = typeof body.sessionToken === "string" ? body.sessionToken : undefined;
    const joined = await hostedJoin(roomCodeFrom(request), String(body.name ?? ""), sessionToken);
    return json(200, joined);
  } catch (error) {
    return errorResponse(error);
  }
}
