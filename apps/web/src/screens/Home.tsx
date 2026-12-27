import { useState, type FormEvent } from "react";
import { createRoom } from "../api.js";
import { Filigree } from "../components/Filigree.js";
import { Garbanzos } from "../components/Garbanzos.js";
import { loadName, saveName } from "../lib/storage.js";

type HomeProps = {
  onEnterRoom: (roomCode: string) => void;
};

export function Home({ onEnterRoom }: HomeProps) {
  const [name, setName] = useState(loadName);
  const [joinOpen, setJoinOpen] = useState(false);
  const [roomCode, setRoomCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const persistName = (value: string) => {
    setName(value);
    if (value.trim()) saveName(value);
  };

  const create = async (event: FormEvent) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError("Escribe tu nombre para sentarte a la mesa.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      saveName(trimmed);
      const room = await createRoom();
      onEnterRoom(room.roomCode);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo crear la partida");
    } finally {
      setBusy(false);
    }
  };

  const join = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = name.trim();
    const code = roomCode.trim().toUpperCase();
    if (!trimmed) {
      setError("Escribe tu nombre para sentarte a la mesa.");
      return;
    }
    if (code.length < 4) {
      setError("Introduce el código de sala.");
      return;
    }
    saveName(trimmed);
    onEnterRoom(code);
  };

  return (
    <main className="screen home-screen">
      <Filigree />
      <p className="eyebrow">Partida rápida con cámara</p>
      <h1 className="display-title">Mus</h1>
      <p className="subtitle">8 reyes · 40 piedras · 3 juegos = 1 vaca</p>
      <Garbanzos />

      <form className="panel dashed" onSubmit={joinOpen ? join : create}>
        <label className="field-label" htmlFor="player-name">
          Tu nombre en la mesa
        </label>
        <input
          id="player-name"
          className="text-input"
          value={name}
          maxLength={24}
          autoComplete="nickname"
          placeholder="Juan"
          onChange={(event) => persistName(event.target.value)}
        />

        {joinOpen ? (
          <>
            <label className="field-label" htmlFor="room-code">
              Código de sala
            </label>
            <input
              id="room-code"
              className="text-input mono"
              value={roomCode}
              maxLength={8}
              autoCapitalize="characters"
              placeholder="X7K2AB"
              onChange={(event) => setRoomCode(event.target.value.toUpperCase())}
            />
            <button className="btn btn-gold" type="submit" disabled={busy}>
              Entrar a la sala
            </button>
            <button className="btn btn-ghost" type="button" onClick={() => setJoinOpen(false)}>
              Volver
            </button>
          </>
        ) : (
          <>
            <button className="btn btn-gold" type="submit" disabled={busy}>
              {busy ? "Creando partida…" : "Crear partida y sacar enlace"}
            </button>
            <button className="btn btn-ghost" type="button" onClick={() => setJoinOpen(true)}>
              Entrar con código de sala
            </button>
          </>
        )}
        {error ? <p className="form-error">{error}</p> : null}
      </form>

      <p className="footer-note">Sin cuentas ni registro · Comparte el link por WhatsApp</p>
    </main>
  );
}
