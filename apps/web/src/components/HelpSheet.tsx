import { useState } from "react";
import { isMuted, setMuted } from "../lib/sound.js";
import { Sheet } from "./Sheet.js";

const VALUES = [
  ["Grande o chica en paso", "1"],
  ["Deje (no quiero)", "1 o lo ya envidado"],
  ["Par · Medias · Duples", "1 · 2 · 3"],
  ["Juego · Juego de 31", "2 · 3"],
  ["Punto", "1"],
] as const;

const SIGNS = [
  ["Dos reyes", "Morderse el labio"],
  ["Dos ases", "Sacar la punta de la lengua"],
  ["Medias", "Torcer los labios"],
  ["Duples", "Levantar las cejas"],
  ["31 (o 30 al punto)", "Guiñar un ojo"],
] as const;

type HelpSheetProps = {
  open: boolean;
  onClose: () => void;
  onLeave: () => void;
};

export function HelpSheet({ open, onClose, onLeave }: HelpSheetProps) {
  const [quiet, setQuiet] = useState(isMuted);

  return (
    <Sheet open={open} title="La mesa" onClose={onClose}>
      <div className="help-body">
        <h3>Qué vale cada jugada</h3>
        <dl className="help-list">
          {VALUES.map(([name, value]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        <p>
          Si nadie quiere tu envite a pares, juego o punto, cobras el deje y además vuestras jugadas al final. La otra
          pareja no cobra nada de ese lance.
        </p>
        <h3>Señas</h3>
        <dl className="help-list">
          {SIGNS.map(([name, value]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      </div>
      <div className="dock-grid">
        <button
          className="btn btn-quiet"
          type="button"
          aria-pressed={!quiet}
          onClick={() => {
            setMuted(!quiet);
            setQuiet(!quiet);
          }}
        >
          {quiet ? "Sonido: no" : "Sonido: sí"}
        </button>
        <button className="btn btn-quiet" type="button" onClick={onLeave}>
          Salir de la mesa
        </button>
      </div>
      <p className="help-note">Si sales, puedes volver con el mismo enlace.</p>
    </Sheet>
  );
}
