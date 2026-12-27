import { useEffect, useState } from "react";
import { Home } from "./screens/Home.js";
import { Room } from "./screens/Room.js";

function currentPath(): string {
  return window.location.pathname;
}

function roomCodeFromPath(path: string): string | null {
  const match = path.match(/^\/room\/([^/]+)\/?$/);
  return match ? decodeURIComponent(match[1]!).toUpperCase() : null;
}

export function App() {
  const [path, setPath] = useState(currentPath);

  useEffect(() => {
    const onPop = () => setPath(currentPath());
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const go = (next: string) => {
    window.history.pushState({}, "", next);
    setPath(next);
  };

  const roomCode = roomCodeFromPath(path);
  return (
    <div className="app-shell">
      {roomCode ? (
        <Room roomCode={roomCode} onHome={() => go("/")} onEnterRoom={(code) => go(`/room/${code}`)} />
      ) : (
        <Home onEnterRoom={(code) => go(`/room/${code}`)} />
      )}
    </div>
  );
}
