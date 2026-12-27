import type { Card } from "@mus/shared";
import { formatCardAria } from "../lib/format.js";

type SpanishCardProps = {
  card?: Card;
  back?: boolean;
  selected?: boolean;
  selectable?: boolean;
  onClick?: () => void;
};

export function SpanishCard({ card, back = false, selected = false, selectable = false, onClick }: SpanishCardProps) {
  const faceDown = back || !card;
  const src = faceDown ? "/cards/back.png" : `/cards/${card.suit}_${card.rank}.png`;
  const label = faceDown ? "Carta boca abajo" : formatCardAria(card);

  return (
    <button
      type="button"
      className={`spanish-card${selected ? " is-selected" : ""}${selectable ? " is-selectable" : ""}`}
      onClick={onClick}
      disabled={!selectable}
      aria-pressed={selectable ? selected : undefined}
      aria-label={label}
    >
      <img src={src} alt="" draggable={false} />
    </button>
  );
}
