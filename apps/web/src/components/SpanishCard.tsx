import type { Card } from "@mus/shared";
import { formatCardAria } from "../lib/format.js";

type SpanishCardProps = {
  card: Card;
  selected?: boolean;
  onClick?: () => void;
};

/** A button only while it can be picked; otherwise a plain picture. */
export function SpanishCard({ card, selected = false, onClick }: SpanishCardProps) {
  const src = `/cards/${card.suit}_${card.rank}.png`;
  const label = formatCardAria(card);

  if (!onClick) {
    return (
      <span className="spanish-card">
        <img src={src} alt={label} draggable={false} />
      </span>
    );
  }
  return (
    <button
      type="button"
      className={`spanish-card is-selectable${selected ? " is-selected" : ""}`}
      onClick={onClick}
      aria-pressed={selected}
      aria-label={label}
    >
      <img src={src} alt="" draggable={false} />
    </button>
  );
}
