import { GameError } from "../apps/server/src/engine/errors.js";

export function json(status: number, body: unknown): Response {
  return Response.json(body, {
    status,
    headers: { "cache-control": "no-store" },
  });
}

export function errorResponse(error: unknown): Response {
  if (error instanceof GameError) {
    const status = error.code === "ROOM_NOT_FOUND" || error.code === "PLAYER_NOT_FOUND"
      ? 404
      : error.code === "NOT_JOINED"
        ? 401
        : 400;
    return json(status, { code: error.code, message: error.message });
  }
  return json(500, { code: "INTERNAL", message: "Unexpected server error." });
}

export async function readBody(request: Request): Promise<Record<string, unknown>> {
  const text = await request.text();
  if (text.length > 32_768) {
    throw new GameError("BAD_JSON", "Request body is too large.");
  }
  if (!text) return {};
  try {
    const parsed = JSON.parse(text) as unknown;
    if (!parsed || typeof parsed !== "object") {
      throw new GameError("BAD_JSON", "Message must be JSON.");
    }
    return parsed as Record<string, unknown>;
  } catch (error) {
    if (error instanceof GameError) throw error;
    throw new GameError("BAD_JSON", "Message must be JSON.");
  }
}

export function roomCodeFrom(request: Request): string {
  const parts = new URL(request.url).pathname.split("/").filter(Boolean);
  return decodeURIComponent(parts[2] ?? "");
}
