import { json } from "./handler.js";

export function GET(): Response {
  return json(200, { ok: true });
}
