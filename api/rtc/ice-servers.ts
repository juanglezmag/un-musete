import { iceServersResponse } from "../../apps/server/src/iceServers.js";
import { json } from "../handler.js";

export function GET(): Response {
  return json(200, iceServersResponse());
}
