import type { CreateRoomResponse, HealthResponse, RoomInfoResponse } from "@mus/shared";

export async function createRoom(): Promise<CreateRoomResponse> {
  const response = await fetch("/api/rooms", { method: "POST" });
  if (!response.ok) {
    throw new Error("Could not create room");
  }
  return (await response.json()) as CreateRoomResponse;
}

export async function getRoom(roomCode: string): Promise<RoomInfoResponse> {
  const response = await fetch(`/api/rooms/${encodeURIComponent(roomCode)}`);
  if (!response.ok) {
    throw new Error("Could not load room");
  }
  return (await response.json()) as RoomInfoResponse;
}

export async function getHealth(): Promise<HealthResponse> {
  const response = await fetch("/health");
  if (!response.ok) {
    throw new Error("Health check failed");
  }
  return (await response.json()) as HealthResponse;
}
