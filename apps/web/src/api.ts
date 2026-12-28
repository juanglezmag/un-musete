import type { CreateRoomResponse, HealthResponse, RoomInfoResponse, RtcIceServersResponse } from "@mus/shared";

export async function createRoom(): Promise<CreateRoomResponse> {
  const response = await fetch("/api/rooms", { method: "POST" });
  if (!response.ok) {
    throw new Error("No se pudo crear la partida");
  }
  return (await response.json()) as CreateRoomResponse;
}

export async function getRoom(roomCode: string): Promise<RoomInfoResponse> {
  const response = await fetch(`/api/rooms/${encodeURIComponent(roomCode)}`);
  if (!response.ok) {
    throw new Error("No se pudo cargar la sala");
  }
  return (await response.json()) as RoomInfoResponse;
}

export async function getHealth(): Promise<HealthResponse> {
  const response = await fetch("/health");
  if (!response.ok) {
    throw new Error("No se pudo comprobar el servidor.");
  }
  return (await response.json()) as HealthResponse;
}

export async function getIceServers(sessionToken?: string): Promise<RtcIceServersResponse> {
  const response = await fetch("/api/rtc/ice-servers", {
    headers: sessionToken ? { "x-mus-session": sessionToken } : undefined,
  });
  if (!response.ok) {
    throw new Error("No se pudieron cargar los servidores ICE");
  }
  return (await response.json()) as RtcIceServersResponse;
}
