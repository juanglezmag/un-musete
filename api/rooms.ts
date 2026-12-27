import { hostedCreateRoom } from "../apps/server/src/hostedStore.js";
import { errorResponse, json } from "./handler.js";

export async function POST(): Promise<Response> {
  try {
    const roomCode = await hostedCreateRoom();
    return json(201, { roomCode });
  } catch (error) {
    return errorResponse(error);
  }
}
