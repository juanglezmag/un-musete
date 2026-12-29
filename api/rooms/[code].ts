import { hostedRoomInfo } from "../../apps/server/src/hostedStore.js";
import { errorResponse, json, roomCodeFrom } from "../handler.js";

export async function GET(request: Request): Promise<Response> {
  try {
    return json(200, await hostedRoomInfo(roomCodeFrom(request)));
  } catch (error) {
    return errorResponse(error);
  }
}
