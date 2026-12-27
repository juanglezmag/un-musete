const NAME_KEY = "mus:name";

export function loadName(): string {
  return localStorage.getItem(NAME_KEY)?.trim() ?? "";
}

export function saveName(name: string): void {
  localStorage.setItem(NAME_KEY, name.trim());
}

export function sessionKey(roomCode: string): string {
  return `mus:session:${roomCode.trim().toUpperCase()}`;
}

export function loadSession(roomCode: string): string | undefined {
  return localStorage.getItem(sessionKey(roomCode)) ?? undefined;
}

export function saveSession(roomCode: string, token: string): void {
  localStorage.setItem(sessionKey(roomCode), token);
}
