import { TEAM_NAMES } from "@mus/shared";

export function App() {
  return (
    <main>
      <h1>Mus</h1>
      <p>
        Tabletop UI goes here. Shared contract and authoritative server are ready.
        Teams: {TEAM_NAMES[0]} (seats 0 & 2) and {TEAM_NAMES[1]} (seats 1 & 3).
      </p>
    </main>
  );
}
